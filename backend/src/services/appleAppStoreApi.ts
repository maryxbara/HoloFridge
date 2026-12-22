/**
 * Apple App Store Server API client (modern replacement for verifyReceipt).
 *
 * Apple deprecated the legacy `/verifyReceipt` endpoint. The modern flow:
 *   1. Generate an ES256 JWT signed with your App Store Connect API key.
 *   2. Call GET /inApps/v1/transactions/{transactionId}.
 *   3. The response body contains a `signedTransactionInfo` JWS.
 *   4. Decode the JWS payload (we trust Apple's signature — verifying the full
 *      x5c chain is recommended for production but kept simple here).
 *
 * Env vars required:
 *   APPLE_KEY_ID         — Key ID shown in App Store Connect.
 *   APPLE_ISSUER_ID      — Issuer ID for your App Store Connect team.
 *   APPLE_BUNDLE_ID      — Your app bundle id.
 *   APPLE_PRIVATE_KEY    — Contents of the .p8 file (keep newlines!).
 *   APPLE_ENVIRONMENT    — 'production' (default) or 'sandbox'.
 */

import crypto from 'crypto';
import { logger } from '../utils/logger.js';

const APPLE_BASE_URL_PRODUCTION = 'https://api.storekit.itunes.apple.com';
const APPLE_BASE_URL_SANDBOX = 'https://api.storekit-sandbox.itunes.apple.com';

interface AppleDecodedTransaction {
  transactionId?: string;
  originalTransactionId?: string;
  productId?: string;
  bundleId?: string;
  purchaseDate?: number;
  originalPurchaseDate?: number;
  expiresDate?: number;
  type?: string; // "Auto-Renewable Subscription", etc.
  revocationDate?: number;
  revocationReason?: number;
  environment?: 'Production' | 'Sandbox';
}

export interface AppleVerificationResult {
  ok: boolean;
  /** True when the transaction is neither revoked nor past its expiry. */
  isActive: boolean;
  expiryMs?: number;
  productId?: string;
  originalTransactionId?: string;
  transaction?: AppleDecodedTransaction;
  rawResponse?: unknown;
  error?: string;
}

export function isAppleAppStoreApiConfigured(): boolean {
  return !!(
    process.env.APPLE_KEY_ID &&
    process.env.APPLE_ISSUER_ID &&
    process.env.APPLE_BUNDLE_ID &&
    process.env.APPLE_PRIVATE_KEY
  );
}

function base64UrlEncode(input: string | Buffer): string {
  return (Buffer.isBuffer(input) ? input : Buffer.from(input))
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/**
 * Mint a short-lived ES256 JWT for the App Store Server API.
 * Apple requires: alg=ES256, kid=key id, iss=issuer id, aud=appstoreconnect-v1,
 * bid=bundle id, iat=now, exp <= now + 1h.
 */
function buildAppleJwt(): string {
  // Trimmed because a newline or space pasted into a dashboard env var lands
  // verbatim inside kid/iss/bid, and Apple answers that with a bare 401.
  const keyId = process.env.APPLE_KEY_ID!.trim();
  const issuerId = process.env.APPLE_ISSUER_ID!.trim();
  const bundleId = process.env.APPLE_BUNDLE_ID!.trim();
  const privateKey = process.env.APPLE_PRIVATE_KEY!.trim().replace(/\\n/g, '\n');

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'ES256', kid: keyId, typ: 'JWT' };
  const payload = {
    iss: issuerId,
    iat: now,
    exp: now + 20 * 60, // 20 minutes is generous; Apple max is 1 hour
    aud: 'appstoreconnect-v1',
    bid: bundleId,
  };

  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;

  const keyObject = crypto.createPrivateKey(privateKey);
  const signer = crypto.createSign('SHA256');
  signer.update(unsigned);
  signer.end();
  // ES256 requires the IEEE P1363 (r||s) format, not the DER ASN.1 the Node
  // signer emits by default. Node 16+ accepts `dsaEncoding: 'ieee-p1363'`.
  const signature = signer.sign({ key: keyObject, dsaEncoding: 'ieee-p1363' });
  return `${unsigned}.${base64UrlEncode(signature)}`;
}

/**
 * Decode the JWS payload returned by Apple. Apple signs every payload itself,
 * so for now we trust the JWS without verifying the embedded x5c chain. For
 * truly hardened production deployments, validate the chain against Apple's
 * root CA published at https://www.apple.com/certificateauthority/.
 */
function decodeJws(jws: string): AppleDecodedTransaction | null {
  try {
    const parts = jws.split('.');
    if (parts.length < 2) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload as AppleDecodedTransaction;
  } catch (err) {
    logger.warn({ err }, 'Failed to decode Apple JWS payload');
    return null;
  }
}

/**
 * Decode a StoreKit 2 signed transaction. `react-native-iap` hands the client
 * this JWS as the purchase token, so it is what arrives as the `receipt` on an
 * iOS verify call. Exported so callers can recover a transaction id without a
 * round trip to Apple; the result is client-supplied and must never be trusted
 * as proof of purchase on its own.
 */
export function decodeAppleTransactionJws(jws: string): AppleDecodedTransaction | null {
  return decodeJws(jws);
}

/**
 * Reduce a decoded transaction to the same shape the Google Play client
 * returns, so both platforms are judged by one rule: the store says this
 * purchase is ours, unrevoked, and not yet expired.
 */
function toVerificationResult(
  transaction: AppleDecodedTransaction | null,
  rawResponse: unknown,
): AppleVerificationResult {
  if (!transaction) {
    return { ok: false, isActive: false, rawResponse, error: 'Could not decode transaction' };
  }

  // Google scopes its lookup to the package name in the request URL; Apple's
  // endpoint doesn't, so reject a transaction minted for a different app.
  const expectedBundleId = process.env.APPLE_BUNDLE_ID;
  if (expectedBundleId && transaction.bundleId && transaction.bundleId !== expectedBundleId) {
    return {
      ok: false,
      isActive: false,
      transaction,
      rawResponse,
      error: `Bundle id mismatch: ${transaction.bundleId}`,
    };
  }

  const isRevoked = transaction.revocationDate != null && transaction.revocationDate > 0;
  const isExpired = transaction.expiresDate != null && transaction.expiresDate <= Date.now();

  return {
    ok: true,
    isActive: !isRevoked && !isExpired,
    expiryMs: transaction.expiresDate,
    productId: transaction.productId,
    originalTransactionId: transaction.originalTransactionId ?? transaction.transactionId,
    transaction,
    rawResponse,
  };
}

/**
 * Apple's Server API is eventually consistent: a lookup fired immediately
 * after purchase can 404 before the transaction has propagated. Back off and
 * ask again rather than telling the user their purchase does not exist.
 */
const APPLE_LOOKUP_RETRY_DELAYS_MS = [1000, 2000, 4000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type AppleLookupFailure = { status?: number; body: string; retryable: boolean };
type AppleLookupOutcome<T> =
  | { kind: 'success'; result: T }
  | { kind: 'failure'; failure: AppleLookupFailure };

function fetchFromApple(baseUrl: string, path: string, jwt: string): Promise<Response> {
  return fetch(`${baseUrl}${path}`, { method: 'GET', headers: { Authorization: `Bearer ${jwt}` } });
}

/**
 * 404 means "not there yet", 5xx means "Apple is unwell" — both are worth
 * another ask. 401/403 mean our key or issuer id is wrong, and a retry only
 * delays the moment someone notices.
 */
function isRetryableStatus(status: number): boolean {
  return status === 404 || status >= 500;
}

async function readFailure(res: Response, retryable: boolean): Promise<AppleLookupFailure> {
  const body = await res.text().catch(() => '');
  return { status: res.status, body, retryable };
}

/** One full lookup pass: the configured environment, then the other one. */
async function attemptAppleLookup<T>(path: string, jwt: string, parse: (body: any) => T): Promise<AppleLookupOutcome<T>> {
  const baseUrl = process.env.APPLE_ENVIRONMENT === 'sandbox'
    ? APPLE_BASE_URL_SANDBOX
    : APPLE_BASE_URL_PRODUCTION;

  try {
    const r = await fetchFromApple(baseUrl, path, jwt);

    if (r.ok) {
      return { kind: 'success', result: parse(await r.json()) };
    }

    // 404 from production but signed in sandbox is normal; try the other
    // environment before giving up. Apple recommends this exact pattern.
    // 401 joins it because production rejects the credential outright until
    // the app is live on the App Store, so pre-launch it means "wrong host",
    // not "wrong key". This is one fallback, not a retry — the backoff loop
    // still treats 401 as terminal.
    if ((r.status === 404 || r.status === 401) && process.env.APPLE_ENVIRONMENT !== 'sandbox') {
      const sandboxRes = await fetchFromApple(APPLE_BASE_URL_SANDBOX, path, jwt);
      if (sandboxRes.ok) {
        return { kind: 'success', result: parse(await sandboxRes.json()) };
      }
      // Judge the pass by whichever environment answered last, so a 403 from
      // sandbox surfaces as a key problem instead of hiding behind a 404.
      return {
        kind: 'failure',
        failure: await readFailure(sandboxRes, isRetryableStatus(sandboxRes.status)),
      };
    }

    return { kind: 'failure', failure: await readFailure(r, isRetryableStatus(r.status)) };
  } catch (err: any) {
    // fetch rejects on transport trouble, which is exactly what backoff is for.
    // A SyntaxError is a malformed body from Apple; asking again won't fix it.
    return {
      kind: 'failure',
      failure: { body: err?.message || 'Unknown error', retryable: !(err instanceof SyntaxError) },
    };
  }
}

/**
 * Look up a transaction by its ID. Used in two flows:
 *   - Client purchase: client sends transactionId, we ask Apple for the
 *     authoritative state.
 *   - ASN2 webhook: payload contains transactionId, we re-fetch to get the
 *     freshest state (Apple recommends this rather than trusting the
 *     notification body alone).
 */
export async function getAppleTransaction(transactionId: string): Promise<AppleVerificationResult> {
  if (!isAppleAppStoreApiConfigured()) {
    return { ok: false, isActive: false, error: 'Apple App Store Server API not configured' };
  }

  // Minted once: the whole retry window is 7s, well inside the 20m expiry, and
  // a mint failure is a bad .p8 rather than something a retry can fix.
  let jwt: string;
  try {
    jwt = buildAppleJwt();
  } catch (err: any) {
    logger.error({ err }, 'getAppleTransaction could not mint an Apple JWT');
    return { ok: false, isActive: false, error: err?.message || 'Unknown error' };
  }

  const outcome = await lookupWithBackoff(
    `/inApps/v1/transactions/${encodeURIComponent(transactionId)}`,
    jwt,
    (body: { signedTransactionInfo?: string }) =>
      toVerificationResult(body.signedTransactionInfo ? decodeJws(body.signedTransactionInfo) : null, body),
    { transactionId },
  );
  if (outcome.kind === 'success') return outcome.result;

  const last = outcome.failure;
  logger.error(
    { transactionId, status: last.status, body: last.body.slice(0, 500) },
    'getAppleTransaction failed',
  );

  return { ok: false, isActive: false, error: describeFailure(last) };
}

/** Every pass, with the backoff between them, until one succeeds or a failure is not worth repeating. */
async function lookupWithBackoff<T>(
  path: string,
  jwt: string,
  parse: (body: any) => T,
  logContext: Record<string, unknown>,
): Promise<AppleLookupOutcome<T>> {
  const totalAttempts = APPLE_LOOKUP_RETRY_DELAYS_MS.length + 1;
  let last: AppleLookupFailure = { body: 'Unknown error', retryable: false };

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    const outcome = await attemptAppleLookup(path, jwt, parse);
    if (outcome.kind === 'success') return outcome;

    last = outcome.failure;
    if (!last.retryable) break;

    const delayMs = APPLE_LOOKUP_RETRY_DELAYS_MS[attempt - 1];
    if (delayMs == null) break;

    logger.warn(
      { ...logContext, attempt, totalAttempts, status: last.status, delayMs },
      'Apple transaction lookup failed, retrying',
    );
    await sleep(delayMs);
  }
  return { kind: 'failure', failure: last };
}

function describeFailure(failure: AppleLookupFailure): string {
  return failure.status != null
    ? `Apple API ${failure.status}: ${failure.body.slice(0, 200)}`
    : failure.body;
}

/** `status` in Apple's Get All Subscription Statuses answer. */
export const APPLE_SUBSCRIPTION_STATUS = {
  ACTIVE: 1,
  EXPIRED: 2,
  BILLING_RETRY: 3,
  BILLING_GRACE_PERIOD: 4,
  REVOKED: 5,
} as const;

interface AppleDecodedRenewalInfo {
  originalTransactionId?: string;
  autoRenewProductId?: string;
  autoRenewStatus?: number;
  isInBillingRetryPeriod?: boolean;
  gracePeriodExpiresDate?: number;
}

export interface AppleSubscriptionStatusResult {
  ok: boolean;
  /** Apple answered, in both environments, that it has no such subscription. */
  notFound?: boolean;
  /**
   * Apple could not be asked: transport failure or a 5xx after every retry.
   * Not set for an answer that asking again will not change (404, 401/403, a
   * malformed body, a missing credential).
   */
  unreachable?: boolean;
  /** One of APPLE_SUBSCRIPTION_STATUS. */
  status?: number;
  productId?: string;
  expiryMs?: number;
  gracePeriodExpiresMs?: number;
  /** Renewal info autoRenewStatus: 1 renews at period end, 0 does not. */
  autoRenewStatus?: number;
  transaction?: AppleDecodedTransaction;
  rawResponse?: unknown;
  error?: string;
}

interface AppleSubscriptionStatusesBody {
  bundleId?: string;
  data?: Array<{
    lastTransactions?: Array<{
      originalTransactionId?: string;
      status?: number;
      signedTransactionInfo?: string;
      signedRenewalInfo?: string;
    }>;
  }>;
}

function toSubscriptionStatusResult(
  originalTransactionId: string,
  body: AppleSubscriptionStatusesBody,
): AppleSubscriptionStatusResult {
  const expectedBundleId = process.env.APPLE_BUNDLE_ID;
  if (expectedBundleId && body.bundleId && body.bundleId !== expectedBundleId) {
    return { ok: false, rawResponse: body, error: `Bundle id mismatch: ${body.bundleId}` };
  }
  const last = (body.data ?? [])
    .flatMap((group) => group.lastTransactions ?? [])
    .find((entry) => entry.originalTransactionId === originalTransactionId);
  if (!last) {
    return { ok: false, notFound: true, rawResponse: body, error: 'No subscription for this original transaction id' };
  }
  const transaction = last.signedTransactionInfo ? decodeJws(last.signedTransactionInfo) : null;
  const renewal = last.signedRenewalInfo
    ? (decodeJws(last.signedRenewalInfo) as AppleDecodedRenewalInfo | null)
    : null;
  return {
    ok: true,
    status: last.status,
    productId: transaction?.productId,
    expiryMs: transaction?.expiresDate,
    gracePeriodExpiresMs: renewal?.gracePeriodExpiresDate,
    autoRenewStatus: renewal?.autoRenewStatus,
    transaction: transaction ?? undefined,
    rawResponse: body,
  };
}

/**
 * The current state of a whole subscription, by any of its transaction ids.
 *
 * Unlike getAppleTransaction, which answers for the one transaction it is
 * given, this reports the latest transaction and the renewal state — so it is
 * what tells a renewed subscription from an expired one when all we hold is the
 * original transaction id, and it carries the billing grace period end. Same
 * credential, same production → sandbox fallback, same backoff.
 */
export async function getAppleSubscriptionStatus(originalTransactionId: string): Promise<AppleSubscriptionStatusResult> {
  if (!isAppleAppStoreApiConfigured()) {
    return { ok: false, error: 'Apple App Store Server API not configured' };
  }

  let jwt: string;
  try {
    jwt = buildAppleJwt();
  } catch (err: any) {
    logger.error({ err }, 'getAppleSubscriptionStatus could not mint an Apple JWT');
    return { ok: false, error: err?.message || 'Unknown error' };
  }

  const outcome = await lookupWithBackoff(
    `/inApps/v1/subscriptions/${encodeURIComponent(originalTransactionId)}`,
    jwt,
    (body: AppleSubscriptionStatusesBody) => toSubscriptionStatusResult(originalTransactionId, body),
    { originalTransactionId },
  );
  if (outcome.kind === 'success') return outcome.result;

  const last = outcome.failure;
  logger.error(
    { originalTransactionId, status: last.status, body: last.body.slice(0, 500) },
    'getAppleSubscriptionStatus failed',
  );
  return {
    ok: false,
    notFound: last.status === 404,
    unreachable: last.status == null ? last.retryable : last.status >= 500,
    error: describeFailure(last),
  };
}

/**
 * Decode an ASN2 notification body. Apple sends a signed JWS in the
 * `signedPayload` field; the payload contains a `signedTransactionInfo` and
 * `signedRenewalInfo` (also JWSes).
 */
export interface AppleNotificationPayload {
  notificationType?: string;
  subtype?: string;
  notificationUUID?: string;
  data?: {
    appAppleId?: number;
    bundleId?: string;
    environment?: 'Production' | 'Sandbox';
    signedTransactionInfo?: string;
    signedRenewalInfo?: string;
  };
}

export function decodeAppleNotification(signedPayload: string): {
  notification: AppleNotificationPayload | null;
  transaction: AppleDecodedTransaction | null;
} {
  try {
    const parts = signedPayload.split('.');
    if (parts.length < 2) return { notification: null, transaction: null };
    const notif = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as AppleNotificationPayload;
    const transaction = notif?.data?.signedTransactionInfo
      ? decodeJws(notif.data.signedTransactionInfo)
      : null;
    return { notification: notif, transaction };
  } catch (err) {
    logger.warn({ err }, 'Failed to decode Apple ASN2 notification');
    return { notification: null, transaction: null };
  }
}
