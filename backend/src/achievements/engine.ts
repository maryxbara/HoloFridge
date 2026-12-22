/**
 * The XP and badge arithmetic, pure so it is testable without a database.
 *
 * XP is never stored and never written by the client: it is recomputed from
 * the source events (stock changes, cooked recipes, finished shops, logged
 * meals, clean weeks). That makes it idempotent by construction — an undone
 * or deleted source simply stops counting. Every rule has a per-day limit,
 * the day as a whole is capped at `DAILY_XP_CAP`, and a badge pays its XP
 * once when earned.
 */

import { BADGES, DAILY_XP_CAP, levelForXp, rankForLevel, UNVERIFIED_BADGES, xpForLevel, xpToNext, XP_RULES, type Badge, type BadgeKey, type SeasonBadge, type XpSource } from './catalog.js';

export interface SourceEvent {
  source: XpSource;
  /** Local day `YYYY-MM-DD` (or any day inside the week for `clean_week`). */
  day: string;
  /** Unique per source row; duplicates count once. */
  id: string;
  /** XP of this row, for sources that pay per row (`academy`); otherwise the rule's. */
  xp?: number;
}

export interface ActionXp {
  xp: number;
  /** Capped XP by day (weekly awards sit on their `day`, outside the daily cap). */
  byDay: Record<string, number>;
}

const RULE = Object.fromEntries(XP_RULES.map((r) => [r.source, r])) as Record<XpSource, (typeof XP_RULES)[number]>;

/** ISO week key `YYYY-Www` for a `YYYY-MM-DD` day. */
export function isoWeek(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function computeActionXp(events: readonly SourceEvent[]): ActionXp {
  const seen = new Set<string>();
  const perPeriod = new Map<string, number>(); // `${source}|${period}` → count
  const dayXp: Record<string, number> = {};
  const weekXpByDay: Record<string, number> = {};

  for (const e of events) {
    const rule = RULE[e.source];
    if (!rule) continue;
    const dedupe = `${e.source}|${e.id}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const period = rule.per === 'week' ? isoWeek(e.day) : e.day;
    const key = `${e.source}|${period}`;
    const n = perPeriod.get(key) ?? 0;
    if (n >= rule.limit) continue;
    perPeriod.set(key, n + 1);
    const xp = e.source === 'academy' ? Math.max(0, e.xp ?? 0) : rule.xp;
    if (rule.per === 'week') weekXpByDay[e.day] = (weekXpByDay[e.day] ?? 0) + xp;
    else dayXp[e.day] = (dayXp[e.day] ?? 0) + xp;
  }

  const byDay: Record<string, number> = {};
  for (const [day, xp] of Object.entries(dayXp)) byDay[day] = Math.min(DAILY_XP_CAP, xp);
  for (const [day, xp] of Object.entries(weekXpByDay)) byDay[day] = (byDay[day] ?? 0) + xp;
  const xp = Object.values(byDay).reduce((s, v) => s + v, 0);
  return { xp, byDay };
}

/**
 * Current value of every badge's metric; `null` when the server has no data
 * for it yet (the badge shows as locked with no progress, and pays nothing).
 */
export type BadgeMetrics = Partial<Record<BadgeKey, number | null>>;

export interface BadgeProgress {
  key: BadgeKey;
  value: number;
  target: number;
  earned: boolean;
  /** No server evidence yet; the client may fill it from device data (streak). */
  unknown: boolean;
}

/** Badges the plan can see; the ones without server evidence are never returned (9 Oct fix, STEP 1). */
export function visibleBadges(plan: 'free' | 'standard' | 'premium'): readonly Badge[] {
  return BADGES.filter((b) => !UNVERIFIED_BADGES.includes(b.key) && (plan !== 'free' || !b.standardPlus));
}

/**
 * A finished shop is a day with at least `min` purchase_added events: one or
 * two scanned items are a top-up, not a shop (9 Oct fix, STEP 6).
 */
export const SHOP_MIN_PURCHASES = 3;
export function shopDays(purchaseDays: readonly string[], min = SHOP_MIN_PURCHASES): string[] {
  const byDay = new Map<string, number>();
  for (const d of purchaseDays) byDay.set(d, (byDay.get(d) ?? 0) + 1);
  return [...byDay.entries()].filter(([, n]) => n >= min).map(([d]) => d).sort();
}

/** The nearest 1-2-5 × 10ⁿ step: 2 075 → 2 000, 4 150 → 5 000, 46 → 50. */
export function niceAmount(amount: number): number {
  if (!(amount > 0)) return 0;
  const scale = 10 ** Math.floor(Math.log10(amount));
  let best = scale;
  for (const step of [2, 5, 10]) if (Math.abs(step * scale - amount) < Math.abs(best - amount)) best = step * scale;
  return best;
}

/**
 * A USD amount in the user's currency on the 1-2-5 steps, so a threshold reads
 * as a clean number: $50 / $100 / $500 at 41.5 ₴ are 2 000 / 5 000 / 20 000 ₴.
 * Mirrored by `localThreshold` in the frontend's achievements/progress.ts.
 */
export function localThreshold(usd: number, rate: number): number {
  const amount = usd * rate;
  if (!(amount > 0)) return usd;
  return niceAmount(amount);
}

/** A Savings badge already earned: it stays earned whatever today's threshold is. */
export interface KeptBadge {
  /** The target it was earned at, in `currency`. */
  target: number;
  currency: string;
}

export interface KeptBadges {
  /** ISO 4217 code the savings metrics are in. */
  currency?: string;
  earned?: ReadonlyMap<BadgeKey, KeptBadge>;
}

/**
 * `moneyRate` converts the USD Savings thresholds into the currency the savings
 * metrics are in. A badge in `kept.earned` stays earned (and pays its XP) and
 * keeps the target it was earned at; only unearned badges get today's threshold.
 */
export function evaluateBadges(metrics: BadgeMetrics, plan: 'free' | 'standard' | 'premium', moneyRate = 1, kept: KeptBadges = {}): BadgeProgress[] {
  return visibleBadges(plan).map((b) => {
    const raw = metrics[b.key];
    const unknown = raw === null || raw === undefined;
    const value = unknown ? 0 : Math.max(0, raw as number);
    const target = b.family === 'savings' ? localThreshold(b.target, moneyRate) : b.target;
    const before = kept.earned?.get(b.key);
    if (before) return { key: b.key, value, target: before.currency === kept.currency ? before.target : target, earned: true, unknown };
    return { key: b.key, value, target, earned: !unknown && value >= target, unknown };
  });
}

export function badgeXp(progress: readonly BadgeProgress[]): number {
  const byKey = new Map(BADGES.map((b) => [b.key, b.xp]));
  return progress.filter((p) => p.earned).reduce((s, p) => s + (byKey.get(p.key) ?? 0), 0);
}

export interface SeasonProgress {
  key: SeasonBadge['key'];
  value: number;
  target: number;
  earned: boolean;
  /** `YYYY-MM-DD` of the window's last day. */
  until: string;
}

export interface Summary {
  totalXp: number;
  level: number;
  rank: ReturnType<typeof rankForLevel>['key'];
  inLevel: number;
  levelSize: number;
  remaining: number;
}

export function summarize(totalXp: number): Summary {
  const level = levelForXp(totalXp);
  const levelSize = xpToNext(level);
  const inLevel = Math.max(0, totalXp - xpForLevel(level));
  return { totalXp, level, rank: rankForLevel(level).key, inLevel, levelSize, remaining: levelSize > 0 ? Math.max(0, levelSize - inLevel) : 0 };
}

/** Longest run of consecutive `YYYY-MM-DD` days in `days`. */
export function longestRun(days: Iterable<string>): number {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of sorted) {
    const t = Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
    run = prev !== null && t - prev === 86_400_000 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

/** `YYYY-MM-DD` of an ISO timestamp in the given UTC offset (minutes). */
export function localDay(iso: string, offsetMinutes = 0): string {
  const t = new Date(iso).getTime() + offsetMinutes * 60_000;
  return new Date(t).toISOString().slice(0, 10);
}
