/**
 * A purchase must not die on a transient product lookup.
 *
 * The store's lookup answers with an empty list now and then, and the purchase
 * request repeats that same one-shot lookup and reports "SKU not found" for a
 * product that exists — which is what a tester hit on three SKUs that each
 * worked a minute later. The fetch is now retried, and a fetch that never
 * succeeds still opens the sheet so the store keeps the final say.
 */

const mockPost = jest.fn();

jest.mock('../api', () => ({
  apiClient: { post: (...args: unknown[]) => mockPost(...args) },
}));

jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ session: { access_token: 'token' } }) },
}));

let mockDeliverPurchase: ((purchase: unknown) => void) | undefined;

const mockIap = {
  initConnection: jest.fn(),
  fetchProducts: jest.fn(),
  purchaseUpdatedListener: jest.fn((cb: (purchase: unknown) => void) => {
    mockDeliverPurchase = cb;
    return { remove: jest.fn() };
  }),
  purchaseErrorListener: jest.fn(() => ({ remove: jest.fn() })),
  requestPurchase: jest.fn(),
  finishTransaction: jest.fn(),
  endConnection: jest.fn(),
};

jest.mock('react-native-iap', () => mockIap);

import { purchasePlan, getStoreProductId } from '../purchaseService';

const SKU = getStoreProductId('premium', 'monthly');

beforeEach(() => {
  jest.clearAllMocks();
  mockDeliverPurchase = undefined;
  mockIap.initConnection.mockResolvedValue(true);
  mockIap.requestPurchase.mockImplementation(async () => {
    mockDeliverPurchase?.({ purchaseToken: 'jws-receipt', id: 'tx-1' });
  });
  mockPost.mockResolvedValue({ success: true, data: { planId: 'premium' } });
});

describe('the product fetch before the purchase sheet', () => {
  it('retries a lookup that comes back empty, then opens the sheet', async () => {
    mockIap.fetchProducts
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: SKU }]);

    const result = await purchasePlan('premium', 'monthly');

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(2);
    expect(mockIap.requestPurchase).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
  });

  it('retries a lookup that throws', async () => {
    mockIap.fetchProducts
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce([{ id: SKU }]);

    const result = await purchasePlan('premium', 'monthly');

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(2);
    expect(result.success).toBe(true);
  });

  it('stops retrying once the SKU is there', async () => {
    mockIap.fetchProducts.mockResolvedValue([{ id: SKU }]);

    await purchasePlan('premium', 'monthly');

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(1);
  });

  it('still opens the sheet when every lookup fails', async () => {
    mockIap.fetchProducts.mockResolvedValue([]);

    const result = await purchasePlan('premium', 'monthly');

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(3);
    expect(mockIap.requestPurchase).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
  });

  it('sends the verified receipt to the backend and finishes the transaction', async () => {
    mockIap.fetchProducts.mockResolvedValue([{ id: SKU }]);

    await purchasePlan('premium', 'monthly');

    expect(mockPost).toHaveBeenCalledWith(
      '/api/users/subscription/verify-receipt',
      expect.objectContaining({
        platform: 'ios',
        receipt: 'jws-receipt',
        planId: 'premium',
        billingInterval: 'monthly',
        productId: SKU,
        transactionId: 'tx-1',
      }),
      'token',
      expect.any(Number),
    );
    expect(mockIap.finishTransaction).toHaveBeenCalled();
  });
});
