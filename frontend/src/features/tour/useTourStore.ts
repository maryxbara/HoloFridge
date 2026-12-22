/**
 * Guided Tour — state store
 *
 * Owns the per-user seen-step set (local cache + Supabase sync), the active
 * chapter, and the plan-change "What's new" mini-tour trigger. The visual
 * layer (TourOverlay) is purely a renderer of this state.
 *
 * Behaviour rules implemented here:
 *  - A chapter starts the first time a page is opened while it still has
 *    unseen, plan-available steps. Steps never repeat once seen.
 *  - One visit shows at most STEPS_PER_VISIT steps, and a page runs once per
 *    app launch; the next steps wait for a later launch.
 *  - Skip marks ONLY the current plan's steps as seen and ends everything.
 *  - Plan upgrade → mini-tour over exactly the newly available unseen steps,
 *    chapter by chapter as pages are visited. Downgrade → nothing (history kept).
 *  - Existing (pre-release) accounts are baselined to all-current-plan-steps
 *    seen, so they only ever get plan-change mini-tours.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import type { PlanId } from '@/features/subscription/plans';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import type { ActiveTourChapter, TourPageId } from './types';
import { HOME_LEAD_STEP_IDS, TOUR_STEPS, TOUR_RELEASE_DATE_ISO } from './steps';
import {
  batchForVisit,
  baselineSeenForExistingUser,
  isPlanUpgrade,
  newStepsAfterPlanChange,
  seenAfterRestart,
  seenAfterSkip,
  unseenStepsForPage,
} from './logic';
import { fetchServerSeenSteps, pushServerSeenSteps } from './tourPersistence';
import { hasAnchor } from './anchorRegistry';

const stepById = new Map(TOUR_STEPS.map((s) => [s.id, s]));

/**
 * First index at/after `from` whose target is currently mounted, or -1 when the
 * chapter has nothing left to show. Steps anchored to UI that does not exist
 * right now (e.g. the selected-items bar, which only appears while products are
 * selected) are passed over immediately instead of leaving the user in front of
 * a blank dimmed screen while the overlay runs its measure retries on each of
 * them. They stay unseen, so they still show on a later visit.
 */
function nextPresentIndex(stepIds: string[], from: number): number {
  for (let i = from; i < stepIds.length; i += 1) {
    const step = stepById.get(stepIds[i]);
    if (step && hasAnchor(step.targetElementId)) return i;
  }
  return -1;
}

interface ActiveChapterState extends ActiveTourChapter {
  /** Show the "Your plan grew…" intro line on the first step of this chapter. */
  showIntro: boolean;
}

interface TourState {
  /** Whose seen set is cached locally. */
  userKey: string | null;
  seenStepIds: string[];
  /** Baseline resolved (server fetched / new-vs-existing decided). */
  initialized: boolean;
  /** Last plan we observed, to detect upgrades. */
  lastPlanId: PlanId | null;
  /** A plan upgrade produced new steps; show the intro line once. */
  miniIntroPending: boolean;
  /** Next chapters run as "What's new" mini-tour (post plan change). */
  miniTourActive: boolean;
  active: ActiveChapterState | null;
  /** Pages that already ran a chapter since launch. Not persisted. */
  pagesShownThisSession: TourPageId[];
  /** Quiet confirmation shown right after "Skip tour". */
  skipNoteVisible: boolean;

  initForUser: (userId: string, createdAtIso: string | null) => Promise<void>;
  handlePlanChange: (newPlan: PlanId) => void;
  maybeStartChapter: (pageId: TourPageId) => void;
  /** Advance from the current step (Next / target tap). Marks it seen. */
  advance: () => void;
  /** Silently pass over a step whose target is missing — NOT marked seen. */
  skipMissingStep: () => void;
  /** End every remaining step everywhere (marks current plan's steps seen). */
  skipTour: () => void;
  /** Page left mid-chapter — stop showing, keep unseen steps for next visit. */
  endChapter: () => void;
  /** Profile → "Restart guide": reset seen flags for current plan only. */
  restartCurrentPlan: () => void;
  hideSkipNote: () => void;
  /**
   * Record a one-time id that is not a tour step (e.g. 'soft_paywall') in the
   * same per-user seen set. Written to the server at once, not debounced.
   */
  markSeen: (id: string) => void;
  /** Test/logout helper. */
  reset: () => void;
}

function currentPlan(): PlanId {
  return useSubscriptionStore.getState().planId;
}

let syncTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounced push of the seen set to Supabase (authenticated users only). */
function scheduleServerSync(userKey: string | null, seenStepIds: string[]) {
  if (!userKey) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void pushServerSeenSteps(userKey, seenStepIds);
  }, 800);
}

export const useTourStore = create<TourState>()(
  persist(
    (set, get) => ({
      userKey: null,
      seenStepIds: [],
      initialized: false,
      lastPlanId: null,
      miniIntroPending: false,
      miniTourActive: false,
      active: null,
      pagesShownThisSession: [],
      skipNoteVisible: false,

      initForUser: async (userId, createdAtIso) => {
        const key = userId;
        const state = get();

        // Switching accounts on the same device: drop the previous cache.
        if (state.userKey && state.userKey !== key) {
          set({
            userKey: key,
            seenStepIds: [],
            initialized: false,
            lastPlanId: null,
            miniIntroPending: false,
            miniTourActive: false,
            active: null,
            pagesShownThisSession: [],
          });
        } else if (!state.userKey) {
          set({ userKey: key });
        }

        if (get().initialized) return;

        const server = await fetchServerSeenSteps(key);
        if (server === undefined) {
          // Fetch failed — do NOT baseline (could wrongly show the full tour
          // to an existing user, or wrongly suppress it). Retry next launch.
          return;
        }

        if (server === null) {
          // First time this account touches the tour system.
          const createdAt = createdAtIso ? Date.parse(createdAtIso) : NaN;
          const releaseAt = Date.parse(TOUR_RELEASE_DATE_ISO);
          const isExistingAccount =
            Number.isFinite(createdAt) && createdAt < releaseAt;

          const seen = isExistingAccount
            ? Array.from(baselineSeenForExistingUser(TOUR_STEPS, currentPlan()))
            : [];
          set({
            seenStepIds: seen,
            initialized: true,
            lastPlanId: currentPlan(),
          });
          void pushServerSeenSteps(key, seen);
          return;
        }

        // Merge server truth with anything recorded locally while offline.
        const merged = Array.from(new Set([...server, ...get().seenStepIds]));
        set({
          seenStepIds: merged,
          initialized: true,
          lastPlanId: get().lastPlanId ?? currentPlan(),
        });
        if (merged.length !== server.length) scheduleServerSync(key, merged);
      },

      handlePlanChange: (newPlan) => {
        const state = get();
        if (!state.initialized) return;
        const previous = state.lastPlanId;
        if (previous === null || previous === newPlan) {
          set({ lastPlanId: newPlan });
          return;
        }

        if (isPlanUpgrade(previous, newPlan)) {
          const fresh = newStepsAfterPlanChange(
            TOUR_STEPS,
            newPlan,
            new Set(state.seenStepIds),
          );
          if (fresh.length > 0) {
            // "What's new" mini-tour: only the newly available unseen steps,
            // chapter by chapter as the user visits each page.
            set({
              lastPlanId: newPlan,
              miniIntroPending: true,
              miniTourActive: true,
              active: null,
            });
            return;
          }
        }
        // Downgrade or lateral change: keep seen history, never run a tour.
        set({ lastPlanId: newPlan, active: null });
      },

      maybeStartChapter: (pageId) => {
        const state = get();
        if (!state.initialized) return;
        if (state.active) {
          if (state.active.pageId === pageId) return;
          // Navigated away mid-chapter — close it (unseen steps stay unseen).
          set({ active: null });
        }
        if (state.pagesShownThisSession.includes(pageId)) return;

        const unseen = unseenStepsForPage(
          TOUR_STEPS,
          currentPlan(),
          pageId,
          new Set(get().seenStepIds),
        );
        const batch = batchForVisit(
          unseen,
          (s) => hasAnchor(s.targetElementId),
          HOME_LEAD_STEP_IDS,
        );
        if (batch.length === 0) return;

        const mini = get().miniTourActive;
        set({
          pagesShownThisSession: [...state.pagesShownThisSession, pageId],
          active: {
            pageId,
            stepIds: batch.map((s) => s.id),
            index: 0,
            mode: mini ? 'mini' : 'full',
            showIntro: get().miniIntroPending,
          },
          miniIntroPending: false,
        });
      },

      advance: () => {
        const state = get();
        const active = state.active;
        if (!active) return;
        const stepId = active.stepIds[active.index];
        const seen = state.seenStepIds.includes(stepId)
          ? state.seenStepIds
          : [...state.seenStepIds, stepId];

        const nextIndex = nextPresentIndex(active.stepIds, active.index + 1);
        set({
          seenStepIds: seen,
          active:
            nextIndex === -1 ? null : { ...active, index: nextIndex, showIntro: false },
        });
        scheduleServerSync(state.userKey, seen);
      },

      skipMissingStep: () => {
        const active = get().active;
        if (!active) return;
        const nextIndex = nextPresentIndex(active.stepIds, active.index + 1);
        set({
          active: nextIndex === -1 ? null : { ...active, index: nextIndex },
        });
      },

      skipTour: () => {
        const state = get();
        const seen = Array.from(
          seenAfterSkip(TOUR_STEPS, currentPlan(), new Set(state.seenStepIds)),
        );
        set({
          seenStepIds: seen,
          active: null,
          miniTourActive: false,
          miniIntroPending: false,
          skipNoteVisible: true,
        });
        scheduleServerSync(state.userKey, seen);
      },

      endChapter: () => {
        if (get().active) set({ active: null });
      },

      restartCurrentPlan: () => {
        const state = get();
        const seen = Array.from(
          seenAfterRestart(TOUR_STEPS, currentPlan(), new Set(state.seenStepIds)),
        );
        set({
          seenStepIds: seen,
          active: null,
          pagesShownThisSession: [],
          miniTourActive: false,
          miniIntroPending: false,
        });
        scheduleServerSync(state.userKey, seen);
      },

      hideSkipNote: () => set({ skipNoteVisible: false }),

      markSeen: (id) => {
        const state = get();
        if (state.seenStepIds.includes(id)) return;
        const seen = [...state.seenStepIds, id];
        set({ seenStepIds: seen });
        if (state.userKey) void pushServerSeenSteps(state.userKey, seen);
      },

      reset: () =>
        set({
          userKey: null,
          seenStepIds: [],
          initialized: false,
          lastPlanId: null,
          miniIntroPending: false,
          miniTourActive: false,
          active: null,
          pagesShownThisSession: [],
          skipNoteVisible: false,
        }),
    }),
    {
      name: '@holo_fridge:tour',
      storage: zustandStorage,
      partialize: (state) => ({
        userKey: state.userKey,
        seenStepIds: state.seenStepIds,
        initialized: state.initialized,
        lastPlanId: state.lastPlanId,
        miniIntroPending: state.miniIntroPending,
        miniTourActive: state.miniTourActive,
      }),
    },
  ),
);
