/**
 * Tier resolution and the upgrade feature map (B4.5).
 *
 * Tier comes from the existing resolver (`utils/userTier.ts`: user_settings.plan_id
 * + subscriptions; 'family' maps to premium). This file adds the feature → minimum
 * tier map that the Holo upgrade features share with the app's widget registry,
 * and a guard that refuses below the minimum. Counted features (photo meals,
 * receipts) stay in the ENTITLEMENTS matrix with their limits; this map is for
 * features that are a plan boundary and nothing more.
 *
 * Started in S3 (kcal goal); S8 extends it with the Premium map (photo_meal,
 * activity, meal_plan, recipe_adapt, recipes_widget) and the health consent gate.
 */

import type { NextFunction, Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { getUserPlan, type PlanId } from '../utils/userTier.js';

export type Tier = PlanId;

export const TIER_ORDER: Record<Tier, number> = { free: 0, standard: 1, premium: 2 };

export const FEATURE_MIN_TIER = {
  kcal: 'standard',
  foods_search: 'standard',
  recipe_swaps: 'standard',
  photo_meal: 'premium',
  // Home widgets are on every plan; AI actions inside them stay Premium.
  activity: 'free',
  meal_plan: 'free',
  // Daily AI pick (`GET /recipes/suggestion/today`) — not the Home recipes widget.
  recipes_widget: 'premium',
  recipe_adapt: 'premium',
} as const satisfies Record<string, Tier>;

export type UpgradeFeature = keyof typeof FEATURE_MIN_TIER;

export function tierAtLeast(tier: Tier, min: Tier): boolean {
  return TIER_ORDER[tier] >= TIER_ORDER[min];
}

export function featureAllowed(feature: UpgradeFeature, tier: Tier): boolean {
  return tierAtLeast(tier, FEATURE_MIN_TIER[feature]);
}

/**
 * Plan gate for an upgrade feature. 401 without a user, 403 `feature_locked`
 * below the minimum tier (the same shape `requireFeature` answers, so the app's
 * paywall handling applies unchanged). A plan lookup that throws refuses with
 * 503 rather than guessing — the kcal flows write personal health-class data,
 * and a guess in either direction is wrong.
 */
export function requireTier(feature: UpgradeFeature) {
  const min = FEATURE_MIN_TIER[feature];
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'authentication_required', message: 'Authentication required' });
    }
    let tier: Tier;
    try {
      tier = await getUserPlan(userId);
    } catch {
      return res.status(503).json({
        success: false,
        error: 'entitlement_check_failed',
        featureKey: feature,
        message: 'Could not verify your plan right now. Please try again in a moment.',
      });
    }
    if (!tierAtLeast(tier, min)) {
      return res.status(403).json({
        success: false,
        error: 'feature_locked',
        featureKey: feature,
        requiredPlan: min,
        message: `This feature requires the ${min} plan.`,
      });
    }
    (req as AuthRequest & { tier?: Tier }).tier = tier;
    next();
  };
}
