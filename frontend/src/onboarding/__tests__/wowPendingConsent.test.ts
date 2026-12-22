/**
 * "Scan your fridge" after a yes on the privacy screen (onboarding/wow.ts,
 * services/pendingAiConsent.ts): the first run does not ask again, and the
 * scan opens only once the server has the yes, since it would otherwise
 * refuse the scan with AI_CONSENT_REQUIRED.
 */

const mockNav = { navigate: jest.fn(), replace: jest.fn(), dispatch: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useIsFocused: () => true,
  CommonActions: { reset: (state: unknown) => ({ type: 'RESET', payload: state }) },
}));
jest.mock('@/utils/storage', () => {
  const mem = new Map<string, string>();
  return {
    zustandStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    },
  };
});
const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));
const mockApplyPending = jest.fn();
jest.mock('@/services/pendingAiConsent', () => ({ applyPendingAiConsent: () => mockApplyPending() }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: { getState: () => ({ planId: 'free' }) } }));

import { useOnboardingStore } from '../useOnboardingStore';
import { startWow } from '../wow';

const SCAN = ['Scan', { mode: 'multi' }];

function entitlements({ tier = 'free', consent = false } = {}) {
  return { success: true, data: { tier, consent: { ai: { accepted: consent } }, welcome: { scan: true, recipe: true } } };
}

beforeEach(() => {
  jest.clearAllMocks();
  useOnboardingStore.setState({ wowStage: null, wowRecipe: false });
});

describe('the first run after a yes on the privacy screen', () => {
  it('skips the consent screen and opens the scan once the yes is on the account', async () => {
    mockGet.mockResolvedValue(entitlements());
    let release!: (v: boolean) => void;
    mockApplyPending.mockReturnValue(new Promise<boolean>((r) => { release = r; }));

    const run = startWow(mockNav, 'tok');
    await new Promise((r) => setTimeout(r, 0));
    expect(mockApplyPending).toHaveBeenCalledTimes(1);
    expect(mockNav.navigate).not.toHaveBeenCalled();

    release(true);
    await run;

    expect(mockNav.navigate).toHaveBeenCalledWith(...SCAN);
    expect(mockNav.navigate).not.toHaveBeenCalledWith('AIConsent', expect.anything());
    expect(useOnboardingStore.getState().wowStage).toBe('scan');
  });

  it('still asks when there is no yes to write, or it could not be written', async () => {
    mockGet.mockResolvedValue(entitlements());
    mockApplyPending.mockResolvedValue(false);

    await startWow(mockNav, 'tok');

    expect(mockNav.navigate).toHaveBeenCalledWith('AIConsent', { then: 'wow' });
    expect(mockNav.navigate).not.toHaveBeenCalledWith(...SCAN);
  });

  it('leaves an account that already consented alone', async () => {
    mockGet.mockResolvedValue(entitlements({ consent: true }));

    await startWow(mockNav, 'tok');

    expect(mockApplyPending).not.toHaveBeenCalled();
    expect(mockNav.navigate).toHaveBeenCalledWith(...SCAN);
  });
});
