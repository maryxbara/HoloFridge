/**
 * A Premium account must not see kcal as locked because Analytics loaded before
 * the plan was known: on a cold start the subscription store holds the default
 * 'free' until it rehydrates and the server answers.
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ user: { id: 'u1' }, session: { access_token: 't' } }) } }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: { getState: () => ({ settings: { country: 'UA' }, setIsPremium: () => {} }) } }));
jest.mock('@/services/supabase', () => {
  const chain: any = {};
  for (const m of ['from', 'select', 'eq', 'in', 'gte', 'order', 'range']) chain[m] = () => chain;
  chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res);
  return { supabase: chain };
});
const mockSummary = jest.fn(async (..._args: unknown[]) => ({ ok: false, reason: 'server' }));
jest.mock('@/kcal/mealsApi', () => ({ fetchMealSummary: (...args: unknown[]) => mockSummary(...args) }));

import { useAnalyticsStore } from '@/analytics/useAnalyticsStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const kcalStatus = () => useAnalyticsStore.getState().byPeriod.week?.data.current.kcal.status;

beforeEach(() => {
  useAnalyticsStore.getState().reset();
  useSubscriptionStore.setState({ planId: 'free' });
  mockSummary.mockClear();
});

it('a load made before the plan resolved is redone when Premium lands', async () => {
  await useAnalyticsStore.getState().load('week');
  expect(kcalStatus()).toBe('locked');
  expect(mockSummary).not.toHaveBeenCalled();

  useSubscriptionStore.setState({ planId: 'premium' });
  await settle();
  await settle();
  expect(mockSummary).toHaveBeenCalled();
  expect(kcalStatus()).not.toBe('locked');
});

it('under the same plan a fresh period is reused, not reloaded', async () => {
  useSubscriptionStore.setState({ planId: 'premium' });
  await useAnalyticsStore.getState().load('week');
  expect(mockSummary).toHaveBeenCalledTimes(2);
  await useAnalyticsStore.getState().load('week');
  expect(mockSummary).toHaveBeenCalledTimes(2);
  expect(useAnalyticsStore.getState().byPeriod.week?.plan).toBe('premium');
});

it('Free stays locked and never asks the server', async () => {
  await useAnalyticsStore.getState().load('week');
  await useAnalyticsStore.getState().load('week', { force: true });
  expect(kcalStatus()).toBe('locked');
  expect(mockSummary).not.toHaveBeenCalled();
});
