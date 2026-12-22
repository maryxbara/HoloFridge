/**
 * The test that keeps the privacy policy honest.
 *
 * The provider list has been wrong three times — OpenRouter named but never
 * used, ElevenLabs used but never named, xAI the same — and each time because
 * the list was produced by reading the code once. This reads the code every run.
 *
 * It works the way `rawProviderCalls.test.ts` does, by scanning source text
 * rather than by importing modules, because the failure being caught is "someone
 * added a provider", and a module that is never imported would never be seen.
 *
 * The vendor patterns below are a deliberately wide net over AI companies, not
 * an exhaustive index of the industry. A provider whose hostname matches nothing
 * here still slips through, which is why the registry is also reviewed by hand
 * when the policy changes — but the realistic mistake, reaching for a well-known
 * model API, fails here.
 */

import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';

import { AI_PROVIDERS, disclosedProviders } from '../../src/config/aiProviders';

const BACKEND = path.join(__dirname, '..', '..');
const SRC = path.join(BACKEND, 'src');
/** Present in some deployments, absent in others. Scanned when it exists. */
const SUPABASE_FUNCTIONS = path.join(BACKEND, '..', 'supabase', 'functions');

const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'coverage']);

/**
 * Source kept in the repository as an archive, not deployed. Each entry needs
 * a reason and should disappear when the archive does. Paths are relative to
 * the backend directory with forward slashes.
 */
const ARCHIVED_NOT_DEPLOYED: Record<string, string> = {
  '../supabase/functions/translate-recipe-names/index.ts':
    'Archived in commit 7000a36 ("legacy edge functions before removal"); the app calls ' +
    '/api/gemini/translate-recipe-names on the backend instead. Still names the consumer ' +
    'Gemini host, which left the backend in Holo upgrade S2. Delete with the archive.',
  '../supabase/functions/translate-recipes-batch/index.ts':
    'Archived in commit 7000a36 ("legacy edge functions before removal"); recipe ' +
    'translation runs from backend scripts. Same consumer Gemini host as above. Delete ' +
    'with the archive.',
};

/**
 * Substrings that mark a hostname as belonging to an AI vendor.
 *
 * Extend freely — a false positive costs one registry entry and a moment's
 * thought, which is the outcome this test wants anyway.
 */
const AI_VENDOR_PATTERNS = [
  'openai',
  'anthropic',
  'openrouter',
  'x.ai',
  'groq',
  'elevenlabs',
  'generativelanguage',
  'vision.googleapis',
  'aiplatform',
  'cohere',
  'mistral',
  'replicate',
  'huggingface',
  'together.ai',
  'togethercomputer',
  'perplexity',
  'deepseek',
  'fireworks.ai',
  'anyscale',
  'deepgram',
  'assemblyai',
  'stability.ai',
  'runwayml',
  'ai21',
  'voyageai',
  'jina.ai',
  'moonshot',
  'baseten',
] as const;

/**
 * Hostnames that match a vendor pattern but are not egress: documentation links
 * in error copy, status pages, dashboards. Each needs a reason.
 */
const NOT_EGRESS: Record<string, string> = {
  'platform.openai.com': 'Documentation link inside error copy shown to operators.',
  'status.openai.com': 'Provider status page, linked in health-check output.',
};

function sourceFiles(dir: string, acc: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return acc; // Directory absent in this checkout.
  }

  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (!EXCLUDED_DIRS.has(entry)) sourceFiles(full, acc);
    } else if (/\.(ts|js|tsx)$/.test(entry) && !entry.endsWith('.d.ts')) {
      acc.push(full);
    }
  }
  return acc;
}

type FoundHost = { host: string; files: string[] };

/** Every hostname written into a URL literal anywhere we ship. */
function aiHostnamesInSource(): FoundHost[] {
  const byHost = new Map<string, Set<string>>();

  for (const file of [...sourceFiles(SRC), ...sourceFiles(SUPABASE_FUNCTIONS)]) {
    const relativeToBackend = path.relative(BACKEND, file).split(path.sep).join('/');
    if (relativeToBackend in ARCHIVED_NOT_DEPLOYED) continue;
    const contents = readFileSync(file, 'utf8');
    for (const match of contents.matchAll(/https?:\/\/([a-zA-Z0-9.-]+)/g)) {
      const host = match[1].toLowerCase();
      if (!AI_VENDOR_PATTERNS.some((pattern) => host.includes(pattern))) continue;

      const relative = path.relative(BACKEND, file).split(path.sep).join('/');
      if (!byHost.has(host)) byHost.set(host, new Set());
      byHost.get(host)!.add(relative);
    }
  }

  return [...byHost.entries()].map(([host, files]) => ({ host, files: [...files] }));
}

const registeredHosts = new Set(AI_PROVIDERS.flatMap((p) => p.hostnames));

describe('AI provider registry', () => {
  const found = aiHostnamesInSource();

  it('finds AI hostnames at all, so a passing run means something', () => {
    // If every provider moves behind an SDK this finds nothing and passes
    // vacuously. Better to fail and be told to rewrite the test.
    expect(found.length).toBeGreaterThan(2);
  });

  it.each(found.map((f) => [f.host, f] as const))(
    '%s is a registered provider or a declared non-egress host',
    (host, entry) => {
      if (host in NOT_EGRESS) {
        expect(NOT_EGRESS[host].length).toBeGreaterThan(20);
        return;
      }

      // Reached here? An AI provider is in the source that the privacy policy
      // does not describe. Add it to src/config/aiProviders.ts — 'disclosed'
      // only once the policy names it on every surface, otherwise 'gated_off'
      // behind an env flag.
      expect({ host, seenIn: entry.files, registered: registeredHosts.has(host) }).toMatchObject({
        registered: true,
      });
    },
  );

  it('has no stale archive exemptions', () => {
    for (const [relative, reason] of Object.entries(ARCHIVED_NOT_DEPLOYED)) {
      expect(reason.length).toBeGreaterThan(40);
      // An exemption for a file that is gone is precedent for the next one.
      expect(statSync(path.join(BACKEND, relative)).isFile()).toBe(true);
    }
  });

  it('has no stale non-egress exemptions', () => {
    const seen = new Set(found.map((f) => f.host));
    for (const host of Object.keys(NOT_EGRESS)) {
      expect(seen.has(host)).toBe(true);
    }
  });
});

describe('registry shape', () => {
  it('gives every provider an id, a company and at least one hostname', () => {
    for (const provider of AI_PROVIDERS) {
      expect(provider.id).toMatch(/^[a-z0-9_]+$/);
      expect(provider.company.length).toBeGreaterThan(3);
      expect(provider.hostnames.length).toBeGreaterThan(0);
    }
  });

  it('gives every gated_off provider a real env flag', () => {
    const envSource = readFileSync(path.join(SRC, 'config', 'env.ts'), 'utf8');

    for (const provider of AI_PROVIDERS.filter((p) => p.status === 'gated_off')) {
      expect(provider.enabledBy).toBeDefined();
      // A flag that does not exist in the schema is a flag that is never read,
      // which is a provider that is not actually gated.
      expect(envSource).toContain(`${provider.enabledBy}:`);
    }
  });

  it('leaves disclosed providers without a kill switch', () => {
    for (const provider of disclosedProviders()) {
      expect(provider.enabledBy).toBeUndefined();
    }
  });

  it('names exactly the companies the policy names', () => {
    // This assertion is the speed bump. Adding a provider to the policy means
    // editing this line, which means somebody had to think about the policy.
    expect(disclosedProviders().map((p) => p.company).sort()).toEqual([
      'Google LLC',
      'OpenAI, L.L.C.',
    ]);
  });
});
