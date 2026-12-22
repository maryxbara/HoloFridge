/**
 * Guided Tour — pure selection logic
 *
 * Small, dependency-free functions so the tour behaviour (plan awareness,
 * skip, restart, plan-change mini-tours) is fully unit-testable.
 */

import type { PlanId } from '@/features/subscription/plans';
import type { TourStep, TourPageId } from './types';

export const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  standard: 1,
  premium: 2,
};

/** All steps available in a plan (never includes locked features). */
export function stepsForPlan(steps: TourStep[], plan: PlanId): TourStep[] {
  return steps.filter((s) => s.availableInPlans.includes(plan));
}

/** Ids of all steps available in a plan. */
export function stepIdsForPlan(steps: TourStep[], plan: PlanId): string[] {
  return stepsForPlan(steps, plan).map((s) => s.id);
}

/** Unseen, plan-available steps for one page, in chapter order. */
export function unseenStepsForPage(
  steps: TourStep[],
  plan: PlanId,
  pageId: TourPageId,
  seenStepIds: ReadonlySet<string>,
): TourStep[] {
  return stepsForPlan(steps, plan)
    .filter((s) => s.pageId === pageId && !seenStepIds.has(s.id))
    .sort((a, b) => a.order - b.order);
}

export const STEPS_PER_VISIT = 3;

/**
 * The steps one page visit shows: the first `limit` unseen steps whose target
 * is on screen, in chapter order. When any `leadIds` step is among them, the
 * visit shows only those, so the rest of the page waits for a later visit.
 */
export function batchForVisit(
  unseen: TourStep[],
  isPresent: (step: TourStep) => boolean,
  leadIds: readonly string[] = [],
  limit: number = STEPS_PER_VISIT,
): TourStep[] {
  const present = unseen.filter(isPresent);
  const lead = present.filter((s) => leadIds.includes(s.id));
  return (lead.length > 0 ? lead : present).slice(0, limit);
}

/** Whether any unseen, plan-available step exists anywhere. */
export function hasUnseenSteps(
  steps: TourStep[],
  plan: PlanId,
  seenStepIds: ReadonlySet<string>,
): boolean {
  return stepsForPlan(steps, plan).some((s) => !seenStepIds.has(s.id));
}

/**
 * Skip semantics: mark ONLY the steps available in the user's current plan as
 * seen (so a later upgrade still shows the higher plan's unseen steps).
 * Returns the new seen set.
 */
export function seenAfterSkip(
  steps: TourStep[],
  plan: PlanId,
  seenStepIds: ReadonlySet<string>,
): Set<string> {
  const next = new Set(seenStepIds);
  for (const id of stepIdsForPlan(steps, plan)) next.add(id);
  return next;
}

/**
 * Restart semantics (Profile → "Restart guide"): reset seen flags for the
 * current plan's steps only. Returns the new seen set.
 */
export function seenAfterRestart(
  steps: TourStep[],
  plan: PlanId,
  seenStepIds: ReadonlySet<string>,
): Set<string> {
  const currentPlanIds = new Set(stepIdsForPlan(steps, plan));
  const next = new Set<string>();
  for (const id of seenStepIds) {
    if (!currentPlanIds.has(id)) next.add(id);
  }
  return next;
}

/**
 * Baseline for accounts that existed before the tour shipped: mark all steps
 * available in their CURRENT plan as seen (same shape as skip). They get no
 * full tour but still receive plan-change mini-tours.
 */
export function baselineSeenForExistingUser(
  steps: TourStep[],
  plan: PlanId,
): Set<string> {
  return new Set(stepIdsForPlan(steps, plan));
}

/**
 * Plan change: steps available in the new plan minus already-seen ids.
 * Non-empty on upgrade → "What's new" mini-tour. On downgrade this is
 * normally empty (seen history is kept), so no tour runs.
 */
export function newStepsAfterPlanChange(
  steps: TourStep[],
  newPlan: PlanId,
  seenStepIds: ReadonlySet<string>,
): TourStep[] {
  return stepsForPlan(steps, newPlan).filter((s) => !seenStepIds.has(s.id));
}

/** True when the plan change is an upgrade (rank increase). */
export function isPlanUpgrade(from: PlanId, to: PlanId): boolean {
  return PLAN_RANK[to] > PLAN_RANK[from];
}
