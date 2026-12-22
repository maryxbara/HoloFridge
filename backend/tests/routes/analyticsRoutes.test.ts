/**
 * Analytics report (12 Oct): Free and Standard never reach a model; Premium's
 * headline and tip may only use the numbers it was sent, and everything that
 * is not a clean answer — invented number, failed call, no consent, the daily
 * limit — falls back without an error. Same request twice = one model call.
 */

import express from 'express';
import request from 'supertest';
import { acceptable, cacheKey, createAnalyticsRoutes, onlyKnownNumbers, REPORT_FEATURE_KEY, type AnalyticsDeps, type ReportRequest } from '../../src/routes/analyticsRoutes';
import { featureAllowedForPlan, featureLimitsForPlan } from '../../src/utils/userTier';

const BODY: ReportRequest = {
  period: 'week',
  goals: ['balanced', 'waste'],
  compare: true,
  language: 'en',
  range: { from: '2026-10-06', to: '2026-10-12' },
  numbers: { used: 9, wasted: 2, used_pct: 82, used_pct_change: 12, kcal_avg: 1380, kcal_target: 1400, days_on_track: 5, cooked: 2, bought: 4 },
};

function setup(over: Omit<Partial<AnalyticsDeps>, 'plan'> & { plan?: 'free' | 'standard' | 'premium' } = {}) {
  const store = new Map<string, unknown>();
  let used = 0;
  const call = jest.fn(async () => ({ data: { headline: 'You ate balanced on 5 of 7 days this week.', tip: 'Add eggs or yogurt to breakfast.' } }) as any);
  const spend = jest.fn(async () => {
    used += 1;
    return used > 3 ? { allowed: false, reason: 'limit_reached' as const } : { allowed: true };
  });
  const { plan: tier, ...rest } = over;
  const deps: AnalyticsDeps = {
    consent: async () => true,
    spend,
    call: call as any,
    cache: { get: async (k) => (store.get(k) as any) ?? null, set: async (k, v) => void store.set(k, v) },
    ...rest,
    plan: async () => tier ?? 'premium',
  };
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    req.user = { id: 'u1' };
    next();
  });
  app.use('/api/analytics', createAnalyticsRoutes(deps));
  return { app, call: (deps.call as jest.Mock) ?? call, spend: (deps.spend as jest.Mock) ?? spend };
}

describe('POST /api/analytics/report', () => {
  it.each(['free', 'standard'] as const)('%s: refused before anything else, zero model calls', async (plan) => {
    const { app, call, spend } = setup({ plan });
    await request(app).post('/api/analytics/report').send(BODY).expect(403);
    expect(call).not.toHaveBeenCalled();
    expect(spend).not.toHaveBeenCalled();
  });

  it('the matrix agrees: only Premium may spend, 3 a day', () => {
    expect(featureAllowedForPlan('free', REPORT_FEATURE_KEY)).toBe(false);
    expect(featureAllowedForPlan('standard', REPORT_FEATURE_KEY)).toBe(false);
    expect(featureAllowedForPlan('premium', REPORT_FEATURE_KEY)).toBe(true);
    expect(featureLimitsForPlan('premium', REPORT_FEATURE_KEY)).toMatchObject({ daily: 3 });
  });

  it('Premium: headline and tip from the model, numbers only in the prompt', async () => {
    const { app, call } = setup();
    const res = await request(app).post('/api/analytics/report').send(BODY).expect(200);
    expect(res.body.data).toEqual({ headline: 'You ate balanced on 5 of 7 days this week.', tip: 'Add eggs or yogurt to breakfast.' });
    const payload = (call.mock.calls[0] as any)[1];
    expect(payload.attribution).toEqual({ userId: 'u1', featureKey: REPORT_FEATURE_KEY });
    expect(JSON.parse(payload.user)).toEqual({ PERIOD: 'week', DAYS: 7, GOALS: ['balanced', 'waste'], COMPARE_WITH_PREVIOUS: true, NUMBERS: BODY.numbers });
  });

  it('a body with anything but numbers (a product name) is refused', async () => {
    const { app, call } = setup();
    await request(app).post('/api/analytics/report').send({ ...BODY, numbers: { ...BODY.numbers, lemons: 'Lemons' } }).expect(400);
    await request(app).post('/api/analytics/report').send({ ...BODY, products: ['Lemons'] }).expect(400);
    expect(call).not.toHaveBeenCalled();
  });

  it('an invented number falls back silently', async () => {
    const call = jest.fn(async () => ({ data: { headline: 'You ate balanced on 6 of 7 days.', tip: 'Buy 4 instead of 8.' } }) as any);
    const { app } = setup({ call: call as any });
    const res = await request(app).post('/api/analytics/report').send(BODY).expect(200);
    expect(res.body.data).toEqual({ fallback: true, reason: 'rejected' });
  });

  it('a failed or timed-out call falls back silently', async () => {
    const call = jest.fn(async () => {
      throw Object.assign(new Error('timeout'), { code: 'TIMEOUT' });
    });
    const { app } = setup({ call: call as any });
    const res = await request(app).post('/api/analytics/report').send(BODY).expect(200);
    expect(res.body.data).toEqual({ fallback: true, reason: 'provider' });
  });

  it('no AI consent falls back without a call', async () => {
    const { app, call } = setup({ consent: async () => false });
    const res = await request(app).post('/api/analytics/report').send(BODY).expect(200);
    expect(res.body.data.fallback).toBe(true);
    expect(call).not.toHaveBeenCalled();
  });

  it('the same report again comes from the cache: no call, no count', async () => {
    const { app, call, spend } = setup();
    await request(app).post('/api/analytics/report').send(BODY).expect(200);
    const again = await request(app).post('/api/analytics/report').send({ ...BODY, goals: ['waste', 'balanced'] }).expect(200);
    expect(again.body.data.cached).toBe(true);
    expect(call).toHaveBeenCalledTimes(1);
    expect(spend).toHaveBeenCalledTimes(1);
  });

  it('past 3 a day the fixed report shows, no error', async () => {
    const { app, call } = setup();
    for (let i = 0; i < 3; i++) await request(app).post('/api/analytics/report').send({ ...BODY, numbers: { ...BODY.numbers, cooked: i } }).expect(200);
    const fourth = await request(app).post('/api/analytics/report').send({ ...BODY, numbers: { ...BODY.numbers, cooked: 9 } }).expect(200);
    expect(fourth.body.data).toEqual({ fallback: true, reason: 'limit_reached' });
    expect(call).toHaveBeenCalledTimes(3);
  });
});

describe('number check', () => {
  it('accepts numbers as given, rounded, grouped or unsigned; rejects anything else', () => {
    expect(onlyKnownNumbers('Average 1 380 kcal, 82% used, down 12', [1380, 82, -12])).toBe(true);
    expect(onlyKnownNumbers('Average 1,380 kcal', [1380])).toBe(true);
    expect(onlyKnownNumbers('About 10.5 saved', [10.46])).toBe(true);
    expect(onlyKnownNumbers('You cooked 3 times', [2])).toBe(false);
    expect(onlyKnownNumbers('No numbers here.', [])).toBe(true);
  });

  it('rejects exclamation marks and medical words even with known numbers', () => {
    expect(acceptable({ headline: 'Great week!', tip: 'Keep going.' }, BODY)).toBe(false);
    expect(acceptable({ headline: 'This could treat your hunger.', tip: 'Eat well.' }, BODY)).toBe(false);
    expect(acceptable({ headline: 'You used 9 products in time over 7 days.', tip: 'Freeze bread early.' }, BODY)).toBe(true);
  });

  it('the cache key ignores goal and number order but not values', () => {
    expect(cacheKey('u1', BODY)).toBe(cacheKey('u1', { ...BODY, goals: ['waste', 'balanced'], numbers: Object.fromEntries(Object.entries(BODY.numbers).reverse()) }));
    expect(cacheKey('u1', BODY)).not.toBe(cacheKey('u1', { ...BODY, numbers: { ...BODY.numbers, used: 10 } }));
    expect(cacheKey('u1', BODY)).not.toBe(cacheKey('u2', BODY));
  });
});
