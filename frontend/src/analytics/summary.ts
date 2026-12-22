/**
 * Analytics — the one place its numbers are computed (12 Oct). The Home
 * widget, the Analytics page, the details pages and the report all read the
 * output of `computeAnalytics`, so a number never differs between them.
 *
 * Inputs are the user's own records: `user_events` (fridge, shopping and
 * recipe events), the daily rollups (money kept out of the bin) and the
 * server's meal summary (kcal; Standard and up). Nothing here calls a model.
 *
 * Counts are products, not grams: a product used twice in a period is one
 * product used. Wasted = removed as expired or thrown away. Unknown is never
 * zero: a figure the records cannot give (spend without prices, "from list"
 * before it was recorded) is null and shown as "—".
 */

import { COOKING_SAVINGS_RATIO, COUNTRY_AVG_FOOD_COSTS, COUNTRY_TAKEOUT_COSTS, DEFAULT_ITEM_WEIGHT_G, FALLBACK_AVG_COST_PER_KG, FALLBACK_TAKEOUT_COST } from '@/utils/savingsEstimates';
import type { OutcomeTally } from '@/rescue/outcomes';
import type { MealSummary } from '@/kcal/types';
import { productKeyer } from './productKey';

export type AnalyticsPeriod = 'week' | 'month' | 'quarter';
export type AnalyticsArea = 'fridge' | 'kcal' | 'shopping' | 'recipes';

export const ANALYTICS_PERIODS: readonly AnalyticsPeriod[] = ['week', 'month', 'quarter'];
export const ANALYTICS_AREAS: readonly AnalyticsArea[] = ['fridge', 'kcal', 'shopping', 'recipes'];

/** Rolling windows ending today; 90 days stays under the server's 92-day summary cap. */
export const PERIOD_DAYS: Record<AnalyticsPeriod, number> = { week: 7, month: 30, quarter: 90 };

export const ANALYTICS_EVENT_TYPES = ['inventory_consumed', 'inventory_added', 'purchase_added', 'item_discarded', 'item_expired_removed', 'recipe_cooked'] as const;

/** A logged day within this share of the target counts as on track. */
export const ON_TRACK_SHARE = 0.1;
export const TOP_N = 5;
export const MAX_BARS = 7;

export interface AnalyticsEvent {
  event_type: string;
  occurred_at: string;
  product_id?: string | null;
  quantity_g?: number | string | null;
  product_name?: string | null;
  recipe_id?: string | null;
  recipe_name?: string | null;
  servings?: number | string | null;
  near_expiry?: boolean | null;
  amount_base?: number | string | null;
  metadata?: { qty?: unknown; unit?: unknown; source?: unknown; from_fridge?: unknown } | null;
}

export interface SavedRollup {
  date: string;
  saved_waste_base: number;
  saved_cooking_base?: number;
}

/** [from, to) in local time; `dates` are its civil days, oldest first. */
export interface PeriodRange {
  from: Date;
  to: Date;
  fromDate: string;
  toDate: string;
  days: number;
  dates: string[];
}

export interface ProductLine {
  key: string;
  name: string;
  /** Events in the period (times used / bought / thrown away). */
  count: number;
  /** Total in the product's own unit when every event agreed on one, else null. */
  qty: number | null;
  unit: string | null;
  /** Local date of the latest event. */
  lastDate: string;
}

export interface WastedLine extends ProductLine {
  expired: boolean;
}

export interface RecipeLine {
  id: string;
  name: string;
  date: string;
  servings: number;
  fromFridge: boolean | null;
}

export interface KcalDay {
  date: string;
  kcal: number;
  meals: number;
}

export type KcalNumbers =
  | { status: 'locked' }
  | { status: 'unavailable' }
  | {
      status: 'ready';
      /** Average over days with at least one meal; null with none. */
      average: number | null;
      target: number | null;
      daysOnTrack: number;
      loggedDays: number;
      days: KcalDay[];
      /** Protein / carbs / fat share of kcal, whole percents; null with no meals. */
      macros: { protein: number; carbs: number; fat: number } | null;
    };

export interface AreaNumbers {
  fridge: {
    used: number;
    wasted: number;
    /** Share of handled products that were used, 0–100; null when nothing was used or wasted. */
    usedPct: number | null;
    /** Money kept out of the bin, USD base; null when nothing was used. */
    savedBase: number | null;
    /** Holo's jar estimate for the period (home cooking + food rescued, average prices), USD base; null when 0. */
    estimateBase: number | null;
    /** Rescue mission taps in the period, priced by the user in their own currency. */
    rescues: OutcomeTally[];
    /** Products used each day of the period. */
    perDay: number[];
    usedItems: ProductLine[];
    wastedItems: WastedLine[];
  };
  shopping: {
    bought: number;
    /** null until adds carry their source (12 Oct). */
    fromList: number | null;
    /** USD base; null when nothing bought had a price. */
    spentBase: number | null;
    perDay: number[];
    products: ProductLine[];
  };
  recipes: {
    cooked: number;
    servings: number;
    /** null until cooks carry where the ingredients came from (12 Oct). */
    fromFridge: number | null;
    perDay: number[];
    /** Newest first. */
    cooks: RecipeLine[];
  };
  kcal: KcalNumbers;
  hasData: boolean;
}

export interface Analytics {
  period: AnalyticsPeriod;
  range: PeriodRange;
  previousRange: PeriodRange;
  current: AreaNumbers;
  previous: AreaNumbers;
}

export interface KcalInput {
  status: 'ready' | 'locked' | 'unavailable';
  current?: MealSummary | null;
  previous?: MealSummary | null;
}

export function localDateString(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** `back` = 0 for the period ending today, 1 for the one before it. */
export function periodRange(period: AnalyticsPeriod, now: Date = new Date(), back: number = 0): PeriodRange {
  const days = PERIOD_DAYS[period];
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1 - back * days);
  const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - days);
  const dates = Array.from({ length: days }, (_, i) => localDateString(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i)));
  return { from, to, fromDate: dates[0], toDate: dates[days - 1], days, dates };
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function inRange(iso: string, range: Pick<PeriodRange, 'from' | 'to'>): boolean {
  const t = Date.parse(iso);
  return Number.isFinite(t) && t >= range.from.getTime() && t < range.to.getTime();
}

const eventDate = (e: AnalyticsEvent) => localDateString(new Date(Date.parse(e.occurred_at)));

/** One line per product (`productKeyer`: Banana = Bananas, in every app language); the shortest spelling seen is shown. */
export function groupProducts(events: readonly AnalyticsEvent[], keyOf: (name: string) => string = productKeyer()): ProductLine[] {
  const byKey = new Map<string, ProductLine & { units: Set<string>; qtySum: number; qtyKnown: boolean }>();
  for (const e of events) {
    const name = (e.product_name ?? '').trim();
    if (!name) continue;
    const key = keyOf(name);
    const g = byKey.get(key) ?? { key, name, count: 0, qty: null, unit: null, lastDate: '', units: new Set<string>(), qtySum: 0, qtyKnown: true };
    g.count += 1;
    if (name.length < g.name.length) g.name = name;
    const d = eventDate(e);
    if (d > g.lastDate) g.lastDate = d;
    const qty = num(e.metadata?.qty);
    const unit = typeof e.metadata?.unit === 'string' ? e.metadata.unit.trim().toLowerCase() : '';
    if (qty > 0 && unit) {
      g.qtySum += qty;
      g.units.add(unit);
    } else {
      g.qtyKnown = false;
    }
    byKey.set(key, g);
  }
  return [...byKey.values()].map(({ units, qtySum, qtyKnown, ...p }) => {
    const single = qtyKnown && units.size === 1;
    return { ...p, qty: single ? Math.round(qtySum * 100) / 100 : null, unit: single ? [...units][0] : null };
  });
}

const byCount = (a: ProductLine, b: ProductLine) => b.count - a.count || b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name);

/** Distinct products, counted like the product lines: by name, by id only when the event has no name. */
function distinctProducts(events: readonly AnalyticsEvent[], keyOf: (name: string) => string): number {
  return new Set(events.map((e) => (e.product_name?.trim() ? `n:${keyOf(e.product_name)}` : e.product_id || 'n:'))).size;
}

function perDay(range: PeriodRange, events: readonly AnalyticsEvent[], keyOf: ((name: string) => string) | null): number[] {
  return range.dates.map((d) => {
    const today = events.filter((e) => eventDate(e) === d);
    return keyOf ? distinctProducts(today, keyOf) : today.length;
  });
}

/** Share of kcal from protein / carbs / fat (4 / 4 / 9 kcal per gram), whole percents summing to 100; null with no grams. */
export function macroShares(m: { protein_g: number; carbs_g: number; fat_g: number }): { protein: number; carbs: number; fat: number } | null {
  const p = Math.max(0, m.protein_g) * 4;
  const c = Math.max(0, m.carbs_g) * 4;
  const f = Math.max(0, m.fat_g) * 9;
  const total = p + c + f;
  if (total <= 0) return null;
  const protein = Math.round((p / total) * 100);
  const fat = Math.round((f / total) * 100);
  return { protein, carbs: 100 - protein - fat, fat };
}

export function kcalNumbers(input: KcalInput, summary: MealSummary | null | undefined, range: PeriodRange): KcalNumbers {
  if (input.status === 'locked') return { status: 'locked' };
  if (input.status !== 'ready' || !summary) return { status: 'unavailable' };
  const byDate = new Map((summary.daily ?? []).map((d) => [d.date, d]));
  const days: KcalDay[] = range.dates.map((date) => {
    const d = byDate.get(date);
    return { date, kcal: Math.round(num(d?.kcal)), meals: num(d?.meals) };
  });
  const target = summary.target && summary.target > 0 ? summary.target : null;
  const logged = days.filter((d) => d.meals > 0);
  const daysOnTrack = target ? logged.filter((d) => Math.abs(d.kcal - target) <= target * ON_TRACK_SHARE).length : 0;
  return {
    status: 'ready',
    average: summary.per_day ? Math.round(summary.per_day.kcal) : null,
    target,
    daysOnTrack,
    loggedDays: summary.logged_days,
    days,
    macros: summary.logged_days > 0 ? macroShares(summary.totals) : null,
  };
}

/** The jar's estimate for a period, the same formulas as `useInsightsStore`: rollups first, else raw events. */
function jarEstimateBase(events: readonly AnalyticsEvent[], rollups: readonly SavedRollup[], countryCode?: string): number | null {
  let cooking = rollups.reduce((s, r) => s + num(r.saved_cooking_base), 0);
  let waste = rollups.reduce((s, r) => s + num(r.saved_waste_base), 0);
  if (cooking === 0) {
    const takeout = COUNTRY_TAKEOUT_COSTS[countryCode ?? ''] || FALLBACK_TAKEOUT_COST;
    cooking = events.filter((e) => e.event_type === 'recipe_cooked').reduce((s, e) => s + (num(e.servings) || 2) * takeout * COOKING_SAVINGS_RATIO, 0);
  }
  if (waste === 0) {
    const perKg = COUNTRY_AVG_FOOD_COSTS[countryCode ?? ''] || FALLBACK_AVG_COST_PER_KG;
    waste = (events.filter((e) => e.event_type === 'inventory_consumed' && e.near_expiry).reduce((s, e) => s + (num(e.quantity_g) || DEFAULT_ITEM_WEIGHT_G), 0) / 1000) * perKg;
  }
  const value = Math.round((cooking + waste) * 100) / 100;
  return value > 0 ? value : null;
}

export function areaNumbers(
  allEvents: readonly AnalyticsEvent[],
  rollups: readonly SavedRollup[],
  range: PeriodRange,
  kcal: KcalNumbers,
  countryCode?: string,
  allRescues: readonly OutcomeTally[] = [],
): AreaNumbers {
  const events = allEvents.filter((e) => inRange(e.occurred_at, range));
  const of = (...types: string[]) => events.filter((e) => types.includes(e.event_type));

  const consumed = of('inventory_consumed');
  const wastedEvents = of('item_discarded', 'item_expired_removed');
  const added = of('inventory_added');
  const purchases = of('purchase_added');
  const cooked = of('recipe_cooked');
  const keyOf = productKeyer();

  const used = distinctProducts(consumed, keyOf);
  const wasted = distinctProducts(wastedEvents, keyOf);
  const handled = used + wasted;

  let savedBase: number | null = null;
  if (used > 0) {
    const fromRollups = rollups.filter((r) => r.date >= range.fromDate && r.date <= range.toDate).reduce((s, r) => s + num(r.saved_waste_base), 0);
    const perKg = COUNTRY_AVG_FOOD_COSTS[countryCode ?? ''] ?? FALLBACK_AVG_COST_PER_KG;
    const rescuedKg = consumed.filter((e) => e.near_expiry).reduce((s, e) => s + num(e.quantity_g), 0) / 1000;
    const value = fromRollups > 0 ? fromRollups : rescuedKg * perKg;
    savedBase = value > 0 ? Math.round(value * 100) / 100 : null;
  }

  const periodRollups = rollups.filter((r) => r.date >= range.fromDate && r.date <= range.toDate);
  const rescues = allRescues.filter((r) => inRange(r.created_at, range));

  const wastedLines: WastedLine[] = groupProducts(wastedEvents, keyOf)
    .map((p) => ({ ...p, expired: wastedEvents.some((e) => e.event_type === 'item_expired_removed' && keyOf(e.product_name ?? '') === p.key) }))
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || byCount(a, b));

  const sourced = added.filter((e) => typeof e.metadata?.source === 'string');
  const fromList = sourced.length > 0 ? sourced.filter((e) => e.metadata?.source === 'shopping_list').length : null;
  const priced = purchases.filter((e) => num(e.amount_base) > 0);

  const cooks: RecipeLine[] = cooked
    .slice()
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .map((e) => ({
      id: e.recipe_id ?? '',
      name: (e.recipe_name ?? '').trim(),
      date: eventDate(e),
      servings: num(e.servings),
      fromFridge: typeof e.metadata?.from_fridge === 'boolean' ? e.metadata.from_fridge : null,
    }));
  const marked = cooks.filter((c) => c.fromFridge != null);

  return {
    fridge: {
      used,
      wasted,
      usedPct: handled > 0 ? Math.round((used / handled) * 100) : null,
      savedBase,
      estimateBase: jarEstimateBase(events, periodRollups, countryCode),
      rescues,
      perDay: perDay(range, consumed, keyOf),
      usedItems: groupProducts(consumed, keyOf).sort(byCount),
      wastedItems: wastedLines,
    },
    shopping: {
      bought: added.length,
      fromList,
      spentBase: priced.length > 0 ? Math.round(priced.reduce((s, e) => s + num(e.amount_base), 0) * 100) / 100 : null,
      perDay: perDay(range, added, null),
      products: groupProducts(added, keyOf).sort(byCount),
    },
    recipes: {
      cooked: cooks.length,
      servings: Math.round(cooks.reduce((s, c) => s + c.servings, 0)),
      fromFridge: marked.length > 0 ? marked.filter((c) => c.fromFridge).length : null,
      perDay: perDay(range, cooked, null),
      cooks,
    },
    kcal,
    hasData: events.length > 0 || (kcal.status === 'ready' && kcal.loggedDays > 0),
  };
}

export function computeAnalytics(input: {
  period: AnalyticsPeriod;
  now: Date;
  events: readonly AnalyticsEvent[];
  rollups: readonly SavedRollup[];
  kcal: KcalInput;
  country?: string;
  rescues?: readonly OutcomeTally[];
}): Analytics {
  const range = periodRange(input.period, input.now, 0);
  const previousRange = periodRange(input.period, input.now, 1);
  return {
    period: input.period,
    range,
    previousRange,
    current: areaNumbers(input.events, input.rollups, range, kcalNumbers(input.kcal, input.kcal.current, range), input.country, input.rescues),
    previous: areaNumbers(input.events, input.rollups, previousRange, kcalNumbers(input.kcal, input.kcal.previous, previousRange), input.country, input.rescues),
  };
}

/** Things the user did in a period: products used, thrown away, added, recipes cooked, days with meals logged. */
export function activityCount(n: AreaNumbers): number {
  return n.fridge.used + n.fridge.wasted + n.shopping.bought + n.recipes.cooked + (n.kcal.status === 'ready' ? n.kcal.loggedDays : 0);
}

/** Whole-percent change from `before` to `now`; null when there is nothing to compare against. */
export function percentChange(now: number, before: number): number | null {
  if (!(before > 0)) return null;
  return Math.round(((now - before) / before) * 100);
}

/**
 * At most seven bars for any period: a week is its days; a month or three are
 * grouped into equal runs of days (the last run may be shorter). `mode` sums
 * counts or averages kcal over the days that have a value.
 */
export function toBars(values: readonly number[], dates: readonly string[], mode: 'sum' | 'average', present?: readonly boolean[]): { value: number; from: string; to: string }[] {
  const size = Math.max(1, Math.ceil(values.length / MAX_BARS));
  const out: { value: number; from: string; to: string }[] = [];
  for (let i = 0; i < values.length; i += size) {
    const slice = values.slice(i, i + size);
    const has = present ? present.slice(i, i + size) : slice.map(() => true);
    const counted = slice.filter((_, j) => has[j]);
    const value = mode === 'sum' ? slice.reduce((s, v) => s + v, 0) : counted.length ? Math.round(counted.reduce((s, v) => s + v, 0) / counted.length) : 0;
    out.push({ value, from: dates[i], to: dates[Math.min(i + size, dates.length) - 1] });
  }
  return out;
}

/** The per-day series of an area as bars (kcal averages logged days; the rest are counts). */
export function areaBars(area: AnalyticsArea, n: AreaNumbers, range: PeriodRange): { value: number; from: string; to: string; meals?: number }[] {
  if (area === 'kcal') {
    if (n.kcal.status !== 'ready') return [];
    const days = n.kcal.days;
    const bars = toBars(days.map((d) => d.kcal), range.dates, 'average', days.map((d) => d.meals > 0));
    return bars.map((b) => ({ ...b, meals: days.filter((d) => d.date >= b.from && d.date <= b.to).reduce((s, d) => s + d.meals, 0) }));
  }
  const values = area === 'fridge' ? n.fridge.perDay : area === 'shopping' ? n.shopping.perDay : n.recipes.perDay;
  return toBars(values, range.dates, 'sum');
}
