/**
 * Errors the aiCall router raises instead of a provider's own.
 *
 * A route that lets one of these escape answers `httpStatus` with `code`, which
 * is what the app's existing error handling keys off (see
 * middlewares/errorMiddleware.ts: it reads `statusCode` and `code`). The codes
 * are the ones named in docs/holo-upgrade-v3.md B4.6.
 */

import OpenAI from 'openai';

export type AiCallErrorCode =
  /** Primary failed, the task has no fallback or the fallback failed too. */
  | 'PROVIDER_UNAVAILABLE'
  /** The model returned something the task schema rejects. */
  | 'SCHEMA_INVALID'
  /** The task asked for a model or client that is not configured. */
  | 'NOT_CONFIGURED'
  /** The payload is wrong for the task (an image on a text task, say). */
  | 'BAD_REQUEST';

const HTTP_STATUS: Record<AiCallErrorCode, number> = {
  PROVIDER_UNAVAILABLE: 503,
  SCHEMA_INVALID: 502,
  NOT_CONFIGURED: 503,
  BAD_REQUEST: 400,
};

export class AiCallError extends Error {
  readonly code: AiCallErrorCode;
  readonly httpStatus: number;
  /** Mirrors `httpStatus` under the name errorMiddleware reads. */
  readonly statusCode: number;
  readonly task: string;
  readonly cause?: unknown;

  constructor(code: AiCallErrorCode, task: string, message: string, cause?: unknown) {
    super(message);
    this.name = 'AiCallError';
    this.code = code;
    this.task = task;
    this.httpStatus = HTTP_STATUS[code];
    this.statusCode = this.httpStatus;
    this.cause = cause;
  }
}

/** Matched on `name`, like PaidCallBlockedError, so a duplicated module still matches. */
export function isAiCallError(error: unknown): error is AiCallError {
  return (error as any)?.name === 'AiCallError';
}

/** 5xx, 429, timeouts and connection failures. Everything else is final. */
export function isRetryable(err: unknown): boolean {
  if (!err) return false;
  const status = Number((err as any)?.status ?? (err as any)?.statusCode ?? NaN);
  if (Number.isFinite(status)) return status === 429 || status >= 500;
  const name = String((err as any)?.name ?? '');
  if (err instanceof OpenAI.APIConnectionError) return true;
  return /Timeout|Abort|Connection|ECONNRESET|ETIMEDOUT/i.test(name) || /ECONNRESET|ETIMEDOUT|fetch failed/i.test(String((err as any)?.message ?? ''));
}

/**
 * Statuses on which the primary's failure says something about the primary
 * rather than the request: the model is not enabled on the project (403/404),
 * the key is not valid for it (401), or it rejected a parameter the second
 * model accepts (400).
 */
const SECOND_MODEL_STATUSES = new Set([400, 401, 403, 404]);

/**
 * Whether a primary-model failure should be answered by the second model.
 * A paid-call refusal is a verdict about the user, never a provider failure,
 * and is never routed around.
 */
export function shouldTrySecondModel(err: unknown): boolean {
  if (!err || (err as any)?.name === 'PaidCallBlockedError') return false;
  const status = Number((err as any)?.status ?? (err as any)?.statusCode ?? NaN);
  return isRetryable(err) || SECOND_MODEL_STATUSES.has(status);
}
