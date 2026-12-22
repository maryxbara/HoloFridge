jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1234' }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 'tok' } }) } }));
const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { post: (...a: unknown[]) => mockPost(...a), get: (...a: unknown[]) => mockGet(...a) } }));

import { applyInventory, fetchInventoryPreview, undoMealInventory } from '../stockApi';

beforeEach(() => {
  mockPost.mockReset();
  mockGet.mockReset();
});

describe('stockApi', () => {
  it('sends the Idempotency-Key and the exact rows on apply', async () => {
    mockPost.mockResolvedValue({ success: true, data: { events: [{ id: 'e1' }] } });
    const res = await applyInventory('m1', [{ inventory_item_id: 'i1', version: 3, decrement: 250 }], 'key-0001');
    expect(res.ok).toBe(true);
    expect(mockPost).toHaveBeenCalledWith('/api/meals/m1/inventory-apply', { apply: [{ inventory_item_id: 'i1', version: 3, decrement: 250 }] }, 'tok', 15000, {
      userAction: true,
      headers: { 'Idempotency-Key': 'key-0001' },
    });
  });

  it('maps the stock error codes to reasons', async () => {
    for (const [code, reason] of [
      ['VERSION_CONFLICT', 'conflict'],
      ['NEGATIVE_STOCK', 'negative'],
      ['FAMILY_PERMISSION_DENIED', 'permission'],
      ['STOCK_RPC_UNAVAILABLE', 'provider'],
      ['feature_locked', 'locked'],
      ['MEAL_NOT_FOUND', 'not_found'],
    ] as const) {
      mockPost.mockResolvedValueOnce({ success: false, code });
      const res = await fetchInventoryPreview('m1');
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toBe(reason);
    }
  });

  it('undo reverses only the live events, one key each, and stops at the first refusal', async () => {
    mockGet.mockResolvedValue({ success: true, data: { events: [{ id: 'e1', reversed: true }, { id: 'e2', reversed: false }, { id: 'e3', reversed: false }] } });
    mockPost.mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false, code: 'INCONSISTENT_STOCK' });
    const res = await undoMealInventory('m1');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('inconsistent');
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockPost.mock.calls[0][0]).toBe('/api/stock-events/e2/reverse');
    expect(mockPost.mock.calls[0][4].headers['Idempotency-Key']).toMatch(/^meal-/);
    expect(mockPost.mock.calls[1][0]).toBe('/api/stock-events/e3/reverse');
  });

  it('undo reports the count when everything went back', async () => {
    mockGet.mockResolvedValue({ success: true, data: { events: [{ id: 'e1' }, { id: 'e2' }] } });
    mockPost.mockResolvedValue({ success: true });
    const res = await undoMealInventory('m1');
    expect(res).toEqual({ ok: true, data: { reversed: 2 } });
  });
});
