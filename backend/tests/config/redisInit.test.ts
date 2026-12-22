/**
 * Redis startup: an instance that could not reach Redis at boot keeps trying
 * with a fresh client instead of living on in-memory fallback for good.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

type RedisModule = typeof import('../../src/config/redis');

function fakeClient(connect: () => Promise<void>) {
  return { connect: jest.fn(connect), on: jest.fn(), quit: jest.fn(async () => undefined) };
}

async function load(): Promise<{ redis: RedisModule; createClient: jest.Mock }> {
  const redis = await import('../../src/config/redis');
  const { createClient } = (await import('redis')) as unknown as { createClient: jest.Mock };
  return { redis, createClient };
}

describe('initRedis after a failed startup', () => {
  const url = process.env.REDIS_URL;

  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
    process.env.REDIS_URL = 'redis://localhost:6379';
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    if (url === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = url;
  });

  it('serves from memory, then connects with a fresh client a minute later', async () => {
    const { redis, createClient } = await load();
    createClient
      .mockImplementationOnce(() => fakeClient(async () => { throw new Error('Redis unreachable at startup'); }))
      .mockImplementationOnce(() => fakeClient(async () => undefined));

    await redis.initRedis();
    expect(redis.isRedisAvailable()).toBe(false);
    expect(createClient).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(redis.STARTUP_RETRY_INTERVAL_MS - 1);
    expect(createClient).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(1);
    expect(createClient).toHaveBeenCalledTimes(2);
    expect(redis.isRedisAvailable()).toBe(true);

    await jest.advanceTimersByTimeAsync(10 * redis.STARTUP_RETRY_INTERVAL_MS);
    expect(createClient).toHaveBeenCalledTimes(2);
  });

  it('keeps trying while Redis stays unreachable', async () => {
    const { redis, createClient } = await load();
    createClient.mockImplementation(() => fakeClient(async () => { throw new Error('Redis unreachable at startup'); }));

    await redis.initRedis();
    await jest.advanceTimersByTimeAsync(3 * redis.STARTUP_RETRY_INTERVAL_MS);
    expect(createClient).toHaveBeenCalledTimes(4);
    expect(redis.isRedisAvailable()).toBe(false);
  });

  it('a shutdown cancels the pending attempt', async () => {
    const { redis, createClient } = await load();
    createClient.mockImplementation(() => fakeClient(async () => { throw new Error('Redis unreachable at startup'); }));

    await redis.initRedis();
    await redis.shutdownRedis();
    await jest.advanceTimersByTimeAsync(5 * redis.STARTUP_RETRY_INTERVAL_MS);
    expect(createClient).toHaveBeenCalledTimes(1);
  });
});
