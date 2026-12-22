/**
 * S18 shopping helpers: essentials derived from checked-off lines in 90 days
 * (≥ 3 times), budget preview math (largest savings first, one swap per line,
 * stops when the list fits, cap 3), no writes, validation.
 */

jest.mock('../../src/services/fxRateService', () => ({ getRate: async (from: string, to: string) => (from === to ? 1 : 0.9) }));
jest.mock('../../src/middlewares/entitlementMiddleware', () => ({
  requireFeature: () => (req: any, res: any, next: any) => (req.user ? next() : res.status(401).json({ success: false })),
}));

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {};
const writes: string[] = [];

function builder(table: string) {
  const rows = () => (tables[table] ??= []);
  const filters: ((r: Row) => boolean)[] = [];
  let limit: number | null = null;
  const run = () => {
    let data = rows().filter((r) => filters.every((f) => f(r)));
    if (limit != null) data = data.slice(0, limit);
    return { data, error: null };
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    limit: (n: number) => ((limit = n), b),
    insert: () => (writes.push(`insert ${table}`), b),
    update: () => (writes.push(`update ${table}`), b),
    delete: () => (writes.push(`delete ${table}`), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));

import express from 'express';
import request from 'supertest';
import { createShoppingRoutes, deriveByDays, deriveEssentials, pickBudgetSwaps, suggestWeeklyBudget } from '../../src/routes/shoppingRoutes';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = new Date('2026-10-07T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

// Prices in minor units per name; quantities are ignored for the test.
const PRICES: Record<string, number> = { 'greek yogurt': 400, kefir: 250, salmon: 1200, 'cod': 700, 'pine nuts': 900, 'sunflower seeds': 300, bread: 200 };
const estimate = jest.fn(async (items: { name: string }[], _c: string, currency: string) => {
  const lines = items.map((i) => ({ name: i.name, lineTotalMinor: PRICES[i.name.toLowerCase()] ?? 500, currency, source: 'catalog' as const, hasPriceData: true }));
  return { totalMinor: lines.reduce((s, l) => s + l.lineTotalMinor, 0), currency, itemCount: items.length, missingPriceCount: 0, lines };
});

function app(auth = true) {
  const a = express();
  a.use(express.json());
  a.use((req: any, _res, next) => {
    if (auth && req.header('x-user')) req.user = { id: req.header('x-user') };
    next();
  });
  a.use('/api/shopping', (req: any, res, next) => (req.user ? next() : res.status(401).json({ success: false })), createShoppingRoutes({ supabase: { from: (t: string) => builder(t) }, estimate, now: () => NOW }));
  return a;
}

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  writes.length = 0;
  estimate.mockClear();
  // Items carry no user_id in the schema; ownership goes through shopping_lists.
  tables.shopping_lists = [
    { id: 'list-me', user_id: ME },
    { id: 'list-other', user_id: 'other' },
  ];
  tables.shopping_list_items = [
    ...[1, 10, 40].map((d) => ({ shopping_list_id: 'list-me', name: 'Milk', is_checked: true, updated_at: daysAgo(d) })),
    ...[2, 20].map((d) => ({ shopping_list_id: 'list-me', name: 'Eggs', is_checked: true, updated_at: daysAgo(d) })),
    ...[3, 30, 95].map((d) => ({ shopping_list_id: 'list-me', name: 'Butter', is_checked: true, updated_at: daysAgo(d) })),
    { shopping_list_id: 'list-me', name: 'Milk', is_checked: false, updated_at: daysAgo(1) },
    { shopping_list_id: 'list-other', name: 'Milk', is_checked: true, updated_at: daysAgo(1) },
  ];
  tables.family_members = [];
  tables.inventory_items = [
    // Eggs were checked off twice and also entered the fridge on two other days → 4 days → essential.
    { user_id: ME, name: 'Eggs', created_at: daysAgo(5) },
    { user_id: ME, name: 'Eggs', created_at: daysAgo(50) },
    // Same-day duplicate as a checked line: counts once.
    { user_id: ME, name: 'Milk', created_at: daysAgo(1) },
    { user_id: 'other', name: 'Caviar', created_at: daysAgo(1) },
  ];
  tables.deleted_inventory_items = [{ user_id: ME, name: 'Oat milk', deleted_at: daysAgo(12) }];
  tables.stock_events = [
    ...[1, 4, 9].map((d) => ({ household_id: ME, kind: 'consume', item_name_snapshot: 'Garlic', created_at: daysAgo(d) })),
    ...[2, 2].map((d) => ({ household_id: ME, kind: 'consume', item_name_snapshot: 'Tomatoes', created_at: daysAgo(d) })), // one day only
    { household_id: ME, kind: 'consume', item_name_snapshot: 'Butter', created_at: daysAgo(6) },
    { household_id: ME, kind: 'consume', item_name_snapshot: 'Butter', created_at: daysAgo(40) },
    { household_id: ME, kind: 'discard', item_name_snapshot: 'Spinach', created_at: daysAgo(1) },
    { household_id: ME, kind: 'discard', item_name_snapshot: 'Spinach', created_at: daysAgo(3) },
    { household_id: 'other', kind: 'consume', item_name_snapshot: 'Caviar', created_at: daysAgo(1) },
  ];
  // Weekly spend (USD base): ~40, 60, 50, 0, 70 → median of spending weeks 55 → ×0.9 EUR = 49.5 → 50.
  tables.daily_user_rollups = [
    { user_id: ME, date: daysAgo(2).slice(0, 10), spend_base: 40 },
    { user_id: ME, date: daysAgo(9).slice(0, 10), spend_base: 60 },
    { user_id: ME, date: daysAgo(16).slice(0, 10), spend_base: 20 },
    { user_id: ME, date: daysAgo(18).slice(0, 10), spend_base: 30 },
    { user_id: ME, date: daysAgo(30).slice(0, 10), spend_base: 70 },
    { user_id: ME, date: daysAgo(80).slice(0, 10), spend_base: 900 }, // outside the eight weeks
    { user_id: 'other', date: daysAgo(2).slice(0, 10), spend_base: 999 },
  ];
  tables.substitution_rules = [
    { from_name: 'greek yogurt', to_name: 'kefir', ratio: 1, active: true },
    { from_name: 'salmon', to_name: 'cod', ratio: 1, active: true },
    { from_name: 'pine nuts', to_name: 'sunflower seeds', ratio: 1.5, active: true },
    { from_name: 'bread', to_name: 'gold bread', ratio: 1, active: false },
  ];
});

describe('essentials', () => {
  it('derives ≥ 3 checked-off lines within 90 days, grouped by name, most bought first', () => {
    const out = deriveEssentials(tables.shopping_list_items.filter((r) => r.is_checked && r.shopping_list_id === 'list-me') as any, NOW);
    expect(out).toEqual([{ name: 'Milk', times: 3 }]); // Butter: one of three is 95 days old; Eggs: twice
  });

  it('GET /essentials answers for the signed-in user only', async () => {
    expect((await request(app()).get('/api/shopping/essentials')).status).toBe(401);
    const res = await request(app()).get('/api/shopping/essentials').set('x-user', ME);
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([{ name: 'Milk', times: 3 }]);
    expect(writes).toEqual([]);
  });
});

describe('habits (8 Oct): derived from what the user did, nothing manual', () => {
  it('deriveByDays counts distinct days per product and keeps those at or above the floor', () => {
    const rows = [
      { name: 'Garlic', at: daysAgo(1) },
      { name: 'garlic ', at: daysAgo(1) }, // same day, same product
      { name: 'Garlic', at: daysAgo(4) },
      { name: 'Lemon', at: daysAgo(2) },
      { name: 'Lemon', at: daysAgo(120) }, // outside the window
    ];
    expect(deriveByDays(rows, NOW, 2)).toEqual([{ name: 'Garlic', times: 2 }]);
  });

  it('suggestWeeklyBudget: median of spending weeks, rounded up to 5, null with fewer than two weeks', () => {
    const d = (n: number, spend: number) => ({ date: daysAgo(n).slice(0, 10), spend });
    expect(suggestWeeklyBudget([d(2, 41), d(9, 62), d(30, 70)], NOW)).toBe(65);
    expect(suggestWeeklyBudget([d(2, 41)], NOW)).toBeNull();
    expect(suggestWeeklyBudget([d(2, 41), d(80, 60)], NOW)).toBeNull();
  });

  it('GET /habits returns essentials (bought ≥ 3 days), favourites (used ≥ 2 days) and a budget suggestion in the asked currency', async () => {
    expect((await request(app()).get('/api/shopping/habits')).status).toBe(401);
    const res = await request(app()).get('/api/shopping/habits?currency=eur').set('x-user', ME);
    expect(res.status).toBe(200);
    expect(res.body.essentials).toEqual([
      { name: 'Eggs', times: 4 },
      { name: 'Milk', times: 3 },
    ]);
    expect(res.body.favourites).toEqual([
      { name: 'Garlic', times: 3 },
      { name: 'Butter', times: 2 },
    ]);
    expect(res.body.weekly_budget_suggestion).toBe(50);
    expect(res.body.currency).toBe('EUR');
    expect(writes).toEqual([]);
  });
});

describe('budget preview', () => {
  it('pickBudgetSwaps: largest saving first, one per line, stops when it fits, cap 3', () => {
    const c = (id: string, from: number, to: number) => ({ item_id: id, from: id, to: `${id}-alt`, from_minor: from, to_minor: to, ratio: 1 });
    const out = pickBudgetSwaps([c('a', 500, 450), c('b', 1200, 700), c('b', 1200, 900), c('c', 300, 400), c('d', 900, 300)], 600);
    expect(out.map((s) => [s.item_id, s.save_minor])).toEqual([[ 'd', 600 ]]);
    const all = pickBudgetSwaps([c('a', 500, 450), c('b', 1200, 700), c('d', 900, 300), c('e', 400, 100)], 100_000);
    expect(all.map((s) => s.item_id)).toEqual(['d', 'b', 'e']);
  });

  it('prices the list, proposes cheaper swaps from the rules and writes nothing', async () => {
    const body = {
      items: [
        { id: 'i1', name: 'Greek yogurt', quantity: 2, unit: 'pieces' },
        { id: 'i2', name: 'Salmon', quantity: 1, unit: 'kg' },
        { id: 'i3', name: 'Bread', quantity: 1, unit: 'pieces' },
      ],
      country: 'LT',
      currency: 'EUR',
      budget: 12,
    };
    const res = await request(app()).post('/api/shopping/budget-preview').set('x-user', ME).send(body);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total_minor: 1800, budget_minor: 1200, over_minor: 600, currency: 'EUR' });
    expect(res.body.swaps).toEqual([
      { item_id: 'i2', from: 'Salmon', to: 'cod', from_minor: 1200, to_minor: 700, ratio: 1, save_minor: 500 },
      { item_id: 'i1', from: 'Greek yogurt', to: 'kefir', from_minor: 400, to_minor: 250, ratio: 1, save_minor: 150 },
    ]);
    expect(res.body.after_minor).toBe(1150);
    expect(writes).toEqual([]);
    // The replacement for pine nuts would be priced at 1.5× the quantity.
    expect(estimate).toHaveBeenCalledTimes(2);
  });

  it('returns no swaps under budget and 400 on a bad body', async () => {
    const ok = await request(app()).post('/api/shopping/budget-preview').set('x-user', ME).send({ items: [{ id: 'i3', name: 'Bread' }], country: 'LT', currency: 'EUR', budget: 50 });
    expect(ok.status).toBe(200);
    expect(ok.body.swaps).toEqual([]);
    expect(ok.body.over_minor).toBe(0);
    const bad = await request(app()).post('/api/shopping/budget-preview').set('x-user', ME).send({ items: [], budget: -1 });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('INVALID_PREVIEW');
  });
});
