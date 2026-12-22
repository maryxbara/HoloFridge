/**
 * HealthKit adapter (iOS). `@kingstinct/react-native-healthkit` 15.1.0, verified
 * in S7 STEP 0:
 *   requestAuthorization({ toRead }) → Promise<boolean>
 *   queryStatisticsForQuantity(id, ['cumulativeSum'], { filter: { date }, unit }) → { sumQuantity? }
 *   queryWorkoutSamples({ limit, filter: { date } }) → WorkoutProxy[] (duration: { quantity, unit })
 * Read-only: nothing is ever passed to `toShare`. Loaded lazily so Expo Go and
 * Jest never touch the native module.
 */

import Constants from 'expo-constants';
import type { ActivitySummary, HealthAdapter, HealthAvailability } from '../types';

const ACTIVE = 'HKQuantityTypeIdentifierActiveEnergyBurned';
const STEPS = 'HKQuantityTypeIdentifierStepCount';
const WORKOUT = 'HKWorkoutTypeIdentifier';

type HK = {
  isHealthDataAvailable: () => boolean;
  requestAuthorization: (req: { toRead?: readonly string[] }) => Promise<boolean>;
  queryStatisticsForQuantity: (id: string, stats: readonly string[], opts?: { filter?: { date?: { startDate?: Date; endDate?: Date } }; unit?: string }) => Promise<{ sumQuantity?: { quantity: number; unit: string } }>;
  queryWorkoutSamples: (opts: { limit: number; filter?: { date?: { startDate?: Date; endDate?: Date } } }) => Promise<readonly { duration?: { quantity: number; unit: string }; startDate?: Date; endDate?: Date }[]>;
};

function load(): HK | null {
  // Expo Go has no NitroModules, and the failed require is reported as a fatal
  // error in dev even inside this try (the same check purchaseService uses).
  if ((Constants as any).appOwnership === 'expo') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('@kingstinct/react-native-healthkit') as HK;
  } catch {
    return null;
  }
}

export function workoutMinutes(workouts: readonly { duration?: { quantity: number; unit: string }; startDate?: Date; endDate?: Date }[]): number {
  let seconds = 0;
  for (const w of workouts) {
    if (w.duration && Number.isFinite(w.duration.quantity)) {
      const u = (w.duration.unit || 's').toLowerCase();
      seconds += u.startsWith('min') ? w.duration.quantity * 60 : u.startsWith('h') ? w.duration.quantity * 3600 : w.duration.quantity;
    } else if (w.startDate && w.endDate) {
      seconds += Math.max(0, (new Date(w.endDate).getTime() - new Date(w.startDate).getTime()) / 1000);
    }
  }
  return Math.round(seconds / 60);
}

export function createHealthKitAdapter(hk: HK | null = load()): HealthAdapter {
  return {
    source: 'healthkit',
    async availability(): Promise<HealthAvailability> {
      if (!hk) return 'unavailable';
      try {
        return hk.isHealthDataAvailable() ? 'available' : 'unavailable';
      } catch {
        return 'unavailable';
      }
    },
    async requestRead() {
      if (!hk) return false;
      try {
        return await hk.requestAuthorization({ toRead: [ACTIVE, STEPS, WORKOUT] });
      } catch {
        return false;
      }
    },
    // HealthKit reports read status as "not determined" even after a denial
    // (privacy by design), so a lost permission is indistinguishable from empty.
    async hasReadPermission() {
      return null;
    },
    async readRange(start, end): Promise<ActivitySummary> {
      if (!hk) throw new Error('healthkit_unavailable');
      const filter = { date: { startDate: start, endDate: end } };
      let partial = false;
      const sum = async (id: string, unit: string): Promise<number | null> => {
        try {
          const r = await hk.queryStatisticsForQuantity(id, ['cumulativeSum'], { filter, unit });
          return r.sumQuantity && Number.isFinite(r.sumQuantity.quantity) ? Math.round(r.sumQuantity.quantity) : null;
        } catch {
          partial = true;
          return null;
        }
      };
      const [activeKcal, steps] = await Promise.all([sum(ACTIVE, 'kcal'), sum(STEPS, 'count')]);
      let workouts: ActivitySummary['workouts'] = null;
      try {
        const list = await hk.queryWorkoutSamples({ limit: 50, filter });
        workouts = { count: list.length, minutes: workoutMinutes(list) };
      } catch {
        partial = true;
      }
      return { activeKcal, steps, workouts, source: 'healthkit', readAt: Date.now(), partial };
    },
  };
}
