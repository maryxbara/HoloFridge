/**
 * The two B8.4 events the router emits: `ai.call` and `ai.fallback_used`.
 *
 * Breadcrumbs carry task, model, provider, latency and token counts and the
 * outcome — never prompt text, never a user's words, never an image path
 * (B4.7). The same fields go to the structured log so the cost dashboard can
 * be built from either.
 */

import * as Sentry from '@sentry/node';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import type { AiTask } from './modelMap.js';

/** OpenAI on the Global project is the only model provider (Mariia, 12 Oct 2026). */
export type AiProviderName = 'openai';

export type AiCallOutcome = 'ok' | 'retry' | 'fallback' | 'schema_invalid' | 'failed' | 'blocked';

export interface AiCallEvent {
  task: AiTask;
  model: string;
  provider: AiProviderName;
  latency_ms: number;
  tokens_in: number;
  tokens_out: number;
  outcome: AiCallOutcome;
  /** HTTP status or error name when the outcome is not 'ok'. */
  reason?: string;
  attempt?: number;
}

export function recordAiCall(event: AiCallEvent): void {
  logger.info(event, 'ai.call');
  if (!env.SENTRY_DSN) return;
  Sentry.addBreadcrumb({ category: 'ai.call', level: 'info', data: { ...event } });
}

export function recordFallbackUsed(event: { task: AiTask; from: string; to: string; reason: string }): void {
  logger.warn(event, 'ai.fallback_used');
  if (!env.SENTRY_DSN) return;
  Sentry.addBreadcrumb({ category: 'ai.fallback_used', level: 'warning', data: { ...event } });
}
