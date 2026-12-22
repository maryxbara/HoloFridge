/**
 * Idempotency-Key middleware (B4.5): header shape, payload hashing independent
 * of key order, replay of a stored 2xx, KEY_REUSED on a different payload,
 * 503 when the commit store is unreachable, and that only 2xx results are stored.
 */

jest.mock('../../src/config/supabase', () => ({ supabase: { from: () => ({}) } }));

import express from 'express';
import request from 'supertest';
import { commitIdempotent, idempotent, payloadHash, type IdempotentRequest } from '../../src/actions/idempotency';

type Row = Record<string, any>;

function fakeDb(opts: { failLookup?: boolean } = {}) {
  const rows: Row[] = [];
  const from = () => {
    const filters: ((r: Row) => boolean)[] = [];
    const b: any = {
      select: () => b,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
      maybeSingle: async () => {
        if (opts.failLookup) return { data: null, error: { code: 'ECONNREFUSED' } };
        return { data: rows.find((r) => filters.every((f) => f(r))) ?? null, error: null };
      },
      insert: async (row: Row) => {
        if (rows.some((r) => r.actor_id === row.actor_id && r.operation === row.operation && r.idempotency_key === row.idempotency_key)) {
          return { error: { code: '23505' } };
        }
        rows.push(row);
        return { error: null };
      },
    };
    return b;
  };
  return { from, rows };
}

function appWith(db: ReturnType<typeof fakeDb>, status = 201, user: string | null = 'u1') {
  const app = express();
  app.use(express.json());
  let calls = 0;
  app.use((req: any, _res, next) => {
    if (user) req.user = { id: user };
    next();
  });
  app.post('/op', idempotent('meal_create', { supabase: db }), async (req: IdempotentRequest, res) => {
    calls += 1;
    await commitIdempotent(req, res, status, { success: status < 300, data: { n: calls, echo: req.body } }, { supabase: db });
  });
  return { app, handlerCalls: () => calls };
}

describe('payloadHash', () => {
  it('is independent of key order and sensitive to values', () => {
    expect(payloadHash({ a: 1, b: [1, { c: 2, d: 3 }] })).toBe(payloadHash({ b: [1, { d: 3, c: 2 }], a: 1 }));
    expect(payloadHash({ a: 1 })).not.toBe(payloadHash({ a: 2 }));
    expect(payloadHash(undefined)).toBe(payloadHash(null));
  });
});

describe('idempotent()', () => {
  it('401 without a user; 400 without or with a malformed key', async () => {
    const db = fakeDb();
    await request(appWith(db, 201, null).app).post('/op').set('Idempotency-Key', 'abcdefgh').send({}).expect(401);
    const { app } = appWith(db);
    await request(app).post('/op').send({}).expect(400);
    const short = await request(app).post('/op').set('Idempotency-Key', 'short').send({}).expect(400);
    expect(short.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    await request(app).post('/op').set('Idempotency-Key', 'has space 123').send({}).expect(400);
    await request(app).post('/op').set('Idempotency-Key', 'x'.repeat(129)).send({}).expect(400);
  });

  it('runs the handler once and replays the stored body for the same key + payload', async () => {
    const db = fakeDb();
    const { app, handlerCalls } = appWith(db);
    const first = await request(app).post('/op').set('Idempotency-Key', 'key-00000001').send({ x: 1, y: 2 }).expect(201);
    const replay = await request(app).post('/op').set('Idempotency-Key', 'key-00000001').send({ y: 2, x: 1 }).expect(201);
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(replay.body).toEqual(first.body);
    expect(handlerCalls()).toBe(1);
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ actor_id: 'u1', operation: 'meal_create', idempotency_key: 'key-00000001' });
  });

  it('409 KEY_REUSED when the same key carries a different payload', async () => {
    const db = fakeDb();
    const { app, handlerCalls } = appWith(db);
    await request(app).post('/op').set('Idempotency-Key', 'key-00000002').send({ x: 1 }).expect(201);
    const res = await request(app).post('/op').set('Idempotency-Key', 'key-00000002').send({ x: 2 }).expect(409);
    expect(res.body.code).toBe('KEY_REUSED');
    expect(handlerCalls()).toBe(1);
  });

  it('503 COMMIT_STORE_UNAVAILABLE when the lookup fails; handler not run', async () => {
    const db = fakeDb({ failLookup: true });
    const { app, handlerCalls } = appWith(db);
    const res = await request(app).post('/op').set('Idempotency-Key', 'key-00000003').send({}).expect(503);
    expect(res.body.code).toBe('COMMIT_STORE_UNAVAILABLE');
    expect(handlerCalls()).toBe(0);
  });

  it('does not store non-2xx results, so the client may retry with the same key', async () => {
    const db = fakeDb();
    const { app, handlerCalls } = appWith(db, 422);
    await request(app).post('/op').set('Idempotency-Key', 'key-00000004').send({}).expect(422);
    await request(app).post('/op').set('Idempotency-Key', 'key-00000004').send({}).expect(422);
    expect(handlerCalls()).toBe(2);
    expect(db.rows).toHaveLength(0);
  });
});
