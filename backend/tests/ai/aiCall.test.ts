/**
 * The router's promises, one test each (B4.2):
 *   - gpt-6-luna gets one attempt, then gpt-4o-mini answers; two calls at most;
 *     a photo gets one call and never reaches gpt-4o-mini
 *   - under the gpt-4o-mini rollback: one retry on a 5xx, then 503 — OpenAI is
 *     the only provider, nothing stands behind gpt-4o-mini
 *   - a paid-call refusal is a verdict: re-thrown, never retried, never routed
 *   - a 4xx is final: no retry, no fallback
 *   - schema tasks are validated with zod and reject what the schema forbids
 *   - request shaping follows the model: reasoning effort for Luna,
 *     temperature only for the gpt-4o family
 *
 * The provider is mocked at the module seam the router actually uses, so the
 * assertions are about what the router did, not about what OpenAI returned.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/ai/telemetry', () => ({
  recordAiCall: jest.fn(),
  recordFallbackUsed: jest.fn(),
}));

const mockResponsesCreate = jest.fn();
const mockEffectivePrimary = jest.fn(() => 'gpt-4o-mini');
const mockClientFor = jest.fn((_model: string): unknown => ({ responses: { create: mockResponsesCreate } }));
// Same contract as the real provider; its own rules are tested in primaryRouting.test.ts.
jest.mock('../../src/ai/providers/openai', () => ({
  clientForModel: (model: string) => mockClientFor(model),
  effectivePrimaryModel: () => mockEffectivePrimary(),
  secondModelFor: (primary: string) => (primary === 'gpt-6-luna' ? 'gpt-4o-mini' : null),
}));

import { aiCall, __testables } from '../../src/ai/aiCall';
import { AiCallError } from '../../src/ai/errors';
import { recordAiCall, recordFallbackUsed } from '../../src/ai/telemetry';
import { PaidCallBlockedError } from '../../src/utils/paidCallGuard';
import { MEAL_PHOTO_JSON_SCHEMA } from '../../src/ai/schemas';

const mockRecordAiCall = recordAiCall as jest.Mock;
const mockRecordFallback = recordFallbackUsed as jest.Mock;

function ok(text: string, tokens = { input_tokens: 10, output_tokens: 5 }) {
  return { output_text: text, usage: tokens };
}

function httpError(status: number): Error & { status: number } {
  const err = new Error(`http ${status}`) as Error & { status: number };
  err.status = status;
  return err;
}

const PHOTO = { base64: 'AAAA', mimeType: 'image/jpeg' };

const validMealPhoto = JSON.stringify({
  is_food: true,
  items: [
    {
      name: 'вівсянка',
      name_en: 'oatmeal',
      grams_estimate: 250,
      confidence: 'med',
      barcode_visible: null,
      matches_inventory_hint: null,
    },
  ],
});

beforeAll(() => {
  __testables.setSleep(async () => undefined);
});

afterAll(() => {
  __testables.setSleep(null);
});

beforeEach(() => {
  jest.clearAllMocks();
  mockResponsesCreate.mockReset();
  mockEffectivePrimary.mockReturnValue('gpt-4o-mini');
  mockClientFor.mockImplementation(() => ({ responses: { create: mockResponsesCreate } }));
});

function modelsCalled(): string[] {
  return mockResponsesCreate.mock.calls.map((c) => c[0].model);
}

describe('gpt-6-luna primary, gpt-4o-mini second', () => {
  beforeEach(() => {
    mockEffectivePrimary.mockReturnValue('gpt-6-luna');
  });

  it('answers with Luna when Luna answers', async () => {
    mockResponsesCreate.mockResolvedValue(ok('hello'));

    const result = await aiCall('chat', { user: 'hi' });

    expect(result).toMatchObject({ text: 'hello', model: 'gpt-6-luna', provider: 'openai', fallbackUsed: false });
    expect(modelsCalled()).toEqual(['gpt-6-luna']);
  });

  it('gives Luna one attempt on a 5xx, then answers with gpt-4o-mini', async () => {
    mockResponsesCreate.mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce(ok('from mini'));

    const result = await aiCall('chat', { user: 'hi' });

    expect(result).toMatchObject({ text: 'from mini', model: 'gpt-4o-mini', provider: 'openai', fallbackUsed: true });
    expect(modelsCalled()).toEqual(['gpt-6-luna', 'gpt-4o-mini']);
    expect(mockRecordFallback).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'chat', from: 'gpt-6-luna', to: 'gpt-4o-mini', reason: 'http_503' }),
    );
  });

  it.each([400, 401, 403, 404])('answers with gpt-4o-mini when Luna is refused with %i', async (status) => {
    mockResponsesCreate.mockRejectedValueOnce(httpError(status)).mockResolvedValueOnce(ok('from mini'));

    const result = await aiCall('chat', { user: 'hi' });

    expect(result.model).toBe('gpt-4o-mini');
    expect(modelsCalled()).toEqual(['gpt-6-luna', 'gpt-4o-mini']);
  });

  it('does not try gpt-4o-mini on a 422', async () => {
    mockResponsesCreate.mockRejectedValue(httpError(422));

    const err = await aiCall('chat', { user: 'hi' }).catch((e) => e);

    expect(err.code).toBe('PROVIDER_UNAVAILABLE');
    expect(modelsCalled()).toEqual(['gpt-6-luna']);
  });

  it('is 503 after two calls when both are down — there is no third provider', async () => {
    mockResponsesCreate.mockRejectedValue(httpError(500));

    const err = await aiCall('chat', { user: 'hi' }).catch((e) => e);

    expect(err.code).toBe('PROVIDER_UNAVAILABLE');
    expect(err.httpStatus).toBe(503);
    expect(modelsCalled()).toEqual(['gpt-6-luna', 'gpt-4o-mini']);
    expect(mockRecordAiCall.mock.calls.every((c) => c[0].provider === 'openai')).toBe(true);
  });

  it('gives a photo one Luna call and no gpt-4o-mini — it bills ~25k tokens a photo', async () => {
    mockResponsesCreate.mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce(ok(validMealPhoto));

    const err = await aiCall('meal_photo', { user: 'x', images: [PHOTO] }).catch((e) => e);

    expect(err.code).toBe('PROVIDER_UNAVAILABLE');
    expect(modelsCalled()).toEqual(['gpt-6-luna']);
    expect(mockRecordFallback).not.toHaveBeenCalled();
  });

  it('still answers a photo with Luna when Luna answers', async () => {
    mockResponsesCreate.mockResolvedValue(ok(validMealPhoto));

    const result = await aiCall<{ items: unknown[] }>('meal_photo', { user: 'x', images: [PHOTO] });

    expect(result.model).toBe('gpt-6-luna');
    expect(result.data.items).toHaveLength(1);
  });

  it('answers with gpt-4o-mini when Luna has no client', async () => {
    mockClientFor.mockImplementation((model: string) =>
      model === 'gpt-6-luna' ? null : { responses: { create: mockResponsesCreate } },
    );
    mockResponsesCreate.mockResolvedValue(ok('from mini'));

    const result = await aiCall('chat', { user: 'hi' });

    expect(result.model).toBe('gpt-4o-mini');
    expect(modelsCalled()).toEqual(['gpt-4o-mini']);
  });

  it('never routes a paid-call refusal to gpt-4o-mini', async () => {
    const refusal = new PaidCallBlockedError('plan_not_entitled', 'no', 'chat');
    mockResponsesCreate.mockRejectedValue(refusal);

    const err = await aiCall('chat', { user: 'hi' }).catch((e) => e);

    expect(err).toBe(refusal);
    expect(modelsCalled()).toEqual(['gpt-6-luna']);
    expect(mockRecordFallback).not.toHaveBeenCalled();
  });

  it('does not ask gpt-4o-mini to redo an answer that failed the schema', async () => {
    mockResponsesCreate.mockResolvedValue(ok('not json'));

    const err = await aiCall('recipe_generate', { user: 'soup' }).catch((e) => e);

    expect(err.code).toBe('SCHEMA_INVALID');
    expect(modelsCalled()).toEqual(['gpt-6-luna']);
  });
});

describe('retry (gpt-4o-mini rollback)', () => {
  it('retries once on a 5xx and returns the second answer', async () => {
    mockResponsesCreate.mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce(ok('hello'));

    const result = await aiCall('chat', { user: 'hi' });

    expect(result.text).toBe('hello');
    expect(result.fallbackUsed).toBe(false);
    expect(mockResponsesCreate).toHaveBeenCalledTimes(2);
    expect(mockRecordAiCall.mock.calls.map((c) => c[0].outcome)).toEqual(['retry', 'ok']);
  });

  it('does not retry a 4xx', async () => {
    mockResponsesCreate.mockRejectedValue(httpError(400));

    const err = await aiCall('chat', { user: 'hi' }).catch((e) => e);

    expect(err).toBeInstanceOf(AiCallError);
    expect(err.code).toBe('PROVIDER_UNAVAILABLE');
    expect(mockResponsesCreate).toHaveBeenCalledTimes(1);
  });

  it('passes the task timeout to the SDK call', async () => {
    mockResponsesCreate.mockResolvedValue(ok('x'));

    await aiCall('legacy_text', { user: 'soup' });

    expect(mockResponsesCreate.mock.calls[0][1]).toEqual({ timeout: 30_000 });
  });
});

describe('no third provider (gpt-4o-mini rollback)', () => {
  it('is 503 PROVIDER_UNAVAILABLE for chat when the primary stays down', async () => {
    mockResponsesCreate.mockRejectedValue(httpError(500));

    const err = await aiCall('chat', { user: 'hi', system: 'be brief' }).catch((e) => e);

    expect(err.code).toBe('PROVIDER_UNAVAILABLE');
    expect(err.httpStatus).toBe(503);
    expect(mockResponsesCreate).toHaveBeenCalledTimes(2);
    expect(mockRecordFallback).not.toHaveBeenCalled();
  });

  it('is 503 for meal_photo when the primary stays down', async () => {
    mockResponsesCreate.mockRejectedValue(httpError(500));

    const err = await aiCall('meal_photo', { user: 'what is this', images: [PHOTO] }).catch((e) => e);

    expect(err.code).toBe('PROVIDER_UNAVAILABLE');
    expect(err.httpStatus).toBe(503);
    expect(mockResponsesCreate).toHaveBeenCalledTimes(1);
    expect(mockRecordFallback).not.toHaveBeenCalled();
  });

  it('every call is reported as the openai provider', async () => {
    mockResponsesCreate.mockRejectedValueOnce(httpError(500)).mockResolvedValueOnce(ok('hello'));

    await aiCall('chat', { user: 'hi' });

    expect(mockRecordAiCall.mock.calls.every((c) => c[0].provider === 'openai')).toBe(true);
  });
});

describe('paid-call refusals', () => {
  it('re-throws the refusal untouched and does not retry or route around it', async () => {
    const refusal = new PaidCallBlockedError('plan_not_entitled', 'no', 'chat');
    mockResponsesCreate.mockRejectedValue(refusal);

    const err = await aiCall('chat', { user: 'hi' }).catch((e) => e);

    expect(err).toBe(refusal);
    expect(mockResponsesCreate).toHaveBeenCalledTimes(1);
    expect(mockRecordAiCall).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'blocked', reason: 'plan_not_entitled' }));
  });
});

describe('schemas', () => {
  it('returns validated data for a schema task', async () => {
    mockResponsesCreate.mockResolvedValue(ok(validMealPhoto));

    const result = await aiCall<{ items: unknown[] }>('meal_photo', { user: 'x', images: [PHOTO] });

    expect(result.data.items).toHaveLength(1);
  });

  it('rejects a kcal field the model invented (nutrition never comes from the model)', async () => {
    const withKcal = JSON.stringify({ ...JSON.parse(validMealPhoto), kcal: 420 });
    mockResponsesCreate.mockResolvedValue(ok(withKcal));

    const err = await aiCall('meal_photo', { user: 'x', images: [PHOTO] }).catch((e) => e);

    expect(err.code).toBe('SCHEMA_INVALID');
    expect(err.httpStatus).toBe(502);
    expect(err.message).not.toContain('420');
    expect(mockResponsesCreate).toHaveBeenCalledTimes(1);
  });

  it('rejects non-JSON for a schema task without retrying', async () => {
    mockResponsesCreate.mockResolvedValue(ok('Sure! Here is your recipe...'));

    const err = await aiCall('recipe_generate', { user: 'soup' }).catch((e) => e);

    expect(err.code).toBe('SCHEMA_INVALID');
    expect(mockResponsesCreate).toHaveBeenCalledTimes(1);
  });

  it('strips a markdown fence before parsing jsonMode output', async () => {
    mockResponsesCreate.mockResolvedValue(ok('```json\n{"a":1}\n```'));

    const result = await aiCall<{ a: number }>('legacy_text', { user: 'x', jsonMode: true });

    expect(result.data).toEqual({ a: 1 });
  });

  it('refuses images on a text task before calling anything', async () => {
    const err = await aiCall('chat', { user: 'x', images: [PHOTO] }).catch((e) => e);

    expect(err.code).toBe('BAD_REQUEST');
    expect(mockResponsesCreate).not.toHaveBeenCalled();
  });
});

describe('request shaping', () => {
  const schema = { name: 'meal_photo', jsonSchema: MEAL_PHOTO_JSON_SCHEMA, zod: {} as any };

  it('sends a strict json_schema format for schema tasks', () => {
    const req = __testables.buildResponsesRequest({
      task: 'meal_photo',
      model: 'gpt-4o-mini',
      payload: { user: 'x', images: [PHOTO] },
      schema,
      maxOutputTokens: 800,
    });

    expect(req.text).toEqual({ format: { type: 'json_schema', name: 'meal_photo', strict: true, schema: MEAL_PHOTO_JSON_SCHEMA } });
    expect(req.max_output_tokens).toBe(800);
    const user = (req.input as any[]).find((m) => m.role === 'user');
    expect(user.content[1]).toMatchObject({ type: 'input_image', image_url: 'data:image/jpeg;base64,AAAA' });
  });

  it('keeps temperature and skips reasoning for gpt-4o-mini', () => {
    const req = __testables.buildResponsesRequest({
      task: 'chat',
      model: 'gpt-4o-mini',
      payload: { user: 'x', temperature: 0.3 },
      schema: undefined,
      maxOutputTokens: 500,
    });

    expect(req).toMatchObject({ model: 'gpt-4o-mini', temperature: 0.3 });
    expect(req).not.toHaveProperty('reasoning');
  });

  it('drops temperature and sets the task effort for gpt-6-luna', () => {
    const req = __testables.buildResponsesRequest({
      task: 'recipe_generate',
      model: 'gpt-6-luna',
      payload: { user: 'x', temperature: 0.9 },
      schema: undefined,
      maxOutputTokens: 500,
    });

    expect(req).toMatchObject({ model: 'gpt-6-luna', reasoning: { effort: 'none' } });
    expect(req).not.toHaveProperty('temperature');
  });

  it('answers with the primary, under either primary', () => {
    expect(__testables.chooseModels('chat').model).toBe('gpt-4o-mini');

    mockEffectivePrimary.mockReturnValue('gpt-6-luna');
    expect(__testables.chooseModels('chat').model).toBe('gpt-6-luna');
  });
});

describe('chat_route (19 Dec 2026: Luna answers it too)', () => {
  it('routes on Luna while Luna is the primary', async () => {
    mockEffectivePrimary.mockReturnValue('gpt-6-luna');
    mockResponsesCreate.mockResolvedValue(ok('{"intent_label":"FALLBACK"}'));

    const result = await aiCall('chat_route', { user: 'what can I cook?', temperature: 0.1 });

    expect(result).toMatchObject({ model: 'gpt-6-luna', fallbackUsed: false });
    expect(modelsCalled()).toEqual(['gpt-6-luna']);
    expect(mockResponsesCreate.mock.calls[0][0]).toMatchObject({ reasoning: { effort: 'none' } });
  });

  it('retries gpt-4o-mini itself under the gpt-4o-mini rollback', async () => {
    mockResponsesCreate.mockRejectedValueOnce(httpError(500)).mockResolvedValueOnce(ok('{}'));

    await aiCall('chat_route', { user: 'hi' });

    expect(modelsCalled()).toEqual(['gpt-4o-mini', 'gpt-4o-mini']);
  });
});
