/**
 * The test paidCallGuard.ts claims exists.
 *
 * Model SDKs are wrapped once by `installAiBilling`, so an OpenAI call added
 * next year is gated the day it is written without anybody remembering.
 * Providers reached over plain `fetch` have no such wrapper: Google Vision and
 * the image endpoints. Each of those call sites has to ask the guard by hand,
 * and "by hand" is the part that fails silently — the old Gemini client was
 * billed but never gated for as long as it existed, which made it the cheapest
 * way for a signed-out caller to spend our money.
 *
 * So this reads the source. Any file that both names a paid provider host and
 * calls `fetch` must also reference the guard, or be listed below with a reason.
 * A new provider, or a new fetch to an existing one, fails here rather than in an
 * invoice. The host list below deliberately keeps the providers that have been
 * removed (Vertex, ElevenLabs, xAI, Groq): a fetch to one of them reappearing
 * is exactly the thing this should catch.
 */

import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';

const SRC = path.join(__dirname, '..', '..', 'src');

/**
 * Hosts that charge us per request.
 *
 * Deliberately not "every googleapis.com": `oauth2.googleapis.com` and
 * `androidpublisher.googleapis.com` are the subscription plumbing and are free,
 * and `platform.openai.com` appears only in documentation links inside error
 * copy. Matching those would train the next person to add allowlist entries.
 */
const PAID_PROVIDER_HOSTS = [
  'api.openai.com',
  'eu.api.openai.com',
  'aiplatform.googleapis.com',
  'generativelanguage.googleapis.com',
  'vision.googleapis.com',
  'api.elevenlabs.io',
  'api.groq.com',
  'api.x.ai',
  'api.anthropic.com',
] as const;

/** Any of these means the file asked before it spent. */
const GUARD_REFERENCES = ['guardRawCall', 'assertPaidCallAllowed', 'canMakePaidCall'] as const;

/**
 * Files that name a paid host, call `fetch`, and are still allowed no guard.
 *
 * Every entry needs a reason that would survive somebody asking "why is this one
 * special?" a year from now. A file added here because the test was red is a bug
 * this test was written to catch.
 */
const ALLOWED_WITHOUT_GUARD: Record<string, string> = {
  'routes/healthOpenAI.ts':
    'Operator-only probe behind a token or an admin session, one token per call. ' +
    'It exists to answer "is the key live and is billing active", which has to work ' +
    'in exactly the moments the guard refuses — a spent company limit is one of the ' +
    'things an operator runs this to find out.',
  'server.js':
    'A superseded JavaScript entrypoint. server.ts is what runs; nothing imports this.',
};

/** Scripts are operator tools, not customer traffic, and the guard waves through
 * a call with no usage context by design. They are excluded wholesale rather than
 * listed one by one, because the set changes often and the reasoning never does. */
const EXCLUDED_DIRS = new Set(['scripts', 'node_modules', 'dist']);

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (!EXCLUDED_DIRS.has(entry)) sourceFiles(full, acc);
    } else if (/\.(ts|js)$/.test(entry) && !entry.endsWith('.d.ts')) {
      acc.push(full);
    }
  }
  return acc;
}

type RawCallSite = { relative: string; hosts: string[]; guarded: boolean };

function findRawProviderCallSites(): RawCallSite[] {
  const sites: RawCallSite[] = [];

  for (const file of sourceFiles(SRC)) {
    const contents = readFileSync(file, 'utf8');
    const hosts = PAID_PROVIDER_HOSTS.filter((host) => contents.includes(host));
    if (!hosts.length || !/\bfetch\s*\(/.test(contents)) continue;

    sites.push({
      relative: path.relative(SRC, file).split(path.sep).join('/'),
      hosts: [...hosts],
      guarded: GUARD_REFERENCES.some((ref) => contents.includes(ref)),
    });
  }

  return sites;
}

describe('paid providers reached over raw fetch', () => {
  const sites = findRawProviderCallSites();

  it('finds the call sites at all, so a passing run means something', () => {
    // If a refactor moves every raw call behind an SDK this drops to the
    // allowlist and the test below becomes vacuous. Better to fail here and be
    // told to delete the test than to pass by finding nothing.
    expect(sites.length).toBeGreaterThan(3);
  });

  it('names every one of them, so the list is reviewable', () => {
    const guarded = sites.filter((s) => s.guarded).map((s) => s.relative);
    // The two that must always be here: Vision, image gen.
    expect(guarded).toContain('services/ocrService.ts');
    expect(guarded).toContain('services/holoImageService.ts');
  });

  it('reaches no provider that has been removed', () => {
    // Vertex, ElevenLabs, xAI and Groq left the codebase; a file naming one of
    // their hosts next to a fetch is a provider coming back without the policy.
    const retired = ['aiplatform.googleapis.com', 'generativelanguage.googleapis.com', 'api.elevenlabs.io', 'api.groq.com', 'api.x.ai', 'api.anthropic.com', 'eu.api.openai.com'];
    for (const site of sites) {
      expect({ file: site.relative, retiredHosts: site.hosts.filter((h) => retired.includes(h)) }).toEqual({ file: site.relative, retiredHosts: [] });
    }
  });

  it.each(findRawProviderCallSites().map((s) => [s.relative, s] as const))(
    '%s guards before it spends',
    (relative, site) => {
      if (relative in ALLOWED_WITHOUT_GUARD) {
        expect(ALLOWED_WITHOUT_GUARD[relative].length).toBeGreaterThan(40);
        return;
      }

      expect(site.guarded).toBe(true);
    },
  );

  it('has no stale allowlist entries', () => {
    // An exception that no longer describes a real file is worse than none: it
    // reads as precedent for adding another.
    const found = new Set(sites.map((s) => s.relative));
    for (const relative of Object.keys(ALLOWED_WITHOUT_GUARD)) {
      expect(found.has(relative)).toBe(true);
    }
  });
});
