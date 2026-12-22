/**
 * /api/meal-plans v2 routes (S21; library week 10 Oct): week creation needs an
 * Idempotency-Key and is replayed on retry, picks every slot from
 * `recipes_core` (photo, recipe id, per-serving database nutrition when the
 * library has it) without a model call, and writes rotation memory; /today
 * picks the slots for the user's civil date; logging a library slot writes
 * meals + meal_items from the row's database values (the fridge is untouched),
 * refusing a dish without them; an older model-written slot is still logged
 * from its ingredient refs.
 */

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {};
let nextId = 1;

function builder(table: string) {
  const rows = () => (tables[table] ??= []);
  let filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  let payload: Row[] = [];
  let patch: Row = {};
  let single = false;
  let maybe = false;
  let limit: number | null = null;
  const run = () => {
    const matched = () => rows().filter((r) => filters.every((f) => f(r)));
    let data: any;
    if (op === 'select') {
      data = matched();
      if (limit != null) data = data.slice(0, limit);
    } else if (op === 'insert' || op === 'upsert') {
      data = payload.map((p) => {
        const row: Row = { id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`, created_at: new Date().toISOString(), ...p };
        rows().push(row);
        return { ...row };
      });
    } else if (op === 'update') {
      data = matched().map((r) => Object.assign(r, patch));
    } else {
      data = matched();
      const keep = rows().filter((r) => !filters.every((f) => f(r)));
      rows().splice(0, rows().length, ...keep);
    }
    if (single || maybe) return { data: data[0] ?? null, error: data[0] || maybe ? null : { code: 'PGRST116' } };
    return { data, error: null };
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    not: (c: string, _op: string, v: unknown) => (filters.push((r) => r[c] != null && r[c] !== v), b),
    lte: (c: string, v: any) => (filters.push((r) => r[c] <= v), b),
    gte: (c: string, v: any) => (filters.push((r) => r[c] >= v), b),
    order: () => b,
    limit: (n: number) => ((limit = n), b),
    single: () => ((single = true), b),
    maybeSingle: () => ((maybe = true), b),
    insert: (p: Row | Row[]) => ((op = 'insert'), (payload = Array.isArray(p) ? p : [p]), b),
    upsert: (p: Row | Row[]) => ((op = 'upsert'), (payload = Array.isArray(p) ? p : [p]), b),
    update: (p: Row) => ((op = 'update'), (patch = p), b),
    delete: () => ((op = 'delete'), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
const db = { from: (t: string) => builder(t) };
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));
jest.mock('../../src/utils/userTier', () => ({ getUserPlan: jest.fn(async () => 'premium') }));
jest.mock('../../src/nutrition/fatsecret', () => ({ getFood: jest.fn(), searchFoods: jest.fn(), findIdForBarcode: jest.fn() }));
jest.mock('../../src/nutrition/config', () => ({ fatsecretConfigured: () => true, fatsecretConfig: () => ({ persistNutrition: false }) }));

import express from 'express';
import request from 'supertest';
import { createMealPlanWeekRoutes, slotsFor } from '../../src/routes/mealPlanWeekRoutes';

const groundItems = jest.fn(async (items: any[]) =>
  items.map((i) => ({ name: i.name, grams: i.grams, kcal: Math.round((155 * i.grams) / 100), protein_g: 13, carbs_g: 1.1, fat_g: 11, confidence: 'high', input_amount: null, input_unit: 'g', conversion_source: null, db_source: i.db_source, db_ref: i.db_ref, inventory_item_id: null })),
);

// 2026-10-07 22:30 UTC = 2026-10-08 01:30 in Kyiv (offset -180), still 2026-10-07 in New York (offset 300).
const NOW = new Date('2026-10-07T22:30:00Z');

/** `n` library rows per slot type; even rows carry database nutrition, odd rows only model numbers. */
function libraryRows(n = 9): Row[] {
  const out: Row[] = [];
  for (const type of ['breakfast', 'lunch', 'dinner']) {
    for (let i = 0; i < n; i++) {
      const db = i % 2 === 0;
      out.push({
        id: `${type}-${i}`.padEnd(36, '0').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5'),
        recipe_key: `lib-${type}-${i}`,
        title: `${type[0].toUpperCase()}${type.slice(1)} ${i}`,
        cuisine: ['italian', 'thai', 'mexican'][i % 3],
        meal_type: type,
        diet_type: 'vegetarian',
        tags: [],
        ingredients: [{ name: 'Eggs', quantity: 4, unit: 'pcs' }, { name: 'Rice', quantity: 300, unit: 'g' }, { name: 'Spinach', quantity: 100, unit: 'g' }],
        image_url: `https://img/${type}-${i}.jpg`,
        prep_time_minutes: 10,
        cook_time_minutes: 15,
        servings: 2,
        kcal_per_serving: db ? 400 + i : 999,
        protein_g_per_serving: db ? 20 : null,
        carbs_g_per_serving: db ? 40 : null,
        fat_g_per_serving: db ? 10 : null,
        nutrition_source: db ? 'db_computed' : 'model',
        core_exclude: false,
        quality_score: 1,
        created_at: '2026-09-01T00:00:00Z',
      });
    }
  }
  return out;
}

function appAs(userId: string | null) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  app.use(
    '/api/meal-plans',
    createMealPlanWeekRoutes({
      supabase: db,
      guards: [],
      groundItems: groundItems as any,
      resolveHouseholdId: async (u: string) => `hh-${u}`,
      now: () => NOW,
    }),
  );
  return app;
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(tables)) delete tables[k];
  nextId = 1;
  tables.inventory_items = [
    { id: 'inv-1', user_id: 'u1', name: 'Eggs' },
    { id: 'inv-2', user_id: 'u1', name: 'Rice' },
  ];
  tables.user_settings = [{ user_id: 'u1', diet_type: 'vegetarian', diet_tags: [], allergies: [], disliked_ingredients: [], language: 'en' }];
  tables.seen_recipes = [{ user_id: 'u1', recipe_key: 'lib-breakfast-0', shown_at: '2026-10-05T12:00:00.000Z', cooked: false }];
  tables.recipes_core = libraryRows();
});

describe('POST /week', () => {
  it('requires an Idempotency-Key', async () => {
    const res = await request(appAs('u1')).post('/api/meal-plans/week').send({}).expect(400);
    expect(res.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('404 NO_INVENTORY with fewer than two items', async () => {
    tables.inventory_items = [{ id: 'inv-1', user_id: 'u1', name: 'Eggs' }];
    const res = await request(appAs('u1')).post('/api/meal-plans/week').set('Idempotency-Key', 'plan-key-0001').send({}).expect(404);
    expect(res.body.code).toBe('NO_INVENTORY');
  });

  it("picks seven days of library recipes from the user's civil date, with photos, recipe ids and database nutrition, remembers them, and replays on retry", async () => {
    const app = appAs('u1');
    const res = await request(app).post('/api/meal-plans/week').set('Idempotency-Key', 'plan-key-0001').send({ offset: -180 }).expect(201);
    const plan = res.body.data.plan;
    expect(plan.start_date).toBe('2026-10-08'); // Kyiv already on the 8th
    expect(plan.end_date).toBe('2026-10-14');
    expect(plan.meals).toHaveLength(21);
    expect(plan.meals.every((m: any) => m.version === 2 && m.source === 'library' && m.recipe_id && m.image_url && m.calories === 0)).toBe(true);
    // No dish twice in a week.
    expect(new Set(plan.meals.map((m: any) => m.recipeKey)).size).toBe(21);
    // Database-nutrition rows rank first: five of nine per type carry it (one breakfast is inside the seen window), so 14 slots show kcal and the rest "—" (never the model's 999).
    const db = plan.meals.filter((m: any) => m.nutrition_source === 'db');
    expect(db).toHaveLength(14);
    expect(db.every((m: any) => m.nutrition.kcal < 999)).toBe(true);
    expect(plan.meals.filter((m: any) => m.nutrition_source === 'unavailable').every((m: any) => m.nutrition === null)).toBe(true);
    // Each slot holds a recipe of its own meal type, and ingredients reference the fridge for one serving.
    expect(plan.meals.filter((m: any) => m.mealType === 'breakfast').every((m: any) => m.recipeTitle.startsWith('Breakfast'))).toBe(true);
    const eggs = plan.meals[0].ingredients.find((i: any) => i.name === 'Eggs');
    expect(eggs).toMatchObject({ inventory_item_id: 'inv-1', quantity: 2, unit: 'pcs' });
    expect(plan.meals[0].ingredients.find((i: any) => i.name === 'Spinach').inventory_item_id).toBeNull();
    // The breakfast seen five days ago is skipped while unseen ones remain.
    expect(plan.meals.some((m: any) => m.recipeKey === 'lib-breakfast-0')).toBe(false);
    // Rotation memory was written for each dish.
    expect(tables.seen_recipes.filter((r) => r.recipe_key.startsWith('lib-') && r.shown_at.startsWith('2026-10-'))).toHaveLength(22);
    // Replay: same key, same body → same plan.
    const again = await request(app).post('/api/meal-plans/week').set('Idempotency-Key', 'plan-key-0001').send({ offset: -180 }).expect(201);
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(again.body.data.plan.id).toBe(plan.id);
    expect(tables.meal_plans).toHaveLength(1);
  });

  it('never plans a dish with an allergen, and 503 RECIPES_UNAVAILABLE when nothing in the library fits; nothing is saved', async () => {
    tables.user_settings[0].allergies = ['egg'];
    const res = await request(appAs('u1')).post('/api/meal-plans/week').set('Idempotency-Key', 'plan-key-0002').send({}).expect(503);
    expect(res.body.code).toBe('RECIPES_UNAVAILABLE');
    expect(tables.meal_plans ?? []).toHaveLength(0);
  });
});

describe('POST /day', () => {
  it('starts a one-day plan when none covers the date, with three library slots, and remembers them', async () => {
    const res = await request(appAs('u1')).post('/api/meal-plans/day').set('Idempotency-Key', 'day-key-0001').send({ date: '2026-10-08' }).expect(201);
    const { plan, date } = res.body.data;
    expect(date).toBe('2026-10-08');
    expect(plan.start_date).toBe('2026-10-08');
    expect(plan.end_date).toBe('2026-10-08');
    expect(plan.meals).toHaveLength(3);
    expect(plan.meals.map((m: any) => m.mealType).sort()).toEqual(['breakfast', 'dinner', 'lunch']);
    expect(plan.meals.every((m: any) => m.date === '2026-10-08' && m.source === 'library' && m.recipe_id)).toBe(true);
    expect(tables.seen_recipes.filter((r) => r.shown_at === '2026-10-08T12:00:00.000Z')).toHaveLength(3);
    // The one-day plan is what /today finds.
    const today = await request(appAs('u1')).get('/api/meal-plans/today?offset=-180').expect(200);
    expect(today.body.data.plan_id).toBe(plan.id);
    expect(today.body.data.slots.lunch.recipeKey).toBe(plan.meals.find((m: any) => m.mealType === 'lunch').recipeKey);
  });

  it("replaces only that date's slots in the plan covering it and keeps the other days", async () => {
    const app = appAs('u1');
    const week = (await request(app).post('/api/meal-plans/week').set('Idempotency-Key', 'plan-key-0001').send({ start_date: '2026-10-05' }).expect(201)).body.data.plan;
    const before = week.meals.filter((m: any) => m.date === '2026-10-07').map((m: any) => m.recipeKey);
    const res = await request(app).post('/api/meal-plans/day').set('Idempotency-Key', 'day-key-0002').send({ date: '2026-10-07' }).expect(200);
    const plan = res.body.data.plan;
    expect(plan.id).toBe(week.id);
    expect(plan.meals).toHaveLength(21);
    const day = plan.meals.filter((m: any) => m.date === '2026-10-07');
    expect(day).toHaveLength(3);
    // Fresh picks: the dishes planned for that day a moment ago are now inside the seen window.
    expect(day.some((m: any) => before.includes(m.recipeKey))).toBe(false);
    expect(plan.meals.filter((m: any) => m.date !== '2026-10-07')).toEqual(week.meals.filter((m: any) => m.date !== '2026-10-07'));
    expect(tables.meal_plans).toHaveLength(1);
  });

  it('404 NO_INVENTORY and no plan row with an empty fridge', async () => {
    tables.inventory_items = [];
    await request(appAs('u1')).post('/api/meal-plans/day').set('Idempotency-Key', 'day-key-0003').send({}).expect(404);
    expect(tables.meal_plans ?? []).toHaveLength(0);
  });
});

describe('GET /today and /week/current', () => {
  async function seedPlan(app: ReturnType<typeof appAs>) {
    const res = await request(app).post('/api/meal-plans/week').set('Idempotency-Key', 'plan-key-0003').send({ start_date: '2026-10-05' }).expect(201);
    return res.body.data.plan;
  }

  it("returns the three slots for the user's civil date and null slots outside the plan", async () => {
    const app = appAs('u1');
    const plan = await seedPlan(app);
    const kyiv = await request(app).get('/api/meal-plans/today?offset=-180').expect(200);
    expect(kyiv.body.data.date).toBe('2026-10-08');
    expect(kyiv.body.data.plan_id).toBe(plan.id);
    expect(kyiv.body.data.slots.breakfast.mealType).toBe('breakfast');
    expect(kyiv.body.data.slots.dinner.image_url).toMatch(/^https:\/\/img\/dinner-/);
    const ny = await request(app).get('/api/meal-plans/today?offset=300').expect(200);
    expect(ny.body.data.date).toBe('2026-10-07');
    expect(ny.body.data.slots.lunch.recipeTitle).toMatch(/^Lunch/);
    const other = await request(appAs('u2')).get('/api/meal-plans/today').expect(200);
    expect(other.body.data.plan_id).toBeNull();
    expect(other.body.data.slots).toEqual({ breakfast: null, lunch: null, dinner: null });
  });

  it('skips legacy (v1) plans and returns the current week with v2 slots only', async () => {
    tables.meal_plans = [{ id: 'legacy', user_id: 'u1', plan_type: 'weekly', start_date: '2026-10-05', end_date: '2026-10-11', meals: [{ date: '2026-10-07', mealType: 'lunch', recipeTitle: 'Old', calories: 500 }], created_at: '2026-10-05T00:00:00Z' }];
    const app = appAs('u1');
    const none = await request(app).get('/api/meal-plans/week/current').expect(200);
    expect(none.body.data.plan).toBeNull();
    const plan = await seedPlan(app);
    const cur = await request(app).get('/api/meal-plans/week/current').expect(200);
    expect(cur.body.data.plan.id).toBe(plan.id);
    expect(cur.body.data.plan.meals).toHaveLength(21);
  });

  it('hands library dishes back with the title in the language the app is reading in, not the one the plan was written in', async () => {
    const app = appAs('u1');
    // Written while the saved setting still said English.
    const plan = await seedPlan(app);
    const kyivEn = await request(app).get('/api/meal-plans/today?offset=-180').expect(200);
    const lunch = kyivEn.body.data.slots.lunch;
    expect(lunch.recipeTitle).toMatch(/^Lunch/);
    tables.recipes_core_translations = [
      { recipe_id: lunch.recipe_id, language_code: 'uk', title: 'Обід українською' },
      { recipe_id: lunch.recipe_id, language_code: 'de', title: 'Mittagessen auf Deutsch' },
    ];

    // `?lang=` wins (the app's own code 'ua' is the DB's 'uk'); dishes without a row keep their title.
    const ua = await request(app).get('/api/meal-plans/today?offset=-180&lang=ua').expect(200);
    expect(ua.body.data.slots.lunch.recipeTitle).toBe('Обід українською');
    expect(ua.body.data.slots.breakfast.recipeTitle).toMatch(/^Breakfast/);
    // Then the saved setting, then the header.
    tables.user_settings[0].language = 'de';
    const de = await request(app).get('/api/meal-plans/today?offset=-180').expect(200);
    expect(de.body.data.slots.lunch.recipeTitle).toBe('Mittagessen auf Deutsch');
    tables.user_settings[0].language = null;
    const header = await request(app).get('/api/meal-plans/today?offset=-180').set('x-app-lang', 'uk').expect(200);
    expect(header.body.data.slots.lunch.recipeTitle).toBe('Обід українською');
    // English reads the stored (English) title back; the week route does the same per meal.
    const en = await request(app).get('/api/meal-plans/week/current?offset=-180&lang=en').expect(200);
    expect(en.body.data.plan.meals.find((m: any) => m.recipe_id === lunch.recipe_id).recipeTitle).toMatch(/^Lunch/);
    const week = await request(app).get('/api/meal-plans/week/current?offset=-180&lang=ua').expect(200);
    expect(week.body.data.plan.id).toBe(plan.id);
    expect(week.body.data.plan.meals.find((m: any) => m.recipe_id === lunch.recipe_id).recipeTitle).toBe('Обід українською');
    // The stored plan itself is untouched.
    expect(tables.meal_plans[0].meals.find((m: any) => m.recipe_id === lunch.recipe_id).recipeTitle).toMatch(/^Lunch/);
  });

  it('a week or day asked for in the app language is written in it, over the saved setting', async () => {
    tables.recipes_core_translations = tables.recipes_core.map((r) => ({ recipe_id: r.id, language_code: 'uk', title: `UA ${r.title}` }));
    const app = appAs('u1');
    const res = await request(app).post('/api/meal-plans/week').set('Idempotency-Key', 'plan-key-0005').send({ start_date: '2026-10-05', lang: 'ua' }).expect(201);
    expect(res.body.data.plan.meals.every((m: any) => m.recipeTitle.startsWith('UA '))).toBe(true);
    // Re-picking one day in another language: that day in the new language, the kept days read in it too.
    tables.recipes_core_translations.push(...tables.recipes_core.map((r) => ({ recipe_id: r.id, language_code: 'de', title: `DE ${r.title}` })));
    const day = await request(app).post('/api/meal-plans/day').set('Idempotency-Key', 'day-key-0005').send({ date: '2026-10-07', lang: 'de' }).expect(200);
    expect(day.body.data.plan.meals.every((m: any) => m.recipeTitle.startsWith('DE '))).toBe(true);
    expect(tables.meal_plans[0].meals.filter((m: any) => m.date !== '2026-10-07').every((m: any) => m.recipeTitle.startsWith('UA '))).toBe(true);
  });

  it('slotsFor takes the first dish per slot on a date', () => {
    const meals: any[] = [
      { date: '2026-10-07', mealType: 'lunch', recipeTitle: 'A', version: 2, ingredients: [] },
      { date: '2026-10-07', mealType: 'lunch', recipeTitle: 'B', version: 2, ingredients: [] },
    ];
    expect(slotsFor(meals, '2026-10-07').lunch?.recipeTitle).toBe('A');
    expect(slotsFor(meals, '2026-10-08').lunch).toBeNull();
  });
});

describe('POST /:id/slots/:slot/log', () => {
  async function seedPlan(app: ReturnType<typeof appAs>) {
    const res = await request(app).post('/api/meal-plans/week').set('Idempotency-Key', 'plan-key-0004').send({ start_date: '2026-10-05' }).expect(201);
    return res.body.data.plan;
  }

  it("writes meals + meal_items from the recipe's per-serving database values × portion, flags the slot and the dish, and replays on retry", async () => {
    const app = appAs('u1');
    const plan = await seedPlan(app);
    const target = plan.meals.find((m: any) => m.date === '2026-10-07' && m.mealType === 'lunch');
    expect(target.nutrition_source).toBe('db');
    const res = await request(app).post(`/api/meal-plans/${plan.id}/slots/lunch/log`).set('Idempotency-Key', 'log-key-00001').send({ date: '2026-10-07', portion: 1.5 }).expect(201);
    const meal = res.body.data.meal;
    expect(meal.slot).toBe('lunch');
    expect(meal.source).toBe('recipe');
    expect(meal.recipe_key).toBe(target.recipeKey);
    expect(meal.household_id).toBe('hh-u1');
    expect(meal.kcal).toBe(Math.round(target.nutrition.kcal * 1.5));
    expect(groundItems).not.toHaveBeenCalled();
    expect(tables.meal_items).toHaveLength(1);
    expect(tables.meal_items[0]).toMatchObject({ input_amount: 1.5, input_unit: 'serving', conversion_source: 'db_serving' });
    expect(res.body.data.plan_meal.logged_meal_id).toBe(meal.id);
    const stored = tables.meal_plans[0].meals.find((m: any) => m.date === '2026-10-07' && m.mealType === 'lunch');
    expect(stored.logged_meal_id).toBe(meal.id);
    expect(tables.seen_recipes.find((r) => r.recipe_key === target.recipeKey && r.shown_at.startsWith('2026-10-07'))?.cooked).toBe(true);
    // The fridge is not touched by logging.
    expect(tables.inventory_items).toHaveLength(2);
    expect(tables.stock_events ?? []).toHaveLength(0);
    const again = await request(app).post(`/api/meal-plans/${plan.id}/slots/lunch/log`).set('Idempotency-Key', 'log-key-00001').send({ date: '2026-10-07', portion: 1.5 }).expect(201);
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(tables.meals).toHaveLength(1);
  });

  it('422 PLAN_SLOT_UNGROUNDED for a library dish whose row has no database nutrition', async () => {
    const app = appAs('u1');
    const plan = await seedPlan(app);
    const target = plan.meals.find((m: any) => m.nutrition_source === 'unavailable');
    const res = await request(app).post(`/api/meal-plans/${plan.id}/slots/${target.mealType}/log`).set('Idempotency-Key', 'log-key-00002').send({ date: target.date }).expect(422);
    expect(res.body.code).toBe('PLAN_SLOT_UNGROUNDED');
    expect(tables.meals ?? []).toHaveLength(0);
  });

  it('an older model-written slot is still logged from its ingredient refs', async () => {
    tables.meal_plans = [
      {
        id: '00000000-0000-4000-8000-00000000aaaa',
        user_id: 'u1',
        plan_type: 'weekly',
        start_date: '2026-10-05',
        end_date: '2026-10-11',
        meals: [{ version: 2, date: '2026-10-07', mealType: 'dinner', recipeKey: 'plan-omelette', recipeTitle: 'Omelette', ingredients: [{ name: 'eggs', name_en: 'eggs', quantity: 120, unit: 'g', category: 'plan', grams: 120, inventory_item_id: null, db_source: 'fatsecret', db_ref: 'fs-eggs' }], cost: 0, prepTime: 10, calories: 0, nutrition: { kcal: 186, protein_g: 15.6, carbs_g: 1.3, fat_g: 13.2 }, nutrition_source: 'db', logged_meal_id: null }],
        created_at: '2026-10-05T00:00:00Z',
      },
    ];
    const app = appAs('u1');
    const res = await request(app).post(`/api/meal-plans/00000000-0000-4000-8000-00000000aaaa/slots/dinner/log`).set('Idempotency-Key', 'log-key-00006').send({ date: '2026-10-07', portion: 1.5 }).expect(201);
    expect(res.body.data.meal.kcal).toBe(279); // 120 g × 1.5 = 180 g eggs
    expect(groundItems.mock.calls[0][0][0]).toMatchObject({ grams: 180, db_source: 'fatsecret', db_ref: 'fs-eggs' });
  });

  it('logs the snack the request names when a day holds two, and marks only that one', async () => {
    const snack = (recipeKey: string, ref: string) => ({ version: 2, date: '2026-10-07', mealType: 'snack', recipeKey, recipeTitle: recipeKey, ingredients: [{ name: 'eggs', name_en: 'eggs', quantity: 100, unit: 'g', category: 'plan', grams: 100, inventory_item_id: null, db_source: 'fatsecret', db_ref: ref }], cost: 0, prepTime: 5, calories: 0, nutrition: { kcal: 155, protein_g: 13, carbs_g: 1.1, fat_g: 11 }, nutrition_source: 'db', logged_meal_id: null });
    tables.meal_plans = [{ id: '00000000-0000-4000-8000-00000000bbbb', user_id: 'u1', plan_type: 'weekly', start_date: '2026-10-05', end_date: '2026-10-11', meals: [snack('snack-a', 'fs-a'), snack('snack-b', 'fs-b')], created_at: '2026-10-05T00:00:00Z' }];
    const app = appAs('u1');
    await request(app).post(`/api/meal-plans/00000000-0000-4000-8000-00000000bbbb/slots/snack/log`).set('Idempotency-Key', 'log-key-00007').send({ date: '2026-10-07', recipe_key: 'snack-b' }).expect(201);
    expect(groundItems.mock.calls[0][0][0]).toMatchObject({ db_ref: 'fs-b' });
    const stored = tables.meal_plans[0].meals as { recipeKey: string; logged_meal_id: string | null }[];
    expect(stored.find((m) => m.recipeKey === 'snack-a')?.logged_meal_id).toBeNull();
    expect(stored.find((m) => m.recipeKey === 'snack-b')?.logged_meal_id).toBeTruthy();
  });

  it("404 for another user's plan, an unknown slot or a date outside the plan", async () => {
    const app = appAs('u1');
    const plan = await seedPlan(app);
    await request(appAs('u2')).post(`/api/meal-plans/${plan.id}/slots/lunch/log`).set('Idempotency-Key', 'log-key-00003').send({}).expect(404);
    await request(app).post(`/api/meal-plans/${plan.id}/slots/dessert/log`).set('Idempotency-Key', 'log-key-00004').send({}).expect(404);
    await request(app).post(`/api/meal-plans/${plan.id}/slots/snack/log`).set('Idempotency-Key', 'log-key-00008').send({}).expect(404);
    await request(app).post(`/api/meal-plans/${plan.id}/slots/lunch/log`).set('Idempotency-Key', 'log-key-00005').send({ date: '2026-11-01' }).expect(404);
  });
});
