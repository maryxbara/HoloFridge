/**
 * Feature flags at launch: flags any earlier launch saved start the session at
 * once and refresh in the background; with none saved the launch waits for the
 * network, capped.
 */

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));

const DAY = 24 * 60 * 60 * 1000;

/** A fresh launch: the flags module and the device storage it reads, from one module registry. */
const launch = () => {
  const flags: typeof import('@/services/featureFlags') = require('@/services/featureFlags');
  const mod = require('@react-native-async-storage/async-storage');
  const storage: { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void> } = mod.default ?? mod;
  return { flags, storage };
};

beforeEach(() => {
  jest.resetModules();
  mockGet.mockReset();
});

describe('saved flags at launch', () => {
  it('start the session on flags saved less than a day ago', async () => {
    const { flags, storage } = launch();
    await storage.setItem('holo-feature-flags', JSON.stringify({ flags: { home_v2: true }, savedAt: Date.now() - DAY / 2 }));
    expect(await flags.loadCachedFeatureFlags(DAY)).toBe(true);
    mockGet.mockReturnValue(new Promise(() => {}));
    expect(flags.isFeatureEnabled('home_v2')).toBe(true);
  });

  it('ignore flags a day old or older', async () => {
    const { flags, storage } = launch();
    await storage.setItem('holo-feature-flags', JSON.stringify({ flags: { home_v2: true }, savedAt: Date.now() - DAY }));
    expect(await flags.loadCachedFeatureFlags(DAY)).toBe(false);
    mockGet.mockReturnValue(new Promise(() => {}));
    expect(flags.isFeatureEnabled('home_v2')).toBe(false);
  });

  it('ignore missing or unreadable saves', async () => {
    const { flags, storage } = launch();
    expect(await flags.loadCachedFeatureFlags(DAY)).toBe(false);
    await storage.setItem('holo-feature-flags', '{not json');
    expect(await flags.loadCachedFeatureFlags(DAY)).toBe(false);
  });

  it('a successful fetch is saved for the next launch', async () => {
    const { flags, storage } = launch();
    mockGet.mockResolvedValue({ success: true, data: { flags: { kcal_v2: true } } });
    await flags.refreshFeatureFlags();
    await new Promise((r) => setImmediate(r));
    const saved = JSON.parse((await storage.getItem('holo-feature-flags'))!);
    expect(saved.flags).toEqual({ kcal_v2: true });
    expect(Date.now() - saved.savedAt).toBeLessThan(5000);
  });
});

describe('startFeatureFlags (launch)', () => {
  const WAIT = 3000;
  /** How long the launch waits, in fake ms, with a fetch that never answers. */
  const waitedMs = async (flags: typeof import('@/services/featureFlags')) => {
    let done = false;
    const p = flags.startFeatureFlags(WAIT).then(() => (done = true));
    let waited = 0;
    for (;;) {
      for (let i = 0; i < 50; i++) await Promise.resolve();
      if (done || waited >= WAIT * 2) break;
      jest.advanceTimersByTime(100);
      waited += 100;
    }
    await p;
    return waited;
  };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    mockGet.mockReturnValue(new Promise(() => {}));
  });
  afterEach(() => jest.useRealTimers());

  it('saved flags two days old: no wait (was up to 3,000 ms), the fetch still starts', async () => {
    const { flags, storage } = launch();
    await storage.setItem('holo-feature-flags', JSON.stringify({ flags: { home_v2: true }, savedAt: Date.now() - 2 * DAY }));
    expect(await waitedMs(flags)).toBe(0);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(flags.isFeatureEnabled('home_v2')).toBe(true);
  });

  it('nothing saved: waits for the fetch, at most 3,000 ms', async () => {
    const { flags } = launch();
    expect(await waitedMs(flags)).toBe(WAIT);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('nothing saved: done as soon as the fetch answers', async () => {
    mockGet.mockResolvedValue({ success: true, data: { flags: { kcal_v2: true } } });
    const { flags } = launch();
    expect(await waitedMs(flags)).toBe(0);
    expect(flags.isFeatureEnabled('kcal_v2')).toBe(true);
  });
});

describe('coach testers (EXPO_PUBLIC_COACH_TESTER_IDS)', () => {
  const OLD = process.env.EXPO_PUBLIC_COACH_TESTER_IDS;
  const signedIn = (id: string | null) =>
    jest.doMock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: id ? { user: { id } } : null }) } }));
  afterEach(() => {
    if (OLD === undefined) delete process.env.EXPO_PUBLIC_COACH_TESTER_IDS;
    else process.env.EXPO_PUBLIC_COACH_TESTER_IDS = OLD;
    jest.dontMock('@/store/useAuthStore');
  });

  it('coach_space reads as on for a tester while the fetched flag is off', async () => {
    process.env.EXPO_PUBLIC_COACH_TESTER_IDS = 'other, u-tester';
    signedIn('u-tester');
    mockGet.mockResolvedValue({ success: true, data: { flags: { coach_space: false, home_v2: false } } });
    const { flags } = launch();
    await flags.refreshFeatureFlags();
    expect(flags.isFeatureEnabled('coach_space')).toBe(true);
    expect(flags.isFeatureEnabled('home_v2')).toBe(false);
  });

  it('stays off for everyone else, signed out, and with no tester list', async () => {
    mockGet.mockResolvedValue({ success: true, data: { flags: { coach_space: false } } });
    process.env.EXPO_PUBLIC_COACH_TESTER_IDS = 'u-tester';
    signedIn('u-plain');
    let { flags } = launch();
    await flags.refreshFeatureFlags();
    expect(flags.isFeatureEnabled('coach_space')).toBe(false);

    jest.resetModules();
    signedIn(null);
    ({ flags } = launch());
    await flags.refreshFeatureFlags();
    expect(flags.isFeatureEnabled('coach_space')).toBe(false);

    jest.resetModules();
    delete process.env.EXPO_PUBLIC_COACH_TESTER_IDS;
    signedIn('u-tester');
    ({ flags } = launch());
    await flags.refreshFeatureFlags();
    expect(flags.isFeatureEnabled('coach_space')).toBe(false);
  });
});

describe('refresh', () => {
  it('shares one request between callers while it is in flight', async () => {
    let resolve!: (v: unknown) => void;
    mockGet.mockReturnValue(new Promise((r) => (resolve = r)));
    const { flags } = launch();
    const a = flags.refreshFeatureFlags();
    const b = flags.refreshFeatureFlags();
    flags.isFeatureEnabled('ai_chat');
    expect(mockGet).toHaveBeenCalledTimes(1);
    resolve({ success: true, data: { flags: { ai_chat: false } } });
    expect(await a).toEqual(await b);
    expect(flags.isFeatureEnabled('ai_chat')).toBe(false);
  });
});
