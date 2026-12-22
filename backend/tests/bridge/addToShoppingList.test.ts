/**
 * addToShoppingList against the real shopping schema: shopping_list_items has
 * no user_id (Postgres answers 42703 to it); an item belongs to the user
 * through shopping_list_id → shopping_lists.user_id.
 */

type Row = Record<string, unknown>;

const COLUMNS: Record<string, string[]> = {
  shopping_lists: ['id', 'user_id', 'name', 'created_at', 'updated_at'],
  shopping_list_items: ['id', 'shopping_list_id', 'name', 'quantity', 'unit', 'aisle_category', 'is_checked', 'source', 'created_at', 'updated_at'],
};

const mockTables: Record<string, Row[]> = { shopping_lists: [], shopping_list_items: [] };

/** A PostgREST-like builder that refuses unknown columns the way Postgres does. */
function mockFrom(table: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let unknown: string | null = null;
  let inserted: Row[] | null = null;
  let one = false;
  const check = (c: string) => {
    if (!COLUMNS[table].includes(c)) unknown = c;
  };
  const result = () => {
    if (unknown) return { data: null, error: { code: '42703', message: `column ${table}.${unknown} does not exist` } };
    if (inserted) {
      mockTables[table].push(...inserted);
      return { data: one ? inserted[0] : inserted, error: null };
    }
    const rows = mockTables[table].filter((r) => filters.every((f) => f(r)));
    return { data: one ? rows[0] ?? null : rows, error: null };
  };
  const q: any = {
    select: () => q,
    eq(c: string, v: unknown) {
      check(c);
      filters.push((r) => r[c] === v);
      return q;
    },
    order: () => q,
    limit: () => q,
    insert(v: Row | Row[]) {
      const rows = (Array.isArray(v) ? v : [v]).map((r) => ({ id: `${table}-${mockTables[table].length + 1}`, ...r }));
      rows.forEach((r) => Object.keys(r).forEach(check));
      inserted = rows;
      return q;
    },
    maybeSingle() {
      one = true;
      return Promise.resolve(result());
    },
    single() {
      one = true;
      return Promise.resolve(result());
    },
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject),
  };
  return q;
}

jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t) } }));

import { addToShoppingList } from '../../src/bridge/materialise';

beforeEach(() => {
  mockTables.shopping_lists = [{ id: 'l1', user_id: 'u1', name: 'Shopping List' }];
  mockTables.shopping_list_items = [];
});

describe('addToShoppingList', () => {
  it('saves the items on the user\'s list and writes no user_id on items', async () => {
    await expect(addToShoppingList('u1', [{ name: 'Salmon', quantity: 1, unit: 'pcs' }, { name: 'Oats', quantity: 2, unit: 'pcs' }])).resolves.toBeUndefined();
    expect(mockTables.shopping_list_items.map((r) => [r.shopping_list_id, r.name, r.is_checked])).toEqual([
      ['l1', 'Salmon', false],
      ['l1', 'Oats', false],
    ]);
    expect(mockTables.shopping_list_items.some((r) => 'user_id' in r)).toBe(false);
  });

  it('a user without a list gets one first, and the items go on it', async () => {
    await addToShoppingList('u2', [{ name: 'Rice', quantity: 1, unit: 'pcs' }]);
    const list = mockTables.shopping_lists.find((l) => l.user_id === 'u2');
    expect(list).toBeDefined();
    expect(mockTables.shopping_list_items).toEqual([expect.objectContaining({ shopping_list_id: list!.id, name: 'Rice' })]);
  });

  it('the same fake refuses a user_id on shopping_list_items with 42703', async () => {
    const { error } = await mockFrom('shopping_list_items').insert({ shopping_list_id: 'l1', user_id: 'u1', name: 'X' });
    expect(error?.code).toBe('42703');
  });
});
