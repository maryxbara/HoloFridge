/**
 * supabaseStore().taskDone: the reads behind "Already done" (spec 4.2) — five
 * products added or held, one shopping list item, one rescue that was not
 * wasted, always for this account only.
 */
jest.mock('../../src/config/supabase', () => ({ supabase: {} }));
jest.mock('../../src/utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } }));

import { supabaseStore } from '../../src/academy/service';

type Call = { table: string; filters: [string, string, unknown][] };

function fakeDb(answer: (call: Call) => { count?: number; data?: unknown; error?: unknown }) {
  const calls: Call[] = [];
  const db = {
    from(table: string) {
      const call: Call = { table, filters: [] };
      calls.push(call);
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => (call.filters.push(['eq', k, v]), q),
        in: (k: string, v: unknown) => (call.filters.push(['in', k, v]), q),
        limit: () => q,
        then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) => {
          try {
            const r = answer(call);
            resolve({ count: r.count ?? null, data: r.data ?? null, error: r.error ?? null });
          } catch (e) {
            reject(e);
          }
        },
      };
      return q;
    },
  };
  return { db, calls };
}

const U = 'user-1';

describe('taskDone', () => {
  it('fill: five inventory_added events, or five products held', async () => {
    const events = fakeDb((c) => ({ count: c.table === 'user_events' ? 5 : 0 }));
    await expect(supabaseStore(events.db).taskDone(U, 'fill')).resolves.toBe(true);
    expect(events.calls[0]).toEqual({ table: 'user_events', filters: [['eq', 'user_id', U], ['eq', 'event_type', 'inventory_added']] });
    expect(events.calls).toHaveLength(1);

    const held = fakeDb((c) => ({ count: c.table === 'user_events' ? 2 : 5 }));
    await expect(supabaseStore(held.db).taskDone(U, 'fill')).resolves.toBe(true);
    expect(held.calls[1]).toEqual({ table: 'inventory_items', filters: [['eq', 'user_id', U]] });

    const four = fakeDb(() => ({ count: 4 }));
    await expect(supabaseStore(four.db).taskDone(U, 'fill')).resolves.toBe(false);
  });

  it('list: one item on one of this account’s lists', async () => {
    const yes = fakeDb((c) => (c.table === 'shopping_lists' ? { data: [{ id: 'l1' }, { id: 'l2' }] } : { count: 1 }));
    await expect(supabaseStore(yes.db).taskDone(U, 'list')).resolves.toBe(true);
    expect(yes.calls[0].filters).toEqual([['eq', 'user_id', U]]);
    expect(yes.calls[1]).toEqual({ table: 'shopping_list_items', filters: [['in', 'shopping_list_id', ['l1', 'l2']]] });

    const empty = fakeDb((c) => (c.table === 'shopping_lists' ? { data: [{ id: 'l1' }] } : { count: 0 }));
    await expect(supabaseStore(empty.db).taskDone(U, 'list')).resolves.toBe(false);

    const none = fakeDb(() => ({ data: [] }));
    await expect(supabaseStore(none.db).taskDone(U, 'list')).resolves.toBe(false);
    expect(none.calls).toHaveLength(1);
  });

  it('rescue: one outcome that kept the food, never a wasted one', async () => {
    const r = fakeDb(() => ({ count: 1 }));
    await expect(supabaseStore(r.db).taskDone(U, 'rescue')).resolves.toBe(true);
    expect(r.calls[0]).toEqual({ table: 'rescue_outcomes', filters: [['eq', 'user_id', U], ['in', 'outcome', ['rescued_cooked', 'rescued_frozen', 'used']]] });
    await expect(supabaseStore(fakeDb(() => ({ count: 0 })).db).taskDone(U, 'rescue')).resolves.toBe(false);
  });

  it('throws on a read error, which the service treats as not done', async () => {
    await expect(supabaseStore(fakeDb(() => ({ error: new Error('down') })).db).taskDone(U, 'rescue')).rejects.toThrow('down');
  });
});
