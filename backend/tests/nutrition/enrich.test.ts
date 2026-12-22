/**
 * nutrition/enrich.ts — empty fridge nutrition is filled from the databases,
 * then (Premium, AI allowed, budget left) from the model's names and figure;
 * nothing a row already holds is ever replaced.
 */

import express from 'express';
import request from 'supertest';
import { enrichHandler } from '../../src/routes/inventoryRoutes';
import {
  buildModelPrompt,
  enrichInventoryItems,
  matchProblem,
  plausibleModelValues,
  UNAVAILABLE_RETRY_DAYS,
  type EnrichDeps,
} from '../../src/nutrition/enrich';
import type { GroundOutcome, GroundRequest, GroundedFood } from '../../src/nutrition/types';

type Row = Record<string, any>;

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-10-20T10:00:00Z');
let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

function item(name: string, extra: Row = {}): Row {
  return {
    id: uuid(),
    user_id: ME,
    name,
    calories_per_100g: null,
    protein_per_100g: null,
    carbs_per_100g: null,
    fat_per_100g: null,
    nutrition_source: null,
    nutrition_ref: null,
    nutrition_checked_at: null,
    nutrition_flags: [],
    ...extra,
  };
}

function fakeDb(rows: Row[]) {
  const writes: Row[] = [];
  return {
    rows,
    writes,
    from() {
      const filters: ((r: Row) => boolean)[] = [];
      let patch: Row | null = null;
      const run = () => {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (patch) {
          for (const r of hit) Object.assign(r, patch);
          writes.push(...hit.map((r) => ({ id: r.id, ...patch })));
        }
        return { data: hit.map((r) => ({ ...r })), error: null };
      };
      const b: any = {
        select: () => b,
        update: (p: Row) => ((patch = p), b),
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
        in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
        is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        then: (resolve: any, reject: any) => Promise.resolve(run()).then(resolve, reject),
      };
      return b;
    },
  };
}

function food(name: string, kcal: number, p: number, c: number, f: number, source: GroundedFood['db_source'] = 'catalog'): GroundedFood {
  return { db_source: source, db_ref: name.replace(/\s+/g, '_'), name, brand: null, kcal_100g: kcal, protein_100g: p, carbs_100g: c, fat_100g: f, serving_g: null, serving_label: null, barcode: null };
}

/** A database that knows exactly these names. */
function groundFrom(known: Record<string, GroundedFood>, misses: Partial<Record<string, GroundOutcome>> = {}) {
  const asked: string[] = [];
  const fn = async (req: GroundRequest): Promise<GroundOutcome> => {
    const name = (req.name ?? '').toLowerCase();
    asked.push(name);
    if (known[name]) return { status: 'matched', food: known[name], via: 'catalog' };
    return misses[name] ?? { status: 'unmatched', reason: 'no_match' };
  };
  return { fn, asked };
}

function modelAnswer(items: Row[]) {
  const calls: Row[] = [];
  const ai = (async (_task: string, payload: Row) => {
    calls.push(payload);
    return { data: { items }, text: '', model: 'test', provider: 'openai', fallbackUsed: false, latencyMs: 1, tokensIn: 1, tokensOut: 1 };
  }) as unknown as EnrichDeps['ai'];
  return { ai, calls };
}

const EGG = food('egg', 143, 12.56, 0.72, 9.51);

function run(rows: Row[], deps: Partial<EnrichDeps> & { known?: Record<string, GroundedFood> } = {}) {
  const db = fakeDb(rows);
  const g = groundFrom(deps.known ?? {});
  const result = enrichInventoryItems(
    { userId: ME, ids: rows.map((r) => r.id) },
    { supabase: db, ground: deps.ground ?? g.fn, ai: deps.ai, canUseModel: deps.canUseModel ?? (async () => false), now: () => NOW },
  );
  return { db, asked: g.asked, result };
}

describe('rows that already hold values', () => {
  it.each([
    ['manual', { calories_per_100g: 52, protein_per_100g: 0.3, carbs_per_100g: 14, fat_per_100g: 0.2 }],
    ['barcode', { calories_per_100g: 45, protein_per_100g: 1.1, carbs_per_100g: 9.3, fat_per_100g: null }],
    [null, { calories_per_100g: 0, protein_per_100g: 0, carbs_per_100g: 0, fat_per_100g: 0 }],
  ])('are never looked up or written (source %s)', async (source, values) => {
    const row = item('egg', { nutrition_source: source, ...values });
    const { db, asked, result } = run([row], { known: { egg: EGG } });
    const [r] = await result;
    expect(r.status).toBe('kept');
    expect(asked).toEqual([]);
    expect(db.writes).toEqual([]);
    expect(db.rows[0]).toMatchObject(values);
  });
});

describe('database lookups', () => {
  it('fills an empty row from the database by the typed name', async () => {
    const { db, result } = run([item('Egg')], { known: { egg: EGG } });
    const [r] = await result;
    expect(r.status).toBe('filled');
    expect(db.rows[0]).toMatchObject({
      calories_per_100g: 143,
      protein_per_100g: 12.56,
      carbs_per_100g: 0.72,
      fat_per_100g: 9.51,
      nutrition_source: 'database',
      nutrition_ref: 'catalog:egg',
      nutrition_checked_at: NOW.toISOString(),
    });
  });

  it('tries a cleaned name when the typed one misses', async () => {
    const { db, asked, result } = run([item('Greek yogurt 2%')], { known: { 'greek yogurt': food('greek yogurt', 73, 9.95, 3.94, 1.92) } });
    await result;
    expect(asked).toEqual(['greek yogurt 2%', 'greek yogurt']);
    expect(db.rows[0].nutrition_source).toBe('database');
  });

  it('fills an empty row wrongly labelled manual (nothing the user typed is lost)', async () => {
    const { db, result } = run([item('egg', { nutrition_source: 'manual' })], { known: { egg: EGG } });
    await result;
    expect(db.rows[0]).toMatchObject({ nutrition_source: 'database', calories_per_100g: 143 });
  });

  it('leaves values the user cleared empty', async () => {
    const cleared = item('egg', { nutrition_source: 'manual', nutrition_checked_at: '2026-10-19T10:00:00Z' });
    const { db, asked, result } = run([cleared], { known: { egg: EGG } });
    const [r] = await result;
    expect(r.status).toBe('kept');
    expect(asked).toEqual([]);
    expect(db.writes).toEqual([]);
  });
});

describe('when no database has it', () => {
  it('marks it unavailable without values when the model may not be used', async () => {
    const ai = jest.fn();
    const { db, result } = run([item('Mystery thing')], { ai: ai as any });
    const [r] = await result;
    expect(r.status).toBe('unavailable');
    expect(ai).not.toHaveBeenCalled();
    expect(db.rows[0]).toMatchObject({
      nutrition_source: 'unavailable',
      calories_per_100g: null,
      protein_per_100g: null,
      nutrition_checked_at: NOW.toISOString(),
    });
  });

  it('leaves the row alone during a provider outage', async () => {
    const g = groundFrom({}, { 'something new': { status: 'unmatched', reason: 'rate_limited' } });
    const { db, result } = run([item('Something new')], { ground: g.fn });
    const [r] = await result;
    expect(r.status).toBe('retry_later');
    expect(db.writes).toEqual([]);
  });

  it('does not ask again within the retry window, and does after it', async () => {
    const recent = new Date(NOW.getTime() - 2 * 86_400_000).toISOString();
    const old = new Date(NOW.getTime() - (UNAVAILABLE_RETRY_DAYS + 1) * 86_400_000).toISOString();
    const { db, asked, result } = run(
      [item('egg', { nutrition_source: 'unavailable', nutrition_checked_at: recent }), item('egg', { nutrition_source: 'unavailable', nutrition_checked_at: old })],
      { known: { egg: EGG } },
    );
    const [first, second] = await result;
    expect(first.status).toBe('too_soon');
    expect(second.status).toBe('filled');
    expect(asked).toEqual(['egg']);
    expect(db.rows[1].nutrition_source).toBe('database');
  });
});

describe('the model, for Premium users with AI allowed', () => {
  const premium = { canUseModel: async () => true };
  const per100 = (kcal: number, p: number, c: number, f: number) => ({ kcal, protein_g: p, carbs_g: c, fat_g: f });

  it('looks up its English name and labels that a database value', async () => {
    const { ai, calls } = modelAnswer([{ idx: 0, identifiable: true, name_en: 'egg', name_generic: 'egg', basis: 'g', per_100: per100(150, 12, 1, 10) }]);
    const { db, result } = run([item('Kiaušinis')], { ...premium, ai, known: { egg: EGG } });
    await result;
    expect(calls).toHaveLength(1);
    expect(calls[0].attribution).toEqual({ userId: ME, featureKey: 'inventory.nutrition' });
    expect(db.rows[0]).toMatchObject({ nutrition_source: 'database', nutrition_ref: 'catalog:egg', calories_per_100g: 143 });
  });

  it('uses the closest everyday food as an estimate', async () => {
    const { ai } = modelAnswer([{ idx: 0, identifiable: true, name_en: 'pink pickled turnip', name_generic: 'pickled vegetables', basis: 'g', per_100: per100(30, 1, 6, 0) }]);
    const { db, result } = run([item('Torshi left')], { ...premium, ai, known: { 'pickled vegetables': food('pickled vegetables', 25, 0.9, 5, 0.2) } });
    await result;
    expect(db.rows[0]).toMatchObject({ nutrition_source: 'estimated', nutrition_ref: 'catalog:pickled_vegetables', calories_per_100g: 25 });
  });

  it('uses its own figure only when nothing else matches and it is plausible', async () => {
    const { ai } = modelAnswer([
      { idx: 0, identifiable: true, name_en: 'birch sap', name_generic: 'birch sap', basis: 'ml', per_100: per100(4, 0, 1, 0) },
      { idx: 1, identifiable: true, name_en: 'odd cake', name_generic: 'odd cake', basis: 'g', per_100: per100(900, 1, 1, 1) },
    ]);
    const { db, result } = run([item('Beržų sula'), item('Weird cake')], { ...premium, ai });
    const [a, b] = await result;
    expect(a.status).toBe('filled');
    expect(db.rows[0]).toMatchObject({ nutrition_source: 'estimated', nutrition_ref: 'model', calories_per_100g: 4 });
    expect(b.status).toBe('unavailable');
    expect(db.rows[1]).toMatchObject({ nutrition_source: 'unavailable', calories_per_100g: null });
  });

  it('stores no values for a name it cannot identify, even when its other names would match', async () => {
    const { ai } = modelAnswer([{ idx: 0, identifiable: false, name_en: 'stuff', name_generic: 'food', basis: 'g', per_100: per100(100, 1, 10, 6) }]);
    const { db, asked, result } = run([item('Stuff from mum')], { ...premium, ai, known: { food: food('food', 100, 1, 10, 6) } });
    await result;
    expect(asked).not.toContain('food');
    expect(db.rows[0]).toMatchObject({ nutrition_source: 'unavailable', calories_per_100g: null });
  });

  it('resolves a miss during a provider outage, and keeps it open when it cannot', async () => {
    const outage = (known: Record<string, GroundedFood>) => async (req: GroundRequest): Promise<GroundOutcome> =>
      known[(req.name ?? '').toLowerCase()]
        ? { status: 'matched', food: known[(req.name ?? '').toLowerCase()], via: 'catalog' }
        : { status: 'unmatched', reason: 'rate_limited' };
    const answer = modelAnswer([
      { idx: 0, identifiable: true, name_en: 'egg', name_generic: 'egg', basis: 'g', per_100: per100(150, 12, 1, 10) },
      { idx: 1, identifiable: false, name_en: 'thing', name_generic: 'thing', basis: 'g', per_100: per100(0, 0, 0, 0) },
    ]);
    const { db, result } = run([item('Kiaušinis'), item('Daiktas')], { ...premium, ai: answer.ai, ground: outage({ egg: EGG }) });
    const [a, b] = await result;
    expect(a.status).toBe('filled');
    expect(db.rows[0].nutrition_source).toBe('database');
    expect(b.status).toBe('retry_later');
    expect(db.rows[1].nutrition_source).toBeNull();
  });

  it('a brand pack or nearby food that disagrees with the product gives way to its own figure', async () => {
    const sauce = food('chili sauce', 33, 0, 3.3, 0, 'off');
    const freshChili = food('chili pepper', 40, 1.9, 8.8, 0.4);
    const ground = async (req: GroundRequest): Promise<GroundOutcome> => {
      const name = (req.name ?? '').toLowerCase();
      if (name === 'dried chili flakes') return { status: 'matched', food: sauce, via: 'holo_db' };
      if (name === 'chili pepper') return { status: 'matched', food: freshChili, via: 'catalog' };
      return { status: 'unmatched', reason: 'no_match' };
    };
    const { ai } = modelAnswer([
      { idx: 0, identifiable: true, name_en: 'Dried chili flakes', name_generic: 'chili pepper', basis: 'g', per_100: per100(282, 13.5, 49.7, 14.3) },
    ]);
    const { db, result } = run([item('Пластівці чилі')], { ...premium, ai, ground });
    await result;
    expect(db.rows[0]).toMatchObject({ nutrition_source: 'estimated', nutrition_ref: 'model', calories_per_100g: 282 });
  });

  it('a brand pack that agrees with the product is kept, as an estimate', async () => {
    const pack = food('espresso', 3, 0.1, 0.4, 0.1, 'off');
    const ground = async (req: GroundRequest): Promise<GroundOutcome> =>
      (req.name ?? '').toLowerCase() === 'espresso coffee' ? { status: 'matched', food: pack, via: 'holo_db' } : { status: 'unmatched', reason: 'no_match' };
    const { ai } = modelAnswer([{ idx: 0, identifiable: true, name_en: 'Espresso coffee', name_generic: 'espresso', basis: 'ml', per_100: per100(2, 0.1, 0.3, 0.2) }]);
    const { db, result } = run([item('Strong espresso')], { ...premium, ai, ground });
    await result;
    expect(db.rows[0]).toMatchObject({ nutrition_source: 'estimated', nutrition_ref: 'off:espresso', calories_per_100g: 3 });
  });

  it('during a provider outage its own plausible figure is used, as an estimate', async () => {
    const ground = async (): Promise<GroundOutcome> => ({ status: 'unmatched', reason: 'rate_limited' });
    const { ai } = modelAnswer([{ idx: 0, identifiable: true, name_en: 'cumin seeds', name_generic: 'cumin', basis: 'g', per_100: per100(375, 17.8, 44.2, 22.3) }]);
    const { db, result } = run([item('Кмин')], { ...premium, ai, ground });
    const [r] = await result;
    expect(r.status).toBe('filled');
    expect(db.rows[0]).toMatchObject({ nutrition_source: 'estimated', nutrition_ref: 'model', calories_per_100g: 375 });
  });

  it('a failed model call is retried later, not recorded as unavailable', async () => {
    const ai = (async () => {
      throw Object.assign(new Error('down'), { code: 'PROVIDER_UNAVAILABLE' });
    }) as unknown as EnrichDeps['ai'];
    const { db, result } = run([item('Something new')], { ...premium, ai });
    const [r] = await result;
    expect(r.status).toBe('retry_later');
    expect(db.writes).toEqual([]);
  });
});

describe('writes', () => {
  it('a value the user saves during the lookup wins', async () => {
    const row = item('egg');
    const db = fakeDb([row]);
    const ground = async (): Promise<GroundOutcome> => {
      Object.assign(row, { calories_per_100g: 150, nutrition_source: 'manual' });
      return { status: 'matched', food: EGG, via: 'catalog' };
    };
    const [r] = await enrichInventoryItems({ userId: ME, ids: [row.id] }, { supabase: db, ground, canUseModel: async () => false, now: () => NOW });
    expect(r.status).toBe('changed');
    expect(db.rows[0]).toMatchObject({ calories_per_100g: 150, nutrition_source: 'manual', protein_per_100g: null });
    expect(db.writes).toEqual([]);
  });

  it("never reads or writes another user's row", async () => {
    const theirs = item('egg', { user_id: OTHER });
    const db = fakeDb([theirs]);
    const [r] = await enrichInventoryItems({ userId: ME, ids: [theirs.id] }, { supabase: db, ground: groundFrom({ egg: EGG }).fn, now: () => NOW });
    expect(r).toEqual({ id: theirs.id, status: 'not_found', item: null });
    expect(theirs.nutrition_source).toBeNull();
  });
});

describe('match quality', () => {
  const hit = (name: string, kcal: number, p: number, c: number, f: number) => food(name, kcal, p, c, f, 'off');

  it.each([
    ['Curry powder', 'spices_seasonings', hit('curry', 0, 0, 0, 0), 'zero_placeholder'],
    ['Chili flakes', 'spices_seasonings', hit('chili', 0, 0, 40, 0), 'macros_disagree_with_kcal'],
    ['Dark rum', 'drinks', hit('rum cake', 423, 28.2, 0, 35.3), 'not_a_drink'],
    ['White wine', 'drinks', hit('wine sauce', 182, 7.8, 7.6, 13), 'not_a_drink'],
    ['Organic Berries', 'vegetables_fruits', hit('berry granola', 466, 13.3, 50, 26.7), 'too_dense_for_produce'],
    ['Wild Mushrooms', 'vegetables_fruits', hit('dried mushrooms', 360, 30, 40, 0), 'too_dense_for_produce'],
    ['Light coconut milk', 'canned_goods_jars', hit('coconut milk', 172, 2, 3, 17), 'not_the_light_variant'],
    ['Greek yogurt 2%', 'dairy_eggs', hit('greek yogurt', 96, 4.6, 3.2, 10), 'fat_label_mismatch'],
    ['Cola', 'drinks', hit('cola syrup', 300, 0, 75, 0), 'too_dense_for_drink'],
  ])('rejects %s matched to %o', (name, category, f, problem) => {
    expect(matchProblem(name, category, f)).toBe(problem);
  });

  it.each([
    ['Salt', 'spices_seasonings', hit('salt', 0, 0, 0, 0)],
    ['Сіль', null, hit('salt', 0, 0, 0, 0)],
    ['White wine', 'drinks', hit('white wine', 82, 0.1, 2.6, 0)],
    ['Avocado', 'vegetables_fruits', hit('avocado', 160, 2, 8.53, 14.7)],
    ['Dried apricots', 'vegetables_fruits', hit('dried apricots', 241, 3.4, 62.6, 0.5)],
    ['Light coconut milk', 'canned_goods_jars', hit('coconut milk light', 72, 0.6, 2.5, 6.8)],
    ['Greek yogurt 2%', 'dairy_eggs', hit('greek yogurt 2%', 73, 9.95, 3.94, 1.92)],
    ['Curry powder', 'spices_seasonings', food('curry powder', 325, 14.3, 55.8, 14)],
  ])('accepts %s', (name, category, f) => {
    expect(matchProblem(name, category, f)).toBeNull();
  });

  it('a rejected hit is a miss, so the row stays empty rather than wrong', async () => {
    const zero = groundFrom({ 'curry powder': food('curry powder', 0, 0, 0, 0, 'off') });
    const { db, result } = run([item('Curry powder', { category: 'spices_seasonings' })], { ground: zero.fn });
    const [r] = await result;
    expect(r.status).toBe('unavailable');
    expect(db.rows[0].calories_per_100g).toBeNull();
  });

  it('a branded pick for a typed name is stored as an estimate', async () => {
    const ground = async (): Promise<GroundOutcome> => ({ status: 'matched', food: food('steak', 170, 22.3, 0, 8, 'off'), via: 'holo_db' });
    const { db, result } = run([item('Steak', { category: 'meat_fish_protein' })], { ground });
    await result;
    expect(db.rows[0]).toMatchObject({ nutrition_source: 'estimated', nutrition_ref: 'off:steak', calories_per_100g: 170 });
  });

  it('a branded pick gives way to a generic match on the cleaned name', async () => {
    const ground = async (req: GroundRequest): Promise<GroundOutcome> =>
      req.name === 'fresh basil'
        ? { status: 'matched', food: food('basil pesto', 95, 1.6, 6.9, 6.3, 'off'), via: 'holo_db' }
        : req.name === 'basil'
          ? { status: 'matched', food: food('basil', 23, 3.15, 2.65, 0.64), via: 'catalog' }
          : { status: 'unmatched', reason: 'no_match' };
    const { db, result } = run([item('Fresh Basil', { category: 'vegetables_fruits' })], { ground });
    await result;
    expect(db.rows[0]).toMatchObject({ nutrition_ref: 'catalog:basil', calories_per_100g: 23 });
  });
});

describe('model output checks', () => {
  it('rejects all-zero and Atwater-inconsistent figures', () => {
    expect(plausibleModelValues({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 })).toBeNull();
    expect(plausibleModelValues({ kcal: 500, protein_g: 1, carbs_g: 1, fat_g: 1 })).toBeNull();
    expect(plausibleModelValues({ kcal: 52, protein_g: 0.3, carbs_g: 14, fat_g: 0.2 })).toEqual({
      calories_per_100g: 52,
      protein_per_100g: 0.3,
      carbs_per_100g: 14,
      fat_per_100g: 0.2,
    });
  });

  it('the prompt carries names only, numbered', () => {
    const p = buildModelPrompt(['Kiaušinis', 'Beržų   sula']);
    expect(p.user).toBe('0: Kiaušinis\n1: Beržų sula');
  });
});

describe('POST /api/inventory/nutrition/enrich handler', () => {
  function app(db: ReturnType<typeof fakeDb>, user: string | null = ME) {
    const a = express();
    a.use(express.json());
    a.use((req: any, _res, next) => {
      if (user) req.user = { id: user };
      next();
    });
    a.post('/enrich', enrichHandler({ supabase: db, ground: groundFrom({ egg: EGG }).fn, canUseModel: async () => false, now: () => NOW }));
    return a;
  }

  it('refuses a bad body and a signed-out caller', async () => {
    const db = fakeDb([]);
    await request(app(db)).post('/enrich').send({ ids: ['not-a-uuid'] }).expect(400);
    await request(app(db)).post('/enrich').send({ ids: [] }).expect(400);
    await request(app(db, null)).post('/enrich').send({ ids: [uuid()] }).expect(401);
  });

  it('answers with each item as stored', async () => {
    const row = item('egg');
    const db = fakeDb([row]);
    const res = await request(app(db)).post('/enrich').send({ ids: [row.id] }).expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.items[0]).toMatchObject({ id: row.id, status: 'filled', item: { nutrition_source: 'database', calories_per_100g: 143 } });
  });
});
