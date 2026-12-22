/**
 * What the chat profile knows about today: the meals planned for it come from
 * the weekly plan that covers today (meal_plans, as GET /api/meal-plan/today
 * reads it), and a day with nothing logged yet still has its whole calorie
 * budget left.
 */
jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

let mockDb: { from: (table: string) => unknown } = { from: () => { throw new Error('no db'); } };
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (table: string) => mockDb.from(table) } }));

import { getUserProfile } from '../../src/services/fridgeSnapshotService';
import { fakeSupabase } from '../helpers/fakeSupabase';

const U = 'user-1';
const NOW = new Date('2026-10-20T10:00:00.000Z');
const meal = (date: string, mealType: string, recipeTitle: string) => ({ version: 2, date, mealType, recipeTitle, ingredients: [] });
const weekly = (id: string, created_at: string, meals: unknown[], start_date = '2026-10-19', end_date = '2026-10-25') => ({
  id, user_id: U, plan_type: 'weekly', start_date, end_date, created_at, meals,
});

describe('getUserProfile: today', () => {
  it('reads today’s planned meals from the weekly plan covering today, newest first', async () => {
    mockDb = fakeSupabase({
      meal_plans: [
        weekly('older', '2026-10-18T00:00:00Z', [meal('2026-10-20', 'dinner', 'Old pick')]),
        weekly('newest', '2026-10-19T00:00:00Z', [meal('2026-10-20', 'lunch', 'Borscht'), meal('2026-10-20', 'dinner', 'Pad thai'), meal('2026-10-21', 'dinner', 'Tomorrow')]),
        weekly('last-week', '2026-10-12T00:00:00Z', [meal('2026-10-13', 'dinner', 'Gone')], '2026-10-12', '2026-10-18'),
        { ...weekly('theirs', '2026-10-20T00:00:00Z', [meal('2026-10-20', 'dinner', 'Not yours')]), user_id: 'user-2' },
      ],
    });
    const profile = await getUserProfile(U, { now: NOW });
    expect(profile.meal_plan_today).toEqual([
      { slot: 'lunch', title: 'Borscht' },
      { slot: 'dinner', title: 'Pad thai' },
    ]);
  });

  it('no plan for this week: nothing planned, not an error', async () => {
    mockDb = fakeSupabase({ meal_plans: [] });
    expect((await getUserProfile(U, { now: NOW })).meal_plan_today).toBeUndefined();
    mockDb = fakeSupabase({}, { meal_plans: { message: 'boom' } });
    expect((await getUserProfile(U, { now: NOW })).meal_plan_today).toBeUndefined();
  });

  it('nothing logged yet: the whole goal is left', async () => {
    mockDb = fakeSupabase({ user_nutrition_goal: [{ user_id: U, kcal_target: 2100 }], meals: [] });
    expect((await getUserProfile(U, { now: NOW })).today).toEqual({ meals_logged: 0, kcal_logged: 0, kcal_remaining: 2100 });
  });
});
