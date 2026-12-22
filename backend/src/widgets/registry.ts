/**
 * Widget registry (plan B5.2 / A4). A code constant, not a table: the key,
 * the minimum tier, the sizes a widget may take and the phase it ships in.
 * Widgets from a later phase are hidden everywhere, including the default
 * layouts seeded from `widget_defaults` — no placeholder widgets.
 *
 * The frontend carries an identical copy in `frontend/src/widgets/registry.ts`;
 * `tests/widgets/registry.test.ts` keeps the two in step.
 */

import type { Tier } from '../entitlements/tier.js';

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

export interface WidgetDef {
  minTier: Tier;
  sizes: readonly WidgetSize[];
  phase: 1 | 2 | 3;
  requires?: readonly 'health_consent'[];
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
  // My Coach (L5): opens the My Coach page (20261207150000 widens the user_widgets CHECK).
  my_coach: { minTier: 'free', sizes: ['small'], phase: 1 },
  // Home v3 (handoff/home-v3): Home's own blocks, ordered and switched in Edit
  // Home like the widgets (20261113180000 widens the user_widgets CHECK).
  academy: { minTier: 'free', sizes: ['large'], phase: 1 },
  today: { minTier: 'free', sizes: ['large'], phase: 1 },
  coach: { minTier: 'free', sizes: ['large'], phase: 1 },
  use_soon: { minTier: 'free', sizes: ['large'], phase: 1 },
};

export const WIDGET_KEYS = Object.keys(WIDGETS) as WidgetKey[];

export function isWidgetKey(value: unknown): value is WidgetKey {
  return typeof value === 'string' && value in WIDGETS;
}

/** Widgets that exist in the current phase. */
export function visibleWidgetKeys(phase: number = CURRENT_PHASE): WidgetKey[] {
  return WIDGET_KEYS.filter((k) => WIDGETS[k].phase <= phase);
}

export function sizeAllowed(key: WidgetKey, size: string): size is WidgetSize {
  return (WIDGETS[key].sizes as readonly string[]).includes(size);
}

export interface UserWidget {
  widget_key: WidgetKey;
  position: number;
  enabled: boolean;
  size: WidgetSize;
}
