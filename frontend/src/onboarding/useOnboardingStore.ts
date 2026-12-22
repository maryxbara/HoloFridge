/**
 * First-run setup answers, kept on the device.
 *
 * The setup steps run before sign-in, and `useUserStore` resets its settings
 * on rehydrate while there is no session, so the answers live here and are
 * applied to the user settings when the flow finishes and again, with the
 * server copy, on the first Home mount after sign-in (`useOnboardingHandoff`).
 *
 * `pendingFillAction` carries the "Scan a receipt / barcodes / say what you
 * have" tap across the plan page and Login; `pendingPlan` carries a plan picked
 * on that page before there was an account to buy it with.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import type { PlanId } from '@/features/subscription/plans';
import {
  EMPTY_ANSWERS,
  toggle,
  type AvoidId,
  type DietId,
  type FillAction,
  type GoalId,
  type HouseholdId,
  type SetupAnswers,
  type WowStage,
} from './setup';

interface OnboardingState extends SetupAnswers {
  /** Set when the ready screen is passed; null while setup is unfinished. */
  completedAt: number | null;
  /** When the answers last reached the server; null until the first signed-in Home mount. */
  syncedAt: number | null;
  pendingFillAction: FillAction | null;
  pendingPlan: PlanId | null;
  /**
   * The ready screen was left with "I'll do it later": the plan page is
   * offered once on Home after sign-in (useSoftPaywall). Never set by a fill action.
   */
  softPaywallPending: boolean;
  /** "I have a coach" was chosen: after sign-in Home opens the Trainer code once, in place of the plan page. */
  coachOfferPending: boolean;
  /** Where the "Scan your fridge" first run is (onboarding/wow.ts); null outside it. */
  wowStage: WowStage | null;
  /** The welcome recipe is still there, as the server said when the run started. */
  wowRecipe: boolean;
  /** "What's in your kitchen?" ids (onboarding/quickFridge.ts), put in the fridge after sign-in. */
  kitchen: string[];
  toggleKitchen: (id: string) => void;
  /** Returns the picked ids and clears them, so they are added once. */
  takeKitchen: () => string[];
  setWow: (stage: WowStage | null, recipe?: boolean) => void;
  setHousehold: (id: HouseholdId) => void;
  setDiet: (id: DietId) => void;
  toggleAvoid: (id: AvoidId) => void;
  toggleGoal: (id: GoalId) => void;
  complete: (fill: FillAction | null) => void;
  setPendingPlan: (plan: PlanId | null) => void;
  /** Returns the pending action and clears it, so it fires once. */
  takePendingFillAction: () => FillAction | null;
  /** Returns the pending plan and clears it, so it fires once. */
  takePendingPlan: () => PlanId | null;
  /** "Continue with Free" on the plan page: nothing to open after sign-in. */
  clearPending: () => void;
  clearSoftPaywall: () => void;
  /** Returns whether the coach offer is due and clears it, so it opens once. */
  takeCoachOffer: () => boolean;
  markSynced: () => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set, get) => ({
      ...EMPTY_ANSWERS,
      completedAt: null,
      syncedAt: null,
      pendingFillAction: null,
      pendingPlan: null,
      softPaywallPending: false,
      coachOfferPending: false,
      wowStage: null,
      wowRecipe: false,
      kitchen: [],
      toggleKitchen: (id) => set((s) => ({ kitchen: s.kitchen.includes(id) ? s.kitchen.filter((x) => x !== id) : [...s.kitchen, id] })),
      takeKitchen: () => {
        const ids = get().kitchen;
        if (ids.length) set({ kitchen: [] });
        return ids;
      },
      setWow: (wowStage, recipe) => set(recipe === undefined ? { wowStage } : { wowStage, wowRecipe: recipe }),
      setHousehold: (household) => set({ household }),
      setDiet: (diet) => set({ diet }),
      toggleAvoid: (id) => set((s) => ({ avoid: toggle(s.avoid, id) })),
      toggleGoal: (id) => set((s) => ({ goals: toggle(s.goals, id) })),
      complete: (fill) => {
        // A client with a coach meets the coach's plan first; the trainer's LEGRAM plan gives them Standard.
        const coach = fill === null && get().goals.includes('have_coach');
        set({ completedAt: Date.now(), syncedAt: null, pendingFillAction: fill, softPaywallPending: fill === null && !coach, coachOfferPending: coach });
      },
      setPendingPlan: (pendingPlan) => set({ pendingPlan }),
      takePendingFillAction: () => {
        const action = get().pendingFillAction;
        if (action) set({ pendingFillAction: null });
        return action;
      },
      takePendingPlan: () => {
        const plan = get().pendingPlan;
        if (plan) set({ pendingPlan: null });
        return plan;
      },
      clearPending: () => set({ pendingFillAction: null, pendingPlan: null }),
      clearSoftPaywall: () => set({ softPaywallPending: false }),
      takeCoachOffer: () => {
        const due = get().coachOfferPending;
        if (due) set({ coachOfferPending: false });
        return due;
      },
      markSynced: () => set({ syncedAt: Date.now() }),
    }),
    {
      name: '@holo_fridge:onboarding',
      storage: zustandStorage,
      partialize: (s) => ({
        household: s.household,
        diet: s.diet,
        avoid: s.avoid,
        goals: s.goals,
        completedAt: s.completedAt,
        syncedAt: s.syncedAt,
        pendingFillAction: s.pendingFillAction,
        pendingPlan: s.pendingPlan,
        softPaywallPending: s.softPaywallPending,
        coachOfferPending: s.coachOfferPending,
        wowStage: s.wowStage,
        wowRecipe: s.wowRecipe,
        kitchen: s.kitchen,
      }),
    },
  ),
);

/** The answers alone, for the summary and the settings mapping. */
export const selectAnswers = (s: OnboardingState): SetupAnswers => ({
  household: s.household,
  diet: s.diet,
  avoid: s.avoid,
  goals: s.goals,
});
