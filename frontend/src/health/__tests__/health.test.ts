/**
 * S7: unknown is not zero; stale / partial states; adapters map the native
 * shapes verified in STEP 0; the Health Connect active-vs-total gap never falls
 * back to total; a revoked consent clears the cache.
 */
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: false })) } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));

import { activityState, localDayKey, startOfLocalDay, STALE_AFTER_MS, type ActivitySummary } from '../types';
import { createHealthKitAdapter, workoutMinutes } from '../adapters/healthkit';
import { createHealthConnectAdapter } from '../adapters/healthConnect';
import { setHealthAdapterForTests, todayState, useActivityCache } from '@/health';
import { openHealthConnection } from '@/health/flow';
import { useHealthConsentStore } from '@/store/useHealthConsentStore';

const NOW = Date.parse('2026-10-06T18:00:00Z');
const summary = (over: Partial<ActivitySummary> = {}): ActivitySummary => ({ activeKcal: 320, steps: 6500, workouts: { count: 1, minutes: 40 }, source: 'healthkit', readAt: NOW - 1000, partial: false, ...over });

describe('activityState', () => {
  it('distinguishes no samples, an observed zero, stale and partial', () => {
    expect(activityState(null, NOW)).toEqual({ status: 'empty' });
    expect(activityState(summary({ activeKcal: null, steps: null, workouts: null }), NOW)).toEqual({ status: 'empty' });
    expect(activityState(summary({ activeKcal: 0, steps: 0, workouts: { count: 0, minutes: 0 } }), NOW).status).toBe('data');
    expect(activityState(summary({ readAt: NOW - STALE_AFTER_MS - 1 }), NOW).status).toBe('stale');
    expect(activityState(summary({ partial: true }), NOW).status).toBe('partial');
    expect(activityState(summary({ activeKcal: null, steps: null, workouts: null, partial: true }), NOW).status).toBe('partial');
  });
});

describe('HealthKit adapter', () => {
  it('requests only the three read types, sums with cumulativeSum, null when a type has no samples', async () => {
    const calls: any[] = [];
    const hk = {
      isHealthDataAvailable: () => true,
      requestAuthorization: async (req: any) => (calls.push(req), true),
      queryStatisticsForQuantity: async (id: string) => (id.includes('StepCount') ? {} : { sumQuantity: { quantity: 321.4, unit: 'kcal' } }),
      queryWorkoutSamples: async () => [{ duration: { quantity: 1800, unit: 's' } }, { startDate: new Date(NOW - 600_000), endDate: new Date(NOW) }],
    };
    const a = createHealthKitAdapter(hk as any);
    expect(await a.availability()).toBe('available');
    expect(await a.requestRead()).toBe(true);
    expect(calls[0]).toEqual({ toRead: ['HKQuantityTypeIdentifierActiveEnergyBurned', 'HKQuantityTypeIdentifierStepCount', 'HKWorkoutTypeIdentifier'] });
    expect((calls[0] as any).toShare).toBeUndefined();
    const s = await a.readRange(new Date(NOW - 3600_000), new Date(NOW));
    expect(s).toMatchObject({ activeKcal: 321, steps: null, workouts: { count: 2, minutes: 40 }, source: 'healthkit', partial: false });
  });

  it('a failing type marks the read partial instead of zeroing it; no module → unavailable', async () => {
    const hk = {
      isHealthDataAvailable: () => true,
      requestAuthorization: async () => true,
      queryStatisticsForQuantity: async (id: string) => { if (id.includes('Active')) throw new Error('denied'); return { sumQuantity: { quantity: 100, unit: 'count' } }; },
      queryWorkoutSamples: async () => [],
    };
    const s = await createHealthKitAdapter(hk as any).readRange(new Date(NOW - 1000), new Date(NOW));
    expect(s).toMatchObject({ activeKcal: null, steps: 100, partial: true });
    expect(await createHealthKitAdapter(null).availability()).toBe('unavailable');
    expect(workoutMinutes([{ duration: { quantity: 1.5, unit: 'hr' } }])).toBe(90);
  });
});

describe('Health Connect adapter', () => {
  const base = {
    getSdkStatus: async () => 3,
    initialize: async () => true,
    requestPermission: async (p: any[]) => p,
    readRecords: async () => ({ records: [{}, {}] }),
    SdkAvailabilityStatus: { SDK_AVAILABLE: 3, SDK_UNAVAILABLE: 1, SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2 },
  };
  it('aggregates the three record types and never falls back from empty active to total calories', async () => {
    const seen: string[] = [];
    const hc = { ...base, aggregateRecord: async ({ recordType }: any) => {
      seen.push(recordType);
      if (recordType === 'ActiveCaloriesBurned') return { ACTIVE_CALORIES_TOTAL: { inKilocalories: 0 }, dataOrigins: [] };
      if (recordType === 'Steps') return { COUNT_TOTAL: 4321, dataOrigins: ['com.google.android.apps.fitness'] };
      return { EXERCISE_DURATION_TOTAL: { inSeconds: 2700 }, dataOrigins: ['x'] };
    } };
    const a = createHealthConnectAdapter(hc as any, 34);
    expect(await a.availability()).toBe('available');
    expect(await a.requestRead()).toBe(true);
    const s = await a.readRange(new Date(NOW - 3600_000), new Date(NOW));
    expect(seen.sort()).toEqual(['ActiveCaloriesBurned', 'ExerciseSession', 'Steps']);
    expect(seen).not.toContain('TotalCaloriesBurned');
    expect(s).toMatchObject({ activeKcal: null, steps: 4321, workouts: { count: 2, minutes: 45 }, source: 'health_connect', partial: false });
  });

  it('Android 13 without the provider → needs_install; Android 14 → unavailable', async () => {
    const hc = { ...base, getSdkStatus: async () => 1, aggregateRecord: async () => ({}) };
    expect(await createHealthConnectAdapter(hc as any, 33).availability()).toBe('needs_install');
    expect(await createHealthConnectAdapter(hc as any, 34).availability()).toBe('unavailable');
    expect(await createHealthConnectAdapter(null, 34).availability()).toBe('unavailable');
  });

  it('reports a revoked read; any remaining type still counts as granted; unknown when the API is missing', async () => {
    const hc = { ...base, aggregateRecord: async () => ({}) };
    expect(await createHealthConnectAdapter({ ...hc, getGrantedPermissions: async () => [] } as any, 34).hasReadPermission()).toBe(false);
    expect(await createHealthConnectAdapter({ ...hc, getGrantedPermissions: async () => [{ accessType: 'read', recordType: 'Steps' }] } as any, 34).hasReadPermission()).toBe(true);
    expect(await createHealthConnectAdapter(hc as any, 34).hasReadPermission()).toBeNull();
    expect(await createHealthConnectAdapter({ ...hc, getGrantedPermissions: async () => { throw new Error('x'); } } as any, 34).hasReadPermission()).toBeNull();
    // HealthKit hides read denial, so it can only ever answer "unknown".
    expect(await createHealthKitAdapter({ isHealthDataAvailable: () => true, requestAuthorization: async () => true, queryStatisticsForQuantity: async () => ({}), queryWorkoutSamples: async () => [] } as any).hasReadPermission()).toBeNull();
  });
});

describe('activity cache', () => {
  it('reads seven local days oldest-first, today ending now, and revoking consent clears it', async () => {
    const reads: [Date, Date][] = [];
    const now = new Date(NOW);
    setHealthAdapterForTests({
      source: 'healthkit',
      availability: async () => 'available',
      requestRead: async () => true,
      hasReadPermission: async () => null,
      readRange: async (s, e) => (reads.push([s, e]), summary({ steps: reads.length * 1000 })),
    });
    await useActivityCache.getState().refresh(now);
    // 14 days (13 Oct): the widget draws the last 7, the report compares them with the 7 before.
    expect(reads).toHaveLength(14);
    for (let i = 1; i < 14; i++) {
      expect(reads[i][0].getTime()).toBeGreaterThan(reads[i - 1][0].getTime());
      // Past days are whole days: each ends where the next begins.
      expect(reads[i - 1][1].getTime()).toBe(reads[i][0].getTime());
    }
    expect(reads[13][1]).toEqual(now);
    expect(reads[13][0]).toEqual(startOfLocalDay(now));
    const { today, days } = useActivityCache.getState();
    expect(days).toHaveLength(14);
    expect(days[13].date).toBe(localDayKey(now));
    expect(days[13].summary).toBe(today);
    expect(today?.steps).toBe(14000);
    expect(today?.activeKcal).toBe(320);
    (useHealthConsentStore as any).setState({ accepted: true, connected: true });
    await useHealthConsentStore.getState().revoke?.();
    // Whatever the server said, the local cache is gone.
    expect(useActivityCache.getState().today).toBeNull();
    setHealthAdapterForTests(null);
  });

  it('a read the OS revoked drops the cached values and flags permission_lost until a grant comes back', async () => {
    let granted = true;
    let reads = 0;
    setHealthAdapterForTests({
      source: 'health_connect',
      availability: async () => 'available',
      requestRead: async () => true,
      hasReadPermission: async () => granted,
      readRange: async () => (reads++, summary({ source: 'health_connect' })),
    });
    await useActivityCache.getState().refresh(new Date(NOW));
    expect(useActivityCache.getState().today?.steps).toBe(6500);
    expect(todayState(NOW).status).toBe('data');

    granted = false;
    await useActivityCache.getState().refresh(new Date(NOW));
    // No read happened under the revoked grant: still the 14 of the first refresh.
    expect(reads).toBe(14);
    expect(useActivityCache.getState()).toMatchObject({ today: null, days: [], permissionLost: true, failed: false });
    expect(todayState(NOW)).toEqual({ status: 'permission_lost' });

    granted = true;
    await useActivityCache.getState().refresh(new Date(NOW));
    expect(useActivityCache.getState().permissionLost).toBe(false);
    expect(todayState(NOW).status).toBe('data');
    useActivityCache.getState().clear();
    setHealthAdapterForTests(null);
  });

  it('a recent read re-reads today and yesterday and keeps the older days from today’s full read', async () => {
    const reads: [Date, Date][] = [];
    setHealthAdapterForTests({
      source: 'healthkit',
      availability: async () => 'available',
      requestRead: async () => true,
      hasReadPermission: async () => null,
      readRange: async (s, e) => (reads.push([s, e]), summary({ steps: reads.length * 1000 })),
    });
    useActivityCache.getState().clear();

    // No full read yet today: a recent request reads every day.
    await useActivityCache.getState().refresh(new Date(NOW), 'recent');
    expect(reads).toHaveLength(14);
    const before = useActivityCache.getState().days;

    const later = new Date(NOW + 5 * 60_000);
    await useActivityCache.getState().refresh(later, 'recent');
    expect(reads).toHaveLength(16);
    expect(reads[15][1]).toEqual(later);
    const { days, today } = useActivityCache.getState();
    expect(days).toHaveLength(14);
    expect(days.slice(0, 12)).toEqual(before.slice(0, 12));
    expect(days.map((d) => d.date)).toEqual(before.map((d) => d.date));
    expect(days[13].summary).toBe(today);
    expect(today?.steps).toBe(16000);

    // A full request always reads every day.
    await useActivityCache.getState().refresh(later, 'full');
    expect(reads).toHaveLength(30);
    useActivityCache.getState().clear();
    setHealthAdapterForTests(null);
  });

  it('a recent read on a new day reads every day again', async () => {
    let reads = 0;
    setHealthAdapterForTests({
      source: 'healthkit',
      availability: async () => 'available',
      requestRead: async () => true,
      hasReadPermission: async () => null,
      readRange: async () => (reads++, summary({})),
    });
    useActivityCache.getState().clear();
    await useActivityCache.getState().refresh(new Date(NOW), 'full');
    expect(reads).toBe(14);
    await useActivityCache.getState().refresh(new Date(NOW + 24 * 3600_000), 'recent');
    expect(reads).toBe(28);
    useActivityCache.getState().clear();
    setHealthAdapterForTests(null);
  });
});

describe('openHealthConnection', () => {
  it('sends a connected user whose OS grant was revoked back to the rationale, otherwise to Profile', () => {
    const nav = { navigate: jest.fn(), popTo: jest.fn() };
    (useHealthConsentStore as any).setState({ accepted: true, connected: true });
    (useActivityCache as any).setState({ permissionLost: true });
    openHealthConnection(nav);
    expect(nav.navigate).toHaveBeenLastCalledWith('HealthRationale');
    (useActivityCache as any).setState({ permissionLost: false });
    openHealthConnection(nav);
    expect(nav.popTo).toHaveBeenLastCalledWith('Main', { screen: 'Profile' });
    (useHealthConsentStore as any).setState({ accepted: false, connected: false });
  });
});
