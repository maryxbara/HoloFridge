/**
 * Minimal in-memory stand-in for the supabase-js query builder, enough for the
 * nutrition module: from(table).select().eq().ilike().order().limit().maybeSingle()
 * and from(table).upsert(row, { onConflict }).select().single().
 */

type Row = Record<string, any>;

export class FakeSupabase {
  readonly tables = new Map<string, Row[]>();
  readonly calls: { table: string; op: string }[] = [];

  seed(table: string, rows: Row[]): void {
    this.tables.set(table, rows.map((r) => ({ ...r })));
  }

  rows(table: string): Row[] {
    if (!this.tables.has(table)) this.tables.set(table, []);
    return this.tables.get(table)!;
  }

  from(table: string) {
    const self = this;
    let filters: ((r: Row) => boolean)[] = [];
    let orderKey: string | null = null;
    let ascending = true;
    let limit: number | null = null;
    let pendingUpsert: Row | null = null;
    let conflictKeys: string[] = ['id'];

    const run = (): Row[] => {
      let out = self.rows(table).filter((r) => filters.every((f) => f(r)));
      if (orderKey) {
        const k = orderKey;
        out = [...out].sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (ascending ? 1 : -1));
      }
      if (limit != null) out = out.slice(0, limit);
      return out.map((r) => ({ ...r }));
    };

    const applyUpsert = (): Row => {
      const row = pendingUpsert!;
      const all = self.rows(table);
      const idx = all.findIndex((r) => conflictKeys.every((k) => r[k] === row[k]));
      if (idx >= 0) all[idx] = { ...all[idx], ...row };
      else all.push({ ...row });
      return { ...row };
    };

    const builder: any = {
      select() {
        self.calls.push({ table, op: 'select' });
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      ilike(col: string, val: string) {
        const needle = val.toLowerCase();
        filters.push((r) => typeof r[col] === 'string' && r[col].toLowerCase() === needle);
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderKey = col;
        ascending = opts?.ascending ?? true;
        return builder;
      },
      limit(n: number) {
        limit = n;
        return builder;
      },
      upsert(row: Row, opts?: { onConflict?: string }) {
        self.calls.push({ table, op: 'upsert' });
        pendingUpsert = row;
        conflictKeys = (opts?.onConflict ?? 'id').split(',').map((s) => s.trim());
        return builder;
      },
      async maybeSingle() {
        const out = run();
        return { data: out[0] ?? null, error: null };
      },
      async single() {
        if (pendingUpsert) {
          const row = applyUpsert();
          pendingUpsert = null;
          return { data: row, error: null };
        }
        const out = run();
        return out[0] ? { data: out[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
      },
      then(onFulfilled: (v: any) => any, onRejected?: (e: any) => any) {
        const result = pendingUpsert ? (applyUpsert(), (pendingUpsert = null), { data: null, error: null }) : { data: run(), error: null };
        return Promise.resolve(result).then(onFulfilled, onRejected);
      },
    };
    return builder;
  }
}
