/**
 * Supabase Configuration
 * Service role client for backend operations.
 *
 * supabase-js talks to the Data API (PostgREST) over HTTPS using the project
 * URL — Supabase scales that layer for us, so it must NOT be pointed at a
 * Postgres connection string. Connection pooling for direct SQL (port 6543) is
 * the concern of Prisma / `pg` clients via DATABASE_URL, not this client.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env.js';
import { GenericCircuitBreaker } from '../utils/circuitBreaker.js';

const rawSupabase: SupabaseClient = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  },
);

export class SupabaseUnavailableError extends Error {
  constructor() {
    super('Database temporarily unavailable. Please retry.');
    this.name = 'SupabaseUnavailableError';
  }
}

export const supabaseBreaker = new GenericCircuitBreaker({
  failureThreshold: Number(process.env.SUPABASE_CB_THRESHOLD ?? 8),
  resetTimeoutMs: Number(process.env.SUPABASE_CB_RESET_MS ?? 30_000),
  halfOpenRequests: Number(process.env.SUPABASE_CB_HALF_OPEN ?? 2),
});

function wrapPromise<T>(p: PromiseLike<T>): Promise<T> {
  if (!supabaseBreaker.canAttempt()) {
    return Promise.reject(new SupabaseUnavailableError());
  }
  return Promise.resolve(p).then(
    (res: T) => {
      const err = (res as { error?: unknown })?.error;
      if (err) supabaseBreaker.recordFailure();
      else supabaseBreaker.recordSuccess();
      return res;
    },
    (err) => {
      supabaseBreaker.recordFailure();
      throw err;
    },
  );
}

function wrapQueryBuilder<T extends object>(qb: T): T {
  return new Proxy(qb, {
    get(target, prop, receiver) {
      // Supabase builders are thenable: awaiting the chain calls `.then`.
      // Apply the circuit breaker only here, on actual query execution.
      if (prop === 'then') {
        const thenFn = Reflect.get(target, prop, receiver);
        if (typeof thenFn !== 'function') return thenFn;
        return (onFulfilled: unknown, onRejected: unknown) =>
          wrapPromise(target as unknown as PromiseLike<unknown>).then(
            onFulfilled as never,
            onRejected as never,
          );
      }

      const val = Reflect.get(target, prop, receiver);
      if (typeof val !== 'function') return val;

      return (...args: unknown[]) => {
        const result = (val as (...a: unknown[]) => unknown).apply(target, args);
        // Builder methods (.select/.eq/.order/.ilike/...) return another chainable
        // thenable builder. Keep wrapping it so the chain stays intact instead of
        // collapsing it into a Promise (which would break later .order/.eq calls).
        if (result && typeof result === 'object' && typeof (result as { then?: unknown }).then === 'function') {
          return wrapQueryBuilder(result as object);
        }
        return result;
      };
    },
  }) as T;
}

/**
 * Unwrapped client for best-effort writes whose failure the user never sees
 * (currently the Holo chat transcript).
 *
 * The breaker counts consecutive failures across every caller and, once open,
 * rejects the reads a request actually needs. A background write that is allowed
 * to fail must therefore not spend that shared budget: a table missing because a
 * migration has not been pushed yet would otherwise take the whole chat down
 * with "Database temporarily unavailable".
 *
 * Only use this where the caller already treats an error as "carry on".
 */
export const supabaseBestEffort: SupabaseClient = rawSupabase;

/** Supabase client with circuit-breaker wrapping on `.from()` queries. */
export const supabase: SupabaseClient = new Proxy(rawSupabase, {
  get(target, prop, receiver) {
    if (prop === 'from') {
      return (table: string) => wrapQueryBuilder(Reflect.get(target, prop, receiver).call(target, table));
    }
    return Reflect.get(target, prop, receiver);
  },
}) as SupabaseClient;
