/**
 * Ranks, XP and badges — the catalogue as a code constant (proposal "Holo —
 * Ranks, XP and Achievements", 9 Oct 2026). The server is the only place XP
 * is computed; the client never writes it.
 *
 * Same values as `frontend/src/achievements/catalog.ts`; change both together
 * (`tests/achievements/catalogMirror.test.ts` checks).
 */

export type RankKey = 'apprentice' | 'commis' | 'line_cook' | 'sous_chef' | 'chef_de_cuisine' | 'maitre';

export interface Rank {
  key: RankKey;
  from: number;
  to: number;
}

export const RANKS: readonly Rank[] = [
  { key: 'apprentice', from: 1, to: 2 },
  { key: 'commis', from: 3, to: 4 },
  { key: 'line_cook', from: 5, to: 7 },
  { key: 'sous_chef', from: 8, to: 11 },
  { key: 'chef_de_cuisine', from: 12, to: 19 },
  { key: 'maitre', from: 20, to: 20 },
];

export const MAX_LEVEL = 20;

/** Total XP needed to reach `level` (level 1 = 0): 100 × 1 + 100 × 2 + … */
export function xpForLevel(level: number): number {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  return (100 * (l - 1) * l) / 2;
}

export function xpToNext(level: number): number {
  return level >= MAX_LEVEL ? 0 : 100 * level;
}

export function levelForXp(totalXp: number): number {
  const xp = Math.max(0, totalXp);
  let level = 1;
  while (level < MAX_LEVEL && xp >= xpForLevel(level + 1)) level += 1;
  return level;
}

export function rankForLevel(level: number): Rank {
  return RANKS.find((r) => level >= r.from && level <= r.to) ?? RANKS[RANKS.length - 1];
}

/** `streak_day` (+2/day) is not listed: app opens live on the device until an S1 table exists. */
export type XpSource = 'product_saved' | 'recipe_cooked' | 'shop_finished' | 'meal_logged' | 'clean_week' | 'academy';

export interface XpRule {
  source: XpSource;
  xp: number;
  limit: number;
  per: 'day' | 'week';
}

export const XP_RULES: readonly XpRule[] = [
  { source: 'product_saved', xp: 10, limit: 6, per: 'day' },
  { source: 'recipe_cooked', xp: 15, limit: 3, per: 'day' },
  { source: 'shop_finished', xp: 20, limit: 1, per: 'day' },
  { source: 'meal_logged', xp: 5, limit: 3, per: 'day' },
  { source: 'clean_week', xp: 50, limit: 1, per: 'week' },
  /** Holo Academy: each completion carries its own XP (academy_node_completions.xp). */
  { source: 'academy', xp: 0, limit: 10, per: 'day' },
];

export const DAILY_XP_CAP = 150;

/** Mirrors `UNVERIFIED_BADGES` in frontend/src/achievements/catalog.ts: no server evidence yet, never returned. */
export const UNVERIFIED_BADGES: readonly BadgeKey[] = ['under_budget', 'family_table', 'balanced_week'];

export type BadgeFamily = 'zero_waste' | 'savings' | 'rhythm' | 'kitchen' | 'shopping' | 'family' | 'nutrition' | 'secret';
export type BadgeRarity = 'common' | 'rare' | 'secret';

export type BadgeKey =
  | 'first_save'
  | 'rescue_chef'
  | 'freezer_wise'
  | 'clean_shelf'
  | 'nothing_wasted'
  | 'saved_50'
  | 'saved_100'
  | 'saved_500'
  | 'seven_calm_days'
  | 'thirty_days'
  | 'hundred_days'
  | 'first_recipe'
  | 'ten_from_fridge'
  | 'second_life'
  | 'week_planner'
  | 'full_circle'
  | 'ready_for_saturday'
  | 'clean_run'
  | 'under_budget'
  | 'shared_fridge'
  | 'family_table'
  | 'honest_plate'
  | 'balanced_week'
  | 'holos_favourite';

export interface Badge {
  key: BadgeKey;
  family: BadgeFamily;
  rarity: BadgeRarity;
  xp: number;
  target: number;
  standardPlus?: boolean;
}

export const BADGES: readonly Badge[] = [
  { key: 'first_save', family: 'zero_waste', rarity: 'common', xp: 10, target: 1 },
  { key: 'rescue_chef', family: 'zero_waste', rarity: 'common', xp: 30, target: 10 },
  { key: 'freezer_wise', family: 'zero_waste', rarity: 'common', xp: 20, target: 5 },
  { key: 'clean_shelf', family: 'zero_waste', rarity: 'rare', xp: 50, target: 7 },
  { key: 'nothing_wasted', family: 'zero_waste', rarity: 'rare', xp: 150, target: 30 },
  { key: 'saved_50', family: 'savings', rarity: 'common', xp: 20, target: 50 },
  { key: 'saved_100', family: 'savings', rarity: 'common', xp: 40, target: 100 },
  { key: 'saved_500', family: 'savings', rarity: 'rare', xp: 150, target: 500 },
  { key: 'seven_calm_days', family: 'rhythm', rarity: 'common', xp: 20, target: 7 },
  { key: 'thirty_days', family: 'rhythm', rarity: 'rare', xp: 60, target: 30 },
  { key: 'hundred_days', family: 'rhythm', rarity: 'rare', xp: 150, target: 100 },
  { key: 'first_recipe', family: 'kitchen', rarity: 'common', xp: 10, target: 1 },
  { key: 'ten_from_fridge', family: 'kitchen', rarity: 'common', xp: 30, target: 10 },
  { key: 'second_life', family: 'kitchen', rarity: 'common', xp: 20, target: 5 },
  { key: 'week_planner', family: 'kitchen', rarity: 'common', xp: 20, target: 7 },
  { key: 'full_circle', family: 'kitchen', rarity: 'rare', xp: 80, target: 4 },
  { key: 'ready_for_saturday', family: 'shopping', rarity: 'common', xp: 10, target: 1 },
  { key: 'clean_run', family: 'shopping', rarity: 'common', xp: 20, target: 1 },
  { key: 'under_budget', family: 'shopping', rarity: 'rare', xp: 80, target: 4 },
  { key: 'shared_fridge', family: 'family', rarity: 'common', xp: 20, target: 2 },
  { key: 'family_table', family: 'family', rarity: 'common', xp: 30, target: 5 },
  { key: 'honest_plate', family: 'nutrition', rarity: 'common', xp: 20, target: 7, standardPlus: true },
  { key: 'balanced_week', family: 'nutrition', rarity: 'rare', xp: 60, target: 5, standardPlus: true },
  { key: 'holos_favourite', family: 'secret', rarity: 'secret', xp: 50, target: 1 },
];

export type SeasonBadgeKey = 'first_frost' | 'spring_greens' | 'summer_market' | 'harvest_table';

export interface SeasonBadge {
  key: SeasonBadgeKey;
  /** First month of the three-month window, 1–12. */
  startMonth: number;
  target: number;
  xp: number;
}

export const SEASON_BADGES: readonly SeasonBadge[] = [
  { key: 'first_frost', startMonth: 12, target: 5, xp: 50 },
  { key: 'spring_greens', startMonth: 3, target: 10, xp: 50 },
  { key: 'summer_market', startMonth: 6, target: 5, xp: 50 },
  { key: 'harvest_table', startMonth: 9, target: 5, xp: 50 },
];

/** The season a date falls in: Dec–Feb, Mar–May, Jun–Aug, Sep–Nov. */
export function seasonFor(date: Date): SeasonBadge {
  const month = date.getUTCMonth() + 1;
  return (
    SEASON_BADGES.find((s) => [s.startMonth, (s.startMonth % 12) + 1, ((s.startMonth + 1) % 12) + 1].includes(month)) ?? SEASON_BADGES[0]
  );
}

/** UTC start (inclusive) and end (exclusive) of the season window containing `date`. */
export function seasonWindow(date: Date): { start: Date; end: Date } {
  const s = seasonFor(date);
  const month = date.getUTCMonth() + 1;
  let year = date.getUTCFullYear();
  if (s.startMonth === 12 && month !== 12) year -= 1;
  const start = new Date(Date.UTC(year, s.startMonth - 1, 1));
  const end = new Date(Date.UTC(year, s.startMonth - 1 + 3, 1));
  return { start, end };
}
