/**
 * Achievement Service — Holo Collection (7 Oct 2026 rework).
 *
 * Fewer ranks, fewer awards, harder thresholds. Six chef ranks instead of
 * eighteen; fourteen awards instead of forty-one; three tiers (silver, gold,
 * diamond) instead of four plus endless prestige levels. Every award is tied to
 * something the app actually does — fridge, waste, cooking, nutrition (kcal
 * journal, photo meals), shopping, Holo's tools (adapted recipes, meal plans)
 * — and the two secrets stay hidden until earned.
 *
 * Achievement kinds (engine unchanged):
 *   cumulative  – lifetime metric, 3 tiers
 *   compound    – several metrics must ALL be met per tier
 *   windowed    – metric measured in a rolling time window
 *   discovery   – one-time unlock
 *   secret      – like discovery but hidden until earned
 *
 * XP: every unlock awards XP by rarity × tier (silver 1×, gold 2×, diamond 3×).
 * Total XP sets the Chef Rank. Rows for retired award types stay in the table
 * but no longer count.
 *
 * Health data never reaches this file: no HealthKit / Health Connect metric
 * exists here, by design.
 */

import { supabase } from '../config/supabase.js';

/* ================================================================
   Types
   ================================================================ */

export type AchievementKind = 'cumulative' | 'compound' | 'windowed' | 'discovery' | 'secret';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mystery';
type TierName = 'bronze' | 'silver' | 'gold' | 'diamond';

interface TierDef { tier: TierName; threshold: number }
interface CompoundTierDef { tier: TierName; conditions: { metric: string; threshold: number }[] }

export interface AchievementDefV2 {
  type: string;
  category: string;
  kind: AchievementKind;
  rarity: Rarity;
  hidden?: boolean;
  chainAfter?: string;

  metric?: string;
  tiers?: TierDef[];

  window?: '1d' | '7d' | '30d';

  compoundTiers?: CompoundTierDef[];

  threshold?: number;
}

/* ================================================================
   Chef Rank System
   ================================================================ */

export interface ChefRank {
  level: number;
  name: string;
  xpRequired: number;
}

export const CHEF_RANKS: ChefRank[] = [
  { level: 1, name: 'Apprentice',  xpRequired: 0 },
  { level: 2, name: 'Keeper',      xpRequired: 500 },
  { level: 3, name: 'Sous-chef',   xpRequired: 1500 },
  { level: 4, name: 'Chef',        xpRequired: 3500 },
  { level: 5, name: 'Maître',      xpRequired: 7000 },
  { level: 6, name: 'Holo Legend', xpRequired: 12000 },
];

/* ================================================================
   Rarity XP Rewards
   ================================================================ */

const RARITY_XP: Record<Rarity, number> = {
  common: 0,
  rare: 120,
  epic: 300,
  legendary: 700,
  mystery: 1200,
};

/** silver 1×, gold 2×, diamond 3× — the top tier of an award is worth the climb. */
const TIER_XP_MULTIPLIER: Record<string, number> = { bronze: 1, silver: 1, gold: 2, diamond: 3 };

function tierXp(rarity: Rarity, tier: string): number {
  return RARITY_XP[rarity] * (TIER_XP_MULTIPLIER[tier.replace(/_\d+$/, '')] ?? 1);
}

/* ================================================================
   Achievement Definitions (FREE actions only)
   ================================================================ */

const ACHIEVEMENT_DEFS: AchievementDefV2[] = [
  // ──── FRIDGE ────
  { type: 'curator', category: 'fridge', kind: 'cumulative', rarity: 'rare',
    metric: 'total_inventory_added', tiers: [
      { tier: 'silver', threshold: 100 }, { tier: 'gold', threshold: 300 }, { tier: 'diamond', threshold: 1000 },
    ]},
  { type: 'cold_chain', category: 'fridge', kind: 'cumulative', rarity: 'rare',
    metric: 'total_freezer_added', tiers: [
      { tier: 'silver', threshold: 25 }, { tier: 'gold', threshold: 75 }, { tier: 'diamond', threshold: 200 },
    ]},

  // ──── WASTE ────
  { type: 'zero_waste_run', category: 'waste', kind: 'cumulative', rarity: 'epic',
    metric: 'no_waste_streak', tiers: [
      { tier: 'silver', threshold: 21 }, { tier: 'gold', threshold: 60 }, { tier: 'diamond', threshold: 180 },
    ]},
  { type: 'rescuer', category: 'waste', kind: 'cumulative', rarity: 'epic',
    metric: 'total_rescued_before_expiry', tiers: [
      { tier: 'silver', threshold: 25 }, { tier: 'gold', threshold: 100 }, { tier: 'diamond', threshold: 300 },
    ]},

  // ──── COOKING ────
  { type: 'from_the_fridge', category: 'cooking', kind: 'cumulative', rarity: 'epic',
    metric: 'cooked_from_inventory', tiers: [
      { tier: 'silver', threshold: 10 }, { tier: 'gold', threshold: 50 }, { tier: 'diamond', threshold: 200 },
    ]},
  { type: 'world_table', category: 'cooking', kind: 'cumulative', rarity: 'rare',
    metric: 'distinct_cuisines', tiers: [
      { tier: 'silver', threshold: 8 }, { tier: 'gold', threshold: 16 }, { tier: 'diamond', threshold: 30 },
    ]},
  { type: 'house_rhythm', category: 'cooking', kind: 'compound', rarity: 'legendary', compoundTiers: [
    { tier: 'silver',  conditions: [{ metric: 'weekly_cooking_days', threshold: 4 }, { metric: 'weekly_no_waste_days', threshold: 4 }] },
    { tier: 'gold',    conditions: [{ metric: 'weekly_cooking_days', threshold: 6 }, { metric: 'weekly_no_waste_days', threshold: 6 }] },
    { tier: 'diamond', conditions: [{ metric: 'weekly_cooking_days', threshold: 7 }, { metric: 'weekly_no_waste_days', threshold: 7 }, { metric: 'weekly_cuisines', threshold: 4 }] },
  ]},

  // ──── NUTRITION (kcal journal, S16) ────
  { type: 'in_the_frame', category: 'nutrition', kind: 'cumulative', rarity: 'epic',
    metric: 'photo_meals_logged', tiers: [
      { tier: 'silver', threshold: 10 }, { tier: 'gold', threshold: 50 }, { tier: 'diamond', threshold: 200 },
    ]},
  { type: 'kept_journal', category: 'nutrition', kind: 'cumulative', rarity: 'legendary',
    metric: 'journal_days', tiers: [
      { tier: 'silver', threshold: 14 }, { tier: 'gold', threshold: 60 }, { tier: 'diamond', threshold: 180 },
    ]},

  // ──── SHOPPING (S18) ────
  { type: 'clean_sweep', category: 'shopping', kind: 'cumulative', rarity: 'epic',
    metric: 'lists_completed', tiers: [
      { tier: 'silver', threshold: 5 }, { tier: 'gold', threshold: 25 }, { tier: 'diamond', threshold: 100 },
    ]},

  // ──── HOLO (adapted recipes S10, meal plans S21) ────
  { type: 'cook_it_anyway', category: 'holo', kind: 'cumulative', rarity: 'rare',
    metric: 'recipes_adapted', tiers: [
      { tier: 'silver', threshold: 5 }, { tier: 'gold', threshold: 25 }, { tier: 'diamond', threshold: 100 },
    ]},
  { type: 'planned_week', category: 'holo', kind: 'cumulative', rarity: 'epic',
    metric: 'meal_plans_made', tiers: [
      { tier: 'silver', threshold: 4 }, { tier: 'gold', threshold: 16 }, { tier: 'diamond', threshold: 52 },
    ]},

  // ──── SECRET (hidden until earned) ────
  { type: 'the_hundred', category: 'mastery', kind: 'secret', rarity: 'mystery',
    hidden: true, metric: 'cooking_streak', threshold: 100 },
  { type: 'grand_tour', category: 'mastery', kind: 'secret', rarity: 'mystery',
    hidden: true, metric: 'distinct_cuisines', threshold: 50 },
];

/* ================================================================
   Unlimited-progression helpers (cumulative only)
   ================================================================ */

const BASE_TIER_NAMES: TierName[] = ['bronze', 'silver', 'gold', 'diamond'];
const NEXT_LEVEL_RATIOS = [1.5, 2.0, 3.0, 4.0];
// Prestige levels are retired (7 Oct 2026): one pass through the tiers, then done.
const MAX_LEVEL = 1;

function getBaseTier(tier: string): string {
  return tier.replace(/_\d+$/, '');
}

function roundThreshold(value: number): number {
  if (value < 50) return Math.round(value / 5) * 5;
  if (value < 500) return Math.round(value / 25) * 25;
  if (value < 5000) return Math.round(value / 50) * 50;
  return Math.round(value / 100) * 100;
}

function generateTiersForLevel(
  def: AchievementDefV2,
  targetLevel: number,
): { tier: string; threshold: number }[] {
  if (targetLevel === 1) {
    return def.tiers!.map(t => ({ tier: t.tier, threshold: t.threshold }));
  }

  let prevDiamond = def.tiers![def.tiers!.length - 1].threshold;
  for (let l = 2; l < targetLevel; l++) {
    prevDiamond = roundThreshold(prevDiamond * NEXT_LEVEL_RATIOS[3]);
  }

  return BASE_TIER_NAMES.map((baseTier, i) => ({
    tier: `${baseTier}_${targetLevel}`,
    threshold: roundThreshold(prevDiamond * NEXT_LEVEL_RATIOS[i]),
  }));
}

function getActiveLevel(def: AchievementDefV2, metricValue: number): number {
  let level = 1;
  while (level < MAX_LEVEL) {
    const tiers = generateTiersForLevel(def, level);
    if (metricValue < tiers[tiers.length - 1].threshold) break;
    level++;
  }
  return level;
}

/* ================================================================
   XP helpers
   ================================================================ */

export interface XpSummary {
  totalXp: number;
  level: number;
  rankName: string;
  currentLevelXp: number;
  nextLevelXp: number;
  rankTier: 'early' | 'medium' | 'hard' | 'elite' | 'legendary';
}

function getRarityForType(achievementType: string): Rarity {
  const def = ACHIEVEMENT_DEFS.find(d => d.type === achievementType);
  return def?.rarity ?? 'common';
}

function computeXpForAchievement(a: Achievement): number {
  // Rows for retired award types stay in the table but no longer count.
  if (!ACHIEVEMENT_DEFS.some(d => d.type === a.achievement_type)) return 0;
  const stored = a.metadata?.xp;
  if (typeof stored === 'number' && Number.isFinite(stored)) return stored;
  return tierXp(getRarityForType(a.achievement_type), a.tier);
}

function getRankForXp(totalXp: number): ChefRank {
  let rank = CHEF_RANKS[0];
  for (const r of CHEF_RANKS) {
    if (totalXp >= r.xpRequired) rank = r;
    else break;
  }
  return rank;
}

function getRankTier(level: number): XpSummary['rankTier'] {
  if (level <= 1) return 'early';
  if (level <= 2) return 'medium';
  if (level <= 3) return 'hard';
  if (level <= 5) return 'elite';
  return 'legendary';
}

export function calculateXpSummary(achievements: Achievement[]): XpSummary {
  let totalXp = 0;
  for (const a of achievements) {
    totalXp += computeXpForAchievement(a);
  }

  const rank = getRankForXp(totalXp);
  const nextRank = CHEF_RANKS.find(r => r.xpRequired > totalXp);

  const currentLevelStart = rank.xpRequired;
  const nextLevelStart = nextRank?.xpRequired ?? rank.xpRequired;

  return {
    totalXp,
    level: rank.level,
    rankName: rank.name,
    currentLevelXp: totalXp - currentLevelStart,
    nextLevelXp: nextLevelStart - currentLevelStart,
    rankTier: getRankTier(rank.level),
  };
}

/* ================================================================
   User Metrics (FREE actions only)
   ================================================================ */

interface UserMetrics {
  total_cooked: number;
  distinct_cuisines: number;
  no_waste_streak: number;
  total_saved_base: number;
  cooking_streak: number;

  total_inventory_added: number;
  total_pantry_added: number;
  total_freezer_added: number;
  total_rescued_before_expiry: number;
  total_expiry_checks: number;
  total_recipes_opened: number;
  total_shopping_lists_created: number;
  total_shopping_items_added: number;
  total_shopping_items_completed: number;
  cooked_from_inventory: number;
  cooked_near_expiry: number;
  cooked_from_existing: number;
  budget_recipes_cooked: number;
  active_free_action_streak: number;

  /** Rework 7 Oct 2026: the new features' own tables. */
  photo_meals_logged: number;
  journal_days: number;
  lists_completed: number;
  recipes_adapted: number;
  meal_plans_made: number;

  daily_cooked: number;
  weekly_cooked: number;
  weekly_cuisines: number;
  weekly_no_waste_days: number;
  weekly_cooking_days: number;
  weekly_saved: number;
  monthly_cuisines: number;
  monthly_cooked: number;
  active_no_waste_streak: number;
  active_cooking_streak: number;
}

/** The active free action streak as fetchUserMetrics counts it (read only; the Academy Home rank widget). */
export async function activeFreeActionStreak(userId: string): Promise<number> {
  return (await fetchUserMetrics(userId)).active_free_action_streak;
}

async function fetchUserMetrics(userId: string): Promise<UserMetrics> {
  const [rollups, events, shoppingLists, meals, adaptations, plans] = await Promise.all([
    supabase
      .from('daily_user_rollups')
      .select('date, cooked_count, saved_cooking_base, saved_waste_base, no_waste_day')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(2000),
    supabase
      .from('user_events')
      .select('event_type, metadata, created_at')
      .eq('user_id', userId)
      .not('event_type', 'like', 'academy_%')
      .limit(5000),
    supabase
      .from('shopping_lists')
      .select('id')
      .eq('user_id', userId)
      .limit(1000),
    // Kcal journal (S16). Only the slot date and the source are read — the
    // nutrition numbers themselves are not an achievement input.
    supabase
      .from('meals')
      .select('eaten_at, source')
      .eq('user_id', userId)
      .limit(5000),
    // "Cook it anyway" adapted recipes (S10).
    supabase
      .from('recipe_adaptations')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
    // Meal plans (S21).
    supabase
      .from('meal_plans')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
  ]);

  const rows = rollups.data ?? [];
  const evts = events.data ?? [];

  // Shopping lists the user closed out completely (every item checked). The
  // items table is keyed by list id, so it is read list by list.
  const listIds = (shoppingLists.data ?? []).map((l: { id: string }) => l.id);
  const shoppingItems = listIds.length > 0
    ? await supabase
        .from('shopping_list_items')
        .select('is_checked, shopping_list_id')
        .in('shopping_list_id', listIds)
        .limit(5000)
    : { data: [] as { is_checked: boolean; shopping_list_id: string }[] };

  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const weekAgoStr = new Date(now.getTime() - 7 * 86_400_000).toISOString().split('T')[0];
  const monthAgoStr = new Date(now.getTime() - 30 * 86_400_000).toISOString().split('T')[0];

  // ── Lifetime rollup aggregates ──
  let totalCooked = 0;
  let totalSavedBase = 0;
  let noWasteStreak = 0;
  let cookingStreak = 0;
  let tempNoWaste = 0;
  let tempCook = 0;

  for (const r of rows) {
    totalCooked += r.cooked_count ?? 0;
    totalSavedBase += (r.saved_cooking_base ?? 0) + (r.saved_waste_base ?? 0);
    if (r.no_waste_day) { tempNoWaste++; } else { noWasteStreak = Math.max(noWasteStreak, tempNoWaste); tempNoWaste = 0; }
    if ((r.cooked_count ?? 0) > 0) { tempCook++; } else { cookingStreak = Math.max(cookingStreak, tempCook); tempCook = 0; }
  }
  noWasteStreak = Math.max(noWasteStreak, tempNoWaste);
  cookingStreak = Math.max(cookingStreak, tempCook);

  // ── Active streaks (current ongoing from most recent day) ──
  let activeNoWasteStreak = 0;
  for (const r of rows) {
    if (r.no_waste_day) activeNoWasteStreak++;
    else break;
  }
  let activeCookingStreak = 0;
  for (const r of rows) {
    if ((r.cooked_count ?? 0) > 0) activeCookingStreak++;
    else break;
  }

  // ── Windowed rollup metrics ──
  const todayRows = rows.filter(r => r.date === todayStr);
  const weekRows = rows.filter(r => r.date >= weekAgoStr);
  const monthRows = rows.filter(r => r.date >= monthAgoStr);

  const dailyCooked = todayRows.reduce((s, r) => s + (r.cooked_count ?? 0), 0);
  const weeklyCooked = weekRows.reduce((s, r) => s + (r.cooked_count ?? 0), 0);
  const monthlyCooked = monthRows.reduce((s, r) => s + (r.cooked_count ?? 0), 0);
  const weeklyNoWasteDays = weekRows.filter(r => r.no_waste_day).length;
  const weeklyCookingDays = weekRows.filter(r => (r.cooked_count ?? 0) > 0).length;
  const weeklySaved = weekRows.reduce((s, r) => s + (r.saved_cooking_base ?? 0) + (r.saved_waste_base ?? 0), 0);

  // ── Event-based metrics ──
  const cookedEvents = evts.filter(e => e.event_type === 'recipe_cooked');
  const cuisines = new Set<string>();
  const weeklyCuisineSet = new Set<string>();
  const monthlyCuisineSet = new Set<string>();

  const weekAgoISO = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const monthAgoISO = new Date(now.getTime() - 30 * 86_400_000).toISOString();

  let cookedFromInventory = 0;
  let cookedNearExpiry = 0;
  let cookedFromExisting = 0;
  let budgetRecipesCooked = 0;

  for (const e of cookedEvents) {
    const meta = e.metadata as any;
    const cuisine = meta?.cuisine;
    if (cuisine) {
      const c = cuisine.toLowerCase();
      cuisines.add(c);
      if (e.created_at >= weekAgoISO) weeklyCuisineSet.add(c);
      if (e.created_at >= monthAgoISO) monthlyCuisineSet.add(c);
    }
    if (meta?.from_inventory) cookedFromInventory++;
    if (meta?.near_expiry) cookedNearExpiry++;
    if (meta?.from_existing_products) cookedFromExisting++;
    if (meta?.budget === 'low') budgetRecipesCooked++;
  }

  // Inventory events
  const inventoryAddedEvents = evts.filter(e => e.event_type === 'inventory_added' || e.event_type === 'purchase_added');
  const totalInventoryAdded = inventoryAddedEvents.length;

  let totalPantryAdded = 0;
  let totalFreezerAdded = 0;
  for (const e of inventoryAddedEvents) {
    const loc = (e.metadata as any)?.location;
    if (loc === 'pantry' || loc === 'longTerm') totalPantryAdded++;
    if (loc === 'freezer') totalFreezerAdded++;
  }

  // Rescued before expiry (consumed events where item was near expiry)
  const consumedEvents = evts.filter(e => e.event_type === 'inventory_consumed');
  let totalRescuedBeforeExpiry = 0;
  for (const e of consumedEvents) {
    const meta = e.metadata as any;
    if (meta?.near_expiry || meta?.rescued_before_expiry) totalRescuedBeforeExpiry++;
  }

  // Expiry checks
  const expiryCheckEvents = evts.filter(e => e.event_type === 'expiry_check');
  const totalExpiryChecks = expiryCheckEvents.length;

  // Recipe opened
  const recipeOpenedEvents = evts.filter(e => e.event_type === 'recipe_opened');
  const totalRecipesOpened = recipeOpenedEvents.length;

  // Shopping metrics (from tables, not events)
  const totalShoppingListsCreated = listIds.length;

  let totalShoppingItemsAdded = 0;
  let totalShoppingItemsCompleted = 0;
  const perList = new Map<string, { total: number; checked: number }>();
  for (const i of (shoppingItems.data ?? []) as { is_checked: boolean; shopping_list_id: string }[]) {
    totalShoppingItemsAdded++;
    if (i.is_checked) totalShoppingItemsCompleted++;
    const agg = perList.get(i.shopping_list_id) ?? { total: 0, checked: 0 };
    agg.total++;
    if (i.is_checked) agg.checked++;
    perList.set(i.shopping_list_id, agg);
  }
  // A list counts as completed only with at least three items, all checked.
  let listsCompleted = 0;
  for (const agg of perList.values()) {
    if (agg.total >= 3 && agg.checked === agg.total) listsCompleted++;
  }

  // Kcal journal: photo meals and distinct days with at least one logged meal.
  const mealRows = (meals.data ?? []) as { eaten_at: string | null; source: string | null }[];
  let photoMealsLogged = 0;
  const journalDaySet = new Set<string>();
  for (const m of mealRows) {
    if (m.source === 'photo') photoMealsLogged++;
    const d = m.eaten_at?.split('T')[0];
    if (d) journalDaySet.add(d);
  }

  // Free action streak: consecutive days with any free action in rollups
  // (cooked, no_waste_day, or any inventory/recipe event on that day)
  const eventDates = new Set<string>();
  for (const e of evts) {
    const d = e.created_at?.split('T')[0];
    if (d) eventDates.add(d);
  }
  for (const r of rows) {
    if ((r.cooked_count ?? 0) > 0 || r.no_waste_day) {
      eventDates.add(r.date);
    }
  }
  const sortedDates = [...eventDates].sort().reverse();
  let activeFreeActionStreak = 0;
  const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = 0; i < sortedDates.length; i++) {
    const expected = new Date(todayDate.getTime() - i * 86_400_000).toISOString().split('T')[0];
    if (sortedDates[i] === expected) {
      activeFreeActionStreak++;
    } else {
      break;
    }
  }

  return {
    total_cooked: totalCooked,
    distinct_cuisines: cuisines.size,
    no_waste_streak: noWasteStreak,
    total_saved_base: totalSavedBase,
    cooking_streak: cookingStreak,

    total_inventory_added: totalInventoryAdded,
    total_pantry_added: totalPantryAdded,
    total_freezer_added: totalFreezerAdded,
    total_rescued_before_expiry: totalRescuedBeforeExpiry,
    total_expiry_checks: totalExpiryChecks,
    total_recipes_opened: totalRecipesOpened,
    total_shopping_lists_created: totalShoppingListsCreated,
    total_shopping_items_added: totalShoppingItemsAdded,
    total_shopping_items_completed: totalShoppingItemsCompleted,
    cooked_from_inventory: cookedFromInventory,
    cooked_near_expiry: cookedNearExpiry,
    cooked_from_existing: cookedFromExisting,
    budget_recipes_cooked: budgetRecipesCooked,
    active_free_action_streak: activeFreeActionStreak,

    photo_meals_logged: photoMealsLogged,
    journal_days: journalDaySet.size,
    lists_completed: listsCompleted,
    recipes_adapted: adaptations.count ?? 0,
    meal_plans_made: plans.count ?? 0,

    daily_cooked: dailyCooked,
    weekly_cooked: weeklyCooked,
    weekly_cuisines: weeklyCuisineSet.size,
    weekly_no_waste_days: weeklyNoWasteDays,
    weekly_cooking_days: weeklyCookingDays,
    weekly_saved: weeklySaved,
    monthly_cuisines: monthlyCuisineSet.size,
    monthly_cooked: monthlyCooked,
    active_no_waste_streak: activeNoWasteStreak,
    active_cooking_streak: activeCookingStreak,
  };
}

/* ================================================================
   Core CRUD
   ================================================================ */

export interface Achievement {
  id: string;
  achievement_type: string;
  tier: string;
  unlocked_at: string;
  seen: boolean;
  metadata: Record<string, unknown>;
}

export async function getAchievements(userId: string): Promise<Achievement[]> {
  const { data, error } = await supabase
    .from('user_achievements')
    .select('*')
    .eq('user_id', userId)
    // v2 Savings records (achievements/keptSavings.ts) are not legacy achievements.
    .not('achievement_type', 'like', 'v2_%')
    .order('unlocked_at', { ascending: false })
    .limit(500);

  if (error) throw error;
  return (data ?? []) as Achievement[];
}

export async function markAchievementSeen(userId: string, achievementId: string): Promise<void> {
  await supabase
    .from('user_achievements')
    .update({ seen: true })
    .eq('id', achievementId)
    .eq('user_id', userId);
}

/* ================================================================
   Evaluation
   ================================================================ */

export async function evaluateAchievements(userId: string): Promise<Achievement[]> {
  const [metrics, existing] = await Promise.all([
    fetchUserMetrics(userId),
    getAchievements(userId),
  ]);

  const existingSet = new Set(existing.map(a => `${a.achievement_type}:${a.tier}`));
  const existingTypes = new Set(existing.map(a => a.achievement_type));
  const pendingInserts: any[] = [];
  const newlyUnlocked: Achievement[] = [];

  function tryInsert(type: string, tier: string, meta: Record<string, unknown>) {
    const key = `${type}:${tier}`;
    if (existingSet.has(key)) return;
    pendingInserts.push({
      user_id: userId,
      achievement_type: type,
      tier,
      metadata: meta,
    });
    existingSet.add(key);
    existingTypes.add(type);
  }

  const metricVal = (key: string) => (metrics as any)[key] ?? 0;

  for (const def of ACHIEVEMENT_DEFS) {
    if (def.chainAfter) {
      if (!existingTypes.has(def.chainAfter)) continue;
    }

    const rarityXp = RARITY_XP[def.rarity];

    switch (def.kind) {
      case 'cumulative': {
        const value = metricVal(def.metric!);
        let level = 1;
        while (level <= MAX_LEVEL) {
          const tiers = generateTiersForLevel(def, level);
          if (value < tiers[0].threshold) break;

          let allComplete = true;
          for (const t of tiers) {
            if (value >= t.threshold) {
              tryInsert(def.type, t.tier, {
                value, threshold: t.threshold, category: def.category, level, kind: 'cumulative',
                rarity: def.rarity, xp: tierXp(def.rarity, t.tier) * level,
              });
            } else {
              allComplete = false;
            }
          }
          if (!allComplete) break;
          level++;
        }
        break;
      }

      case 'compound': {
        for (const ct of def.compoundTiers!) {
          const allMet = ct.conditions.every(c => metricVal(c.metric) >= c.threshold);
          if (allMet) {
            const conditionSnapshot = ct.conditions.map(c => ({
              metric: c.metric, value: metricVal(c.metric), threshold: c.threshold,
            }));
            tryInsert(def.type, ct.tier, {
              conditions: conditionSnapshot, category: def.category, level: 1, kind: 'compound',
              rarity: def.rarity, xp: tierXp(def.rarity, ct.tier),
            });
          }
        }
        break;
      }

      case 'windowed': {
        const value = metricVal(def.metric!);
        for (const t of def.tiers!) {
          if (value >= t.threshold) {
            tryInsert(def.type, t.tier, {
              value, threshold: t.threshold, category: def.category, level: 1,
              kind: 'windowed', window: def.window,
              rarity: def.rarity, xp: tierXp(def.rarity, t.tier),
            });
          }
        }
        break;
      }

      case 'discovery': {
        const value = metricVal(def.metric!);
        if (value >= def.threshold!) {
          tryInsert(def.type, 'gold', {
            value, threshold: def.threshold, category: def.category, level: 1,
            kind: 'discovery', rarity: def.rarity, xp: rarityXp,
            ...(def.chainAfter ? { chainAfter: def.chainAfter } : {}),
          });
        }
        break;
      }

      case 'secret': {
        const value = metricVal(def.metric!);
        if (value >= def.threshold!) {
          tryInsert(def.type, 'diamond', {
            value, threshold: def.threshold, category: def.category, level: 1,
            kind: 'secret', rarity: def.rarity, xp: rarityXp,
          });
        }
        break;
      }
    }
  }

  if (pendingInserts.length > 0) {
    const { data: inserted, error: insertError } = await supabase
      .from('user_achievements')
      .insert(pendingInserts)
      .select();

    if (!insertError && inserted) {
      newlyUnlocked.push(...(inserted as Achievement[]));
    }
  }

  return newlyUnlocked;
}

/* ================================================================
   Progress
   ================================================================ */

export interface ConditionProgress {
  metric: string;
  currentValue: number;
  threshold: number;
  met: boolean;
}

export interface TierProgress {
  tier: string;
  threshold: number;
  unlocked: boolean;
  conditions?: ConditionProgress[];
}

export interface AchievementProgressItem {
  type: string;
  category: string;
  kind: AchievementKind;
  rarity: Rarity;
  currentValue: number;
  level?: number;
  hidden?: boolean;
  unlocked?: boolean;
  threshold?: number;
  window?: string;
  chainAfter?: string;
  chainReady?: boolean;
  xpReward: number;
  tiers?: TierProgress[];
}

export async function getAchievementProgress(userId: string): Promise<{
  progress: AchievementProgressItem[];
  xp: XpSummary;
  ranks: ChefRank[];
}> {
  const [metrics, existing] = await Promise.all([
    fetchUserMetrics(userId),
    getAchievements(userId),
  ]);

  const existingTypes = new Set(existing.map(a => a.achievement_type));
  const metricVal = (key: string) => (metrics as any)[key] ?? 0;

  const progress: AchievementProgressItem[] = [];

  for (const def of ACHIEVEMENT_DEFS) {
    const rarityXp = RARITY_XP[def.rarity];

    switch (def.kind) {
      case 'cumulative': {
        const value = metricVal(def.metric!);
        const activeLevel = getActiveLevel(def, value);
        const activeTiers = generateTiersForLevel(def, activeLevel);

        progress.push({
          type: def.type,
          category: def.category,
          kind: 'cumulative',
          rarity: def.rarity,
          currentValue: value,
          level: activeLevel,
          xpReward: rarityXp,
          tiers: activeTiers.map(t => ({
            tier: getBaseTier(t.tier),
            threshold: t.threshold,
            unlocked: value >= t.threshold,
          })),
        });
        break;
      }

      case 'compound': {
        const tiers: TierProgress[] = def.compoundTiers!.map(ct => {
          const conditions = ct.conditions.map(c => ({
            metric: c.metric,
            currentValue: metricVal(c.metric),
            threshold: c.threshold,
            met: metricVal(c.metric) >= c.threshold,
          }));
          return {
            tier: ct.tier,
            threshold: 0,
            unlocked: conditions.every(c => c.met),
            conditions,
          };
        });

        const nextTier = tiers.find(t => !t.unlocked);
        const overallProgress = nextTier?.conditions
          ? Math.min(...nextTier.conditions.map(c => c.currentValue / c.threshold)) * 100
          : 100;

        progress.push({
          type: def.type,
          category: def.category,
          kind: 'compound',
          rarity: def.rarity,
          currentValue: Math.round(overallProgress),
          xpReward: rarityXp,
          tiers,
        });
        break;
      }

      case 'windowed': {
        const value = metricVal(def.metric!);
        progress.push({
          type: def.type,
          category: def.category,
          kind: 'windowed',
          rarity: def.rarity,
          currentValue: value,
          window: def.window,
          xpReward: rarityXp,
          tiers: def.tiers!.map(t => ({
            tier: t.tier,
            threshold: t.threshold,
            unlocked: value >= t.threshold,
          })),
        });
        break;
      }

      case 'discovery': {
        const value = metricVal(def.metric!);
        const unlocked = value >= def.threshold!;
        const chainReady = def.chainAfter ? existingTypes.has(def.chainAfter) : undefined;

        progress.push({
          type: def.type,
          category: def.category,
          kind: 'discovery',
          rarity: def.rarity,
          currentValue: value,
          threshold: def.threshold,
          unlocked,
          chainAfter: def.chainAfter,
          chainReady,
          xpReward: rarityXp,
        });
        break;
      }

      case 'secret': {
        const value = metricVal(def.metric!);
        const unlocked = value >= def.threshold!;

        if (unlocked) {
          progress.push({
            type: def.type,
            category: def.category,
            kind: 'secret',
            rarity: def.rarity,
            hidden: false,
            currentValue: value,
            threshold: def.threshold,
            unlocked: true,
            xpReward: rarityXp,
          });
        } else {
          progress.push({
            type: def.type,
            category: def.category,
            kind: 'secret',
            rarity: 'mystery',
            hidden: true,
            currentValue: 0,
            unlocked: false,
            xpReward: 0,
          });
        }
        break;
      }
    }
  }

  const xp = calculateXpSummary(existing);

  return { progress, xp, ranks: CHEF_RANKS };
}
