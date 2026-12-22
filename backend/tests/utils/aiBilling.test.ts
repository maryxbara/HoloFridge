/**
 * The billing wrapper.
 *
 * Every paid model call in this codebase goes through a client wrapped by
 * `installAiBilling`, because two thirds of the ~109 call sites are in helpers
 * that never receive a user id and threading one into all of them would mean
 * changing services that have no other reason to change. The user therefore
 * arrives out of band, in an AsyncLocalStorage context opened per request.
 *
 * What has to hold:
 *   - a call inside a request context is written to the ledger
 *   - a call outside one, or by a guest, is not — and does not blow up
 *   - the wrapper never changes what the caller gets back, and never throws
 *     into the caller when the ledger write fails
 *   - streamed responses are billed for what actually streamed
 *   - every wrapped endpoint asks the paid-call guard before spending
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));

/**
 * The guard is stubbed to allow, and asserted on separately below.
 *
 * These tests are about what gets billed, and the guard sits in front of every
 * wrapped method: unmocked it reads a plan through the Supabase stub, sees no row,
 * resolves 'free' and refuses every call in the file — so the suite would be
 * testing the gate and nothing else. What it may not do is stop checking that the
 * gate is there at all, which is why `assertPaidCallAllowed` is a `jest.fn` rather
 * than a no-op: the last test in each block asserts it was consulted.
 *
 * Its own behaviour — the plan, quota, rate, cap and ceiling chain — is covered in
 * tests/utils/paidCallGuard.test.ts.
 */
jest.mock('../../src/utils/paidCallGuard', () => ({
  assertPaidCallAllowed: jest.fn(() => Promise.resolve()),
  isPaidCallBlocked: (err: unknown) => (err as any)?.name === 'PaidCallBlockedError',
}));

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/utils/aiCostEstimator', () => {
  const actual = jest.requireActual('../../src/utils/aiCostEstimator');
  return {
    ...actual,
    recordAiCost: jest.fn(() => Promise.resolve({ costEur: 0.01, withinCap: true })),
    recordAiSpend: jest.fn(() => Promise.resolve({ costEur: 0.05, withinCap: true })),
  };
});

import { installAiBilling, __testables } from '../../src/utils/aiBilling';
import { recordAiCost, recordAiSpend } from '../../src/utils/aiCostEstimator';
import { runWithAiUsageContext, setAiUsageUser } from '../../src/utils/aiUsageContext';
import { assertPaidCallAllowed } from '../../src/utils/paidCallGuard';

const mockRecordAiCost = recordAiCost as jest.Mock;
const mockRecordAiSpend = recordAiSpend as jest.Mock;
const mockAssertPaidCallAllowed = assertPaidCallAllowed as jest.Mock;

/** What the guard hands back for a user's call: the reservation the bill must settle. */
const RES = { userId: 'user-1', periodMonth: '2026-10-01', amountEur: 0.01 };

/** A stand-in with the shape of the OpenAI SDK, recording what it was called with. */
function fakeClient(overrides: Record<string, any> = {}) {
  const calls: any[] = [];
  const client: any = {
    calls,
    chat: {
      completions: {
        create: jest.fn(async (params: any) => {
          calls.push(params);
          if (overrides.chatResult) return overrides.chatResult(params);
          return {
            model: 'gpt-4o-mini',
            usage: { prompt_tokens: 1000, completion_tokens: 500 },
            choices: [{ message: { content: 'hi' } }],
          };
        }),
      },
    },
    images: {
      generate: jest.fn(async () => ({ data: [{ url: 'https://img' }] })),
    },
    audio: {
      transcriptions: { create: jest.fn(async () => ({ text: 'hello there', duration: 30 })) },
      speech: { create: jest.fn(async () => ({ ok: true })) },
    },
    embeddings: {
      create: jest.fn(async () => ({ model: 'text-embedding-3-small', usage: { prompt_tokens: 800 } })),
    },
  };
  return client;
}

/** Let the fire-and-forget ledger write settle before asserting on it. */
const flush = () => new Promise((resolve) => setImmediate(resolve));

async function asUser(userId: string | undefined, fn: () => Promise<any>): Promise<any> {
  return runWithAiUsageContext({ userId, featureKey: 'test.feature' }, fn);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAssertPaidCallAllowed.mockResolvedValue(RES);
});

describe('chat completions', () => {
  it('bills the user in the surrounding request context', async () => {
    const client = installAiBilling(fakeClient())!;

    await asUser('user-1', () => (client as any).chat.completions.create({ model: 'gpt-4o-mini' }));
    await flush();

    expect(mockRecordAiCost).toHaveBeenCalledWith('user-1', 'test.feature', 'gpt-4o-mini', 1000, 500, 0, RES);
  });

  it('passes the cached part of the prompt on, so it is billed at the cached rate', async () => {
    const client = installAiBilling(
      fakeClient({
        chatResult: () => ({
          model: 'gpt-4o-mini',
          usage: { prompt_tokens: 3000, completion_tokens: 200, prompt_tokens_details: { cached_tokens: 2048 } },
          choices: [{ message: { content: 'hi' } }],
        }),
      }),
    )!;

    await asUser('user-1', () => (client as any).chat.completions.create({ model: 'gpt-4o-mini' }));
    await flush();

    expect(mockRecordAiCost).toHaveBeenCalledWith('user-1', 'test.feature', 'gpt-4o-mini', 3000, 200, 2048, RES);
  });

  it('returns the response untouched', async () => {
    const client = installAiBilling(fakeClient())!;

    const result = await asUser('user-1', () =>
      (client as any).chat.completions.create({ model: 'gpt-4o-mini' }),
    );

    expect(result.choices[0].message.content).toBe('hi');
  });

  it('bills nothing for a guest, and still answers them', async () => {
    mockAssertPaidCallAllowed.mockResolvedValue(undefined);
    const client = installAiBilling(fakeClient())!;

    const result = await asUser(undefined, () =>
      (client as any).chat.completions.create({ model: 'gpt-4o-mini' }),
    );
    await flush();

    expect(result.choices[0].message.content).toBe('hi');
    expect(mockRecordAiCost).not.toHaveBeenCalled();
  });

  it('works outside any request context at all', async () => {
    // Background jobs and scripts run with no store. The call must still work.
    mockAssertPaidCallAllowed.mockResolvedValue(undefined);
    const client = installAiBilling(fakeClient())!;

    const result = await (client as any).chat.completions.create({ model: 'gpt-4o-mini' });
    await flush();

    expect(result.choices[0].message.content).toBe('hi');
    expect(mockRecordAiCost).not.toHaveBeenCalled();
  });

  it('picks up a user attached to the context after it was opened', async () => {
    // This is the real sequence: the context middleware opens the store before
    // auth runs, and auth fills the user in once it knows who is calling.
    const client = installAiBilling(fakeClient())!;

    await runWithAiUsageContext({ featureKey: 'test.feature' }, async () => {
      setAiUsageUser('user-late');
      await (client as any).chat.completions.create({ model: 'gpt-4o-mini' });
    });
    await flush();

    expect(mockRecordAiCost).toHaveBeenCalledWith(
      'user-late',
      'test.feature',
      'gpt-4o-mini',
      1000,
      500,
      0,
      RES,
    );
  });

  it('does not let a failed ledger write reach the caller', async () => {
    mockRecordAiCost.mockRejectedValueOnce(new Error('database is down'));
    const client = installAiBilling(fakeClient())!;

    const result = await asUser('user-1', () =>
      (client as any).chat.completions.create({ model: 'gpt-4o-mini' }),
    );
    await flush();

    expect(result.choices[0].message.content).toBe('hi');
  });

  it('lets a failing model call fail, and bills nothing for it', async () => {
    const client = installAiBilling(
      fakeClient({
        chatResult: () => {
          throw new Error('rate limited');
        },
      }),
    )!;

    await expect(
      asUser('user-1', () => (client as any).chat.completions.create({ model: 'gpt-4o-mini' })),
    ).rejects.toThrow('rate limited');
    await flush();

    expect(mockRecordAiCost).not.toHaveBeenCalled();
    // The reservation goes back in full.
    expect(mockRecordAiSpend).toHaveBeenCalledWith('user-1', 'test.feature', 'gpt-4o-mini', 0, RES);
  });

  it('installs only once, so a client wrapped twice bills once', async () => {
    const client = fakeClient();
    installAiBilling(client);
    installAiBilling(client);

    await asUser('user-1', () => (client as any).chat.completions.create({ model: 'gpt-4o-mini' }));
    await flush();

    expect(mockRecordAiCost).toHaveBeenCalledTimes(1);
  });
});

describe('streaming', () => {
  /** An SDK-like Stream: async-iterable, with other members that must survive. */
  function fakeStream(chunks: any[]) {
    return {
      controller: { abort: jest.fn() },
      async *[Symbol.asyncIterator]() {
        for (const chunk of chunks) yield chunk;
      },
    };
  }

  function streamingClient(chunks: any[]) {
    return installAiBilling(
      fakeClient({ chatResult: () => fakeStream(chunks) }),
      'openai',
    )!;
  }

  it('asks OpenAI for the usage chunk and bills the reported tokens', async () => {
    const client = streamingClient([
      { choices: [{ delta: { content: 'hel' } }] },
      { choices: [{ delta: { content: 'lo' } }] },
      { choices: [], usage: { prompt_tokens: 40, completion_tokens: 9 } },
    ]);

    const text: string[] = [];
    await asUser('user-1', async () => {
      const stream = await (client as any).chat.completions.create({
        model: 'gpt-4o-mini',
        stream: true,
        messages: [{ role: 'user', content: 'hi' }],
      });
      for await (const chunk of stream) {
        text.push(chunk?.choices?.[0]?.delta?.content ?? '');
      }
    });
    await flush();

    expect(text.join('')).toBe('hello');
    expect((client as any).calls[0].stream_options).toEqual({ include_usage: true });
    expect(mockRecordAiCost).toHaveBeenCalledWith('user-1', 'test.feature', 'gpt-4o-mini', 40, 9, 0, RES);
  });

  it('falls back to an estimate when the provider sends no usage', async () => {
    const client = streamingClient([
      { choices: [{ delta: { content: 'a'.repeat(400) } }] },
    ]);

    await asUser('user-1', async () => {
      const stream = await (client as any).chat.completions.create({
        model: 'llama-3.1-8b-instant',
        stream: true,
        messages: [{ role: 'user', content: 'b'.repeat(80) }],
      });
      for await (const _ of stream) {
        // drain
      }
    });
    await flush();

    // 80 chars in, 400 out, at ~4 characters per token.
    expect(mockRecordAiCost).toHaveBeenCalledWith(
      'user-1',
      'test.feature',
      'llama-3.1-8b-instant',
      20,
      100,
      0,
      RES,
    );
  });

  it('reads Groq usage out of its final chunk', async () => {
    const client = installAiBilling(
      fakeClient({
        chatResult: () =>
          fakeStream([
            { choices: [{ delta: { content: 'hi' } }] },
            { choices: [], x_groq: { usage: { prompt_tokens: 12, completion_tokens: 3 } } },
          ]),
      }),
      'groq',
    )!;

    await asUser('user-1', async () => {
      const stream = await (client as any).chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        stream: true,
      });
      for await (const _ of stream) {
        // drain
      }
    });
    await flush();

    expect(mockRecordAiCost).toHaveBeenCalledWith(
      'user-1',
      'test.feature',
      'llama-3.3-70b-versatile',
      12,
      3,
      0,
      RES,
    );
    // Groq is not sent stream_options — it reports usage without being asked.
    expect((client as any).calls[0].stream_options).toBeUndefined();
  });

  it('bills a stream the caller abandoned halfway', async () => {
    const client = streamingClient([
      { choices: [{ delta: { content: 'one' } }] },
      { choices: [{ delta: { content: 'two' } }] },
      { choices: [], usage: { prompt_tokens: 40, completion_tokens: 9 } },
    ]);

    await asUser('user-1', async () => {
      const stream = await (client as any).chat.completions.create({
        model: 'gpt-4o-mini',
        stream: true,
        messages: [{ role: 'user', content: 'hi' }],
      });
      for await (const _ of stream) {
        break; // client hung up after the first chunk
      }
    });
    await flush();

    // The tokens produced before the break were still paid for.
    expect(mockRecordAiCost).toHaveBeenCalledTimes(1);
  });

  it('keeps the rest of the Stream object reachable', async () => {
    const client = streamingClient([{ choices: [{ delta: { content: 'x' } }] }]);

    await asUser('user-1', async () => {
      const stream = await (client as any).chat.completions.create({
        model: 'gpt-4o-mini',
        stream: true,
      });
      expect(typeof stream.controller.abort).toBe('function');
    });
  });
});

describe('the endpoints that are not billed by the token', () => {
  it('bills image generation per image', async () => {
    const client = installAiBilling(fakeClient())!;

    await asUser('user-1', () =>
      (client as any).images.generate({ model: 'dall-e-3', quality: 'hd' }),
    );
    await flush();

    expect(mockRecordAiSpend).toHaveBeenCalledWith(
      'user-1',
      'test.feature',
      'dall-e-3',
      expect.any(Number),
      RES,
    );
    expect(mockRecordAiSpend.mock.calls[0][3]).toBeGreaterThan(0);
  });

  it('bills transcription using the reported duration', async () => {
    const client = installAiBilling(fakeClient())!;

    await asUser('user-1', () =>
      (client as any).audio.transcriptions.create({ model: 'whisper-1' }),
    );
    await flush();

    expect(mockRecordAiSpend).toHaveBeenCalledWith(
      'user-1',
      'test.feature',
      'whisper-1',
      expect.any(Number),
      RES,
    );
  });

  it('bills a token-billed transcription by its reported tokens, not by the minute', async () => {
    const raw = fakeClient();
    raw.audio.transcriptions.create = jest.fn(async () => ({
      text: 'two litres of milk',
      usage: { type: 'tokens', input_tokens: 100_000, output_tokens: 0 },
    }));
    const billed = installAiBilling(raw)!;

    await asUser('user-1', () =>
      (billed as any).audio.transcriptions.create({ model: 'gpt-4o-mini-transcribe' }),
    );
    await flush();

    // 100k audio tokens at $1.25 per 1M = $0.125 = €0.115
    expect(mockRecordAiSpend).toHaveBeenCalledWith('user-1', 'test.feature', 'gpt-4o-mini-transcribe', expect.any(Number), RES);
    expect(mockRecordAiSpend.mock.calls[0][3]).toBeCloseTo(0.125 * 0.92, 6);
  });

  it('bills speech by the length of the text it was given', async () => {
    const client = installAiBilling(fakeClient())!;

    await asUser('user-1', () =>
      (client as any).audio.speech.create({ model: 'tts-1', input: 'x'.repeat(5000) }),
    );
    await flush();

    expect(mockRecordAiSpend.mock.calls[0][3]).toBeGreaterThan(0);
  });

  it('bills embeddings as input tokens only', async () => {
    const client = installAiBilling(fakeClient())!;

    await asUser('user-1', () => (client as any).embeddings.create({ input: 'text' }));
    await flush();

    expect(mockRecordAiCost).toHaveBeenCalledWith(
      'user-1',
      'test.feature',
      'text-embedding-3-small',
      800,
      0,
      0,
      RES,
    );
  });
});

/**
 * The guard is the reason the billing wrapper is the right place for it: whoever
 * adds a call site next year is gated by the same wrapper that bills them, without
 * having to know either exists. That only holds if every wrapped endpoint asks.
 */
describe('the paid-call guard', () => {
  const endpoints: Array<[string, (client: any) => Promise<unknown>]> = [
    ['chat.completions', (c) => c.chat.completions.create({ model: 'gpt-4o-mini' })],
    ['images.generate', (c) => c.images.generate({ model: 'dall-e-3' })],
    ['audio.transcriptions', (c) => c.audio.transcriptions.create({ model: 'whisper-1' })],
    ['audio.speech', (c) => c.audio.speech.create({ model: 'tts-1', input: 'hi' })],
    ['embeddings', (c) => c.embeddings.create({ input: 'text' })],
  ];

  it.each(endpoints)('is consulted before %s spends anything', async (_name, call) => {
    const client = installAiBilling(fakeClient())!;

    await asUser('user-1', () => call(client) as Promise<any>);

    expect(mockAssertPaidCallAllowed).toHaveBeenCalledTimes(1);
  });

  it.each(endpoints)('makes no call and bills nothing when %s is refused', async (_name, call) => {
    const blocked = Object.assign(new Error('cap reached'), { name: 'PaidCallBlockedError' });
    mockAssertPaidCallAllowed.mockRejectedValue(blocked);

    const client = installAiBilling(fakeClient())!;

    await expect(asUser('user-1', () => call(client) as Promise<any>)).rejects.toThrow('cap reached');
    await flush();

    // The refusal has to land before the provider, not after it. A guard that runs
    // in parallel with the call it is guarding stops a second call and pays for the
    // first, which is the failure this ordering exists to prevent.
    expect((client as any).calls).toHaveLength(0);
    expect(mockRecordAiCost).not.toHaveBeenCalled();
    expect(mockRecordAiSpend).not.toHaveBeenCalled();
  });
});

/**
 * The €2.00 limit holds only if no call can cost more than it reserved. So what
 * matters is that the reservation is never below the bill, for the shapes of
 * call the app actually makes.
 */
describe('the worst case each call reserves', () => {
  const reservedFor = () => mockAssertPaidCallAllowed.mock.calls[0][0].reserveEur as number;

  it('covers a full chat bill: the prompt, an image and the whole output ceiling', async () => {
    const prompt = 'Сирники з родзинками, 2 порції. '.repeat(200);
    const client = installAiBilling(
      fakeClient({
        chatResult: (params: any) => ({
          model: 'gpt-4o-mini',
          // As much as the provider could bill: a large image, every output token.
          usage: { prompt_tokens: 48_200 + Math.ceil(prompt.length / 2), completion_tokens: params.max_tokens },
          choices: [{ message: { content: 'hi' } }],
        }),
      }),
    )!;

    await asUser('user-1', () =>
      (client as any).chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } }] },
        ],
      }),
    );
    await flush();

    const [, , model, tokensIn, tokensOut, cached] = mockRecordAiCost.mock.calls[0];
    expect(reservedFor()).toBeGreaterThanOrEqual(__testables.estimateCostEur(model, tokensIn, tokensOut, cached));
  });

  it('reserves against the clamped output ceiling, not an absurd request', async () => {
    const client = installAiBilling(fakeClient())!;

    await asUser('user-1', () =>
      (client as any).chat.completions.create({ model: 'gpt-4o-mini', max_tokens: 1_000_000, messages: [] }),
    );

    // A million output tokens on gpt-4o-mini would be about €0.55.
    expect(reservedFor()).toBeLessThan(0.01);
    expect((client as any).calls[0].max_tokens).toBeLessThan(1_000_000);
  });

  it('reserves the most a gpt-4o-mini-transcribe call can bill, its whole token window', async () => {
    const client = installAiBilling(fakeClient())!;

    await asUser('user-1', () => (client as any).audio.transcriptions.create({ model: 'gpt-4o-mini-transcribe' }));

    // 16,000 tokens in at $1.25 and 2,000 out at $5 per 1M.
    expect(reservedFor()).toBeCloseTo(((16_000 * 1.25 + 2_000 * 5) / 1e6) * 0.92, 8);
  });

  it('reserves the exact price of an image before drawing it', async () => {
    const client = installAiBilling(fakeClient())!;

    await asUser('user-1', () => (client as any).images.generate({ model: 'dall-e-3', quality: 'hd' }));
    await flush();

    expect(reservedFor()).toBeCloseTo(mockRecordAiSpend.mock.calls[0][3], 10);
  });
});

describe('clients that were never configured', () => {
  it('accepts a null client, because a missing API key yields one', () => {
    expect(installAiBilling(null)).toBeNull();
    expect(installAiBilling(undefined)).toBeUndefined();
  });

  it('skips endpoints an SDK does not have', async () => {
    // The Groq SDK has no images or embeddings; installing must not throw.
    const groqLike: any = {
      chat: { completions: { create: jest.fn(async () => ({ model: 'llama-3.1-8b', usage: {} })) } },
    };

    expect(() => installAiBilling(groqLike, 'groq')).not.toThrow();
    await asUser('user-1', () => groqLike.chat.completions.create({}));
    await flush();

    expect(mockRecordAiCost).toHaveBeenCalledWith('user-1', 'test.feature', 'llama-3.1-8b', 0, 0, 0, RES);
  });
});
