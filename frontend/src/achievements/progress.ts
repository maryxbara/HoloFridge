/**
 * What the Profile level card, the achievements screen and the moments show,
 * from the server summary (`GET /api/achievements/v2/progress`) and the
 * catalogue. Pure; no store, no i18n.
 */

import { EXCHANGE_RATES } from '@/utils/currencyConversion';
import { visibleBadges, xpForLevel, XP_RULES, type Badge, type BadgeKey, type LevelProgress, type Rank, type SeasonBadge, type XpSource } from './catalog';

export interface ServerBadge {
  key: BadgeKey;
  value: number;
  target: number;
  earned: boolean;
  /** The server has no evidence for this badge yet. */
  unknown: boolean;
}

export interface ServerSeason {
  key: SeasonBadge['key'];
  value: number;
  target: number;
  earned: boolean;
  /** `YYYY-MM-DD` last day of the window. */
  until: string;
}

/** Shape of the v2 response body (minus `success`). */
export interface AchievementsV2 {
  summary: { totalXp: number; level: number; rank: string; inLevel: number; levelSize: number; remaining: number };
  week: { day: string; xp: number }[];
  badges: ServerBadge[];
  season: ServerSeason;
  pastSeasons: { key: SeasonBadge['key']; earned: boolean }[];
  plan: 'free' | 'standard' | 'premium';
  /** ISO 4217 code the savings badges were measured in. */
  currency: string;
  /** Photo meals still allowed this month; null when the plan has no cap or no access. */
  photoMealsLeft: number | null;
}

export const EMPTY_V2: AchievementsV2 = {
  summary: { totalXp: 0, level: 1, rank: 'apprentice', inLevel: 0, levelSize: 100, remaining: 100 },
  week: [],
  badges: [],
  season: { key: 'harvest_table', value: 0, target: 5, earned: false, until: '' },
  pastSeasons: [],
  plan: 'free',
  /** Unknown until the server answers; screens read the currency from `useSavingsCurrency`. */
  currency: '',
  photoMealsLeft: null,
};

/** The nearest 1-2-5 × 10ⁿ step: 2 075 → 2 000, 4 150 → 5 000, 46 → 50. Mirrors `niceAmount` in the backend's achievements/engine.ts. */
export function niceAmount(amount: number): number {
  if (!(amount > 0)) return 0;
  const scale = 10 ** Math.floor(Math.log10(amount));
  let best = scale;
  for (const step of [2, 5, 10]) if (Math.abs(step * scale - amount) < Math.abs(best - amount)) best = step * scale;
  return best;
}

/**
 * A USD amount in `currency` on the 1-2-5 steps, so a threshold reads as a
 * clean number: $50 / $100 / $500 are 2 000 / 5 000 / 20 000 ₴. Mirrors
 * `localThreshold` in the backend's achievements/engine.ts.
 */
export function localThreshold(usd: number, currency: string): number {
  const amount = usd * (EXCHANGE_RATES[currency] ?? 1);
  if (!(amount > 0)) return usd;
  return niceAmount(amount);
}

/**
 * A badge with its target in `currency`: the Savings badges take the
 * server's converted target when the server measured in that currency, else
 * the same conversion on the device's rates. Other badges are unchanged.
 */
export function inCurrency(badge: Badge, v2: AchievementsV2 | null, currency: string): Badge {
  if (badge.unit !== 'money') return badge;
  const served = v2 && v2.currency === currency ? v2.badges.find((b) => b.key === badge.key) : undefined;
  const target = served ? served.target : localThreshold(badge.target, currency);
  return target === badge.target ? badge : { ...badge, target };
}

export interface BadgeView {
  badge: Badge;
  value: number;
  target: number;
  earned: boolean;
  /** Secret and not earned: shown as "?" without a name. */
  hidden: boolean;
}

/**
 * Server badges joined with the catalogue (`visibleBadges`: the plan's badges
 * minus the ones without server evidence, so "N of M" counts only what this
 * user can earn). The three Rhythm badges count the device streak (the server
 * cannot see app opens yet), so `streakBest` fills them for display; their XP
 * is not paid until the server can verify it.
 */
export function badgeViews(v2: AchievementsV2 | null, streakBest: number, currency = v2?.currency ?? ''): BadgeView[] {
  const byKey = new Map((v2?.badges ?? []).map((b) => [b.key, b]));
  const plan = v2?.plan ?? 'free';
  return visibleBadges(plan).map((catalogBadge) => {
    const badge = inCurrency(catalogBadge, v2, currency);
    const s = byKey.get(badge.key);
    let value = s?.value ?? 0;
    let earned = s?.earned ?? false;
    if (badge.family === 'rhythm' && (!s || s.unknown)) {
      value = Math.min(streakBest, badge.target);
      earned = streakBest >= badge.target;
    }
    return { badge, value, target: badge.target, earned, hidden: badge.rarity === 'secret' && !earned };
  });
}

export function earnedCount(views: readonly BadgeView[]): { earned: number; total: number; rare: number } {
  return {
    earned: views.filter((v) => v.earned).length,
    total: views.length,
    rare: views.filter((v) => v.earned && v.badge.rarity === 'rare').length,
  };
}

/** The four medals on the Profile: earned first (newest catalogue order), then the nearest locked ones. */
export function profileStrip(views: readonly BadgeView[], count = 4): BadgeView[] {
  const earned = views.filter((v) => v.earned && !v.hidden);
  const locked = views
    .filter((v) => !v.earned && !v.hidden)
    .sort((a, b) => b.value / b.target - a.value / a.target);
  return [...earned, ...locked].slice(0, count);
}

export interface Hint {
  source: XpSource;
  count: number;
  xp: number;
}

/**
 * One next step for the level card ("Next: use 2 products before they expire ·
 * +20 XP"): products that expire soon when there are any, otherwise one recipe
 * from the fridge. Never more than the rule's daily limit.
 */
export function nextHint(progress: LevelProgress, expiringCount: number): Hint | null {
  if (progress.levelSize === 0) return null;
  const rule = (s: XpSource) => XP_RULES.find((r) => r.source === s)!;
  if (expiringCount > 0) {
    const r = rule('product_saved');
    const count = Math.max(1, Math.min(r.limit, expiringCount, Math.ceil(progress.remaining / r.xp), 2));
    return { source: 'product_saved', count, xp: count * r.xp };
  }
  const r = rule('recipe_cooked');
  return { source: 'recipe_cooked', count: 1, xp: r.xp };
}

/** Weeks to `rank` at the last seven days' pace; null when nothing was earned this week or the rank is reached. */
export function weeksToRank(totalXp: number, rank: Rank, week: readonly { xp: number }[]): number | null {
  const at = xpForLevel(rank.from);
  if (totalXp >= at) return null;
  const weekly = week.reduce((s, d) => s + d.xp, 0);
  if (weekly <= 0) return null;
  return Math.max(1, Math.ceil((at - totalXp) / weekly));
}