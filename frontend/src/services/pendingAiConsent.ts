/**
 * The AI answer given on the privacy screen.
 *
 * That screen comes before sign-in, so there is no account to record the
 * answer on yet. A yes is kept on the device with the time it was given and
 * the consent text version shown, and written to `user_settings` through
 * `setAiConsent` once a session exists — on sign-in, on app start, and before
 * the first run's welcome scan, whichever comes first. The record is removed
 * once the server has it, so it is written once; a failed write leaves it for
 * the next attempt.
 *
 * A no is not kept: "never asked" and "declined" refuse AI the same way, and
 * the feature the user later taps asks again.
 *
 * The account's own answer wins when it was given after this one, so an older
 * yes on this phone never overwrites a later choice made elsewhere.
 */

import { STORAGE_KEYS } from '@/config/constants';
import { getStorage } from '@/utils/storage';

export interface PendingAiConsent {
  accepted: true;
  /** When the user tapped, on this device's clock. */
  at: string;
  /** The consent text version the user was shown. */
  version: string;
}

interface ServerAiConsent {
  accepted: boolean | null;
  at: string | null;
  version: string | null;
}

/** Record the privacy screen's AI answer: a yes is kept until it is written, a no clears an earlier yes. */
export async function rememberAiConsentAnswer(accepted: boolean): Promise<void> {
  try {
    if (!accepted) {
      await getStorage().removeItem(STORAGE_KEYS.PENDING_AI_CONSENT);
      return;
    }
    const { AI_CONSENT_VERSION } = require('./consentApi') as typeof import('./consentApi');
    const record: PendingAiConsent = { accepted: true, at: new Date().toISOString(), version: AI_CONSENT_VERSION };
    await getStorage().setItem(STORAGE_KEYS.PENDING_AI_CONSENT, JSON.stringify(record));
  } catch (error) {
    console.warn('[AIConsent] Could not keep the privacy screen answer:', error);
    return;
  }
  void applyPendingAiConsent();
}

export async function readPendingAiConsent(): Promise<PendingAiConsent | null> {
  try {
    const raw = await getStorage().getItem(STORAGE_KEYS.PENDING_AI_CONSENT);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.accepted === true && typeof parsed.at === 'string' && typeof parsed.version === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

async function clearPendingAiConsent(): Promise<void> {
  try {
    await getStorage().removeItem(STORAGE_KEYS.PENDING_AI_CONSENT);
  } catch {
    // Harmless: the next attempt finds the yes already on the account and drops it.
  }
}

/** The account already holds this yes, or an answer given after it. */
function accountAnswerStands(server: ServerAiConsent, pending: PendingAiConsent): boolean {
  if (server.accepted === true && server.version === pending.version) return true;
  if (server.accepted === null || !server.at) return false;
  return Date.parse(server.at) >= Date.parse(pending.at);
}

let inFlight: Promise<boolean> | null = null;
/** The account a pending yes was written to in this app session. */
let appliedFor: string | null = null;

/**
 * Write a pending yes to the signed-in account. Resolves true when the
 * account's answer is yes because of it, now or earlier in this session.
 * Concurrent callers share one attempt.
 */
export function applyPendingAiConsent(): Promise<boolean> {
  if (inFlight) return inFlight;
  inFlight = apply().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function apply(): Promise<boolean> {
  let userId: string | undefined;
  try {
    const { useAuthStore } = require('@/store/useAuthStore');
    const { user, session } = useAuthStore.getState();
    if (!session?.access_token) return false;
    userId = user?.id;
  } catch {
    return false;
  }
  if (!userId) return false;

  const pending = await readPendingAiConsent();
  if (!pending) return appliedFor === userId;

  try {
    // The account's settings first: a settings read landing after the local
    // yes would put the server's "never asked" back over it.
    const { useUserStore } = require('@/store/useUserStore');
    await useUserStore.getState().fetchSettings(userId);

    const { fetchConsent } = require('./consentApi') as typeof import('./consentApi');
    const current = await fetchConsent();
    if (!current.ok) return false;
    if (accountAnswerStands(current.data.ai, pending)) {
      await clearPendingAiConsent();
      if (current.data.ai.accepted !== true) return false;
      appliedFor = userId;
      return true;
    }

    const { setAiConsent } = require('./aiConsentGate') as typeof import('./aiConsentGate');
    if (!(await setAiConsent(true))) return false;
    await clearPendingAiConsent();
    appliedFor = userId;
    return true;
  } catch (error) {
    console.warn('[AIConsent] Could not record the privacy screen answer:', error);
    return false;
  }
}

/** Test seam: forget what this session has written. */
export function resetPendingAiConsentSession(): void {
  appliedFor = null;
  inFlight = null;
}
