/**
 * Calmer Free Home (Holo feels real, Phase 4 B). On Free, Home leaves out what
 * the plan cannot open: the Kcal and Meal plan widgets, which would only be
 * locked cards, and Activity while it has nothing to show (not connected, the
 * OS took the permission back, or no samples yet). One quiet row under the
 * grid, "More with Holo", stands for them and opens Plans. Paid plans and the
 * Edit Home list are unchanged; the stored layout is never touched.
 *
 * The tour needs nothing extra: a step whose anchor is not mounted is passed
 * over (`features/tour/useTourStore`), so the Activity step waits until the
 * widget is back.
 */

import { useBelowKcalPlan } from '@/kcal/useKcalPlanGate';
import type { WidgetKey } from './registry';
import { useActivityWidgetData, type ActivityWidgetData } from './data/activity';

const NONE: ReadonlySet<WidgetKey> = new Set();

export function calmHiddenKeys(free: boolean, activity: ActivityWidgetData['status']): ReadonlySet<WidgetKey> {
  if (!free) return NONE;
  const hidden = new Set<WidgetKey>(['kcal', 'meal_plan']);
  if (activity === 'empty' || activity === 'permission_lost') hidden.add('activity');
  return hidden;
}

/** Widgets Home leaves out right now. The Activity read keeps running, so the widget comes back once there is data. */
export function useCalmHiddenKeys(): ReadonlySet<WidgetKey> {
  const free = useBelowKcalPlan();
  const activity = useActivityWidgetData().status;
  return calmHiddenKeys(free, activity);
}
