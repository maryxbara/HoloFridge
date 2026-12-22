/**
 * In-memory `subscriptions` / `user_settings` / `subscription_events` for the
 * billing tests: reads filter, order, limit and count the way PostgREST does,
 * and updates and inserts change the rows, so a test asserts on the end state
 * of the tables rather than on the calls that were made.
 */
type Row = Record<string, any>;

export interface FakeWrite {
  table: string;
  op: 'update' | 'insert';
  payload: Row;
  filters: Array<[string, string, unknown]>;
}

export function fakeSubscriptionDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = {
    subscriptions: [],
    user_settings: [],
    subscription_events: [],
  };
  for (const [name, rows] of Object.entries(seed)) tables[name] = rows.map((r) => ({ ...r }));
  const writes: FakeWrite[] = [];
  let nextId = 1;

  function from(table: string) {
    const rows = (tables[table] ??= []);
    const filters: Array<[string, string, unknown]> = [];
    const tests: Array<(row: Row) => boolean> = [];
    let sort: { column: string; ascending: boolean } | null = null;
    let max: number | null = null;
    let offset = 0;
    let oneRow = false;
    let wantCount = false;
    let mutation: { op: 'update' | 'insert'; payload: Row } | null = null;

    const run = () => {
      if (mutation?.op === 'insert') {
        const row = { id: `row-${nextId++}`, created_at: new Date().toISOString(), ...mutation.payload };
        rows.push(row);
        writes.push({ table, op: 'insert', payload: mutation.payload, filters });
        return { data: null, error: null };
      }
      const matched = rows.filter((row) => tests.every((t) => t(row)));
      if (mutation?.op === 'update') {
        const defined = Object.fromEntries(Object.entries(mutation.payload).filter(([, v]) => v !== undefined));
        matched.forEach((row) => Object.assign(row, defined, table === 'subscriptions' ? { updated_at: new Date().toISOString() } : {}));
        writes.push({ table, op: 'update', payload: mutation.payload, filters });
        return { data: null, error: null };
      }
      let out = matched;
      if (sort) {
        const { column, ascending } = sort;
        out = [...out].sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : String(a[column]) > String(b[column]) ? 1 : 0) * (ascending ? 1 : -1));
      }
      if (max != null) out = out.slice(offset, offset + max);
      const count = wantCount ? matched.length : null;
      // PostgREST refuses a single-row read that matches several rows.
      if (oneRow && out.length > 1) {
        return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, count };
      }
      return oneRow ? { data: out[0] ?? null, error: null, count } : { data: out, error: null, count };
    };

    const q: any = {
      select(_cols?: string, opts?: { count?: string }) { wantCount = !!opts?.count; return q; },
      eq(column: string, value: unknown) { filters.push(['eq', column, value]); tests.push((r) => r[column] === value); return q; },
      neq(column: string, value: unknown) { filters.push(['neq', column, value]); tests.push((r) => r[column] !== value); return q; },
      in(column: string, values: unknown[]) { filters.push(['in', column, values]); tests.push((r) => values.includes(r[column])); return q; },
      lt(column: string, value: string) { filters.push(['lt', column, value]); tests.push((r) => r[column] != null && String(r[column]) < value); return q; },
      gt(column: string, value: string) { filters.push(['gt', column, value]); tests.push((r) => r[column] != null && String(r[column]) > value); return q; },
      order(column: string, options: { ascending?: boolean } = {}) { sort = { column, ascending: options.ascending !== false }; return q; },
      limit(n: number) { max = n; return q; },
      range(fromIndex: number, toIndex: number) { offset = fromIndex; max = toIndex - fromIndex + 1; return q; },
      maybeSingle() { oneRow = true; return q; },
      single() { oneRow = true; return q; },
      update(payload: Row) { mutation = { op: 'update', payload }; return q; },
      insert(payload: Row) { mutation = { op: 'insert', payload }; return q; },
      then(onFulfilled: (v: any) => any, onRejected?: (e: unknown) => any) {
        return Promise.resolve().then(run).then(onFulfilled, onRejected);
      },
    };
    return q;
  }

  return {
    tables,
    writes,
    from,
    /** The user's plan as the gates read it. */
    planOf: (userId: string) => tables.user_settings.find((r) => r.user_id === userId)?.plan_id,
    subscription: (id: string) => tables.subscriptions.find((r) => r.id === id),
  };
}
