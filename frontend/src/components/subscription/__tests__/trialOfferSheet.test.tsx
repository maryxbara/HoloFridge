/**
 * The trial offer sheet at the end of the first run. It promises a trial only
 * when the store reports a free trial this account may start, takes the length
 * and the price from the store, and offers nothing to buy without a price.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import { trialOffer, isTrialOfferSource } from '@/features/subscription/trialOffer';

type MockState = {
  fetchSubscription: () => Promise<void>;
  planId: string;
  subscriptionStatus: string | null;
  hadSubscription: boolean;
};
let mockState: MockState;
let mockPrices: Record<string, unknown> | Error;
const mockPurchasePlan = jest.fn(async () => ({ success: false, message: 'Cancelled' }));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
    i18n: { language: 'en' },
  }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { source: 'post_wow' } }),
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
jest.mock('@/components/subscription/PlanCard', () => ({ PlanCard: () => null }));
jest.mock('@/config/constants', () => ({ LEGAL_URLS: { termsOfService: '', privacyPolicy: '' } }));
jest.mock('@/onboarding/useOnboardingStore', () => ({ useOnboardingStore: { getState: () => ({}) } }));
jest.mock('@/store/useSubscriptionStore', () => ({
  useSubscriptionStore: Object.assign(
    (select: (s: MockState) => unknown) => select(mockState),
    { getState: () => mockState },
  ),
}));
jest.mock('@/services/purchaseService', () => ({
  restorePurchases: jest.fn(),
  purchasePlan: (...args: unknown[]) => mockPurchasePlan(...(args as [])),
  isNativePurchaseAvailable: () => true,
  prewarmPurchaseProducts: jest.fn(),
  releasePurchasePrewarm: jest.fn(),
  getStorePrices: async () => {
    if (mockPrices instanceof Error) throw mockPrices;
    return mockPrices;
  },
  getStoreProductId: (planId: string, interval: string) => `com.holofridge.app.${planId}.${interval}`,
  getBestYearlySavingsPercent: () => null,
}));

import { PricingScreen } from '@/screens/subscription/PricingScreen';

// The trial is switched off in the app (17 Nov 2026); these tests keep its code honest for when it returns.
import { FREE_TRIAL } from '@/features/subscription/trialOffer';
beforeAll(() => {
  FREE_TRIAL.enabled = true;
});
afterAll(() => {
  FREE_TRIAL.enabled = false;
});

const PREMIUM_YEARLY = 'com.holofridge.app.premium.yearly';
const trial = (days: number | null) => ({ kind: 'free_trial', display: '$0.00', days });

async function sheet(prices: Record<string, unknown> | Error, state: Partial<MockState> = {}) {
  mockPrices = prices;
  mockState = { fetchSubscription: async () => {}, planId: 'free', subscriptionStatus: null, hadSubscription: false, ...state };
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => { r = TestRenderer.create(<PricingScreen />); });
  const text = (id: string) => {
    const found = r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
    return found.length ? String(found[0].props.children) : null;
  };
  const start = r.root.findAll((n) => n.props.testID === 'trial-sheet-start' && typeof n.props.onPress === 'function')[0];
  const startLabel = start
    ? start.findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string').map((n) => n.props.children)[0] ?? null
    : null;
  return { r, headline: text('trial-sheet-headline'), price: text('trial-sheet-price'), start, startLabel };
}

beforeEach(() => mockPurchasePlan.mockClear());

describe('trialOffer', () => {
  const price = { display: '$59.99', amount: 59.99, currency: 'USD' };

  it('waits for the store, then says when it has no price', () => {
    expect(trialOffer(undefined, false, false)).toEqual({ kind: 'loading' });
    expect(trialOffer(undefined, true, false)).toEqual({ kind: 'unavailable' });
  });

  it("offers the store's free trial, at the store's length", () => {
    expect(trialOffer({ ...price, introOffer: trial(7) as any }, true, false)).toEqual({ kind: 'trial', days: 7, price: '$59.99' });
    expect(trialOffer({ ...price, introOffer: trial(14) as any }, true, false)).toEqual({ kind: 'trial', days: 14, price: '$59.99' });
    expect(trialOffer({ ...price, introOffer: trial(null) as any }, true, false)).toEqual({ kind: 'trial', days: null, price: '$59.99' });
  });

  it('is billed when the account held a plan, the store has no trial, or the intro is a paid one', () => {
    expect(trialOffer({ ...price, introOffer: trial(7) as any }, true, true)).toEqual({ kind: 'billed', price: '$59.99' });
    expect(trialOffer({ ...price, introOffer: null }, true, false)).toEqual({ kind: 'billed', price: '$59.99' });
    expect(trialOffer({ ...price, introOffer: { kind: 'intro_price', display: '$0.99', days: 30 } }, true, false))
      .toEqual({ kind: 'billed', price: '$59.99' });
  });

  it('is opened by the two first-run sources only', () => {
    expect(isTrialOfferSource('post_wow')).toBe(true);
    expect(isTrialOfferSource('post_login_soft')).toBe(true);
    for (const other of ['daily', 'post_login', 'profile', 'locked_feature', 'chat_want_more', 'onboarding', undefined]) {
      expect(isTrialOfferSource(other)).toBe(false);
    }
  });
});

describe('the sheet', () => {
  it('a trial-eligible account: trial headline, "Then {price} / year", start the trial', async () => {
    const s = await sheet({ [PREMIUM_YEARLY]: { display: '$59.99', introOffer: trial(7) } });

    expect(s.headline).toBe('pricing.trialSheet.headlineTrial {"count":7}');
    expect(s.price).toBe('pricing.trialSheet.thenPrice {"price":"$59.99","period":"pricing.perYear"}');
    expect(s.startLabel).toBe('pricing.trialSheet.startTrial {"count":7}');

    await act(async () => { s.start.props.onPress(); });
    expect(mockPurchasePlan).toHaveBeenCalledWith('premium', 'yearly');
  });

  it("uses the store's trial length when it is not 7 days", async () => {
    const s = await sheet({ [PREMIUM_YEARLY]: { display: '$59.99', introOffer: trial(14) } });

    expect(s.headline).toBe('pricing.trialSheet.headlineTrial {"count":14}');
    expect(s.startLabel).toBe('pricing.trialSheet.startTrial {"count":14}');
  });

  it('names no number when the store reports a free trial but not its length', async () => {
    const s = await sheet({ [PREMIUM_YEARLY]: { display: '$59.99', introOffer: trial(null) } });

    expect(s.headline).toBe('pricing.trialSheet.headlineFreeTrial');
    expect(s.price).toBe('pricing.trialSheet.thenPrice {"price":"$59.99","period":"pricing.perYear"}');
    expect(s.startLabel).toBe('pricing.trialSheet.startFreeTrial');
  });

  it.each([
    ['held a plan before', { hadSubscription: true }],
    ['has an expired plan on record', { subscriptionStatus: 'expired' }],
  ])('an account that %s gets no trial words, only the billed price', async (_label, state) => {
    const s = await sheet({ [PREMIUM_YEARLY]: { display: '$59.99', introOffer: trial(7) } }, state);

    expect(s.headline).toBe('pricing.trialSheet.headline');
    expect(s.price).toBe('pricing.trialSheet.billedPrice {"price":"$59.99","period":"pricing.perYear"}');
    expect(s.startLabel).toBe('pricing.trialSheet.startBilled {"price":"$59.99","period":"pricing.perYear"}');
  });

  it('the store reporting no trial gets the billed copy too', async () => {
    const s = await sheet({ [PREMIUM_YEARLY]: { display: '$59.99', introOffer: null } });

    expect(s.headline).toBe('pricing.trialSheet.headline');
    expect(s.startLabel).toBe('pricing.trialSheet.startBilled {"price":"$59.99","period":"pricing.perYear"}');
  });

  it.each([
    ['answered without the product', {}],
    ['failed', new Error('store down')],
  ])('the store %s: no price, nothing to buy, Free still there', async (_label, prices) => {
    const s = await sheet(prices);

    expect(s.headline).toBe('pricing.trialSheet.headline');
    expect(s.price).toBeNull();
    expect(s.start).toBeUndefined();
    expect(s.r.root.findAll((n) => typeof n.type === 'string' && n.props.children === 'pricing.trialSheet.priceUnavailable')).toHaveLength(1);
    expect(s.r.root.findAll((n) => n.props.testID === 'trial-sheet-continue-free' && typeof n.type === 'string')).toHaveLength(1);
  });
});
