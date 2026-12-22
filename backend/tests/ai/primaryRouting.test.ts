/**
 * The primary switch (`AI_PRIMARY_MODEL`) and what it does to the legacy
 * `openai.chat.completions.create` call sites.
 *
 *   - default primary is gpt-6-luna: gpt-4o / gpt-4o-mini requests go to Luna
 *     with reasoning-model parameters, on the one Global client
 *   - when Luna fails, gpt-4o-mini answers on the same client with the
 *     caller's own parameters, except for photos
 *   - `AI_PRIMARY_MODEL=gpt-4o-mini` is the rollback: nothing changes, byte for byte
 *   - non-text models (whisper, dall-e, embeddings) are never touched
 */

const mockEnv: Record<string, string | undefined> = {};
jest.mock('../../src/config/env', () => ({ env: mockEnv }));

const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
jest.mock('../../src/utils/logger', () => ({ logger: mockLogger }));

// Billing is tested elsewhere; here it must only not get in the way.
jest.mock('../../src/utils/aiBilling', () => ({
  installAiBilling: (client: unknown) => client,
}));

const mockSdkCreate = jest.fn();
jest.mock('openai', () => {
  return {
    __esModule: true,
    default: jest.fn().mockImplementation((opts: { baseURL?: string }) => ({
      __baseURL: opts.baseURL,
      chat: { completions: { create: mockSdkCreate } },
      responses: { create: jest.fn() },
    })),
  };
});

import {
  __resetOpenAiClientsForTests,
  clientForModel,
  effectivePrimaryModel,
  getStandardClient,
  installPrimaryModelRouting,
  normalizeChatParamsForModel,
  secondModelFor,
} from '../../src/ai/providers/openai';

// The real class pulls Supabase in through the spend ledger; the router knows a
// refusal by its name, which is what this stands in for.
class PaidCallBlockedError extends Error {
  override name = 'PaidCallBlockedError';
  constructor(readonly reason: string, message: string, readonly feature: string) {
    super(message);
  }
}

function httpError(status: number): Error & { status: number } {
  const err = new Error(`http ${status}`) as Error & { status: number };
  err.status = status;
  return err;
}

const photoMessage = {
  role: 'user',
  content: [
    { type: 'text', text: 'what is this' },
    { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
  ],
};

const originalPrimary = process.env.AI_PRIMARY_MODEL;

function legacyClient() {
  const create = jest.fn(async (params: any) => ({ echoed: params }));
  const client = { chat: { completions: { create } } };
  return { client: installPrimaryModelRouting(client)!, original: create };
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetOpenAiClientsForTests();
  for (const k of Object.keys(mockEnv)) delete mockEnv[k];
  mockEnv.OPENAI_API_KEY = 'sk-standard';
  delete process.env.AI_PRIMARY_MODEL;
});

afterAll(() => {
  if (originalPrimary === undefined) delete process.env.AI_PRIMARY_MODEL;
  else process.env.AI_PRIMARY_MODEL = originalPrimary;
});

describe('effectivePrimaryModel', () => {
  it('is gpt-6-luna by default', () => {
    expect(effectivePrimaryModel()).toBe('gpt-6-luna');
  });

  it('rolls back to gpt-4o-mini when AI_PRIMARY_MODEL says so', () => {
    process.env.AI_PRIMARY_MODEL = 'gpt-4o-mini';
    expect(effectivePrimaryModel()).toBe('gpt-4o-mini');
  });

  it('keeps the default on an unknown value and logs once', () => {
    process.env.AI_PRIMARY_MODEL = 'gpt-9000';

    expect(effectivePrimaryModel()).toBe('gpt-6-luna');
    expect(effectivePrimaryModel()).toBe('gpt-6-luna');
    expect(mockLogger.error).toHaveBeenCalledTimes(1);
    // Names only, never values.
    expect(JSON.stringify(mockLogger.error.mock.calls[0])).not.toContain('sk-');
  });
});

describe('clientForModel and secondModelFor', () => {
  it('serves both models from the one Global client', () => {
    const standard = getStandardClient();
    expect(standard).not.toBeNull();
    expect(clientForModel('gpt-6-luna')).toBe(standard);
    expect(clientForModel('gpt-4o-mini')).toBe(standard);
    // Only ever built against api.openai.com (or OPENAI_BASE_URL) — no EU host.
    expect((standard as any).__baseURL).toBeUndefined();
  });

  it('has no client at all without OPENAI_API_KEY', () => {
    delete mockEnv.OPENAI_API_KEY;
    __resetOpenAiClientsForTests();
    expect(clientForModel('gpt-6-luna')).toBeNull();
  });

  it('gives Luna gpt-4o-mini as its second model, and nothing else gets one', () => {
    expect(secondModelFor('gpt-6-luna')).toBe('gpt-4o-mini');
    expect(secondModelFor('gpt-4o-mini')).toBeNull();
  });
});

describe('installPrimaryModelRouting', () => {
  it('answers every legacy request with gpt-4o-mini under the gpt-4o-mini rollback', async () => {
    process.env.AI_PRIMARY_MODEL = 'gpt-4o-mini';
    const { client, original } = legacyClient();
    const mini = { model: 'gpt-4o-mini', messages: [], temperature: 0.7, max_tokens: 500 };
    const retired = { ...mini, model: 'gpt-4o' };

    await client.chat.completions.create(mini as any);
    await client.chat.completions.create(retired as any);

    expect(original).toHaveBeenNthCalledWith(1, mini);
    expect(original).toHaveBeenNthCalledWith(2, mini);
    expect(mockSdkCreate).not.toHaveBeenCalled();
  });

  it('sends gpt-4o-mini requests to Luna on this (Global) client by default', async () => {
    const { client, original } = legacyClient();

    await client.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'hi' }],
      temperature: 0.7,
      max_tokens: 400,
    } as any);

    expect(original).toHaveBeenCalledTimes(1);
    expect(original.mock.calls[0][0]).toEqual({
      model: 'gpt-6-luna',
      messages: [{ role: 'user', content: 'hi' }],
      max_completion_tokens: 400,
      reasoning_effort: 'none',
    });
    expect(mockSdkCreate).not.toHaveBeenCalled();
  });

  it('answers with gpt-4o-mini and the caller\'s own parameters when Luna fails', async () => {
    const { client, original } = legacyClient();
    original.mockRejectedValueOnce(httpError(503));
    const params = { model: 'gpt-4o', messages: [{ role: 'user', content: 'hi' }], temperature: 0.7, max_tokens: 400 };

    const out: any = await client.chat.completions.create(params as any);

    expect(original.mock.calls.map((c) => c[0].model)).toEqual(['gpt-6-luna', 'gpt-4o-mini']);
    expect(out.echoed).toEqual({ ...params, model: 'gpt-4o-mini' });
    expect(mockLogger.warn).toHaveBeenCalledTimes(1);
  });

  it.each([400, 401, 403, 404])('answers with gpt-4o-mini when Luna is refused with %i', async (status) => {
    const { client, original } = legacyClient();
    original.mockRejectedValueOnce(httpError(status));

    await client.chat.completions.create({ model: 'gpt-4o-mini', messages: [] } as any);

    expect(original.mock.calls.map((c) => c[0].model)).toEqual(['gpt-6-luna', 'gpt-4o-mini']);
  });

  it('does not try gpt-4o-mini on a 422', async () => {
    const { client, original } = legacyClient();
    original.mockRejectedValueOnce(httpError(422));

    await expect(client.chat.completions.create({ model: 'gpt-4o-mini', messages: [] } as any)).rejects.toMatchObject({ status: 422 });
    expect(original).toHaveBeenCalledTimes(1);
  });

  it('never routes a paid-call refusal to gpt-4o-mini', async () => {
    const { client, original } = legacyClient();
    const refusal = new PaidCallBlockedError('plan_not_entitled', 'no', 'chat');
    original.mockRejectedValueOnce(refusal);

    await expect(client.chat.completions.create({ model: 'gpt-4o-mini', messages: [] } as any)).rejects.toBe(refusal);
    expect(original).toHaveBeenCalledTimes(1);
  });

  it('does not send a photo to gpt-4o-mini when Luna fails — it bills ~25k tokens a photo', async () => {
    const { client, original } = legacyClient();
    original.mockRejectedValueOnce(httpError(500));

    await expect(client.chat.completions.create({ model: 'gpt-4o', messages: [photoMessage] } as any)).rejects.toMatchObject({ status: 500 });
    expect(original.mock.calls.map((c) => c[0].model)).toEqual(['gpt-6-luna']);
  });

  it('redirects gpt-4o to Luna too', async () => {
    const { client, original } = legacyClient();

    await client.chat.completions.create({ model: 'gpt-4o', messages: [] } as any);

    expect(original).toHaveBeenCalledTimes(1);
    expect(original.mock.calls[0][0].model).toBe('gpt-6-luna');
  });

  it('never leaves this client — no second OpenAI project exists', async () => {
    const { client } = legacyClient();

    await client.chat.completions.create({ model: 'gpt-4o-mini', messages: [] } as any);

    expect(mockSdkCreate).not.toHaveBeenCalled();
  });

  it('never touches non-text models', async () => {
    const { client, original } = legacyClient();

    for (const model of ['whisper-1', 'gpt-4o-2024-08-06', 'text-embedding-3-small', 'o3-mini']) {
      await client.chat.completions.create({ model, messages: [] } as any);
    }

    expect(original).toHaveBeenCalledTimes(4);
    expect(original.mock.calls.map((c) => c[0].model)).toEqual(['whisper-1', 'gpt-4o-2024-08-06', 'text-embedding-3-small', 'o3-mini']);
  });

  it('is idempotent and tolerates null clients', () => {
    const { client } = legacyClient();
    const again = installPrimaryModelRouting(client);
    expect(again).toBe(client);
    expect(installPrimaryModelRouting(null)).toBeNull();
  });
});

describe('normalizeChatParamsForModel', () => {
  it('passes gpt-4o-mini parameters through unchanged', () => {
    const params = { model: 'gpt-4o-mini', temperature: 0.2, top_p: 0.9, max_tokens: 100, messages: [] };
    expect(normalizeChatParamsForModel(params, 'gpt-4o-mini')).toEqual(params);
  });

  it('removes sampling knobs and renames the ceiling for a reasoning model', () => {
    const out = normalizeChatParamsForModel(
      {
        model: 'gpt-4o',
        temperature: 0.2,
        top_p: 0.9,
        frequency_penalty: 0.1,
        presence_penalty: 0.1,
        logit_bias: { 1: 1 },
        max_tokens: 100,
        response_format: { type: 'json_object' },
        messages: [],
      },
      'gpt-6-luna',
    );

    expect(out).toEqual({
      model: 'gpt-6-luna',
      max_completion_tokens: 100,
      reasoning_effort: 'none',
      response_format: { type: 'json_object' },
      messages: [],
    });
  });

  it('keeps max_completion_tokens and holds the effort at none (19 Dec 2026: medium and high are off)', () => {
    const out = normalizeChatParamsForModel(
      { model: 'gpt-4o', max_tokens: 100, max_completion_tokens: 300, reasoning_effort: 'medium' },
      'gpt-6-luna',
    );
    expect(out).toMatchObject({ max_completion_tokens: 300, reasoning_effort: 'none' });
    expect(out).not.toHaveProperty('max_tokens');
  });
});
