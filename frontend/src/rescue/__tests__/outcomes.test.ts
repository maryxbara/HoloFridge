const mockUpsert = jest.fn();
const mockQuery = { rows: [] as { value: number | string | null }[], filters: [] as unknown[][] };

jest.mock('@/services/supabase', () => {
  const chain: any = {};
  for (const m of ['select', 'eq', 'neq', 'gte', 'lt']) chain[m] = (...args: unknown[]) => (mockQuery.filters.push([m, ...args]), chain);
  chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: mockQuery.rows, error: null }).then(res);
  return { supabase: { from: () => ({ upsert: (...args: unknown[]) => mockUpsert(...args), ...chain }) } };
});

import { fetchKeptToday, keepsValue, outcomeRow, recordRescueOutcome } from '../outcomes';
import type { InventoryItem } from '@/store/useInventoryStore';

const item = (extra: Partial<InventoryItem> = {}): InventoryItem =>
  ({ id: 'i1', user_id: 'u', name: 'Greek yogurt', category: 'dairy_eggs', location: 'fridge', quantity: 1, unit: 'pcs', is_open: false, expiration_date: '2026-11-04', price_per_unit: 1.9, use_first_score: 0, created_at: '', updated_at: '', ...extra }) as InventoryItem;

describe('rescue outcomes', () => {
  beforeEach(() => {
    mockUpsert.mockReset();
    mockQuery.rows = [];
    mockQuery.filters = [];
  });

  it('keeps the value for every outcome except gone', () => {
    expect(['rescued_cooked', 'rescued_frozen', 'used', 'wasted'].map((o) => keepsValue(o as any))).toEqual([true, true, true, false]);
  });

  it('records price × quantity in the user currency, and no value at all without a price', () => {
    expect(outcomeRow('u', item({ quantity: 2 }), 'rescued_cooked', 'EUR', 'k1')).toEqual({
      user_id: 'u',
      inventory_item_id: 'i1',
      item_name_snapshot: 'Greek yogurt',
      outcome: 'rescued_cooked',
      quantity: 2,
      unit: 'pcs',
      value: 3.8,
      currency: 'EUR',
      expiration_date: '2026-11-04',
      idempotency_key: 'k1',
    });
    const unpriced = outcomeRow('u', item({ price_per_unit: null }), 'wasted', 'EUR', 'k2');
    expect(unpriced.value).toBeNull();
    expect(unpriced.currency).toBeNull();
  });

  it('writes once per Idempotency-Key', async () => {
    mockUpsert.mockResolvedValue({ error: null });
    const row = outcomeRow('u', item(), 'used', 'EUR', 'k3');
    await expect(recordRescueOutcome(row)).resolves.toBe(true);
    expect(mockUpsert).toHaveBeenCalledWith(row, { onConflict: 'user_id,idempotency_key', ignoreDuplicates: true });
  });

  it('sums what was kept today before the screen opened, in one currency, without the gone ones', async () => {
    mockQuery.rows = [{ value: '1.90' }, { value: 6.5 }, { value: null }];
    const until = new Date(2026, 10, 4, 9, 30);
    await expect(fetchKeptToday('u', 'EUR', until)).resolves.toBe(8.4);
    expect(mockQuery.filters).toEqual(
      expect.arrayContaining([
        ['eq', 'currency', 'EUR'],
        ['neq', 'outcome', 'wasted'],
        ['lt', 'created_at', until.toISOString()],
      ]),
    );
  });
});
