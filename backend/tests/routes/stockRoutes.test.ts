/**
 * S6a stock routes: preview (unit rule, shortfall), apply (Premium gate,
 * Idempotency-Key, CAS → 409 with current numbers, never negative → 422,
 * family permission, replay), reverse (once, household member), and the
 * 503 when the SQL functions are not applied yet.
 *
 * The RPCs are simulated in memory with the same contract as the migration:
 * SQLSTATE P0409 / P0422 / P0404 with a JSON DETAIL.
 */

const mockGetUserPlan = jest.fn();
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: (...args: unknown[]) => mockGetUserPlan(...args),
}));

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {};
let nextId = 1;
let rpcAvailable = true;
let rpcCalls = 0;

function builder(table: string) {
  const rows = () => (tables[table] ??= []);
  let filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  let payload: Row[] = [];
  let patch: Row = {};
  let single: 'single' | 'maybe' | null = null;
  let limit: number | null = null;
  const run = () => {
    const matched = () => rows().filter((r) => filters.every((f) => f(r)));
    let data: any;
    if (op === 'select') {
      data = matched();
      if (limit != null) data = data.slice(0, limit);
    } else if (op === 'insert') {
      data = payload.map((p) => {
        const row: Row = { id: p.id ?? `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`, created_at: new Date().toISOString(), ...(table === 'inventory_items' ? { version: 0 } : {}), ...p };
        if (table === 'action_commits' && rows().some((r) => r.actor_id === row.actor_id && r.operation === row.operation && r.idempotency_key === row.idempotency_key)) {
          return { __dup: true };
        }
        rows().push(row);
        return { ...row };
      });
      if (data.some((d: Row) => d.__dup)) return { data: null, error: { code: '23505' } };
    } else if (op === 'update') {
      data = matched().map((r) => Object.assign(r, patch));
    } else {
      data = matched();
      const keep = rows().filter((r) => !filters.every((f) => f(r)));
      rows().splice(0, rows().length, ...keep);
    }
    if (single === 'single') return { data: data[0] ?? null, error: data[0] ? null : { code: 'PGRST116' } };
    if (single === 'maybe') return { data: data[0] ?? null, error: null };
    return { data, error: null };
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    lt: (c: string, v: number) => (filters.push((r) => r[c] < v), b),
    order: () => b,
    limit: (n: number) => ((limit = n), b),
    single: () => ((single = 'single'), b),
    maybeSingle: () => ((single = 'maybe'), b),
    insert: (p: Row | Row[]) => ((op = 'insert'), (payload = Array.isArray(p) ? p : [p]), b),
    update: (p: Row) => ((op = 'update'), (patch = p), b),
    delete: () => ((op = 'delete'), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}

function pgError(code: string, message: string, detail?: unknown) {
  return { code, message, details: detail === undefined ? undefined : JSON.stringify(detail) };
}

// In-memory twin of the SQL functions (same contract, same SQLSTATEs).
async function rpc(fn: string, args: Row) {
  rpcCalls += 1;
  if (!rpcAvailable) return { data: null, error: pgError('PGRST202', `Could not find the function public.${fn}`) };
  const items = tables.inventory_items ?? [];
  const events = (tables.stock_events ??= []);
  if (fn === 'apply_stock_events') {
    const list: Row[] = args.p_items;
    for (const it of list) {
      const row = items.find((r) => r.id === it.inventory_item_id);
      if (!row) return { data: null, error: pgError('P0404', 'ITEM_NOT_FOUND', { inventory_item_id: it.inventory_item_id }) };
    }
    for (const it of list) {
      const row = items.find((r) => r.id === it.inventory_item_id)!;
      if (row.version !== it.version) {
        const current = list.map((x) => items.find((r) => r.id === x.inventory_item_id)!).map((r) => ({ inventory_item_id: r.id, name: r.name, current: r.quantity, unit: r.unit, version: r.version }));
        return { data: null, error: pgError('P0409', 'VERSION_CONFLICT', current) };
      }
      if (row.quantity + it.delta < 0) {
        return { data: null, error: pgError('P0422', 'NEGATIVE_STOCK', { inventory_item_id: row.id, name: row.name, current: row.quantity, delta: it.delta, unit: row.unit, version: row.version }) };
      }
    }
    const outEvents: Row[] = [];
    const outItems: Row[] = [];
    for (const it of list) {
      const row = items.find((r) => r.id === it.inventory_item_id)!;
      row.quantity = Math.round((row.quantity + it.delta) * 100) / 100;
      row.version += 1;
      const ev = {
        id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
        household_id: args.p_household,
        actor_id: args.p_actor,
        inventory_item_id: row.id,
        item_name_snapshot: row.name,
        delta: it.delta,
        unit: row.unit,
        kind: args.p_kind,
        source_kind: args.p_source_kind,
        source_id: args.p_source_id,
        reverses_event_id: null,
        action_id: args.p_action_id,
        created_at: new Date().toISOString(),
      };
      events.push(ev);
      outEvents.push(ev);
      outItems.push({ inventory_item_id: row.id, name: row.name, current: row.quantity, unit: row.unit, version: row.version });
    }
    return { data: { events: outEvents, items: outItems }, error: null };
  }
  if (fn === 'reverse_stock_event') {
    const orig = events.find((e) => e.id === args.p_event_id);
    if (!orig) return { data: null, error: pgError('P0404', 'EVENT_NOT_FOUND') };
    if (events.some((e) => e.reverses_event_id === orig.id)) return { data: null, error: pgError('P0409', 'ALREADY_REVERSED') };
    const row = items.find((r) => r.id === orig.inventory_item_id);
    if (!row) return { data: null, error: pgError('P0422', 'INCONSISTENT_STOCK', { reason: 'item_deleted' }) };
    const next = row.quantity - orig.delta;
    if (next < 0) return { data: null, error: pgError('P0422', 'INCONSISTENT_STOCK', { inventory_item_id: row.id, current: row.quantity, delta: -orig.delta }) };
    row.quantity = next;
    row.version += 1;
    const ev = { ...orig, id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`, actor_id: args.p_actor, delta: -orig.delta, kind: 'reversal', source_kind: 'reversal', reverses_event_id: orig.id, action_id: args.p_action_id, created_at: new Date().toISOString() };
    events.push(ev);
    return { data: { event: ev, item: { inventory_item_id: row.id, name: row.name, current: row.quantity, unit: row.unit, version: row.version } }, error: null };
  }
  return { data: null, error: pgError('42883', `function ${fn} does not exist`) };
}

const db = { from: (t: string) => builder(t), rpc };
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t), rpc: (fn: string, args: Row) => rpc(fn, args) } }));

import express from 'express';
import request from 'supertest';
import { createStockRouters } from '../../src/routes/stockRoutes';
import { buildPreview, decrementFor } from '../../src/stock/preview';
import { planConsume } from '../../src/stock/consume';

const canModify = jest.fn(async (actor: string, owner: string) => actor === owner);

function appAs(userId: string | null) {
  const { mealStockRoutes, stockEventRoutes, stockConsumeRoutes } = createStockRouters({ supabase: db, canModifyOthersProduct: canModify });
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  app.use('/api/meals', mealStockRoutes);
  app.use('/api/stock-events', stockEventRoutes);
  app.use('/api/stock', stockConsumeRoutes);
  return app;
}

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MEAL = '11111111-1111-4111-8111-111111111111';
const MILK = '22222222-2222-4222-8222-222222222222';
const EGGS = '33333333-3333-4333-8333-333333333333';
const KEY = 'apply-key-0001';

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(tables)) delete tables[k];
  rpcAvailable = true;
  rpcCalls = 0;
  mockGetUserPlan.mockResolvedValue('premium');
  tables.meals = [{ id: MEAL, user_id: ME, household_id: ME, inventory_updated: false }];
  tables.inventory_items = [
    { id: MILK, user_id: ME, name: 'Milk', quantity: 1000, unit: 'ml', version: 3 },
    { id: EGGS, user_id: ME, name: 'Eggs', quantity: 2, unit: 'pcs', version: 1 },
  ];
  tables.meal_items = [
    { meal_id: MEAL, inventory_item_id: MILK, name: 'Milk', grams: 250, input_amount: 250, input_unit: 'ml' },
    { meal_id: MEAL, inventory_item_id: EGGS, name: 'Eggs', grams: 180, input_amount: 3, input_unit: 'pcs' },
  ];
});

describe('preview math', () => {
  it('converts grams to the item unit only when the units line up', () => {
    expect(decrementFor({ inventory_item_id: 'x', name: 'Flour', grams: 250, input_amount: null, input_unit: 'g' }, 'kg')).toBe(0.25);
    expect(decrementFor({ inventory_item_id: 'x', name: 'Milk', grams: 250, input_amount: 250, input_unit: 'ml' }, 'l')).toBe(0.25);
    expect(decrementFor({ inventory_item_id: 'x', name: 'Milk', grams: 250, input_amount: null, input_unit: 'g' }, 'ml')).toBeNull();
    expect(decrementFor({ inventory_item_id: 'x', name: 'Eggs', grams: 120, input_amount: null, input_unit: 'g' }, 'pcs')).toBeNull();
    expect(decrementFor({ inventory_item_id: 'x', name: 'Eggs', grams: 120, input_amount: 2, input_unit: 'pcs' }, 'шт')).toBe(2);
  });

  it('sums repeated items and reports the shortfall', () => {
    const rows = buildPreview(
      [
        { inventory_item_id: MILK, name: 'Milk', grams: 600, input_amount: 600, input_unit: 'ml' },
        { inventory_item_id: MILK, name: 'Milk', grams: 600, input_amount: 600, input_unit: 'ml' },
      ],
      [{ id: MILK, user_id: ME, name: 'Milk', quantity: 1000, unit: 'ml', version: 3 }],
    );
    expect(rows).toEqual([{ inventory_item_id: MILK, name: 'Milk', current: 1000, version: 3, decrement: 1200, unit: 'ml', shortfall: 200 }]);
  });
});

describe('POST /api/meals/:id/inventory-preview', () => {
  it('is Premium only', async () => {
    mockGetUserPlan.mockResolvedValue('standard');
    const res = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-preview`);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('feature_locked');
  });

  it('returns rows with current, version, decrement and shortfall without writing anything', async () => {
    const res = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-preview`);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([
      { inventory_item_id: MILK, name: 'Milk', current: 1000, version: 3, decrement: 250, unit: 'ml', shortfall: 0 },
      { inventory_item_id: EGGS, name: 'Eggs', current: 2, version: 1, decrement: 3, unit: 'pcs', shortfall: 1 },
    ]);
    expect(tables.inventory_items[0].quantity).toBe(1000);
    expect(tables.stock_events ?? []).toHaveLength(0);
  });

  it('404s on someone else’s meal', async () => {
    const res = await request(appAs(OTHER)).post(`/api/meals/${MEAL}/inventory-preview`);
    expect(res.status).toBe(404);
  });
});

describe('POST /api/meals/:id/inventory-apply', () => {
  const body = { apply: [{ inventory_item_id: MILK, version: 3, decrement: 250 }, { inventory_item_id: EGGS, version: 1, decrement: 2 }] };

  it('requires an Idempotency-Key', async () => {
    const res = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-apply`).send(body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('writes quantity through the RPC, one event per item, marks the meal and replays', async () => {
    const res = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', KEY).send(body);
    expect(res.status).toBe(200);
    expect(res.body.data.events).toHaveLength(2);
    expect(res.body.data.items).toEqual([
      { inventory_item_id: MILK, name: 'Milk', current: 750, unit: 'ml', version: 4 },
      { inventory_item_id: EGGS, name: 'Eggs', current: 0, unit: 'pcs', version: 2 },
    ]);
    expect(tables.stock_events.map((e) => [e.kind, e.source_kind, e.source_id, e.delta])).toEqual([
      ['consume', 'meal', MEAL, -250],
      ['consume', 'meal', MEAL, -2],
    ]);
    expect(tables.meals[0].inventory_updated).toBe(true);

    const calls = rpcCalls;
    const again = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', KEY).send(body);
    expect(again.status).toBe(200);
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(rpcCalls).toBe(calls);
    expect(tables.inventory_items[0].quantity).toBe(750);
  });

  it('answers 409 with the current numbers when the version moved, and changes nothing', async () => {
    tables.inventory_items[0].quantity = 900;
    tables.inventory_items[0].version = 4;
    const res = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', KEY).send(body);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('VERSION_CONFLICT');
    expect(res.body.items).toEqual([
      { inventory_item_id: MILK, name: 'Milk', current: 900, unit: 'ml', version: 4 },
      { inventory_item_id: EGGS, name: 'Eggs', current: 2, unit: 'pcs', version: 1 },
    ]);
    expect(tables.stock_events ?? []).toHaveLength(0);
    expect(tables.inventory_items[1].quantity).toBe(2);
    expect(tables.meals[0].inventory_updated).toBe(false);
  });

  it('never lets stock go negative', async () => {
    const res = await request(appAs(ME))
      .post(`/api/meals/${MEAL}/inventory-apply`)
      .set('Idempotency-Key', KEY)
      .send({ apply: [{ inventory_item_id: EGGS, version: 1, decrement: 3 }] });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('NEGATIVE_STOCK');
    expect(tables.inventory_items[1].quantity).toBe(2);
  });

  it('only one of two concurrent applies on the same version wins', async () => {
    const app = appAs(ME);
    const [a, b] = await Promise.all([
      request(app).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', 'concurrent-a').send({ apply: [{ inventory_item_id: MILK, version: 3, decrement: 250 }] }),
      request(app).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', 'concurrent-b').send({ apply: [{ inventory_item_id: MILK, version: 3, decrement: 250 }] }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(tables.inventory_items[0].quantity).toBe(750);
    expect(tables.stock_events).toHaveLength(1);
  });

  it('applies the family permission rule to another member’s item', async () => {
    tables.inventory_items[0].user_id = OTHER;
    const res = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', KEY).send(body);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FAMILY_PERMISSION_DENIED');
    expect(canModify).toHaveBeenCalledWith(ME, OTHER);

    canModify.mockResolvedValueOnce(true);
    const ok = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', 'apply-key-0002').send(body);
    expect(ok.status).toBe(200);
  });

  it('rejects a decrement of zero and a duplicated item', async () => {
    const zero = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', KEY).send({ apply: [{ inventory_item_id: MILK, version: 3, decrement: 0 }] });
    expect(zero.status).toBe(400);
    const dup = await request(appAs(ME))
      .post(`/api/meals/${MEAL}/inventory-apply`)
      .set('Idempotency-Key', 'apply-key-0003')
      .send({ apply: [{ inventory_item_id: MILK, version: 3, decrement: 1 }, { inventory_item_id: MILK, version: 3, decrement: 1 }] });
    expect(dup.status).toBe(400);
  });

  it('answers 503 while the SQL functions are not applied', async () => {
    rpcAvailable = false;
    const res = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', KEY).send(body);
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('STOCK_RPC_UNAVAILABLE');
    expect(tables.action_commits ?? []).toHaveLength(0);
  });
});

describe('POST /api/stock-events/:id/reverse', () => {
  async function applied() {
    const res = await request(appAs(ME)).post(`/api/meals/${MEAL}/inventory-apply`).set('Idempotency-Key', KEY).send({ apply: [{ inventory_item_id: MILK, version: 3, decrement: 250 }] });
    expect(res.status).toBe(200);
    return res.body.data.events[0].id as string;
  }

  it('puts the stock back once and clears the meal flag when nothing is left applied', async () => {
    const id = await applied();
    const res = await request(appAs(ME)).post(`/api/stock-events/${id}/reverse`).set('Idempotency-Key', 'undo-key-0001');
    expect(res.status).toBe(200);
    expect(res.body.data.item).toEqual({ inventory_item_id: MILK, name: 'Milk', current: 1000, unit: 'ml', version: 5 });
    expect(res.body.data.event.kind).toBe('reversal');
    expect(res.body.data.event.reverses_event_id).toBe(id);
    expect(tables.meals[0].inventory_updated).toBe(false);

    const twice = await request(appAs(ME)).post(`/api/stock-events/${id}/reverse`).set('Idempotency-Key', 'undo-key-0002');
    expect(twice.status).toBe(409);
    expect(twice.body.code).toBe('ALREADY_REVERSED');
    expect(tables.inventory_items[0].quantity).toBe(1000);

    const list = await request(appAs(ME)).get(`/api/meals/${MEAL}/stock-events`);
    expect(list.status).toBe(200);
    expect(list.body.data.events).toHaveLength(1);
    expect(list.body.data.events[0].reversed).toBe(true);
  });

  it('refuses when the fridge moved on and the undo would go negative', async () => {
    const id = await applied();
    tables.stock_events[0].delta = 2000; // a purchase of 2000 whose undo would need 2000 in stock
    const res = await request(appAs(ME)).post(`/api/stock-events/${id}/reverse`).set('Idempotency-Key', 'undo-key-0003');
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('INCONSISTENT_STOCK');
  });

  it('is limited to the household', async () => {
    const id = await applied();
    const res = await request(appAs(OTHER)).post(`/api/stock-events/${id}/reverse`).set('Idempotency-Key', 'undo-key-0004');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('NOT_HOUSEHOLD_MEMBER');
  });

  it('404s for unknown events', async () => {
    const res = await request(appAs(ME)).post(`/api/stock-events/44444444-4444-4444-8444-444444444444/reverse`).set('Idempotency-Key', 'undo-key-0005');
    expect(res.status).toBe(404);
  });
});

describe('planConsume', () => {
  const sealed = (quantity: number) => ({ id: 's', quantity, category: 'dairy_eggs' });
  const open = (quantity: number) => ({ id: 'o', quantity, category: 'just_used' });

  it('keep: opens one bottle, the rest of it moves to Just Used', () => {
    expect(planConsume({ item: sealed(2000), justUsed: null, used: 250, unitSize: 1000, microUse: false }, 'keep')).toEqual({
      itemId: 's', justUsedId: null, consumeItem: 250, consumeOpen: 0, moveToOpen: 750, discardOpen: 0,
    });
  });

  it('keep: the open remainder is used first', () => {
    expect(planConsume({ item: sealed(2000), justUsed: open(300), used: 500, unitSize: 1000, microUse: false }, 'keep')).toEqual({
      itemId: 's', justUsedId: 'o', consumeItem: 200, consumeOpen: 300, moveToOpen: 800, discardOpen: 0,
    });
    expect(planConsume({ item: sealed(2000), justUsed: open(300), used: 100, unitSize: 1000, microUse: false }, 'keep')).toEqual({
      itemId: 's', justUsedId: 'o', consumeItem: 0, consumeOpen: 100, moveToOpen: 0, discardOpen: 0,
    });
  });

  it('keep: no unit size treats the whole product as one open unit', () => {
    expect(planConsume({ item: sealed(500), justUsed: null, used: 100, unitSize: null, microUse: false }, 'keep')).toMatchObject({ consumeItem: 100, moveToOpen: 400 });
  });

  it('keep: micro-use products are reduced in place', () => {
    expect(planConsume({ item: sealed(500), justUsed: null, used: 5, unitSize: null, microUse: true }, 'keep')).toMatchObject({ consumeItem: 5, moveToOpen: 0 });
  });

  it('remove: takes the used amount and throws the open remainder away', () => {
    expect(planConsume({ item: sealed(1000), justUsed: open(300), used: 250, unitSize: 1000, microUse: false }, 'remove')).toEqual({
      itemId: 's', justUsedId: 'o', consumeItem: 250, consumeOpen: 0, moveToOpen: 0, discardOpen: 300,
    });
  });

  it('never takes more than there is', () => {
    expect(planConsume({ item: sealed(2), justUsed: null, used: 5, unitSize: 1, microUse: false }, 'remove')).toMatchObject({ consumeItem: 2, discardOpen: 0 });
    expect(planConsume({ item: open(300), justUsed: null, used: 500, unitSize: 1000, microUse: false }, 'keep')).toMatchObject({ consumeItem: 300, moveToOpen: 0 });
  });
});

describe('POST /api/stock/consume', () => {
  const OPEN_MILK = '55555555-5555-4555-8555-555555555555';
  const send = (body: object, key = 'consume-key-0001', who = ME) => request(appAs(who)).post('/api/stock/consume').set('Idempotency-Key', key).send(body);
  const milk = () => tables.inventory_items.find((r) => r.id === MILK);
  const openRows = () => tables.inventory_items.filter((r) => r.category === 'just_used');

  beforeEach(() => {
    tables.inventory_items[0] = { ...tables.inventory_items[0], quantity: 2000, category: 'dairy_eggs', location: 'fridge', unit_size: 1000 };
  });

  it('requires an Idempotency-Key and is open to every tier', async () => {
    mockGetUserPlan.mockResolvedValue('free');
    const res = await request(appAs(ME)).post('/api/stock/consume').send({ mode: 'keep', items: [{ inventory_item_id: MILK, version: 3, used: 250 }] });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    const ok = await send({ mode: 'keep', items: [{ inventory_item_id: MILK, version: 3, used: 250 }] });
    expect(ok.status).toBe(200);
  });

  it('keep: consumes, opens a bottle and moves its rest onto a new Just Used row', async () => {
    const res = await send({ mode: 'keep', items: [{ inventory_item_id: MILK, version: 3, used: 250 }] });
    expect(res.status).toBe(200);
    expect(milk()!.quantity).toBe(1000);
    expect(openRows()).toHaveLength(1);
    expect(openRows()[0]).toMatchObject({ name: 'Milk', quantity: 750, unit: 'ml', is_open: true, location: 'fridge', user_id: ME });
    expect(res.body.data.created).toEqual([openRows()[0].id]);
    expect(res.body.data.shelf_moved).toBe(true);
    expect(tables.stock_events.map((e) => [e.kind, e.source_kind, e.delta])).toEqual([
      ['consume', 'manual', -250],
      ['correct', 'manual', -750],
      ['correct', 'manual', 750],
    ]);
  });

  it('keep: uses the open remainder first and deletes a row that ends at zero', async () => {
    tables.inventory_items[0].quantity = 1000;
    tables.inventory_items.push({ id: OPEN_MILK, user_id: ME, name: 'Milk', quantity: 300, unit: 'ml', version: 2, category: 'just_used', location: 'fridge' });
    const res = await send({ mode: 'keep', items: [{ inventory_item_id: MILK, version: 3, used: 500, just_used: { inventory_item_id: OPEN_MILK, version: 2 } }] });
    expect(res.status).toBe(200);
    expect(milk()).toBeUndefined();
    expect(res.body.data.deleted).toEqual([MILK]);
    expect(openRows()).toEqual([expect.objectContaining({ id: OPEN_MILK, quantity: 800 })]);
  });

  it('remove: takes the used amount and discards the open remainder', async () => {
    tables.inventory_items.push({ id: OPEN_MILK, user_id: ME, name: 'Milk', quantity: 300, unit: 'ml', version: 2, category: 'just_used', location: 'fridge' });
    const res = await send({ mode: 'remove', items: [{ inventory_item_id: MILK, version: 3, used: 250, just_used: { inventory_item_id: OPEN_MILK, version: 2 } }] });
    expect(res.status).toBe(200);
    expect(milk()!.quantity).toBe(1750);
    expect(openRows()).toHaveLength(0);
    expect(tables.stock_events.map((e) => [e.kind, e.delta])).toEqual([
      ['consume', -250],
      ['discard', -300],
    ]);
  });

  it('links the events to a meal and marks it updated', async () => {
    const res = await send({ mode: 'remove', meal_id: MEAL, items: [{ inventory_item_id: EGGS, version: 1, used: 1 }] });
    expect(res.status).toBe(200);
    expect(tables.stock_events[0]).toMatchObject({ source_kind: 'meal', source_id: MEAL, delta: -1 });
    expect(tables.meals[0].inventory_updated).toBe(true);
  });

  it('uses the current version when the screen had none (family items)', async () => {
    const res = await send({ mode: 'remove', items: [{ inventory_item_id: EGGS, used: 1 }] });
    expect(res.status).toBe(200);
    expect(tables.inventory_items.find((r) => r.id === EGGS)).toMatchObject({ quantity: 1, version: 2 });
  });

  it('answers 409 when the fridge moved, and changes nothing', async () => {
    const res = await send({ mode: 'keep', items: [{ inventory_item_id: MILK, version: 2, used: 250 }] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('VERSION_CONFLICT');
    expect(milk()!.quantity).toBe(2000);
    expect(tables.stock_events ?? []).toHaveLength(0);
    expect(openRows()).toHaveLength(0);
  });

  it('replays the same answer for the same key', async () => {
    const body = { mode: 'remove', items: [{ inventory_item_id: EGGS, version: 1, used: 1 }] };
    await send(body);
    const calls = rpcCalls;
    const again = await send(body);
    expect(again.status).toBe(200);
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(rpcCalls).toBe(calls);
    expect(tables.inventory_items.find((r) => r.id === EGGS)!.quantity).toBe(1);
  });

  it('applies the family permission rule', async () => {
    tables.inventory_items[1].user_id = OTHER;
    const res = await send({ mode: 'remove', items: [{ inventory_item_id: EGGS, version: 1, used: 1 }] });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FAMILY_PERMISSION_DENIED');
    expect(tables.stock_events ?? []).toHaveLength(0);
  });

  it('rejects duplicates and a Just Used partner that is not the same product shelf', async () => {
    const dup = await send({ mode: 'keep', items: [{ inventory_item_id: MILK, version: 3, used: 1 }, { inventory_item_id: MILK, version: 3, used: 1 }] });
    expect(dup.status).toBe(400);
    const wrong = await send({ mode: 'keep', items: [{ inventory_item_id: MILK, version: 3, used: 1, just_used: { inventory_item_id: EGGS, version: 1 } }] }, 'consume-key-0002');
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe('INVALID_CONSUME');
    expect(tables.stock_events ?? []).toHaveLength(0);
  });

  it('answers 503 while the SQL functions are not applied', async () => {
    rpcAvailable = false;
    const res = await send({ mode: 'keep', items: [{ inventory_item_id: MILK, version: 3, used: 250 }] });
    expect(res.status).toBe(503);
    expect(openRows()).toHaveLength(0);
  });
});
