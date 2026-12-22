/**
 * An in-memory stand-in for the Supabase query builder: tables of rows,
 * filtered the way PostgREST would (`eq`, `in`, `gte`, `lte`, `lt`), ordered,
 * limited, optionally one row. A table listed in `errors` fails every read.
 */
type Row = Record<string, any>;

class FakeQuery implements PromiseLike<{ data: any; error: any }> {
  private filters: Array<(row: Row) => boolean> = [];
  private sort: { column: string; ascending: boolean } | null = null;
  private max: number | null = null;
  private oneRow = false;

  constructor(
    private readonly rows: Row[],
    private readonly error: unknown,
    private readonly log: Array<{ table: string; filters: Array<[string, string, unknown]> }>,
    private readonly table: string,
  ) {
    log.push({ table, filters: [] });
  }

  private note(op: string, column: string, value: unknown) {
    this.log[this.log.length - 1].filters.push([op, column, value]);
  }

  select() { return this; }
  eq(column: string, value: unknown) { this.note('eq', column, value); this.filters.push((r) => r[column] === value); return this; }
  in(column: string, values: unknown[]) { this.note('in', column, values); this.filters.push((r) => values.includes(r[column])); return this; }
  gte(column: string, value: string) { this.note('gte', column, value); this.filters.push((r) => String(r[column]) >= value); return this; }
  lte(column: string, value: string) { this.note('lte', column, value); this.filters.push((r) => String(r[column]) <= value); return this; }
  lt(column: string, value: string) { this.note('lt', column, value); this.filters.push((r) => String(r[column]) < value); return this; }
  not(column: string, op: string, value: unknown) { this.note(`not.${op}`, column, value); if (op === 'is' && value === null) this.filters.push((r) => r[column] != null); return this; }
  order(column: string, options: { ascending?: boolean } = {}) { this.sort = { column, ascending: options.ascending !== false }; return this; }
  limit(n: number) { this.max = n; return this; }
  maybeSingle() { this.oneRow = true; return this; }
  // `.single()` with no row is an error in PostgREST; nothing here reads that difference.
  single() { this.oneRow = true; return this; }

  private run() {
    if (this.error) return { data: null, error: this.error };
    let out = this.rows.filter((row) => this.filters.every((f) => f(row)));
    if (this.sort) {
      const { column, ascending } = this.sort;
      out = [...out].sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : String(a[column]) > String(b[column]) ? 1 : 0) * (ascending ? 1 : -1));
    }
    if (this.max != null) out = out.slice(0, this.max);
    return this.oneRow ? { data: out[0] ?? null, error: null } : { data: out, error: null };
  }

  then<A = { data: any; error: any }, B = never>(
    onFulfilled?: ((value: { data: any; error: any }) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve(this.run()).then(onFulfilled, onRejected);
  }
}

export function fakeSupabase(tables: Record<string, Row[]>, errors: Record<string, unknown> = {}) {
  const reads: Array<{ table: string; filters: Array<[string, string, unknown]> }> = [];
  return {
    reads,
    rpc: async () => ({ data: null, error: { message: 'no rpc in the fake' } }),
    from(table: string) {
      return new FakeQuery(tables[table] ?? [], errors[table], reads, table);
    },
  };
}
