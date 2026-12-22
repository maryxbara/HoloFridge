const mockCounts: Record<string, number> = {};
const mockMarkSeen = jest.fn();
const mockTour = { initialized: true, seenStepIds: [] as string[], markSeen: mockMarkSeen };
let mockUser: { id: string; created_at: string } | null = null;

jest.mock('@/services/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const chain: any = {};
      for (const m of ['select', 'eq', 'in', 'gte']) chain[m] = () => chain;
      chain.then = (res: (v: unknown) => unknown) =>
        Promise.resolve(table === 'shopping_lists' ? { data: [{ id: 'l1' }], error: null } : { count: mockCounts[table] ?? 0, error: null }).then(res);
      return chain;
    },
  },
}));
jest.mock('@/features/tour/useTourStore', () => ({ useTourStore: { getState: () => mockTour, subscribe: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ user: mockUser }) } }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: { getState: () => ({ items: [{ name: 'Milk' }, { name: 'Eggs' }] }) } }));
jest.mock('@/navigation/navigationRef', () => ({ navigationRef: { isReady: () => false, addListener: () => () => {} } }));

import { noteDay, noteRecipeOpened, refreshFirstWeek, usesFridge } from '../progress';

beforeEach(() => {
  mockMarkSeen.mockClear();
  mockTour.seenStepIds = [];
  mockUser = { id: 'u1', created_at: new Date(Date.now() - 2 * 86_400_000).toISOString() };
  for (const k of Object.keys(mockCounts)) delete mockCounts[k];
});

describe('first week progress', () => {
  it('saves a day once, and only in the first week', () => {
    noteDay(2);
    expect(mockMarkSeen).toHaveBeenCalledWith('firstweek.day2');
    mockMarkSeen.mockClear();
    mockTour.seenStepIds = ['firstweek.day2'];
    noteDay(2);
    expect(mockMarkSeen).not.toHaveBeenCalled();
    mockUser = { id: 'u1', created_at: new Date(Date.now() - 9 * 86_400_000).toISOString() };
    noteDay(5);
    expect(mockMarkSeen).not.toHaveBeenCalled();
  });

  it('counts a recipe that uses at least one fridge product for day 6', () => {
    expect(usesFridge([{ name: '200 g flour' }, { name: 'milk' }], ['Milk'])).toBe(true);
    expect(usesFridge([{ name: 'flour' }], ['Milk'])).toBe(false);
    noteRecipeOpened({ ingredients: [{ name: 'Eggs' }] });
    expect(mockMarkSeen).toHaveBeenCalledWith('firstweek.day6');
  });

  it('finishes days 1, 3 and 4 from what the account recorded since signup', async () => {
    mockCounts.user_events = 3;
    mockCounts.rescue_outcomes = 1;
    mockCounts.shopping_list_items = 2;
    await expect(refreshFirstWeek('u1', mockUser!.created_at, new Set())).resolves.toBe(3);
    expect(mockMarkSeen.mock.calls.map((c) => c[0]).sort()).toEqual(['firstweek.day3', 'firstweek.day4']);
    mockMarkSeen.mockClear();
    mockCounts.user_events = 5;
    await refreshFirstWeek('u1', mockUser!.created_at, new Set([3, 4]));
    expect(mockMarkSeen).toHaveBeenCalledWith('firstweek.day1');
  });
});
