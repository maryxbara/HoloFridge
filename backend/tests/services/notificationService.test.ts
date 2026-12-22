/**
 * Server-sent notifications and the preferences that gate them.
 *
 * Both gates are cheap to get wrong in a way no one notices: a missing filter
 * just means a user who switched something off keeps receiving it. So the point
 * of these tests is the query and the early return, not the copy.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

jest.mock('../../src/jobs/pushBatchWorker.js', () => ({
  enqueuePushBatches: jest.fn().mockResolvedValue(undefined),
}));

import { supabase } from '../../src/config/supabase';
import {
  sendShoppingReminders,
  sendFamilyDeletionNotification,
  sendFamilyShoppingDeletionNotification,
} from '../../src/services/notificationService.js';

const mockFrom = supabase.from as jest.Mock;

interface Call {
  table: string;
  method: string;
  args: unknown[];
}

/** What each table answers: `list` for a bare await, `row` for .single(). */
interface TableStub {
  list?: { data: unknown; count?: number; error?: unknown };
  row?: { data: unknown; error?: unknown };
  /**
   * Consumed in order by successive .single()/.maybeSingle() calls, for the
   * flows that read the same table about two different users. Falls back to
   * `row` once exhausted.
   */
  rows?: { data: unknown; error?: unknown }[];
}

let calls: Call[] = [];
let stubs: Record<string, TableStub> = {};

/**
 * A chainable Supabase stub. It is thenable, because the service awaits some
 * queries directly and finishes others with .single().
 */
function makeChain(table: string) {
  const stub = stubs[table] ?? {};
  const listResult = stub.list ?? { data: [], count: 0, error: null };
  const rowResult = stub.row ?? { data: null, error: null };

  const chain: Record<string, unknown> = {};
  const passthrough = ['select', 'eq', 'in', 'lte', 'gte', 'limit', 'order', 'update', 'delete', 'upsert'];
  for (const method of passthrough) {
    chain[method] = jest.fn((...args: unknown[]) => {
      calls.push({ table, method, args });
      return chain;
    });
  }
  for (const method of ['single', 'maybeSingle']) {
    chain[method] = jest.fn((...args: unknown[]) => {
      calls.push({ table, method, args });
      return Promise.resolve(stub.rows?.shift() ?? rowResult);
    });
  }
  chain.insert = jest.fn((...args: unknown[]) => {
    calls.push({ table, method: 'insert', args });
    return Promise.resolve({ data: null, error: null });
  });
  chain.then = (onFulfilled: (value: unknown) => unknown) =>
    Promise.resolve(listResult).then(onFulfilled);

  return chain;
}

const called = (table: string, method: string) =>
  calls.some((c) => c.table === table && c.method === method);

beforeEach(() => {
  calls = [];
  stubs = {};
  mockFrom.mockReset();
  mockFrom.mockImplementation((table: string) => makeChain(table));
});

describe('the weekly shopping reminder', () => {
  beforeEach(() => {
    stubs = {
      user_settings: {
        list: { data: [{ user_id: 'u1', notifications_enabled: true, language: 'en' }] },
        row: { data: { notifications_enabled: true, language: 'en' } },
      },
      shopping_lists: { list: { data: [{ id: 'list-1' }] } },
      shopping_list_items: { list: { data: null, count: 2 } },
      push_tokens: { list: { data: [] } },
    };
  });

  it('only considers users who have the shopping reminder switched on', async () => {
    await sendShoppingReminders();

    const filters = calls
      .filter((c) => c.table === 'user_settings' && c.method === 'eq')
      .map((c) => c.args);

    expect(filters).toContainEqual(['notifications_enabled', true]);
    expect(filters).toContainEqual(['notification_prefs->>shopping', 'true']);
  });

  it('sends the reminder to a user who qualifies', async () => {
    const sent = await sendShoppingReminders();

    expect(sent).toBe(1);
    expect(called('notifications', 'insert')).toBe(true);
  });

  it('says nothing to a user whose list is empty', async () => {
    stubs.shopping_list_items = { list: { data: null, count: 0 } };

    const sent = await sendShoppingReminders();

    expect(sent).toBe(0);
    expect(called('notifications', 'insert')).toBe(false);
  });
});

describe('family activity notifications', () => {
  const withFamilyPref = (family: unknown) => {
    stubs = {
      user_settings: { row: { data: { language: 'en', notification_prefs: { family } } } },
      push_tokens: { list: { data: [] } },
    };
  };

  it('tells the owner when a family member deletes a shared product', async () => {
    withFamilyPref(true);
    await sendFamilyDeletionNotification('owner-1', 'Anna', ['milk']);
    expect(called('notifications', 'insert')).toBe(true);
  });

  it('stays quiet when the owner turned family activity off', async () => {
    withFamilyPref(false);
    await sendFamilyDeletionNotification('owner-1', 'Anna', ['milk']);
    expect(called('notifications', 'insert')).toBe(false);
  });

  it('stays quiet about a shared product used for a recipe when the switch is off', async () => {
    withFamilyPref(false);
    await sendFamilyDeletionNotification('owner-1', 'Anna', ['milk'], {}, true);
    expect(called('notifications', 'insert')).toBe(false);
  });

  it('stays quiet about a deleted shopping list item when the switch is off', async () => {
    withFamilyPref(false);
    await sendFamilyShoppingDeletionNotification('owner-1', 'Anna', ['bread']);
    expect(called('notifications', 'insert')).toBe(false);
  });

  it('still tells the owner about a deleted shopping list item when the switch is on', async () => {
    withFamilyPref(true);
    await sendFamilyShoppingDeletionNotification('owner-1', 'Anna', ['bread']);
    expect(called('notifications', 'insert')).toBe(true);
  });

  it('treats a preference written before the switch existed as on', async () => {
    stubs = {
      user_settings: { row: { data: { language: 'en', notification_prefs: {} } } },
      push_tokens: { list: { data: [] } },
    };
    await sendFamilyDeletionNotification('owner-1', 'Anna', ['milk']);
    expect(called('notifications', 'insert')).toBe(true);
  });

  const insertedNotification = () =>
    calls.find((c) => c.table === 'notifications' && c.method === 'insert')
      ?.args[0] as { body: string; data: Record<string, unknown> };

  it('names the products in the owner language, not the language they were stored in', async () => {
    stubs = {
      user_settings: { row: { data: { language: 'ua', notification_prefs: { family: true } } } },
      push_tokens: { list: { data: [] } },
    };

    await sendFamilyDeletionNotification('owner-1', 'Anna', ['Eggplant', 'Munakoiso']);

    const inserted = insertedNotification();
    expect(inserted.body).toContain('Баклажан');
    expect(inserted.body).not.toContain('Eggplant');
    expect(inserted.data.productNames).toEqual(['Баклажан', 'Баклажан']);
  });

  it('leaves a product it does not recognise exactly as the member wrote it', async () => {
    stubs = {
      user_settings: { row: { data: { language: 'ua', notification_prefs: { family: true } } } },
      push_tokens: { list: { data: [] } },
    };

    await sendFamilyShoppingDeletionNotification('owner-1', 'Anna', ["Grandma's sauce"]);

    expect(insertedNotification().body).toContain("Grandma's sauce");
  });

  it('names the product inside a catalog title and leaves the brand alone', async () => {
    stubs = {
      user_settings: { row: { data: { language: 'ua', notification_prefs: { family: true } } } },
      push_tokens: { list: { data: [] } },
    };

    await sendFamilyShoppingDeletionNotification('owner-1', 'Anna', ['Energy Drink, Rockstar']);

    expect(insertedNotification().body).toContain('Енергетик, Rockstar');
  });

  it('writes in English rather than the language of the member who acted', async () => {
    stubs = {
      user_settings: {
        rows: [
          { data: { notification_prefs: { family: true } } },
          { data: { language: 'ua' } },
        ],
      },
      push_tokens: { list: { data: [] } },
    };

    await sendFamilyShoppingDeletionNotification('owner-1', 'Anna', ['Eggplant']);

    const inserted = insertedNotification();
    expect(inserted.body).toContain('Eggplant');
    expect(inserted.body).toContain('from your shopping list');
    expect(inserted.body).not.toContain('Баклажан');
  });

  it('falls back to English when the owner has no language', async () => {
    stubs = {
      user_settings: { row: { data: { notification_prefs: { family: true } } } },
      push_tokens: { list: { data: [] } },
    };

    await sendFamilyShoppingDeletionNotification('owner-1', 'Anna', ['Eggplant']);

    expect(insertedNotification().body).toContain('Eggplant');
  });
});
