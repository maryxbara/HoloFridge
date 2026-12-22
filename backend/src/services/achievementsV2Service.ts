/**
 * Ranks, XP and badges v2 (proposal 9 Oct 2026) — computed on the fly from
 * the tables the app already writes, so this session adds no schema. The
 * client never writes XP; it only reads this summary.
 *
 * Sources → XP events (see `achievements/engine.ts` for the caps):
 *   product_saved  user_events.inventory_consumed with near_expiry
 *   recipe_cooked  user_events.recipe_cooked
 *   shop_finished  a day with ≥3 purchase_added events (one shop per day)
 *   meal_logged    meals rows
 *   clean_week     an ISO week whose seven days are all no_waste_day rollups
 *   academy        academy_node_completions rows, their own xp on their local_date
 *   streak_day     not computed here: the streak lives on the device and the
 *                  server has no record of app opens yet (open question for S1).
 *
 * Badge metrics the server cannot see yet return `null`: the Rhythm badges
 * (the device streak — the client fills them for display, nothing pays XP),
 * and Under Budget / Family Table / Balanced Week, which `evaluateBadges`
 * leaves out of the response entirely until there is evidence.
 *
 * Savings badges are $50 / $100 / $500 converted into the user's own currency
 * with the existing fx rates on the 1-2-5 steps (`localThreshold`); the
 * rollups' USD base is converted with the same rate. A Savings badge once
 * earned is recorded and never taken away (see achievements/keptSavings.ts).
 *
 * The result is cached per user, offset and currency for 60 s in Redis
 * (TTL only: user_events are written by the client, so there is no server
 * hook to invalidate on).
 *
 * Health data never reaches this file.
 */

import { supabase } from '../config/supabase.js';
import { getRedisClient } from '../config/redis.js';
import { getUsageCount, getUserPlan, featureLimitsForPlan } from '../utils/userTier.js';
import { getRate } from './fxRateService.js';
import { BADGES, SEASON_BADGES, seasonFor, seasonWindow, UNVERIFIED_BADGES, type BadgeKey } from '../achievements/catalog.js';
import {
  badgeXp,
  computeActionXp,
  evaluateBadges,
  isoWeek,
  localDay,
  longestRun,
  shopDays as finishedShopDays,
  summarize,
  type BadgeMetrics,
  type BadgeProgress,
  type SeasonProgress,
  type SourceEvent,
  type Summary,
} from '../achievements/engine.js';
import { HOLO_RECIPE_IDS } from '../recipes/streakRewards.js';
import { v2CacheKey, withV2Cache, type CacheClient } from '../achievements/cache.js';
import { keptBefore, loadKeptSavings, recordKeptSavings, rowsToRecord } from '../achievements/keptSavings.js';

export interface AchievementsV2 {
  summary: Summary;
  /** Capped XP for the last seven local days, oldest first. */
  week: { day: string; xp: number }[];
  badges: BadgeProgress[];
  season: SeasonProgress;
  /** Seasons already closed, newest first, with whether the badge was earned. */
  pastSeasons: { key: SeasonProgress['key']; earned: boolean }[];
  plan: 'free' | 'standard' | 'premium';
  /** ISO 4217 code the savings badges are measured in. */
  currency: string;
  /** Photo meals still allowed this month on the plan; null when the plan has no cap or no access. */
  photoMealsLeft: number | null;
}

const BASE_CURRENCY = 'USD';

/** Cached read: one computation per user, offset and currency per minute (see achievements/cache.ts). */
export function getAchievementsV2Cached(userId: string, offsetMinutes = 0, currency = BASE_CURRENCY): Promise<AchievementsV2> {
  return withV2Cache(getRedisClient() as CacheClient | null, v2CacheKey(userId, offsetMinutes, currency), () => getAchievementsV2(userId, offsetMinutes, currency));
}

interface EventRow {
  id: string;
  event_type: string;
  occurred_at: string | null;
  created_at: string;
  near_expiry: boolean | null;
  recipe_id: string | null;
  metadata: Record<string, unknown> | null;
}

export async function getAchievementsV2(userId: string, offsetMinutes = 0, currency = BASE_CURRENCY): Promise<AchievementsV2> {
  const [plan, events, rollups, meals, lists, adaptations, plans, membership, rate, photoUsed, keptSavings, academy] = await Promise.all([
    getUserPlan(userId),
    supabase.from('user_events').select('id, event_type, occurred_at, created_at, near_expiry, recipe_id, metadata').eq('user_id', userId).not('event_type', 'like', 'academy_%').limit(5000),
    supabase.from('daily_user_rollups').select('date, no_waste_day, saved_cooking_base, saved_waste_base').eq('user_id', userId).order('date', { ascending: false }).limit(2000),
    supabase.from('meals').select('id, eaten_at, created_at').eq('user_id', userId).limit(5000),
    supabase.from('shopping_lists').select('id').eq('user_id', userId).limit(1000),
    supabase.from('recipe_adaptations').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    supabase.from('meal_plans').select('plan_type, start_date, meals').eq('user_id', userId).limit(500),
    supabase.from('family_members').select('family_group_id').eq('user_id', userId).eq('status', 'accepted').limit(1),
    getRate(BASE_CURRENCY, currency).catch(() => 1),
    getUsageCount(userId, 'meal.photo', 'monthly').catch(() => 0),
    loadKeptSavings(supabase, userId).catch(() => null),
    supabase.from('academy_node_completions').select('id, xp, local_date').eq('user_id', userId).limit(2000),
  ]);

  const evts = (events.data ?? []) as EventRow[];
  const day = (e: { occurred_at?: string | null; created_at: string }) => localDay(e.occurred_at ?? e.created_at, offsetMinutes);

  // ── XP events ──
  const source: SourceEvent[] = [];
  const purchaseDays: string[] = [];
  let recipesCooked = 0;
  let recipesWithExpiring = 0;
  let holoRecipesCooked = 0;
  let productsSaved = 0;
  let frozen = 0;
  const cookDays = new Set<string>();
  const fillDays = new Set<string>();
  const seasonCooked = new Map<string, number>(); // season window start ISO → cooked count

  for (const e of evts) {
    const d = day(e);
    const meta = (e.metadata ?? {}) as Record<string, unknown>;
    switch (e.event_type) {
      case 'inventory_consumed':
        if (e.near_expiry || meta.near_expiry || meta.rescued_before_expiry) {
          productsSaved += 1;
          source.push({ source: 'product_saved', day: d, id: e.id });
        }
        break;
      case 'recipe_cooked': {
        recipesCooked += 1;
        cookDays.add(d);
        if (meta.near_expiry) recipesWithExpiring += 1;
        if (e.recipe_id && HOLO_RECIPE_IDS.has(e.recipe_id)) holoRecipesCooked += 1;
        source.push({ source: 'recipe_cooked', day: d, id: e.id });
        const at = new Date(e.occurred_at ?? e.created_at);
        const w = seasonWindow(at).start.toISOString();
        seasonCooked.set(w, (seasonCooked.get(w) ?? 0) + 1);
        break;
      }
      case 'purchase_added':
        purchaseDays.push(d);
        fillDays.add(d);
        break;
      case 'inventory_added':
        fillDays.add(d);
        if (meta.location === 'freezer') frozen += 1;
        break;
      default:
        break;
    }
  }
  const shopDays = new Set(finishedShopDays(purchaseDays));
  for (const d of shopDays) source.push({ source: 'shop_finished', day: d, id: `shop:${d}` });

  const mealRows = (meals.data ?? []) as { id: string; eaten_at: string | null; created_at: string }[];
  const mealDays = new Set<string>();
  for (const m of mealRows) {
    const d = localDay(m.eaten_at ?? m.created_at, offsetMinutes);
    mealDays.add(d);
    source.push({ source: 'meal_logged', day: d, id: m.id });
  }

  const rollupRows = (rollups.data ?? []) as { date: string; no_waste_day: boolean | null; saved_cooking_base: number | null; saved_waste_base: number | null }[];
  const cleanDays = rollupRows.filter((r) => r.no_waste_day).map((r) => r.date);
  const cleanByWeek = new Map<string, number>();
  for (const d of cleanDays) cleanByWeek.set(isoWeek(d), (cleanByWeek.get(isoWeek(d)) ?? 0) + 1);
  for (const [week, n] of cleanByWeek) {
    if (n >= 7) {
      const last = cleanDays.filter((d) => isoWeek(d) === week).sort().pop()!;
      source.push({ source: 'clean_week', day: last, id: `week:${week}` });
    }
  }
  for (const c of (academy.data ?? []) as { id: string; xp: number; local_date: string }[]) {
    source.push({ source: 'academy', day: c.local_date, id: c.id, xp: c.xp });
  }
  const savedBase = rollupRows.reduce((s, r) => s + (r.saved_cooking_base ?? 0) + (r.saved_waste_base ?? 0), 0);
  // The USD base and the USD thresholds are converted with the same rate (see evaluateBadges).
  const savedLocal = savedBase * rate;

  const action = computeActionXp(source);

  // ── Shopping: lists closed out with every item found ──
  const listIds = ((lists.data ?? []) as { id: string }[]).map((l) => l.id);
  let cleanRuns = 0;
  if (listIds.length > 0) {
    const items = await supabase.from('shopping_list_items').select('is_checked, shopping_list_id').in('shopping_list_id', listIds).limit(5000);
    const perList = new Map<string, { total: number; checked: number }>();
    for (const i of (items.data ?? []) as { is_checked: boolean; shopping_list_id: string }[]) {
      const agg = perList.get(i.shopping_list_id) ?? { total: 0, checked: 0 };
      agg.total += 1;
      if (i.is_checked) agg.checked += 1;
      perList.set(i.shopping_list_id, agg);
    }
    for (const agg of perList.values()) if (agg.total >= 3 && agg.checked === agg.total) cleanRuns += 1;
  }

  // ── Planning: most days planned in one week; full circle in one week ──
  let weekPlanner = 0;
  const planWeeks = new Set<string>();
  for (const p of (plans.data ?? []) as { plan_type: string; start_date: string; meals: unknown }[]) {
    const entries = Array.isArray(p.meals) ? (p.meals as Record<string, unknown>[]) : [];
    const days = new Set<string>();
    for (const m of entries) {
      const d = (m.date ?? m.day) as string | undefined;
      if (d) days.add(String(d));
    }
    weekPlanner = Math.max(weekPlanner, days.size);
    if (p.start_date) planWeeks.add(isoWeek(p.start_date));
  }
  let fullCircle = 0;
  for (const w of planWeeks) {
    const steps = 1 + (has(shopDays, w) ? 1 : 0) + (has(fillDays, w) ? 1 : 0) + (has(cookDays, w) ? 1 : 0);
    fullCircle = Math.max(fullCircle, steps);
  }

  // ── Family ──
  let members = 0;
  const groupId = (membership.data?.[0] as { family_group_id?: string } | undefined)?.family_group_id;
  if (groupId) {
    const res = await supabase.from('family_members').select('user_id', { count: 'exact', head: true }).eq('family_group_id', groupId).eq('status', 'accepted');
    members = res.count ?? 0;
  }

  const metrics: BadgeMetrics = {
    first_save: productsSaved,
    rescue_chef: recipesWithExpiring,
    freezer_wise: frozen,
    clean_shelf: longestRun(cleanDays),
    nothing_wasted: longestRun(cleanDays),
    saved_50: savedLocal,
    saved_100: savedLocal,
    saved_500: savedLocal,
    seven_calm_days: null,
    thirty_days: null,
    hundred_days: null,
    first_recipe: recipesCooked,
    ten_from_fridge: recipesCooked,
    second_life: adaptations.count ?? 0,
    week_planner: weekPlanner,
    full_circle: fullCircle,
    ready_for_saturday: shopDays.size,
    clean_run: cleanRuns,
    under_budget: null,
    shared_fridge: members,
    family_table: null,
    honest_plate: longestRun(mealDays),
    balanced_week: null,
    holos_favourite: holoRecipesCooked,
  };
  const badges = evaluateBadges(metrics, plan, rate, { currency, earned: keptBefore(keptSavings, savedLocal, currency) });
  if (keptSavings) await recordKeptSavings(supabase, rowsToRecord(userId, keptSavings, badges, currency)).catch(() => undefined);

  // ── Season ──
  const now = new Date();
  const current = seasonFor(now);
  const window = seasonWindow(now);
  const seasonValue = seasonCooked.get(window.start.toISOString()) ?? 0;
  const until = new Date(window.end.getTime() - 86_400_000).toISOString().slice(0, 10);
  const season: SeasonProgress = { key: current.key, value: seasonValue, target: current.target, earned: seasonValue >= current.target, until };
  const pastSeasons = pastWindows(now, 2).map(({ badge, start }) => ({
    key: badge.key,
    earned: (seasonCooked.get(start.toISOString()) ?? 0) >= badge.target,
  }));
  const seasonXp = (season.earned ? current.xp : 0) + pastSeasons.filter((p) => p.earned).length * 50;

  const totalXp = action.xp + badgeXp(badges) + seasonXp;
  const week = lastDays(now, offsetMinutes, 7).map((d) => ({ day: d, xp: action.byDay[d] ?? 0 }));

  const photoCap = featureLimitsForPlan(plan, 'meal.photo').monthly ?? null;
  const photoMealsLeft = photoCap == null ? null : Math.max(0, photoCap - photoUsed);

  return { summary: summarize(totalXp), week, badges, season, pastSeasons, plan, currency, photoMealsLeft };
}

function has(days: Set<string>, week: string): boolean {
  for (const d of days) if (isoWeek(d) === week) return true;
  return false;
}

function lastDays(now: Date, offsetMinutes: number, n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i -= 1) out.push(localDay(new Date(now.getTime() - i * 86_400_000).toISOString(), offsetMinutes));
  return out;
}

function pastWindows(now: Date, count: number): { badge: (typeof SEASON_BADGES)[number]; start: Date }[] {
  const out: { badge: (typeof SEASON_BADGES)[number]; start: Date }[] = [];
  let cursor = seasonWindow(now).start;
  for (let i = 0; i < count; i += 1) {
    const prev = new Date(cursor.getTime() - 86_400_000);
    const w = seasonWindow(prev);
    out.push({ badge: seasonFor(prev), start: w.start });
    cursor = w.start;
  }
  return out;
}

/** Keys the server can verify today: everything except the device-streak Rhythm badges and the unverified three. */
export const VERIFIED_BADGES: readonly BadgeKey[] = BADGES.map((b) => b.key).filter(
  (k) => !['seven_calm_days', 'thirty_days', 'hundred_days'].includes(k) && !UNVERIFIED_BADGES.includes(k)
);
