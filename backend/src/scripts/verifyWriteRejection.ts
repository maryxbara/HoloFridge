/**
 * Does a Redis that refuses writes degrade, or fail requests?
 *
 * `noeviction` is the policy BullMQ requires, and its consequence is that a full
 * instance answers every write with `OOM command not allowed`. Reads keep
 * working, which is what makes the failure mode interesting: the cache is still
 * readable, so the question is only whether each write path treats a refusal as
 * "carry on without Redis" or lets it reach the caller.
 *
 * Reading the try/catch blocks is not the same as running them, so this drives
 * the real modules against a real Redis held over its maxmemory:
 *
 *   redis-server --port 6399 --maxmemory 3mb --maxmemory-policy noeviction --save ''
 *   # fill it, then CONFIG SET maxmemory 1mb so every write is refused
 *   npx tsx src/scripts/verifyWriteRejection.ts redis://127.0.0.1:6399
 *
 * The URL is an argument rather than REDIS_URL because `config/env.ts` loads
 * `.env` with `override: true` and would otherwise replace it — which it did,
 * silently sending the first run at the dev instance on localhost:6379.
 *
 * It writes, and it expects to be refused, so it declines to run against
 * anything that is not loopback.
 */

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

/** TOLERATED means the path carried on without Redis; FAILED means it did not. */
async function report(id: string, message: string, data: Record<string, unknown>) {
  const verdict = data.tolerated === true ? 'TOLERATED' : data.tolerated === false ? 'FAILED' : 'INFO';
  console.log(`[${verdict}] ${id} ${message} ${JSON.stringify(data)}`);
}

async function main() {
  const url = process.argv[2];
  if (!url) {
    console.error('Usage: tsx src/scripts/verifyWriteRejection.ts redis://127.0.0.1:6399');
    process.exit(1);
  }
  if (!LOOPBACK_HOSTS.has(new URL(url).hostname)) {
    console.error(`Refusing to run against ${new URL(url).hostname}: loopback only.`);
    process.exit(1);
  }

  // Let the .env loader run and apply its override first, then win. The modules
  // under test read REDIS_URL as they load, so they are imported after this.
  await import('../config/env.js');
  process.env.REDIS_URL = url;

  const { initRedis, getRedisClient, acquireLock, shutdownRedis } = await import('../config/redis.js');
  const { cacheSet, cacheGet } = await import('../services/cacheService.js');
  const { createAutoStore } = await import('../middlewares/rateLimiter.js');
  const { enqueueJob, registerWorker, shutdownQueues } = await import('../jobs/queue.js');

  await initRedis();

  const client = getRedisClient();
  if (!client) {
    await report('SETUP', 'no Redis client — the run proves nothing about refused writes', {
      redisUrlSet: Boolean(process.env.REDIS_URL),
    });
    process.exit(1);
  }

  // Confirm the instance is in the state this script exists to test, so a
  // passing run can never be a Redis that was quietly accepting writes.
  const policy = await client.configGet('maxmemory-policy');
  let refusesWrites = false;
  let refusalMessage = '';
  try {
    await client.set('__probe_write__', '1');
  } catch (err) {
    refusesWrites = true;
    refusalMessage = (err as Error).message;
  }
  await report('SETUP', 'instance state before the paths are exercised', {
    policy: policy['maxmemory-policy'],
    refusesWrites,
    refusalMessage,
  });
  if (!refusesWrites) {
    await client.del('__probe_write__');
    console.error('Redis is accepting writes — fill it further before trusting this run.');
    process.exit(1);
  }

  // A: the cache. A refused SETEX must leave the caller with a working cache,
  // which means the value has to be readable afterwards from somewhere.
  try {
    await cacheSet('oomcheck:key', { hello: 'world' }, 60);
    const roundTripped = await cacheGet<{ hello: string }>('oomcheck:key');
    await report('A', 'cacheSet with a refused write, then cacheGet', {
      tolerated: roundTripped?.hello === 'world',
      threw: false,
      roundTripped,
    });
  } catch (err) {
    await report('A', 'cacheSet with a refused write, then cacheGet', {
      tolerated: false,
      threw: true,
      error: (err as Error).message,
    });
  }

  // B: rate limiting. A refused INCR must still return a usable counter, or
  // every limited route 500s while the cache is full.
  try {
    const store = createAutoStore();
    const first = await store.incr('oomcheck:rl', 60);
    const second = await store.incr('oomcheck:rl', 60);
    await report('B', 'two rate-limiter increments with refused writes', {
      tolerated: first === 1 && second === 2,
      threw: false,
      first,
      second,
    });
  } catch (err) {
    await report('B', 'two rate-limiter increments with refused writes', {
      tolerated: false,
      threw: true,
      error: (err as Error).message,
    });
  }

  // C: the scheduled-job lock. This one is meant to fail closed: a refused
  // SET NX must read as "cannot tell", so a duplicate daily post is impossible.
  try {
    const acquired = await acquireLock('oomcheck:lock', 30);
    await report('C', 'acquireLock with a refused SET NX', {
      tolerated: acquired === false,
      threw: false,
      acquired,
      note: 'false is the correct answer here — it skips the run rather than risking a duplicate',
    });
  } catch (err) {
    await report('C', 'acquireLock with a refused SET NX', {
      tolerated: false,
      threw: true,
      error: (err as Error).message,
    });
  }

  // D: the enqueue path that used to 500. A refused queue write must run the
  // job here instead of reaching the HTTP caller.
  let inlineRan = false;
  registerWorker('oomcheck-queue', async () => { inlineRan = true; }, { concurrency: 1 });
  try {
    await enqueueJob('oomcheck-queue', { id: 'oom-1' });
    // runInline is deliberately not awaited by the queue module, so give the
    // handler a turn of the event loop to have been called at all.
    await new Promise((resolve) => setImmediate(resolve));
    await report('D', 'enqueueJob with a refused queue write', {
      tolerated: inlineRan,
      threw: false,
      inlineRan,
    });
  } catch (err) {
    await report('D', 'enqueueJob with a refused queue write', {
      tolerated: false,
      threw: true,
      inlineRan,
      error: (err as Error).message,
    });
  }

  await shutdownQueues();
  await shutdownRedis();
  process.exit(0);
}

main().catch(async (err) => {
  await report('FATAL', 'harness itself threw', { error: (err as Error).message });
  process.exit(1);
});
