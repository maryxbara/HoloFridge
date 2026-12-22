/**
 * Platform switch + on-device cache for the Activity widget (S7).
 * Values live in memory only; revoking health consent clears them.
 */

import { Platform } from 'react-native';
import { create } from 'zustand';
import { createHealthKitAdapter } from './adapters/healthkit';
import { createHealthConnectAdapter } from './adapters/healthConnect';
import { onHealthConsentRevoked } from '@/store/useHealthConsentStore';
import { activityState, dayRanges, localDayKey, CACHE_DAYS, type ActivityDay, type ActivityState, type ActivitySummary, type HealthAdapter } from './types';

let adapter: HealthAdapter | null = null;

export function getHealthAdapter(): HealthAdapter | null {
  if (adapter) return adapter;
  if (Platform.OS === 'ios') adapter = createHealthKitAdapter();
  else if (Platform.OS === 'android') adapter = createHealthConnectAdapter(undefined, typeof Platform.Version === 'number' ? Platform.Version : null);
  return adapter;
}

/** Test seam. */
export function setHealthAdapterForTests(a: HealthAdapter | null): void {
  adapter = a;
}

interface ActivityCache {
  today: ActivitySummary | null;
  /** The last CACHE_DAYS local days, oldest first; the last entry is `today`. Empty until the first read. */
  days: ActivityDay[];
  reading: boolean;
  failed: boolean;
  /** The OS revoked our read after we connected (Health Connect only; HealthKit cannot tell). */
  permissionLost: boolean;
  /** When the last read of all CACHE_DAYS finished; a recent-only read leaves it alone. */
  fullReadAt: number | null;
  /**
   * `full` reads every cached day. `recent` re-reads today and yesterday and
   * keeps the older days from today's full read, falling back to a full read
   * when there has been none today.
   */
  refresh: (now?: Date, scope?: 'full' | 'recent') => Promise<void>;
  clear: () => void;
}

/** Today and yesterday: the days a late watch sync can still change. */
const RECENT_DAYS = 2;

export const useActivityCache = create<ActivityCache>()((set, get) => ({
  today: null,
  days: [],
  reading: false,
  failed: false,
  permissionLost: false,
  fullReadAt: null,
  refresh: async (now = new Date(), scope = 'full') => {
    const a = getHealthAdapter();
    if (!a || get().reading) return;
    set({ reading: true });
    try {
      // A revoked permission is not "no samples": drop the cached values so
      // nothing stale shows under a grant that no longer exists.
      if ((await a.hasReadPermission()) === false) {
        set({ today: null, days: [], permissionLost: true, failed: false, reading: false, fullReadAt: null });
        return;
      }
      // One read per local day, oldest first; today's read doubles as the hero
      // numbers so both views always agree. Fourteen days: the widget draws the
      // last seven, the Activity report compares them with the seven before.
      const ranges = dayRanges(now, CACHE_DAYS);
      const { days: cached, fullReadAt } = get();
      const canReuse =
        scope === 'recent' &&
        fullReadAt != null &&
        localDayKey(new Date(fullReadAt)) === localDayKey(now) &&
        cached.length === CACHE_DAYS &&
        cached[CACHE_DAYS - 1].date === ranges[CACHE_DAYS - 1].date;
      if (canReuse) {
        const recent = ranges.slice(-RECENT_DAYS);
        const summaries = await Promise.all(recent.map((r) => a.readRange(r.start, r.end)));
        const days = [...cached.slice(0, CACHE_DAYS - RECENT_DAYS), ...recent.map((r, i) => ({ date: r.date, summary: summaries[i] }))];
        set({ today: summaries[summaries.length - 1], days, failed: false, permissionLost: false, reading: false });
        return;
      }
      const summaries = await Promise.all(ranges.map((r) => a.readRange(r.start, r.end)));
      const days = ranges.map((r, i) => ({ date: r.date, summary: summaries[i] }));
      set({ today: summaries[summaries.length - 1], days, failed: false, permissionLost: false, reading: false, fullReadAt: now.getTime() });
    } catch {
      set({ failed: true, reading: false });
    }
  },
  clear: () => set({ today: null, days: [], failed: false, permissionLost: false, reading: false, fullReadAt: null }),
}));

onHealthConsentRevoked(() => useActivityCache.getState().clear());

export function todayState(now = Date.now()): ActivityState {
  const { today, failed, permissionLost } = useActivityCache.getState();
  if (permissionLost) return { status: 'permission_lost' };
  if (failed && !today) return { status: 'error' };
  return activityState(today, now);
}

export { activityState, CACHE_DAYS, STALE_AFTER_MS } from './types';
export type { ActivityDay, ActivityState, ActivitySummary, HealthAdapter, HealthAvailability } from './types';
