/**
 * Redis memory check: a Sentry warning at 80% of holo-redis, never a throw.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/config/redis', () => ({
  acquireLock: jest.fn(),
  getRedisClient: jest.fn(),
  isRedisAvailable: jest.fn(),
}));

jest.mock('@sentry/node', () => ({
  captureMessage: jest.fn(),
}));

import * as Sentry from '@sentry/node';

import { acquireLock, getRedisClient, isRedisAvailable } from '../../src/config/redis';
import { logger } from '../../src/utils/logger';
import {
  INTERVAL_MS,
  msUntilNextRun,
  runRedisMemoryCheck,
  scheduleRedisMemoryCheck,
} from '../../src/jobs/redisMemoryCheck';

const mockAcquireLock = acquireLock as jest.Mock;
const mockGetRedisClient = getRedisClient as jest.Mock;
const mockIsRedisAvailable = isRedisAvailable as jest.Mock;
const mockCaptureMessage = Sentry.captureMessage as jest.Mock;

const MB = 1024 * 1024;

function infoMemory(fields: Record<string, number>): string {
  return ['# Memory', ...Object.entries(fields).map(([k, v]) => `${k}:${v}`), ''].join('\r\n');
}

function redisWith(info: string | Error) {
  const client = {
    info: jest.fn(async () => {
      if (info instanceof Error) throw info;
      return info;
    }),
  };
  mockGetRedisClient.mockReturnValue(client);
  return client;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAcquireLock.mockResolvedValue(true);
  mockIsRedisAvailable.mockReturnValue(true);
});

describe('runRedisMemoryCheck', () => {
  it('stays quiet below 80%', async () => {
    redisWith(infoMemory({ used_memory: 100 * MB, maxmemory: 256 * MB }));
    await runRedisMemoryCheck();
    expect(mockCaptureMessage).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('warns in Sentry and the log at 80% or more, with one fingerprint', async () => {
    redisWith(infoMemory({ used_memory: Math.round(210.7 * MB), maxmemory: 256 * MB }));
    await runRedisMemoryCheck();
    expect(mockCaptureMessage).toHaveBeenCalledWith(
      'Redis memory 82.3% (210.7 / 256 MB) — upgrade holo-redis in Render, keep noeviction',
      { level: 'warning', fingerprint: ['redis-memory-80'] },
    );
    expect(logger.warn).toHaveBeenCalledWith({ pct: 82.3, usedMb: 210.7, limitMb: 256 }, expect.any(String));
  });

  it('warns at exactly 80%', async () => {
    redisWith(infoMemory({ used_memory: Math.ceil(0.8 * 256 * MB), maxmemory: 256 * MB }));
    await runRedisMemoryCheck();
    expect(mockCaptureMessage).toHaveBeenCalledTimes(1);
  });

  it('reads used_memory, not used_memory_peak or used_memory_rss', async () => {
    redisWith(
      infoMemory({ used_memory_rss: 250 * MB, used_memory_peak: 250 * MB, used_memory: 10 * MB, maxmemory: 256 * MB }),
    );
    await runRedisMemoryCheck();
    expect(mockCaptureMessage).not.toHaveBeenCalled();
  });

  it('assumes 256 MB when maxmemory is 0', async () => {
    redisWith(infoMemory({ used_memory: 220 * MB, maxmemory: 0 }));
    await runRedisMemoryCheck();
    expect(mockCaptureMessage).toHaveBeenCalledWith(expect.stringContaining('(220 / 256 MB)'), expect.any(Object));
  });

  it('assumes 256 MB when maxmemory is missing', async () => {
    redisWith(infoMemory({ used_memory: 220 * MB }));
    await runRedisMemoryCheck();
    expect(mockCaptureMessage).toHaveBeenCalledWith(expect.stringContaining('(220 / 256 MB)'), expect.any(Object));
  });

  it('logs an error and does not report 0% when used_memory is missing', async () => {
    redisWith(infoMemory({ maxmemory: 256 * MB }));
    await runRedisMemoryCheck();
    expect(mockCaptureMessage).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('locks on the 15-minute bucket for 840 s', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(7 * INTERVAL_MS + 123_456);
    redisWith(infoMemory({ used_memory: 1, maxmemory: 256 * MB }));
    await runRedisMemoryCheck();
    expect(mockAcquireLock).toHaveBeenCalledWith('lock:redis-mem:7', 840);
    (Date.now as jest.Mock).mockRestore();
  });

  it('does nothing when another instance holds the lock', async () => {
    mockAcquireLock.mockResolvedValue(false);
    const client = redisWith(infoMemory({ used_memory: 250 * MB, maxmemory: 256 * MB }));
    await runRedisMemoryCheck();
    expect(client.info).not.toHaveBeenCalled();
    expect(mockCaptureMessage).not.toHaveBeenCalled();
  });

  it('does nothing when Redis is gone', async () => {
    mockGetRedisClient.mockReturnValue(null);
    await runRedisMemoryCheck();
    mockIsRedisAvailable.mockReturnValue(false);
    const client = redisWith(infoMemory({ used_memory: 250 * MB, maxmemory: 256 * MB }));
    await runRedisMemoryCheck();
    expect(client.info).not.toHaveBeenCalled();
    expect(mockCaptureMessage).not.toHaveBeenCalled();
  });

  it('logs and swallows a failing INFO instead of throwing', async () => {
    redisWith(new Error('connection lost'));
    await expect(runRedisMemoryCheck()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(mockCaptureMessage).not.toHaveBeenCalled();
  });

  it('logs and swallows a failing lock instead of throwing', async () => {
    mockAcquireLock.mockRejectedValue(new Error('boom'));
    await expect(runRedisMemoryCheck()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});

describe('msUntilNextRun', () => {
  it('waits for 30 s past the next quarter-hour', () => {
    expect(msUntilNextRun(5 * INTERVAL_MS)).toBe(30_000);
    expect(msUntilNextRun(5 * INTERVAL_MS + 30_000)).toBe(INTERVAL_MS);
    expect(msUntilNextRun(5 * INTERVAL_MS + 60_000)).toBe(INTERVAL_MS - 30_000);
    expect(msUntilNextRun(6 * INTERVAL_MS - 1)).toBe(30_001);
  });

  it('puts every run inside the same bucket on every instance', () => {
    for (const boot of [0, 1, 29_999, 30_000, 299_999, INTERVAL_MS - 1]) {
      const firstRun = 3 * INTERVAL_MS + boot + msUntilNextRun(3 * INTERVAL_MS + boot);
      expect(firstRun % INTERVAL_MS).toBe(30_000);
    }
  });
});

describe('scheduleRedisMemoryCheck', () => {
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('runs once per window, aligned to the quarter-hour, without drifting', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(10 * INTERVAL_MS + 5 * 60_000);
    redisWith(infoMemory({ used_memory: 1, maxmemory: 256 * MB }));

    scheduleRedisMemoryCheck();
    await jest.advanceTimersByTimeAsync(10 * 60_000);
    expect(mockAcquireLock).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(30_000);
    expect(mockAcquireLock).toHaveBeenCalledTimes(1);
    expect(mockAcquireLock).toHaveBeenLastCalledWith('lock:redis-mem:11', 840);

    await jest.advanceTimersByTimeAsync(4 * INTERVAL_MS);
    expect(mockAcquireLock).toHaveBeenCalledTimes(5);
    expect(mockAcquireLock).toHaveBeenLastCalledWith('lock:redis-mem:15', 840);
    expect(Date.now() % INTERVAL_MS).toBe(30_000);
  });
});
