/**
 * GET /api/me/entitlements (B4.6) → { tier, features, limits, consent }
 *
 * One read the app can trust for "what does this account have right now":
 *   tier     — free | standard | premium from the existing resolver (store state)
 *   features — every upgrade feature from FEATURE_MIN_TIER as a boolean
 *   limits   — the plan's caps on the counted upgrade features
 *              (photo_meal_daily / photo_meal_monthly / receipt_monthly / recipe_adapt_*)
 *   consent  — ai (accepted, version, needs_update) and health (accepted, connected)
 *   welcome  — scan / recipe: whether the one-time welcome allowance is still there;
 *              chat: how many welcome Holo messages are left (Free only, else 0)
 *
 * An existing Premium subscriber sees the new features here the moment the
 * server deploys: nothing is keyed on a new product id.
 *
 * GET  /api/me/subscription          → renewal state for the cancellation survey
 * POST /api/me/cancellation-feedback → one survey answer (or skip) per period
 *
 * Both are read-only towards subscriptions and entitlement: they never change
 * a plan, a status or access.
 */

import { Router, type Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { FEATURE_MIN_TIER, featureAllowed, type Tier, type UpgradeFeature } from '../entitlements/tier.js';
import { featureLimitsForPlan, getUserPlan } from '../utils/userTier.js';
import { shapeConsent } from './consentRoutes.js';
import { welcomeAvailability } from '../utils/welcomeAllowance.js';
import { parseStoreProductId } from '../utils/storeProducts.js';
import { commitIdempotent, idempotent, type IdempotentRequest } from '../actions/idempotency.js';

export const meRoutes = Router();

/** Upgrade feature → ENTITLEMENTS matrix key, for the counted ones. */
const COUNTED: Partial<Record<UpgradeFeature, { matrixKey: string; prefix: string }>> = {
  photo_meal: { matrixKey: 'meal.photo', prefix: 'photo_meal' },
  recipe_adapt: { matrixKey: 'recipes.adapt', prefix: 'recipe_adapt' },
};

export function entitlementsFor(tier: Tier) {
  const features = Object.fromEntries((Object.keys(FEATURE_MIN_TIER) as UpgradeFeature[]).map((f) => [f, featureAllowed(f, tier)])) as Record<UpgradeFeature, boolean>;
  const limits: Record<string, number> = {};
  for (const [feature, { matrixKey, prefix }] of Object.entries(COUNTED) as [UpgradeFeature, { matrixKey: string; prefix: string }][]) {
    if (!features[feature]) continue;
    for (const [period, value] of Object.entries(featureLimitsForPlan(tier, matrixKey))) {
      if (value != null) limits[`${prefix}_${period}`] = value;
    }
  }
  const receipt = featureLimitsForPlan(tier, 'scan.receipt');
  if (receipt.monthly != null) limits.receipt_monthly = receipt.monthly;
  return { tier, features, limits, min_tier: FEATURE_MIN_TIER };
}

meRoutes.get('/entitlements', async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: 'authentication_required', message: 'Authentication required' });
  let tier: Tier;
  try {
    tier = await getUserPlan(userId);
  } catch {
    return res.status(503).json({ success: false, error: 'entitlement_check_failed', message: 'Could not verify your plan right now. Please try again in a moment.' });
  }
  const { data, error } = await supabase
    .from('user_settings')
    .select('ai_consent_accepted, ai_consent_at, ai_consent_version, health_consent_accepted, health_consent_at, health_consent_version, health_connected, health_connected_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) logger.warn({ code: error.code }, 'entitlements: consent read failed');
  const welcome = await welcomeAvailability(userId, tier);
  return res.json({ success: true, data: { ...entitlementsFor(tier), consent: shapeConsent(error ? null : (data as any)), welcome } });
});

export const CANCELLATION_REASONS = [
  'too_expensive',
  'not_used_enough',
  'adding_takes_time',
  'missing_feature',
  'something_broke',
  'only_trying',
  'other',
  'skipped',
] as const;
export const CANCELLATION_SOURCES = ['in_app', 'store_settings'] as const;
const COMMENT_MAX = 1000;

interface SurveySubscriptionRow {
  id: string;
  status: string;
  billing_interval: string | null;
  store_product_id: string | null;
  store_transaction_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  auto_renew: boolean | null;
  created_at: string;
}

/**
 * The subscription the survey is about: the newest active row, or a cancelled
 * one whose paid period has not ended yet (Google marks a renewal-off
 * subscription 'cancelled' while access runs to the period end).
 */
export async function surveySubscription(userId: string, now = new Date()): Promise<SurveySubscriptionRow | null> {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('id, status, billing_interval, store_product_id, store_transaction_id, current_period_start, current_period_end, auto_renew, created_at')
    .eq('user_id', userId)
    .in('status', ['active', 'cancelled'])
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) throw error;
  const rows = (data ?? []) as SurveySubscriptionRow[];
  return rows.find((r) =>
    r.status === 'active'
    || (r.current_period_end != null && new Date(r.current_period_end).getTime() > now.getTime()),
  ) ?? null;
}

/**
 * Start of the current paid period: the period end minus one billing interval.
 * current_period_start is only written at activation, so it is the fallback,
 * then the row's creation.
 */
export function surveyPeriodStart(row: SurveySubscriptionRow): string {
  const interval = row.billing_interval ?? parseStoreProductId(row.store_product_id)?.billingInterval ?? null;
  if (row.current_period_end && (interval === 'monthly' || interval === 'yearly')) {
    const start = new Date(row.current_period_end);
    if (interval === 'monthly') start.setUTCMonth(start.getUTCMonth() - 1);
    else start.setUTCFullYear(start.getUTCFullYear() - 1);
    return start.toISOString();
  }
  return row.current_period_start ?? row.created_at;
}

async function answeredThisPeriod(userId: string, row: SurveySubscriptionRow): Promise<boolean> {
  const { data, error } = await supabase
    .from('cancellation_feedback')
    .select('id')
    .eq('user_id', userId)
    .gt('created_at', surveyPeriodStart(row))
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** The store the subscription was bought in, from its own audit events. */
async function subscriptionPlatform(row: SurveySubscriptionRow): Promise<'ios' | 'android' | null> {
  if (!row.store_transaction_id) return null;
  const { data, error } = await supabase
    .from('subscription_events')
    .select('source')
    .eq('original_transaction_id', row.store_transaction_id)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  const source = String((data ?? [])[0]?.source ?? '');
  if (source.startsWith('apple_')) return 'ios';
  if (source.startsWith('google_')) return 'android';
  return null;
}

meRoutes.get('/subscription', async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: 'authentication_required', message: 'Authentication required' });
  try {
    const row = await surveySubscription(userId);
    if (!row) {
      return res.json({ success: true, data: { active: false, autoRenew: null, productId: null, currentPeriodEnd: null, feedbackThisPeriod: false } });
    }
    return res.json({
      success: true,
      data: {
        active: true,
        autoRenew: row.auto_renew,
        productId: row.store_product_id,
        currentPeriodEnd: row.current_period_end,
        feedbackThisPeriod: await answeredThisPeriod(userId, row),
      },
    });
  } catch (err) {
    logger.warn({ code: (err as { code?: string })?.code }, 'me/subscription: read failed');
    return res.status(503).json({ success: false, error: 'subscription_read_failed', message: 'Could not read your subscription right now.' });
  }
});

meRoutes.post('/cancellation-feedback', idempotent('cancellation_feedback'), async (req: IdempotentRequest, res: Response) => {
  const userId = req.user!.id;
  const body = (req.body ?? {}) as { reason?: unknown; comment?: unknown; source?: unknown };
  const reason = typeof body.reason === 'string' ? body.reason : '';
  const source = typeof body.source === 'string' ? body.source : '';
  if (!(CANCELLATION_REASONS as readonly string[]).includes(reason) || !(CANCELLATION_SOURCES as readonly string[]).includes(source)) {
    return res.status(400).json({ success: false, error: 'invalid_feedback', message: 'Unknown reason or source.' });
  }
  const comment = typeof body.comment === 'string' && body.comment.trim() && reason !== 'skipped'
    ? body.comment.trim().slice(0, COMMENT_MAX)
    : null;

  try {
    const row = await surveySubscription(userId);
    if (!row) return res.status(404).json({ success: false, error: 'no_subscription', message: 'No current subscription.' });
    if (await answeredThisPeriod(userId, row)) {
      return commitIdempotent(req, res, 200, { success: true, data: { stored: false } });
    }
    const [{ data: settings }, platform] = await Promise.all([
      supabase.from('user_settings').select('country').eq('user_id', userId).maybeSingle(),
      subscriptionPlatform(row),
    ]);
    const { error } = await supabase.from('cancellation_feedback').insert({
      user_id: userId,
      product_id: row.store_product_id,
      country: (settings as { country?: string | null } | null)?.country ?? null,
      platform,
      reason,
      comment,
      source,
    });
    if (error) throw error;
    return commitIdempotent(req, res, 201, { success: true, data: { stored: true } });
  } catch (err) {
    logger.warn({ code: (err as { code?: string })?.code }, 'me/cancellation-feedback: write failed');
    return res.status(503).json({ success: false, error: 'feedback_write_failed', message: 'Could not save your answer right now.' });
  }
});
