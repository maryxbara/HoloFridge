/**
 * Coach store against the real shopping schema: shopping_list_items has no
 * user_id (Postgres answers 42703 to a filter on it); an item belongs to the
 * user through shopping_list_id → shopping_lists.user_id.
 */

import { createCoachStore } from '../../src/coach/store';

type Row = Record<string, unknown>;

const COLUMNS: Record<string, string[]> = {
  shopping_lists: ['id', 'user_id', 'name', 'created_at', 'updated_at'],
  shopping_list_items: ['id', 'shopping_list_id', 'name', 'quantity', 'unit', 'is_checked', 'source', 'created_at', 'updated_at'],
};

const TABLES: Record<string, Row[]> = {
  shopping_lists: [
    { id: 'l1', user_id: 'u1' },
    { id: 'l2', user_id: 'u1' },
    { id: 'l3', user_id: 'u2' },
  ],
  shopping_list_items: [
    { id: 'i1', shopping_list_id: 'l1', name: 'Salmon', is_checked: false },
    { id: 'i2', shopping_list_id: 'l2', name: 'Oats', is_checked: false },
    { id: 'i3', shopping_list_id: 'l1', name: 'Milk', is_checked: true },
    { id: 'i4', shopping_list_id: 'l3', name: 'Rice', is_checked: false },
  ],
};

/** A PostgREST-like builder that refuses unknown columns the way Postgres does. */
function fakeDb() {
  return {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      let unknown: string | null = null;
      let cols: string[] = [];
      const check = (c: string) => {
        if (!COLUMNS[table].includes(c)) unknown = c;
      };
      const q = {
        select(s: string) {
          cols = s.split(',').map((c) => c.trim());
          cols.forEach(check);
          return q;
        },
        eq(c: string, v: unknown) {
          check(c);
          filters.push((r) => r[c] === v);
          return q;
        },
        in(c: string, vs: unknown[]) {
          check(c);
          filters.push((r) => vs.includes(r[c]));
          return q;
        },
        limit: () => q,
        then(resolve: (v: { data: unknown; error: unknown }) => unknown) {
          if (unknown) return Promise.resolve(resolve({ data: null, error: { code: '42703', message: `column ${table}.${unknown} does not exist` } }));
          const data = TABLES[table].filter((r) => filters.every((f) => f(r))).map((r) => Object.fromEntries(cols.map((c) => [c, r[c]])));
          return Promise.resolve(resolve({ data, error: null }));
        },
      };
      return q;
    },
  };
}

describe('coach store: shopping list names', () => {
  it('reads the open items of all the user\'s lists through shopping_lists, never a user_id on items', async () => {
    const names = await createCoachStore(fakeDb()).listNames('u1');
    expect(names.sort()).toEqual(['Oats', 'Salmon']);
  });

  it('a user without lists has no names, and another user\'s items never show', async () => {
    const store = createCoachStore(fakeDb());
    await expect(store.listNames('u-none')).resolves.toEqual([]);
    await expect(store.listNames('u2')).resolves.toEqual(['Rice']);
  });

  it('the old query (user_id on shopping_list_items) is refused with 42703 by the same fake', async () => {
    const { error } = await (fakeDb().from('shopping_list_items').select('name').eq('user_id', 'u1') as unknown as PromiseLike<{ error: { code: string } | null }>);
    expect(error?.code).toBe('42703');
  });
});
