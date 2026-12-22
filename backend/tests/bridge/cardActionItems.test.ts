/**
 * A trainer card adds only what the client kept ticked: shopping items, or plan
 * days. Plan slots land where the week screen reads them, and a write that
 * fails is an error rather than an "Added".
 */
const inserted: Array<Record<string, unknown>> = [];
const plans: Array<Record<string, unknown>> = [];
const updates: Array<{ id: unknown; row: Record<string, unknown> }> = [];
const lists: Array<{ ascending: boolean }> = [];
let weekly: Array<Record<string, unknown>> = [];
let library: Record<string, unknown> | null = null;
let itemsError: { message: string } | null = null;

jest.mock('../../src/config/supabase', () => {
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    let pendingUpdate: Record<string, unknown> | null = null;
    const self = () => q;
    for (const m of ['select', 'lte', 'gte', 'limit']) q[m] = jest.fn(self);
    q.order = jest.fn((_c: string, o: { ascending: boolean }) => { if (table === 'shopping_lists') lists.push(o); return q; });
    q.eq = jest.fn((col: string, val: unknown) => {
      if (pendingUpdate && col === 'id') { updates.push({ id: val, row: pendingUpdate }); return Promise.resolve({ error: null }); }
      return q;
    });
    q.update = jest.fn((row: Record<string, unknown>) => { pendingUpdate = row; return q; });
    q.maybeSingle = jest.fn(async () => ({
      data: table === 'shopping_lists' ? { id: 'list-1' } : table === 'recipes_core' ? library : null, error: null,
    }));
    q.then = (ok: (v: unknown) => unknown) => ok({ data: table === 'meal_plans' ? weekly : [], error: null });
    q.insert = jest.fn(async (rows: Array<Record<string, unknown>> | Record<string, unknown>) => {
      if (table === 'shopping_list_items') {
        if (itemsError) return { error: itemsError };
        inserted.push(...(rows as Array<Record<string, unknown>>));
      }
      if (table === 'meal_plans') plans.push(rows as Record<string, unknown>);
      return { error: null };
    });
    return q;
  };
  return { supabase: { from: jest.fn((t: string) => chain(t)) } };
});
jest.mock('../../src/utils/logger.js', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

import { applyCardActionLocally } from '../../src/bridge/cardActions';
import { isPlanMeal } from '../../src/plan/ground';

const body = {
  items: [
    { name: 'Lentils', quantity: 500, unit: 'g' },
    { name: 'Salmon', quantity: 2, unit: 'fillets' },
    { name: 'Greek yoghurt', quantity: 1, unit: 'kg' },
  ],
};

beforeEach(() => {
  inserted.length = 0; plans.length = 0; updates.length = 0; lists.length = 0;
  weekly = []; library = null; itemsError = null;
});

describe('shopping', () => {
  it('adds only the ticked items, keeping their quantity and unit', async () => {
    await applyCardActionLocally('u1', body, 'shopping_items', 'added_to_list', {
      day: null, meal: null, itemName: null, itemNames: ['Lentils', 'salmon'],
    });
    expect(inserted.map((r) => r.name)).toEqual(['Lentils', 'Salmon']);
    expect(inserted[0]).toMatchObject({ quantity: 500, unit: 'g' });
  });

  it('adds every item when no selection is sent', async () => {
    await applyCardActionLocally('u1', body, 'shopping_items', 'added_to_list', null);
    expect(inserted).toHaveLength(3);
  });

  it('adds nothing when every item was unticked', async () => {
    await applyCardActionLocally('u1', body, 'shopping_items', 'added_to_list', {
      day: null, meal: null, itemName: null, itemNames: [],
    });
    expect(inserted).toHaveLength(0);
  });

  it('writes to the newest list, the one the Shopping screen opens on', async () => {
    await applyCardActionLocally('u1', body, 'shopping_items', 'added_to_list', null);
    expect(lists).toEqual([{ ascending: false }]);
  });

  it('fails instead of reporting Added when the insert fails', async () => {
    itemsError = { message: 'denied' };
    await expect(applyCardActionLocally('u1', body, 'shopping_items', 'added_to_list', null)).rejects.toEqual({ message: 'denied' });
  });
});

describe('meal plan', () => {
  it('gives each uncovered day a one-day weekly plan of v2 slots the week screen reads', async () => {
    await applyCardActionLocally('u1', { title: 'High protein week', kcal: 540, protein_g: 32 }, 'meal_plan', 'added_to_plan', {
      day: null, meal: 'dinner', itemName: null, days: ['2026-11-16', '2026-11-18'],
    });
    expect(plans.map((p) => [p.plan_type, p.start_date, p.end_date])).toEqual([
      ['weekly', '2026-11-16', '2026-11-16'], ['weekly', '2026-11-18', '2026-11-18'],
    ]);
    const slot = (plans[0]!.meals as unknown[])[0];
    expect(isPlanMeal(slot)).toBe(true);
    expect(slot).toMatchObject({ mealType: 'dinner', recipeTitle: 'High protein week', nutrition: null, nutrition_source: 'unavailable', calories: 0 });
  });

  it('replaces the unlogged slot in the plan already covering that day', async () => {
    const planned = { version: 2, date: '2026-11-12', mealType: 'lunch', recipeKey: 'old', recipeTitle: 'Old lunch', ingredients: [], logged_meal_id: null };
    const dinner = { ...planned, mealType: 'dinner', recipeKey: 'd', recipeTitle: 'Dinner' };
    weekly = [{ id: 'p1', start_date: '2026-11-10', end_date: '2026-11-16', meals: [planned, dinner] }];
    await applyCardActionLocally('u1', { title: 'Lentil soup' }, 'recipe', 'added_to_plan', {
      day: '2026-11-12', meal: 'lunch', itemName: null,
    });
    expect(plans).toHaveLength(0);
    const meals = updates[0]!.row.meals as Array<{ recipeTitle: string; mealType: string }>;
    expect(updates[0]!.id).toBe('p1');
    expect(meals.map((m) => `${m.mealType}:${m.recipeTitle}`)).toEqual(['lunch:Lentil soup', 'dinner:Dinner']);
  });

  it('takes a library recipe’s database nutrition, never the card’s kcal', async () => {
    library = {
      id: 'r1', recipe_key: 'lentil-soup', title: 'Lentil soup', cuisine: 'mexican', ingredients: ['Lentils'], image_url: 'x.jpg',
      prep_time_minutes: 10, cook_time_minutes: 17, servings: 2, nutrition_source: 'db_computed',
      kcal_per_serving: 410, protein_g_per_serving: 22, carbs_g_per_serving: 50, fat_g_per_serving: 9,
    };
    await applyCardActionLocally('u1', { title: 'Mexican Lentil Taco Soup', holo_recipe_id: 'r1', kcal: 999 }, 'recipe', 'added_to_plan', {
      day: '2026-11-12', meal: 'lunch', itemName: null,
    });
    const slot = (plans[0]!.meals as Array<Record<string, unknown>>)[0]!;
    expect(slot).toMatchObject({ recipeKey: 'lentil-soup', recipe_id: 'r1', source: 'library', prepTime: 27, nutrition_source: 'db' });
    expect((slot.nutrition as { kcal: number }).kcal).toBe(410);
  });
});
