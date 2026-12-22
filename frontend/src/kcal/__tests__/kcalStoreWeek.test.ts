/**
 * S16 store additions: weeks are cached by start and forgotten when a meal in
 * them is logged or removed; saved meals go `unavailable` on the 503 and the
 * API only ever sends `{name, items}` with re-grounding keys.
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1234' }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 'tok' } }) } }));
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockDelete = jest.fn();
jest.mock('@/services/api', () => ({
  apiClient: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), delete: (...a: unknown[]) => mockDelete(...a) },
}));

import { useKcalStore } from '../useKcalStore';
import { localDate } from '../helpers';

const week = (start: string, dates: string[]) => ({ start, days: dates.map((date) => ({ date, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, meals: 0 })), target: 2100 });
const day = (date: string) => ({ date, meals: [], totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }, target: 2100, remaining: 2100, goal: null });

beforeEach(() => {
  jest.clearAllMocks();
  useKcalStore.getState().reset();
});

describe('weeks', () => {
  it('loadWeek caches by start and uses the week endpoint with the device offset', async () => {
    mockGet.mockResolvedValueOnce({ success: true, data: week('2026-10-05', ['2026-10-05']) });
    const w = await useKcalStore.getState().loadWeek('2026-10-05');
    expect(w?.start).toBe('2026-10-05');
    expect(mockGet.mock.calls[0][0]).toMatch(/^\/api\/meals\/week\?start=2026-10-05&offset=-?\d+$/);
    expect(useKcalStore.getState().weeks['2026-10-05']).toBeTruthy();
    mockGet.mockResolvedValueOnce({ success: false, code: 'MEALS_READ_FAILED' });
    expect(await useKcalStore.getState().loadWeek('2026-09-28')).toBeNull();
  });

  it('logging a meal drops the cached week that holds its day; other weeks stay', async () => {
    const today = localDate();
    useKcalStore.setState({ weeks: { a: week('a', [today]), b: week('b', ['1999-01-01']) } });
    mockPost.mockResolvedValueOnce({ success: true, data: { meal: { id: 'm1', eaten_at: new Date().toISOString(), slot: 'lunch', kcal: 1, items: [] } } });
    mockGet.mockResolvedValueOnce({ success: true, data: day(today) });
    const res = await useKcalStore.getState().logMeal({ source: 'recipe', slot: 'lunch', recipe_key: 'x', portion: 1 }, 'k1');
    expect(res.ok).toBe(true);
    expect(Object.keys(useKcalStore.getState().weeks)).toEqual(['b']);
  });
});

describe('saved meals', () => {
  it('becomes unavailable on the 503 and stays hidden; otherwise lists, creates and removes', async () => {
    mockGet.mockResolvedValueOnce({ success: false, code: 'SAVED_MEALS_UNAVAILABLE' });
    await useKcalStore.getState().loadSavedMeals();
    expect(useKcalStore.getState().savedMeals).toBe('unavailable');

    useKcalStore.getState().reset();
    mockGet.mockResolvedValueOnce({ success: true, data: { meals: [{ id: 's1', name: 'Bowl', items: [], created_at: 'x' }] } });
    await useKcalStore.getState().loadSavedMeals();
    expect(useKcalStore.getState().savedMeals).toHaveLength(1);

    mockPost.mockResolvedValueOnce({ success: true, data: { meal: { id: 's2', name: 'Soup', items: [{ name: 'Lentils', grams: 200, db_source: 'fatsecret', db_ref: '9' }], created_at: 'y' } } });
    const saved = await useKcalStore.getState().saveMealTemplate({ name: 'Soup', items: [{ name: 'Lentils', grams: 200, db_source: 'fatsecret', db_ref: '9' }] });
    expect(saved.ok).toBe(true);
    expect(mockPost.mock.calls[0][0]).toBe('/api/saved-meals');
    expect(mockPost.mock.calls[0][1]).toEqual({ name: 'Soup', items: [{ name: 'Lentils', grams: 200, db_source: 'fatsecret', db_ref: '9' }] });
    expect((useKcalStore.getState().savedMeals as any[]).map((m) => m.id)).toEqual(['s2', 's1']);

    mockDelete.mockResolvedValueOnce({ success: true });
    await useKcalStore.getState().removeSavedMeal('s1');
    expect((useKcalStore.getState().savedMeals as any[]).map((m) => m.id)).toEqual(['s2']);
  });
});
