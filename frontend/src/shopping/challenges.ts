/**
 * Shopping challenges and the one tip (boards S1 and S3, 18 Nov 2026).
 *
 * Built only from the user's own history in `user_events` — thrown-away
 * products, priced purchases and cooked recipes — and every challenge carries
 * the numbers it came from, so the card can say "your last 4 weeks · 3 a week".
 * With too little history a challenge is not offered at all (no guessing);
 * a brand-new user gets starter challenges that need no history.
 *
 * Weeks run Monday to Sunday in local time. Pure: no I/O, `now` is passed in.
 */

export interface ChallengeEvent {
  event_type: string;
  occurred_at: string;
  product_name?: string | null;
  amount_base?: number | string | null;
}

export type ChallengeKey = 'waste' | 'spend' | 'cook' | 'starter_waste' | 'starter_cook';

export interface Challenge {
  key: ChallengeKey;
  /** The goal: waste "at most", spend "under" (USD base), cook "at least". */
  target: number;
  /** This week so far. */
  current: number;
  /** 0..1 toward done (for "at most" goals: how much of the week is still clean). */
  progress: number;
  done: boolean;
  failed: boolean;
  /** Where the target came from: weekly average over `weeks` full weeks; null for starters. */
  basis: { average: number; weeks: number } | null;
}

export interface ShoppingTip {
  kind: 'waste_often';
  product: string;
  count: number;
  days: number;
}

export interface ChallengeState {
  challenges: Challenge[];
  /** Full weeks in a row, ending last week, in which the main challenge would have been met. */
  streak: number;
  /** How many past weeks met each goal (medals). */
  earned: Partial<Record<'waste' | 'spend' | 'cook', number>>;
  tip: ShoppingTip | null;
  /** Weeks of history the targets could use (0 → starters only). */
  historyWeeks: number;
  /**
   * Times each product was thrown away in the last 30 days, keyed like Buy
   * again's usuals (lower case, single spaces). Buy again's "Buy less" line
   * (14 Dec 2026) reads it.
   */
  wasteCounts: Record<string, number>;
}

const DAY = 86_400_000;
const WASTE = new Set(['item_discarded', 'item_expired_removed']);
const HISTORY_WEEKS = 8;
const MIN_WEEKS = 3;
const TIP_DAYS = 30;
const TIP_MIN = 2;

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Local Monday 00:00 of the week `back` weeks before the one holding `now`. */
export function weekStart(now: Date, back = 0): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow - back * 7);
  return d;
}

interface WeekTotals {
  waste: number;
  spend: number;
  priced: number;
  cook: number;
  active: boolean;
}

function weekTotals(events: readonly ChallengeEvent[], from: Date, to: Date): WeekTotals {
  const t: WeekTotals = { waste: 0, spend: 0, priced: 0, cook: 0, active: false };
  for (const e of events) {
    const at = Date.parse(e.occurred_at);
    if (!(at >= from.getTime() && at < to.getTime())) continue;
    t.active = true;
    if (WASTE.has(e.event_type)) t.waste++;
    else if (e.event_type === 'recipe_cooked') t.cook++;
    else if (e.event_type === 'purchase_added' && num(e.amount_base) > 0) {
      t.spend += num(e.amount_base);
      t.priced++;
    }
  }
  return t;
}

const round = (n: number, step: number) => Math.max(step, Math.round(n / step) * step);

export function computeChallenges(events: readonly ChallengeEvent[], now: Date = new Date()): ChallengeState {
  const thisWeek = weekStart(now);
  const nextWeek = new Date(thisWeek.getTime() + 7 * DAY);
  const cur = weekTotals(events, thisWeek, nextWeek);
  const dayOfWeek = Math.min(7, Math.floor((now.getTime() - thisWeek.getTime()) / DAY) + 1);

  // Past full weeks, newest first; only weeks in which the user did anything count.
  const past: WeekTotals[] = [];
  for (let back = 1; back <= HISTORY_WEEKS; back++) {
    const w = weekTotals(events, weekStart(now, back), weekStart(now, back - 1));
    if (w.active) past.push(w);
  }
  const historyWeeks = past.length;
  const avg = (pick: (w: WeekTotals) => number, rows: WeekTotals[]) => rows.reduce((s, w) => s + pick(w), 0) / Math.max(1, rows.length);

  const challenges: Challenge[] = [];
  let wasteTarget: number | null = null;
  let spendTarget: number | null = null;
  let cookTarget: number | null = null;

  if (historyWeeks >= MIN_WEEKS) {
    const wasteAvg = avg((w) => w.waste, past);
    if (wasteAvg >= 1) {
      wasteTarget = Math.max(0, Math.floor(wasteAvg * 0.7));
      challenges.push(atMost('waste', wasteTarget, cur.waste, dayOfWeek, { average: wasteAvg, weeks: historyWeeks }));
    }
    const pricedWeeks = past.filter((w) => w.priced > 0);
    if (pricedWeeks.length >= MIN_WEEKS) {
      const spendAvg = avg((w) => w.spend, pricedWeeks);
      spendTarget = round(spendAvg * 0.9, 5);
      challenges.push(atMost('spend', spendTarget, cur.spend, dayOfWeek, { average: spendAvg, weeks: pricedWeeks.length }));
    }
    const cookAvg = avg((w) => w.cook, past);
    cookTarget = Math.max(1, Math.ceil(cookAvg + 1));
    challenges.push(atLeast('cook', cookTarget, cur.cook, { average: cookAvg, weeks: historyWeeks }));
  } else {
    challenges.push(atMost('starter_waste', 0, cur.waste, dayOfWeek, null));
    challenges.push(atLeast('starter_cook', 2, cur.cook, null));
  }

  // Medals and the streak: past weeks measured against today's targets.
  const met = (w: WeekTotals) => ({
    waste: wasteTarget != null && w.waste <= wasteTarget,
    spend: spendTarget != null && w.priced > 0 && w.spend < spendTarget,
    cook: cookTarget != null && w.cook >= cookTarget,
  });
  const earned: ChallengeState['earned'] = {};
  for (const w of past) {
    const m = met(w);
    for (const k of ['waste', 'spend', 'cook'] as const) if (m[k]) earned[k] = (earned[k] ?? 0) + 1;
  }
  let streak = 0;
  if (historyWeeks >= MIN_WEEKS) {
    for (let back = 1; back <= HISTORY_WEEKS; back++) {
      const w = weekTotals(events, weekStart(now, back), weekStart(now, back - 1));
      const m = met(w);
      if (w.active && (m.waste || m.spend || m.cook)) streak++;
      else break;
    }
  }

  return { challenges, streak, earned, tip: wasteTip(events, now), historyWeeks, wasteCounts: wasteCounts(events, now) };
}

function atMost(key: ChallengeKey, target: number, current: number, dayOfWeek: number, basis: Challenge['basis']): Challenge {
  const failed = current > target;
  const done = !failed && dayOfWeek >= 7;
  // "At most" goals fill as the week passes without crossing the line.
  const progress = failed ? 1 : Math.min(1, dayOfWeek / 7);
  return { key, target, current, progress, done, failed, basis };
}

function atLeast(key: ChallengeKey, target: number, current: number, basis: Challenge['basis']): Challenge {
  return { key, target, current, progress: Math.min(1, current / Math.max(1, target)), done: current >= target, failed: false, basis };
}

/** The product thrown away most often in the last 30 days, at least twice. */
export function wasteTip(events: readonly ChallengeEvent[], now: Date = new Date()): ShoppingTip | null {
  const since = now.getTime() - TIP_DAYS * DAY;
  const counts = new Map<string, { name: string; n: number }>();
  for (const e of events) {
    if (!WASTE.has(e.event_type) || !e.product_name) continue;
    if (Date.parse(e.occurred_at) < since) continue;
    const key = e.product_name.trim().toLowerCase();
    const hit = counts.get(key) ?? { name: e.product_name.trim(), n: 0 };
    hit.n++;
    counts.set(key, hit);
  }
  let best: { name: string; n: number } | null = null;
  for (const v of counts.values()) if (!best || v.n > best.n) best = v;
  return best && best.n >= TIP_MIN ? { kind: 'waste_often', product: best.name, count: best.n, days: TIP_DAYS } : null;
}

/** Times each product was thrown away in the last 30 days, by Buy again's name key. */
export function wasteCounts(events: readonly ChallengeEvent[], now: Date = new Date()): Record<string, number> {
  const since = now.getTime() - TIP_DAYS * DAY;
  const out: Record<string, number> = {};
  for (const e of events) {
    if (!WASTE.has(e.event_type) || !e.product_name) continue;
    if (Date.parse(e.occurred_at) < since) continue;
    const key = e.product_name.toLowerCase().trim().replace(/\s+/g, ' ');
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

export const CHALLENGE_EVENT_TYPES = ['item_discarded', 'item_expired_removed', 'purchase_added', 'recipe_cooked'] as const;
export const CHALLENGE_HISTORY_DAYS = HISTORY_WEEKS * 7 + 7;
