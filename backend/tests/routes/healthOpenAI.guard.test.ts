/* eslint-env jest */
/**
 * Who may spend a real OpenAI call to ask whether OpenAI is up.
 *
 * The probe is genuine — it reaches the API with a live key and is billed — so
 * the interesting assertion in every case below is whether the handler was
 * reached at all. A refusal that still ran the probe would be no refusal.
 *
 * Not the platform health check: Render polls /health and the container polls
 * /healthcheck. Both are unauthenticated, touch no provider, and are deliberately
 * left alone — gating this one must not be able to fail a deploy.
 */

import express from 'express';
import request from 'supertest';

const verifyToken = jest.fn();

// authMiddleware verifies with `auth.getClaims()`, not `auth.getUser()`, so the
// double has to answer the same call and in the same shape: the user id arrives
// as the `sub` claim.
jest.mock('../../src/config/supabase', () => ({
  supabase: { auth: { getClaims: (...args: any[]) => verifyToken(...args) } },
}));

/** A getClaims result for a signed-in user, as the middleware destructures it. */
const claimsFor = (userId: string) => ({
  data: { claims: { sub: userId, email: `${userId}@example.test` } },
  error: null,
});

jest.mock('../../src/utils/aiBilling', () => ({
  billRawCall: jest.fn(),
  setAiUsageUser: jest.fn(),
}));

import { requireHealthProbeAuth } from '../../src/routes/healthOpenAI';

/** Stands in for the real probe, so a leak through the guard is visible. */
const probe = jest.fn((_req: any, res: any) => res.json({ ok: true, probed: true }));

const app = express();
app.get('/api/ai/health/openai', requireHealthProbeAuth as any, probe as any);

const TOKEN = 'test-probe-token-value';

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.HEALTH_PROBE_TOKEN;
  process.env.ADMIN_USER_IDS = '';
});

describe('the operator token', () => {
  it('lets the probe run when the token matches', async () => {
    process.env.HEALTH_PROBE_TOKEN = TOKEN;

    const res = await request(app)
      .get('/api/ai/health/openai')
      .set('X-Health-Token', TOKEN);

    expect(res.status).toBe(200);
    expect(probe).toHaveBeenCalled();
  });

  it('refuses a wrong token of the same length', async () => {
    process.env.HEALTH_PROBE_TOKEN = TOKEN;

    const res = await request(app)
      .get('/api/ai/health/openai')
      .set('X-Health-Token', 'x'.repeat(TOKEN.length));

    expect(res.status).toBe(401);
    expect(probe).not.toHaveBeenCalled();
  });

  it('refuses a token of a different length without throwing', async () => {
    // timingSafeEqual rejects unequal buffers outright, so the length has to be
    // checked first; getting that wrong turns a wrong token into a 500.
    process.env.HEALTH_PROBE_TOKEN = TOKEN;

    const res = await request(app)
      .get('/api/ai/health/openai')
      .set('X-Health-Token', 'short');

    expect(res.status).toBe(401);
    expect(probe).not.toHaveBeenCalled();
  });

  /**
   * The case that would quietly reopen the endpoint: an unset variable read as
   * an empty secret that an empty header matches.
   */
  it('is not satisfied by an empty header when no token is configured', async () => {
    const res = await request(app)
      .get('/api/ai/health/openai')
      .set('X-Health-Token', '');

    expect(res.status).toBe(401);
    expect(probe).not.toHaveBeenCalled();
  });
});

describe('without a token', () => {
  it('refuses an anonymous request', async () => {
    const res = await request(app).get('/api/ai/health/openai');

    expect(res.status).toBe(401);
    expect(probe).not.toHaveBeenCalled();
  });

  it('refuses a signed-in user who is not an admin', async () => {
    verifyToken.mockResolvedValue(claimsFor('user-1'));
    process.env.ADMIN_USER_IDS = 'admin-1';

    const res = await request(app)
      .get('/api/ai/health/openai')
      .set('Authorization', 'Bearer some-user-jwt');

    expect(res.status).toBe(403);
    expect(probe).not.toHaveBeenCalled();
  });

  it('lets a named admin through', async () => {
    verifyToken.mockResolvedValue(claimsFor('admin-1'));
    process.env.ADMIN_USER_IDS = 'admin-1';

    const res = await request(app)
      .get('/api/ai/health/openai')
      .set('Authorization', 'Bearer admin-jwt');

    expect(res.status).toBe(200);
    expect(probe).toHaveBeenCalled();
  });

  /**
   * Neither variable configured denies everyone, rather than falling open — the
   * state a fresh environment is in before anyone sets anything.
   */
  it('denies everyone when no admins are named either', async () => {
    verifyToken.mockResolvedValue(claimsFor('user-1'));

    const res = await request(app)
      .get('/api/ai/health/openai')
      .set('Authorization', 'Bearer some-user-jwt');

    expect(res.status).toBe(403);
    expect(probe).not.toHaveBeenCalled();
  });
});
