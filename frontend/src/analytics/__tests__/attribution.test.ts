const mockInitializeSDK = jest.fn();
const mockGetAnonymousID = jest.fn();
const mockGetTracking = jest.fn();
const mockRequestTracking = jest.fn();
const mockExtra: { metaAttribution?: boolean } = { metaAttribution: true };

jest.mock('react-native-fbsdk-next', () => ({
  Settings: { initializeSDK: () => mockInitializeSDK() },
  AppEventsLogger: { getAnonymousID: () => mockGetAnonymousID() },
}));
jest.mock('expo-tracking-transparency', () => ({
  getTrackingPermissionsAsync: () => mockGetTracking(),
  requestTrackingPermissionsAsync: () => mockRequestTracking(),
}));
jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { get expoConfig() { return { extra: mockExtra }; }, appOwnership: null },
}));

type Attribution = typeof import('../attribution');

const load = (): Attribution => {
  let mod!: Attribution;
  jest.isolateModules(() => {
    mod = require('../attribution');
  });
  return mod;
};

const flush = () => new Promise((resolve) => setImmediate(resolve));

const fakePurchases = () => ({
  collectDeviceIdentifiers: jest.fn(),
  setFBAnonymousID: jest.fn(),
});

beforeEach(() => {
  jest.clearAllMocks();
  mockExtra.metaAttribution = true;
  mockGetAnonymousID.mockResolvedValue('meta-anon-1');
  mockGetTracking.mockResolvedValue({ status: 'granted' });
  mockRequestTracking.mockResolvedValue({ status: 'granted' });
});

describe('startMeta', () => {
  it('starts the SDK once', () => {
    const a = load();
    a.startMeta();
    a.startMeta();
    expect(mockInitializeSDK).toHaveBeenCalledTimes(1);
  });

  it('does nothing in a build made without a client token', () => {
    mockExtra.metaAttribution = false;
    load().startMeta();
    expect(mockInitializeSDK).not.toHaveBeenCalled();
  });

  it('survives the SDK throwing', () => {
    mockInitializeSDK.mockImplementationOnce(() => { throw new Error('no native module'); });
    expect(() => load().startMeta()).not.toThrow();
  });
});

describe('RevenueCat attribution', () => {
  it('waits for the Meta SDK before handing anything over', async () => {
    const a = load();
    const purchases = fakePurchases();
    a.attachRevenueCat(purchases);
    await flush();
    expect(purchases.collectDeviceIdentifiers).not.toHaveBeenCalled();

    a.startMeta();
    await flush();
    expect(purchases.collectDeviceIdentifiers).toHaveBeenCalledTimes(1);
    expect(purchases.setFBAnonymousID).toHaveBeenCalledWith('meta-anon-1');
  });

  it('waits for RevenueCat when Meta started first', async () => {
    const a = load();
    a.startMeta();
    await flush();
    const purchases = fakePurchases();
    a.attachRevenueCat(purchases);
    await flush();
    expect(purchases.setFBAnonymousID).toHaveBeenCalledWith('meta-anon-1');
  });

  it('waits for the ATT answer, then runs once it is given', async () => {
    mockGetTracking.mockResolvedValue({ status: 'undetermined' });
    const a = load();
    const purchases = fakePurchases();
    a.startMeta();
    a.attachRevenueCat(purchases);
    await flush();
    expect(purchases.collectDeviceIdentifiers).not.toHaveBeenCalled();

    mockGetTracking
      .mockResolvedValueOnce({ status: 'undetermined' })
      .mockResolvedValue({ status: 'denied' });
    await a.askTrackingOnce();
    expect(mockRequestTracking).toHaveBeenCalledTimes(1);
    expect(purchases.collectDeviceIdentifiers).toHaveBeenCalledTimes(1);
    expect(purchases.setFBAnonymousID).toHaveBeenCalledWith('meta-anon-1');
  });

  it('does not ask again once iOS has an answer', async () => {
    mockGetTracking.mockResolvedValue({ status: 'denied' });
    await load().askTrackingOnce();
    expect(mockRequestTracking).not.toHaveBeenCalled();
  });

  it('swallows SDK errors', async () => {
    mockGetAnonymousID.mockRejectedValue(new Error('boom'));
    const a = load();
    a.startMeta();
    const purchases = fakePurchases();
    a.attachRevenueCat(purchases);
    await expect(a.syncRevenueCatAttribution()).resolves.toBeUndefined();
    expect(purchases.setFBAnonymousID).not.toHaveBeenCalled();
  });
});
