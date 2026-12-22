/**
 * The week Holo picks is written into the Recipes page plan (10 Oct): one
 * entry per library slot on its weekday and meal, replacing the user's own
 * dish there, never another member's; a dish already planned is left alone
 * and a slot whose recipe the library no longer returns is skipped.
 */

import { dateForWeekday, mirrorWeekToCookingPlan, weekdayOf, type MirrorDeps } from '../mirrorToCookingPlan';
import type { PlanMeal } from '../types';

jest.mock('@/services/recipeLibraryApi', () => ({ getRecipesByIds: jest.fn() }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ user: { id: 'me' }, session: null }) } }));
jest.mock('@/store/useCookingPlanStore', () => ({ useCookingPlanStore: { getState: () => ({ plannedRecipes: [], addToPlan: () => true, removeEntry: () => {} }) } }));

const slot = (date: string, mealType: PlanMeal['mealType'], recipe_id: string | undefined = `r-${mealType}`): PlanMeal => ({
  version: 2,
  date,
  mealType,
  recipeKey: `k-${date}-${mealType}`,
  recipeTitle: mealType,
  ingredients: [],
  prepTime: 10,
  nutrition: null,
  nutrition_source: 'unavailable',
  logged_meal_id: null,
  source: 'library',
  recipe_id,
});

const recipe = (id: string) => ({ id, title: id } as any);

function fakeStore(initial: any[] = []) {
  const plannedRecipes = [...initial];
  const added: any[] = [];
  const removed: string[] = [];
  const store: NonNullable<MirrorDeps['store']> = {
    plannedRecipes,
    addToPlan: (r, day, mealSlot) => {
      added.push({ id: r.id, day, mealSlot });
      plannedRecipes.push({ entryId: `e-${r.id}-${day}`, recipeId: r.id, day, mealSlot, userId: 'me' });
      return true;
    },
    removeEntry: (entryId) => {
      removed.push(entryId);
      const i = plannedRecipes.findIndex((e) => e.entryId === entryId);
      if (i >= 0) plannedRecipes.splice(i, 1);
    },
  };
  return { store, added, removed };
}

it('maps a date onto the planner weekday, and a weekday back onto its next date, today included', () => {
  expect(weekdayOf('2026-10-05')).toBe('mon');
  expect(weekdayOf('2026-10-11')).toBe('sun');
  expect(weekdayOf('2026-10-10')).toBe('sat');
  const saturday = new Date(2026, 9, 10, 15, 0);
  expect(dateForWeekday('sat', saturday)).toBe('2026-10-10');
  expect(dateForWeekday('sun', saturday)).toBe('2026-10-11');
  expect(dateForWeekday('fri', saturday)).toBe('2026-10-16');
});

it('adds one entry per library slot on its weekday and meal; a slot without a library id is left alone', async () => {
  const { store, added } = fakeStore();
  const fetchRecipes = jest.fn(async (ids: string[]) => ids.map(recipe));
  const meals = [slot('2026-10-05', 'breakfast'), slot('2026-10-05', 'lunch'), slot('2026-10-06', 'dinner'), { ...slot('2026-10-07', 'dinner', undefined), source: 'model' as const }];
  const res = await mirrorWeekToCookingPlan(meals, 'en', { store, fetchRecipes, userId: 'me' });
  expect(fetchRecipes).toHaveBeenCalledWith(['r-breakfast', 'r-lunch', 'r-dinner']);
  expect(added).toEqual([
    { id: 'r-breakfast', day: 'mon', mealSlot: 'breakfast' },
    { id: 'r-lunch', day: 'mon', mealSlot: 'lunch' },
    { id: 'r-dinner', day: 'tue', mealSlot: 'dinner' },
  ]);
  expect(res).toEqual({ added: 3, replaced: 0, skipped: 0 });
});

it('replaces my own dish on that weekday and meal, keeps another member’s, and leaves an already planned dish alone', async () => {
  const { store, added, removed } = fakeStore([
    { entryId: 'mine', recipeId: 'old', day: 'mon', mealSlot: 'lunch', userId: 'me' },
    { entryId: 'theirs', recipeId: 'other', day: 'mon', mealSlot: 'lunch', userId: 'partner' },
    { entryId: 'same', recipeId: 'r-dinner', day: 'mon', mealSlot: 'dinner', userId: 'me' },
  ]);
  const res = await mirrorWeekToCookingPlan([slot('2026-10-05', 'lunch'), slot('2026-10-05', 'dinner')], 'en', { store, fetchRecipes: async (ids) => ids.map(recipe), userId: 'me' });
  expect(removed).toEqual(['mine']);
  expect(added).toEqual([{ id: 'r-lunch', day: 'mon', mealSlot: 'lunch' }]);
  expect(store.plannedRecipes.map((e) => e.entryId)).toEqual(['theirs', 'same', 'e-r-lunch-mon']);
  expect(res).toEqual({ added: 1, replaced: 1, skipped: 1 });
});

it('puts two top-up snacks of one day side by side, replacing my own snack once', async () => {
  const { store, added, removed } = fakeStore([{ entryId: 'my-snack', recipeId: 'old', day: 'mon', mealSlot: 'snack', userId: 'me' }]);
  const meals = [slot('2026-10-05', 'snack', 'nuts'), slot('2026-10-05', 'snack', 'hummus')];
  const res = await mirrorWeekToCookingPlan(meals, 'en', { store, fetchRecipes: async (ids) => ids.map(recipe), userId: 'me' });
  expect(removed).toEqual(['my-snack']);
  expect(added).toEqual([
    { id: 'nuts', day: 'mon', mealSlot: 'snack' },
    { id: 'hummus', day: 'mon', mealSlot: 'snack' },
  ]);
  expect(res).toEqual({ added: 2, replaced: 1, skipped: 0 });
});

it('skips a slot whose recipe the library did not return and asks nothing when there is no library slot', async () => {
  const { store, added } = fakeStore();
  const res = await mirrorWeekToCookingPlan([slot('2026-10-05', 'lunch'), slot('2026-10-05', 'dinner')], 'en', { store, fetchRecipes: async () => [recipe('r-lunch')], userId: 'me' });
  expect(added).toHaveLength(1);
  expect(res).toEqual({ added: 1, replaced: 0, skipped: 1 });
  const fetchRecipes = jest.fn(async () => []);
  expect(await mirrorWeekToCookingPlan([{ ...slot('2026-10-05', 'lunch', undefined), source: 'model' }], 'en', { store, fetchRecipes })).toEqual({ added: 0, replaced: 0, skipped: 0 });
  expect(fetchRecipes).not.toHaveBeenCalled();
});
