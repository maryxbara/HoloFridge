/**
 * The Day 21 Chef's gift (academy_gifts, one row per account): the whole of
 * Premium for 7 days ('premium.week', 16 Nov), or, for a gift claimed before
 * it, one Premium feature. While a single-feature gift lasts that feature
 * answers with Premium's rule and Premium's limits; every other feature keeps
 * the user's own plan. While a Premium week lasts the user is on Premium
 * (getUserPlan), and every feature key answers as Premium here too.
 *
 * A gift row that cannot be read counts as no gift, so a failed lookup can only
 * ever leave a user on their own plan. Expiry is compared on every check, not
 * cached, so a gift closes the moment it ends.
 */

import { supabase } from '../config/supabase.js';
import { setAiUsagePlan } from './aiUsageContext.js';
import type { PlanId } from './userTier.js';

/** Every gate key a gift opens. The meal plan gift also opens the plan routes and their counters. */
export const GIFT_COVERS: Record<string, readonly string[]> = {
  'recipes.ai_generate_from_products': ['recipes.ai_generate_from_products'],
  'mealplan.personal_request': ['mealplan.personal_request', 'mealplan.personal_generate', 'mealplan.base_generate', 'mealplan.legacy'],
  'scan.barcode': ['scan.barcode'],
  'chat.premium_holo': ['chat.premium_holo'],
};

/** The whole of Premium for 7 days. Not an AI gift: each AI feature still asks for consent when it is used. */
export const PREMIUM_WEEK = 'premium.week';

/** The AI gifts; claiming one needs the user's AI consent, like using it does. */
export const AI_GIFTS: readonly string[] = ['recipes.ai_generate_from_products', 'mealplan.personal_request', 'chat.premium_holo'];

const GIFT_FRESH_MS = 60_000;
type Gift = { feature_key: string; expires_at: string } | null;
const giftCache = new Map<string, { gift: Gift; at: number }>();

/** Forget the cached gift; call after a claim. */
export function invalidateUserGift(userId: string): void {
  giftCache.delete(userId);
}

/** Test seam. */
export function resetGiftCache(): void {
  giftCache.clear();
}

async function readGift(userId: string): Promise<Gift> {
  const cached = giftCache.get(userId);
  if (cached && Date.now() - cached.at < GIFT_FRESH_MS) return cached.gift;
  try {
    const { data, error } = await supabase
      .from('academy_gifts')
      .select('feature_key, expires_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return null;
    const gift: Gift = data && typeof data.feature_key === 'string' && typeof data.expires_at === 'string' ? { feature_key: data.feature_key, expires_at: data.expires_at } : null;
    giftCache.set(userId, { gift, at: Date.now() });
    return gift;
  } catch {
    return null;
  }
}

/** The gifted feature key when the user's gift covers `featureKey` right now. */
export async function activeGiftFor(userId: string, featureKey: string, now: Date = new Date()): Promise<string | null> {
  const gift = await readGift(userId);
  if (!gift || !(new Date(gift.expires_at).getTime() > now.getTime())) return null;
  if (gift.feature_key === PREMIUM_WEEK) return PREMIUM_WEEK;
  return GIFT_COVERS[gift.feature_key]?.includes(featureKey) ? gift.feature_key : null;
}

/** When the user's Premium week ends (ISO), or null when there is none open right now. */
export async function premiumWeekEndsAt(userId: string, now: Date = new Date()): Promise<string | null> {
  const gift = await readGift(userId);
  if (!gift || gift.feature_key !== PREMIUM_WEEK) return null;
  return new Date(gift.expires_at).getTime() > now.getTime() ? gift.expires_at : null;
}

/**
 * The plan whose rule applies to `featureKey` for this user: their own plan,
 * or Premium while a gift covers the feature. Premium itself is never read
 * against the gift table.
 */
export async function giftedPlan(userId: string, plan: PlanId, featureKey: string): Promise<PlanId> {
  if (plan === 'premium') return plan;
  return (await activeGiftFor(userId, featureKey)) ? 'premium' : plan;
}

/**
 * giftedPlan for a request that is about to use the feature. A gifted request
 * is also marked Premium on its AI-usage context, so the paid-call guard and
 * the Premium spend caps apply to it exactly as they do to a Premium user.
 */
export async function openForRequest(userId: string, plan: PlanId, featureKey: string): Promise<PlanId> {
  const effective = await giftedPlan(userId, plan, featureKey);
  if (effective !== plan) setAiUsagePlan(effective);
  return effective;
}
