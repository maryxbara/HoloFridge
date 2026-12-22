/**
 * Phone Home Screen widget snapshots (S12, B5.15; v2 on 13 Oct for the
 * `docs/widgets for phone` mockups).
 *
 * One small JSON document per subject, written to shared on-device storage
 * (iOS App Group UserDefaults, Android app storage read by the widget task).
 * Widgets render from these only: no network, no AI, no health values.
 * `null` means unknown and is never drawn as 0.
 *
 * v2 adds what the mockups show: the fridge total, the three macros, today's
 * meals with their pictures (small JPEGs carried as base64 — a widget process
 * cannot download), the week's "used in time" with its seven bars, and the
 * person's first name for "Good afternoon, Mariia". Every v1 field keeps its
 * name so a widget built before the app update still decodes what it knows.
 */

import type { PlanId } from '@/features/subscription/plans';

export const SNAPSHOT_VERSION = 2 as const;

/** App Group shared with the WidgetKit extension (app.config.ts, targets/widgets). */
export const APP_GROUP = 'group.com.holofridge.app.shared';

export const SNAPSHOT_KEYS = {
  fridge: 'holo.widget.fridge',
  shopping: 'holo.widget.shopping',
  kcal: 'holo.widget.kcal',
  meals: 'holo.widget.meals',
  week: 'holo.widget.week',
  profile: 'holo.widget.profile',
  appearance: 'holo.widget.appearance',
  rhythm: 'holo.widget.rhythm',
  tonight: 'holo.widget.tonight',
} as const;

export type SnapshotKey = keyof typeof SNAPSHOT_KEYS;

/**
 * Widget kinds (iOS) / names (Android) that read each snapshot. A write reloads
 * every widget that shows the subject; "Today with Holo" reads four of them.
 */
export const WIDGET_NAMES = {
  fridge: 'HoloFridge',
  shopping: 'HoloShopping',
  kcal: 'HoloKcal',
  meals: 'HoloMeals',
  week: 'HoloWeek',
  today: 'HoloToday',
  quickAdd: 'HoloQuickAdd',
  /** 14 Dec 2026: tonight's one dish from the fridge (Cook now). */
  tonight: 'HoloTonight',
} as const;

/** iOS only (mockup 7): Holo's mood, today's three rituals, tonight's check-in on the Lock Screen. */
export const IOS_WIDGET_NAMES = {
  mood: 'HoloMood',
  rituals: 'HoloRituals',
  checkin: 'HoloCheckin',
} as const;

export type IosWidgetName = (typeof IOS_WIDGET_NAMES)[keyof typeof IOS_WIDGET_NAMES];
export type WidgetName = (typeof WIDGET_NAMES)[keyof typeof WIDGET_NAMES] | IosWidgetName;

/** Snapshots only the iOS widgets read; Android neither stores nor reloads them. */
export const IOS_ONLY_KEYS: readonly SnapshotKey[] = ['rhythm'];

export const WIDGETS_FOR_KEY: Record<SnapshotKey, readonly WidgetName[]> = {
  fridge: ['HoloFridge', 'HoloToday'],
  shopping: ['HoloShopping'],
  kcal: ['HoloKcal', 'HoloToday'],
  meals: ['HoloMeals', 'HoloToday'],
  week: ['HoloWeek'],
  profile: ['HoloToday', 'HoloQuickAdd'],
  appearance: [...Object.values(WIDGET_NAMES), ...Object.values(IOS_WIDGET_NAMES)],
  rhythm: Object.values(IOS_WIDGET_NAMES),
  tonight: ['HoloTonight'],
};

/** Deep links the widgets open; the scheme is the one registered in app.config.ts. */
export const WIDGET_DEEP_LINKS = {
  inventory: 'holo-fridge://inventory',
  shopping: 'holo-fridge://shopping',
  kcal: 'holo-fridge://kcal',
  scan: 'holo-fridge://scan',
  mealPlan: 'holo-fridge://meal-plan',
  analytics: 'holo-fridge://analytics',
  pricing: 'holo-fridge://pricing',
  cookNow: 'holo-fridge://cook-now',
  quickFridge: 'holo-fridge://quick-fridge',
} as const;

export interface FridgeSnapshot {
  v: number;
  updatedAt: string;
  locale: string;
  /** Items expiring within 3 days (expired ones included: they need attention first). */
  expiring3d: number;
  /** Every product in the fridge, pantry and freezer (the "of 46 products" line). */
  total: number;
  top: { name: string; daysLeft: number; emoji: string }[];
  showDetails: boolean;
  signedOut: boolean;
}

export interface ShoppingSnapshot {
  v: number;
  updatedAt: string;
  locale: string;
  itemsLeft: number;
  /** The list as the person sees it: open items first, the latest ticked one last so the tick shows. */
  first: { id: string; name: string; checked: boolean }[];
  /** The list ID for interactive widget toggles (iOS 17+); null when no list. */
  listId: string | null;
  /** The signed-in account, carried by each widget tick; "" when signed out. */
  owner: string;
  showDetails: boolean;
  signedOut: boolean;
}

export interface KcalSnapshot {
  v: number;
  updatedAt: string;
  locale: string;
  eaten: number | null;
  target: number | null;
  remaining: number | null;
  /** Grams eaten today, whole numbers; null before the first meal. */
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  /** Kcal is Standard and up (R-answers D1); Free sees "Part of Standard". */
  tier: PlanId;
  signedOut: boolean;
}

export type MealSlotKey = 'breakfast' | 'lunch' | 'dinner';

export interface MealSnapshotSlot {
  slot: MealSlotKey;
  title: string;
  kcal: number | null;
  /** JPEG, base64 without a data prefix, ≈ 200 px wide; null when the dish has no picture. */
  photo: string | null;
  /** True for the slot the clock points at (the outlined card). */
  active: boolean;
}

export interface MealsSnapshot {
  v: number;
  updatedAt: string;
  locale: string;
  /** Today's three slots in order; a slot without a dish is simply absent. */
  slots: MealSnapshotSlot[];
  /** Meal plan is Premium; below it the widget invites to the plans page. */
  tier: PlanId;
  signedOut: boolean;
}

export interface WeekSnapshot {
  v: number;
  updatedAt: string;
  locale: string;
  /** Share of handled products used in time this week, 0–100; null with nothing handled. */
  usedPct: number | null;
  /** Products used per day, Monday first; seven numbers. */
  bars: number[];
  signedOut: boolean;
}

export interface ProfileSnapshot {
  v: number;
  updatedAt: string;
  locale: string;
  /** First name for the greeting; empty when unknown. */
  firstName: string;
  tier: PlanId;
  signedOut: boolean;
}

/**
 * The app's Appearance setting, so the widgets match the app: `system` follows
 * the phone, `light` and `dark` hold regardless of it. Signed out is `system`.
 */
export interface AppearanceSnapshot {
  v: number;
  updatedAt: string;
  appearance: 'light' | 'dark' | 'system';
  signedOut: boolean;
}

export type RhythmMood = 'glowing' | 'calm' | 'watchful' | 'sleepy';

/** What the mood and rituals widgets show for one stretch of time; text is already in the app language. */
export interface RhythmState {
  /** Null when Holo has no mood (an empty fridge): the widget shows Holo only. */
  mood: RhythmMood | null;
  word: string | null;
  /** Null when there is nothing true to say: the line is hidden. */
  line: string | null;
  done: number;
  /** "2 of 3". */
  count: string;
  status: string;
  /** Look inside, Rescue, Evening check-in, in that order; the label is the circle's spoken name. */
  steps: { done: boolean; label: string }[];
}

export interface RhythmEntry {
  /** This entry holds from here until the next one. */
  at: string;
  /** Local day, YYYY-MM-DD: the evening a check-in tap is for. */
  day: string;
  checkin: 'later' | 'open' | 'answered';
  /** "At 19:30" while the check-in time has not come; null from then on. */
  checkinAt: string | null;
  state: RhythmState;
  /** The same moment once tonight is answered from the widget; null unless the check-in is open. */
  answered: RhythmState | null;
}

/**
 * Holo's mood, today's rituals and tonight's check-in (mockup 7). The rules
 * live in the app (mood/holoMood, rituals/rituals), so the app works out what
 * changes at the check-in time and at midnight and writes each moment ahead;
 * the widget only picks the entry for the clock. Three days after the last
 * write Holo dozes off, as he does in the app after a three-day gap.
 */
export interface RhythmSnapshot {
  v: number;
  updatedAt: string;
  locale: string;
  /** The account the snapshot was written for; a queued tap is applied only for it. Empty when signed out. */
  owner: string;
  copy: { title: string; question: string; cooked: string; ateOut: string; skipped: string; noted: string };
  entries: RhythmEntry[];
  showDetails: boolean;
  signedOut: boolean;
}

export interface Snapshots {
  fridge: FridgeSnapshot;
  shopping: ShoppingSnapshot;
  kcal: KcalSnapshot;
  meals: MealsSnapshot;
  week: WeekSnapshot;
  profile: ProfileSnapshot;
  appearance: AppearanceSnapshot;
  rhythm: RhythmSnapshot;
  tonight: TonightSnapshot;
}

/**
 * Tonight (14 Dec 2026, Mariia): Cook now's first dish on the Home and Lock
 * Screen, "Tonight · Egg fried rice · 12 min · all in your fridge". The words
 * come already translated, so neither widget needs copy of its own.
 */
export interface TonightSnapshot {
  v: number;
  updatedAt: string;
  locale: string;
  /** "Tonight". */
  eyebrow: string;
  /** The dish; null when nothing can be cooked from the fridge yet. */
  title: string | null;
  /** "12 min · all in your fridge"; empty when unknown. */
  meta: string;
  /** The line shown without a dish ("Add a few products and Holo finds dinner."). */
  empty: string;
  /** Who in the family chose it ("Lukas chose"); empty for the phone's own pick. */
  by?: string;
  signedOut: boolean;
}

/** Stale after 6 h ("updated 2 h ago"), dimmed after 24 h. */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;
export const DIM_AFTER_MS = 24 * 60 * 60 * 1000;

export type Freshness = 'fresh' | 'stale' | 'dim';

export function freshness(updatedAt: string, now: Date = new Date()): Freshness {
  const age = now.getTime() - Date.parse(updatedAt);
  if (!Number.isFinite(age) || age >= DIM_AFTER_MS) return 'dim';
  return age >= STALE_AFTER_MS ? 'stale' : 'fresh';
}
