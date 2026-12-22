/**
 * Every request Holo makes to Best Trainer, signed per contract §4.
 *
 * Four calls: link, unlink, deliver a batch, poll for events. All of them go
 * through `btFetch`, so the signature is built in one place — the path that is
 * signed has to be the path that is sent, and a second copy of that logic is a
 * second chance to disagree with it.
 *
 * `BEST_TRAINER_BRIDGE_URL` is the base, prefix included, e.g.
 * `https://besttrainer.example/api/bridge`. Routes are appended to it, exactly as
 * Best Trainer's own worker appends `/events` to `HOLO_BRIDGE_URL`.
 */

import { logger } from '../utils/logger.js';
import { outboundHeaders } from './auth.js';
import {
  EventAck,
  EventPage,
  LinkResponse,
  type BridgeErrorCode,
  type Event,
  type Scope,
} from './contract.js';

/** How long to wait on Best Trainer before treating it as unreachable. */
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Best Trainer caps `GET /api/bridge/events` at 200, not the contract's 500
 * (§8.1). Asking for more is a 400, so the narrower number is the one to use.
 */
export const MAX_POLL_LIMIT = 200;

/** Where Best Trainer's bridge lives. Without it there is nowhere to send. */
export const btBase = (): string => (process.env.BEST_TRAINER_BRIDGE_URL ?? '').trim();

export const btConfigured = (): boolean => btBase().length > 0;

/**
 * The URL to call and the exact path that goes in the signature.
 *
 * Built from a URL rather than concatenated, because the signature covers the
 * path as sent: a base carrying a prefix has to keep it, and a trailing slash
 * must not become a double one.
 */
export function btEndpoint(route: string, query?: URLSearchParams): { url: string; path: string } {
  const url = new URL(btBase());
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${route.replace(/^\/+/, '')}`;
  if (query && [...query.keys()].length > 0) url.search = query.toString();
  return { url: url.toString(), path: `${url.pathname}${url.search}` };
}

export type BtResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; permanent: boolean };

/**
 * A 400 or a 403 is ours to fix and must never be retried unchanged (§6); a
 * timeout or a 5xx is worth trying again. `permanent` is that distinction, made
 * once here so no caller has to remember which codes mean what.
 */
const isPermanent = (status: number) => status === 400 || status === 403;

async function btFetch<T>(
  method: 'GET' | 'POST',
  route: string,
  opts: { body?: unknown; query?: URLSearchParams; parse: (raw: unknown) => T },
): Promise<BtResult<T>> {
  if (!btConfigured()) {
    return { ok: false, status: 0, error: 'BEST_TRAINER_BRIDGE_URL is not set', permanent: true };
  }

  const { url, path } = btEndpoint(route, opts.query);
  // The body has to be serialised once and both signed and sent, byte for byte.
  const body = opts.body === undefined ? '' : JSON.stringify(opts.body);
  const headers = outboundHeaders(method, path, body);
  if (!headers) {
    return { ok: false, status: 0, error: 'BRIDGE_KEYS is not set', permanent: true };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: method === 'GET' ? undefined : body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    // A timeout and a refused connection are the same thing to a queue: nobody
    // answered, so try again later with a fresh nonce.
    const detail = err instanceof Error ? `${err.name}: ${err.message}` : 'request failed';
    return { ok: false, status: 0, error: detail, permanent: false };
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    return {
      ok: false,
      status: response.status,
      error: `${response.status} ${text.slice(0, 200)}`.trim(),
      permanent: isPermanent(response.status),
    };
  }

  const raw = await response.json().catch(() => null);
  try {
    return { ok: true, data: opts.parse(raw) };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'unparseable response';
    return { ok: false, status: response.status, error: detail, permanent: true };
  }
}

/* ── Link ────────────────────────────────────────────────────────────────── */

export interface LinkOutcome {
  clientId: string;
  linkId: string;
  /** The trainer's name, when the other side is on contract 1.1. See LinkResponse in ./contract.ts. */
  displayName?: string;
}

/**
 * The client's grant, posted to Best Trainer. They typed the code and agreed to
 * the scopes in Holo; this tells the other side what they agreed to.
 */
export async function btLink(args: {
  trainerCode: string;
  holoUserRef: string;
  scopes: Scope[];
  consentVersion: string;
  clientDisplayName?: string | null;
}): Promise<BtResult<LinkOutcome>> {
  return btFetch('POST', 'link', {
    body: {
      trainer_code: args.trainerCode,
      holo_user_ref: args.holoUserRef,
      scopes: args.scopes,
      consent_version: args.consentVersion,
      ...(args.clientDisplayName
        ? { client_display_name: args.clientDisplayName }
        : {}),
    },
    parse: (raw) => {
      const parsed = LinkResponse.parse(raw);
      return {
        clientId: parsed.client_id,
        linkId: parsed.link_id,
        displayName: parsed.professional?.display_name,
      };
    },
  });
}

export async function btUnlink(args: {
  trainerCode: string;
  holoUserRef: string;
}): Promise<BtResult<null>> {
  return btFetch('POST', 'unlink', {
    body: { trainer_code: args.trainerCode, holo_user_ref: args.holoUserRef },
    parse: () => null,
  });
}

/* ── Sponsorship ─────────────────────────────────────────────────────────── */

/**
 * Whether the trainer behind a link pays for LEGRAM Coach right now (Best
 * Trainer's GET /api/bridge/sponsor). A paying trainer gives their client
 * Holo Standard; see utils/trainerSponsor.ts.
 */
export async function btSponsor(linkId: string): Promise<BtResult<{ sponsored: boolean; until: string | null }>> {
  return btFetch('GET', 'sponsor', {
    query: new URLSearchParams({ link_id: linkId }),
    parse: (raw) => {
      const r = (raw ?? {}) as { sponsored?: unknown; until?: unknown };
      return { sponsored: r.sponsored === true, until: typeof r.until === 'string' ? r.until : null };
    },
  });
}

/* ── Events ──────────────────────────────────────────────────────────────── */

/**
 * Deliver one batch. A 2xx acknowledges it; an ack that names rejections is still
 * a 2xx, and each rejected event carries the reason it must not be resent
 * unchanged (§6).
 *
 * An unparseable ack body is treated as "everything stuck", matching Best
 * Trainer's own worker: the request succeeded, and inventing rejections from a
 * malformed reply would fail events the other side has already applied.
 */
export async function btDeliver(events: Event[]): Promise<BtResult<Map<string, string>>> {
  return btFetch('POST', 'events', {
    body: { events },
    parse: (raw) => {
      const ack = EventAck.safeParse(raw);
      return new Map(ack.success ? ack.data.rejected.map((r) => [r.event_id, r.reason]) : []);
    },
  });
}

/**
 * Poll one link for events Holo has not seen.
 *
 * `link_id` is required here, unlike the contract's general `EventQuery`: one
 * shared secret covers every link Best Trainer holds, so filtering by the
 * caller's key would filter nothing, and naming the link is what keeps one
 * client's plans out of another's page (§8.1).
 */
export async function btPoll(args: {
  linkId: string;
  since: number;
  limit?: number;
}): Promise<BtResult<{ events: Event[]; nextSince: number; hasMore: boolean }>> {
  const query = new URLSearchParams({
    since: String(args.since),
    link_id: args.linkId,
    limit: String(Math.min(args.limit ?? 100, MAX_POLL_LIMIT)),
  });
  return btFetch('GET', 'events', {
    query,
    parse: (raw) => {
      const page = EventPage.parse(raw);
      return { events: page.events, nextSince: page.next_since, hasMore: page.has_more };
    },
  });
}

/** For logging a refusal without putting client data in it (§6: `detail` is for a developer). */
export function logBtFailure(where: string, result: Extract<BtResult<unknown>, { ok: false }>): void {
  logger.warn(
    { where, status: result.status, permanent: result.permanent, error: result.error },
    '[bridge] Best Trainer call failed',
  );
}

/** Narrowing helper so callers can map a transport failure onto a contract error code. */
export function btErrorCode(result: Extract<BtResult<unknown>, { ok: false }>): BridgeErrorCode {
  if (result.status === 403) return 'link_revoked';
  if (result.status === 400) return 'schema_invalid';
  if (result.status === 409) return 'conflict';
  if (result.status === 429) return 'rate_limited';
  return 'unauthorized';
}
