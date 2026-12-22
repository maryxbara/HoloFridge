/**
 * The paywall may only quote what the store will charge.
 *
 * Two rules hold everything here together. A price the card shows has to come
 * from the same Android offer the purchase sheet will bill, or the card
 * advertises one offer and sells another. And when the store says nothing we
 * say nothing: a missing price is absent from the map, which is what leaves the
 * card holding its headline's place instead of quoting a figure of ours.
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

import {
  getStoreProductId,
  getStoreYearlySavingsPercent,
  getBestYearlySavingsPercent,
  type StorePrice,
} from '../purchaseService';

type PurchaseService = typeof import('../purchaseService');

/** The cached prices are module state, so each test gets its own module. */
function loadService(): PurchaseService {
  let service!: PurchaseService;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    service = require('../purchaseService');
  });
  return service;
}

const PREMIUM_MONTHLY = getStoreProductId('premium', 'monthly');
const PREMIUM_YEARLY = getStoreProductId('premium', 'yearly');
const STANDARD_MONTHLY = getStoreProductId('standard', 'monthly');
const STANDARD_YEARLY = getStoreProductId('standard', 'yearly');

/** An iOS product: the price sits on the product itself. */
function appleProduct(id: string, display: string, price: number, currency: string) {
  return { id, displayPrice: display, price, currency };
}

/**
 * A Play subscription: no price on the product, only inside the offer's phases.
 * `recurrenceMode` 1 is the standing rate; 2 is a finite intro or trial phase.
 */
function playProduct(
  id: string,
  offers: Array<{
    offerToken: string;
    offerId?: string | null;
    phases: Array<{
      formattedPrice: string;
      priceAmountMicros: string;
      priceCurrencyCode: string;
      recurrenceMode: number;
    }>;
  }>,
) {
  return {
    id,
    subscriptionOfferDetailsAndroid: offers.map((offer) => ({
      offerToken: offer.offerToken,
      ...(offer.offerId !== undefined ? { offerId: offer.offerId } : {}),
      pricingPhases: { pricingPhaseList: offer.phases },
    })),
  };
}

function phase(formattedPrice: string, micros: string, currency: string, recurrenceMode: number) {
  return {
    formattedPrice,
    priceAmountMicros: micros,
    priceCurrencyCode: currency,
    recurrenceMode,
  };
}

function offerTokenOfLastRequest(): string {
  const [request] = mockIap.requestPurchase.mock.calls[mockIap.requestPurchase.mock.calls.length - 1];
  return request.request.google.subscriptionOffers[0].offerToken;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockDeliverPurchase = undefined;
  mockIap.initConnection.mockResolvedValue(true);
  mockIap.requestPurchase.mockImplementation(async () => {
    mockDeliverPurchase?.({ purchaseToken: 'jws-receipt', id: 'tx-1' });
  });
  mockPost.mockResolvedValue({ success: true, data: { planId: 'premium' } });
});

describe('reading the price Apple reports', () => {
  it('keeps the store\u2019s own formatting rather than rebuilding it', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockResolvedValue([
      appleProduct(PREMIUM_MONTHLY, '$9.99', 9.99, 'USD'),
    ]);

    const prices = await service.getStorePrices();

    expect(prices[PREMIUM_MONTHLY]).toEqual({
      display: '$9.99',
      amount: 9.99,
      currency: 'USD',
    });
  });

  it('accepts the pre-v15 localizedPrice field', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockResolvedValue([
      { id: PREMIUM_MONTHLY, localizedPrice: '\u20ac9,99', price: 9.99, currency: 'EUR' },
    ]);

    const prices = await service.getStorePrices();

    expect(prices[PREMIUM_MONTHLY].display).toBe('\u20ac9,99');
  });
});

describe('reading the price Google reports', () => {
  it('finds the price inside the offer, where Play puts it for subscriptions', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockResolvedValue([
      playProduct(PREMIUM_MONTHLY, [
        { offerToken: 'offer-a', phases: [phase('39,99 z\u0142', '39990000', 'PLN', 1)] },
      ]),
    ]);

    const prices = await service.getStorePrices();

    expect(prices[PREMIUM_MONTHLY]).toEqual({
      display: '39,99 z\u0142',
      amount: 39.99,
      currency: 'PLN',
    });
  });

  it('quotes the standing rate, not the free trial that precedes it', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockResolvedValue([
      playProduct(PREMIUM_MONTHLY, [
        {
          offerToken: 'offer-a',
          phases: [
            phase('Free', '0', 'PLN', 2),
            phase('39,99 z\u0142', '39990000', 'PLN', 1),
          ],
        },
      ]),
    ]);

    const prices = await service.getStorePrices();

    expect(prices[PREMIUM_MONTHLY].display).toBe('39,99 z\u0142');
    expect(prices[PREMIUM_MONTHLY].amount).toBe(39.99);
  });

  it('falls back to the last priced phase when no phase recurs forever', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockResolvedValue([
      playProduct(PREMIUM_MONTHLY, [
        {
          offerToken: 'offer-a',
          phases: [
            phase('Free', '0', 'PLN', 2),
            phase('19,99 z\u0142', '19990000', 'PLN', 2),
            phase('39,99 z\u0142', '39990000', 'PLN', 3),
          ],
        },
      ]),
    ]);

    const prices = await service.getStorePrices();

    expect(prices[PREMIUM_MONTHLY].display).toBe('39,99 z\u0142');
  });

  it('quotes the same offer the sheet will bill', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockResolvedValue([
      playProduct(PREMIUM_MONTHLY, [
        { offerToken: 'offer-billed', phases: [phase('39,99 z\u0142', '39990000', 'PLN', 1)] },
        { offerToken: 'offer-other', phases: [phase('99,99 z\u0142', '99990000', 'PLN', 1)] },
      ]),
    ]);

    const prices = await service.getStorePrices();
    await service.purchasePlan('premium', 'monthly');

    expect(prices[PREMIUM_MONTHLY].display).toBe('39,99 z\u0142');
    expect(offerTokenOfLastRequest()).toBe('offer-billed');
  });
});

describe('which Play offer is quoted and bought', () => {
  const base = { offerToken: 'base-token', offerId: null, phases: [phase('199,99 z\u0142', '199990000', 'PLN', 1)] };
  const trial = {
    offerToken: 'trial-token',
    offerId: 'free-week',
    phases: [phase('Free', '0', 'PLN', 2), phase('199,99 z\u0142', '199990000', 'PLN', 1)],
  };
  const introPrice = {
    offerToken: 'intro-token',
    offerId: 'first-year-half',
    phases: [phase('99,99 z\u0142', '99990000', 'PLN', 2), phase('199,99 z\u0142', '199990000', 'PLN', 1)],
  };

  async function quoteAndBuy(offers: Array<typeof base>) {
    const service = loadService();
    mockIap.fetchProducts.mockResolvedValue([playProduct(PREMIUM_YEARLY, offers)]);
    const prices = await service.getStorePrices();
    await service.purchasePlan('premium', 'yearly');
    return { price: prices[PREMIUM_YEARLY], token: offerTokenOfLastRequest() };
  }

  it('base plan listed first: the free trial is still the one quoted and bought', async () => {
    const { price, token } = await quoteAndBuy([base, trial]);
    expect(token).toBe('trial-token');
    expect(price.display).toBe('199,99 z\u0142');
    expect(price.introOffer).toMatchObject({ kind: 'free_trial' });
  });

  it('free trial listed first: the free trial', async () => {
    const { price, token } = await quoteAndBuy([trial, base]);
    expect(token).toBe('trial-token');
    expect(price.introOffer).toMatchObject({ kind: 'free_trial' });
  });

  it('no free trial: the base plan, not a discounted offer listed ahead of it', async () => {
    const { price, token } = await quoteAndBuy([introPrice, base]);
    expect(token).toBe('base-token');
    expect(price.display).toBe('199,99 z\u0142');
    expect(price.introOffer).toBeUndefined();
  });

  it('not eligible for the trial (Play leaves it out): the base plan with no trial line', async () => {
    const { price, token } = await quoteAndBuy([base]);
    expect(token).toBe('base-token');
    expect(price.introOffer).toBeUndefined();
  });
});

describe('when the store reports no price', () => {
  it('leaves the SKU out rather than inventing one', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockResolvedValue([
      { id: PREMIUM_MONTHLY, subscriptionOfferDetailsAndroid: [{ offerToken: 'offer-a' }] },
    ]);

    const prices = await service.getStorePrices();

    expect(prices[PREMIUM_MONTHLY]).toBeUndefined();
  });

  it('is empty when the lookup fails outright', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockRejectedValue(new Error('network error'));

    const prices = await service.getStorePrices();

    expect(prices).toEqual({});
  });

  it('still reports the display price when the amount is withheld', async () => {
    const service = loadService();
    mockIap.fetchProducts.mockResolvedValue([
      { id: PREMIUM_MONTHLY, displayPrice: '\u20ac9,99' },
    ]);

    const prices = await service.getStorePrices();

    // The headline can be shown; only the derived weekly figure is impossible,
    // which the card decides from `amount` being null.
    expect(prices[PREMIUM_MONTHLY]).toEqual({
      display: '\u20ac9,99',
      amount: null,
      currency: '',
    });
  });
});

describe('the yearly saving quoted on the billing toggle', () => {
  const price = (amount: number | null, currency = 'USD'): StorePrice => ({
    display: 'irrelevant',
    amount,
    currency,
  });

  it('is the discount between the store\u2019s own monthly and yearly amounts', () => {
    // 12 x 9.99 = 119.88 against 59.99 is a saving of 50%.
    const prices = {
      [PREMIUM_MONTHLY]: price(9.99),
      [PREMIUM_YEARLY]: price(59.99),
    };

    expect(getStoreYearlySavingsPercent(prices, 'premium')).toBe(50);
  });

  it('is unavailable when either amount is missing', () => {
    expect(getStoreYearlySavingsPercent({ [PREMIUM_MONTHLY]: price(9.99) }, 'premium')).toBeNull();
    expect(getStoreYearlySavingsPercent({ [PREMIUM_YEARLY]: price(59.99) }, 'premium')).toBeNull();
    expect(
      getStoreYearlySavingsPercent(
        { [PREMIUM_MONTHLY]: price(null), [PREMIUM_YEARLY]: price(59.99) },
        'premium',
      ),
    ).toBeNull();
  });

  it('makes no claim when a year costs the same or more', () => {
    expect(
      getStoreYearlySavingsPercent(
        { [PREMIUM_MONTHLY]: price(9.99), [PREMIUM_YEARLY]: price(119.88) },
        'premium',
      ),
    ).toBeNull();
    expect(
      getStoreYearlySavingsPercent(
        { [PREMIUM_MONTHLY]: price(9.99), [PREMIUM_YEARLY]: price(200) },
        'premium',
      ),
    ).toBeNull();
  });

  it('"up to" is the best saving across the plans, not the first', () => {
    const prices = {
      [STANDARD_MONTHLY]: price(4.99),
      [STANDARD_YEARLY]: price(53.89), // ~10%
      [PREMIUM_MONTHLY]: price(9.99),
      [PREMIUM_YEARLY]: price(59.99), // 50%
    };

    expect(getBestYearlySavingsPercent(prices)).toBe(50);
  });

  it('is unavailable when no plan has a pair of prices, so the badge hides', () => {
    expect(getBestYearlySavingsPercent({})).toBeNull();
    expect(getBestYearlySavingsPercent({ [PREMIUM_MONTHLY]: price(9.99) })).toBeNull();
  });
});
