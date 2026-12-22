/**
 * Widget snapshot triggers: a burst of store changes is built once per
 * snapshot and written together, 300 ms after the last change.
 */

const mockWrite = jest.fn(async (..._a: unknown[]) => {});
const mockFlush = jest.fn(async () => {});
const mockClear = jest.fn(async (..._a: unknown[]) => {});
jest.mock('../snapshot', () => ({ write: (...a: unknown[]) => mockWrite(...a), flush: () => mockFlush(), clear: (...a: unknown[]) => mockClear(...a) }));
const mockBuilt: Record<string, number> = {};
jest.mock('../build', () => {
  const count = (name: string) => () => {
    mockBuilt[name] = (mockBuilt[name] ?? 0) + 1;
    return { name };
  };
  return {
    MEAL_SLOTS: [],
    buildFridgeSnapshot: count('fridge'),
    buildShoppingSnapshot: count('shopping'),
    buildKcalSnapshot: count('kcal'),
    buildMealsSnapshot: count('meals'),
    buildWeekSnapshot: count('week'),
    buildProfileSnapshot: count('profile'),
    buildAppearanceSnapshot: count('appearance'),
    buildTonightSnapshot: count('tonight'),
  };
});
jest.mock('../rhythm', () => ({ buildRhythmSnapshot: () => ((mockBuilt.rhythm = (mockBuilt.rhythm ?? 0) + 1), { name: 'rhythm' }) }));
jest.mock('../photos', () => ({ mealPhoto: async () => null }));
jest.mock('../checkins', () => ({ syncPendingCheckins: async () => 0 }));
jest.mock('../shoppingTicks', () => ({ peekShoppingTicks: () => [], syncShoppingTicks: async () => 0, withQueuedTicks: (items: unknown[]) => items }));
jest.mock('@/widgets/data/recipes', () => ({ cachedLocalizedTitle: () => null }));
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (n: string) => n }));
jest.mock('i18next', () => ({ language: 'en', t: (k: string) => k }));

const makeStore = <T extends object>(initial: T) => {
  let state = initial;
  const subs = new Set<(s: T, p: T) => void>();
  return {
    getState: () => state,
    setState: (patch: Partial<T>) => {
      const prev = state;
      state = { ...state, ...patch };
      subs.forEach((fn) => fn(state, prev));
    },
    subscribe: (fn: (s: T, p: T) => void) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
};
const mockStores = {
  inventory: makeStore({ items: [] as unknown[] }),
  shopping: makeStore({ lists: [] as unknown[], currentListId: null as string | null }),
  kcal: makeStore({ today: null as unknown, goal: null as unknown }),
  plan: makeStore({ today: null as unknown }),
  analytics: makeStore({ byPeriod: { week: null as unknown } }),
  subscription: makeStore({ planId: 'premium' }),
  user: makeStore({ settings: {} as Record<string, unknown>, profile: null as unknown }),
  auth: makeStore({ session: { access_token: 't' } as unknown, user: { id: 'u1' } }),
  checkin: makeStore({ rows: [] as unknown[], userId: 'u1', loadedAt: 1 }),
  guide: makeStore({ dismissed: {} as Record<string, unknown> }),
  rituals: makeStore({ lookedDay: null as string | null, rescued: null as unknown }),
};
jest.mock('@/store/useInventoryStore', () => ({ get useInventoryStore() { return mockStores.inventory; } }));
jest.mock('@/store/useShoppingListStore', () => ({ get useShoppingListStore() { return mockStores.shopping; } }));
jest.mock('@/kcal/useKcalStore', () => ({ get useKcalStore() { return mockStores.kcal; } }));
jest.mock('@/plan/usePlanStore', () => ({ get usePlanStore() { return mockStores.plan; } }));
jest.mock('@/analytics/useAnalyticsStore', () => ({ get useAnalyticsStore() { return mockStores.analytics; } }));
jest.mock('@/store/useSubscriptionStore', () => ({ get useSubscriptionStore() { return mockStores.subscription; } }));
jest.mock('@/store/useUserStore', () => ({ get useUserStore() { return mockStores.user; } }));
jest.mock('@/store/useAuthStore', () => ({ get useAuthStore() { return mockStores.auth; } }));
jest.mock('@/checkin/useCheckinStore', () => ({ get useCheckinStore() { return mockStores.checkin; } }));
jest.mock('@/guide/store', () => ({ get useGuideStore() { return mockStores.guide; } }));
jest.mock('@/rituals/useRitualsStore', () => ({ get useRitualsStore() { return mockStores.rituals; } }));

import { AppState } from 'react-native';
import { installPhoneWidgetTriggers, TRIGGER_DEBOUNCE_MS, TRIGGER_MAX_WAIT_MS } from '../triggers';

let uninstall: () => void = () => {};
const reset = () => {
  mockWrite.mockClear();
  mockFlush.mockClear();
  for (const k of Object.keys(mockBuilt)) delete mockBuilt[k];
};

beforeEach(async () => {
  jest.useFakeTimers();
  uninstall = installPhoneWidgetTriggers();
  jest.advanceTimersByTime(TRIGGER_DEBOUNCE_MS);
  // The first full write's meals snapshot resolves its pictures first.
  for (let i = 0; i < 5; i++) await Promise.resolve();
  reset();
});
afterEach(() => {
  uninstall();
  jest.useRealTimers();
});

it('ten fridge changes in a burst: one fridge, one rhythm and one tonight build, one write with all three', () => {
  // Before: every change built the fridge and the rhythm snapshot and called write, 10 × 2 builds and 20 writes.
  for (let i = 0; i < 10; i++) {
    mockStores.inventory.setState({ items: [{ id: String(i) }] });
    jest.advanceTimersByTime(50);
  }
  expect(mockWrite).not.toHaveBeenCalled();
  jest.advanceTimersByTime(TRIGGER_DEBOUNCE_MS);
  expect(mockBuilt).toEqual({ fridge: 1, rhythm: 1, tonight: 1 });
  expect(mockWrite).toHaveBeenCalledTimes(1);
  expect(mockWrite).toHaveBeenCalledWith({ fridge: { name: 'fridge' }, rhythm: { name: 'rhythm' }, tonight: { name: 'tonight' } });
});

it('changes in different stores merge into one write', () => {
  mockStores.inventory.setState({ items: [{ id: 'a' }] });
  mockStores.shopping.setState({ lists: [{ id: 'l', items: [] }] });
  mockStores.kcal.setState({ today: { kcal: 1 } });
  jest.advanceTimersByTime(TRIGGER_DEBOUNCE_MS);
  expect(mockWrite).toHaveBeenCalledTimes(1);
  expect(Object.keys(mockWrite.mock.calls[0][0] as object).sort()).toEqual(['fridge', 'kcal', 'rhythm', 'shopping', 'tonight']);
});

it('a steady stream is still written every 1.5 s', () => {
  for (let t = 0; t < TRIGGER_MAX_WAIT_MS + 100; t += 100) {
    mockStores.inventory.setState({ items: [{ id: String(t) }] });
    jest.advanceTimersByTime(100);
  }
  expect(mockWrite).toHaveBeenCalledTimes(1);
});

it('going to the background builds what is marked, then flushes', () => {
  const onChange = (AppState.addEventListener as jest.Mock).mock.calls.at(-1)[1] as (s: string) => void;
  mockStores.inventory.setState({ items: [{ id: 'a' }] });
  onChange('background');
  expect(mockWrite).toHaveBeenCalledWith({ fridge: { name: 'fridge' }, rhythm: { name: 'rhythm' }, tonight: { name: 'tonight' } });
  expect(mockFlush).toHaveBeenCalledTimes(1);
});

it('sign-out drops what is marked and clears the widgets', () => {
  mockStores.inventory.setState({ items: [{ id: 'a' }] });
  mockStores.auth.setState({ session: null });
  jest.advanceTimersByTime(TRIGGER_DEBOUNCE_MS * 2);
  expect(mockWrite).not.toHaveBeenCalled();
  expect(mockClear).toHaveBeenCalledWith('en');
  mockStores.auth.setState({ session: { access_token: 't' } });
});
