/**
 * Academy outbox: answers and completions made offline wait here, in order,
 * and are sent once the network is back. Each entry keeps the Idempotency-Key
 * it was born with, so the server replays a retry instead of paying twice;
 * an entry leaves the queue on success or on a refusal no retry can fix.
 */

import * as Crypto from 'expo-crypto';
import { isFinal, postAnswer, postComplete, type AcademyResult, type AnswerBody, type CompleteBody } from './api';

export type OutboxEntry =
  | { kind: 'answer'; key: string; body: AnswerBody; tries: number }
  | { kind: 'complete'; key: string; body: CompleteBody; tries: number };

/** After this many failed sends an entry is dropped; the next completion re-scores from the server. */
export const MAX_TRIES = 8;

export interface Sender {
  answer: (body: AnswerBody, key: string) => Promise<AcademyResult<unknown>>;
  complete: (body: CompleteBody, key: string) => Promise<AcademyResult<unknown>>;
}

export const defaultSender: Sender = { answer: postAnswer, complete: postComplete };

export function enqueue(queue: readonly OutboxEntry[], entry: OutboxEntry): OutboxEntry[] {
  return queue.some((e) => e.key === entry.key) ? [...queue] : [...queue, entry];
}

export interface FlushResult {
  queue: OutboxEntry[];
  sent: { entry: OutboxEntry; data: unknown }[];
}

/**
 * Sends in order and stops at the first network or server failure, so a
 * completion never overtakes the answers it is scored from.
 */
export async function flush(queue: readonly OutboxEntry[], sender: Sender = defaultSender): Promise<FlushResult> {
  const rest = [...queue];
  const sent: FlushResult['sent'] = [];
  while (rest.length) {
    const entry = rest[0];
    const res = entry.kind === 'answer' ? await sender.answer(entry.body, entry.key) : await sender.complete(entry.body, entry.key);
    if (res.ok) {
      sent.push({ entry, data: res.data });
      rest.shift();
      continue;
    }
    if (isFinal(res.reason) || entry.tries + 1 >= MAX_TRIES) {
      rest.shift();
      continue;
    }
    rest[0] = { ...entry, tries: entry.tries + 1 };
    break;
  }
  return { queue: rest, sent };
}

export function newKey(prefix: string): string {
  try {
    const id = Crypto.randomUUID();
    if (id) return `${prefix}-${id}`;
  } catch {
    // no native crypto; fall through
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
