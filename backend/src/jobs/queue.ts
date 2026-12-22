/**
 * BullMQ Job Queue Infrastructure
 * Provides named queues and a shared worker registry for background processing.
 * When no queue will take a job — Redis unconfigured, or connected but refusing
 * writes — it falls back to inline execution rather than failing the caller.
 */

import { Queue, Worker, type JobsOptions } from 'bullmq';
import { logger } from '../utils/logger.js';

const REDIS_URL = process.env.REDIS_URL;

function parseRedisOpts() {
  if (!REDIS_URL) return null;
  try {
    const url = new URL(REDIS_URL);
    return {
      host: url.hostname,
      port: Number(url.port) || 6379,
      password: url.password || undefined,
      username: url.username || undefined,
      tls: url.protocol === 'rediss:' ? {} : undefined,
    };
  } catch {
    return null;
  }
}

const redisOpts = parseRedisOpts();
const queues = new Map<string, Queue>();
const workers = new Map<string, Worker>();

type JobHandler<T = any> = (data: T) => Promise<void>;
const inlineHandlers = new Map<string, JobHandler>();

/**
 * Get or create a named queue.
 * Returns null when Redis is unavailable (caller should run inline).
 */
export function getQueue(name: string): Queue | null {
  if (!redisOpts) return null;

  if (!queues.has(name)) {
    const q = new Queue(name, { connection: redisOpts });
    queues.set(name, q);
  }
  return queues.get(name)!;
}

/**
 * Register a worker for a queue. Automatically processes jobs as they arrive.
 */
export function registerWorker<T = any>(
  queueName: string,
  handler: JobHandler<T>,
  opts?: { concurrency?: number },
): void {
  inlineHandlers.set(queueName, handler as JobHandler);

  if (!redisOpts) {
    logger.info(`[Queue:${queueName}] Redis unavailable — jobs will run inline`);
    return;
  }

  if (workers.has(queueName)) return;

  const worker = new Worker(
    queueName,
    async (job) => {
      logger.info({ jobId: job.id, queue: queueName }, 'Processing job');
      await handler(job.data as T);
    },
    {
      connection: redisOpts,
      concurrency: opts?.concurrency ?? 3,
      stalledInterval: 30_000,
      maxStalledCount: 2,
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, queue: queueName, err }, 'Job failed');
  });

  worker.on('completed', (job) => {
    logger.info({ jobId: job.id, queue: queueName }, 'Job completed');
  });

  workers.set(queueName, worker);
  logger.info(`[Queue:${queueName}] Worker registered (concurrency=${opts?.concurrency ?? 3})`);
}

/**
 * Run a job here and now, for when no queue will take it.
 *
 * Deliberately not awaited: the caller is an HTTP request that asked for
 * background work, and making it wait for that work is a worse answer than
 * doing it out of band. Matches how the no-Redis path has always behaved.
 */
function runInline<T>(queueName: string, data: T): void {
  const handler = inlineHandlers.get(queueName);
  if (!handler) {
    logger.error({ queue: queueName }, 'Job dropped: no queue to hold it and no handler to run it');
    return;
  }
  handler(data).catch((err) => logger.error({ err, queue: queueName }, 'Inline job failed'));
}

/**
 * Enqueue a job. Falls back to running the handler inline when the queue cannot
 * take it.
 *
 * "Cannot take it" covers more than a missing REDIS_URL. A connected Redis
 * refuses writes with OOM once it reaches maxmemory under `noeviction` — which
 * is the policy BullMQ requires, precisely so that a queued job is never the
 * thing evicted to make room. Letting that surface would turn a full cache into
 * a 500 on the request that happened to ask for background work, so the job runs
 * in-process instead: slower, not durable across a restart, but done.
 */
export async function enqueueJob<T = any>(
  queueName: string,
  data: T,
  opts?: JobsOptions,
): Promise<void> {
  const q = getQueue(queueName);
  if (q) {
    try {
      await q.add(queueName, data, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 5000, age: 7 * 24 * 3600 },
        ...opts,
      });
      return;
    } catch (err) {
      logger.warn({ err, queue: queueName }, 'Enqueue failed — running the job inline instead');
    }
  }

  runInline(queueName, data);
}

/**
 * Gracefully shut down all workers and queues.
 */
export async function shutdownQueues(): Promise<void> {
  const closes: Promise<void>[] = [];
  for (const [name, worker] of workers) {
    logger.info(`Shutting down worker: ${name}`);
    closes.push(worker.close());
  }
  for (const [, q] of queues) {
    closes.push(q.close());
  }
  await Promise.allSettled(closes);
  workers.clear();
  queues.clear();
}
