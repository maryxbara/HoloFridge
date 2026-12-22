/**
 * Premium leads on every source. The once-after-login offer (source
 * 'post_login_soft') and the end of the first run open the trial offer sheet;
 * "Other plans" turns it into the full page. There, and on the daily offer,
 * yearly is selected and "Continue with Free" sits at the end of the scroll, as
 * it does for 'post_login'. Other sources keep their dismiss as it was.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockGoBack = jest.fn();
let mockParams: Record<string, unknown> = {};
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack }),
  useRoute: () => ({ params: mockParams }),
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
jest.mock('@/components/subscription/BillingToggle', () => {
  const { View } = require('react-native');
  return { BillingToggle: ({ value }: { value: string }) => <View testID={`billing-${value}`} /> };
});
jest.mock('@/components/subscription/PlanRowV2', () => {
  const { View } = require('react-native');
  return {
    PlanRowV2: ({ plan, billingInterval, selected }: { plan: { id: string }; billingInterval: string; selected: boolean }) => (
      <View testID={`card-${plan.id}-${billingInterval}`} selected={selected} />
    ),
  };
});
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

// The trial is switched off in the app (17 Nov 2026); these tests keep its code honest for when it returns.
import { FREE_TRIAL } from '@/features/subscription/trialOffer';
beforeAll(() => {
  FREE_TRIAL.enabled = true;
});
afterAll(() => {
  FREE_TRIAL.enabled = false;
});

async function render() {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => { r = TestRenderer.create(<PricingScreen />); });
  return r;
}

const cardOrder = (r: TestRenderer.ReactTestRenderer) =>
  r.root
    .findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('card-') && typeof n.type === 'string')
    .map((n) => n.props.testID as string);

const freeButtons = (root: TestRenderer.ReactTestInstance) =>
  root.findAll((n) => typeof n.type === 'string' && n.props.children === 'pricing.continueWithFree');

beforeEach(() => {
  mockGoBack.mockClear();
});

const byTestID = (root: TestRenderer.ReactTestInstance, id: string) =>
  root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function');

describe.each(['post_login_soft', 'post_wow'])("source '%s'", (source) => {
  beforeEach(() => { mockParams = { source }; });

  it('opens the trial offer sheet, not the plan cards', async () => {
    const r = await render();

    expect(cardOrder(r)).toEqual([]);
    expect(r.root.findAll((n) => n.props.testID === 'trial-sheet-other-plans' && typeof n.type === 'string')).toHaveLength(1);
  });

  it('"Continue with Free" on the sheet closes it as closing the page did', async () => {
    const r = await render();

    expect(freeButtons(r.root)).toHaveLength(1);
    await act(async () => { byTestID(r.root, 'trial-sheet-continue-free')[0].props.onPress(); });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it.each(['trial-sheet-other-plans', 'trial-sheet-see-all'])(
    '%s opens the full page: Premium (monthly) first and selected, Continue with Free at the end of the scroll',
    async (link) => {
      const r = await render();
      await act(async () => { byTestID(r.root, link)[0].props.onPress(); });

      expect(cardOrder(r)).toEqual(['card-premium-monthly', 'card-standard-monthly']);
      expect(freeButtons(r.root.findByType(ScrollView))).toHaveLength(1);
      expect(freeButtons(r.root)).toHaveLength(1);

      const button = r.root.findAll((n) => typeof n.props.onPress === 'function' && freeButtons(n).length > 0)[0];
      await act(async () => { button.props.onPress(); });
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    },
  );
});

describe("source 'daily'", () => {
  beforeEach(() => { mockParams = { source: 'daily' }; });

  it('is the same offer: Premium (monthly) first and selected, Continue with Free at the end of the scroll', async () => {
    const r = await render();

    expect(cardOrder(r)).toEqual(['card-premium-monthly', 'card-standard-monthly']);
    expect(freeButtons(r.root.findByType(ScrollView))).toHaveLength(1);
    expect(freeButtons(r.root)).toHaveLength(1);
  });
});

describe('other sources', () => {
  it("'post_login': Premium first, Continue with Free at the end of the scroll", async () => {
    mockParams = { source: 'post_login' };
    const r = await render();

    expect(cardOrder(r)).toEqual(['card-premium-monthly', 'card-standard-monthly']);
    expect(freeButtons(r.root.findByType(ScrollView))).toHaveLength(1);
    expect(freeButtons(r.root)).toHaveLength(1);
  });

  it("'profile': Premium first, no Continue with Free at all", async () => {
    mockParams = { source: 'profile' };
    const r = await render();

    expect(cardOrder(r)).toEqual(['card-premium-monthly', 'card-standard-monthly']);
    expect(freeButtons(r.root)).toHaveLength(0);
  });
});
