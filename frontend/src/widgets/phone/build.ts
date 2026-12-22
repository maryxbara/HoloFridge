/**
 * Pure snapshot builders (S12). Inputs are the shapes the stores already hold;
 * nothing here reads storage, calls the server or touches health data.
 */

import type { PlanId } from '@/features/subscription/plans';
import { getProductIcon } from '@/utils/productIcons';
import {
  SNAPSHOT_VERSION,
  type AppearanceSnapshot,
  type FridgeSnapshot,
  type KcalSnapshot,
  type MealSlotKey,
  type MealSnapshotSlot,
  type MealsSnapshot,
  type ProfileSnapshot,
  type ShoppingSnapshot,
  type Snapshots,
  type TonightSnapshot,
  type WeekSnapshot,
} from './types';

const HOLO_EMOJI_KEY = /^emoji_\d+$/;

/** WidgetKit / Android Text cannot load app PNG assets; never write `emoji_0389`. */
export function widgetGlyph(name: string, emoji?: string | null): string {
  const raw = (emoji ?? '').trim();
  if (raw && !HOLO_EMOJI_KEY.test(raw)) return raw;
  const fromName = getProductIcon(name);
  return fromName && !HOLO_EMOJI_KEY.test(fromName) ? fromName : '';
}

export interface FridgeSource {
  name: string;
  expiration_date: string | null;
  emoji?: string | null;
}

export interface ShoppingSource {
  id: string;
  name: string;
  is_checked: boolean;
  /** List ID for interactive widget toggles. */
  list_id: string;
}

export interface KcalSource {
  totals?: { kcal: number; protein_g?: number; carbs_g?: number; fat_g?: number } | null;
  target: number | null;
  remaining: number | null;
}

export interface MealSource {
  slot: MealSlotKey;
  title: string;
  kcal: number | null;
  /** Already-loaded JPEG as base64, or null; the trigger layer resolves pictures. */
  photo: string | null;
}

export interface WeekSource {
  usedPct: number | null;
  perDay: readonly number[];
}

export interface BuildOptions {
  now: Date;
  locale: string;
  showDetails: boolean;
}

const TOP_N = 3;
/** Shopping rows the medium card has room for (mockup: four rows plus the footer). */
const SHOPPING_ROWS = 4;
const EXPIRING_WINDOW_DAYS = 3;
export const MEAL_SLOTS: readonly MealSlotKey[] = ['breakfast', 'lunch', 'dinner'];

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole days from the start of today to the expiry date (local). Negative = expired. */
export function daysLeft(expirationDate: string, now: Date): number | null {
  const ms = Date.parse(expirationDate.length === 10 ? `${expirationDate}T00:00:00` : expirationDate);
  if (!Number.isFinite(ms)) return null;
  const exp = new Date(ms);
  return Math.round((startOfLocalDay(exp) - startOfLocalDay(now)) / 86_400_000);
}

export function buildFridgeSnapshot(items: readonly FridgeSource[], opts: BuildOptions): FridgeSnapshot {
  const dated = items
    .map((it) => ({ it, d: it.expiration_date ? daysLeft(it.expiration_date, opts.now) : null }))
    .filter((x): x is { it: FridgeSource; d: number } => x.d !== null && x.d <= EXPIRING_WINDOW_DAYS)
    .sort((a, b) => a.d - b.d);
  return {
    v: SNAPSHOT_VERSION,
    updatedAt: opts.now.toISOString(),
    locale: opts.locale,
    expiring3d: dated.length,
    total: items.length,
    top: opts.showDetails ? dated.slice(0, TOP_N).map(({ it, d }) => ({ name: it.name, daysLeft: d, emoji: widgetGlyph(it.name, it.emoji) })) : [],
    showDetails: opts.showDetails,
    signedOut: false,
  };
}

export function buildShoppingSnapshot(items: readonly ShoppingSource[], opts: BuildOptions, owner = ''): ShoppingSnapshot {
  const open = items.filter((it) => !it.is_checked);
  const ticked = items.filter((it) => it.is_checked);
  // Open items lead; when there is room, the latest ticked one closes the list so the tick reads as progress.
  const rows = open.slice(0, SHOPPING_ROWS).map((it) => ({ id: it.id, name: it.name, checked: false }));
  if (rows.length < SHOPPING_ROWS && ticked.length > 0) {
    const last = ticked[ticked.length - 1];
    rows.push({ id: last.id, name: last.name, checked: true });
  }
  // All items should have the same list_id; use the first one.
  const listId = items.length > 0 ? items[0].list_id : null;
  return {
    v: SNAPSHOT_VERSION,
    updatedAt: opts.now.toISOString(),
    locale: opts.locale,
    itemsLeft: open.length,
    first: opts.showDetails ? rows : [],
    listId,
    owner,
    showDetails: opts.showDetails,
    signedOut: false,
  };
}

const grams = (g: number | undefined): number | null => (typeof g === 'number' && Number.isFinite(g) ? Math.round(g) : null);

export function buildKcalSnapshot(today: KcalSource | null, goalTarget: number | null, tier: PlanId, opts: BuildOptions): KcalSnapshot {
  const target = today?.target ?? goalTarget ?? null;
  const eaten = today?.totals ? Math.round(today.totals.kcal) : null;
  const remaining = today?.remaining ?? (target != null && eaten != null ? Math.max(0, target - eaten) : null);
  return {
    v: SNAPSHOT_VERSION,
    updatedAt: opts.now.toISOString(),
    locale: opts.locale,
    eaten,
    target,
    remaining,
    protein: today?.totals ? grams(today.totals.protein_g) : null,
    carbs: today?.totals ? grams(today.totals.carbs_g) : null,
    fat: today?.totals ? grams(today.totals.fat_g) : null,
    tier,
    signedOut: false,
  };
}

/** The slot the clock points at: breakfast until 11, lunch until 16, dinner after. */
export function activeSlot(now: Date): MealSlotKey {
  const h = now.getHours();
  if (h < 11) return 'breakfast';
  if (h < 16) return 'lunch';
  return 'dinner';
}

export function buildMealsSnapshot(meals: readonly MealSource[], tier: PlanId, opts: BuildOptions): MealsSnapshot {
  const active = activeSlot(opts.now);
  const slots: MealSnapshotSlot[] = MEAL_SLOTS.flatMap((slot) => {
    const m = meals.find((x) => x.slot === slot);
    if (!m || !m.title.trim()) return [];
    return [{ slot, title: m.title.trim(), kcal: m.kcal != null && Number.isFinite(m.kcal) ? Math.round(m.kcal) : null, photo: m.photo, active: slot === active }];
  });
  return {
    v: SNAPSHOT_VERSION,
    updatedAt: opts.now.toISOString(),
    locale: opts.locale,
    slots: opts.showDetails ? slots : slots.map((s) => ({ ...s, title: '', photo: null })),
    tier,
    signedOut: false,
  };
}

export function buildWeekSnapshot(week: WeekSource | null, opts: BuildOptions): WeekSnapshot {
  const bars = Array.from({ length: 7 }, (_, i) => {
    const n = week?.perDay[i];
    return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  });
  return {
    v: SNAPSHOT_VERSION,
    updatedAt: opts.now.toISOString(),
    locale: opts.locale,
    usedPct: week?.usedPct != null && Number.isFinite(week.usedPct) ? Math.round(week.usedPct) : null,
    bars,
    signedOut: false,
  };
}

/** First word of the display name; the greeting never carries the full name, nor the store's 'User' placeholder. */
export function firstNameOf(fullName: string | null | undefined): string {
  const first = (fullName ?? '').trim().split(/\s+/)[0] ?? '';
  return first.toLowerCase() === 'user' ? '' : first;
}

export function buildProfileSnapshot(fullName: string | null | undefined, tier: PlanId, opts: BuildOptions): ProfileSnapshot {
  return {
    v: SNAPSHOT_VERSION,
    updatedAt: opts.now.toISOString(),
    locale: opts.locale,
    firstName: opts.showDetails ? firstNameOf(fullName) : '',
    tier,
    signedOut: false,
  };
}

/** Anything but an explicit light or dark choice follows the phone. */
export function buildAppearanceSnapshot(appearance: string | null | undefined, now: Date): AppearanceSnapshot {
  return {
    v: SNAPSHOT_VERSION,
    updatedAt: now.toISOString(),
    appearance: appearance === 'light' || appearance === 'dark' ? appearance : 'system',
    signedOut: false,
  };
}

/** Sign-out writes these: the widgets show the signed-out state, never stale personal data. */
export function signedOutSnapshots(now: Date, locale: string): Snapshots {
  const updatedAt = now.toISOString();
  return {
    fridge: { v: SNAPSHOT_VERSION, updatedAt, locale, expiring3d: 0, total: 0, top: [], showDetails: false, signedOut: true },
    shopping: { v: SNAPSHOT_VERSION, updatedAt, locale, itemsLeft: 0, first: [], listId: null, owner: '', showDetails: false, signedOut: true },
    kcal: { v: SNAPSHOT_VERSION, updatedAt, locale, eaten: null, target: null, remaining: null, protein: null, carbs: null, fat: null, tier: 'free', signedOut: true },
    meals: { v: SNAPSHOT_VERSION, updatedAt, locale, slots: [], tier: 'free', signedOut: true },
    week: { v: SNAPSHOT_VERSION, updatedAt, locale, usedPct: null, bars: [0, 0, 0, 0, 0, 0, 0], signedOut: true },
    profile: { v: SNAPSHOT_VERSION, updatedAt, locale, firstName: '', tier: 'free', signedOut: true },
    appearance: { v: SNAPSHOT_VERSION, updatedAt, appearance: 'system', signedOut: true },
    rhythm: {
      v: SNAPSHOT_VERSION,
      updatedAt,
      locale,
      owner: '',
      copy: { title: '', question: '', cooked: '', ateOut: '', skipped: '', noted: '' },
      entries: [],
      showDetails: false,
      signedOut: true,
    },
    tonight: { v: SNAPSHOT_VERSION, updatedAt, locale, eyebrow: '', title: null, meta: '', empty: '', signedOut: true },
  };
}

/** Tonight's dish card (14 Dec 2026): the words arrive translated from the app. */
export function buildTonightSnapshot(
  dish: { title: string; minutes: number | null; toGet: number; by?: string } | null,
  copy: { eyebrow: string; minutes: (n: number) => string; allIn: string; toGet: (n: number) => string; empty: string },
  opts: BuildOptions,
): TonightSnapshot {
  const meta = dish
    ? dish.by
      ? dish.by
      : [dish.minutes ? copy.minutes(dish.minutes) : null, dish.toGet === 0 ? copy.allIn : copy.toGet(dish.toGet)].filter(Boolean).join(' · ')
    : '';
  return {
    v: SNAPSHOT_VERSION,
    updatedAt: opts.now.toISOString(),
    locale: opts.locale,
    eyebrow: copy.eyebrow,
    title: dish ? dish.title : null,
    meta,
    empty: copy.empty,
    signedOut: false,
  };
}
