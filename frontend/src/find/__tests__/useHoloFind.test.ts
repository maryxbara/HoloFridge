const mockCalls: { table: string; method: string; args: unknown[] }[] = [];
let mockResult: (table: string) => { data: unknown; error: unknown } = () => ({ data: [], error: null });

jest.mock('@/services/supabase', () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'delete', 'upsert']) {
      b[m] = (...args: unknown[]) => {
        mockCalls.push({ table, method: m, args });
        return b;
      };
    }
    b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(mockResult(table)).then(res, rej);
    return b;
  };
  return { supabase: { from: (table: string) => builder(table) } };
});
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: jest.fn() }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: jest.fn(), getProductMergeKey: jest.fn(), stemCanonicalKey: jest.fn() }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: jest.fn() }));
jest.mock('@/features/subscription/entitlements', () => ({ canUseFeature: () => ({ allowed: true }) }));
jest.mock('@/streak/useStreakStore', () => ({ dayKey: () => '2026-11-06' }));

import { useHoloFind } from '../useHoloFind';

beforeEach(() => {
  mockCalls.length = 0;
  mockResult = () => ({ data: [], error: null });
  useHoloFind.setState({ userId: 'u1', tips: [], tipsAt: Date.now(), saved: null });
});

describe("Holo's find saves", () => {
  it('reads the saves newest first and keeps that order', async () => {
    mockResult = (table) => ({ data: table === 'holo_tip_saves' ? [{ tip_id: 'b' }, { tip_id: 'a' }] : [], error: null });
    useHoloFind.getState().load('u1');
    await new Promise((r) => setImmediate(r));
    expect(mockCalls).toContainEqual({ table: 'holo_tip_saves', method: 'order', args: ['saved_at', { ascending: false }] });
    expect(useHoloFind.getState().saved).toEqual(['b', 'a']);
  });

  it('a new save goes to the front; un-saving removes it', async () => {
    useHoloFind.setState({ saved: ['b', 'a'] });
    await useHoloFind.getState().toggleSave('u1', 'c');
    expect(useHoloFind.getState().saved).toEqual(['c', 'b', 'a']);
    await useHoloFind.getState().toggleSave('u1', 'b');
    expect(useHoloFind.getState().saved).toEqual(['c', 'a']);
  });

  it('a failed save puts the list back as it was', async () => {
    mockResult = () => ({ data: null, error: new Error('offline') });
    useHoloFind.setState({ saved: ['b', 'a'] });
    expect(await useHoloFind.getState().toggleSave('u1', 'c')).toBe(false);
    expect(useHoloFind.getState().saved).toEqual(['b', 'a']);
  });
});
