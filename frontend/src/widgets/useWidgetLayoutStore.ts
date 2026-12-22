/**
 * The user's Home widget layout. Persisted locally so Home renders instantly
 * after a cold start, then reconciled with `GET /api/widgets` (which seeds the
 * tier defaults on first use). Edits are optimistic: the local layout changes
 * at once, the PUT follows, and a refused PUT restores the previous layout.
 *
 * A downgrade never removes widgets here — `WidgetHost` renders widgets above
 * the current tier in the locked state (A4 edge cases).
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { useAuthStore } from '@/store/useAuthStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { fetchWidgetLayout, saveWidgetLayout } from './widgetsApi';
import { addWidget, isLocked, moveWidget, normalizeLayout, onHome, removeWidget, reorderHome, reorderRows, sameLayout, setRowOn, toggleSize, withHomeBlocks, type EditRow } from './layout';
import { WIDGETS, defaultLayout, type Tier, type UserWidget, type WidgetKey } from './registry';

export type LayoutStatus = 'idle' | 'loading' | 'ready' | 'stale' | 'error';

interface WidgetLayoutState {
  layout: UserWidget[];
  /** Tier the server resolved on the last successful read; the local plan is the fallback. */
  serverTier: Tier | null;
  status: LayoutStatus;
  lastSyncedAt: number | null;
  /** Set when the last PUT was refused with ENTITLEMENT_REQUIRED. */
  lastRefusal: { widget_key: WidgetKey; requiredPlan: Tier } | null;

  load: () => Promise<void>;
  setLayout: (layout: UserWidget[]) => Promise<boolean>;
  move: (key: WidgetKey, direction: -1 | 1) => Promise<boolean>;
  reorder: (orderedKeys: WidgetKey[]) => Promise<boolean>;
  toggleSize: (key: WidgetKey) => Promise<boolean>;
  remove: (key: WidgetKey) => Promise<boolean>;
  add: (key: WidgetKey) => Promise<boolean>;
  /** Edit Home: one row's switch (Recipes · Shopping switch together). */
  setRowOn: (keys: readonly WidgetKey[], on: boolean) => Promise<boolean>;
  /** Edit Home: the rows on Home after a drag. */
  reorderRows: (rows: readonly EditRow[]) => Promise<boolean>;
  /** Edit Home's Reset: the plan's default Home. */
  resetToDefault: () => Promise<boolean>;
  clearRefusal: () => void;
  reset: () => void;
}

function currentTier(): Tier {
  return normalizePlanId(useSubscriptionStore.getState().planId);
}

function token(): string | undefined {
  return useAuthStore.getState().session?.access_token;
}

export const useWidgetLayoutStore = create<WidgetLayoutState>()(
  persist(
    (set, get) => ({
      layout: [],
      serverTier: null,
      status: 'idle',
      lastSyncedAt: null,
      lastRefusal: null,

      load: async () => {
        const authToken = token();
        if (!authToken) {
          // Guests and signed-out users see the tier defaults; nothing is saved.
          if (get().layout.length === 0) set({ layout: defaultLayout(currentTier()) });
          set({ status: 'ready' });
          return;
        }
        if (get().layout.length === 0) set({ status: 'loading' });
        const result = await fetchWidgetLayout(authToken);
        if (result.ok) {
          set({ layout: withHomeBlocks(normalizeLayout(result.widgets)), serverTier: result.tier, status: 'ready', lastSyncedAt: Date.now() });
          return;
        }
        // Keep what we have; mark it stale so the host can label it.
        if (get().layout.length === 0) set({ layout: defaultLayout(currentTier()), status: 'error' });
        else set({ status: 'stale' });
      },

      setLayout: async (next) => {
        const previous = get().layout;
        const normalized = normalizeLayout(next);
        if (sameLayout(previous, normalized)) return true;

        // Same rule as the server: enabling a widget above the tier is refused;
        // a widget that was already enabled (kept after a downgrade) may stay.
        const tier = get().serverTier ?? currentTier();
        const previouslyEnabled = new Set(onHome(previous).map((w) => w.widget_key));
        const newlyLocked = onHome(normalized).find((w) => isLocked(w.widget_key, tier) && !previouslyEnabled.has(w.widget_key));
        if (newlyLocked) {
          set({ lastRefusal: { widget_key: newlyLocked.widget_key, requiredPlan: WIDGETS[newlyLocked.widget_key].minTier } });
          return false;
        }

        set({ layout: normalized, lastRefusal: null });
        const authToken = token();
        if (!authToken) return true;
        const result = await saveWidgetLayout(authToken, normalized);
        if (result.ok) {
          set({ lastSyncedAt: Date.now(), status: 'ready' });
          return true;
        }
        if (result.reason === 'entitlement') {
          // The server knows a tier we do not (e.g. a lapsed subscription); the
          // first enabled widget it would lock is the one to report.
          const refused = onHome(normalized).find((w) => !previouslyEnabled.has(w.widget_key)) ?? onHome(normalized)[0];
          set({ layout: previous, lastRefusal: refused ? { widget_key: refused.widget_key, requiredPlan: WIDGETS[refused.widget_key].minTier } : null });
          return false;
        }
        // Network or server trouble: keep the optimistic layout, flag it stale
        // so the next load reconciles.
        set({ status: 'stale' });
        return true;
      },

      move: (key, direction) => get().setLayout(moveWidget(get().layout, key, direction)),
      reorder: (orderedKeys) => get().setLayout(reorderHome(get().layout, orderedKeys)),
      toggleSize: (key) => get().setLayout(toggleSize(get().layout, key)),
      remove: (key) => get().setLayout(removeWidget(get().layout, key)),
      add: (key) => get().setLayout(addWidget(get().layout, key)),
      setRowOn: (keys, on) => get().setLayout(setRowOn(get().layout, keys, on)),
      reorderRows: (rows) => get().setLayout(reorderRows(get().layout, rows)),
      resetToDefault: () => get().setLayout(defaultLayout(get().serverTier ?? currentTier())),
      clearRefusal: () => set({ lastRefusal: null }),
      reset: () => set({ layout: [], serverTier: null, status: 'idle', lastSyncedAt: null, lastRefusal: null }),
    }),
    {
      name: 'holo-widget-layout',
      storage: zustandStorage,
      partialize: (state) => ({ layout: state.layout, serverTier: state.serverTier, lastSyncedAt: state.lastSyncedAt }),
      // A layout saved on this phone before Home v3 gets its blocks before the first frame, not after the first load.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<WidgetLayoutState>;
        return { ...current, ...saved, layout: withHomeBlocks(normalizeLayout(saved.layout ?? current.layout)) };
      },
    },
  ),
);
