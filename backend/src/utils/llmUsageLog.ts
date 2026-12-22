/**
 * Per-request model cost accounting.
 *
 * Every Holo model call emits exactly one `holo_llm_usage` line, and every
 * answer served without a model call emits the same line with `model: 'none'`
 * and zero tokens. One event name, so spend per user/intent and the
 * GPT-avoidance rate are both a single grep away. Logs only — no tables.
 */

import { logger } from './logger.js';

/** Which Holo chat surface the call came from. */
export type HoloChatType = 'main' | 'recipe' | 'shopping';

export const HOLO_LLM_USAGE_EVENT = 'holo_llm_usage';

export interface HoloLlmUsage {
  userId: string;
  chatType: HoloChatType;
  /** Routed intent label, or the role of the call when no intent is known yet. */
  intent: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  cached_tokens: number;
  /** Part of completion_tokens spent on reasoning; absent for models without it. */
  reasoning_tokens?: number;
  latency_ms: number;
}

export function logLlmUsage(usage: HoloLlmUsage): void {
  logger.info({ event: HOLO_LLM_USAGE_EVENT, ...usage }, HOLO_LLM_USAGE_EVENT);
}

/**
 * An answer produced entirely from the database — the deterministic pipeline.
 * Logged on the same event so the share of requests that avoided GPT is
 * measurable from the usage lines alone.
 */
export function logDeterministicAnswer(params: {
  userId: string;
  chatType: HoloChatType;
  intent: string;
  latency_ms: number;
}): void {
  logLlmUsage({
    userId: params.userId,
    chatType: params.chatType,
    intent: params.intent,
    model: 'none',
    prompt_tokens: 0,
    completion_tokens: 0,
    cached_tokens: 0,
    latency_ms: params.latency_ms,
  });
}
