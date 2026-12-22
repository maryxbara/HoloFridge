/**
 * Idempotency-Key for mutations (plan B4.5 / B4.6, A6).
 *
 * Every mutation that creates or changes something carries an `Idempotency-Key`
 * header. The first request with a key runs and its result is stored in
 * `action_commits` (actor, operation, key, payload hash, result). A retry with
 * the same key and the same payload replays the stored result without running
 * anything again (airplane mode mid-request → one meal, one quota unit). The
 * same key with a different payload is refused with 409 KEY_REUSED.
 *
 * Usage:
 *   router.post('/', requireTier('kcal'), idempotent('meal_create'), async (req, res) => {
 *     ... do the work ...
 *     return commitIdempotent(req, res, 201, { meal });
 *   });
 */

import { createHash } from 'crypto';
import type { NextFunction, Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

export type Operation =
  | 'meal_create'
  | 'meal_update'
  | 'meal_confirm'
  | 'inventory_apply'
  | 'inventory_enrich'
  | 'stock_consume'
  | 'stock_reverse'
  | 'recipe_adapt'
  | 'receipt_apply'
  | 'plan_generate'
  | 'cancellation_feedback'
  | 'academy_answer'
  | 'academy_complete'
  | 'academy_gift'
  | 'academy_tester_day'
  | 'academy_v3_complete'
  | 'academy_knowledge_complete'
  | 'academy_knowledge_final'
  | 'academy_collection_cooked'
  | 'academy_v3_answer'
  | 'academy_v3_exam'
  | 'academy_v3_film'
  | 'coach_set'
  | 'coach_done'
  | 'coach_weight'
  | 'coach_list'
  | 'coach_checkin';

export interface IdempotencyContext {
  operation: Operation;
  key: string;
  payloadHash: string;
}

export interface IdempotentRequest extends AuthRequest {
  idempotency?: IdempotencyContext;
}

export interface StoredResult {
  status: number;
  body: unknown;
}

export interface IdempotencyDeps {
  supabase?: any;
}

const KEY_RE = /^[A-Za-z0-9_\-:.]{8,128}$/;

/** Stable hash of a JSON body: key order does not matter. */
export function payloadHash(body: unknown): string {
  return createHash('sha256').update(canonical(body)).digest('hex');
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`)
    .join(',')}}`;
}

export async function findCommit(db: any, actorId: string, operation: Operation, key: string): Promise<{ payload_hash: string; result: StoredResult } | null> {
  const { data, error } = await db
    .from('action_commits')
    .select('payload_hash, result')
    .eq('actor_id', actorId)
    .eq('operation', operation)
    .eq('idempotency_key', key)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export async function storeCommit(db: any, actorId: string, ctx: IdempotencyContext, result: StoredResult): Promise<void> {
  const { error } = await db.from('action_commits').insert({
    actor_id: actorId,
    operation: ctx.operation,
    idempotency_key: ctx.key,
    payload_hash: ctx.payloadHash,
    result,
  });
  // A concurrent twin may have stored first; the unique key makes that a no-op.
  if (error && error.code !== '23505') throw error;
}

/**
 * Middleware: requires the header, replays a stored result, refuses a reused key
 * with a different payload, otherwise attaches `req.idempotency`.
 */
export function idempotent(operation: Operation, deps: IdempotencyDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  return async (req: IdempotentRequest, res: Response, next: NextFunction) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'unauthorized' });
    const header = req.header('Idempotency-Key');
    if (!header || !KEY_RE.test(header)) {
      return res.status(400).json({ success: false, code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'Send an Idempotency-Key header (8–128 chars).' });
    }
    const ctx: IdempotencyContext = { operation, key: header, payloadHash: payloadHash(req.body ?? null) };
    try {
      const existing = await findCommit(db(), userId, operation, header);
      if (existing) {
        if (existing.payload_hash !== ctx.payloadHash) {
          return res.status(409).json({ success: false, code: 'KEY_REUSED', message: 'This key was already used for a different request.' });
        }
        logger.info({ operation }, 'commit.duplicate_replay');
        res.setHeader('Idempotent-Replay', 'true');
        return res.status(existing.result.status).json(existing.result.body);
      }
    } catch (err) {
      logger.error({ code: (err as { code?: string })?.code, operation }, 'idempotency lookup failed');
      return res.status(503).json({ success: false, code: 'COMMIT_STORE_UNAVAILABLE', message: 'Try again in a minute.' });
    }
    req.idempotency = ctx;
    return next();
  };
}

/** Store the result for replay and send it. Only 2xx results are stored. */
export async function commitIdempotent(req: IdempotentRequest, res: Response, status: number, body: unknown, deps: IdempotencyDeps = {}): Promise<Response> {
  const ctx = req.idempotency;
  const userId = req.user?.id;
  if (ctx && userId && status >= 200 && status < 300) {
    try {
      await storeCommit(deps.supabase ?? defaultSupabase, userId, ctx, { status, body });
    } catch (err) {
      // The work is done; failing to remember it must not fail the request.
      logger.error({ code: (err as { code?: string })?.code, operation: ctx.operation }, 'commit store failed');
    }
  }
  return res.status(status).json(body);
}
