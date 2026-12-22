/* eslint-env jest */
/**
 * What the voice routes let through.
 *
 * This suite used to assert that the topic guard sat in front of text-to-speech,
 * the realtime session and all three cook-mode endpoints. Those routes now answer
 * 404 in production — Holo does not speak, nothing in the app calls them, and they
 * are the most expensive endpoints in the codebase per minute of use — so what
 * needs proving has changed. A topic guard on an unreachable route proves nothing;
 * that the route is unreachable, and that the refusal happens before any paid work,
 * is the whole point.
 *
 * So the three things asserted here are:
 *   - `/stt` is Premium-only, and reaches the controller for a Premium user
 *   - `/stt` is deliberately not topic-guarded, because audio is not yet text
 *   - the switched-off routes 404 without touching a controller or a cost check
 */
import express from 'express';
import request from 'supertest';

jest.mock('../../src/middlewares/rateLimitMiddleware', () => ({
  chatRateLimit: (req: any, res: any, next: any) => next(),
}));

jest.mock('../../src/middlewares/featureFlagMiddleware.js', () => ({
  requireFeatureFlag: () => (req: any, res: any, next: any) => next(),
}));

/**
 * The plan gate, stubbed so this suite can choose a plan per test.
 *
 * `requireFeature` and `requireAiCostCap` have their own coverage in
 * tests/utils/userTier.test.ts. What matters here is which middleware each route
 * carries and in what order, so both are recorded rather than reimplemented.
 */
const featureChecks: string[] = [];
const costCapChecks: string[] = [];
let allowedPlan: 'free' | 'premium' = 'premium';

jest.mock('../../src/middlewares/entitlementMiddleware', () => ({
  requireFeature: (featureKey: string) => (req: any, res: any, next: any) => {
    featureChecks.push(featureKey);
    if (allowedPlan !== 'premium') {
      return res.status(403).json({ success: false, featureKey, upgradeRequired: true });
    }
    req.recordUsage = async () => {};
    next();
  },
  requireAiCostCap: (featureKey: string) => (req: any, res: any, next: any) => {
    costCapChecks.push(featureKey);
    next();
  },
  requirePremium: () => (req: any, res: any, next: any) => next(),
  // Consent is a separate gate with its own reasons to refuse; this suite is
  // about which plan and cap checks each voice route carries.
  requireAiConsent: () => (req: any, res: any, next: any) => next(),
}));

const controllerCalls: string[] = [];

jest.mock('../../src/controllers/voiceController', () => {
  const answer = (path: string) => (req: any, res: any) => {
    controllerCalls.push(path);
    res.json({ ok: true, path });
  };
  return {
    voiceController: {
      speechToText: answer('stt'),
      parseItems: answer('parse-items'),
      textToSpeech: answer('tts'),
      createRealtimeSession: answer('realtime'),
      getRealtimeSessionStatus: answer('status'),
      closeRealtimeSession: answer('close'),
      startCookMode: answer('cook-start'),
      processCookModeCommand: answer('cook-cmd'),
      readStepAloud: answer('cook-read'),
    },
  };
});

import voiceRoutes from '../../src/routes/voiceRoutes';

const app = express();
app.use(express.json());
app.use('/voice', voiceRoutes);

beforeEach(() => {
  featureChecks.length = 0;
  costCapChecks.length = 0;
  controllerCalls.length = 0;
  allowedPlan = 'premium';
  process.env.TOPIC_GUARD_ENABLED = 'true';
  process.env.MODERATION_ENABLED = 'true';
});

describe('POST /voice/stt — the one live voice endpoint', () => {
  it('checks the transcription entitlement and the cost cap before the controller', async () => {
    const r = await request(app).post('/voice/stt').send({ audio: 'AAAA' });

    expect(r.status).toBe(200);
    expect(r.body.path).toBe('stt');
    expect(featureChecks).toEqual(['voice.transcribe']);
    expect(costCapChecks).toEqual(['voice.transcribe']);
  });

  it('refuses a plan that may not reach the paid transcriber', async () => {
    allowedPlan = 'free';

    const r = await request(app).post('/voice/stt').send({ audio: 'AAAA' });

    expect(r.status).toBe(403);
    expect(r.body.upgradeRequired).toBe(true);
    expect(controllerCalls).toEqual([]);
  });

  it('is deliberately not topic-guarded, because the audio is not yet text', async () => {
    // There is nothing to read at this point in the request. The transcript is
    // guarded where it is used — in chat and in parse-items. An off-scope field in
    // the body is therefore not grounds to refuse here.
    const r = await request(app)
      .post('/voice/stt')
      .send({ audio: 'AAAA', message: 'Who is the president?' });

    expect(r.status).toBe(200);
    expect(r.body.path).toBe('stt');
  });
});

/**
 * The routes that stay in the codebase and out of production.
 *
 * `disabledInProduction` reads its flag at import time, and both flags are unset in
 * the test environment exactly as they are in production, so these assert the real
 * default rather than a simulation of it. Turning one on is an env var and a deploy.
 */
describe('the voice routes that are switched off', () => {
  const switchedOff: Array<[string, 'post' | 'get' | 'delete', string]> = [
    ['text-to-speech', 'post', '/voice/tts'],
    ['realtime session', 'post', '/voice/realtime/session'],
    ['realtime session status', 'get', '/voice/realtime/session/abc'],
    ['realtime session close', 'delete', '/voice/realtime/session/abc'],
    ['cook mode start', 'post', '/voice/cook-mode/start'],
    ['cook mode command', 'post', '/voice/cook-mode/command'],
    ['cook mode read-step', 'post', '/voice/cook-mode/read-step'],
  ];

  it.each(switchedOff)('%s answers 404 and never reaches its controller', async (_name, method, path) => {
    const r = await (request(app) as any)[method](path).send({ message: 'Start cooking pasta' });

    expect(r.status).toBe(404);
    expect(controllerCalls).toEqual([]);
  });

  it.each(switchedOff)('%s is refused before any cost check runs', async (_name, method, path) => {
    // The switch is first in each chain on purpose: a call to a dead route should
    // cost a 404, not a rate-limit bucket, a moderation pass and a plan lookup on
    // its way to being refused anyway.
    await (request(app) as any)[method](path).send({ message: 'hello' });

    expect(costCapChecks).toEqual([]);
    expect(featureChecks).toEqual([]);
  });
});
