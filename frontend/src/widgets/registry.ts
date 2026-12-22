/**
 * Widget registry (plan B5.2 / A4) — a code constant, mirrored in
 * `backend/src/widgets/registry.ts`. Key, minimum tier, allowed sizes and the
 * phase a widget ships in. Widgets from a later phase are hidden everywhere,
 * including default layouts: no placeholder widgets.
 */

import type { PlanId } from '@/features/subscription/plans';
import { isFeatureEnabled } from '@/services/featureFlags';

export type WidgetKey =
  | 'fridge'
  | 'kcal'
  | 'activity'
  | 'shopping'
  | 'recipes'
  | 'meal_plan'
  | 'analytics'
  | 'water'
  | 'weight'
  | 'sleep'
  | 'coach_workout'
  | 'coach_meals'
  | 'coach_session'
  | 'coach_progress'
  | 'my_coach'
  | 'academy'
  | 'today'
  | 'coach'
  | 'use_soon';
export type WidgetSize = 'small' | 'large';
export type Tier = PlanId;

export interface WidgetDef {
  minTier: Tier;
  sizes: readonly WidgetSize[];
  phase: 1 | 2 | 3;
  requires?: readonly 'health_consent'[];
  /** A Home v3 block: Home renders it, it is not a plan feature (left out of "Your plan"). */
  block?: true;
}

export const CURRENT_PHASE = 1;

export const WIDGETS: Record<WidgetKey, WidgetDef> = {
  fridge: { minTier: 'free', sizes: ['small', 'large'], phase: 1 },
  kcal: { minTier: 'free', sizes: ['small', 'large'], phase: 1 },
  activity: { minTier: 'free', sizes: ['small', 'large'], phase: 1, requires: ['health_consent'] },
  shopping: { minTier: 'free', sizes: ['small', 'large'], phase: 1 },
  recipes: { minTier: 'free', sizes: ['small', 'large'], phase: 1 },
  // S15 (Part C2): the Meal plan widget ships with Home v2; S21 fills the week.
  meal_plan: { minTier: 'free', sizes: ['large'], phase: 1 },
  // 12 Oct: one Analytics widget — Fridge · Kcal · Shopping · Recipes tabs; replaced the kcal-week
  // widget and 'fridge_analytics' (20261012160000 moves stored rows over).
  analytics: { minTier: 'free', sizes: ['large'], phase: 1 },
  water: { minTier: 'standard', sizes: ['small'], phase: 2 },
  weight: { minTier: 'standard', sizes: ['small'], phase: 2 },
  sleep: { minTier: 'premium', sizes: ['small', 'large'], phase: 3 },
  // Coach space: one tab of the trainer's space pinned as a small widget. Only
  // with coach_space on (20261112150000 widens the user_widgets CHECK). The
  // session widget waits for sessions to arrive from Legram.
  coach_workout: { minTier: 'free', sizes: ['small'], phase: 1 },
  coach_meals: { minTier: 'free', sizes: ['small'], phase: 1 },
  coach_session: { minTier: 'free', sizes: ['small'], phase: 2 },
  coach_progress: { minTier: 'free', sizes: ['small'], phase: 1 },
  // My Coach (L5): a small door to the My Coach page (20261207150000 widens the user_widgets CHECK).
  my_coach: { minTier: 'free', sizes: ['small'], phase: 1 },
  // Home v3 (handoff/home-v3): Home's own blocks, ordered and switched in Edit
  // Home like the widgets (20261113180000 widens the user_widgets CHECK).
  // Coach shows only while a trainer is connected; Use soon is off by default.
  academy: { minTier: 'free', sizes: ['large'], phase: 1, block: true },
  today: { minTier: 'free', sizes: ['large'], phase: 1, block: true },
  coach: { minTier: 'free', sizes: ['large'], phase: 1, block: true },
  use_soon: { minTier: 'free', sizes: ['large'], phase: 1, block: true },
};

export const WIDGET_KEYS = Object.keys(WIDGETS) as WidgetKey[];

export const TIER_ORDER: Record<Tier, number> = { free: 0, standard: 1, premium: 2 };

export function tierAtLeast(tier: Tier, min: Tier): boolean {
  return TIER_ORDER[tier] >= TIER_ORDER[min];
}

export function isWidgetKey(value: unknown): value is WidgetKey {
  return typeof value === 'string' && value in WIDGETS;
}

/** S21: keys that also need a feature flag before they appear anywhere (Edit Home included). */
const FLAGGED_KEYS: Partial<Record<WidgetKey, 'analytics_widget' | 'coach_space'>> = {
  // The user_widgets CHECK constraint accepts 'analytics' (20261012140000); 20261012160000 turns the flag on.
  analytics: 'analytics_widget',
  coach_workout: 'coach_space',
  coach_meals: 'coach_space',
  coach_session: 'coach_space',
  coach_progress: 'coach_space',
  my_coach: 'coach_space',
};

/** Widgets that exist in the current phase, in registry order. */
export function visibleWidgetKeys(phase: number = CURRENT_PHASE): WidgetKey[] {
  return WIDGET_KEYS.filter((k) => WIDGETS[k].phase <= phase && (FLAGGED_KEYS[k] ? isFeatureEnabled(FLAGGED_KEYS[k]!) : true));
}

export function sizeAllowed(key: WidgetKey, size: string): size is WidgetSize {
  return (WIDGETS[key].sizes as readonly string[]).includes(size);
}

/** Server/stored shape of one layout entry. */
export interface UserWidget {
  widget_key: WidgetKey;
  position: number;
  enabled: boolean;
  size: WidgetSize;
}

/**
 * Default layout per tier (S15, Part C2; mirrors the `widget_defaults` rows
 * proposed in the S15 ledger entry). Phase 1 widgets are unlocked on every
 * plan; AI actions inside them (photo meal, daily AI pick, personal week plan)
 * stay Premium.
 *
 * Every plan gets the same Home (12 Oct, Mariia: a free user sees the whole
 * Home, just with their limits). What a plan cannot do is decided where it is
 * used: the Kcal tap and Holo's week plan show the plan page below Standard /
 * Premium; the widgets themselves render the same on every plan.
 *
 * Home v3 (16 Nov, Mariia): the Fridge, then Holo Academy right after it,
 * Recipes · Shopping, Today with Holo, Coach, Analytics. Everything else
 * starts off and is switched on in Edit Home (widget_defaults, migration
 * 20261116180000, which also moves Holo Academy after the Fridge on saved Homes once).
 */
const HOME_LAYOUT: readonly { widget_key: WidgetKey; size: WidgetSize }[] = [
  // The polish pass (17 Nov 2026, mockups K and L): five cards to start, the rest one tap away in Edit Home.
  // 18 Nov 2026 (Mariia): Holo Academy first, then the Fridge.
  { widget_key: 'academy', size: 'large' },
  { widget_key: 'fridge', size: 'large' },
  // 15 Dec 2026 (calmer Home): Today with Holo starts off; Tonight, the Fridge and the Academy already show all it held.
  { widget_key: 'meal_plan', size: 'large' },
  { widget_key: 'kcal', size: 'large' },
];

export const DEFAULT_LAYOUTS: Record<Tier, readonly { widget_key: WidgetKey; size: WidgetSize }[]> = {
  free: HOME_LAYOUT,
  standard: HOME_LAYOUT,
  premium: HOME_LAYOUT,
};

export function defaultLayout(tier: Tier): UserWidget[] {
  return DEFAULT_LAYOUTS[tier].filter((d) => WIDGETS[d.widget_key].phase <= CURRENT_PHASE).map((d, i) => ({ widget_key: d.widget_key, position: i, enabled: true, size: d.size }));
}
