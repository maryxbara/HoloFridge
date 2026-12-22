/**
 * Signed requests, both directions (contract §4).
 *
 * No cookies, no bearer token, no IP allow-list standing in for authentication:
 * four headers and an HMAC over five lines. The verification order in
 * `verifyBridgeSignature` is the contract's, step for step, and each step exists
 * to refuse something the next one could not:
 *
 *   1. headers present and well-formed  → a malformed request never reaches a hash
 *   2. key id names a key we hold       → looked up, never tried in turn
 *   3. timestamp inside ±300 s          → a captured request expires on its own
 *   4. HMAC matches, in constant time   → nobody without the secret gets past here
 *   5. nonce claimed, insert-first      → and nobody with it gets past here twice
 *
 * Order 4 before 5 is what keeps the nonce table from being a denial-of-service
 * surface: only an authenticated request may write to it. Order 5 before any
 * other work is what stops two concurrent copies of one captured request from
 * both passing — the insert is the check.
 */

import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import {
  HEADER,
  MAX_ACTIVE_KEYS,
  SignedHeaders,
  type BridgeErrorCode,
  type SignatureParts,
  signRequest,
  timestampFresh,
  verifySignature,
} from './contract.js';

export interface BridgeKey {
  keyId: string;
  secret: string;
}

/** A key id is 3–64 of `a-z0-9_-`; a secret is 32 characters or more. */
const KEY_ID = /^[a-z0-9][a-z0-9_-]{2,63}$/;
const MIN_SECRET_LEN = 32;

/**
 * The active keys, in the order `BRIDGE_KEYS` lists them.
 *
 * `BRIDGE_KEYS=keyId1:secret1,keyId2:secret2`. Two are active at once, which is
 * what makes rotation ordinary rather than a flag day (contract §4.2): add the
 * new pair, switch the sender to it, delete the old pair a day later.
 *
 * A third pair is **ignored, not accepted**. Silently honouring it would let a
 * stale key that someone forgot to remove keep verifying indefinitely, which is
 * the one thing the two-key rule exists to prevent.
 *
 * Read on every call rather than cached at import: the tests set the variable per
 * case, and a boot that read it once would also need a restart to rotate.
 */
export function bridgeKeys(): BridgeKey[] {
  const raw = (process.env.BRIDGE_KEYS ?? '').trim();
  if (!raw) return [];

  const keys: BridgeKey[] = [];
  for (const pair of raw.split(',')) {
    const trimmed = pair.trim();
    if (!trimmed) continue;
    // Split on the first colon only: a secret may legitimately contain one.
    const colon = trimmed.indexOf(':');
    if (colon <= 0) continue;
    const keyId = trimmed.slice(0, colon).trim();
    const secret = trimmed.slice(colon + 1).trim();
    if (!KEY_ID.test(keyId) || secret.length < MIN_SECRET_LEN) continue;
    if (keys.some((k) => k.keyId === keyId)) continue;
    keys.push({ keyId, secret });
    if (keys.length === MAX_ACTIVE_KEYS) break;
  }
  return keys;
}

/** Without a key there is nothing to verify and nothing to sign: every bridge route answers 503. */
export const bridgeConfigured = (): boolean => bridgeKeys().length > 0;

/** Look one key up. Never iterate and try them all — that is what the key id is for. */
const findKey = (keyId: string): BridgeKey | undefined =>
  bridgeKeys().find((k) => k.keyId === keyId);

/** 16 random bytes, base64url: unique per key per window, which is all §4 asks. */
export const newNonce = (): string => randomBytes(16).toString('base64url');

/**
 * Sign an outbound request with the first pair listed, which is the sender's
 * current key. Returns null when nothing is configured, so a caller reports
 * "not set up" rather than sending an unsigned request.
 */
export function signOutbound(parts: SignatureParts): { keyId: string; signature: string } | null {
  const [key] = bridgeKeys();
  if (!key) return null;
  return { keyId: key.keyId, signature: signRequest(key.secret, parts) };
}

/** Every header an outbound signed request needs, nonce and timestamp included. */
export function outboundHeaders(
  method: string,
  path: string,
  body: string,
): Record<string, string> | null {
  const timestamp = `${Math.floor(Date.now() / 1000)}`;
  const nonce = newNonce();
  const signed = signOutbound({ method, path, timestamp, nonce, body });
  if (!signed) return null;
  return {
    'content-type': 'application/json',
    [HEADER.keyId]: signed.keyId,
    [HEADER.timestamp]: timestamp,
    [HEADER.nonce]: nonce,
    [HEADER.signature]: signed.signature,
  };
}

/**
 * Claim a nonce for this key, or report it as already seen.
 *
 * The insert is the check — see bridge_claim_nonce() in
 * 20260916120000_bridge_tables.sql. A database that cannot be reached returns
 * false, which refuses the request: a replay table that is failing open is not a
 * replay table, and the sender's own retry with a fresh nonce is the right
 * outcome.
 */
async function claimNonce(keyId: string, nonce: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('bridge_claim_nonce', {
      p_key_id: keyId,
      p_nonce: nonce,
    });
    if (error) {
      logger.error({ err: error, keyId }, '[bridge] nonce claim failed, refusing request');
      return false;
    }
    return data === true;
  } catch (err) {
    logger.error({ err, keyId }, '[bridge] nonce claim threw, refusing request');
    return false;
  }
}

export interface VerifiedBridgeRequest extends Request {
  /** The raw body as it arrived. Parse this, never a re-serialisation of it. */
  bridgeBody?: string;
  bridgeKeyId?: string;
}

const refuse = (res: Response, status: number, error: BridgeErrorCode, detail: string | null = null) =>
  res.status(status).json({ error, detail });

/**
 * Verify a signed request, refusing at the first failure.
 *
 * Mounted with `express.raw({type: 'application/json'})` so `req.body` is the
 * bytes that arrived. Hashing a re-serialisation of a parsed object would produce
 * a different digest for the same request — key order, number formatting,
 * unicode escapes — and every signature would fail for reasons nobody could see.
 */
export async function verifyBridgeSignature(
  req: VerifiedBridgeRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!bridgeConfigured()) {
    // Not an authentication failure: there is no bridge here to authenticate to.
    res.status(503).json({ error: 'unauthorized', detail: 'bridge is not configured' });
    return;
  }

  // 1. All four headers present and well-formed.
  const headers = SignedHeaders.safeParse({
    'x-holo-key-id': req.header(HEADER.keyId),
    'x-holo-timestamp': req.header(HEADER.timestamp),
    'x-holo-nonce': req.header(HEADER.nonce),
    'x-holo-signature': req.header(HEADER.signature),
  });
  if (!headers.success) {
    refuse(res, 401, 'unauthorized');
    return;
  }
  const {
    'x-holo-key-id': keyId,
    'x-holo-timestamp': timestamp,
    'x-holo-nonce': nonce,
    'x-holo-signature': signature,
  } = headers.data;

  // 2. The key id names a key we hold.
  const key = findKey(keyId);
  if (!key) {
    refuse(res, 401, 'unknown_key');
    return;
  }

  // 3. Inside the window. Five minutes each way covers clock skew and nothing else.
  if (!timestampFresh(timestamp)) {
    refuse(res, 401, 'timestamp_out_of_window');
    return;
  }

  // 4. The signature, compared in constant time over the bytes as received.
  const body = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const parts: SignatureParts = {
    method: req.method,
    // The path exactly as sent, mount prefix and query string included. Best
    // Trainer signs `${pathname}${search}` of the URL it POSTs to, which for a
    // HOLO_BRIDGE_URL carrying a prefix is that prefix plus the route.
    path: req.originalUrl,
    timestamp,
    nonce,
    body,
  };
  if (!verifySignature(key.secret, parts, signature)) {
    refuse(res, 401, 'signature_invalid');
    return;
  }

  // 5. The nonce, claimed before any other work.
  if (!(await claimNonce(keyId, nonce))) {
    refuse(res, 401, 'nonce_replayed');
    return;
  }

  // 6. Only now is the body worth parsing, and the route does that.
  req.bridgeBody = body;
  req.bridgeKeyId = keyId;
  next();
}
