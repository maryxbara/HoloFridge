/**
 * Pricing "— / рік" (2 Nov): when the store's products do not load, the cards
 * say the price is unavailable and offer a retry instead of a bare dash.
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
    PlanRowV2: ({ plan, storePrice, priceUnavailable, onRetryPrice }: { plan: { id: string }; storePrice?: { display: string }; priceUnavailable?: boolean; onRetryPrice?: () => void }) => (
      <View testID={`card-${plan.id}`} price={storePrice?.display ?? null} unavailable={!!priceUnavailable} retry={onRetryPrice} />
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

const mockGetStorePrices = jest.fn();
jest.mock('@/services/purchaseService', () => ({
  restorePurchases: jest.fn(),
  purchasePlan: jest.fn(),
  isNativePurchaseAvailable: () => true,
  prewarmPurchaseProducts: jest.fn(),
  releasePurchasePrewarm: jest.fn(),
  getStorePrices: () => mockGetStorePrices(),
  getStoreProductId: (planId: string, interval: string) => `com.holofridge.app.${planId}.${interval}`,
  getBestYearlySavingsPercent: () => null,
}));

import { PricingScreen } from '../PricingScreen';

const PRICES = {
  'com.holofridge.app.standard.monthly': { display: '$29.99' },
  'com.holofridge.app.premium.monthly': { display: '$59.99' },
};

it('a failed store lookup offers a retry on the cards, and the retry brings the prices (2 Nov)', async () => {
  mockState = { fetchSubscription: async () => {}, planId: 'free', subscriptionStatus: null, hadSubscription: false };
  mockGetStorePrices.mockRejectedValueOnce(new Error('store down')).mockResolvedValueOnce(PRICES);
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => { r = TestRenderer.create(<PricingScreen />); });
  const card = (id: string) => r.root.find((n) => n.props.testID === `card-${id}` && typeof n.type === 'string').props;

  expect(card('premium')).toMatchObject({ price: null, unavailable: true });
  expect(card('standard')).toMatchObject({ price: null, unavailable: true });

  await act(async () => { card('premium').retry(); });
  expect(mockGetStorePrices).toHaveBeenCalledTimes(2);
  expect(card('premium')).toMatchObject({ price: '$59.99', unavailable: false });
  expect(card('standard')).toMatchObject({ price: '$29.99', unavailable: false });
});
