/**
 * The Chef's Table: the collection for everyone, a dish for Premium only,
 * nutrition from USDA rows, the budget from the country's price book.
 */

jest.mock('../../src/middlewares/authMiddleware', () => ({
  authMiddleware: (req: any, res: any, next: any) => {
    const u = req.header('x-user');
    if (!u) return res.status(401).json({ success: false });
    req.user = { id: u };
    next();
  },
}));

jest.mock('../../src/config/supabase', () => ({ supabase: {} }));
jest.mock('../../src/utils/userTier', () => ({ getUserPlan: async () => 'free' }));

import express from 'express';
import request from 'supertest';
import { chefsTableRoutes } from '../../src/routes/chefsTableRoutes';
import { budgetOf, CHEFS_TABLE, findDish } from '../../src/recipes/chefsTable';

const prices = [
  { product_key: 'duck', unit_type: 'kg', price_minor: 920, currency_code: 'EUR', country_code: 'DE' },
  { product_key: 'milk', unit_type: 'liter', price_minor: 137, currency_code: 'EUR', country_code: 'DE' },
  { product_key: 'thyme', unit_type: 'piece', price_minor: 184, currency_code: 'EUR', country_code: 'DE' },
];
const supabase = {
  from: () => {
    const f: Record<string, unknown> = {};
    const b: any = {
      select: () => b,
      eq: (c: string, v: unknown) => ((f[c] = v), b),
      in: (_c: string, vs: string[]) => Promise.resolve({ data: prices.filter((p) => p.country_code === f.country_code && vs.includes(p.product_key)), error: null }),
    };
    return b;
  },
};
const app = (plan: string) => {
  const a = express();
  a.use('/api/recipes/chefs-table', chefsTableRoutes({ supabase, getUserPlan: async () => plan }));
  return a;
};

it('holds twelve dishes, each with parts, plating, a photo and USDA nutrition for every line', () => {
  expect(CHEFS_TABLE.dishes).toHaveLength(12);
  for (const d of CHEFS_TABLE.dishes) {
    expect(d.parts.length).toBeGreaterThan(0);
    expect(d.plating.length).toBeGreaterThan(0);
    expect(d.nutrition.counted).toBe(d.ingredients.length);
    expect(d.nutrition.kcal).toBeGreaterThan(0);
    for (const i of d.ingredients) expect(i.usda.length).toBeGreaterThan(3);
    for (const s of d.parts.flatMap((p) => p.steps)) {
      expect(s.ua.length).toBeGreaterThan(0);
      expect(s.en).not.toMatch(/!/);
    }
  }
});

it('lists the collection for every plan, without steps', async () => {
  const r = await request(app('free')).get('/api/recipes/chefs-table?lang=ua').set('x-user', 'u1');
  expect(r.status).toBe(200);
  expect(r.body.data.dishes).toHaveLength(12);
  expect(r.body.data.dishes[0].title).toBe('Качина грудка, вишневий жу');
  expect(r.body.data.dishes[0].parts).toBe(3);
  expect(JSON.stringify(r.body.data)).not.toMatch(/steps/);
});

it('opens a dish to Premium only, with the budget for the country', async () => {
  const locked = await request(app('standard')).get('/api/recipes/chefs-table/duck-cherry').set('x-user', 'u1');
  expect(locked.status).toBe(403);
  expect(locked.body.code).toBe('PREMIUM_REQUIRED');
  expect(locked.body.data.photo).toBe('duck-cherry');

  const open = await request(app('premium')).get('/api/recipes/chefs-table/duck-cherry?country=DE').set('x-user', 'u1');
  expect(open.status).toBe(200);
  expect(open.body.data.parts.map((p: { id: string }) => p.id)).toEqual(['base', 'garnish', 'sauce']);
  expect(open.body.data.safety.source.url).toMatch(/foodsafety\.gov/);
  // 400 g duck at 9.20/kg + 150 ml milk at 1.37/l + one bunch of thyme at 1.84.
  expect(open.body.data.budget).toMatchObject({ currency: 'EUR', shop_minor: Math.round(368 + 20.55 + 184), priced: 3, of: 9 });
  expect(open.body.data.budget.per_serving_minor).toBe(Math.round(Math.round(368 + 20.55 + 184) / 2));
});

it('says no budget without a country, and 404 for an unknown dish', async () => {
  const r = await request(app('premium')).get('/api/recipes/chefs-table/beef-bordelaise').set('x-user', 'u1');
  expect(r.body.data.budget).toBeNull();
  expect((await request(app('premium')).get('/api/recipes/chefs-table/nope').set('x-user', 'u1')).status).toBe(404);
  expect(budgetOf(findDish('beef-bordelaise')!, [], 'DE')).toBeNull();
});
