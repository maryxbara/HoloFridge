/**
 * Monitoring events for the nutrition module (B8.4): fatsecret.token_refresh,
 * fatsecret.scope_missing, off.rate_limited, nutrition.unmatched_rate.
 *
 * Breadcrumbs carry outcome, source and counts only. Logging rules (B4.7): no
 * grams, kcal, names of foods, barcodes, weights or heights ever reach Sentry
 * from here — the data fields below are the whole allowed vocabulary.
 */

import * as Sentry from '@sentry/node';
import { logger } from '../utils/logger.js';

type ScalarData = Record<string, string | number | boolean | null | undefined>;

function breadcrumb(category: string, level: 'info' | 'warning' | 'error', data: ScalarData): void {
  try {
    Sentry.addBreadcrumb({ category, level, data: { ...data } });
  } catch {
    /* Sentry not initialised — breadcrumbs are best effort. */
  }
}

export function recordTokenRefresh(outcome: 'ok' | 'failed', latencyMs: number): void {
  breadcrumb('fatsecret.token_refresh', outcome === 'ok' ? 'info' : 'warning', { outcome, latency_ms: latencyMs });
  logger.info({ outcome, latencyMs }, 'fatsecret.token_refresh');
}

export function recordScopeMissing(method: string): void {
  breadcrumb('fatsecret.scope_missing', 'error', { method });
  logger.error({ method }, 'fatsecret.scope_missing');
  try {
    Sentry.captureMessage('fatsecret.scope_missing', { level: 'error', extra: { method } });
  } catch {
    /* best effort */
  }
}

const FAILURE_LOG_GAP_MS = 60_000;
const lastFailureLog = new Map<string, number>();

/**
 * A FatSecret call that failed while grounding (the catalog answered instead).
 * Without this the fallback is silent: error 21 (IP not allow-listed) ran for
 * days with every product landing on a generic. One log line per kind/code per
 * minute; kind and code only, never the name that was searched.
 */
export function recordFatSecretFailure(op: 'ground_name' | 'ground_barcode', kind: string, code: number | null): void {
  breadcrumb('fatsecret.failed', 'warning', { op, kind, code });
  const key = `${kind}:${code ?? ''}`;
  const now = Date.now();
  const last = lastFailureLog.get(key) ?? 0;
  if (now - last < FAILURE_LOG_GAP_MS) return;
  lastFailureLog.set(key, now);
  logger.warn({ op, kind, code }, 'fatsecret.failed');
}

export function recordOffRateLimited(scope: 'global' | 'user' | 'upstream', status?: number): void {
  breadcrumb('off.rate_limited', 'warning', { scope, status: status ?? null });
  logger.warn({ scope, status }, 'off.rate_limited');
}

export function recordGroundOutcome(
  outcome: 'matched' | 'unmatched',
  via: 'cache' | 'holo_db' | 'off' | 'fatsecret' | 'catalog' | null,
  reason?: string,
): void {
  breadcrumb('nutrition.unmatched_rate', 'info', { outcome, via, reason: reason ?? null });
}
