/**
 * Suggested questions answered from the user's own data, every plan.
 *
 * Each case runs from database rows to the answer the chat shows, so a passing
 * test means the data was read, not that some text came back. The critical one
 * is the Shopping chat with three items on the list: "Group my list by store
 * section" must group those three, never ask the user to paste a list, and
 * never show an inventory card.
 */
jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('../../src/config/supabase', () => ({ supabase: { from: jest.fn(() => { throw new Error('use the fake'); }) } }));

import { buyableQuantity, createAppContext, deriveUsuals, missingForMeals, promptAppContext } from '../../src/services/holoAppContext';
import { SUGGESTION_KEYS, parseSuggestionKey, planSuggestion } from '../../src/services/holoSuggestionAnswers';
import { fakeSupabase } from '../helpers/fakeSupabase';

const NOW = () => new Date('2026-10-20T10:00:00.000Z'); // a Tuesday
const U = 'user-1';

const listRow = (id: string, created_at: string, user_id = U) => ({ id, user_id, created_at });
const item = (shopping_list_id: string, name: string, quantity: number | null, unit: string | null, aisle_category: string | null, is_checked = false, extra: Record<string, unknown> = {}) => ({
  id: `${shopping_list_id}-${name}`,
  shopping_list_id,
  name,
  quantity,
  unit,
  aisle_category,
  is_checked,
  created_at: '2026-10-19T08:00:00.000Z',
  updated_at: '2026-10-19T08:00:00.000Z',
  ...extra,
});
const meal = (date: string, mealType: string, recipeTitle: string, ingredients: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) => ({
  version: 2,
  date,
  mealType,
  recipeTitle,
  ingredients,
  ...extra,
});

/** Three open lines on the current list, one ticked off; an older list and someone else's. */
function threeItemTables() {
  return {
    shopping_lists: [listRow('old', '2026-10-01T00:00:00Z'), listRow('l1', '2026-10-19T00:00:00Z'), listRow('theirs', '2026-10-20T00:00:00Z', 'user-2')],
    shopping_list_items: [
      item('l1', 'Milk', 1, 'l', 'dairy_eggs'),
      item('l1', 'Bread', 1, 'pcs', 'grains_bakery'),
      item('l1', 'Apples', 6, 'pcs', 'vegetables_fruits'),
      item('l1', 'Butter', 1, 'pcs', 'dairy_eggs', true),
      item('theirs', 'Caviar', 1, 'pcs', 'meat_fish_protein'),
    ],
  };
}

function ctxFor(tables: Record<string, any[]>, errors: Record<string, unknown> = {}, options: Parameters<typeof createAppContext>[1] = {}) {
  const db = fakeSupabase(tables, errors);
  return { db, ctx: createAppContext(U, options, { supabase: db, now: NOW }) };
}

const answer = async (key: string, ctx: ReturnType<typeof createAppContext>, userPlan: 'free' | 'standard' | 'premium' = 'free') => {
  const plan = await planSuggestion(key, { ctx, userPlan, isPremium: userPlan === 'premium' });
  if (plan?.kind !== 'answer') throw new Error(`expected an answer for ${key}, got ${JSON.stringify(plan)}`);
  return plan.data as any;
};

describe('Shopping chat — "Group my list by store section."', () => {
  it('3 items: groups exactly those three by section with quantities; no inventory card, no paste request', async () => {
    const { ctx } = ctxFor(threeItemTables());
    const data = await answer('shopping.sections', ctx);

    expect(data.holo_answer).toEqual({
      kind: 'list_sections',
      status: 'ok',
      total: 3,
      items: [
        { name: 'Milk', quantity: 1, unit: 'l', section: 'dairy_eggs' },
        { name: 'Bread', quantity: 1, unit: 'pcs', section: 'grains_bakery' },
        { name: 'Apples', quantity: 6, unit: 'pcs', section: 'vegetables_fruits' },
      ],
    });
    expect(data.message_short).toBe(
      'Here are your 3 items by store section.\n\n' +
        '**Vegetables & fruits**\n- Apples · 6\n\n' +
        '**Dairy & eggs**\n- Milk · 1 l\n\n' +
        '**Grains & bakery**\n- Bread · 1'
    );
    expect(data.message_short).not.toMatch(/paste|don't see|do not see|inventory/i);
    expect(data.mode).toBe('inventory_help');
    expect(data.cards).toEqual([]);
    expect(data.actions).toEqual([{ type: 'open_screen', label: 'Shopping list', params: { screen: 'shopping' } }]);
  });

  it('reads the list the client has open, and only when this user owns it', async () => {
    const tables = threeItemTables();
    tables.shopping_list_items.push(item('old', 'Flour', 1, 'kg', 'baking'));

    const open = await answer('shopping.sections', ctxFor(tables, {}, { shoppingListId: 'old' }).ctx);
    expect(open.holo_answer.items.map((i: any) => i.name)).toEqual(['Flour']);

    // Someone else's list id falls back to this user's newest list.
    const foreign = await answer('shopping.sections', ctxFor(tables, {}, { shoppingListId: 'theirs' }).ctx);
    expect(foreign.holo_answer.items.map((i: any) => i.name)).toEqual(['Milk', 'Bread', 'Apples']);
    expect(JSON.stringify(foreign)).not.toContain('Caviar');
  });

  it('every list read is scoped to the user', async () => {
    const { db, ctx } = ctxFor(threeItemTables());
    await answer('shopping.sections', ctx);
    for (const read of db.reads.filter((r) => r.table === 'shopping_lists')) {
      expect(read.filters).toContainEqual(['eq', 'user_id', U]);
    }
  });

  it('empty list: says it is empty; everything ticked off: says so', async () => {
    const none = await answer('shopping.sections', ctxFor({ shopping_lists: [], shopping_list_items: [] }).ctx);
    expect(none.holo_answer).toEqual({ kind: 'list_sections', status: 'empty', bought: 0 });
    expect(none.message_short).toBe('Your shopping list is empty, so there is nothing to group yet.');

    const tables = threeItemTables();
    tables.shopping_list_items = tables.shopping_list_items.map((i) => ({ ...i, is_checked: true }));
    const bought = await answer('shopping.sections', ctxFor(tables).ctx);
    expect(bought.holo_answer).toEqual({ kind: 'list_sections', status: 'empty', bought: 4 });
  });

  it('a failed read is reported as a failure, never as an empty list', async () => {
    for (const failing of ['shopping_lists', 'shopping_list_items']) {
      const data = await answer('shopping.sections', ctxFor(threeItemTables(), { [failing]: { message: 'timeout' } }).ctx);
      expect(data.holo_answer).toEqual({ kind: 'list_sections', status: 'unavailable' });
      expect(data.message_short).toMatch(/could not open your shopping list/);
      expect(data.message_short).not.toMatch(/empty/i);
    }
  });
});

describe('meal plan questions', () => {
  const PLAN_TABLES = () => ({
    ...threeItemTables(),
    inventory_items: [
      { id: 'inv-eggs', user_id: U, name: 'Eggs', quantity: 6, unit: 'pcs' },
      { id: 'inv-yog', user_id: U, name: 'Yogurt', quantity: 0.5, unit: 'pcs' },
    ],
    meal_plans: [
      {
        id: 'p1',
        user_id: U,
        plan_type: 'weekly',
        start_date: '2026-10-19',
        end_date: '2026-10-25',
        created_at: '2026-10-19T07:00:00Z',
        meals: [
          meal('2026-10-19', 'dinner', 'Yesterday stew', [{ name: 'Beef', quantity: 500, unit: 'g' }]),
          meal('2026-10-20', 'dinner', 'Pad thai', [
            { name: 'Rice noodles', quantity: 200, unit: 'g' },
            { name: 'Eggs', quantity: 2, unit: 'pcs' },
            { name: 'Milk', quantity: 100, unit: 'ml' },
            { name: 'Salt', quantity: null, unit: null },
          ]),
          meal('2026-10-21', 'lunch', 'Noodle soup', [
            { name: 'Rice noodles', quantity: 100, unit: 'g' },
            { name: 'Carrots', quantity: 300, unit: 'g' },
          ]),
          meal('2026-10-22', 'breakfast', 'Logged oats', [{ name: 'Oats', quantity: 80, unit: 'g' }], { logged_meal_id: 'm9' }),
        ],
      },
    ],
  });

  it('"What am I missing for this week\'s meals?": the rest of the week minus fridge and list, merged, as a card to confirm', async () => {
    const data = await answer('shopping.missing', ctxFor(PLAN_TABLES()).ctx);
    expect(data.holo_answer).toMatchObject({ kind: 'missing_week', status: 'ok', total: 2, meal_count: 2, on_list: 1 });
    expect(data.holo_answer.items).toEqual([
      { name: 'Rice noodles', quantity: 300, unit: 'g' },
      { name: 'Carrots', quantity: 300, unit: 'g' },
    ]);
    // Nothing is written: the card is a proposal the user taps.
    expect(data.mode).toBe('shopping_list');
    expect(data.cards).toEqual([
      { type: 'shopping_list', title: '', groups: [{ group: '', items: [{ name: 'Rice noodles', qty: '300 g' }, { name: 'Carrots', qty: '300 g' }] }] },
    ]);
    // The meal-plan topic's "What do I need to buy for the plan?" is the same answer.
    expect((await answer('meal_plan.shop', ctxFor(PLAN_TABLES()).ctx)).holo_answer).toEqual(data.holo_answer);
  });

  it('no plan: says so and offers to plan the week, never an empty card', async () => {
    const tables = { ...PLAN_TABLES(), meal_plans: [] };
    const data = await answer('shopping.missing', ctxFor(tables).ctx);
    expect(data.holo_answer).toEqual({ kind: 'missing_week', status: 'no_plan' });
    expect(data.cards).toEqual([]);
    expect(data.actions[0]).toEqual({ type: 'ask', label: 'Plan my meals for this week.', params: { suggestion: 'shopping.plan_week' } });
  });

  it('tonight: what the planned dinner still needs; no dinner offers cooking from the fridge', async () => {
    const data = await answer('shopping.tonight', ctxFor(PLAN_TABLES()).ctx);
    expect(data.holo_answer).toMatchObject({ kind: 'missing_tonight', status: 'ok', title: 'Pad thai', total: 1, on_list: 1 });
    expect(data.holo_answer.items).toEqual([{ name: 'Rice noodles', quantity: 200, unit: 'g' }]);

    const tables = PLAN_TABLES();
    tables.meal_plans[0].meals = tables.meal_plans[0].meals.filter((m: any) => m.date !== '2026-10-20');
    const none = await answer('shopping.tonight', ctxFor(tables).ctx);
    expect(none.holo_answer).toEqual({ kind: 'missing_tonight', status: 'no_dinner' });
    expect(none.actions[0].params).toEqual({ suggestion: 'fridge.cook_tonight' });
  });

  it('a library dinner is answered in the app language, title and lines, and still matched on its English', async () => {
    const tables: Record<string, any[]> = {
      ...PLAN_TABLES(),
      meal_plans: [
        {
          ...PLAN_TABLES().meal_plans[0],
          meals: [
            meal('2026-10-20', 'dinner', 'Japanese Eggplant Tofu Bowl', [
              { name: 'Eggplant, cubes', name_en: 'Eggplant, cubes', quantity: 300, unit: 'g' },
              { name: 'Firm tofu', name_en: 'Firm tofu', quantity: 150, unit: 'g' },
              { name: 'Eggs', name_en: 'Eggs', quantity: 1, unit: 'pcs' },
            ], { source: 'library', recipe_id: 'r1' }),
          ],
        },
      ],
      recipes_core: [{ id: 'r1', ingredients: [{ name: 'Eggplant, cubes - 900 g' }, { name: 'Firm tofu' }, { name: 'Eggs' }] }],
      recipes_core_translations: [
        { recipe_id: 'r1', language_code: 'uk', title: 'Японська миска з баклажанами і тофу', ingredients: [{ name: 'Баклажан, кубиками' }, { name: 'Твердий тофу' }, { name: 'Яйця' }] },
        { recipe_id: 'r1', language_code: 'de', title: 'Japanische Auberginen-Tofu-Bowl', ingredients: [{ name: 'Aubergine, Würfel' }, { name: 'Fester Tofu' }, { name: 'Eier' }] },
      ],
    };

    const ua = await answer('shopping.tonight', ctxFor(tables, {}, { language: 'ua' }).ctx);
    expect(ua.holo_answer).toMatchObject({ kind: 'missing_tonight', status: 'ok', title: 'Японська миска з баклажанами і тофу', total: 2 });
    // Eggs are in the fridge under their English name: matching still reads the English.
    expect(ua.holo_answer.items).toEqual([
      { name: 'Баклажан, кубиками', quantity: 300, unit: 'g' },
      { name: 'Твердий тофу', quantity: 150, unit: 'g' },
    ]);
    expect(ua.cards[0].groups[0].items).toEqual([{ name: 'Баклажан, кубиками', qty: '300 g' }, { name: 'Твердий тофу', qty: '150 g' }]);

    const de = await answer('meal_plan.week', ctxFor(tables, {}, { language: 'de' }).ctx);
    expect(de.holo_answer.meals).toEqual([{ date: '2026-10-20', slot: 'dinner', title: 'Japanische Auberginen-Tofu-Bowl' }]);

    // English reads nothing extra; a failed translation read keeps the stored words.
    const en = ctxFor(tables, {}, { language: 'en' });
    expect((await answer('shopping.tonight', en.ctx)).holo_answer.title).toBe('Japanese Eggplant Tofu Bowl');
    expect(en.db.reads.some((r) => r.table === 'recipes_core_translations')).toBe(false);
    const failed = await answer('shopping.tonight', ctxFor(tables, { recipes_core_translations: { message: 'boom' } }, { language: 'ua' }).ctx);
    expect(failed.holo_answer).toMatchObject({ status: 'ok', title: 'Japanese Eggplant Tofu Bowl' });
    expect(failed.holo_answer.items.map((i: any) => i.name)).toEqual(['Eggplant, cubes', 'Firm tofu']);
  });

  it('"What\'s planned this week?" lists from today, in day and slot order', async () => {
    const data = await answer('meal_plan.week', ctxFor(PLAN_TABLES()).ctx);
    expect(data.holo_answer.meals).toEqual([
      { date: '2026-10-20', slot: 'dinner', title: 'Pad thai' },
      { date: '2026-10-21', slot: 'lunch', title: 'Noodle soup' },
      { date: '2026-10-22', slot: 'breakfast', title: 'Logged oats' },
    ]);
  });

  it('a plan that cannot be read is not "no plan"', async () => {
    const data = await answer('meal_plan.week', ctxFor(PLAN_TABLES(), { meal_plans: { message: 'boom' } }).ctx);
    expect(data.holo_answer).toEqual({ kind: 'plan_week', status: 'unavailable' });
    const missing = await answer('shopping.missing', ctxFor(PLAN_TABLES(), { inventory_items: { message: 'boom' } }).ctx);
    expect(missing.holo_answer).toEqual({ kind: 'missing_week', status: 'unavailable' });
  });

  it('"What am I running low on?": the fridge rule, items already listed marked, the rest proposed', async () => {
    const tables = PLAN_TABLES();
    tables.inventory_items.push({ id: 'inv-milk', user_id: U, name: 'Milk', quantity: 0.2, unit: 'l' });
    const data = await answer('fridge.low_on', ctxFor(tables).ctx);
    expect(data.holo_answer.items).toEqual([
      { name: 'Milk', quantity: 0.2, unit: 'l', on_list: true },
      { name: 'Yogurt', quantity: 0.5, unit: 'pcs', on_list: false },
    ]);
    expect(data.cards[0].groups[0].items).toEqual([{ name: 'Yogurt' }]);
    expect((await answer('fridge.low_on', ctxFor({ ...tables, inventory_items: [] }).ctx)).holo_answer.status).toBe('empty_fridge');
    expect((await answer('fridge.low_on', ctxFor(tables, { inventory_items: { message: 'x' } }).ctx)).holo_answer.status).toBe('unavailable');
  });
});

describe('"How many calories do I have left today?"', () => {
  const tables = (meals: Array<Record<string, unknown>>, goal: Record<string, unknown> | null = { user_id: U, kcal_target: 2100, protein_g: 120 }) => ({
    user_nutrition_goal: goal ? [goal] : [],
    meals: meals.map((m, i) => ({ id: `m${i}`, user_id: U, ...m })),
  });

  it('counts today on the user’s own calendar day', async () => {
    // Kyiv (UTC+3): 22:30 UTC on the 19th is already the 20th there.
    const data = await answer(
      'dieting.left',
      ctxFor(tables([
        { eaten_at: '2026-10-19T22:30:00.000Z', kcal: 400, protein_g: 20 },
        { eaten_at: '2026-10-20T09:00:00.000Z', kcal: 650, protein_g: 35 },
        { eaten_at: '2026-10-19T12:00:00.000Z', kcal: 900, protein_g: 50 },
      ]), {}, { tzOffsetMinutes: -180 }).ctx
    );
    expect(data.holo_answer).toEqual({
      kind: 'kcal_left',
      status: 'ok',
      nutrition: { target: 2100, eaten: 1050, remaining: 1050, over: 0, protein_eaten: 55, protein_target: 120, meals: 2 },
    });
  });

  it('nothing logged yet is the whole goal, not "unknown"', async () => {
    const data = await answer('dieting.left', ctxFor(tables([])).ctx);
    expect(data.holo_answer.status).toBe('none_logged');
    expect(data.holo_answer.nutrition.remaining).toBe(2100);
  });

  it('over, no goal, unreadable', async () => {
    expect((await answer('dieting.left', ctxFor(tables([{ eaten_at: '2026-10-20T08:00:00.000Z', kcal: 2300, protein_g: 0 }])).ctx)).holo_answer).toMatchObject({ status: 'over', nutrition: { over: 200 } });
    expect((await answer('dieting.left', ctxFor(tables([], null)).ctx)).holo_answer).toEqual({ kind: 'kcal_left', status: 'no_goal' });
    expect((await answer('dieting.left', ctxFor(tables([]), { meals: { message: 'x' } }).ctx)).holo_answer).toEqual({ kind: 'kcal_left', status: 'unavailable' });
  });
});

describe('"What do I usually buy?" from past lists', () => {
  const ticked = (list: string, name: string, day: string) => item(list, name, 1, 'l', 'dairy_eggs', true, { updated_at: `${day}T10:00:00.000Z` });

  it('free plan: locked, nothing read', async () => {
    const { db, ctx } = ctxFor({});
    expect((await answer('shopping.usual', ctx, 'free')).holo_answer).toEqual({ kind: 'usuals', status: 'locked' });
    expect(db.reads).toHaveLength(0);
  });

  it('bought on two or more days: a usual; flagged when already on the list, the rest proposed', async () => {
    const tables = threeItemTables();
    tables.shopping_list_items.push(
      ticked('old', 'Milk', '2026-10-06'),
      ticked('old', 'Milk', '2026-10-13'),
      ticked('old', 'Oat milk', '2026-10-05'),
      ticked('old', 'Oat milk', '2026-10-12'),
      ticked('old', 'Kefir', '2026-10-12'),
    );
    const data = await answer('shopping.usual', ctxFor(tables).ctx, 'standard');
    expect(data.holo_answer.status).toBe('ok');
    const names = data.holo_answer.items.map((i: any) => [i.name, i.on_list]);
    expect(names).toEqual(expect.arrayContaining([['Milk', true], ['Oat milk', false]]));
    expect(names.map((n: any) => n[0])).not.toContain('Kefir');
    expect(data.cards[0].groups[0].items.map((i: any) => i.name)).toEqual(['Oat milk']);
  });

  it('too little history says so; unreadable history is not "too little"', async () => {
    expect((await answer('shopping.usual', ctxFor(threeItemTables()).ctx, 'premium')).holo_answer).toEqual({ kind: 'usuals', status: 'too_little' });
    expect((await answer('shopping.usual', ctxFor(threeItemTables(), { shopping_lists: { message: 'x' } }).ctx, 'premium')).holo_answer).toEqual({ kind: 'usuals', status: 'unavailable' });
  });

  it('deriveUsuals drops a product overdue by more than its cadence', () => {
    const lines = [
      { name: 'Milk', quantity: 1, unit: 'l', is_checked: true, updated_at: '2026-07-01T10:00:00Z' },
      { name: 'Milk', quantity: 1, unit: 'l', is_checked: true, updated_at: '2026-07-08T10:00:00Z' },
    ];
    expect(deriveUsuals(lines, '2026-07-10')).toHaveLength(1);
    expect(deriveUsuals(lines, '2026-10-20')).toHaveLength(0);
  });
});

describe('routing of the other suggested questions', () => {
  const plan = (key: string, isPremium = false) => planSuggestion(key, { ctx: createAppContext(U, {}, { supabase: fakeSupabase({}), now: NOW }), userPlan: isPremium ? 'premium' : 'free', isPremium });

  it('use-first and waste go to the expiring list, cook tonight to the fridge recipes on free, plan-my-week to the planner', async () => {
    expect(await plan('fridge.use_first')).toEqual({ kind: 'intent', intentKey: 'show_expiring' });
    expect(await plan('budget.waste')).toEqual({ kind: 'intent', intentKey: 'show_expiring' });
    expect(await plan('fridge.cook_tonight')).toEqual({ kind: 'intent', intentKey: 'suggest_from_inventory' });
    expect(await plan('fridge.cook_tonight', true)).toBeNull();
    expect(await plan('shopping.plan_week')).toEqual({ kind: 'week_plan' });
  });

  it('advice questions go to the model with the app data in its prompt', async () => {
    for (const key of ['dieting.fits', 'budget.cheapest', 'family.kids', 'activity.walk', 'meal_plan.swap']) {
      expect(await plan(key, true)).toBeNull();
    }
  });

  it('only known keys are accepted from the client', () => {
    expect(parseSuggestionKey(' shopping.sections ')).toBe('shopping.sections');
    expect(parseSuggestionKey('shopping.drop_table')).toBeNull();
    expect(parseSuggestionKey({ key: 'x' })).toBeNull();
    expect(SUGGESTION_KEYS.size).toBe(30);
  });
});

describe('promptAppContext: the compact block the model reads', () => {
  it('open lines with sections, the plan around today, what it still needs; statuses, not silence', async () => {
    const tables = {
      ...threeItemTables(),
      inventory_items: [{ id: 'inv-eggs', user_id: U, name: 'Eggs', quantity: 6, unit: 'pcs' }],
      meal_plans: [{
        id: 'p1', user_id: U, plan_type: 'weekly', start_date: '2026-10-19', end_date: '2026-10-25', created_at: '2026-10-19T07:00:00Z',
        meals: [
          meal('2026-10-20', 'dinner', 'Pad thai', [{ name: 'Rice noodles', quantity: 200, unit: 'g' }, { name: 'Eggs', quantity: 2, unit: 'pcs' }]),
          meal('2026-10-23', 'lunch', 'Salad', [{ name: 'Lettuce', quantity: 1, unit: 'pcs' }]),
        ],
      }],
    };
    const block = await promptAppContext(ctxFor(tables).ctx);
    expect(block).toEqual({
      today: '2026-10-20 (Tue)',
      shopping_list: { open: ['Milk (1 l) [dairy_eggs]', 'Bread (1 pcs) [grains_bakery]', 'Apples (6 pcs) [vegetables_fruits]'], bought: 1 },
      meal_plan: {
        today: ['dinner: Pad thai'],
        tomorrow: [],
        later: ['Fri lunch: Salad'],
        missing_this_week: ['Rice noodles (200 g)', 'Lettuce (1 pcs)'],
        missing_tonight: ['Rice noodles'],
      },
    });

    const failed = await promptAppContext(ctxFor(tables, { shopping_list_items: { message: 'x' }, meal_plans: { message: 'x' } }).ctx);
    expect(failed.shopping_list).toEqual({ status: 'unavailable' });
    expect(failed.meal_plan).toEqual({ status: 'unavailable' });
  });

  it('missingForMeals never sends water or salt to the shop', () => {
    const meals = [{ date: '2026-10-20', slot: 'dinner' as const, title: 'Pasta', logged: false, ingredients: [
      { name: 'Water', nameEn: '', quantity: 2, unit: 'l', inventoryItemId: null },
      { name: 'Salt', nameEn: '', quantity: null, unit: null, inventoryItemId: null },
      { name: 'Bell pepper', nameEn: '', quantity: 1, unit: 'pcs', inventoryItemId: null },
    ] }];
    expect(missingForMeals(meals, [], []).missing.map((m) => m.name)).toEqual(['Bell pepper']);
  });

  it('a per-serving share is rounded up to an amount you can buy, never down', () => {
    expect(buyableQuantity(3.33, 'g')).toBe(4);
    expect(buyableQuantity(4, 'g')).toBe(4);
    expect(buyableQuantity(41.2, 'g')).toBe(45);
    expect(buyableQuantity(333.33, 'ml')).toBe(340);
    expect(buyableQuantity(1234, 'g')).toBe(1250);
    expect(buyableQuantity(0.25, 'kg')).toBe(0.25);
    expect(buyableQuantity(0.333, 'l')).toBe(0.34);
    expect(buyableQuantity(0.33, 'cup')).toBe(0.5);
    expect(buyableQuantity(0.67, 'tsp')).toBe(0.75);
    expect(buyableQuantity(0.5, 'pcs')).toBe(1);
    expect(buyableQuantity(0.33, 'large')).toBe(1);
    expect(buyableQuantity(2, null)).toBe(2);

    const line = (name: string, quantity: number, unit: string) => ({ name, nameEn: name, quantity, unit, inventoryItemId: null });
    const meals = [
      { date: '2026-10-20', slot: 'dinner' as const, title: 'Bowl', logged: false, ingredients: [line('Ginger, grated', 3.33, 'g'), line('Eggs', 0.33, 'large')] },
      { date: '2026-10-21', slot: 'dinner' as const, title: 'Stir fry', logged: false, ingredients: [line('Ginger, grated', 3.33, 'g'), line('Eggs', 0.33, 'large')] },
    ];
    expect(missingForMeals(meals, [], []).missing).toEqual([
      { name: 'Ginger, grated', quantity: 7, unit: 'g' },
      { name: 'Eggs', quantity: 1, unit: 'large' },
    ]);
  });
});
