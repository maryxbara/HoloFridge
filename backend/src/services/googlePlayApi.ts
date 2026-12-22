/**
 * Google Play Developer API client.
 *
 * Two paths:
 *   - `getSubscriptionV2(purchaseToken)` — modern, account-centric replacement
 *     for purchases.subscriptions.get. Returns the full subscription state for
 *     all line items.
 *   - `acknowledgePurchase(productId, token)` — once we've validated and
 *     activated a purchase we must acknowledge it within 3 days or Google
 *     will refund the user automatically.
 */

import crypto from 'crypto';
import { logger } from '../utils/logger.js';

interface GoogleServiceAccount {
  client_email: string;
  private_key: string;
}

function getServiceAccount(): GoogleServiceAccount | null {
  const json = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!json) return null;
  try {
    return JSON.parse(json) as GoogleServiceAccount;
  } catch (err) {
    logger.error({ err }, 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not valid JSON');
    return null;
  }
}

export function isGooglePlayApiConfigured(): boolean {
  return !!getServiceAccount();
}

async function fetchAccessToken(sa: GoogleServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };
  const b64url = (s: string | Buffer) =>
    (Buffer.isBuffer(s) ? s : Buffer.from(s))
      .toString('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');

  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claim))}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = b64url(signer.sign(sa.private_key.replace(/\\n/g, '\n')));
  const jwt = `${unsigned}.${signature}`;

  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }).toString(),
  });
  if (!r.ok) {
    throw new Error(`Google token endpoint ${r.status}: ${await r.text().catch(() => '')}`);
  }
  const json = (await r.json()) as { access_token?: string };
  if (!json.access_token) throw new Error('No access_token in response');
  return json.access_token;
}

// Cache the bearer for ~50 min. The token is valid for 60 min.
let cachedToken: { value: string; expiresAt: number } | null = null;
async function getAccessToken(): Promise<string | null> {
  const sa = getServiceAccount();
  if (!sa) return null;
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  const token = await fetchAccessToken(sa);
  cachedToken = { value: token, expiresAt: Date.now() + 50 * 60 * 1000 };
  return token;
}

const PACKAGE = (process.env.ANDROID_PACKAGE_NAME || 'com.holofridge.app').trim();

export interface GoogleSubscriptionV2Result {
  ok: boolean;
  /** True when the subscription state is one of ACTIVE / IN_GRACE_PERIOD */
  isActive: boolean;
  expiryMs?: number;
  state?: string;       // SUBSCRIPTION_STATE_ACTIVE, _CANCELED, etc.
  productId?: string;
  /** lineItems[0].autoRenewingPlan.autoRenewEnabled; unset when there is no auto-renewing plan. */
  autoRenewEnabled?: boolean;
  rawResponse?: unknown;
  error?: string;
  /** Google answered that it has no subscription for this purchase token. */
  notFound?: boolean;
}

/**
 * Modern purchases.subscriptionsv2.get. Returns the account-level
 * subscription state, including all line items.
 */
export async function getSubscriptionV2(purchaseToken: string): Promise<GoogleSubscriptionV2Result> {
  if (!isGooglePlayApiConfigured()) {
    return { ok: false, isActive: false, error: 'Google Play API not configured' };
  }
  try {
    const accessToken = await getAccessToken();
    if (!accessToken) return { ok: false, isActive: false, error: 'No access token' };

    const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(PACKAGE)}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`;
    const r = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!r.ok) {
      const text = await r.text().catch(() => '');
      return {
        ok: false,
        isActive: false,
        notFound: r.status === 404 || r.status === 410,
        error: `Google API ${r.status}: ${text.slice(0, 200)}`,
      };
    }
    const body = await r.json() as {
      subscriptionState?: string;
      lineItems?: Array<{
        productId?: string;
        expiryTime?: string;
        autoRenewingPlan?: { autoRenewEnabled?: boolean };
      }>;
    };
    const state = body.subscriptionState;
    const isActive = state === 'SUBSCRIPTION_STATE_ACTIVE' || state === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD';
    const firstItem = body.lineItems?.[0];
    const expiryMs = firstItem?.expiryTime ? new Date(firstItem.expiryTime).getTime() : undefined;

    return {
      ok: true,
      isActive,
      state,
      productId: firstItem?.productId,
      expiryMs,
      // Google's JSON leaves a false boolean out, so a cancelled plan arrives
      // as `autoRenewingPlan: {}`.
      autoRenewEnabled: firstItem?.autoRenewingPlan
        ? firstItem.autoRenewingPlan.autoRenewEnabled === true
        : undefined,
      rawResponse: body,
    };
  } catch (err: any) {
    logger.error({ err }, 'getSubscriptionV2 failed');
    return { ok: false, isActive: false, error: err?.message || 'Unknown error' };
  }
}

/**
 * Acknowledge a subscription purchase. Required within 3 days or Google
 * automatically refunds the user.
 */
export async function acknowledgeSubscription(productId: string, purchaseToken: string): Promise<boolean> {
  if (!isGooglePlayApiConfigured()) return false;
  try {
    const accessToken = await getAccessToken();
    if (!accessToken) return false;
    const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(PACKAGE)}/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
    const r = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    return r.ok;
  } catch (err) {
    logger.warn({ err }, 'acknowledgeSubscription failed');
    return false;
  }
}
