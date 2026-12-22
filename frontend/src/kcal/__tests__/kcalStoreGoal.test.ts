/**
 * 13 Oct: `/api/meals?date=` carries only the goal's target and macros. Reloading today
 * must not drop the method, measurements or the weight goal the row holds.
 */
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1234' }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 'tok' } }) } }));

const mockGet = jest.fn();
const mockPut = jest.fn();
jest.mock('@/services/api', () => ({
  apiClient: { get: (...a: unknown[]) => mockGet(...a), put: (...a: unknown[]) => mockPut(...a), post: jest.fn(), delete: jest.fn() },
}));

import { mergeGoal, useKcalStore } from '../useKcalStore';
import { localDate } from '../helpers';

const fullGoal = {
  kcal_target: 2120,
  protein_g: 130,
  carbs_g: 220,
  fat_g: 70,
  method: 'formula',
  sex: 'female',
  birth_year: 1996,
  height_cm: 168,
  weight_kg: 64,
  activity_level: 'moderate',
  goal_weight_kg: 60,
  pace_kg_week: 0.5,
  weight_goal_applied: true,
  updated_at: 'x',
} as const;
const dayGoal = { kcal_target: 2120, protein_g: 130, carbs_g: 220, fat_g: 70 };
const day = (goal: unknown) => ({ date: localDate(), meals: [], totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }, target: 2120, remaining: 2120, goal });

beforeEach(() => {
  jest.clearAllMocks();
  useKcalStore.getState().reset();
});

describe('mergeGoal', () => {
  it('keeps the row fields and takes the day target; falls back to either side when one is missing', () => {
    expect(mergeGoal(fullGoal as any, { ...dayGoal, kcal_target: 2000 } as any)).toMatchObject({ kcal_target: 2000, goal_weight_kg: 60, weight_kg: 64, method: 'formula' });
    expect(mergeGoal(fullGoal as any, null)).toBe(fullGoal);
    expect(mergeGoal(null, dayGoal as any)).toEqual(dayGoal);
  });
});

describe('goal in the store', () => {
  it('loadToday keeps the weight goal and measurements after a save', async () => {
    useKcalStore.setState({ goal: fullGoal as any });
    mockGet.mockResolvedValueOnce({ success: true, data: day(dayGoal) });
    await useKcalStore.getState().loadToday();
    const goal = useKcalStore.getState().goal!;
    expect(goal.goal_weight_kg).toBe(60);
    expect(goal.weight_kg).toBe(64);
    expect(goal.weight_goal_applied).toBe(true);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('on a fresh device loadToday fetches the full row once the day arrives without a method', async () => {
    mockGet.mockResolvedValueOnce({ success: true, data: day(dayGoal) });
    mockGet.mockResolvedValueOnce({ success: true, data: { goal: fullGoal } });
    await useKcalStore.getState().loadToday();
    await Promise.resolve();
    await Promise.resolve();
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(mockGet.mock.calls[1][0]).toBe('/api/nutrition/goal');
    expect(useKcalStore.getState().goal?.goal_weight_kg).toBe(60);
  });

  it('loadGoal replaces the stored goal with the row', async () => {
    useKcalStore.setState({ goal: dayGoal as any });
    mockGet.mockResolvedValueOnce({ success: true, data: { goal: fullGoal } });
    await useKcalStore.getState().loadGoal();
    expect(useKcalStore.getState().goal?.method).toBe('formula');
  });
});
