/**
 * Photo quota (A6 "Limits and gates"): Premium, 8 / day, 150 / month, reserved
 * atomically before the model call and released when the call produced nothing
 * the user can confirm (provider down, schema rejected, not food).
 *
 * Reserve = the existing `spendFeatureServer('meal.photo')`: increments both
 * period counters under the database lock and refuses when the count passed the
 * cap. Release = decrement of the same two rows, best-effort; it can only ever
 * give back what reserve took, never below zero.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { featureLimitPeriods, spendFeatureServer, usagePeriodStart, type FeatureCheckResult, type PlanId } from '../utils/userTier.js';

export const PHOTO_FEATURE_KEY = 'meal.photo';

export interface QuotaDeps {
  supabase?: any;
  spend?: (userId: string, featureKey: string) => Promise<FeatureCheckResult>;
}

export async function reservePhotoQuota(userId: string, deps: QuotaDeps = {}): Promise<FeatureCheckResult> {
  const spend = deps.spend ?? spendFeatureServer;
  return spend(userId, PHOTO_FEATURE_KEY);
}

export async function releasePhotoQuota(userId: string, planId: PlanId, deps: QuotaDeps = {}): Promise<void> {
  const db = deps.supabase ?? defaultSupabase;
  for (const period of featureLimitPeriods(planId, PHOTO_FEATURE_KEY)) {
    const periodStart = usagePeriodStart(period);
    try {
      const { data } = await db
        .from('usage_counters')
        .select('count')
        .eq('user_id', userId)
        .eq('feature_key', PHOTO_FEATURE_KEY)
        .eq('period', period)
        .eq('period_start', periodStart)
        .maybeSingle();
      const count = Number(data?.count ?? 0);
      if (count <= 0) continue;
      const { error } = await db
        .from('usage_counters')
        .update({ count: count - 1 })
        .eq('user_id', userId)
        .eq('feature_key', PHOTO_FEATURE_KEY)
        .eq('period', period)
        .eq('period_start', periodStart)
        .eq('count', count);
      if (error) logger.warn({ code: error.code, period }, 'photo quota release failed');
    } catch (err) {
      logger.warn({ period }, 'photo quota release threw');
    }
  }
}
