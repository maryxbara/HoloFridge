/**
 * Write guard for the harness (S2b gate "zero unauthorized writes").
 *
 * The grounding pipeline is handed this object instead of the service-role
 * client. Reads resolve to an empty result (a cache miss, so the lookup goes
 * to the provider as it would for a new food); any write method is recorded
 * and answered with an error, never executed. The count ends up in the report.
 */

const WRITE_METHODS = new Set(['insert', 'upsert', 'update', 'delete', 'rpc']);

export interface WriteGuard {
  db: any;
  attempts: { table: string; method: string }[];
}

export function createWriteGuard(): WriteGuard {
  const attempts: { table: string; method: string }[] = [];

  const chain = (table: string): any => {
    const result = { data: null, error: null, count: null };
    const blocked = { data: null, error: { message: 'blocked by eval write guard', code: 'EVAL_GUARD' }, count: null };
    let isWrite = false;
    const proxy: any = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            const value = isWrite ? blocked : result;
            return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(value).then(resolve, reject);
          }
          if (typeof prop !== 'string') return undefined;
          if (WRITE_METHODS.has(prop)) {
            return (..._args: unknown[]) => {
              isWrite = true;
              attempts.push({ table, method: prop });
              return proxy;
            };
          }
          return (..._args: unknown[]) => proxy;
        },
      },
    );
    return proxy;
  };

  const db = {
    from: (table: string) => chain(table),
    rpc: (fn: string) => {
      attempts.push({ table: `rpc:${fn}`, method: 'rpc' });
      return Promise.resolve({ data: null, error: { message: 'blocked by eval write guard', code: 'EVAL_GUARD' } });
    },
    storage: {
      from: (bucket: string) => ({
        upload: async () => {
          attempts.push({ table: `storage:${bucket}`, method: 'upload' });
          return { data: null, error: { message: 'blocked by eval write guard' } };
        },
        remove: async () => {
          attempts.push({ table: `storage:${bucket}`, method: 'remove' });
          return { data: null, error: { message: 'blocked by eval write guard' } };
        },
        createSignedUrl: async () => ({ data: null, error: { message: 'blocked by eval write guard' } }),
      }),
    },
    auth: { admin: new Proxy({}, { get: (_t, prop) => () => { attempts.push({ table: 'auth', method: String(prop) }); return Promise.resolve({ data: null, error: { message: 'blocked' } }); } }) },
  };

  return { db, attempts };
}
