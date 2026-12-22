/**
 * User Tier Utility
 * Determines user plan (Guest/Free/Standard/Premium) for feature access control.
 * All new logic reads plan_id — is_premium is deprecated compat only.
 */

import { supabase } from '../config/supabase.js';
import { filmBonusFor, filmPassOpen } from './filmRewards.js';
import {
  GLOBAL_AI_DAILY_LIMIT_EUR,
  GLOBAL_AI_MONTHLY_LIMIT_EUR,
  PAID_AI_PLANS,
  PREMIUM_AI_CAP_EUR,
  PREMIUM_AI_EMERGENCY_CEILING_EUR,
} from '../config/costGuard.js';
import { readSpend } from './aiSpendLedger.js';
import { noteAiBudget, noteDailyUsage } from './limitNotices.js';
import { giftedPlan, openForRequest, premiumWeekEndsAt } from './featureGift.js';
import { hasTrainerSponsor } from './trainerSponsor.js';

export type PlanId = 'free' | 'standard' | 'premium';
export type UserTier = 'guest' | PlanId;

/** Plan ids that may still be stored but are no longer offered. */
const RETIRED_PLAN_IDS: Record<string, PlanId> = {
  family: 'premium',
};

/**
 * Map a stored plan id onto a plan that still exists. Unknown values fall back
 * to `free` so a bad value can never grant access.
 */
export function normalizePlanId(planId: string | null | undefined): PlanId {
  if (!planId) return 'free';
  if (planId === 'free' || planId === 'standard' || planId === 'premium') return planId;
  return RETIRED_PLAN_IDS[planId] ?? 'free';
}

// ─── Plan helpers ────────────────────────────────────────────────────────────

// Comp'd account override (all features unlocked)
export const UNLIMITED_PLAN_USER_IDS = ['361148e3-f5f2-47ed-8156-9ac149d1ac33'];

/**
 * Every gated request reads the plan, and a PostgREST read of user_settings
 * occasionally stalls for 10–15 s, which a scan's client timeout does not
 * survive. A plan read within PLAN_FRESH_MS is reused; an older one is
 * refreshed, and if the refresh takes longer than PLAN_STALL_MS the last known
 * plan answers while it finishes. Every server-side plan write calls
 * invalidateUserPlan, so a purchase or a revoke applies on the next request; a
 * plan edited directly in the database applies within PLAN_FRESH_MS.
 */
const PLAN_FRESH_MS = 30_000;
const PLAN_STALE_MAX_MS = 10 * 60_000;
const PLAN_STALL_MS = 2_000;

const planCache = new Map<string, { plan: PlanId; at: number }>();
const planReads = new Map<string, Promise<PlanId>>();
const planGenerations = new Map<string, number>();

/** Forget the cached plan; call after any write to user_settings.plan_id. */
export function invalidateUserPlan(userId: string): void {
  planCache.delete(userId);
  planReads.delete(userId);
  planGenerations.set(userId, (planGenerations.get(userId) ?? 0) + 1);
}

/** Test seam. */
export function resetUserPlanCache(): void {
  planCache.clear();
  planReads.clear();
  planGenerations.clear();
}

/** The stored plan; `cacheable` is false when the read failed and 'free' is only the safe default. */
async function readUserPlan(userId: string): Promise<{ plan: PlanId; cacheable: boolean }> {
  try {
    const { data, error } = await supabase
      .from('user_settings')
      .select('plan_id, is_premium')
      .eq('user_id', userId)
      .single();

    if (!error && data) {
      if (data.plan_id && data.plan_id !== 'free') return { plan: normalizePlanId(data.plan_id), cacheable: true };
      return { plan: data.is_premium ? 'premium' : 'free', cacheable: true };
    }

    // plan_id column may not exist — fall back to is_premium only
    const { data: fallback } = await supabase
      .from('user_settings')
      .select('is_premium')
      .eq('user_id', userId)
      .single();
    return { plan: fallback?.is_premium ? 'premium' : 'free', cacheable: false };
  } catch {
    return { plan: 'free', cacheable: false };
  }
}

function startPlanRead(userId: string): Promise<PlanId> {
  const inFlight = planReads.get(userId);
  if (inFlight) return inFlight;
  const generation = planGenerations.get(userId) ?? 0;
  const read: Promise<PlanId> = readUserPlan(userId).then(({ plan, cacheable }) => {
    // A write landed while this read was out; its answer may predate the write.
    if (cacheable && (planGenerations.get(userId) ?? 0) === generation) {
      planCache.set(userId, { plan, at: Date.now() });
    }
    if (planReads.get(userId) === read) planReads.delete(userId);
    return plan;
  });
  planReads.set(userId, read);
  return read;
}

/**
 * The plan that applies to the user right now: their own plan, or Premium
 * while their Day 21 Premium week is open. Every gate reads this.
 */
export async function getUserPlan(userId: string): Promise<PlanId> {
  const own = await getOwnPlan(userId);
  if (own === 'premium') return own;
  if (await premiumWeekEndsAt(userId)) return 'premium';
  // A client linked to a LEGRAM Coach trainer runs on Standard (trainerSponsor.ts).
  if (own === 'free' && (await hasTrainerSponsor(userId))) return 'standard';
  return own;
}

/**
 * The plan the user holds (store purchase, granted plan or allow-list), never
 * a gift. Billing and the gift's own rules read this.
 */
export async function getOwnPlan(userId: string): Promise<PlanId> {
  if (UNLIMITED_PLAN_USER_IDS.includes(userId)) return 'premium';

  const cached = planCache.get(userId);
  const age = cached ? Date.now() - cached.at : Infinity;
  if (cached && age < PLAN_FRESH_MS) return cached.plan;

  const read = startPlanRead(userId);
  if (!cached || age > PLAN_STALE_MAX_MS) return read;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const stalled = new Promise<PlanId>((resolve) => {
    timer = setTimeout(() => resolve(cached.plan), PLAN_STALL_MS);
  });
  try {
    return await Promise.race([read, stalled]);
  } finally {
    clearTimeout(timer);
  }
}

export async function getUserTier(userId?: string): Promise<UserTier> {
  if (!userId) return 'guest';
  return getUserPlan(userId);
}

/** @deprecated Use getUserPlan() instead. Kept for backward compat. */
export async function isPremiumUser(userId: string): Promise<boolean> {
  const plan = await getUserPlan(userId);
  return plan === 'premium';
}

// ─── Usage counters (service-role writes) ────────────────────────────────────

export type UsagePeriod = 'daily' | 'monthly' | 'total';

/**
 * The `period_start` key a counter is filed under, in UTC.
 *
 * Every read and every write of a counter has to agree on this string or the
 * increment lands on one row and the limit check reads another — a limit that
 * silently never applies. It used to be copied out by hand in four places, and
 * the copies disagreed: daily was derived from `toISOString()` (UTC) while
 * monthly used `getFullYear()`/`getMonth()` (the server's local clock). On any
 * host not set to UTC the month therefore rolled over at a different instant
 * than the day, and a month's usage was written under two different keys
 * around the boundary. UTC throughout, from one function.
 *
 * 'total' is a lifetime counter with no period; it is filed under a fixed
 * epoch so it still has a non-null key.
 */
export function usagePeriodStart(period: UsagePeriod, now: Date = new Date()): string {
  if (period === 'daily') {
    return now.toISOString().slice(0, 10);
  }
  if (period === 'monthly') {
    return `${now.toISOString().slice(0, 7)}-01`;
  }
  return '2024-01-01';
}

export async function incrementUsageServer(
  userId: string,
  featureKey: string,
  period: UsagePeriod = 'daily',
): Promise<number> {
  const periodStart = usagePeriodStart(period);

  const { data, error } = await supabase.rpc('increment_usage_counter', {
    p_user_id: userId,
    p_feature_key: featureKey,
    p_period: period,
    p_period_start: periodStart,
  });

  if (error) {
    console.error('[incrementUsageServer] Error:', error);
    return 0;
  }
  return data ?? 0;
}

/**
 * Add `amount` to a counter whose unit is not "one request".
 *
 * `mealplan.personal_generate` counts model-written meals, so a single message
 * can consume twenty-one. The `increment_usage_counter` RPC adds exactly one and
 * a variant that takes a step would be a schema change, so the atomic RPC is
 * simply called that many times. They contend on one row and serialise in the
 * database, which is the correctness we want; the cost is irrelevant next to the
 * model calls that earned the increment.
 *
 * Returns the highest count seen, or 0 when nothing was written.
 */
export async function incrementUsageServerBy(
  userId: string,
  featureKey: string,
  amount: number,
  period: 'daily' | 'monthly' | 'total' = 'daily',
): Promise<number> {
  const steps = Math.max(0, Math.min(Math.round(amount), MAX_USAGE_INCREMENT_STEPS));
  if (steps === 0) return 0;

  const counts = await Promise.all(
    Array.from({ length: steps }, () => incrementUsageServer(userId, featureKey, period)),
  );
  return counts.reduce((highest, count) => Math.max(highest, count), 0);
}

/**
 * Ceiling on one call to `incrementUsageServerBy`, so a caller that miscounts
 * cannot spend a user's month in a single request. Sized above the largest
 * legitimate step, which is a twenty-one meal plan.
 */
const MAX_USAGE_INCREMENT_STEPS = 25;

export async function getUsageCount(
  userId: string,
  featureKey: string,
  period: UsagePeriod = 'daily',
): Promise<number> {
  const periodStart = usagePeriodStart(period);

  // Filtered on `period` as well as `period_start`: a feature with both a daily
  // and a monthly cap has a row for each, and on the 1st of the month the two
  // share a period_start. Without this, `.single()` sees two rows, errors, and
  // reports 0 — a cap that silently stops applying one day in thirty.
  const { data, error } = await supabase
    .from('usage_counters')
    .select('count')
    .eq('user_id', userId)
    .eq('feature_key', featureKey)
    .eq('period', period)
    .eq('period_start', periodStart)
    .single();

  if (error || !data) return 0;
  return data.count ?? 0;
}

// ─── AI Cost Tracking ────────────────────────────────────────────────────────

/**
 * The plans that may cost us money at all.
 *
 * Free and Standard are a hard business rule, not a product tuning knob: they
 * must be €0 in paid provider usage. A plan absent from this set has no cap
 * because it has no budget — every path it can reach is deterministic, and if it
 * somehow reaches a provider anyway the guard in utils/paidCallGuard.ts refuses
 * rather than quietly billing us.
 */
const AI_COST_CAPS: Record<string, { ai: number; emergency: number }> = {
  premium: { ai: PREMIUM_AI_CAP_EUR, emergency: PREMIUM_AI_EMERGENCY_CEILING_EUR },
};

/** Whether a plan is allowed to reach a paid provider. */
export function planCanUsePaidAi(planId: PlanId): boolean {
  return (PAID_AI_PLANS as readonly string[]).includes(planId);
}

export async function trackAiCost(
  userId: string,
  featureKey: string,
  estimatedCostEur: number,
  model?: string,
  tokensIn?: number,
  tokensOut?: number,
): Promise<void> {
  const periodMonth = usagePeriodStart('monthly');

  const { error } = await supabase.from('ai_cost_tracking').insert({
    user_id: userId,
    feature_key: featureKey,
    estimated_cost_eur: estimatedCostEur,
    model: model ?? null,
    tokens_in: tokensIn ?? 0,
    tokens_out: tokensOut ?? 0,
    period_month: periodMonth,
  });

  if (error) {
    console.error('[trackAiCost] Error:', error);
  }
}

export async function getMonthlyAiCost(userId: string): Promise<number> {
  const spend = await readSpend(userId);
  return spend?.userMonthEur ?? 0;
}

export interface AiCostCapResult {
  allowed: boolean;
  usedEur: number;
  capEur: number;
  /**
   * False when the ledger could not be read, so `allowed` is a refusal made in
   * the dark rather than a verdict. Callers distinguish the two because the
   * copy differs: one is "your budget refreshes soon", the other is "try again".
   */
  verified: boolean;
  /** Which ceiling refused, when one did. */
  limit?: 'user_cap' | 'user_emergency' | 'global_day' | 'global_month';
}

/**
 * Whether this caller may make another paid call.
 *
 * Checks three ceilings, cheapest consequence first: the user's monthly budget,
 * the per-user emergency breaker above it, and the company-wide day and month
 * limits. All four read from one atomic RPC, so a second region sees the same
 * numbers rather than its own copy — see utils/aiSpendLedger.ts.
 *
 * Fails closed. An unreadable ledger used to read as zero spent, which lifted
 * every cap at once during a Supabase blip: the single most expensive moment for
 * a limit to stop applying.
 */
export async function checkAiCostCap(
  /** Absent for signed-out callers, who have no per-user budget but are still
   *  subject to the company-wide limits. */
  userId: string | undefined,
  planId: PlanId,
): Promise<AiCostCapResult> {
  const caps = userId ? AI_COST_CAPS[planId] : undefined;

  const spend = await readSpend(userId || undefined);
  if (!spend) {
    return {
      allowed: false,
      usedEur: 0,
      capEur: caps?.ai ?? 0,
      verified: false,
    };
  }

  if (spend.globalDayEur >= GLOBAL_AI_DAILY_LIMIT_EUR) {
    return { allowed: false, usedEur: spend.userMonthEur, capEur: caps?.ai ?? 0, verified: true, limit: 'global_day' };
  }
  if (spend.globalMonthEur >= GLOBAL_AI_MONTHLY_LIMIT_EUR) {
    return { allowed: false, usedEur: spend.userMonthEur, capEur: caps?.ai ?? 0, verified: true, limit: 'global_month' };
  }

  // A plan with no budget has nothing to compare. It reaches no paid provider
  // either — planCanUsePaidAi and the paid-call guard see to that — so there is
  // no ceiling here to refuse it with, and refusing would break the
  // deterministic features that share these routes.
  if (!caps) return { allowed: true, usedEur: spend.userMonthEur, capEur: Infinity, verified: true };

  if (spend.userMonthEur > caps.emergency) {
    return { allowed: false, usedEur: spend.userMonthEur, capEur: caps.ai, verified: true, limit: 'user_emergency' };
  }
  if (spend.userMonthEur >= caps.ai) {
    return { allowed: false, usedEur: spend.userMonthEur, capEur: caps.ai, verified: true, limit: 'user_cap' };
  }

  noteAiBudget(spend.userMonthEur);
  return { allowed: true, usedEur: spend.userMonthEur, capEur: caps.ai, verified: true };
}

// ─── Entitlement Matrix (server-side mirror of frontend) ─────────────────────

type LimitPeriod = UsagePeriod;

/**
 * The caps on a feature, all of which must hold.
 *
 * A feature can carry more than one: a monthly quota is what the plan sells,
 * and a daily cap next to it is a burst guard, so a month's worth cannot be
 * spent in an afternoon. Each period counts in its own row, so they are read
 * and charged independently.
 */
type FeatureLimits = Partial<Record<LimitPeriod, number>>;

interface FeatureRule {
  allowed: boolean;
  limits?: FeatureLimits;
  isAi?: boolean;
}

/**
 * Longest first. When more than one cap is spent this is the order they are
 * reported in, because the copy promises a reset: telling someone their daily
 * limit resets tomorrow is a lie if the month is gone too.
 */
const LIMIT_PERIOD_ORDER: LimitPeriod[] = ['total', 'monthly', 'daily'];

const ENTITLEMENTS: Record<PlanId, Record<string, FeatureRule>> = {
  free: {
    // Free that people use every day (Mariia, 23 Nov 2026): a real fridge fits,
    // "what can I cook from what I have" works every evening, filters are not
    // rationed. All database work, no model, so nothing here costs us a cent.
    // 2 Dec 2026 (Mariia): Free opens most of Standard with small caps; a Holo film opens
    // more for the month (utils/filmRewards.ts). Still no model on Free.
    'inventory.manual_add':             { allowed: true, limits: { total: 10 } },
    'recipes.base_match_from_products': { allowed: true, limits: { daily: 5 } },
    'recipes.open':                     { allowed: true, limits: { daily: 5 } },
    'recipes.custom_manual':            { allowed: true, limits: { total: 1 } },
    'recipes.filters':                  { allowed: true, limits: { daily: 20 } },
    // Ten unticked items on the list at once. Mirrored from plans.ts, but not
    // yet enforced by any route: manual add writes to Supabase straight from the
    // client, so the only gate today is the client's. Closing that needs an RLS
    // policy keyed on plan — see docs/POST_RELEASE_PERF.md.
    'shopping.manual_add':              { allowed: true, limits: { total: 10 } },
    // One list. No route reads this key yet either.
    'shopping.sections':                { allowed: true, limits: { total: 1 } },
    // No model (Mariia, 2 Nov). The route takes the no-model path below
    // Premium; the ten-item cap is the app's, like shopping.manual_add.
    'shopping.add_from_recipe':         { allowed: true },
    // No route reads this key; mirrored so the server agrees with the app.
    'shopping.add_to_fridge':           { allowed: true },
    // Uncapped by design, on every plan. The free chat is deterministic — it
    // answers from the user's own fridge, recipes and list, with no model call
    // and so no spend to guard. The generic burst limiter is its only guard.
    // The row stays because an absent key reads as locked.
    'chat.free_holo':                   { allowed: true },
    'chat.premium_holo':                { allowed: false },
    'mealplan.personal_request':        { allowed: false },
    'mealplan.personal_generate':       { allowed: false },
    // The Home meal plan from the library is Free, once a week (Mariia, 23 Nov
    // 2026): library assembly, no model. Personal AI plans stay Premium.
    'mealplan.base_generate':           { allowed: true, limits: { daily: 1, monthly: 5 } },
    // Barcode is free on every plan (14 Dec 2026, Mariia): digits answered from
    // Open Food Facts + our cache, no model, so it costs us nothing. Same fair-use cap as Premium.
    'scan.barcode':                     { allowed: true, limits: { daily: 40, monthly: 250 } },
    'scan.multi_scan':                  { allowed: false },
    'scan.photo':                       { allowed: false },
    'scan.receipt':                     { allowed: false },
    'voice.add_items':                  { allowed: false },
    /**
     * Our transcription endpoint, which is an OpenAI bill per minute of audio.
     * Premium-only, and this row is the whole reason why: it was `allowed: true`
     * on every plan, so a free account could hold the record button and spend
     * our money all afternoon with no quota and no cap above it — free and
     * standard have no AI budget for a cap to compare against.
     *
     * Free and Standard have not lost dictation. The keyboard's own microphone
     * hands the app finished text and costs us nothing, which is what those
     * plans use; what they cannot reach is our paid transcriber.
     */
    'voice.transcribe':                 { allowed: false },
    'recipes.ai_generate_from_products':{ allowed: false },
    'shopping.ai_suggestions':          { allowed: false },
    'shopping.budget_price_counting':   { allowed: false },
    'achievements.all':                 { allowed: true },
    // Holo upgrade (S8, B4.5). Kcal logging and recipe swaps are Standard; the
    // photo meal, the Activity and Recipes widgets and adapted recipes are Premium.
    'kcal.log':                         { allowed: false },
    'recipes.swaps':                    { allowed: false },
    'meal.photo':                       { allowed: false },
    'recipes.adapt':                    { allowed: false },
    'activity.widget':                  { allowed: true },
    'recipes.widget':                   { allowed: true },
    // Saved money and kg, every plan (Mariia, 2 Nov). No route reads it.
    'analytics.saved_money_kg':         { allowed: true },
    'analytics.report_ai':              { allowed: false },
  },
  standard: {
    'inventory.manual_add':             { allowed: true, limits: { total: 500 } },
    'recipes.base_match_from_products': { allowed: true, limits: { daily: 50 } },
    'recipes.open':                     { allowed: true, limits: { daily: 150 } },
    'recipes.filters':                  { allowed: true, limits: { daily: 100 } },
    // Matches the app, which offers standard 30 of these. The route it gates,
    // POST /api/recipes/generate-custom, searches the recipe library by title
    // and calls no model, so there is no AI spend for the tier gate to protect
    // — and the server must not refuse what the app offers.
    'recipes.custom_manual':            { allowed: true, limits: { total: 30 } },
    'shopping.manual_add':              { allowed: true },
    'shopping.sections':                { allowed: true, limits: { total: 200 } },
    'shopping.add_from_recipe':         { allowed: true, limits: { daily: 50 } },
    'shopping.add_to_fridge':           { allowed: true },
    'shopping.buy_again':               { allowed: true },
    'shopping.ai_suggestions':          { allowed: false },
    'shopping.budget_price_counting':   { allowed: false },
    'shopping.smart_notifications':     { allowed: false },
    'chat.free_holo':                   { allowed: true },
    'chat.premium_holo':                { allowed: false },
    'mealplan.personal_request':        { allowed: false },
    'mealplan.personal_generate':       { allowed: false },
    'mealplan.base_generate':           { allowed: false },
    // Barcode is free on every plan (14 Dec 2026, Mariia): digits answered from
    // Open Food Facts + our cache, no model, so it costs us nothing. Same fair-use cap as Premium.
    'scan.barcode':                     { allowed: true, limits: { daily: 40, monthly: 250 } },
    'scan.multi_scan':                  { allowed: false },
    'scan.photo':                       { allowed: false },
    'scan.receipt':                     { allowed: false },
    'voice.add_items':                  { allowed: false },
    // Premium-only, same reason as the free row above.
    'voice.transcribe':                 { allowed: false },
    'recipes.ai_generate_from_products':{ allowed: false },
    'achievements.all':                 { allowed: true },
    'family.mode':                      { allowed: true },
    'family.shopping_list':             { allowed: true },
    // Holo upgrade (S8, B4.5): Standard has kcal logging and table swaps, no AI.
    'kcal.log':                         { allowed: true },
    'recipes.swaps':                    { allowed: true },
    'meal.photo':                       { allowed: false },
    'recipes.adapt':                    { allowed: false },
    'activity.widget':                  { allowed: true },
    'recipes.widget':                   { allowed: true },
    // Saved money and kg, every plan (Mariia, 2 Nov). No route reads it.
    'analytics.saved_money_kg':         { allowed: true },
    'analytics.report_ai':              { allowed: false },
  },
  premium: {
    'inventory.manual_add':             { allowed: true, limits: { total: 1200 } },
    'recipes.base_match_from_products': { allowed: true, limits: { daily: 200 } },
    'recipes.open':                     { allowed: true, limits: { daily: 500 } },
    'recipes.filters':                  { allowed: true, limits: { daily: 500 } },
    'recipes.ai_generate_from_products':{ allowed: true, limits: { daily: 10, monthly: 120 }, isAi: true },
    // Not `isAi`: the route behind this key searches the recipe library by
    // title and calls no model. Marking it AI put a database lookup behind the
    // monthly spend cap, so a premium user who had used their AI budget was
    // refused a title search. A database read is never AI.
    'recipes.custom_manual':            { allowed: true, limits: { daily: 10, monthly: 80 } },
    'shopping.manual_add':              { allowed: true },
    'shopping.sections':                { allowed: true, limits: { total: 500 } },
    'shopping.add_from_recipe':         { allowed: true, limits: { daily: 500 } },
    'shopping.add_to_fridge':           { allowed: true },
    'shopping.ai_suggestions':          { allowed: true, limits: { daily: 10, monthly: 80 }, isAi: true },
    'shopping.budget_price_counting':   { allowed: true, limits: { daily: 10, monthly: 80 }, isAi: true },
    'shopping.smart_notifications':     { allowed: true, limits: { daily: 10, monthly: 120 } },
    'scan.barcode':                     { allowed: true, limits: { daily: 40, monthly: 250 } },
    'scan.multi_scan':                  { allowed: true, limits: { daily: 10, monthly: 80 }, isAi: true },
    'scan.photo':                       { allowed: true, limits: { daily: 15, monthly: 80 }, isAi: true },
    'scan.receipt':                     { allowed: true, limits: { daily: 10, monthly: 80 }, isAi: true },
    'voice.add_items':                  { allowed: true, limits: { daily: 40, monthly: 250 } },
    /**
     * Dictation, shared by every voice entry point: adding items, Holo Chat, the
     * recipe and shopping panels.
     *
     * The quota is deliberately far above real use — a hundred dictations in one
     * day is a heavy day — because it is a burst guard, not the allowance. What
     * a month of transcription may cost is decided by the monthly AI budget, and
     * these numbers only stop a stuck record button from spending it in an hour.
     * Sized high for the reason the previous comment here gave: four features
     * share this counter, so a tight limit would be one allowance spent by
     * whichever of them the user happened to open first.
     */
    'voice.transcribe':                 { allowed: true, limits: { daily: 100, monthly: 1000 }, isAi: true },
    'chat.free_holo':                   { allowed: true },
    'chat.premium_holo':                { allowed: true, limits: { daily: 150, monthly: 1200 }, isAi: true },
    // What a plan request is allowed to cost, counted per request. The monthly
    // figure is the quota; the daily one stops a month being spent at once.
    //
    // WATCH: 8/mo replaced a per-meal count, tightening the effective ceiling
    // from roughly 630 meals a month to 168. Accepted for a feature this new,
    // on the understanding that we look at how often real users hit it — if
    // they do, raise the monthly figure rather than the daily one.
    'mealplan.personal_request':        { allowed: true, limits: { daily: 1, monthly: 8 }, isAi: true },
    // Telemetry, not a cap: counted in meals the model actually wrote, which is
    // the only figure that tracks what a plan cost. A request is worth anywhere
    // from nothing to twenty-one, so it makes a poor gate — `personal_request`
    // above is the gate. Left `isAi` so the spend still meets the cost cap.
    'mealplan.personal_generate':       { allowed: true, isAi: true },
    // Library assembly, same as Free/Standard: database work, no model, no cap.
    // Personal AI plans stay gated by `mealplan.personal_request` above.
    'mealplan.base_generate':           { allowed: true },
    'family.mode':                      { allowed: true },
    'family.shopping_list':             { allowed: true },
    // Holo upgrade (S8, B4.5). `meal.photo` is the plan's photo_meal_daily = 8 and
    // photo_meal_monthly = 150; the quota is reserved before the model call and
    // released on failure (S6b). `recipes.adapt` has no figure in the plan; the
    // daily guard mirrors `recipes.ai_generate_from_products`, the monthly one is
    // deliberately modest for a new feature and is a WATCH item like
    // `mealplan.personal_request` above.
    'kcal.log':                         { allowed: true },
    'recipes.swaps':                    { allowed: true },
    'meal.photo':                       { allowed: true, limits: { daily: 8, monthly: 150 }, isAi: true },
    'recipes.adapt':                    { allowed: true, limits: { daily: 10, monthly: 100 }, isAi: true },
    'activity.widget':                  { allowed: true },
    'recipes.widget':                   { allowed: true },
    // Analytics report (12 Oct): the AI-written headline and tip; past 3 a day the fixed report shows.
    // Saved money and kg, every plan (Mariia, 2 Nov). No route reads it.
    'analytics.saved_money_kg':         { allowed: true },
    'analytics.report_ai':              { allowed: true, limits: { daily: 3 }, isAi: true },
  },
};

/**
 * The caps a plan puts on a feature, read-only, for `/api/me/entitlements`.
 * Empty when the feature is uncapped or locked (check `featureAllowedForPlan`).
 */
export function featureLimitsForPlan(planId: PlanId, featureKey: string): FeatureLimits {
  return { ...(ENTITLEMENTS[planId]?.[featureKey]?.limits ?? {}) };
}

/** Whether a plan has a feature at all (ignoring counters). Absent key = locked. */
export function featureAllowedForPlan(planId: PlanId, featureKey: string): boolean {
  return ENTITLEMENTS[planId]?.[featureKey]?.allowed === true;
}

/**
 * Every period a feature counts in, for a plan. Longest first.
 *
 * The single source of truth for what to charge: a caller that names the period
 * itself can name one the cap does not read, which increments a row nothing
 * checks and leaves the limit permanently unreached.
 */
export function featureLimitPeriods(planId: PlanId, featureKey: string): LimitPeriod[] {
  const limits = ENTITLEMENTS[planId]?.[featureKey]?.limits;
  if (!limits) return [];
  return LIMIT_PERIOD_ORDER.filter((period) => limits[period] != null);
}

/**
 * The window a feature's usage is reported in, for a plan.
 *
 * For reading counters back outside a limit check — the subscription endpoint,
 * which reports usage to the app. A feature with both a monthly quota and a
 * daily guard reports the monthly one: it is the allowance the plan sells, and
 * adding the two rows together would count the same requests twice. Features
 * with no cap fall back to 'daily', matching the increment default.
 */
export function featureUsagePeriod(planId: PlanId, featureKey: string): LimitPeriod {
  return featureLimitPeriods(planId, featureKey)[0] ?? 'daily';
}

/** The `period_start` that window is currently filed under. */
export function featureUsagePeriodStart(planId: PlanId, featureKey: string): string {
  return usagePeriodStart(featureUsagePeriod(planId, featureKey));
}

export interface FeatureCheckResult {
  allowed: boolean;
  reason?: 'plan_locked' | 'limit_reached' | 'ai_cost_cap' | 'unverifiable';
  requiredPlan?: string;
  limit?: number;
  used?: number;
  /** Which cap was spent, so the refusal can promise the right reset. */
  period?: LimitPeriod;
  message?: string;
  /** The plan the check resolved, so callers need not look it up again. */
  planId?: PlanId;
  /** On an allowed check: each counter as read, before this request's use. */
  usage?: Partial<Record<LimitPeriod, number>>;
  /** Allowed by the Day 21 gift; `planId` is then Premium, whose rule and limits apply. */
  gift?: true;
}

/**
 * Raise the "almost used" notice for a counter that was just charged, if its
 * daily allowance calls for one. Only the daily window warns.
 */
export function noteFeatureUsage(
  planId: PlanId,
  featureKey: string,
  period: LimitPeriod,
  usedAfter: number,
): void {
  if (period !== 'daily') return;
  const limit = ENTITLEMENTS[planId]?.[featureKey]?.limits?.daily;
  if (limit != null) noteDailyUsage(featureKey, limit, usedAfter);
}

/**
 * A Free account whose film opened this locked feature (a 24-hour pass, utils/filmRewards.ts)
 * is checked against Standard's rule for it; every other case keeps the plan it came with.
 */
async function withFilmPass(userId: string, planId: PlanId, featureKey: string): Promise<PlanId> {
  if (planId !== 'free' || ENTITLEMENTS.free?.[featureKey]?.allowed) return planId;
  if (!ENTITLEMENTS.standard?.[featureKey]?.allowed || ENTITLEMENTS.standard[featureKey].isAi) return planId;
  return (await filmPassOpen(userId, featureKey)) ? 'standard' : planId;
}

export async function canUseFeatureServer(
  userId: string,
  featureKey: string,
): Promise<FeatureCheckResult> {
  const ownPlan = await getUserPlan(userId);
  const opened = ENTITLEMENTS[ownPlan]?.[featureKey]?.allowed ? ownPlan : await giftedPlan(userId, ownPlan, featureKey);
  const planId = await withFilmPass(userId, opened, featureKey);
  const gift = opened !== ownPlan ? { gift: true as const } : {};
  const rule = ENTITLEMENTS[planId]?.[featureKey];

  if (!rule || !rule.allowed) {
    const minPlan = findMinPlan(featureKey);
    return { allowed: false, reason: 'plan_locked', requiredPlan: minPlan, planId };
  }

  // Every cap has to hold, and the longest spent one is the one reported —
  // see LIMIT_PERIOD_ORDER for why the order matters to the wording.
  const usage: Partial<Record<LimitPeriod, number>> = {};
  const film = planId === 'free' ? await filmBonusFor(userId, featureKey) : 0;
  for (const period of featureLimitPeriods(planId, featureKey)) {
    const cap = rule.limits?.[period] == null ? undefined : rule.limits[period]! + film;
    if (cap == null) continue;
    const used = await getUsageCount(userId, featureKey, period);
    if (used >= cap) {
      return { allowed: false, reason: 'limit_reached', limit: cap, used, period, planId, ...gift };
    }
    usage[period] = used;
  }

  if (rule.isAi) {
    const costCheck = await checkAiCostCap(userId, planId);
    if (!costCheck.allowed) return { ...aiCostRefusal(costCheck, planId), ...gift };
  }

  return { allowed: true, planId, usage, ...gift };
}

/**
 * Turn a spent ceiling into the right refusal.
 *
 * A budget that is genuinely spent and a ledger that could not be read are both
 * a "no", and telling a user their limit refreshes soon when the truth is that
 * Supabase blinked sends them to wait for a month that has not started.
 */
function aiCostRefusal(costCheck: AiCostCapResult, planId: PlanId): FeatureCheckResult {
  if (!costCheck.verified) {
    return {
      allowed: false,
      reason: 'unverifiable',
      message: 'Could not check your usage right now. Please try again in a moment.',
      planId,
    };
  }

  if (costCheck.limit === 'global_day' || costCheck.limit === 'global_month') {
    return {
      allowed: false,
      reason: 'unverifiable',
      message: 'Holo is briefly at capacity. Please try again later.',
      planId,
    };
  }

  return {
    allowed: false,
    reason: 'ai_cost_cap',
    message:
      'Your Premium AI limit refreshes soon. Until then, Holo can still help with your saved food, recipes and shopping list.',
    planId,
  };
}

/**
 * Charge a feature up front and refuse if that took it past a cap.
 *
 * `canUseFeatureServer` reads the counter and the caller increments it after,
 * which leaves a window: two requests can both read the same count and both
 * pass. At 2000 a month that window costs one extra model call and does not
 * matter. At one a day it is the whole allowance, and a double-tapped button
 * would build two plans every day.
 *
 * So the counter is incremented first and the count it returns — which the
 * database produced under a lock — is what gets compared. Two racing requests
 * get 1 and 2, and only the first is under a cap of one.
 *
 * A refusal leaves the increment in place rather than trying to undo it: a
 * compensating decrement races in exactly the same way, and the row is already
 * at or past its cap, so the only effect is on a user who is out of allowance
 * either way. It clears when the period rolls over.
 */
export async function spendFeatureServer(
  userId: string,
  featureKey: string,
): Promise<FeatureCheckResult> {
  const ownPlan = await getUserPlan(userId);
  const opened = ENTITLEMENTS[ownPlan]?.[featureKey]?.allowed ? ownPlan : await openForRequest(userId, ownPlan, featureKey);
  const planId = await withFilmPass(userId, opened, featureKey);
  const rule = ENTITLEMENTS[planId]?.[featureKey];

  if (!rule || !rule.allowed) {
    return { allowed: false, reason: 'plan_locked', requiredPlan: findMinPlan(featureKey), planId };
  }

  if (rule.isAi) {
    const costCheck = await checkAiCostCap(userId, planId);
    if (!costCheck.allowed) return aiCostRefusal(costCheck, planId);
  }

  const periods = featureLimitPeriods(planId, featureKey);
  if (periods.length === 0) {
    return { allowed: true, planId };
  }

  // Charged in one pass so a refusal is decided on counts that were never read
  // and re-read. Longest period first, matching how a refusal is worded.
  const counts = new Map<LimitPeriod, number>();
  for (const period of periods) {
    counts.set(period, await incrementUsageServer(userId, featureKey, period));
  }

  const film = planId === 'free' ? await filmBonusFor(userId, featureKey) : 0;
  for (const period of periods) {
    const cap = rule.limits?.[period] == null ? undefined : rule.limits[period]! + film;
    const used = counts.get(period);
    if (cap == null || used == null) continue;
    if (used > cap) {
      return { allowed: false, reason: 'limit_reached', limit: cap, used: cap, period, planId };
    }
  }

  for (const [period, used] of counts) noteFeatureUsage(planId, featureKey, period, used);
  return { allowed: true, planId };
}

function findMinPlan(featureKey: string): string {
  const order: PlanId[] = ['free', 'standard', 'premium'];
  for (const plan of order) {
    const rule = ENTITLEMENTS[plan]?.[featureKey];
    if (rule?.allowed) return plan;
  }
  return 'premium';
}
