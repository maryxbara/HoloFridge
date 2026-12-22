/**
 * Ranks, XP and badges — the catalogue as a code constant (proposal "Holo —
 * Ranks, XP and Achievements", 9 Oct 2026). Pure data and arithmetic, nothing
 * from the network: the server computes the user's numbers, this file says
 * what they mean.
 *
 *   levels   XP for the next level = 100 × current level (level 2 at 100 total,
 *            level 5 at 1 000, level 8 at 2 800, level 20 at 19 000).
 *   ranks    the kitchen brigade, six steps over twenty levels; each one
 *            changes how Holo looks, and from Commis up opens one recipe
 *            Holo kept once one is chosen for it (`rankRecipes.ts`).
 *   badges   24 in 7 families (22 on Free: the two Nutrition badges need Kcal),
 *            plus one seasonal badge per season that never comes back.
 *
 * Same values as `backend/src/achievements/catalog.ts`; change both together.
 */

export type RankKey = 'apprentice' | 'commis' | 'line_cook' | 'sous_chef' | 'chef_de_cuisine' | 'maitre';

export interface Rank {
  key: RankKey;
  /** First and last level of the rank (inclusive). */
  from: number;
  to: number;
  /** What changes on Holo; `null` for the first rank (Holo as he is). */
  accessory: 'none' | 'scarf' | 'apron' | 'hat' | 'copper' | 'gold';
  /** What the rank opens; `holo_recipe` is promised only once `rankRecipes.ts` keeps one for it. */
  unlocks: readonly ('holo_recipe' | 'app_icon' | 'maitre_card')[];
}

export const RANKS: readonly Rank[] = [
  { key: 'apprentice', from: 1, to: 2, accessory: 'none', unlocks: [] },
  { key: 'commis', from: 3, to: 4, accessory: 'scarf', unlocks: ['holo_recipe'] },
  { key: 'line_cook', from: 5, to: 7, accessory: 'apron', unlocks: ['holo_recipe'] },
  { key: 'sous_chef', from: 8, to: 11, accessory: 'hat', unlocks: ['holo_recipe', 'app_icon'] },
  { key: 'chef_de_cuisine', from: 12, to: 19, accessory: 'copper', unlocks: ['holo_recipe', 'app_icon'] },
  { key: 'maitre', from: 20, to: 20, accessory: 'gold', unlocks: ['app_icon', 'maitre_card'] },
];

export const MAX_LEVEL = 20;

/** Total XP needed to *reach* `level` (level 1 = 0). */
export function xpForLevel(level: number): number {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  // sum of 100 × k for k = 1 … l-1
  return (100 * (l - 1) * l) / 2;
}

/** XP needed to go from `level` to the next one. */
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

export function nextRank(level: number): Rank | null {
  const current = rankForLevel(level);
  const i = RANKS.indexOf(current);
  return i < RANKS.length - 1 ? RANKS[i + 1] : null;
}

export interface LevelProgress {
  totalXp: number;
  level: number;
  rank: Rank;
  /** XP inside the current level and the size of the level. */
  inLevel: number;
  levelSize: number;
  /** 0–1; 1 at the top level. */
  share: number;
  /** XP still missing for the next level; 0 at the top. */
  remaining: number;
  /** The next level starts a new rank (copy names the rank, not the level). */
  nextIsNewRank: boolean;
  nextRank: Rank | null;
  /** Total XP where the next rank begins; null at the top rank. */
  nextRankAt: number | null;
}

export function levelProgress(totalXp: number): LevelProgress {
  const level = levelForXp(totalXp);
  const rank = rankForLevel(level);
  const levelSize = xpToNext(level);
  const inLevel = Math.max(0, totalXp - xpForLevel(level));
  const share = levelSize > 0 ? Math.max(0, Math.min(1, inLevel / levelSize)) : 1;
  const next = nextRank(level);
  return {
    totalXp: Math.max(0, totalXp),
    level,
    rank,
    inLevel,
    levelSize,
    share,
    remaining: levelSize > 0 ? Math.max(0, levelSize - inLevel) : 0,
    nextIsNewRank: level < MAX_LEVEL && rankForLevel(level + 1).key !== rank.key,
    nextRank: next,
    nextRankAt: next ? xpForLevel(next.from) : null,
  };
}

// ---------------------------------------------------------------------------
// XP rules (server-enforced; listed here so the UI can explain them)
// ---------------------------------------------------------------------------

/**
 * `streak_day` (+2/day, proposal §2) is not listed: app opens live on the
 * device and the server cannot verify them until an S1 table exists.
 */
export type XpSource = 'product_saved' | 'recipe_cooked' | 'shop_finished' | 'meal_logged' | 'clean_week' | 'academy';

export interface XpRule {
  source: XpSource;
  xp: number;
  /** Awards per local day (or per week for `clean_week`). */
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

/**
 * Holo accessory art (scarf, apron, hat, light strips) and the alternate app
 * icons are not drawn yet. While false, the rank list, rank sheet and level-up
 * card show only the recipe unlock; the ring colour per rank still changes.
 */
export const ASSETS_READY = false;

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------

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

/** The metric the badge counts; the unit decides the progress copy. */
export type BadgeUnit = 'products' | 'recipes' | 'days' | 'money' | 'swaps' | 'weeks' | 'shops' | 'members' | 'meals' | 'steps';

/** Where the badge sheet's one forward action leads. */
export type BadgeAction = 'expiring' | 'recipes' | 'freezer' | 'insights' | 'streak' | 'meal_plan' | 'shopping' | 'family' | 'kcal' | 'holo_recipes';

export interface Badge {
  key: BadgeKey;
  family: BadgeFamily;
  rarity: BadgeRarity;
  xp: number;
  /** Target value of the counted metric (1 for one-off badges). */
  target: number;
  unit: BadgeUnit;
  /** Ionicons glyph on the medal. */
  icon: string;
  action: BadgeAction;
  /** Needs Kcal, which Free does not have. */
  standardPlus?: boolean;
}

export const BADGES: readonly Badge[] = [
  // Zero waste
  { key: 'first_save', family: 'zero_waste', rarity: 'common', xp: 10, target: 1, unit: 'products', icon: 'leaf-outline', action: 'expiring' },
  { key: 'rescue_chef', family: 'zero_waste', rarity: 'common', xp: 30, target: 10, unit: 'recipes', icon: 'flame-outline', action: 'expiring' },
  { key: 'freezer_wise', family: 'zero_waste', rarity: 'common', xp: 20, target: 5, unit: 'products', icon: 'snow-outline', action: 'freezer' },
  { key: 'clean_shelf', family: 'zero_waste', rarity: 'rare', xp: 50, target: 7, unit: 'days', icon: 'reorder-three-outline', action: 'expiring' },
  { key: 'nothing_wasted', family: 'zero_waste', rarity: 'rare', xp: 150, target: 30, unit: 'days', icon: 'shield-checkmark-outline', action: 'expiring' },
  // Savings
  { key: 'saved_50', family: 'savings', rarity: 'common', xp: 20, target: 50, unit: 'money', icon: 'cash-outline', action: 'insights' },
  { key: 'saved_100', family: 'savings', rarity: 'common', xp: 40, target: 100, unit: 'money', icon: 'wallet-outline', action: 'insights' },
  { key: 'saved_500', family: 'savings', rarity: 'rare', xp: 150, target: 500, unit: 'money', icon: 'diamond-outline', action: 'insights' },
  // Rhythm
  { key: 'seven_calm_days', family: 'rhythm', rarity: 'common', xp: 20, target: 7, unit: 'days', icon: 'water-outline', action: 'streak' },
  { key: 'thirty_days', family: 'rhythm', rarity: 'rare', xp: 60, target: 30, unit: 'days', icon: 'moon-outline', action: 'streak' },
  { key: 'hundred_days', family: 'rhythm', rarity: 'rare', xp: 150, target: 100, unit: 'days', icon: 'sunny-outline', action: 'streak' },
  // Kitchen
  { key: 'first_recipe', family: 'kitchen', rarity: 'common', xp: 10, target: 1, unit: 'recipes', icon: 'restaurant-outline', action: 'recipes' },
  { key: 'ten_from_fridge', family: 'kitchen', rarity: 'common', xp: 30, target: 10, unit: 'recipes', icon: 'cube-outline', action: 'recipes' },
  { key: 'second_life', family: 'kitchen', rarity: 'common', xp: 20, target: 5, unit: 'swaps', icon: 'swap-horizontal-outline', action: 'recipes' },
  { key: 'week_planner', family: 'kitchen', rarity: 'common', xp: 20, target: 7, unit: 'days', icon: 'calendar-outline', action: 'meal_plan' },
  { key: 'full_circle', family: 'kitchen', rarity: 'rare', xp: 80, target: 4, unit: 'steps', icon: 'sync-outline', action: 'meal_plan' },
  // Shopping
  { key: 'ready_for_saturday', family: 'shopping', rarity: 'common', xp: 10, target: 1, unit: 'shops', icon: 'basket-outline', action: 'shopping' },
  { key: 'clean_run', family: 'shopping', rarity: 'common', xp: 20, target: 1, unit: 'shops', icon: 'checkmark-done-outline', action: 'shopping' },
  { key: 'under_budget', family: 'shopping', rarity: 'rare', xp: 80, target: 4, unit: 'weeks', icon: 'trending-down-outline', action: 'shopping' },
  // Family
  { key: 'shared_fridge', family: 'family', rarity: 'common', xp: 20, target: 2, unit: 'members', icon: 'people-outline', action: 'family' },
  { key: 'family_table', family: 'family', rarity: 'common', xp: 30, target: 5, unit: 'recipes', icon: 'home-outline', action: 'meal_plan' },
  // Nutrition (Standard+)
  { key: 'honest_plate', family: 'nutrition', rarity: 'common', xp: 20, target: 7, unit: 'days', icon: 'journal-outline', action: 'kcal', standardPlus: true },
  { key: 'balanced_week', family: 'nutrition', rarity: 'rare', xp: 60, target: 5, unit: 'days', icon: 'fitness-outline', action: 'kcal', standardPlus: true },
  // Secret
  { key: 'holos_favourite', family: 'secret', rarity: 'secret', xp: 50, target: 1, unit: 'recipes', icon: 'sparkles-outline', action: 'holo_recipes' },
];

export const BADGE_FAMILIES: readonly BadgeFamily[] = ['zero_waste', 'savings', 'rhythm', 'kitchen', 'shopping', 'family', 'nutrition', 'secret'];

export function badge(key: BadgeKey): Badge {
  const b = BADGES.find((x) => x.key === key);
  if (!b) throw new Error(`unknown badge ${key}`);
  return b;
}

/**
 * Badges the server has no evidence for yet (no budget-vs-spend record, no
 * family-plan cooking record, no kcal-range days). Not shown at all until the
 * server can verify them; mirrored in backend/src/achievements/catalog.ts.
 */
export const UNVERIFIED_BADGES: readonly BadgeKey[] = ['under_budget', 'family_table', 'balanced_week'];

/**
 * Badges a plan can see: Free has no Kcal, so the two Nutrition badges are not
 * shown; badges without server evidence are not shown to anyone.
 */
export function visibleBadges(plan: 'free' | 'standard' | 'premium'): readonly Badge[] {
  return BADGES.filter((b) => !UNVERIFIED_BADGES.includes(b.key) && (plan !== 'free' || !b.standardPlus));
}

// ---------------------------------------------------------------------------
// Seasons — one badge per season, available only in its window, never again
// ---------------------------------------------------------------------------

export type SeasonKey = 'winter' | 'spring' | 'summer' | 'autumn';

export interface SeasonBadge {
  season: SeasonKey;
  key: 'first_frost' | 'spring_greens' | 'summer_market' | 'harvest_table';
  /** First month of the window, 1–12; the window is three months. */
  startMonth: number;
  target: number;
  unit: BadgeUnit;
  icon: string;
  action: BadgeAction;
  xp: number;
}

/** Every season badge counts recipes cooked inside its window — the one thing the server verifies today. */
export const SEASON_BADGES: readonly SeasonBadge[] = [
  { season: 'winter', key: 'first_frost', startMonth: 12, target: 5, unit: 'recipes', icon: 'snow-outline', action: 'recipes', xp: 50 },
  { season: 'spring', key: 'spring_greens', startMonth: 3, target: 10, unit: 'recipes', icon: 'leaf-outline', action: 'recipes', xp: 50 },
  { season: 'summer', key: 'summer_market', startMonth: 6, target: 5, unit: 'recipes', icon: 'star-outline', action: 'recipes', xp: 50 },
  { season: 'autumn', key: 'harvest_table', startMonth: 9, target: 5, unit: 'recipes', icon: 'leaf-outline', action: 'recipes', xp: 50 },
];

export interface SeasonWindow {
  badge: SeasonBadge;
  /** Local date of the last day of the window. */
  until: Date;
}

/** The season `date` falls in and when its window closes (Dec–Feb, Mar–May, Jun–Aug, Sep–Nov). */
export function currentSeason(date: Date): SeasonWindow {
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  const b = SEASON_BADGES.find((s) => {
    const months = [s.startMonth, (s.startMonth % 12) + 1, ((s.startMonth + 1) % 12) + 1];
    return months.includes(month);
  }) ?? SEASON_BADGES[0];
  const endMonth = ((b.startMonth + 1) % 12) + 1; // third month of the window
  const endYear = b.startMonth === 12 && month !== 12 ? year : b.startMonth === 12 ? year + 1 : year;
  const until = new Date(endYear, endMonth, 0); // day 0 of the following month = last day of endMonth
  return { badge: b, until };
}

/** Seasons already over this year and the one before, newest first (for "Past seasons"). */
export function pastSeasons(date: Date, count = 2): SeasonBadge[] {
  const current = currentSeason(date).badge;
  const i = SEASON_BADGES.indexOf(current);
  const out: SeasonBadge[] = [];
  for (let k = 1; k <= count; k += 1) out.push(SEASON_BADGES[(i - k + SEASON_BADGES.length * 2) % SEASON_BADGES.length]);
  return out;
}

/**
 * What "Past seasons" shows: only seasons the user earned, and none that closed
 * before the account existed. `past` is the server's list, newest first, over
 * the server's UTC windows (Dec–Feb, Mar–May, Jun–Aug, Sep–Nov).
 */
export function shownPastSeasons<T extends { earned: boolean }>(past: readonly T[], now: Date, accountCreatedAt?: string | null): T[] {
  const created = accountCreatedAt ? Date.parse(accountCreatedAt) : NaN;
  const month = now.getUTCMonth();
  const windowStart = month - ((month + 1) % 3);
  return past.filter((p, i) => p.earned && !(Date.UTC(now.getUTCFullYear(), windowStart - 3 * i, 1) <= created));
}

// ---------------------------------------------------------------------------
// Rank colours (rings only — turquoise is for primary actions and rings)
// ---------------------------------------------------------------------------

export const RANK_RING: Record<Rank['accessory'], string> = {
  none: '#32C0B5',
  scarf: '#32C0B5',
  apron: '#32C0B5',
  hat: '#32C0B5',
  copper: '#B87333',
  gold: '#D4AF37',
};

/** Medal rim by rarity: turquoise, amber-gold, silver. */
export const RARITY_RIM: Record<BadgeRarity, string> = {
  common: '#32C0B5',
  rare: '#D4AF37',
  secret: '#C0C0C0',
};

/** Icy blue in winter; each season has its own rim. */
export const SEASON_RIM: Record<SeasonKey, string> = {
  winter: '#89D3FF',
  spring: '#7ED6A3',
  summer: '#F5C156',
  autumn: '#D08A4E',
};
