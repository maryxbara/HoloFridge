const mockPurchases = {
  configure: jest.fn(),
  recordPurchase: jest.fn(() => Promise.resolve({})),
  syncPurchasesForResult: jest.fn(() => Promise.resolve({})),
  enableAdServicesAttributionTokenCollection: jest.fn(() => Promise.resolve()),
};

jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: mockPurchases,
  PURCHASES_ARE_COMPLETED_BY_TYPE: { MY_APP: 'MY_APP' },
  STOREKIT_VERSION: { STOREKIT_2: 'STOREKIT_2' },
}));
jest.mock('@/analytics/attribution', () => ({ attachRevenueCat: jest.fn() }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { appOwnership: null } }));

it('syncs with Play after a purchase instead of recording it', async () => {
  process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY = 'goog_test';
  let rc!: typeof import('../revenueCat');
  jest.isolateModules(() => {
    rc = require('../revenueCat');
  });
  rc.configureRevenueCat('user-1');
  expect(mockPurchases.configure).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'goog_test' }));
  expect(mockPurchases.enableAdServicesAttributionTokenCollection).not.toHaveBeenCalled();
  await rc.recordStorePurchase('com.holofridge.app.premium.monthly');
  expect(mockPurchases.syncPurchasesForResult).toHaveBeenCalledTimes(1);
  expect(mockPurchases.recordPurchase).not.toHaveBeenCalled();
  delete process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
});
