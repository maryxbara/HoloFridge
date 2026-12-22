/**
 * Feature Entitlement Helpers
 * Pure functions for checking whether a plan allows a feature and its usage limits.
 */

import {
  type PlanId,
  type FeatureKey,
  type FeatureEntitlement,
  LIMIT_PERIOD_ORDER,
  PLAN_ENTITLEMENTS,
  giftOpens,
} from './plans';
import { filmBonus, filmPass } from '@/features/films/filmBonus';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface FeatureCheckResult {
  allowed: boolean;
  reason?: 'plan_locked' | 'limit_reached' | 'ai_cost_cap';
  requiredPlan?: PlanId;
  limit?: number;
  used?: number;
}

// ─── Plan Hierarchy ──────────────────────────────────────────────────────────

const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  standard: 1,
  premium: 2,
};

/** Tiers in ascending order — the order gates and upsells are resolved in. */
const PLAN_ORDER: PlanId[] = ['free', 'standard', 'premium'];

// ─── Core Helpers ────────────────────────────────────────────────────────────

function getEntitlement(plan: PlanId, featureKey: FeatureKey): FeatureEntitlement {
  return PLAN_ENTITLEMENTS[plan]?.[featureKey] ?? { allowed: false };
}

/**
 * Returns the minimum plan required to unlock a feature (ignoring limits).
 */
export function getRequiredPlan(featureKey: FeatureKey): PlanId {
  for (const plan of PLAN_ORDER) {
    const ent = getEntitlement(plan, featureKey);
    if (ent.allowed) return plan;
  }
  return 'premium';
}

/**
 * The allowance a feature sells on a plan, or null if unlimited.
 *
 * A feature can carry several caps; the longest period is the allowance, and
 * any shorter one next to it is a burst guard rather than the thing being sold.
 */
export function getFeatureLimit(plan: PlanId, featureKey: FeatureKey): number | null {
  const ent = getEntitlement(plan, featureKey);
  if (!ent.allowed) return 0;
  const period = LIMIT_PERIOD_ORDER.find((candidate) => ent.limits?.[candidate] != null);
  if (!period) return null;
  // Free with Holo films (2 Dec 2026): a watched film opens a little more for the month.
  return ent.limits![period]! + (plan === 'free' ? filmBonus(featureKey) : 0);
}

/**
 * Check whether a user on `userPlan` can use `featureKey` given their current usage.
 *
 * @param usageCounters - Map of featureKey -> current count for the relevant period.
 *                        Frontend fetches these from the server (read-only).
 */
export function canUseFeature(
  userPlan: PlanId,
  featureKey: FeatureKey,
  usageCounters?: Record<string, number>,
): FeatureCheckResult {
  const own = getEntitlement(userPlan, featureKey).allowed;
  // A gift opens Premium's rule; a Holo film opens Standard's for 24 hours (Free only, 4 Dec 2026).
  const plan: PlanId = !own && giftOpens(featureKey) ? 'premium' : !own && userPlan === 'free' && filmPass(featureKey) && getEntitlement('standard', featureKey).allowed ? 'standard' : userPlan;
  const ent = getEntitlement(plan, featureKey);

  if (!ent.allowed) {
    return {
      allowed: false,
      reason: 'plan_locked',
      requiredPlan: getRequiredPlan(featureKey),
    };
  }

  // The allowance only. A feature's shorter burst cap is counted in its own row,
  // which the app is not sent, so the server stays the authority on that one.
  const limit = getFeatureLimit(plan, featureKey);

  if (limit != null && usageCounters) {
    const used = usageCounters[featureKey] ?? 0;
    if (used >= limit) {
      return {
        allowed: false,
        reason: 'limit_reached',
        requiredPlan: nextPlanWithHigherLimit(plan, featureKey),
        limit,
        used,
      };
    }
  }

  return { allowed: true, limit: limit ?? undefined, used: usageCounters?.[featureKey] };
}

/**
 * Find the next tier that has a higher (or unlimited) limit for the feature.
 * Returns `undefined` when no tier would raise it — the caller must not offer an
 * upgrade in that case, since buying one would change nothing.
 */
export function nextPlanWithHigherLimit(currentPlan: PlanId, featureKey: FeatureKey): PlanId | undefined {
  const currentLimit = getFeatureLimit(currentPlan, featureKey);

  for (const plan of PLAN_ORDER) {
    if (PLAN_RANK[plan] <= PLAN_RANK[currentPlan]) continue;
    const ent = getEntitlement(plan, featureKey);
    if (!ent.allowed) continue;
    const planLimit = getFeatureLimit(plan, featureKey) ?? Infinity;
    if (currentLimit === null || planLimit > (currentLimit ?? 0)) {
      return plan;
    }
  }
  return undefined;
}
