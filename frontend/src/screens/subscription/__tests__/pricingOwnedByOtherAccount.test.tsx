/**
 * A store subscription that already belongs to another Holo account comes back
 * from verifyReceipt as 409 SUBSCRIPTION_OWNED_BY_OTHER_ACCOUNT. Buying and
 * restoring both say what happened and what to do, instead of a generic
 * "Purchase failed" / "Restore failed" with the server's English text.
 */
import React from 'react';
import { Alert } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));
jest.mock('react-native-reanimated', () => {
  const { View, Text } = require('react-native');
  const anim: any = { duration: () => anim, delay: () => anim };
  return { __esModule: true, default: { View, Text }, FadeIn: anim, FadeInDown: anim };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  selectionAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success', Error: 'error', Warning: 'warning' },
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textTertiary: '#888', deepTurquoise: '#32C0B5' } }),
}));
jest.mock('@/hooks/useScrollArrows', () => ({
  useScrollArrows: () => ({ scrollRef: { current: null }, scrollProps: {}, arrowProps: {} }),
}));
jest.mock('@/components/ui/ScreenBackground', () => {
  const { View } = require('react-native');
  return { ScreenBackground: View };
});
jest.mock('@/components/ui/ScrollArrows', () => ({ ScrollArrows: () => null }));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@/components/subscription/BillingToggle', () => ({ BillingToggle: () => null }));
jest.mock('@/components/subscription/PlanRowV2', () => ({ PlanRowV2: () => null }));
jest.mock('@/config/constants', () => ({ LEGAL_URLS: { termsOfService: '', privacyPolicy: '' } }));
jest.mock('@/onboarding/useOnboardingStore', () => ({ useOnboardingStore: { getState: () => ({}) } }));
jest.mock('@/store/useSubscriptionStore', () => {
  const state = { fetchSubscription: async () => {}, planId: 'free', subscriptionStatus: null, hadSubscription: false };
  return { useSubscriptionStore: Object.assign((select: (s: typeof state) => unknown) => select(state), { getState: () => state }) };
});
jest.mock('@/services/purchaseService', () => ({
  restorePurchases: jest.fn(),
  purchasePlan: jest.fn(),
  isNativePurchaseAvailable: () => true,
  prewarmPurchaseProducts: jest.fn(),
  releasePurchasePrewarm: jest.fn(),
  getStorePrices: async () => ({}),
  getStoreProductId: (planId: string, interval: string) => `com.holofridge.app.${planId}.${interval}`,
  getBestYearlySavingsPercent: () => null,
}));

import { PricingScreen } from '../PricingScreen';
import { purchasePlan, restorePurchases } from '@/services/purchaseService';

const OWNED_ELSEWHERE = {
  success: false,
  code: 'SUBSCRIPTION_OWNED_BY_OTHER_ACCOUNT',
  message: 'This subscription belongs to a different account',
};

let alert: jest.SpyInstance;
let renderer: TestRenderer.ReactTestRenderer;

async function render() {
  await act(async () => {
    renderer = TestRenderer.create(<PricingScreen />);
  });
}

async function press(match: (node: TestRenderer.ReactTestInstance) => boolean) {
  const target = renderer.root.findAll((n) => typeof n.props.onPress === 'function' && match(n))[0];
  await act(async () => {
    await target.props.onPress();
  });
}

// Premium is selected by default; Continue buys the selected plan.
const choosePremium = () => press((n) => n.props.testID === 'pricing-v2-continue');
const tapRestore = () =>
  press((n) => n.findAll((c) => c.props.children === 'pricing.restorePurchases').length > 0);

/** Alert titles shown, in order. */
const titles = () => alert.mock.calls.map((call) => call[0]);

beforeEach(() => {
  jest.clearAllMocks();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(() => alert.mockRestore());

describe('purchase', () => {
  it('a subscription held by another account gets its own message', async () => {
    (purchasePlan as jest.Mock).mockResolvedValue(OWNED_ELSEWHERE);
    await render();

    await choosePremium();

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith('pricing.ownedByOtherAccountTitle', 'pricing.ownedByOtherAccountMessage');
    expect(titles()).not.toContain('pricing.purchaseFailedTitle');
  });

  it('any other refusal still reads as a failed purchase', async () => {
    (purchasePlan as jest.Mock).mockResolvedValue({ success: false, message: 'Receipt verification failed' });
    await render();

    await choosePremium();

    expect(alert).toHaveBeenCalledWith('pricing.purchaseFailedTitle', 'Receipt verification failed');
  });
});

describe('restore', () => {
  it('a subscription held by another account gets its own message', async () => {
    (restorePurchases as jest.Mock).mockResolvedValue(OWNED_ELSEWHERE);
    await render();

    await tapRestore();

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith('pricing.ownedByOtherAccountTitle', 'pricing.ownedByOtherAccountMessage');
    expect(titles()).not.toContain('pricing.restoreFailedTitle');
  });

  it('nothing to restore still reads as a failed restore', async () => {
    (restorePurchases as jest.Mock).mockResolvedValue({ success: false, message: 'No active purchase found' });
    await render();

    await tapRestore();

    expect(alert).toHaveBeenCalledWith('pricing.restoreFailedTitle', 'No active purchase found');
  });
});
