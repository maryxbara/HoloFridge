/**
 * The trial line on the plan cards. The store answers eligibility for the store
 * account on the device, so an account that holds or held a Holo plan (granted,
 * bought on Android or on another Apple ID) would otherwise be promised a trial
 * it already used or has no reason to start.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

type MockState = {
  fetchSubscription: () => Promise<void>;
  planId: string;
  subscriptionStatus: string | null;
  hadSubscription: boolean;
};
let mockState: MockState;

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { source: 'profile' } }),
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
jest.mock('@/components/subscription/PlanRowV2', () => {
  const { View } = require('react-native');
  return {
    PlanRowV2: ({ plan, storePrice }: { plan: { id: string }; storePrice?: { display: string; introOffer?: unknown } }) => (
      <View testID={`card-${plan.id}`} price={storePrice?.display ?? null} intro={storePrice?.introOffer ?? null} />
    ),
  };
});
jest.mock('@/config/constants', () => ({ LEGAL_URLS: { termsOfService: '', privacyPolicy: '' } }));
jest.mock('@/onboarding/useOnboardingStore', () => ({ useOnboardingStore: { getState: () => ({}) } }));
jest.mock('@/store/useSubscriptionStore', () => ({
  useSubscriptionStore: Object.assign(
    (select: (s: MockState) => unknown) => select(mockState),
    { getState: () => mockState },
  ),
}));

const TRIAL = { kind: 'free_trial', display: '$0.00', days: 7 };
jest.mock('@/services/purchaseService', () => ({
  restorePurchases: jest.fn(),
  purchasePlan: jest.fn(),
  isNativePurchaseAvailable: () => true,
  prewarmPurchaseProducts: jest.fn(),
  releasePurchasePrewarm: jest.fn(),
  getStorePrices: async () => ({
    'com.holofridge.app.standard.monthly': { display: '$29.99', introOffer: { kind: 'free_trial', display: '$0.00', days: 7 } },
    'com.holofridge.app.premium.monthly': { display: '$59.99', introOffer: { kind: 'free_trial', display: '$0.00', days: 7 } },
  }),
  getStoreProductId: (planId: string, interval: string) => `com.holofridge.app.${planId}.${interval}`,
  getBestYearlySavingsPercent: () => null,
}));

import { PricingScreen } from '../PricingScreen';

async function cards(state: Partial<MockState>) {
  mockState = { fetchSubscription: async () => {}, planId: 'free', subscriptionStatus: null, hadSubscription: false, ...state };
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => { r = TestRenderer.create(<PricingScreen />); });
  return ['standard', 'premium'].map((id) => r.root.find((n) => n.props.testID === `card-${id}` && typeof n.type === 'string').props);
}

describe('trial line on the plan cards', () => {
  it('an account that never held a plan gets the store’s offer', async () => {
    for (const card of await cards({})) {
      expect(card.intro).toEqual(TRIAL);
    }
  });

  it.each([
    ['on a granted or store-bought plan', { planId: 'family', subscriptionStatus: 'active' }],
    ['on a paid plan with no store row (unlimited list)', { planId: 'premium' }],
    ['back on Free after the plan expired', { subscriptionStatus: 'expired' }],
    ['back on Free with only a past row on record', { hadSubscription: true }],
  ])('an account %s is not offered a trial, and keeps its price', async (_label, state) => {
    const [standard, premium] = await cards(state);
    expect(standard.intro).toBeNull();
    expect(premium.intro).toBeNull();
    expect(standard.price).toBe('$29.99');
    expect(premium.price).toBe('$59.99');
  });
});
