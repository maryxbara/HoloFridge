/**
 * Guided Tour — types
 *
 * A plan-aware, skippable in-app tour where Holo walks the user through the
 * app page by page. Pure overlay layer: no existing feature, navigation or
 * design is modified. Steps are persisted per user (Supabase + local cache)
 * and never repeat once seen.
 */

import type { PlanId } from '@/features/subscription/plans';

/** Logical pages the tour knows about. Mapped from navigation route names. */
export type TourPageId =
  | 'home'
  | 'inventory'
  | 'itemDetail'
  | 'addItem'
  | 'scan'
  | 'categoryItems'
  | 'recipes'
  | 'recipeDetail'
  | 'shopping'
  | 'chat'
  | 'profile'
  | 'achievements'
  | 'analytics'
  | 'kcalDay'
  | 'mealPlanWeek'
  | 'rescue'
  | 'firstWeek'
  | 'streakRecipes'
  | 'editHome';

export interface TourStep {
  /** Stable unique id — persisted in the per-user seen set. Never rename. */
  id: string;
  pageId: TourPageId;
  /** Anchor id registered by a <TourAnchor/> inside the target element. */
  targetElementId: string;
  /** i18n key for the 1-line title. */
  titleKey: string;
  /** i18n key for the 1–2 line body. */
  textKey: string;
  /** Order within the page chapter. */
  order: number;
  /**
   * Plans in which this step's feature is actually usable (derived from the
   * real gating: PLAN_ENTITLEMENTS + the concrete UI gates in the screens).
   * A user only ever sees steps available in their current plan.
   */
  availableInPlans: PlanId[];
}

/** Screen-space rectangle of a measured anchor. */
export interface TourTargetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The currently running chapter (one page's steps). */
export interface ActiveTourChapter {
  pageId: TourPageId;
  /** Unseen, plan-available step ids for this page, in order. */
  stepIds: string[];
  index: number;
  /**
   * 'full'  — normal first-time tour.
   * 'mini'  — "What's new" tour after a plan upgrade (only new-plan steps).
   */
  mode: 'full' | 'mini';
}
