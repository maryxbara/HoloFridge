/**
 * RevenueCat next to our own purchase flow. react-native-iap still buys and the
 * backend still verifies and grants access; RevenueCat only records each
 * purchase (purchases are completed by the app) so it can send trial and
 * subscription events to Meta server-side. Customers are keyed by the
 * Supabase user ID.
 *
 * The two keys are RevenueCat's public SDK keys, which are made to ship in an
 * app; the secret `sk_` keys never belong here.
 */

import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { attachRevenueCat } from '@/analytics/attribution';

type PurchasesModule = typeof import('react-native-purchases');

const API_KEY =
  (Platform.OS === 'ios'
    ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
    : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY) ?? '';

let purchases: PurchasesModule['default'] | null = null;
let currentUserId: string | null = null;

/** Once per launch, after the session is known. Anonymous until sign-in. */
export function configureRevenueCat(userId: string | null): void {
  if (purchases || !API_KEY) return;
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  if ((Constants as any).appOwnership === 'expo') return;
  try {
    const mod = require('react-native-purchases') as PurchasesModule;
    const P = mod.default;
    P.configure({
      apiKey: API_KEY,
      appUserID: userId ?? undefined,
      purchasesAreCompletedBy: {
        type: mod.PURCHASES_ARE_COMPLETED_BY_TYPE.MY_APP,
        storeKitVersion: mod.STOREKIT_VERSION.STOREKIT_2,
      },
    });
    purchases = P;
    currentUserId = userId;
    attachRevenueCat(P);
    if (Platform.OS === 'ios') enableSearchAdsAttribution(P);
  } catch {
    // Without RevenueCat, purchases still work; only Meta loses the event.
  }
}

/**
 * Apple Search Ads attribution: RevenueCat sends the AdServices token, which
 * does not depend on the ATT answer. It must never break configuration.
 */
function enableSearchAdsAttribution(P: PurchasesModule['default']): void {
  const warn = (error: unknown) => {
    try {
      const { captureMessage } = require('@/config/sentry') as typeof import('@/config/sentry');
      captureMessage('RevenueCat AdServices attribution not enabled', 'warning', {
        revenueCat: { error: error instanceof Error ? error.message : String(error) },
      });
    } catch {
      // Reporting is best effort too.
    }
  };
  try {
    Promise.resolve(P.enableAdServicesAttributionTokenCollection()).catch(warn);
  } catch (error) {
    warn(error);
  }
}

/** Follows sign-in and sign-out so RevenueCat customers match our users. */
export async function identifyRevenueCat(userId: string | null): Promise<void> {
  if (!purchases || userId === currentUserId) return;
  try {
    if (userId) await purchases.logIn(userId);
    else await purchases.logOut();
    currentUserId = userId;
  } catch {
    // Retried on the next auth change.
  }
}

/**
 * Tells RevenueCat about a purchase our own code just made. On iOS this must
 * finish before the transaction is finished.
 */
export async function recordStorePurchase(productId: string): Promise<void> {
  if (!purchases) return;
  try {
    if (Platform.OS === 'ios') await purchases.recordPurchase(productId);
    else await purchases.syncPurchasesForResult();
  } catch {
    // Best effort.
  }
}

/** RevenueCat's INTRO_ELIGIBILITY_STATUS_ELIGIBLE, should the SDK not expose the enum. */
const INTRO_ELIGIBILITY_STATUS_ELIGIBLE = 2;
const INTRO_ELIGIBILITY_TIMEOUT_MS = 4000;

export type IntroEligibilityAnswer =
  | { eligible: string[]; statuses: Record<string, number> }
  | { error: string };

/**
 * iOS: the products RevenueCat says this Apple ID may start an introductory
 * offer on. Asked per product, so the answer rests on each product's own
 * subscription group rather than on one we name; it works with purchases
 * completed by the app. An error when RevenueCat is not configured, fails or
 * does not answer in time — never a guess.
 */
export async function introOfferEligibility(productIds: string[]): Promise<IntroEligibilityAnswer> {
  if (!purchases) return { error: 'revenuecat not configured' };
  const P = purchases;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      P.checkTrialOrIntroductoryPriceEligibility(productIds),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('revenuecat eligibility timed out')), INTRO_ELIGIBILITY_TIMEOUT_MS);
      }),
    ]);
    const eligibleStatus = (P as any).INTRO_ELIGIBILITY_STATUS?.INTRO_ELIGIBILITY_STATUS_ELIGIBLE ?? INTRO_ELIGIBILITY_STATUS_ELIGIBLE;
    const statuses: Record<string, number> = {};
    for (const id of productIds) {
      const status = (result as Record<string, { status?: unknown }> | null)?.[id]?.status;
      if (typeof status === 'number') statuses[id] = status;
    }
    return { eligible: productIds.filter((id) => statuses[id] === eligibleStatus), statuses };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** After a restore, so RevenueCat sees subscriptions bought before it existed. */
export async function syncStorePurchases(): Promise<void> {
  if (!purchases) return;
  try {
    await purchases.syncPurchasesForResult();
  } catch {
    // Best effort.
  }
}
