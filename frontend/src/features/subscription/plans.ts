/**
 * Holo Fridge Subscription Plans
 * Central definition of plan tiers, pricing, feature keys, and entitlement matrix.
 * All new logic uses plan_id — is_premium is deprecated compat only.
 */

// ─── Plan & Billing Types ────────────────────────────────────────────────────

export type PlanId = 'free' | 'standard' | 'premium';
export type BillingInterval = 'monthly' | 'yearly';

/**
 * Plan ids that may still appear in stored data (user_settings.plan_id,
 * subscriptions.plan_id, persisted client state) but are no longer offered.
 * `family` was retired and its features are covered by Premium.
 */
const RETIRED_PLAN_IDS: Record<string, PlanId> = {
  family: 'premium',
};

/**
 * Map any plan id coming from the server or persisted storage onto a plan that
 * still exists. Unknown values fall back to `free` so a bad value can never
 * grant access.
 */
export function normalizePlanId(planId: string | null | undefined): PlanId {
  if (!planId) return 'free';
  if (planId in PLAN_ENTITLEMENTS) return planId as PlanId;
  return RETIRED_PLAN_IDS[planId] ?? 'free';
}

// ─── Feature Keys ────────────────────────────────────────────────────────────

export type FeatureKey =
  | 'inventory.manual_add'
  | 'inventory.favorite_sections'
  | 'inventory.reorder_sections'
  | 'inventory.expiry_dates'
  | 'inventory.just_used'
  | 'inventory.recently_deleted'
  | 'recipes.base_match_from_products'
  | 'recipes.ai_generate_from_products'
  | 'recipes.filters'
  | 'recipes.nutrition'
  | 'recipes.favorite'
  | 'recipes.custom_manual'
  | 'recipes.my_recipes'
  | 'recipes.change_servings'
  | 'recipes.edit_ingredients'
  | 'recipes.open'
  | 'recipes.meal_plan'
  | 'shopping.manual_add'
  | 'shopping.sections'
  | 'shopping.add_from_recipe'
  | 'shopping.add_to_fridge'
  | 'shopping.buy_again'
  | 'shopping.ai_suggestions'
  | 'shopping.budget_price_counting'
  | 'shopping.smart_notifications'
  | 'scan.barcode'
  | 'scan.multi_scan'
  | 'scan.photo'
  | 'scan.receipt'
  | 'voice.add_items'
  | 'voice.transcribe'
  | 'chat.free_holo'
  | 'chat.premium_holo'
  | 'mealplan.personal_request'
  | 'mealplan.personal_generate'
  | 'mealplan.base_generate'
  | 'analytics.saved_money_kg'
  | 'analytics.full_insights'
  | 'achievements.all'
  | 'family.mode'
  | 'family.shopping_list'
  // Holo upgrade (S8, B4.5). Mirrors backend/src/utils/userTier.ts.
  | 'kcal.log'
  | 'recipes.swaps'
  | 'meal.photo'
  | 'recipes.adapt'
  | 'activity.widget'
  | 'recipes.widget'
  | 'analytics.report_ai'
  // Holo's find (Phase 4): one tip a day, every plan. App-only, read straight from holo_tips.
  | 'holo.find';

// ─── Pricing ─────────────────────────────────────────────────────────────────
//
// There is deliberately none here. Apple and Google bill each storefront in its
// own currency at its own price tier, so any figure of ours is wrong everywhere
// but the eurozone. The paywall reads prices from the store — see
// `getStorePrices` in services/purchaseService.ts — and shows nothing at all
// when the store has not answered.

// ─── Entitlement Definition ──────────────────────────────────────────────────

export type LimitPeriod = 'daily' | 'monthly' | 'total';

/**
 * The caps on a feature, all of which must hold. A feature can carry a monthly
 * quota alongside a daily burst guard, so a month cannot be spent at once.
 * Mirrors FeatureLimits in backend/src/utils/userTier.ts — the server enforces,
 * this copy only decides what the app shows.
 */
export type FeatureLimits = Partial<Record<LimitPeriod, number>>;

export interface FeatureEntitlement {
  allowed: boolean;
  limits?: FeatureLimits;
}

/** Longest first, matching the order the server reports a spent cap in. */
export const LIMIT_PERIOD_ORDER: readonly LimitPeriod[] = ['total', 'monthly', 'daily'];

// ─── Entitlement Matrix ──────────────────────────────────────────────────────

export const PLAN_ENTITLEMENTS: Record<PlanId, Partial<Record<FeatureKey, FeatureEntitlement>>> = {
  free: {
    // 2 Dec 2026 (Mariia): small caps, most of Standard open; a Holo film opens more for the
    // month (features/films). Mirrors backend/src/utils/userTier.ts. No model on Free.
    // Free that people use every day (Mariia, 23 Nov 2026); mirrors userTier.ts.
    'inventory.manual_add':             { allowed: true, limits: { total: 10 } },
    'inventory.favorite_sections':      { allowed: true, limits: { total: 1 } },
    'inventory.reorder_sections':       { allowed: false },
    // Basic expiry — set, edit and clear a date, the expiring-soon list and the
    // reminder — is on every plan; the cap is the fridge cap, as on the paid
    // rows. Dates suggested as products are added stay Standard+ (isPaidUser in
    // the add screens), and model-estimated dates come only with Premium scans.
    'inventory.expiry_dates':           { allowed: true, limits: { total: 10 } },
    'inventory.just_used':              { allowed: false },
    'inventory.recently_deleted':       { allowed: false },
    'recipes.base_match_from_products': { allowed: true, limits: { daily: 5 } },
    'recipes.ai_generate_from_products':{ allowed: false },
    'recipes.filters':                  { allowed: true, limits: { daily: 20 } },
    'recipes.nutrition':                { allowed: true },
    'recipes.favorite':                 { allowed: true, limits: { total: 3 } },
    'recipes.custom_manual':            { allowed: true, limits: { total: 1 } },
    'recipes.my_recipes':               { allowed: false },
    'recipes.change_servings':          { allowed: true },
    'recipes.edit_ingredients':         { allowed: false },
    'recipes.open':                     { allowed: true, limits: { daily: 5 } },
    // The weekly cooking plan. Locked here, which is the gate the recipe screens
    // already apply by hand — see the `total` cap on the paid rows for how the
    // number is counted.
    'recipes.meal_plan':                { allowed: true, limits: { total: 3 } },
    // Ten unticked items on the user's own lists at once, counted by
    // useShoppingListStore against what is on the list now — ticking one off
    // frees its slot. App-only for now; see the note in userTier.ts.
    'shopping.manual_add':              { allowed: true, limits: { total: 10 } },
    // One list. Nothing reads this key yet (see the note in userTier.ts).
    'shopping.sections':                { allowed: true, limits: { total: 1 } },
    // No model (Mariia, 2 Nov). Recipe items count under the ten unticked
    // items above; the fridge add counts under inventory.manual_add.
    'shopping.add_from_recipe':         { allowed: true },
    'shopping.add_to_fridge':           { allowed: true },
    'shopping.buy_again':               { allowed: true },
    'shopping.ai_suggestions':          { allowed: false },
    'shopping.budget_price_counting':   { allowed: false },
    'shopping.smart_notifications':     { allowed: false },
    // Barcode is free on every plan (14 Dec 2026, Mariia): digits answered from
    // Open Food Facts + our cache, no model, so it costs us nothing. Same fair-use cap as Premium.
    'scan.barcode':                     { allowed: true, limits: { daily: 40, monthly: 250 } },
    'scan.multi_scan':                  { allowed: false },
    'scan.photo':                       { allowed: false },
    'scan.receipt':                     { allowed: false },
    'voice.add_items':                  { allowed: false },
    // Our transcription endpoint, which is a per-minute OpenAI bill. Premium-only:
    // free and standard cost us nothing in paid API usage, and this row used to be
    // `allowed: true` on every plan with no quota and no cap above it.
    //
    // Free and Standard have not lost dictation. The operating-system keyboard's
    // own microphone hands the app finished text and costs us nothing; what these
    // plans cannot reach is POST /api/voice/stt.
    'voice.transcribe':                 { allowed: false },
    // Uncapped by design, on every plan. The free chat is deterministic — no
    // model call, so no spend to guard; the generic burst limiter is its only
    // guard. The row stays because an absent key reads as locked.
    'chat.free_holo':                   { allowed: true },
    'chat.premium_holo':                { allowed: false },
    'mealplan.personal_request':        { allowed: false },
    'mealplan.personal_generate':       { allowed: false },
    // The Home meal plan Holo fills is Premium (Mariia, 2 Nov): a Free week
    // plan request gets a plan lock, not a plan from the base.
    'mealplan.base_generate':           { allowed: true, limits: { daily: 1, monthly: 5 } },
    'analytics.saved_money_kg':         { allowed: true },
    'analytics.full_insights':          { allowed: false },
    'achievements.all':                 { allowed: true },
    'family.mode':                      { allowed: false },
    'family.shopping_list':             { allowed: false },
    // Holo upgrade (S8, B4.5): kcal logging and table swaps are Standard; AI
    // photo / adapt stay Premium. Home widgets themselves are on every plan.
    'kcal.log':                         { allowed: false },
    'recipes.swaps':                    { allowed: false },
    'meal.photo':                       { allowed: false },
    'recipes.adapt':                    { allowed: false },
    'activity.widget':                  { allowed: true },
    'recipes.widget':                   { allowed: true },
    'analytics.report_ai':              { allowed: false },
    'holo.find':                        { allowed: true },
  },

  standard: {
    'inventory.manual_add':             { allowed: true, limits: { total: 500 } },
    'inventory.favorite_sections':      { allowed: true, limits: { total: 5 } },
    'inventory.reorder_sections':       { allowed: true },
    'inventory.expiry_dates':           { allowed: true, limits: { total: 500 } },
    'inventory.just_used':              { allowed: true, limits: { total: 150 } },
    'inventory.recently_deleted':       { allowed: true },
    'recipes.base_match_from_products': { allowed: true, limits: { daily: 50 } },
    'recipes.ai_generate_from_products':{ allowed: false },
    'recipes.filters':                  { allowed: true, limits: { daily: 100 } },
    'recipes.nutrition':                { allowed: true },
    'recipes.favorite':                 { allowed: true, limits: { total: 150 } },
    'recipes.custom_manual':            { allowed: true, limits: { total: 30 } },
    'recipes.my_recipes':               { allowed: false },
    'recipes.change_servings':          { allowed: true },
    'recipes.edit_ingredients':         { allowed: true },
    'recipes.open':                     { allowed: true, limits: { daily: 150 } },
    // How many recipes the weekly plan may hold at once, across all seven days.
    // A `total` cap read against the entries currently in the plan, the way the
    // fridge cap counts products rather than lifetime additions: clearing a day
    // frees its slots again, and the weekly auto-clear does the same.
    //
    // Premium carries the same 100 on purpose. Planning is database work with no
    // model behind it, so there is nothing for a higher tier to buy here, and
    // `nextPlanWithHigherLimit` returning nothing is what keeps the refusal from
    // offering an upgrade that would change nothing.
    'recipes.meal_plan':                { allowed: true, limits: { total: 100 } },
    'shopping.manual_add':              { allowed: true },
    'shopping.sections':                { allowed: true, limits: { total: 200 } },
    'shopping.add_from_recipe':         { allowed: true, limits: { daily: 50 } },
    'shopping.add_to_fridge':           { allowed: true },
    'shopping.buy_again':               { allowed: true },
    'shopping.ai_suggestions':          { allowed: false },
    'shopping.budget_price_counting':   { allowed: false },
    'shopping.smart_notifications':     { allowed: false },
    // Barcode is free on every plan (14 Dec 2026, Mariia): digits answered from
    // Open Food Facts + our cache, no model, so it costs us nothing. Same fair-use cap as Premium.
    'scan.barcode':                     { allowed: true, limits: { daily: 40, monthly: 250 } },
    'scan.multi_scan':                  { allowed: false },
    'scan.photo':                       { allowed: false },
    'scan.receipt':                     { allowed: false },
    'voice.add_items':                  { allowed: false },
    // Premium-only, same reason as the free row above.
    'voice.transcribe':                 { allowed: false },
    'chat.free_holo':                   { allowed: true },
    'chat.premium_holo':                { allowed: false },
    'mealplan.personal_request':        { allowed: false },
    'mealplan.personal_generate':       { allowed: false },
    'mealplan.base_generate':           { allowed: true },
    'analytics.saved_money_kg':         { allowed: true },
    'analytics.full_insights':          { allowed: false },
    'achievements.all':                 { allowed: true },
    'family.mode':                      { allowed: true },
    'family.shopping_list':             { allowed: true },
    'kcal.log':                         { allowed: true },
    'recipes.swaps':                    { allowed: true },
    'meal.photo':                       { allowed: false },
    'recipes.adapt':                    { allowed: false },
    'activity.widget':                  { allowed: true },
    'recipes.widget':                   { allowed: true },
    'analytics.report_ai':              { allowed: false },
    'holo.find':                        { allowed: true },
  },

  premium: {
    'inventory.manual_add':             { allowed: true, limits: { total: 1200 } },
    'inventory.favorite_sections':      { allowed: true, limits: { total: 5 } },
    'inventory.reorder_sections':       { allowed: true },
    'inventory.expiry_dates':           { allowed: true, limits: { total: 1200 } },
    'inventory.just_used':              { allowed: true, limits: { total: 1000 } },
    'inventory.recently_deleted':       { allowed: true },
    'recipes.base_match_from_products': { allowed: true, limits: { daily: 200 } },
    'recipes.ai_generate_from_products':{ allowed: true, limits: { daily: 10, monthly: 120 } },
    'recipes.filters':                  { allowed: true, limits: { daily: 500 } },
    'recipes.nutrition':                { allowed: true },
    'recipes.favorite':                 { allowed: true, limits: { total: 2000 } },
    'recipes.custom_manual':            { allowed: true, limits: { daily: 10, monthly: 80 } },
    'recipes.my_recipes':               { allowed: true, limits: { total: 300 } },
    'recipes.change_servings':          { allowed: true },
    'recipes.edit_ingredients':         { allowed: true },
    'recipes.open':                     { allowed: true, limits: { daily: 500 } },
    // Same 100 as standard — see the note on that row.
    'recipes.meal_plan':                { allowed: true, limits: { total: 100 } },
    'shopping.manual_add':              { allowed: true },
    'shopping.sections':                { allowed: true, limits: { total: 500 } },
    'shopping.add_from_recipe':         { allowed: true, limits: { daily: 500 } },
    'shopping.add_to_fridge':           { allowed: true },
    'shopping.buy_again':               { allowed: true },
    'shopping.ai_suggestions':          { allowed: true, limits: { daily: 10, monthly: 80 } },
    'shopping.budget_price_counting':   { allowed: true, limits: { daily: 10, monthly: 80 } },
    'shopping.smart_notifications':     { allowed: true, limits: { daily: 10, monthly: 120 } },
    'scan.barcode':                     { allowed: true, limits: { daily: 40, monthly: 250 } },
    'scan.multi_scan':                  { allowed: true, limits: { daily: 10, monthly: 80 } },
    'scan.photo':                       { allowed: true, limits: { daily: 15, monthly: 80 } },
    'scan.receipt':                     { allowed: true, limits: { daily: 10, monthly: 80 } },
    'voice.add_items':                  { allowed: true, limits: { daily: 40, monthly: 250 } },
    // Deliberately far above real use — a hundred dictations in a day is a heavy
    // day. It is a burst guard, not the allowance: what a month of transcription
    // may cost is decided by the monthly AI budget. See the server matrix.
    'voice.transcribe':                 { allowed: true, limits: { daily: 100, monthly: 1000 } },
    'chat.free_holo':                   { allowed: true },
    'chat.premium_holo':                { allowed: true, limits: { daily: 150, monthly: 1200 } },
    // What a plan request may cost, counted per request. See the server matrix.
    'mealplan.personal_request':        { allowed: true, limits: { daily: 1, monthly: 8 } },
    // Telemetry, not a cap: counted in meals the model wrote, which is anywhere
    // from nothing to twenty-one per request. `personal_request` is the gate.
    'mealplan.personal_generate':       { allowed: true },
    'mealplan.base_generate':           { allowed: true },
    'analytics.saved_money_kg':         { allowed: true },
    'analytics.full_insights':          { allowed: true },
    'achievements.all':                 { allowed: true },
    'family.mode':                      { allowed: true },
    'family.shopping_list':             { allowed: true },
    // photo_meal_daily = 8, photo_meal_monthly = 150 (plan B4.5). Adapt limits
    // mirror the server; see the note there.
    'kcal.log':                         { allowed: true },
    'recipes.swaps':                    { allowed: true },
    'meal.photo':                       { allowed: true, limits: { daily: 8, monthly: 150 } },
    'recipes.adapt':                    { allowed: true, limits: { daily: 10, monthly: 100 } },
    'activity.widget':                  { allowed: true },
    'recipes.widget':                   { allowed: true },
    'analytics.report_ai':              { allowed: true, limits: { daily: 3 } },
    'holo.find':                        { allowed: true },
  },
};

// ─── AI Cost Caps (enforced server-side) ─────────────────────────────────────

/**
 * Mirror of backend/src/config/costGuard.ts. The server is the only enforcer;
 * these numbers exist so the app can show a user where they are in their month.
 *
 * The budget is €1.95, with every monthly quota above unchanged. The ceiling is €2.00,
 * the most a Premium user can cost in a month: the server reserves each call's
 * worst case against it before the call starts.
 */
export const AI_COST_CAPS = {
  premium: {
    monthlyAiCostCapEur: 1.95,
    monthlyEmergencyCeilingEur: 2.00,
  },
} as const;

// ─── AI Feature Keys (features that consume AI cost budget) ──────────────────

export const AI_FEATURE_KEYS: readonly FeatureKey[] = [
  'chat.premium_holo',
  'recipes.ai_generate_from_products',
  'shopping.ai_suggestions',
  'shopping.budget_price_counting',
  'shopping.smart_notifications',
  'scan.multi_scan',
  'scan.photo',
  'scan.receipt',
  'voice.add_items',
  'voice.transcribe',
  'mealplan.personal_request',
  'mealplan.personal_generate',
  'meal.photo',
  'recipes.adapt',
  'analytics.report_ai',
] as const;

// ─── Plan Display Info ───────────────────────────────────────────────────────

export interface PlanDisplayInfo {
  id: PlanId;
  nameKey: string;
  subtitleKey: string;
  icon: string;
  ctaKey: string;
  bulletKeys: string[];
  highlighted?: boolean;
}

// Family sharing is not a separate plan — it is on Standard and Premium, so
// both cards list the family-sharing bullets. The paywall shows the cards in
// this order: Premium first.
export const PLAN_DISPLAY: PlanDisplayInfo[] = [
  {
    id: 'premium',
    nameKey: 'pricing.plans.premium.name',
    subtitleKey: 'pricing.plans.premium.subtitle',
    icon: '✨',
    ctaKey: 'pricing.plans.premium.cta',
    bulletKeys: [
      'pricing.plans.premium.bullet1',
      'pricing.plans.premium.bullet2',
      'pricing.plans.premium.bullet3',
      'pricing.plans.premium.bullet4',
      'pricing.plans.premium.bullet5',
      'pricing.plans.premium.bullet6',
      'pricing.plans.premium.bullet7',
      // Holo upgrade (S8, B5.11): photo meals, activity, adapted recipes.
      'pricing.plans.premium.bullet8',
      'pricing.plans.premium.bullet9',
      'pricing.plans.premium.bullet10',
      'pricing.plans.family.bullet1',
      'pricing.plans.family.bullet2',
      'pricing.plans.family.bullet3',
      'pricing.plans.family.bullet4',
      'pricing.plans.family.bullet5',
      'pricing.plans.family.bullet6',
    ],
    highlighted: true,
  },
  {
    id: 'standard',
    nameKey: 'pricing.plans.standard.name',
    subtitleKey: 'pricing.plans.standard.subtitle',
    icon: '🍽️',
    ctaKey: 'pricing.plans.standard.cta',
    bulletKeys: [
      'pricing.plans.standard.bullet1',
      'pricing.plans.standard.bullet2',
      'pricing.plans.standard.bullet3',
      'pricing.plans.standard.bullet4',
      'pricing.plans.standard.bullet5',
      'pricing.plans.standard.bullet6',
      // Holo upgrade (S8): manual kcal logging and swaps from the fridge.
      'pricing.plans.standard.bullet7',
      'pricing.plans.standard.bullet8',
      'pricing.plans.family.bullet1',
      'pricing.plans.family.bullet2',
    ],
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function isPaidPlan(planId: PlanId): boolean {
  return planId !== 'free';
}

export function planIncludesAi(planId: PlanId): boolean {
  return planId === 'premium';
}

// ─── Day 21 Chef's gift ──────────────────────────────────────────────────────

/**
 * One Premium feature for 7 days, mirrored from the Academy state. While it
 * lasts the covered keys answer with Premium's rule and limits; the server
 * (utils/featureGift.ts) holds the same list and is the authority.
 */
export const GIFT_COVERS: Record<string, readonly FeatureKey[]> = {
  'recipes.ai_generate_from_products': ['recipes.ai_generate_from_products'],
  'mealplan.personal_request': ['mealplan.personal_request', 'mealplan.personal_generate', 'mealplan.base_generate'],
  'scan.barcode': ['scan.barcode'],
  'chat.premium_holo': ['chat.premium_holo'],
};

/** The Day 21 gift offered now: the whole of Premium for 7 days. The server also puts the user on Premium for it. */
export const PREMIUM_WEEK = 'premium.week';

export type FeatureGift = { feature_key: string; expires_at: string };

let featureGift: FeatureGift | null = null;
const giftListeners = new Set<() => void>();

export function setFeatureGift(gift: FeatureGift | null): void {
  const next = gift ? { feature_key: gift.feature_key, expires_at: gift.expires_at } : null;
  if (next?.feature_key === featureGift?.feature_key && next?.expires_at === featureGift?.expires_at) return;
  featureGift = next;
  giftListeners.forEach((l) => l());
}

export function subscribeFeatureGift(listener: () => void): () => void {
  giftListeners.add(listener);
  return () => {
    giftListeners.delete(listener);
  };
}

/** Whether the gift covers `featureKey` right now; expiry is checked on every call. */
export function giftOpens(featureKey: FeatureKey, now: number = Date.now()): boolean {
  if (!featureGift || !(Date.parse(featureGift.expires_at) > now)) return false;
  if (featureGift.feature_key === PREMIUM_WEEK) return true;
  return GIFT_COVERS[featureGift.feature_key]?.includes(featureKey) ?? false;
}

/** When the current gift ends, or null. */
export function featureGiftEndsAt(): number | null {
  return featureGift ? Date.parse(featureGift.expires_at) : null;
}
