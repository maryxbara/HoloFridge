/**
 * The trial offer sheet: what the first run ends on instead of the full plan
 * page (PricingScreen renders it for these sources).
 *
 * It sells one product, Premium yearly, and says what the store says about it:
 * the price is the store's own string, the trial is shown only when the store
 * reports a free trial this account may start, and an account that has held a
 * plan is never promised one.
 */

import type { StorePrice } from '@/services/purchaseService';
import type { BillingInterval, PlanId } from './plans';

/**
 * 17 Nov 2026 (Mariia): no free trial in the app for now. Off, every source
 * opens the full plan page and no price shows a trial, even if the store still
 * reports an intro offer (remove it in App Store Connect / Play Console too).
 * The Day 21 Academy gift (three days of Premium) replaces it.
 */
export const FREE_TRIAL = { enabled: false };

/** Pricing sources that open the sheet; every other source keeps the full page. */
export const TRIAL_OFFER_SOURCES = ['post_wow', 'post_login_soft', 'chat_welcome'] as const;
export type TrialOfferSource = (typeof TRIAL_OFFER_SOURCES)[number];

export function isTrialOfferSource(source: unknown): source is TrialOfferSource {
  return FREE_TRIAL.enabled && (TRIAL_OFFER_SOURCES as readonly unknown[]).includes(source);
}

export const TRIAL_OFFER_PLAN: PlanId = 'premium';
export const TRIAL_OFFER_INTERVAL: BillingInterval = 'monthly'; // 1 Dec 2026: monthly only

export type TrialOffer =
  /** The store has not answered yet. */
  | { kind: 'loading' }
  /** The store answered without this product: nothing can be bought here. */
  | { kind: 'unavailable' }
  /** `days` is null when the store reports the trial but not its length: the copy then names no number. */
  | { kind: 'trial'; days: number | null; price: string }
  | { kind: 'billed'; price: string };

export function trialOffer(
  price: StorePrice | undefined,
  pricesLoaded: boolean,
  hasHeldPlan: boolean,
): TrialOffer {
  if (!price?.display) return pricesLoaded ? { kind: 'unavailable' } : { kind: 'loading' };
  const intro = hasHeldPlan || !FREE_TRIAL.enabled ? null : price.introOffer ?? null;
  if (intro?.kind === 'free_trial') {
    return { kind: 'trial', days: intro.days ?? null, price: price.display };
  }
  return { kind: 'billed', price: price.display };
}
