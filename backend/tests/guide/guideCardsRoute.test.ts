/**
 * S14: GET /api/guide/cards returns the ranked list for a page, narrows to a
 * widget, validates page and widget, and the context builder fills the new
 * fields (item count, protein, lunch slot) from the user's own rows. No model
 * is ever called here.
 */

const mockGetUserPlan = jest.fn<Promise<string>, unknown[]>(async () => 'premium');
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  ...jest.requireActual('../../src/utils/userTier'),
  getUserPlan: (...args: unknown[]) => mockGetUserPlan(...args),
}));
jest.mock('../../src/middlewares/authMiddleware', () => ({
  authMiddleware: (req: any, res: any, next: any) => {
    const u = req.header('x-user');
    if (!u) return res.status(401).json({ success: false, message: 'unauthorized' });
    req.user = { id: u };
    next();
  },
}));

import express from 'express';
import request from 'supertest';
import { createGuideRoutes } from '../../src/routes/guideRoutes';
import { authMiddleware } from '../../src/middlewares/authMiddleware';
import { proteinTargetFor } from '../../src/guide/context';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
type Row = Record<string, any>;
let tables: Record<string, Row[]> = {};

/** Just enough of the supabase builder for context.ts: filters, head counts, single rows. */
function builder(table: string) {
  let rows = () => tables[table] ?? [];
  let head = false;
  let limit: number | null = null;
  const filters: ((r: Row) => boolean)[] = [];
  const result = () => {
    const data = rows().filter((r) => filters.every((f) => f(r)));
    return { data: head ? null : limit != null ? data.slice(0, limit) : data, count: data.length, error: null };
  };
  const b: any = {
    select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
      head = !!opts?.head;
      return b;
    },
    eq: (k: string, v: any) => (filters.push((r) => r[k] === v), b),
    in: (k: string, vs: any[]) => (filters.push((r) => vs.includes(r[k])), b),
    not: (k: string, _op: string, v: any) => (filters.push((r) => r[k] !== v), b),
    gte: (k: string, v: any) => (filters.push((r) => r[k] >= v), b),
    lt: (k: string, v: any) => (filters.push((r) => r[k] < v), b),
    order: () => b,
    limit: (n: number) => ((limit = n), b),
    maybeSingle: async () => ({ data: result().data?.[0] ?? null, error: null }),
    then: (res: (v: any) => void, rej?: (e: any) => void) => Promise.resolve(result()).then(res, rej),
  };
  void rows;
  return b;
}
const db = { from: (t: string) => builder(t) };

const app = express();
app.use(express.json());
app.use('/api/guide', authMiddleware, createGuideRoutes({ supabase: db as any, now: () => new Date('2026-10-06T14:30:00.000Z') }));
const get = (url: string) => request(app).get(url).set('x-user', ME);

beforeEach(() => {
  mockGetUserPlan.mockResolvedValue('premium');
  tables = {
    guide_dismissals: [],
    inventory_items: [
      { id: 'i1', user_id: ME, name: 'Milk', expiration_date: '2026-10-07' },
      { id: 'i2', user_id: ME, name: 'Feta', expiration_date: '2026-10-08' },
      { id: 'i3', user_id: ME, name: 'Old yoghurt', expiration_date: '2026-10-01' },
      ...Array.from({ length: 20 }, (_, i) => ({ id: `n${i}`, user_id: ME, name: `Item ${i}`, expiration_date: null })),
    ],
    user_nutrition_goal: [{ user_id: ME, kcal_target: 2000, protein_g: 120, weight_kg: 70 }],
    meals: [{ user_id: ME, kcal: 300, protein_g: 10, slot: 'breakfast', eaten_at: '2026-10-06T07:30:00.000Z' }],
    recipe_bookmarks: [],
  };
});

describe('GET /api/guide/cards', () => {
  it('home: ranked list with widget and destination, item count from the head query, protein from meals', async () => {
    // hour=16 → kcal card fires (300 < 40 % of 2000); 13:00+ → protein 10 < 35 % of 120.
    const res = await get('/api/guide/cards?page=home&hour=16&weekday=2&offset=0');
    expect(res.status).toBe(200);
    const types = res.body.data.cards.map((c: any) => c.type);
    expect(types).toEqual(['expiring_recipe', 'dinner_within_kcal', 'past_date_review', 'protein_low', 'inventory_check']);
    const inv = res.body.data.cards.find((c: any) => c.type === 'inventory_check');
    expect(inv).toMatchObject({ widget: 'fridge', destination: 'inventory', params: { count: 23 } });
    expect(res.body.data.cards.find((c: any) => c.type === 'protein_low').params).toEqual({ eaten: 10, target: 120 });
    expect(res.body.data.cards.find((c: any) => c.type === 'expiring_recipe').itemIds).toEqual(['i1', 'i2']);
    for (const c of res.body.data.cards) {
      expect(JSON.stringify(c)).not.toMatch(/kcal_100g|protein_100g/); // no nutrition tables leak into cards
    }
  });

  it('widget narrows to that widget’s cards (≤ 3)', async () => {
    const res = await get('/api/guide/cards?page=home&widget=fridge&hour=16&weekday=2&offset=0');
    expect(res.body.data.cards.map((c: any) => c.type)).toEqual(['expiring_recipe', 'past_date_review', 'inventory_check']);
    const kcal = await get('/api/guide/cards?page=home&widget=kcal&hour=16&weekday=2&offset=0');
    expect(kcal.body.data.cards.map((c: any) => c.type)).toEqual(['dinner_within_kcal', 'protein_low']);
  });

  it('kcal page at noon with no lunch logged → photo_lunch (Premium); Standard does not get it', async () => {
    const res = await get('/api/guide/cards?page=kcal&hour=12&weekday=2&offset=0');
    expect(res.body.data.cards.map((c: any) => c.type)).toEqual(['photo_lunch']);
    tables.meals.push({ user_id: ME, kcal: 500, protein_g: 30, slot: 'lunch', eaten_at: '2026-10-06T12:10:00.000Z' });
    expect((await get('/api/guide/cards?page=kcal&hour=12&weekday=2&offset=0')).body.data.cards).toEqual([]);
    mockGetUserPlan.mockResolvedValue('standard');
    tables.meals.pop();
    expect((await get('/api/guide/cards?page=kcal&hour=12&weekday=2&offset=0')).body.data.cards).toEqual([]);
  });

  it('inventory page never shows inventory_check; dismissed types are gone; page-off empties the list', async () => {
    const inv = await get('/api/guide/cards?page=inventory&hour=16&weekday=2&offset=0');
    expect(inv.body.data.cards.map((c: any) => c.type)).toEqual(['expiring_recipe', 'past_date_review']);
    tables.guide_dismissals.push({ user_id: ME, card_type: 'expiring_recipe', dismissed_at: '2026-10-05T10:00:00.000Z' });
    expect((await get('/api/guide/cards?page=inventory&hour=16&weekday=2&offset=0')).body.data.cards.map((c: any) => c.type)).toEqual(['past_date_review']);
    tables.guide_dismissals.push({ user_id: ME, card_type: 'page_off:inventory', dismissed_at: '2026-10-05T10:00:00.000Z' });
    expect((await get('/api/guide/cards?page=inventory&hour=16&weekday=2&offset=0')).body.data.cards).toEqual([]);
  });

  it('inventory page with a location hint counts only that storage tab; other pages and unknown locations ignore it', async () => {
    tables.inventory_items = [
      { id: 'f1', user_id: ME, name: 'Old milk', location: 'fridge', expiration_date: '2026-10-01' },
      { id: 'z1', user_id: ME, name: 'Old peas', location: 'freezer', expiration_date: '2026-10-02' },
      { id: 'z2', user_id: ME, name: 'Old fish', location: 'freezer', expiration_date: '2026-10-03' },
    ];
    const past = async (url: string) => (await get(url)).body.data.cards.find((c: any) => c.type === 'past_date_review');
    expect(await past('/api/guide/cards?page=inventory&location=fridge&hour=16&weekday=2&offset=0')).toMatchObject({ params: { count: 1, first: 'Old milk' }, itemIds: ['f1'] });
    expect((await past('/api/guide/cards?page=inventory&location=freezer&hour=16&weekday=2&offset=0')).params.count).toBe(2);
    expect((await past('/api/guide/cards?page=inventory&hour=16&weekday=2&offset=0')).params.count).toBe(3);
    expect((await past('/api/guide/cards?page=inventory&location=garage&hour=16&weekday=2&offset=0')).params.count).toBe(3);
    expect((await past('/api/guide/cards?page=home&location=fridge&hour=16&weekday=2&offset=0')).params.count).toBe(3);
  });

  it('validates page and widget; /card still answers with the single best card', async () => {
    expect((await get('/api/guide/cards?page=settings')).status).toBe(400);
    expect((await get('/api/guide/cards?page=home&widget=water')).status).toBe(400);
    expect((await get('/api/guide/cards?page=kcal')).status).toBe(200);
    const one = await get('/api/guide/card?page=home&hour=16&weekday=2&offset=0');
    expect(one.body.data.card).toMatchObject({ type: 'expiring_recipe', widget: 'fridge', destination: 'recipe' });
    expect(await request(app).get('/api/guide/cards?page=home').then((r) => r.status)).toBe(401);
  });
});

describe('proteinTargetFor', () => {
  it('goal macro, else 1.6 g/kg, else 25 % of kcal / 4, else null', () => {
    expect(proteinTargetFor({ protein_g: 130, weight_kg: 70, kcal_target: 2000 })).toBe(130);
    expect(proteinTargetFor({ protein_g: null, weight_kg: '70', kcal_target: 2000 })).toBe(112);
    expect(proteinTargetFor({ protein_g: null, weight_kg: null, kcal_target: 2000 })).toBe(125);
    expect(proteinTargetFor({ protein_g: null, weight_kg: null, kcal_target: null })).toBeNull();
    expect(proteinTargetFor(null)).toBeNull();
  });
});
