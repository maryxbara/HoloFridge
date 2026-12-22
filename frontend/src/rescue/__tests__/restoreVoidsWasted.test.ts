/**
 * "It's gone" → Recently Deleted restore: the rescue's 'wasted' row goes away,
 * on full and partial restores, and a failed removal never blocks the restore.
 */

type Row = Record<string, any>;
const mockDb: Record<string, Row[]> = { inventory_items: [], deleted_inventory_items: [], rescue_outcomes: [] };
const mockFail = { deleteOutcomes: false };

jest.mock('@/services/supabase', () => {
  const builder = (table: string) => {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Row | Row[] | null = null;
    const filters: ((r: Row) => boolean)[] = [];
    let single = false;
    const run = () => {
      const rows = mockDb[table];
      const match = (r: Row) => filters.every((f) => f(r));
      if (op === 'insert') {
        const added = (Array.isArray(payload) ? payload : [payload!]).map((r, i) => ({ id: `${table}-${rows.length + i}`, ...r }));
        rows.push(...added);
        return { data: single ? added[0] : added, error: null };
      }
      if (op === 'update') {
        rows.filter(match).forEach((r) => Object.assign(r, payload));
        return { data: null, error: null };
      }
      if (op === 'delete') {
        if (table === 'rescue_outcomes' && mockFail.deleteOutcomes) return { data: null, error: { message: 'permission denied' } };
        mockDb[table] = rows.filter((r) => !match(r));
        return { data: null, error: null };
      }
      const found = rows.filter(match);
      return { data: single ? found[0] ?? null : found, error: null };
    };
    const b: any = {
      select: () => b,
      insert: (rows: Row | Row[]) => ((op = 'insert'), (payload = rows), b),
      update: (patch: Row) => ((op = 'update'), (payload = patch), b),
      delete: () => ((op = 'delete'), b),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), b),
      gte: () => b,
      order: () => b,
      single: () => ((single = true), b),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve().then(run).then(res, rej),
    };
    return b;
  };
  return {
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
      from: (table: string) => ({
        ...builder(table),
        upsert: async (row: Row) => {
          mockDb[table].push(row);
          return { error: null };
        },
      }),
    },
  };
});

const mockInventory = { items: [] as Row[] };
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: {
    getState: () => ({ items: mockInventory.items, setItems: (items: Row[]) => (mockInventory.items = items) }),
  },
  normalizeProductName: (n: string) => n.toLowerCase(),
  findExistingProduct: () => undefined,
}));

import { useRecentlyDeletedStore } from '@/store/useRecentlyDeletedStore';
import { outcomeRow, recordRescueOutcome } from '../outcomes';

const milk = { id: 'item-milk', user_id: 'u1', name: 'Milk', category: 'dairy_eggs', location: 'fridge', quantity: 2, unit: 'pcs', is_open: false, expiration_date: null, price_per_unit: 1.2, use_first_score: 0, created_at: '', updated_at: '' };

/** The mission's "It's gone": the item lands in Recently Deleted and a 'wasted' row is recorded. */
async function gone() {
  mockDb.deleted_inventory_items.push({ id: 'del-1', original_id: milk.id, user_id: 'u1', name: milk.name, category: milk.category, location: 'fridge', quantity: milk.quantity, unit: 'pcs', is_open: false, expiration_date: null, price_per_unit: 1.2, deleted_at: new Date().toISOString() });
  await recordRescueOutcome(outcomeRow('u1', milk as any, 'wasted', 'EUR', 'key-1'));
  await useRecentlyDeletedStore.getState().fetchDeletedItems();
}

const wastedRows = () => mockDb.rescue_outcomes.filter((r) => r.outcome === 'wasted' && r.inventory_item_id === milk.id);
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('restore voids the rescue "gone" row', () => {
  beforeEach(() => {
    mockDb.inventory_items = [];
    mockDb.deleted_inventory_items = [];
    mockDb.rescue_outcomes = [{ user_id: 'u1', inventory_item_id: 'other', outcome: 'wasted' }, { user_id: 'u1', inventory_item_id: milk.id, outcome: 'used' }];
    mockFail.deleteOutcomes = false;
    mockInventory.items = [];
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('gone → restore → no wasted row, other rows untouched', async () => {
    await gone();
    expect(wastedRows()).toHaveLength(1);
    const item = useRecentlyDeletedStore.getState().items[0] as any;
    expect(await useRecentlyDeletedStore.getState().restoreItem(item)).toBe(true);
    await flush();
    expect(wastedRows()).toHaveLength(0);
    expect(mockDb.rescue_outcomes).toEqual([
      { user_id: 'u1', inventory_item_id: 'other', outcome: 'wasted' },
      { user_id: 'u1', inventory_item_id: milk.id, outcome: 'used' },
    ]);
  });

  it('a partial restore removes the row too', async () => {
    await gone();
    const item = useRecentlyDeletedStore.getState().items[0] as any;
    expect(await useRecentlyDeletedStore.getState().restoreItem(item, 1)).toBe(true);
    await flush();
    expect(wastedRows()).toHaveLength(0);
    expect(mockDb.deleted_inventory_items[0].quantity).toBe(1);
  });

  it('a failed removal only warns, the restore still succeeds', async () => {
    mockFail.deleteOutcomes = true;
    await gone();
    const item = useRecentlyDeletedStore.getState().items[0] as any;
    expect(await useRecentlyDeletedStore.getState().restoreItem(item)).toBe(true);
    await flush();
    expect(mockInventory.items).toHaveLength(1);
    expect(wastedRows()).toHaveLength(1);
    expect(console.warn).toHaveBeenCalledWith('[Rescue] wasted outcome not removed:', 'permission denied');
  });
});
