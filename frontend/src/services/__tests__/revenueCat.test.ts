const mockPurchases = {
  configure: jest.fn(),
  logIn: jest.fn(() => Promise.resolve({})),
  logOut: jest.fn(() => Promise.resolve({})),
  recordPurchase: jest.fn(() => Promise.resolve({})),
  syncPurchasesForResult: jest.fn(() => Promise.resolve({})),
  enableAdServicesAttributionTokenCollection: jest.fn((): Promise<void> => Promise.resolve()),
  checkTrialOrIntroductoryPriceEligibility: jest.fn((): Promise<unknown> => Promise.resolve({})),
  INTRO_ELIGIBILITY_STATUS: {
    INTRO_ELIGIBILITY_STATUS_UNKNOWN: 0,
    INTRO_ELIGIBILITY_STATUS_INELIGIBLE: 1,
    INTRO_ELIGIBILITY_STATUS_ELIGIBLE: 2,
    INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS: 3,
  },
};
const mockAttach = jest.fn();
const mockCaptureMessage = jest.fn();
jest.mock('@/config/sentry', () => ({
  captureMessage: (...args: unknown[]) => mockCaptureMessage(...args),
}));
let mockAppOwnership: string | null = null;

jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: mockPurchases,
  PURCHASES_ARE_COMPLETED_BY_TYPE: { MY_APP: 'MY_APP' },
  STOREKIT_VERSION: { STOREKIT_2: 'STOREKIT_2' },
}));
jest.mock('@/analytics/attribution', () => ({ attachRevenueCat: (p: unknown) => mockAttach(p) }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { get appOwnership() { return mockAppOwnership; } },
}));

type RevenueCat = typeof import('../revenueCat');

// babel-preset-expo inlines EXPO_PUBLIC_* when the file is compiled, so the
// key has to be in place before the first require and cannot be removed later.
process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'appl_test';

const load = (): RevenueCat => {
  let mod!: RevenueCat;
  jest.isolateModules(() => {
    mod = require('../revenueCat');
  });
  return mod;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAppOwnership = null;
});

afterAll(() => {
  delete process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
});

describe('configureRevenueCat', () => {
  it('lets the app complete purchases on StoreKit 2 and attaches attribution', () => {
    load().configureRevenueCat('user-1');
    expect(mockPurchases.configure).toHaveBeenCalledWith({
      apiKey: 'appl_test',
      appUserID: 'user-1',
      purchasesAreCompletedBy: { type: 'MY_APP', storeKitVersion: 'STOREKIT_2' },
    });
    expect(mockAttach).toHaveBeenCalledWith(mockPurchases);
  });

  it('configures once per launch', () => {
    const rc = load();
    rc.configureRevenueCat(null);
    rc.configureRevenueCat('user-1');
    expect(mockPurchases.configure).toHaveBeenCalledTimes(1);
  });

  it('stays off in Expo Go', () => {
    mockAppOwnership = 'expo';
    load().configureRevenueCat('user-1');
    expect(mockPurchases.configure).not.toHaveBeenCalled();
  });
});

describe('Apple Search Ads attribution', () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it('is enabled once, right after configure', () => {
    const rc = load();
    rc.configureRevenueCat(null);
    rc.configureRevenueCat('user-1');
    expect(mockPurchases.enableAdServicesAttributionTokenCollection).toHaveBeenCalledTimes(1);
    expect(mockPurchases.configure.mock.invocationCallOrder[0])
      .toBeLessThan(mockPurchases.enableAdServicesAttributionTokenCollection.mock.invocationCallOrder[0]);
  });

  it('is not enabled in Expo Go, where RevenueCat is not configured', () => {
    mockAppOwnership = 'expo';
    load().configureRevenueCat('user-1');
    expect(mockPurchases.enableAdServicesAttributionTokenCollection).not.toHaveBeenCalled();
  });

  it('a rejection becomes a Sentry warning and RevenueCat stays configured', async () => {
    mockPurchases.enableAdServicesAttributionTokenCollection.mockImplementationOnce(() => Promise.reject(new Error('no adservices')));
    const rc = load();
    expect(() => rc.configureRevenueCat('user-1')).not.toThrow();
    await flush();
    expect(mockCaptureMessage).toHaveBeenCalledWith('RevenueCat AdServices attribution not enabled', 'warning', {
      revenueCat: { error: 'no adservices' },
    });
    await rc.identifyRevenueCat('user-2');
    expect(mockPurchases.logIn).toHaveBeenCalledWith('user-2');
  });

  it('a synchronous throw is caught the same way', async () => {
    mockPurchases.enableAdServicesAttributionTokenCollection.mockImplementationOnce(() => { throw new Error('not configured'); });
    const rc = load();
    expect(() => rc.configureRevenueCat('user-1')).not.toThrow();
    expect(mockCaptureMessage).toHaveBeenCalledWith('RevenueCat AdServices attribution not enabled', 'warning', {
      revenueCat: { error: 'not configured' },
    });
    expect(mockAttach).toHaveBeenCalledWith(mockPurchases);
  });
});

describe('identifyRevenueCat', () => {
  it('logs in and out only when the user changes', async () => {
    const rc = load();
    rc.configureRevenueCat(null);
    await rc.identifyRevenueCat(null);
    expect(mockPurchases.logIn).not.toHaveBeenCalled();
    await rc.identifyRevenueCat('user-1');
    await rc.identifyRevenueCat('user-1');
    expect(mockPurchases.logIn).toHaveBeenCalledTimes(1);
    await rc.identifyRevenueCat(null);
    expect(mockPurchases.logOut).toHaveBeenCalledTimes(1);
  });

  it('does nothing before configure', async () => {
    await load().identifyRevenueCat('user-1');
    expect(mockPurchases.logIn).not.toHaveBeenCalled();
  });
});

describe('recording purchases', () => {
  it('records the product on iOS', async () => {
    const rc = load();
    rc.configureRevenueCat('user-1');
    await rc.recordStorePurchase('com.holofridge.app.premium.monthly');
    expect(mockPurchases.recordPurchase).toHaveBeenCalledWith('com.holofridge.app.premium.monthly');
  });

  it('never throws into the purchase flow', async () => {
    mockPurchases.recordPurchase.mockImplementationOnce(() => Promise.reject(new Error('boom')));
    const rc = load();
    rc.configureRevenueCat('user-1');
    await expect(rc.recordStorePurchase('x')).resolves.toBeUndefined();
    await expect(rc.syncStorePurchases()).resolves.toBeUndefined();
  });
});

describe('introOfferEligibility', () => {
  const YEARLY = 'com.holofridge.app.premium.yearly';
  const MONTHLY = 'com.holofridge.app.premium.monthly';

  it('names only the products RevenueCat calls ELIGIBLE, keeping every status', async () => {
    mockPurchases.checkTrialOrIntroductoryPriceEligibility.mockResolvedValueOnce({
      [YEARLY]: { status: 2, description: 'eligible' },
      [MONTHLY]: { status: 1, description: 'ineligible' },
    });
    const rc = load();
    rc.configureRevenueCat('user-1');
    await expect(rc.introOfferEligibility([YEARLY, MONTHLY])).resolves.toEqual({ eligible: [YEARLY], statuses: { [YEARLY]: 2, [MONTHLY]: 1 } });
    expect(mockPurchases.checkTrialOrIntroductoryPriceEligibility).toHaveBeenCalledWith([YEARLY, MONTHLY]);
  });

  it('an error, never a guess: before configure, on a rejection, and when RevenueCat does not answer in time', async () => {
    await expect(load().introOfferEligibility([YEARLY])).resolves.toEqual({ error: 'revenuecat not configured' });

    mockPurchases.checkTrialOrIntroductoryPriceEligibility.mockRejectedValueOnce(new Error('offline'));
    const rc = load();
    rc.configureRevenueCat('user-1');
    await expect(rc.introOfferEligibility([YEARLY])).resolves.toEqual({ error: 'offline' });

    jest.useFakeTimers();
    try {
      mockPurchases.checkTrialOrIntroductoryPriceEligibility.mockReturnValueOnce(new Promise(() => {}));
      const pending = rc.introOfferEligibility([YEARLY]);
      jest.advanceTimersByTime(4000);
      await expect(pending).resolves.toEqual({ error: 'revenuecat eligibility timed out' });
    } finally {
      jest.useRealTimers();
    }
  });
});
