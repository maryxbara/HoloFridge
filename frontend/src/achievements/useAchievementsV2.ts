/**
 * Ranks, XP and badges v2 on the device: the last server summary plus the two
 * quiet moments the proposal allows — one card per new level, one bubble per
 * new badge. The client never writes XP; it compares the summary it last
 * showed (persisted) with the one it just fetched. However much is new at
 * once, one level card and at most three badge bubbles follow, then quiet.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { currencyFor } from '@/analytics/useAnalyticsFormat';
import i18n from '@/i18n';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useUserStore } from '@/store/useUserStore';
import { zustandStorage } from '@/utils/storage';
import type { BadgeKey } from './catalog';
import type { AchievementsV2 } from './progress';

interface Seen {
  level: number;
  badges: BadgeKey[];
}

interface State {
  data: AchievementsV2 | null;
  fetchedAt: number;
  loading: boolean;
  /** The last level and badges Holo has shown; null before the first fetch. */
  seen: Seen | null;
  pendingLevel: number | null;
  /** The level last shown before `pendingLevel`, for the rank the card turns from. */
  pendingFrom: number | null;
  pendingBadges: BadgeKey[];
  fetch: (force?: boolean) => Promise<void>;
  dismissLevel: () => void;
  dismissBadge: () => void;
  reset: () => void;
}

const STALE_MS = 2 * 60 * 1000;
export const BADGE_MOMENTS_MAX = 3;

/** New level and badges between what was shown and what the server says now. */
export function diffSeen(seen: Seen | null, next: AchievementsV2): { level: number | null; badges: BadgeKey[] } {
  const earned = next.badges.filter((b) => b.earned).map((b) => b.key);
  if (!seen) return { level: null, badges: [] };
  return {
    level: next.summary.level > seen.level ? next.summary.level : null,
    badges: earned.filter((k) => !seen.badges.includes(k)),
  };
}

export const useAchievementsV2 = create<State>()(
  persist(
    (set, get) => ({
      data: null,
      fetchedAt: 0,
      loading: false,
      seen: null,
      pendingLevel: null,
      pendingFrom: null,
      pendingBadges: [],

      fetch: async (force = false) => {
        const now = Date.now();
        // Savings badges are measured in the currency Analytics shows (Profile's choice, else the app language's).
        const settings = useUserStore.getState().settings;
        const currency = currencyFor(settings?.currency?.code, settings?.language || i18n.language, settings?.country);
        if (!force && now - get().fetchedAt < STALE_MS && get().data?.currency === currency) return;
        const token = useAuthStore.getState().session?.access_token;
        if (!token) return;
        set({ loading: true });
        try {
          const offset = -new Date().getTimezoneOffset();
          const res = await apiClient.get<AchievementsV2 & { success: boolean }>(`/api/achievements/v2/progress?offset=${offset}&currency=${encodeURIComponent(currency)}`, token);
          if (res.success && res.data) {
            const { success: _ok, ...data } = res.data;
            const seen = get().seen;
            const diff = diffSeen(seen, data);
            const earned = data.badges.filter((b) => b.earned).map((b) => b.key);
            set((s) => ({
              data,
              fetchedAt: now,
              loading: false,
              seen: { level: data.summary.level, badges: earned },
              pendingLevel: diff.level ?? s.pendingLevel,
              pendingFrom: diff.level && seen && !s.pendingLevel ? seen.level : s.pendingFrom,
              pendingBadges: [...s.pendingBadges, ...diff.badges.filter((k) => !s.pendingBadges.includes(k))].slice(0, BADGE_MOMENTS_MAX),
            }));
            return;
          }
        } catch {
          // offline: keep what we have
        }
        set({ loading: false });
      },

      dismissLevel: () => set({ pendingLevel: null, pendingFrom: null }),
      dismissBadge: () => set((s) => ({ pendingBadges: s.pendingBadges.slice(1) })),
      reset: () => set({ data: null, fetchedAt: 0, seen: null, pendingLevel: null, pendingFrom: null, pendingBadges: [] }),
    }),
    {
      name: 'holo-achievements-v2',
      storage: zustandStorage,
      partialize: (s) => ({ seen: s.seen, data: s.data }),
    },
  ),
);
