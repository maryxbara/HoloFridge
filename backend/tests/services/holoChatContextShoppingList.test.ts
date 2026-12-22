/**
 * Which shopping list the context snapshot reads.
 *
 * Users can own several lists, so "their list" was previously whichever row an
 * unordered limit(1) happened to return. The client now names the list it has
 * open; these tests pin that the id is only honoured after an ownership check,
 * and that the fallback is deterministic rather than arbitrary.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

interface Query {
  table: string;
  filters: Array<[string, unknown]>;
  order: Array<[string, boolean]>;
}

const queries: Query[] = [];

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    rpc: jest.fn(() => Promise.resolve({ data: null, error: { message: 'no rpc' } })),
    from: jest.fn((table: string) => {
      const query: Query = { table, filters: [], order: [] };
      queries.push(query);

      const rowsFor = (): any[] => {
        const owner = query.filters.find(([col]) => col === 'user_id')?.[1];
        const id = query.filters.find(([col]) => col === 'id')?.[1];
        if (query.table === 'shopping_lists') {
          const all = [
            { id: 'list-old', user_id: 'user-1', created_at: '2026-01-01T00:00:00.000Z' },
            { id: 'list-new', user_id: 'user-1', created_at: '2026-06-01T00:00:00.000Z' },
            { id: 'list-other', user_id: 'user-2', created_at: '2026-06-02T00:00:00.000Z' },
          ];
          return all.filter(
            (row) =>
              (owner === undefined || row.user_id === owner) && (id === undefined || row.id === id)
          );
        }
        if (query.table === 'shopping_list_items') {
          const listId = query.filters.find(([col]) => col === 'shopping_list_id')?.[1];
          return [
            { id: 'it-1', name: `item of ${listId}`, quantity: 1, unit: 'pcs', is_checked: false },
          ];
        }
        return [];
      };

      const chain: any = {
        select: () => chain,
        eq: (column: string, value: unknown) => {
          query.filters.push([column, value]);
          return chain;
        },
        in: () => chain,
        not: () => chain,
        order: (column: string, options?: { ascending?: boolean }) => {
          query.order.push([column, options?.ascending !== false]);
          return chain;
        },
        limit: (count: number) => {
          let rows = rowsFor();
          const [column, ascending] = query.order[0] ?? [];
          if (column) {
            rows = [...rows].sort(
              (a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1)
            );
          }
          return Promise.resolve({ data: rows.slice(0, count), error: null });
        },
        maybeSingle: () => Promise.resolve({ data: rowsFor()[0] ?? null, error: null }),
        single: () => Promise.resolve({ data: rowsFor()[0] ?? null, error: null }),
      };
      return chain;
    }),
  },
}));

import { buildContextSnapshot } from '../../src/services/holoChatContextService';

const listQueries = () => queries.filter((q) => q.table === 'shopping_lists');

beforeEach(() => {
  queries.length = 0;
});

describe('shopping list selection in the context snapshot', () => {
  it('uses the list the caller named, filtered by owner', async () => {
    const context = await buildContextSnapshot('user-1', 'en', { shoppingListId: 'list-old' });

    expect(context.shoppingList.listId).toBe('list-old');
    const lookup = listQueries()[0];
    expect(lookup.filters).toEqual(
      expect.arrayContaining([
        ['id', 'list-old'],
        ['user_id', 'user-1'],
      ])
    );
  });

  it('ignores a list belonging to someone else', async () => {
    const context = await buildContextSnapshot('user-1', 'en', { shoppingListId: 'list-other' });

    // Falls back rather than reading another user's list.
    expect(context.shoppingList.listId).toBe('list-new');
  });

  it('falls back to the newest list, not an arbitrary one', async () => {
    const context = await buildContextSnapshot('user-1', 'en');

    expect(context.shoppingList.listId).toBe('list-new');
    // An unordered limit(1) is what made this ambiguous in the first place.
    expect(listQueries()[0].order).toEqual([['created_at', false]]);
  });
});
