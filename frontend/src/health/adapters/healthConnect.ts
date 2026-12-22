/**
 * Health Connect adapter (Android). `react-native-health-connect` 4.1.3,
 * verified in S7 STEP 0:
 *   getSdkStatus() → 3 = SDK_AVAILABLE, 1 = unavailable, 2 = provider update required
 *   initialize() → boolean
 *   requestPermission([{ accessType: 'read', recordType }]) → granted list
 *   aggregateRecord({ recordType, timeRangeFilter: { operator: 'between', startTime, endTime } })
 *     ActiveCaloriesBurned → ACTIVE_CALORIES_TOTAL.inKilocalories, Steps → COUNT_TOTAL,
 *     ExerciseSession → EXERCISE_DURATION_TOTAL.inSeconds
 *   readRecords('ExerciseSession', { timeRangeFilter }) → { records }
 * Known gap (A7): empty ActiveCaloriesBurned while TotalCaloriesBurned has data →
 * null, never a fallback to total. Exercise routes are never requested.
 */

import type { ActivitySummary, HealthAdapter, HealthAvailability } from '../types';

type Permission = { accessType: 'read'; recordType: string };
type HC = {
  getSdkStatus: () => Promise<number>;
  initialize: () => Promise<boolean>;
  requestPermission: (p: Permission[]) => Promise<{ accessType: string; recordType: string }[]>;
  getGrantedPermissions?: () => Promise<{ accessType: string; recordType: string }[]>;
  aggregateRecord: (req: { recordType: string; timeRangeFilter: { operator: 'between'; startTime: string; endTime: string } }) => Promise<any>;
  readRecords: (recordType: string, opts: { timeRangeFilter: { operator: 'between'; startTime: string; endTime: string }; pageSize?: number }) => Promise<{ records: any[] }>;
  SdkAvailabilityStatus?: { SDK_AVAILABLE: number; SDK_UNAVAILABLE: number; SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: number };
};

export const READ_PERMISSIONS: Permission[] = [
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'ExerciseSession' },
];

export const HEALTH_CONNECT_PLAY_URL = 'market://details?id=com.google.android.apps.healthdata';

function load(): HC | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('react-native-health-connect') as HC;
  } catch {
    return null;
  }
}

export function createHealthConnectAdapter(hc: HC | null = load(), androidApiLevel: number | null = null): HealthAdapter {
  const SDK_AVAILABLE = hc?.SdkAvailabilityStatus?.SDK_AVAILABLE ?? 3;
  let initialized = false;
  const ensureInit = async () => {
    if (!hc) return false;
    if (!initialized) initialized = await hc.initialize();
    return initialized;
  };
  return {
    source: 'health_connect',
    async availability(): Promise<HealthAvailability> {
      if (!hc) return 'unavailable';
      try {
        const status = await hc.getSdkStatus();
        if (status === SDK_AVAILABLE) return 'available';
        // Health Connect is part of Android 14 (API 34); below it the app can be installed.
        return androidApiLevel != null && androidApiLevel < 34 ? 'needs_install' : 'unavailable';
      } catch {
        return 'unavailable';
      }
    },
    async requestRead() {
      if (!(await ensureInit())) return false;
      try {
        const granted = await hc!.requestPermission(READ_PERMISSIONS);
        return granted.some((g) => g.accessType === 'read');
      } catch {
        return false;
      }
    },
    // Health Connect does tell us: revoked in its settings, or auto-revoked by
    // Android 14+ for an unused app. "Any of the three still granted" counts as
    // connected; a missing type shows as partial data, not a lost connection.
    async hasReadPermission() {
      if (!hc?.getGrantedPermissions) return null;
      if (!(await ensureInit())) return null;
      try {
        const granted = await hc.getGrantedPermissions();
        return granted.some((g) => g.accessType === 'read');
      } catch {
        return null;
      }
    },
    async readRange(start, end): Promise<ActivitySummary> {
      if (!(await ensureInit())) throw new Error('health_connect_unavailable');
      const timeRangeFilter = { operator: 'between' as const, startTime: start.toISOString(), endTime: end.toISOString() };
      let partial = false;
      const agg = async (recordType: string): Promise<any | null> => {
        try {
          return await hc!.aggregateRecord({ recordType, timeRangeFilter });
        } catch {
          partial = true;
          return null;
        }
      };
      const [active, steps, exercise] = await Promise.all([agg('ActiveCaloriesBurned'), agg('Steps'), agg('ExerciseSession')]);
      const kcal = active?.ACTIVE_CALORIES_TOTAL?.inKilocalories;
      const hasActiveOrigin = Array.isArray(active?.dataOrigins) && active.dataOrigins.length > 0;
      const count = steps?.COUNT_TOTAL;
      const hasStepOrigin = Array.isArray(steps?.dataOrigins) && steps.dataOrigins.length > 0;
      let workouts: ActivitySummary['workouts'] = null;
      if (exercise) {
        let sessions = 0;
        try {
          const r = await hc!.readRecords('ExerciseSession', { timeRangeFilter, pageSize: 100 });
          sessions = r.records.length;
        } catch {
          partial = true;
        }
        const seconds = exercise.EXERCISE_DURATION_TOTAL?.inSeconds ?? 0;
        workouts = sessions > 0 || seconds > 0 ? { count: sessions, minutes: Math.round(seconds / 60) } : { count: 0, minutes: 0 };
      }
      return {
        // An aggregate with no contributing origins is "no samples", not zero.
        activeKcal: hasActiveOrigin && Number.isFinite(kcal) ? Math.round(kcal) : null,
        steps: hasStepOrigin && Number.isFinite(count) ? Math.round(count) : null,
        workouts,
        source: 'health_connect',
        readAt: Date.now(),
        partial,
      };
    },
  };
}
