/**
 * Push notification batch worker.
 *
 * Replaces in-process fan-out with BullMQ jobs:
 *   - Each job carries ≤100 Expo push tokens (Expo limit per request).
 *   - Worker concurrency capped globally so we stay under Expo's ~600 RPS.
 *   - Retries with exponential backoff; dead tokens marked in DB.
 */

import { supabase } from '../config/supabase.js';
import { enqueueJob, registerWorker } from '../jobs/queue.js';
import { logger } from '../utils/logger.js';

const QUEUE = 'push-batch';
const BATCH_SIZE = 100;
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export interface PushBatchJob {
  messages: Array<{
    to: string;
    title: string;
    body: string;
    data?: Record<string, unknown>;
    sound?: 'default';
    badge?: number;
  }>;
}

async function sendExpoBatch(messages: PushBatchJob['messages']): Promise<void> {
  if (messages.length === 0) return;

  const r = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(messages),
  });

  if (!r.ok) {
    throw new Error(`Expo push ${r.status}: ${await r.text().catch(() => '')}`);
  }

  const body = (await r.json()) as { data?: Array<{ status: string; details?: { error?: string }; message?: string }> };
  const results = body.data ?? [];

  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    const token = messages[i]?.to;
    if (!token) continue;
    if (item.status === 'error' && item.details?.error === 'DeviceNotRegistered') {
      await supabase.from('push_tokens').delete().eq('token', token).then(() => {});
      logger.info({ token: token.slice(0, 12) }, 'Removed dead push token');
    }
  }
}

/** Register the worker — call once at server startup. */
export function initPushBatchWorker(): void {
  registerWorker<PushBatchJob>(
    QUEUE,
    async (job) => {
      await sendExpoBatch(job.messages);
    },
    { concurrency: 5 }, // ~5 concurrent batches × ~100 tokens keeps us under 600 RPS
  );
}

/** Enqueue one or more batches from a flat message list. */
export async function enqueuePushBatches(
  messages: PushBatchJob['messages'],
  jitterMs = 0,
): Promise<void> {
  for (let i = 0; i < messages.length; i += BATCH_SIZE) {
    const chunk = messages.slice(i, i + BATCH_SIZE);
    const delay = jitterMs > 0 ? Math.floor(Math.random() * jitterMs) : 0;
    await enqueueJob(QUEUE, { messages: chunk }, { delay });
  }
}

/**
 * Collect all pending push messages for scheduled notification jobs and
 * enqueue them as batched BullMQ jobs with jitter.
 */
export async function enqueueScheduledPushFanout(
  collectMessages: () => Promise<PushBatchJob['messages']>,
  jitterWindowMs = 30 * 60 * 1000,
): Promise<number> {
  const messages = await collectMessages();
  if (messages.length === 0) return 0;
  await enqueuePushBatches(messages, jitterWindowMs);
  return messages.length;
}
