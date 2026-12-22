/**
 * `/api/gemini/*` is the path the released iOS 1.0.1 and Android 1.0.0 clients
 * call for recipe generation and title translation. Since Holo upgrade S2 the
 * model behind it is whatever `aiCall('legacy_text')` resolves; the gates in
 * front of it must not have moved in the process:
 *
 *   - a user who declined AI is refused with 403 AI_CONSENT_REQUIRED before any
 *     model is reached
 *   - a consenting Premium user is answered through aiCall
 *   - a router error becomes a status, not an unhandled rejection
 */

jest.mock('../../src/middlewares/featureFlagMiddleware', () => ({
  requireFeatureFlag: () => (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserTier: jest.fn(() => Promise.resolve('premium')),
  getUserPlan: jest.fn(() => Promise.resolve('premium')),
  canUseFeatureServer: jest.fn(() => Promise.resolve({ allowed: true, planId: 'premium' })),
  checkAiCostCap: jest.fn(() => Promise.resolve({ allowed: true })),
  featureLimitPeriods: jest.fn(() => ['monthly']),
  incrementUsageServer: jest.fn(() => Promise.resolve(1)),
}));

jest.mock('../../src/utils/aiConsent', () => ({
  hasAiConsent: jest.fn(),
}));

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const mockAiCall = jest.fn();
jest.mock('../../src/ai/aiCall', () => ({
  aiCall: (...args: unknown[]) => mockAiCall(...args),
}));

import express from 'express';
import request from 'supertest';

import geminiProxyRoutes from '../../src/routes/geminiProxyRoutes';
import { AiCallError } from '../../src/ai/errors';
import { hasAiConsent } from '../../src/utils/aiConsent';

const mockHasAiConsent = hasAiConsent as jest.Mock;

const app = express();
app.use(express.json());
app.use((req: any, _res, next) => {
  req.user = { id: 'user-1' };
  next();
});
app.use('/api/gemini', geminiProxyRoutes);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('a user who declined AI', () => {
  beforeEach(() => mockHasAiConsent.mockResolvedValue(false));

  it('is refused on generate-recipe before any model call', async () => {
    const r = await request(app).post('/api/gemini/generate-recipe').send({ ingredients: ['eggs'] });

    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ success: false, code: 'AI_CONSENT_REQUIRED' });
    expect(mockAiCall).not.toHaveBeenCalled();
  });

  it('is refused on translate-recipe-names before any model call', async () => {
    const r = await request(app)
      .post('/api/gemini/translate-recipe-names')
      .send({ names: ['Borscht'], targetLanguage: 'uk' });

    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ success: false, code: 'AI_CONSENT_REQUIRED' });
    expect(mockAiCall).not.toHaveBeenCalled();
  });
});

describe('a consenting Premium user', () => {
  beforeEach(() => mockHasAiConsent.mockResolvedValue(true));

  it('gets a recipe through aiCall legacy_text', async () => {
    mockAiCall.mockResolvedValue({ text: '{"title":"Omelette"}', model: 'gpt-4o-mini', provider: 'openai' });

    const r = await request(app).post('/api/gemini/generate-recipe').send({ ingredients: ['eggs'] });

    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, data: { text: '{"title":"Omelette"}' } });
    expect(mockAiCall).toHaveBeenCalledTimes(1);
    expect(mockAiCall.mock.calls[0][0]).toBe('legacy_text');
    expect(mockAiCall.mock.calls[0][1]).toMatchObject({ temperature: 0.9, maxOutputTokens: 2048 });
  });

  it('gets translations through aiCall legacy_text in JSON mode', async () => {
    mockAiCall.mockResolvedValue({ text: '{"Borscht":"Борщ"}', model: 'gpt-4o-mini', provider: 'openai' });

    const r = await request(app)
      .post('/api/gemini/translate-recipe-names')
      .send({ names: ['Borscht'], targetLanguage: 'uk' });

    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, data: { translations: { Borscht: 'Борщ' } } });
    expect(mockAiCall.mock.calls[0][0]).toBe('legacy_text');
    expect(mockAiCall.mock.calls[0][1]).toMatchObject({ jsonMode: true });
  });

  it('turns a router outage into the router status rather than a crash', async () => {
    mockAiCall.mockRejectedValue(new AiCallError('PROVIDER_UNAVAILABLE', 'legacy_text', 'down'));

    const r = await request(app).post('/api/gemini/generate-recipe').send({ ingredients: ['eggs'] });

    expect(r.status).toBe(503);
    expect(r.body.success).toBe(false);
  });

  it('still validates the body before spending', async () => {
    const r = await request(app).post('/api/gemini/generate-recipe').send({});

    expect(r.status).toBe(400);
    expect(mockAiCall).not.toHaveBeenCalled();
  });
});
