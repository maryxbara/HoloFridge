/* eslint-env jest */
/**
 * What happens to a background job when Redis will not accept it.
 *
 * BullMQ requires `maxmemory-policy noeviction`, because under `allkeys-lru` the
 * key Redis drops to make room can be a queued job — work that exists nowhere
 * else, lost silently. The cost of that correctness is that a *connected* Redis
 * starts refusing writes with OOM once it fills, instead of quietly evicting.
 *
 * Enqueue had no handling for that. A full Redis would have turned into a 500 on
 * whichever request happened to ask for background work — recipe image
 * generation, in practice — even though the queue is not what the caller was
 * waiting for. The module already knew how to run a job in-process when there
 * was no Redis at all; a Redis that refuses the write is the same problem.
 */

const add = jest.fn();

jest.mock('bullmq', () => ({
  Queue: jest.fn().mockImplementation(() => ({ add, close: jest.fn() })),
  Worker: jest.fn().mockImplementation(() => ({ on: jest.fn(), close: jest.fn() })),
}));

const logged: Array<{ level: string; msg: string }> = [];
jest.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: (_o: any, msg?: string) => logged.push({ level: 'info', msg: msg ?? String(_o) }),
    warn: (_o: any, msg?: string) => logged.push({ level: 'warn', msg: msg ?? String(_o) }),
    error: (_o: any, msg?: string) => logged.push({ level: 'error', msg: msg ?? String(_o) }),
  },
}));

process.env.REDIS_URL = 'redis://localhost:6379';

import { enqueueJob, registerWorker } from '../../src/jobs/queue';

/** The error a `noeviction` Redis returns once it is out of memory. */
const oom = () =>
  new Error("OOM command not allowed when used memory > 'maxmemory'.");

/** Let the un-awaited inline handler settle. */
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  jest.clearAllMocks();
  logged.length = 0;
});

describe('when Redis accepts the job', () => {
  it('queues it and does not run it in-process', async () => {
    const handler = jest.fn().mockResolvedValue(undefined);
    registerWorker('accepts-queue', handler);
    add.mockResolvedValue({ id: '1' });

    await enqueueJob('accepts-queue', { recipeId: 'r1' });
    await flush();

    expect(add).toHaveBeenCalledTimes(1);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('when Redis refuses the write with OOM', () => {
  it('does not make the caller fail', async () => {
    registerWorker('oom-queue', jest.fn().mockResolvedValue(undefined));
    add.mockRejectedValue(oom());

    await expect(enqueueJob('oom-queue', { recipeId: 'r1' })).resolves.toBeUndefined();
  });

  it('still does the work, in-process, with the same payload', async () => {
    const handler = jest.fn().mockResolvedValue(undefined);
    registerWorker('oom-work-queue', handler);
    add.mockRejectedValue(oom());

    await enqueueJob('oom-work-queue', { recipeId: 'r1' });
    await flush();

    expect(handler).toHaveBeenCalledWith({ recipeId: 'r1' });
  });

  it('says so, so a full Redis is visible rather than merely survived', async () => {
    registerWorker('oom-log-queue', jest.fn().mockResolvedValue(undefined));
    add.mockRejectedValue(oom());

    await enqueueJob('oom-log-queue', { recipeId: 'r1' });

    expect(logged).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ level: 'warn', msg: expect.stringContaining('inline') }),
      ]),
    );
  });

  it('does not fail the caller when the inline job itself throws', async () => {
    registerWorker('oom-throw-queue', jest.fn().mockRejectedValue(new Error('render failed')));
    add.mockRejectedValue(oom());

    await expect(enqueueJob('oom-throw-queue', { recipeId: 'r1' })).resolves.toBeUndefined();
    await flush();

    expect(logged).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ level: 'error', msg: expect.stringContaining('Inline job failed') }),
      ]),
    );
  });

  it('reports a dropped job when nothing is registered to run it', async () => {
    add.mockRejectedValue(oom());

    await expect(enqueueJob('unregistered-queue', { recipeId: 'r1' })).resolves.toBeUndefined();

    expect(logged).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ level: 'error', msg: expect.stringContaining('dropped') }),
      ]),
    );
  });
});
