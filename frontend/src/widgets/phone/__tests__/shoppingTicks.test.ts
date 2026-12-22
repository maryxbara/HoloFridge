/**
 * The shopping widget's ticks wait in the App Group until the server has
 * answered for them; a failed sync keeps the tick for the next open.
 */
jest.mock('@/store/useShoppingListStore', () => {
  let state = { lists: [] as unknown[] };
  return {
    useShoppingListStore: {
      getState: () => state,
      setState: (part: object) => {
        state = { ...state, ...part };
      },
    },
  };
});

import { syncShoppingTicks, tickKey, type PendingShoppingTick, type ShoppingTicksIO, type TickWrite } from '../shoppingTicks';
import { useShoppingListStore } from '@/store/useShoppingListStore';

const ITEM = '0f8b6c1e-2d4a-4b7e-9c3f-5a6b7c8d9e0f';

describe('syncShoppingTicks', () => {
  it('a tick whose sync fails stays queued, and the next open writes it and lets it go', async () => {
    const now = Date.UTC(2026, 10, 6, 12, 0);
    let queue: PendingShoppingTick[] = [{ itemId: ITEM, listId: 'l1', checked: true, owner: 'u1', timestamp: now - 60_000 }];
    const answers: (TickWrite | null)[] = [null, 'written'];
    const writes: [string, boolean, string][] = [];
    const io: ShoppingTicksIO = {
      peek: () => queue,
      remove: (keys) => {
        queue = queue.filter((t) => !keys.includes(tickKey(t)));
      },
      write: async (itemId, checked, at) => {
        writes.push([itemId, checked, at]);
        return answers.shift() ?? null;
      },
    };
    useShoppingListStore.setState({ lists: [{ id: 'l1', items: [{ id: ITEM, name: 'Milk', is_checked: false }] }] as never });

    await expect(syncShoppingTicks('u1', io, now)).resolves.toBe(0);
    expect(queue).toHaveLength(1);
    expect(useShoppingListStore.getState().lists[0].items?.[0].is_checked).toBe(false);

    await expect(syncShoppingTicks('u1', io, now + 3_600_000)).resolves.toBe(1);
    expect(queue).toHaveLength(0);
    // The widget's value as it was, guarded by when it was ticked.
    expect(writes).toEqual([
      [ITEM, true, new Date(now - 60_000).toISOString()],
      [ITEM, true, new Date(now - 60_000).toISOString()],
    ]);
    expect(useShoppingListStore.getState().lists[0].items?.[0].is_checked).toBe(true);
  });
});
