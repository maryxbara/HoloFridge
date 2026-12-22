/**
 * Holo Fridge savings (Home H3–H5): what the user kept out of the bin this
 * month and this week. Rules only, no server work and no AI, every plan.
 *
 * A rescued item is one the user used, cooked or froze on or before its
 * expiry date while it was ending soon (within RESCUE_WINDOW_DAYS). Two
 * records are read, both written by the app already:
 *   - `rescue_outcomes`: a tap in the Rescue mission or the Academy cook
 *     (cooked, frozen, used). 'wasted' rows never count.
 *   - `user_events` 'inventory_consumed': every other use of an item (Mark as
 *     used, a recipe cooked, a quantity lowered). Only events that carry the
 *     item's expiry date in `metadata.exp` can be judged (written since this
 *     change); older ones are left out rather than guessed.
 * One item counts once: an event for an item that also has an outcome row is
 * the same rescue (the mission writes both).
 *
 * Value: the user's own price (price × amount) when the item has one. Without
 * a price the value is an estimate from CATEGORY_PRICE_EUR below, converted
 * with the app's FX table, and the whole figure is then shown with "≈" and
 * the "Estimated from typical prices" sheet. Nothing is ever shown as exact
 * when any part of it is estimated.
 */

import { CURRENCIES, EXCHANGE_RATES } from '@/utils/currencyConversion';
import { getProductCategory } from '@/utils/productDetection';

/** An item counts as rescued when it was used this many days (or fewer) before its date. */
export const RESCUE_WINDOW_DAYS = 3;

/**
 * Typical shelf price of ONE item (a pack, a bunch, a piece) per inventory
 * category, in EUR. Deliberately modest round figures from everyday EU
 * supermarket prices, used only when the user gave no price; every figure
 * built from them is labelled as an estimate in the app.
 */
export const CATEGORY_PRICE_EUR: Readonly<Record<string, number>> = {
  vegetables_fruits: 1.5,
  dairy_eggs: 1.8,
  meat_fish_protein: 4.5,
  grains_bakery: 1.6,
  fats_oils: 2.5,
  ready_meals_leftovers: 3,
  sweets_snacks: 2,
  grains_pasta: 1.3,
  legumes_beans: 1.4,
  spices_seasonings: 1.5,
  baking: 1.5,
  canned_goods_jars: 1.8,
  drinks: 1.5,
  oils_vinegar_sauces: 2.5,
  other: 2,
};

export interface OutcomeSource {
  inventory_item_id: string | null;
  item_name_snapshot: string;
  outcome: string;
  value: number | string | null;
  currency: string | null;
  expiration_date: string | null;
  created_at: string;
}

export interface ConsumedEventSource {
  product_id: string | null;
  product_name: string | null;
  occurred_at: string;
  currency: string | null;
  metadata: Record<string, unknown> | null;
}

export interface SavedItem {
  key: string;
  name: string;
  /** When it was rescued (ISO), the latest use for an item used in parts. */
  at: string;
  /** In the user's currency, two decimals. */
  value: number;
  estimated: boolean;
}

export interface SavingsSummary {
  items: SavedItem[];
  count: number;
  total: number;
  /** Some part of `total` comes from the category table. */
  estimated: boolean;
  /** 'wasted' outcomes in the same period, for the ring's share. */
  thrown: number;
  /** What the thrown-away food was worth (14 Dec 2026): own price, else the category table. */
  thrownValue: number;
  /** Some part of `thrownValue` comes from the category table. */
  thrownEstimated: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Local calendar day of an ISO time or a YYYY-MM-DD date, as a day number. */
function dayNumber(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86_400_000);
}

/** Days from the use to the expiry date; null when either is unknown. */
export function daysBeforeExpiry(usedAt: string, expiry: string | null | undefined): number | null {
  if (!expiry) return null;
  const used = dayNumber(usedAt);
  const exp = dayNumber(expiry.slice(0, 10));
  return used === null || exp === null ? null : exp - used;
}

/** Converts between two currencies of the app's FX table; null when either is unknown. */
export function convert(amount: number, from: string, to: string): number | null {
  if (from === to) return amount;
  const a = EXCHANGE_RATES[from];
  const b = EXCHANGE_RATES[to];
  if (!(a > 0) || !(b > 0)) return null;
  return (amount / a) * b;
}

/** The category table's figure for one item, in `currency`. */
export function estimateFor(name: string, category: string | null | undefined, currency: string): number {
  let key = category && category !== 'just_used' && CATEGORY_PRICE_EUR[category] != null ? category : null;
  if (!key) {
    try {
      const detected = getProductCategory(name).category;
      key = CATEGORY_PRICE_EUR[detected] != null ? detected : 'other';
    } catch {
      key = 'other';
    }
  }
  return round2(convert(CATEGORY_PRICE_EUR[key], 'EUR', currency) ?? CATEGORY_PRICE_EUR[key]);
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const num = (v: unknown): number | null => {
  const n = Number(v);
  return v != null && Number.isFinite(n) ? n : null;
};

/** A use or rescue that ended in the bin's place, within the window. */
function inWindow(days: number | null): boolean {
  return days !== null && days >= 0 && days <= RESCUE_WINDOW_DAYS;
}

/**
 * Rescued items between `from` and `until` (ISO times compared as instants),
 * latest first, with their value in `currency`.
 */
export function summarize(
  outcomes: readonly OutcomeSource[],
  events: readonly ConsumedEventSource[],
  currency: string,
  from: Date,
  until: Date,
): SavingsSummary {
  const lo = from.getTime();
  const hi = until.getTime();
  const within = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) && t >= lo && t < hi;
  };
  const byKey = new Map<string, { name: string; at: string; priced: number; unpriced: boolean; category: string | null }>();
  const fromOutcome = new Set<string>();
  let thrown = 0;
  let thrownValue = 0;
  let thrownEstimated = false;

  for (const row of outcomes) {
    if (!within(row.created_at)) continue;
    if (row.outcome === 'wasted') {
      thrown += 1;
      const raw = num(row.value);
      const own = raw !== null && raw > 0 && row.currency ? convert(raw, row.currency, currency) : null;
      if (own !== null) thrownValue += own;
      else {
        thrownValue += estimateFor(row.item_name_snapshot, null, currency);
        thrownEstimated = true;
      }
      continue;
    }
    // A mission card only offers items with a date; an Academy cook may not have one, and is still a rescue.
    const days = daysBeforeExpiry(row.created_at, row.expiration_date);
    if (row.expiration_date && !(days !== null && days >= 0)) continue;
    const key = row.inventory_item_id || `name:${row.item_name_snapshot.toLowerCase()}`;
    fromOutcome.add(key);
    const raw = num(row.value);
    const value = raw !== null && raw > 0 && row.currency ? convert(raw, row.currency, currency) : null;
    const prev = byKey.get(key);
    byKey.set(key, {
      name: row.item_name_snapshot,
      at: prev && prev.at > row.created_at ? prev.at : row.created_at,
      priced: (prev?.priced ?? 0) + (value ?? 0),
      unpriced: (prev?.unpriced ?? false) || value === null,
      category: null,
    });
  }

  for (const ev of events) {
    if (!within(ev.occurred_at)) continue;
    const meta = ev.metadata ?? {};
    const days = daysBeforeExpiry(ev.occurred_at, str(meta.exp));
    if (!inWindow(days)) continue;
    const name = ev.product_name?.trim() || '';
    if (!name) continue;
    const key = ev.product_id || `name:${name.toLowerCase()}`;
    if (fromOutcome.has(key)) continue;
    const price = num(meta.price);
    const qty = num(meta.qty);
    const raw = price !== null && price > 0 && qty !== null && qty > 0 ? price * qty : null;
    const cur = str(meta.cur) ?? ev.currency;
    const value = raw !== null && cur ? convert(raw, cur, currency) : null;
    const prev = byKey.get(key);
    byKey.set(key, {
      name,
      at: prev && prev.at > ev.occurred_at ? prev.at : ev.occurred_at,
      priced: (prev?.priced ?? 0) + (value ?? 0),
      unpriced: (prev?.unpriced ?? false) || value === null,
      category: str(meta.category) ?? prev?.category ?? null,
    });
  }

  const items: SavedItem[] = [];
  for (const [key, it] of byKey) {
    // Any priced part wins: the user's own price for what was used; only a wholly unpriced item is estimated.
    const estimated = it.priced <= 0;
    const value = round2(estimated ? estimateFor(it.name, it.category, currency) : it.priced);
    items.push({ key, name: it.name, at: it.at, value, estimated });
  }
  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return {
    items,
    count: items.length,
    total: round2(items.reduce((s, i) => s + i.value, 0)),
    estimated: items.some((i) => i.estimated),
    thrown,
    thrownValue: round2(thrownValue),
    thrownEstimated,
  };
}

/** Local month start. */
export function monthStart(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

/** Local Monday 00:00 of the week `now` is in. */
export function weekStart(now: Date = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/**
 * Money as the app writes it (symbol and side from CURRENCIES). Amounts of 10
 * and more are whole ("38€"); smaller ones keep their cents ("9.40€").
 */
export function formatMoney(amount: number, currency: string, opts?: { whole?: boolean }): string {
  const info = CURRENCIES[currency] ?? CURRENCIES.USD;
  const whole = opts?.whole ?? Math.abs(amount) >= 10;
  const text = (whole ? Math.round(amount) : amount).toFixed(whole ? 0 : info.decimals);
  const space = info.symbolSpace ? ' ' : '';
  return info.symbolPosition === 'before' ? `${info.symbol}${space}${text}` : `${text}${space}${info.symbol}`;
}

/** 0–1 of the ring: the share of this month's ending items that were rescued rather than thrown away. */
export function ringShare(s: Pick<SavingsSummary, 'count' | 'thrown'>): number {
  const all = s.count + s.thrown;
  return all > 0 ? s.count / all : 0;
}
