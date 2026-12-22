/**
 * Free sees the same Home as Standard (12 Oct, Mariia): the Kcal widget is on
 * the default layout and renders as it does on Standard. What a free user
 * cannot do is open it. The kcal pages (day, log, goal) replace themselves
 * with the plan page, so every entry point — widget, Analytics widget, Holo,
 * guide cards, achievements — lands there without each one checking the plan.
 *
 * The local plan is the gate here; the server still refuses `/api/meals` and
 * `/api/nutrition/goal` below Standard, and the pages keep their locked card
 * for the case where the server knows a tier the app does not.
 */

import { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';

/** True below Standard — the kcal journal is a Standard feature (`kcal.log`). */
export function useBelowKcalPlan(): boolean {
  return useSubscriptionStore((s) => normalizePlanId(s.planId) === 'free');
}

export const KCAL_PLAN_PARAMS = { source: 'locked_feature', sourceFeature: 'kcal.log', requiredPlan: 'standard' } as const;

/**
 * Replaces the current kcal page with Pricing when the plan is below Standard.
 * Returns true while that is the case so the page renders nothing meanwhile;
 * `replace` rather than `navigate`, so Back from Pricing returns to where the
 * user came from and not to a page that would send them straight back.
 */
export function useKcalPlanGate(): boolean {
  const navigation = useNavigation<any>();
  const below = useBelowKcalPlan();
  useEffect(() => {
    if (!below) return;
    if (typeof navigation.replace === 'function') navigation.replace('Pricing', KCAL_PLAN_PARAMS);
    else navigation.navigate('Pricing', KCAL_PLAN_PARAMS);
  }, [below, navigation]);
  return below;
}
