/**
 * Reading the paywall loads the store products, so choosing a plan opens the
 * purchase sheet instead of waiting on a lookup first.
 *
 * The speed matters less than the rule that pays for it: the warm products
 * belong to the connection that fetched them, because both stores drop their
 * own product cache when the connection ends. So every path that closes the
 * connection has to leave the next tap doing its own lookup — the retry loop,
 * unchanged, is the floor this can never fall below.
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

import { getStoreProductId } from '../purchaseService';

type PurchaseService = typeof import('../purchaseService');

/** The warm products are module state, so each test gets its own module. */
function loadService(): PurchaseService {
  let service!: PurchaseService;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    service = require('../purchaseService');
  });
  return service;
}

const SKU = getStoreProductId('premium', 'monthly');

const storeProducts = [
  { id: SKU, subscriptionOfferDetailsAndroid: [{ offerToken: 'offer-premium-monthly' }] },
  { id: getStoreProductId('premium', 'yearly'), subscriptionOfferDetailsAndroid: [{ offerToken: 'offer-premium-yearly' }] },
  { id: getStoreProductId('standard', 'monthly'), subscriptionOfferDetailsAndroid: [{ offerToken: 'offer-standard-monthly' }] },
  { id: getStoreProductId('standard', 'yearly'), subscriptionOfferDetailsAndroid: [{ offerToken: 'offer-standard-yearly' }] },
];

/** Let the fire-and-forget prewarm settle. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function offerTokenOfLastRequest(): string {
  const [request] = mockIap.requestPurchase.mock.calls[mockIap.requestPurchase.mock.calls.length - 1];
  return request.request.google.subscriptionOffers[0].offerToken;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockDeliverPurchase = undefined;
  mockIap.initConnection.mockResolvedValue(true);
  mockIap.fetchProducts.mockResolvedValue(storeProducts);
  mockIap.requestPurchase.mockImplementation(async () => {
    mockDeliverPurchase?.({ purchaseToken: 'jws-receipt', id: 'tx-1' });
  });
  mockPost.mockResolvedValue({ success: true, data: { planId: 'premium' } });
});

describe('pre-warming the store products', () => {
  it('loads every sellable plan in one lookup', async () => {
    const service = loadService();

    service.prewarmPurchaseProducts();
    await flush();

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(1);
    expect(mockIap.fetchProducts).toHaveBeenCalledWith({
      skus: storeProducts.map((product) => product.id),
      type: 'subs',
    });
    expect(mockIap.endConnection).not.toHaveBeenCalled();
  });

  it('opens the sheet with the warm offer and no second lookup', async () => {
    const service = loadService();

    service.prewarmPurchaseProducts();
    await flush();
    const result = await service.purchasePlan('premium', 'monthly');

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(1);
    expect(offerTokenOfLastRequest()).toBe('offer-premium-monthly');
    expect(result.success).toBe(true);
  });

  it('does not fetch again while the products are still warm', async () => {
    const service = loadService();

    service.prewarmPurchaseProducts();
    await flush();
    service.prewarmPurchaseProducts();
    await flush();

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(1);
  });
});

describe('falling back when the products are not warm', () => {
  it('takes the retry path when nothing was warmed', async () => {
    const service = loadService();
    mockIap.fetchProducts
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: SKU, subscriptionOfferDetailsAndroid: [{ offerToken: 'offer-late' }] }]);

    const result = await service.purchasePlan('premium', 'monthly');

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(2);
    expect(offerTokenOfLastRequest()).toBe('offer-late');
    expect(result.success).toBe(true);
  });

  it('leaves the purchase its own lookup when the prewarm fails', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockRejectedValueOnce(new Error('network error'));

    service.prewarmPurchaseProducts();
    await flush();
    const result = await service.purchasePlan('premium', 'monthly');

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(2);
    expect(offerTokenOfLastRequest()).toBe('offer-premium-monthly');
    expect(result.success).toBe(true);
  });

  it('drops the warm products once a purchase closes the connection', async () => {
    const service = loadService();

    service.prewarmPurchaseProducts();
    await flush();
    await service.purchasePlan('premium', 'monthly');
    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(1);
    expect(mockIap.endConnection).toHaveBeenCalled();

    await service.purchasePlan('premium', 'monthly');

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(2);
  });

  it('drops the warm products when the paywall is dismissed', async () => {
    const service = loadService();

    service.prewarmPurchaseProducts();
    await flush();
    service.releasePurchasePrewarm();
    await flush();
    expect(mockIap.endConnection).toHaveBeenCalled();

    await service.purchasePlan('premium', 'monthly');

    expect(mockIap.fetchProducts).toHaveBeenCalledTimes(2);
  });

  it('keeps the connection a running purchase depends on', async () => {
    const service = loadService();
    mockIap.requestPurchase.mockImplementation(async () => {
      // The paywall going away while the sheet is up must not close the
      // connection the sheet is running on.
      service.releasePurchasePrewarm();
      mockDeliverPurchase?.({ purchaseToken: 'jws-receipt', id: 'tx-1' });
    });

    const result = await service.purchasePlan('premium', 'monthly');

    expect(result.success).toBe(true);
    expect(mockIap.endConnection).toHaveBeenCalledTimes(1);
  });
});
