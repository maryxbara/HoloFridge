/**
 * /api/consent and /api/me/entitlements (S8): versioned AI consent, separate
 * health consent whose revocation disconnects, the health connection flag
 * behind the consent guard, and the entitlement read per tier.
 */

const mockGetUserPlan = jest.fn();
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  ...jest.requireActual('../../src/utils/userTier'),
  getUserPlan: (...args: unknown[]) => mockGetUserPlan(...args),
}));

type Row = Record<string, any>;
const settings: Row[] = [];

function builder() {
  const filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'update' | 'insert' = 'select';
  let payload: Row = {};
  let single: 'single' | 'maybe' | null = null;
  const run = () => {
    const matched = settings.filter((r) => filters.every((f) => f(r)));
    let data: Row[];
    if (op === 'select') data = matched.map((r) => ({ ...r }));
    else if (op === 'update') {
      for (const r of matched) Object.assign(r, payload);
      data = matched.map((r) => ({ ...r }));
    } else {
      settings.push({ ...payload });
      data = [{ ...payload }];
    }
    if (single === 'single') return { data: data[0] ?? null, error: data[0] ? null : { code: 'PGRST116' } };
    if (single === 'maybe') return { data: data[0] ?? null, error: null };
    return { data, error: null };
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    update: (p: Row) => ((op = 'update'), (payload = p), b),
    insert: (p: Row) => ((op = 'insert'), (payload = p), b),
    single: () => ((single = 'single'), b),
    maybeSingle: () => ((single = 'maybe'), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
jest.mock('../../src/config/supabase', () => ({ supabase: { from: () => builder() } }));

import express from 'express';
import request from 'supertest';
import { consentRoutes } from '../../src/routes/consentRoutes';
import { meRoutes } from '../../src/routes/meRoutes';
import { AI_CONSENT_VERSION, HEALTH_CONSENT_VERSION } from '../../src/consent/versions';

function appAs(userId: string | null) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  app.use('/api/consent', consentRoutes);
  app.use('/api/me', meRoutes);
  return app;
}

beforeEach(() => {
  settings.splice(0, settings.length);
  mockGetUserPlan.mockResolvedValue('premium');
});

describe('GET /api/consent', () => {
  it('401 signed out; a user with no row gets nulls and the current versions + processors', async () => {
    await request(appAs(null)).get('/api/consent').expect(401);
    const res = await request(appAs('u1')).get('/api/consent').expect(200);
    expect(res.body.data.ai).toMatchObject({ accepted: null, version: null, current_version: AI_CONSENT_VERSION, needs_update: false });
    expect(res.body.data.ai.processors.map((p: any) => p.key)).toEqual(['openai_eu', 'google_vision', 'fatsecret', 'open_food_facts', 'usda']);
    expect(res.body.data.health).toMatchObject({ accepted: false, connected: false, current_version: HEALTH_CONSENT_VERSION });
  });

  it('flags needs_update when an older AI consent version is stored', async () => {
    settings.push({ user_id: 'u1', ai_consent_accepted: true, ai_consent_version: '2025-01' });
    const res = await request(appAs('u1')).get('/api/consent').expect(200);
    expect(res.body.data.ai.needs_update).toBe(true);
  });
});

describe('POST /api/consent/ai', () => {
  it('creates the settings row, stamps the time server-side and stores the version', async () => {
    const res = await request(appAs('u1')).post('/api/consent/ai').send({ accepted: true, at: '1999-01-01T00:00:00Z' }).expect(200);
    expect(res.body.data.ai.accepted).toBe(true);
    expect(res.body.data.ai.version).toBe(AI_CONSENT_VERSION);
    expect(settings[0].ai_consent_at).not.toBe('1999-01-01T00:00:00Z');
    expect(settings[0].ai_consent_version).toBe(AI_CONSENT_VERSION);
  });

  it('a decline is stored as false (not null), and an unknown version is refused', async () => {
    settings.push({ user_id: 'u1', ai_consent_accepted: true, ai_consent_version: AI_CONSENT_VERSION });
    const res = await request(appAs('u1')).post('/api/consent/ai').send({ accepted: false }).expect(200);
    expect(res.body.data.ai.accepted).toBe(false);
    expect(settings[0].ai_consent_accepted).toBe(false);
    const bad = await request(appAs('u1')).post('/api/consent/ai').send({ accepted: true, version: 'draft-9' }).expect(400);
    expect(bad.body.code).toBe('UNKNOWN_CONSENT_VERSION');
    await request(appAs('u1')).post('/api/consent/ai').send({ accepted: 'yes' }).expect(400);
  });

  it('an app still on the 2026-10 text can record consent, and is flagged for the new text', async () => {
    const res = await request(appAs('u1')).post('/api/consent/ai').send({ accepted: true, version: '2026-10' }).expect(200);
    expect(settings[0].ai_consent_version).toBe('2026-10');
    expect(res.body.data.ai).toMatchObject({ accepted: true, version: '2026-10', current_version: AI_CONSENT_VERSION, needs_update: true });
  });
});

describe('POST /api/consent/health and /health/connection', () => {
  it('connection is refused without consent (fails closed), allowed after, and revoking disconnects', async () => {
    const app = appAs('u1');
    const refused = await request(app).post('/api/consent/health/connection').send({ connected: true }).expect(403);
    expect(refused.body.code).toBe('HEALTH_CONSENT_REQUIRED');

    const granted = await request(app).post('/api/consent/health').send({ accepted: true }).expect(200);
    expect(granted.body.data.health).toMatchObject({ accepted: true, connected: false, version: HEALTH_CONSENT_VERSION });

    await request(app).post('/api/consent/health/connection').send({ connected: true }).expect(204);
    expect(settings[0].health_connected).toBe(true);
    expect(settings[0].health_connected_at).toBeTruthy();

    const revoked = await request(app).post('/api/consent/health').send({ accepted: false }).expect(200);
    expect(revoked.body.data.health).toMatchObject({ accepted: false, connected: false });
    expect(settings[0].health_connected).toBe(false);
    expect(settings[0].health_connected_at).toBeNull();

    await request(app).post('/api/consent/health/connection').send({ connected: true }).expect(403);
  });

  it('health consent never touches the AI consent columns', async () => {
    settings.push({ user_id: 'u1', ai_consent_accepted: true, ai_consent_version: AI_CONSENT_VERSION });
    await request(appAs('u1')).post('/api/consent/health').send({ accepted: true }).expect(200);
    expect(settings[0].ai_consent_accepted).toBe(true);
    expect(settings[0].ai_consent_version).toBe(AI_CONSENT_VERSION);
  });
});

describe('GET /api/me/entitlements', () => {
  it('Premium has every upgrade feature and the photo meal limits; Standard has kcal + swaps + widgets; Free has widgets only', async () => {
    const premium = await request(appAs('u1')).get('/api/me/entitlements').expect(200);
    expect(premium.body.data.tier).toBe('premium');
    expect(premium.body.data.features).toEqual({
      kcal: true,
      foods_search: true,
      recipe_swaps: true,
      photo_meal: true,
      activity: true,
      meal_plan: true,
      recipes_widget: true,
      recipe_adapt: true,
    });
    expect(premium.body.data.limits).toMatchObject({ photo_meal_daily: 8, photo_meal_monthly: 150, receipt_monthly: 80 });
    expect(premium.body.data.consent.health.accepted).toBe(false);

    mockGetUserPlan.mockResolvedValue('standard');
    const standard = await request(appAs('u2')).get('/api/me/entitlements').expect(200);
    expect(standard.body.data.features).toMatchObject({ kcal: true, recipe_swaps: true, photo_meal: false, activity: true, meal_plan: true, recipe_adapt: false, recipes_widget: false });
    expect(standard.body.data.limits.photo_meal_daily).toBeUndefined();

    mockGetUserPlan.mockResolvedValue('free');
    const free = await request(appAs('u3')).get('/api/me/entitlements').expect(200);
    expect(free.body.data.features).toMatchObject({ kcal: false, photo_meal: false, activity: true, meal_plan: true, recipes_widget: false, recipe_adapt: false });
  });

  it('503 when the plan cannot be resolved; 401 signed out', async () => {
    mockGetUserPlan.mockRejectedValue(new Error('down'));
    await request(appAs('u1')).get('/api/me/entitlements').expect(503);
    await request(appAs(null)).get('/api/me/entitlements').expect(401);
  });
});
