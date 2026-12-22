/**
 * Buy again (references `shopping/buyagain-03/04/05` and `00-new-buyagain`):
 * the user's usuals, worked out on the phone from what they ticked off.
 *
 * - A purchase day is a local day on which a line with that product was
 *   checked off (its `updated_at`), counted once per day, last 90 days.
 * - A usual needs two purchase days. Its cadence is the median gap between
 *   them; it runs out one cadence after the last purchase.
 * - "Due this week" runs to Sunday, but never fewer than three days ahead, so
 *   a Saturday shop still sees Monday's milk.
 * - "Not a usual" is a device mark with a timestamp; a line with that name
 *   added after the mark brings the product back (Mariia, 9 Oct).
 * - Prices are the local estimate. With "what you paid" saved for recent lists
 *   they are scaled by paid / estimate (0.8–1.5); without it they are rounded
 *   up to the next 0.10 so the guess is never low.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { nameKey } from '@/shopping/essentials';
import { decimalsFor } from '@/utils/money';

export const BUY_AGAIN_WINDOW_DAYS = 90;
/** Purchase days before Holo knows a usual ("1 of 2 shops"). */
export const LEARN_SHOPS = 2;
export const TIMELINE_DAYS = 30;
export const MIN_DUE_AHEAD_DAYS = 3;
export const WEEK_OR_TWO_MAX_DAYS = 14;
export const CALIBRATION_LISTS = 5;
export const CALIBRATION_MIN = 0.8;
export const CALIBRATION_MAX = 1.5;

const DAY_MS = 86_400_000;

export interface PastLine {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  original_quantity?: number | null;
  original_unit?: string | null;
  aisle_category: string;
  is_checked: boolean;
  created_at: string;
  updated_at: string;
}

export interface PastList {
  id: string;
  created_at: string;
  updated_at: string;
  items?: PastLine[];
}

export interface UsualSize {
  quantity: number;
  unit: string;
}

export interface Usual {
  key: string;
  name: string;
  category: string;
  /** Local purchase days, oldest first. */
  days: string[];
  lastDay: string;
  cadence: number;
  size: UsualSize | null;
  runOutDay: string;
  /** Days from today to the run-out day; 0 or less is due now. */
  daysLeft: number;
}

export type BuyAgainSectionKey = 'due' | 'weekOrTwo' | 'nowAndThen';

export interface BuyAgainSections {
  due: Usual[];
  weekOrTwo: Usual[];
  nowAndThen: Usual[];
}

export function localDayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Whole days between two local day keys (b - a), immune to DST. */
export function dayDiff(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY_MS);
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDayKey(new Date(y, m - 1, d + n));
}

/** Local noon of a day key, for weekday and date labels. */
export function dayToDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function medianGap(days: readonly string[]): number | null {
  if (days.length < 2) return null;
  const gaps: number[] = [];
  for (let i = 1; i < days.length; i++) gaps.push(dayDiff(days[i - 1], days[i]));
  gaps.sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  return Math.max(1, Math.round(median));
}

function sizeOf(line: PastLine): UsualSize | null {
  const q = Number(line.original_quantity);
  if (line.original_unit && Number.isFinite(q) && q > 0) return { quantity: q, unit: line.original_unit };
  const n = Number(line.quantity);
  return Number.isFinite(n) && n > 0 ? { quantity: n, unit: line.unit || 'pieces' } : null;
}

/** Distinct days with at least one checked-off line in the window (null: all time), oldest first. */
export function shopDays(lists: readonly PastList[], today: string, windowDays: number | null = BUY_AGAIN_WINDOW_DAYS): string[] {
  const since = windowDays == null ? '' : addDays(today, -windowDays);
  const days = new Set<string>();
  for (const l of lists) {
    for (const i of l.items ?? []) {
      if (!i.is_checked) continue;
      const t = new Date(i.updated_at);
      if (Number.isNaN(t.getTime())) continue;
      const d = localDayKey(t);
      if (d >= since && d <= today) days.add(d);
    }
  }
  return [...days].sort();
}

/**
 * Products bought on two or more days in the window, with cadence and run-out.
 * Products overdue by more than max(cadence, 14 days) are no longer usuals.
 */
export function deriveUsuals(lists: readonly PastList[], today: string, windowDays = BUY_AGAIN_WINDOW_DAYS): Usual[] {
  const since = addDays(today, -windowDays);
  const byKey = new Map<string, { name: string; category: string; last: number; days: Set<string>; sizes: Map<string, { size: UsualSize; n: number; last: number }> }>();
  for (const l of lists) {
    for (const i of l.items ?? []) {
      if (!i.is_checked) continue;
      const t = new Date(i.updated_at);
      const ms = t.getTime();
      if (Number.isNaN(ms)) continue;
      const day = localDayKey(t);
      if (day < since || day > today) continue;
      const key = nameKey(i.name);
      if (!key) continue;
      const cur = byKey.get(key) ?? { name: i.name.trim(), category: i.aisle_category, last: -Infinity, days: new Set<string>(), sizes: new Map() };
      if (ms >= cur.last) {
        cur.last = ms;
        cur.name = i.name.trim();
        cur.category = i.aisle_category;
      }
      cur.days.add(day);
      const size = sizeOf(i);
      if (size) {
        const sk = `${size.quantity}|${size.unit}`;
        const s = cur.sizes.get(sk) ?? { size, n: 0, last: -Infinity };
        s.n += 1;
        if (ms > s.last) s.last = ms;
        cur.sizes.set(sk, s);
      }
      byKey.set(key, cur);
    }
  }
  const out: Usual[] = [];
  for (const [key, e] of byKey) {
    const days = [...e.days].sort();
    const cadence = medianGap(days);
    if (cadence == null) continue;
    const lastDay = days[days.length - 1];
    const runOutDay = addDays(lastDay, cadence);
    const daysLeft = dayDiff(today, runOutDay);
    if (-daysLeft > Math.max(cadence, 14)) continue;
    const size = [...e.sizes.values()].sort((a, b) => b.n - a.n || b.last - a.last)[0]?.size ?? null;
    out.push({ key, name: e.name, category: e.category, days, lastDay, cadence, size, runOutDay, daysLeft });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name));
}

/** Last day still counted as "this week": Sunday, or three days ahead if that is later. */
export function dueHorizon(today: string): number {
  const weekday = dayToDate(today).getDay(); // 0 = Sunday
  const toSunday = weekday === 0 ? 0 : 7 - weekday;
  return Math.max(toSunday, MIN_DUE_AHEAD_DAYS);
}

export function splitSections(usuals: readonly Usual[], today: string): BuyAgainSections {
  const horizon = dueHorizon(today);
  const out: BuyAgainSections = { due: [], weekOrTwo: [], nowAndThen: [] };
  for (const u of usuals) {
    if (u.daysLeft <= horizon) out.due.push(u);
    else if (u.cadence <= WEEK_OR_TWO_MAX_DAYS) out.weekOrTwo.push(u);
    else out.nowAndThen.push(u);
  }
  return out;
}

export type CadenceLabel = { key: 'everyDay' } | { key: 'weekly' } | { key: 'everyDays'; count: number } | { key: 'everyWeeks'; count: number };

/** "every 5 days", "weekly", "every 2 weeks". */
export function cadenceLabel(cadence: number): CadenceLabel {
  if (cadence <= 1) return { key: 'everyDay' };
  if (cadence === 7) return { key: 'weekly' };
  if (cadence < WEEK_OR_TWO_MAX_DAYS) return { key: 'everyDays', count: cadence };
  return { key: 'everyWeeks', count: Math.round(cadence / 7) };
}

export type WhenLabel = { key: 'dueNow' } | { key: 'tomorrow' } | { key: 'on'; day: string } | { key: 'inDays'; count: number };

/** Row line: "due now", "runs out Fri", "in 4 days". Weekday names inside the next six days. */
export function whenLabel(u: Pick<Usual, 'daysLeft' | 'runOutDay'>, section: BuyAgainSectionKey): WhenLabel {
  if (u.daysLeft <= 0) return { key: 'dueNow' };
  if (section !== 'due') return { key: 'inDays', count: u.daysLeft };
  if (u.daysLeft === 1) return { key: 'tomorrow' };
  if (u.daysLeft <= 6) return { key: 'on', day: u.runOutDay };
  return { key: 'inDays', count: u.daysLeft };
}

/** Last-30-days strip: one slot per day, oldest first, true on purchase days. */
export function timeline(days: readonly string[], today: string, length = TIMELINE_DAYS): boolean[] {
  const set = new Set(days);
  return Array.from({ length }, (_, i) => set.has(addDays(today, i - (length - 1))));
}

export function boughtInLast(days: readonly string[], today: string, length = TIMELINE_DAYS): number {
  const since = addDays(today, -(length - 1));
  return days.filter((d) => d >= since && d <= today).length;
}

/** The day a trip happened: the latest tick on it. */
export function tripDay(list: PastList): string {
  const latest = (list.items ?? []).reduce((m, i) => Math.max(m, Date.parse(i.updated_at) || 0), Date.parse(list.updated_at) || 0);
  return localDayKey(new Date(latest));
}

// ─── Prices ──────────────────────────────────────────────────────────────────

/** paid / estimate over up to five lists with both, clamped; null without data. */
export function calibrationFactor(pairs: readonly { paidMinor: number; estimateMinor: number }[]): number | null {
  const usable = pairs.filter((p) => p.paidMinor > 0 && p.estimateMinor > 0).slice(0, CALIBRATION_LISTS);
  if (usable.length === 0) return null;
  const paid = usable.reduce((s, p) => s + p.paidMinor, 0);
  const est = usable.reduce((s, p) => s + p.estimateMinor, 0);
  return Math.min(CALIBRATION_MAX, Math.max(CALIBRATION_MIN, paid / est));
}

/** Calibrated price to the cent, or the raw estimate rounded up to the next 0.10. */
export function shownPriceMinor(rawMinor: number, factor: number | null, currency: string): number {
  if (!(rawMinor > 0)) return 0;
  if (factor != null) return Math.ceil(rawMinor * factor);
  const step = decimalsFor(currency) >= 2 ? Math.pow(10, decimalsFor(currency) - 1) : 1;
  return Math.ceil(rawMinor / step) * step;
}

// ─── "Not a usual" ───────────────────────────────────────────────────────────

/** Products hidden by "Not a usual", still in force: no line with that name added since. */
export function activeNotUsual(marks: Readonly<Record<string, string>>, lists: readonly PastList[]): Set<string> {
  const out = new Set<string>();
  const keys = Object.keys(marks);
  if (keys.length === 0) return out;
  // Server and guest timestamps are formatted differently; compare as times.
  const latestAdd = new Map<string, number>();
  for (const l of lists) {
    for (const i of l.items ?? []) {
      const k = nameKey(i.name);
      const t = Date.parse(i.created_at);
      if (marks[k] && t > (latestAdd.get(k) ?? -Infinity)) latestAdd.set(k, t);
    }
  }
  for (const k of keys) {
    const added = latestAdd.get(k);
    if (added == null || !(added > Date.parse(marks[k]))) out.add(k);
  }
  return out;
}

interface NotUsualState {
  marks: Record<string, string>;
  mark: (name: string, at?: string) => void;
  unmark: (name: string) => void;
}

export const useNotUsualStore = create<NotUsualState>()(
  persist(
    (set, get) => ({
      marks: {},
      mark: (name, at = new Date().toISOString()) => {
        const k = nameKey(name);
        if (!k) return;
        // Keep the last 200 so the store does not grow for ever.
        const next = Object.entries({ ...get().marks, [k]: at }).sort((a, b) => a[1].localeCompare(b[1])).slice(-200);
        set({ marks: Object.fromEntries(next) });
      },
      unmark: (name) => {
        const k = nameKey(name);
        if (!(k in get().marks)) return;
        const { [k]: _gone, ...rest } = get().marks;
        set({ marks: rest });
      },
    }),
    { name: 'holo-shopping-not-usual', storage: zustandStorage, partialize: (s) => ({ marks: s.marks }) },
  ),
);
