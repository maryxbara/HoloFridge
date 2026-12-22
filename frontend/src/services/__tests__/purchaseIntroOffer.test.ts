/**
 * B5.11: the trial line is shown only when the store reports an offer this
 * account is eligible for. The offer is read from the store's own fields, never
 * from a figure of ours.
 *
 * iOS fixtures are what native hands react-native-iap 15.3.1, run through the
 * library's own product bridge, so the code under test sees exactly the shape
 * the app gets on a device: subscriptionInfoIOS undefined, the flat
 * introductoryPrice*IOS fields, and subscriptionOffers parsed from JSON.
 */
import path from 'path';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { FREE_TRIAL } from '@/features/subscription/trialOffer';

// The free trial is off in the app (17 Nov 2026); these cases cover the trial path for when it returns.
beforeAll(() => { FREE_TRIAL.enabled = true; });
afterAll(() => { FREE_TRIAL.enabled = false; });

jest.mock('../api', () => ({ apiClient: { post: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ session: { access_token: 'token' } }) },
}));
const mockIap = {
  initConnection: jest.fn(async () => true),
  endConnection: jest.fn(async () => true),
  fetchProducts: jest.fn(),
  isEligibleForIntroOfferIOS: jest.fn(),
  getStorefrontIOS: jest.fn(async () => 'LTU'),
};
jest.mock('react-native-iap', () => mockIap);
const mockCaptureAnonymousMessage = jest.fn();
jest.mock('@/config/sentry', () => ({ captureAnonymousMessage: (...args: unknown[]) => mockCaptureAnonymousMessage(...args) }));
const mockRcEligibility = jest.fn();
jest.mock('../revenueCat', () => ({
  introOfferEligibility: (...args: unknown[]) => mockRcEligibility(...args),
  recordStorePurchase: jest.fn(),
  syncStorePurchases: jest.fn(),
}));
/** RevenueCat's INTRO_ELIGIBILITY_STATUS values. */
const RC = { UNKNOWN: 0, INELIGIBLE: 1, ELIGIBLE: 2 };
const rcAnswer = (status: number) => ({ eligible: status === RC.ELIGIBLE ? [SKU] : [], statuses: { [SKU]: status } });
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const anim: any = { duration: () => anim, delay: () => anim, springify: () => anim, damping: () => anim };
  return { __esModule: true, default: { View }, FadeInDown: anim };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5' },
    shadows: { level1: {}, level2: {} },
  }),
}));

import i18n from '@/i18n';
import { PlanCard } from '@/components/subscription/PlanCard';
import { PLAN_DISPLAY } from '@/features/subscription/plans';
import { getStoreProductId, isoPeriodToDays, readIntroOffer, type StorePrice } from '../purchaseService';

// The package's export map hides lib/, but its package.json is exported.
const IAP_DIR = path.dirname(require.resolve('react-native-iap/package.json'));
const { convertNitroProductToProduct } = require(path.join(IAP_DIR, 'lib/module/utils/type-bridge.js'));

const SKU = getStoreProductId('premium', 'yearly');
const PREMIUM = PLAN_DISPLAY.find((p) => p.id === 'premium')!;

const ONE_WEEK_FREE_TRIAL_OFFER = {
  displayPrice: '$0.00',
  id: '',
  localizedPriceIOS: '$0.00',
  numberOfPeriodsIOS: 1,
  paymentMode: 'free-trial',
  period: { unit: 'week', value: 1 },
  periodCount: 1,
  price: 0,
  type: 'introductory',
};

/** A yearly subscription as native code passes it to the bridge. */
function nitroProduct(overrides: Record<string, unknown> = {}) {
  return {
    id: SKU,
    title: 'Premium',
    description: 'Premium yearly',
    type: 'subs',
    platform: 'ios',
    displayName: 'Premium',
    displayPrice: '$59.99',
    currency: 'USD',
    price: 59.99,
    typeIOS: 'auto-renewable-subscription',
    isFamilyShareableIOS: false,
    subscriptionPeriodNumberIOS: 1,
    subscriptionPeriodUnitIOS: 'year',
    introductoryPriceIOS: '$0.00',
    introductoryPriceAsAmountIOS: '0',
    introductoryPricePaymentModeIOS: 'free-trial',
    introductoryPriceNumberOfPeriodsIOS: 1,
    introductoryPriceSubscriptionPeriodIOS: 'week',
    subscriptionOffers: JSON.stringify([ONE_WEEK_FREE_TRIAL_OFFER]),
    ...overrides,
  };
}

const NO_INTRO = {
  introductoryPriceIOS: null,
  introductoryPriceAsAmountIOS: null,
  introductoryPricePaymentModeIOS: 'empty',
  introductoryPriceNumberOfPeriodsIOS: null,
  introductoryPriceSubscriptionPeriodIOS: null,
  subscriptionOffers: null,
};

/** The paywall's price for the product, through the real fetch path. */
async function storePriceFor(nitro: Record<string, unknown>): Promise<StorePrice> {
  mockIap.fetchProducts.mockResolvedValue([convertNitroProductToProduct(nitro)]);
  let service!: typeof import('../purchaseService');
  jest.isolateModules(() => { service = require('../purchaseService'); });
  const prices = await service.getStorePrices();
  return prices[SKU];
}

function cardLines(storePrice: StorePrice): string[] {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      React.createElement(PlanCard, { plan: PREMIUM, billingInterval: 'yearly', onChoose: () => {}, index: 0, storePrice }),
    );
  });
  // The trial is drawn as a headline over a "then …" line and read out as one
  // sentence, so the sentence is its accessibility label; labels come first.
  const labels = renderer.root
    .findAll((n) => typeof n.type === 'string' && typeof n.props.accessibilityLabel === 'string')
    .map((n) => n.props.accessibilityLabel as string);
  const texts = renderer.root
    .findAll((n) => typeof n.props.children === 'string')
    .map((n) => n.props.children as string);
  act(() => renderer.unmount());
  return [...labels, ...texts];
}

const hasOfferLine = (lines: string[]) => lines.some((s) => s.includes(', then $59.99'));

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  mockIap.fetchProducts.mockReset();
  mockIap.isEligibleForIntroOfferIOS.mockReset();
  mockCaptureAnonymousMessage.mockReset();
  mockRcEligibility.mockReset();
  mockRcEligibility.mockResolvedValue({ error: 'revenuecat not configured' });
});

/** The diagnostic is fire-and-forget; let its awaits settle. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('paywall_intro_diag', () => {
  it('one anonymous message per load: storefront, raw store fields, what readIntroOffer and eligibility said', async () => {
    mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(false);
    await storePriceFor(nitroProduct({ jsonRepresentationIOS: JSON.stringify({ attributes: { subscriptionFamilyId: '22293346' } }) }));
    await flush();

    expect(mockCaptureAnonymousMessage).toHaveBeenCalledTimes(1);
    const [message, level, context] = mockCaptureAnonymousMessage.mock.calls[0];
    expect(message).toBe('paywall_intro_diag');
    expect(level).toBe('info');
    expect(context.paywall_intro).toEqual({
      storefront: 'LTU',
      productId: SKU,
      productFound: true,
      fetchError: null,
      platform: 'ios',
      displayPrice: '$59.99',
      currency: 'USD',
      subscriptionOffers: JSON.stringify([ONE_WEEK_FREE_TRIAL_OFFER]),
      introductoryPriceIOS: '"$0.00"',
      introductoryPriceAsAmountIOS: '"0"',
      introductoryPricePaymentModeIOS: '"free-trial"',
      introductoryPriceNumberOfPeriodsIOS: '"1"',
      introductoryPriceSubscriptionPeriodIOS: '"week"',
      readIntroOffer: JSON.stringify({ kind: 'free_trial', display: '$0.00', days: 7 }),
      askedGroupId: '22293346',
      productGroupId: '22293346',
      eligibility: JSON.stringify({ storeKit: { value: 'false', type: 'boolean' }, revenueCat: { error: 'revenuecat not configured' } }),
    });
  });

  it('reports the error when eligibility throws, and when the products cannot be fetched', async () => {
    mockIap.isEligibleForIntroOfferIOS.mockRejectedValue(new Error('StoreKit unavailable'));
    await storePriceFor(nitroProduct());
    await flush();
    expect(mockCaptureAnonymousMessage.mock.calls[0][2].paywall_intro.eligibility).toBe(JSON.stringify({ storeKit: { error: 'StoreKit unavailable' }, revenueCat: { error: 'revenuecat not configured' } }));

    mockCaptureAnonymousMessage.mockReset();
    mockIap.fetchProducts.mockRejectedValue(new Error('network'));
    let service!: typeof import('../purchaseService');
    jest.isolateModules(() => { service = require('../purchaseService'); });
    await service.getStorePrices();
    await flush();
    expect(mockCaptureAnonymousMessage).toHaveBeenCalledTimes(1);
    expect(mockCaptureAnonymousMessage.mock.calls[0][2].paywall_intro).toMatchObject({ productFound: false, fetchError: 'network', eligibility: JSON.stringify({ storeKit: null, revenueCat: null }) });
  });
});

describe('the converted iOS product', () => {
  it('is the shape readIntroOffer reads: no subscriptionInfoIOS, flat fields, parsed offers', () => {
    const product = convertNitroProductToProduct(nitroProduct());

    expect(product.subscriptionInfoIOS).toBeUndefined();
    expect(product.introductoryPricePaymentModeIOS).toBe('free-trial');
    expect(product.introductoryPriceSubscriptionPeriodIOS).toBe('week');
    expect(product.introductoryPriceNumberOfPeriodsIOS).toBe('1');
    expect(product.subscriptionOffers).toEqual([ONE_WEEK_FREE_TRIAL_OFFER]);
  });
});

describe('iOS paywall trial line', () => {
  it('eligible 1-week free trial: "7 days free, then …", asked for group 22293346', async () => {
    mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(true);

    const price = await storePriceFor(nitroProduct());

    expect(mockIap.isEligibleForIntroOfferIOS).toHaveBeenCalledWith('22293346');
    expect(price.introOffer).toEqual({ kind: 'free_trial', display: '$0.00', days: 7 });
    const expected = i18n.t('paywall.trial', { count: 7, price: '$59.99', period: i18n.t('pricing.perYear') });
    expect(expected).toMatch(/^7 days free, then \$59\.99/);
    expect(cardLines(price)).toContain(expected);
  });

  it('not eligible: no line', async () => {
    mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(false);

    const price = await storePriceFor(nitroProduct());

    expect(price).toEqual({ display: '$59.99', amount: 59.99, currency: 'USD' });
    expect(hasOfferLine(cardLines(price))).toBe(false);
  });

  it('eligibility check throws: treated as not eligible, no line', async () => {
    mockIap.isEligibleForIntroOfferIOS.mockRejectedValue(new Error('StoreKit unavailable'));

    const price = await storePriceFor(nitroProduct());

    expect(price.introOffer).toBeUndefined();
    expect(hasOfferLine(cardLines(price))).toBe(false);
  });

  it('no intro offer: no line, eligibility not asked', async () => {
    const price = await storePriceFor(nitroProduct(NO_INTRO));

    expect(mockIap.isEligibleForIntroOfferIOS).not.toHaveBeenCalled();
    expect(price.introOffer).toBeUndefined();
    expect(hasOfferLine(cardLines(price))).toBe(false);
  });

  it('malformed subscriptionOffers: falls back to the flat fields', async () => {
    mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(true);

    const price = await storePriceFor(nitroProduct({ subscriptionOffers: '[{"type":"introductory",' }));

    expect(price.introOffer).toEqual({ kind: 'free_trial', display: '$0.00', days: 7 });
    expect(cardLines(price).some((s) => s.startsWith('7 days free, then $59.99'))).toBe(true);
  });

  it('a free trial whose length cannot be read: no line rather than a wrong one', async () => {
    mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(true);

    const price = await storePriceFor(nitroProduct({
      introductoryPriceNumberOfPeriodsIOS: null,
      introductoryPriceSubscriptionPeriodIOS: null,
      subscriptionOffers: JSON.stringify([{ ...ONE_WEEK_FREE_TRIAL_OFFER, period: { unit: 'unknown', value: 1 } }]),
    }));

    expect(price.introOffer).toEqual({ kind: 'free_trial', display: '$0.00', days: null });
    expect(hasOfferLine(cardLines(price))).toBe(false);
  });
});

describe('a Lithuanian storefront, euro product, real native shape', () => {
  const EUR_TRIAL = { ...ONE_WEEK_FREE_TRIAL_OFFER, displayPrice: '0,00 €', localizedPriceIOS: '0,00 €' };
  const eurProduct = () => nitroProduct({
    displayPrice: '59,99 €',
    currency: 'EUR',
    introductoryPriceIOS: '0,00 €',
    subscriptionOffers: JSON.stringify([EUR_TRIAL]),
  });
  const trialLine = (lines: string[]) => lines.find((s) => s.includes('59,99 €') && s !== '59,99 €') ?? null;

  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it.each([
    ['en', '7 days free, then 59,99 € / year'],
    ['uk', '7 днів безкоштовно, потім 59,99 € / рік'],
    ['lt', '7 dienos nemokamai, tada 59,99 € / metai'],
  ])('eligible (%s): "%s"', async (language, expected) => {
    await i18n.changeLanguage(language);
    mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(true);

    const price = await storePriceFor(eurProduct());

    expect(price.introOffer).toEqual({ kind: 'free_trial', display: '0,00 €', days: 7 });
    expect(trialLine(cardLines(price))).toBe(expected);
    expect(mockRcEligibility).not.toHaveBeenCalled();
  });

  it.each([
    ['StoreKit says false', () => mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(false)],
    ['StoreKit throws', () => mockIap.isEligibleForIntroOfferIOS.mockRejectedValue(new Error('not connected'))],
    ['StoreKit answers no boolean', () => mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(undefined)],
  ])('%s, RevenueCat says ELIGIBLE: the line shows', async (_label, arrange) => {
    arrange();
    mockRcEligibility.mockResolvedValue(rcAnswer(RC.ELIGIBLE));

    const price = await storePriceFor(eurProduct());

    expect(mockRcEligibility).toHaveBeenCalledWith([SKU]);
    expect(trialLine(cardLines(price))).toBe('7 days free, then 59,99 € / year');
  });

  it.each([
    ['StoreKit false, RevenueCat INELIGIBLE', () => mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(false), () => mockRcEligibility.mockResolvedValue(rcAnswer(RC.INELIGIBLE))],
    ['StoreKit no boolean, RevenueCat UNKNOWN', () => mockIap.isEligibleForIntroOfferIOS.mockResolvedValue(undefined), () => mockRcEligibility.mockResolvedValue(rcAnswer(RC.UNKNOWN))],
    ['both checks fail', () => mockIap.isEligibleForIntroOfferIOS.mockRejectedValue(new Error('not connected')), () => mockRcEligibility.mockResolvedValue({ error: 'revenuecat eligibility timed out' })],
  ])('%s: no line', async (_label, arrangeStoreKit, arrangeRc) => {
    arrangeStoreKit();
    arrangeRc();

    const price = await storePriceFor(eurProduct());

    expect(price).toEqual({ display: '59,99 €', amount: 59.99, currency: 'EUR' });
    expect(trialLine(cardLines(price))).toBeNull();
  });
});

describe('readIntroOffer (iOS)', () => {
  const read = (nitro: Record<string, unknown>) => readIntroOffer(convertNitroProductToProduct(nitro));
  const SEVEN_DAYS = { kind: 'free_trial', display: '$0.00', days: 7 };
  const offerOnly = (offer: Record<string, unknown>) =>
    readIntroOffer({ ...convertNitroProductToProduct(nitroProduct(NO_INTRO)), subscriptionOffers: [offer] });

  it.each([
    ['Introductory / FREE_TRIAL / WEEK', { type: 'Introductory', paymentMode: 'FREE_TRIAL', period: { unit: 'WEEK', value: 1 } }],
    ['INTRODUCTORY / freeTrial / Day × 7', { type: 'INTRODUCTORY', paymentMode: 'freeTrial', period: { unit: 'Day', value: 7 } }],
    ['introductory / FreeTrial / days "7"', { type: 'introductory', paymentMode: 'FreeTrial', period: { unit: 'days', value: '7' } }],
    ['introductory / free_trial / StoreKit 1 unit 1 (week)', { type: 'introductory', paymentMode: 'free_trial', period: { unit: 1, value: 1 } }],
    ['introductory / free-trial / ISO P1W', { type: 'introductory', paymentMode: 'free-trial', period: 'P1W' }],
    ['introductory / free-trial / ISO p7d, count "1"', { type: 'introductory', paymentMode: 'free-trial', period: 'p7d', periodCount: '1' }],
  ])('offer entry %s → 7 days', (_label, shape) => {
    expect(offerOnly({ ...ONE_WEEK_FREE_TRIAL_OFFER, ...shape })).toEqual(SEVEN_DAYS);
  });

  it.each([
    ['PAY_AS_YOU_GO / MONTH × 3', { paymentMode: 'PAY_AS_YOU_GO', period: { unit: 'MONTH', value: 1 }, periodCount: 3 }, 90],
    ['payUpFront / Year', { paymentMode: 'payUpFront', period: { unit: 'Year', value: 1 }, periodCount: 1 }, 365],
  ])('intro price %s', (_label, shape, days) => {
    expect(offerOnly({ ...ONE_WEEK_FREE_TRIAL_OFFER, displayPrice: '$0.99', ...shape })).toEqual({ kind: 'intro_price', display: '$0.99', days });
  });

  it('flat fields in other casings: FREE_TRIAL mode, WEEK unit, ISO period, platform IOS', () => {
    const flat = (fields: Record<string, unknown>) =>
      readIntroOffer({ ...convertNitroProductToProduct(nitroProduct(NO_INTRO)), introductoryPriceIOS: '$0.00', ...fields });
    expect(flat({ introductoryPricePaymentModeIOS: 'FREE_TRIAL', introductoryPriceSubscriptionPeriodIOS: 'WEEK', introductoryPriceNumberOfPeriodsIOS: '1' })).toEqual(SEVEN_DAYS);
    expect(flat({ introductoryPricePaymentModeIOS: 'freeTrial', introductoryPriceSubscriptionPeriodIOS: 'P1W', introductoryPriceNumberOfPeriodsIOS: '2' })).toEqual({ ...SEVEN_DAYS, days: 14 });
    expect(flat({ platform: 'IOS', introductoryPricePaymentModeIOS: 'free-trial', introductoryPriceSubscriptionPeriodIOS: 'day', introductoryPriceNumberOfPeriodsIOS: 7 })).toEqual(SEVEN_DAYS);
  });

  it('an unknown mode or unit stays unknown, never guessed', () => {
    expect(offerOnly({ ...ONE_WEEK_FREE_TRIAL_OFFER, paymentMode: 'unknown' })).toBeNull();
    expect(offerOnly({ ...ONE_WEEK_FREE_TRIAL_OFFER, period: { unit: 'empty', value: 1 } })).toEqual({ ...SEVEN_DAYS, days: null });
    expect(offerOnly({ ...ONE_WEEK_FREE_TRIAL_OFFER, period: { unit: 'fortnight', value: 1 }, periodCount: 1 })).toEqual({ ...SEVEN_DAYS, days: null });
  });

  it('multiplies unit × value × count from the offer entry', () => {
    const twoWeeks = { ...ONE_WEEK_FREE_TRIAL_OFFER, period: { unit: 'week', value: 2 } };
    expect(read(nitroProduct({ subscriptionOffers: JSON.stringify([twoWeeks]) }))?.days).toBe(14);

    const threeMonths = { ...ONE_WEEK_FREE_TRIAL_OFFER, paymentMode: 'pay-as-you-go', displayPrice: '$0.99', price: 0.99, period: { unit: 'month', value: 1 }, periodCount: 3 };
    expect(read(nitroProduct({ subscriptionOffers: JSON.stringify([threeMonths]) }))).toEqual({ kind: 'intro_price', display: '$0.99', days: 90 });
  });

  it('flat fields alone: the count already carries the period value', () => {
    expect(read(nitroProduct({
      subscriptionOffers: null,
      introductoryPriceNumberOfPeriodsIOS: 2,
      introductoryPriceSubscriptionPeriodIOS: 'week',
    }))).toEqual({ kind: 'free_trial', display: '$0.00', days: 14 });
  });

  it('skips a promotional entry and an introductory entry with no payment mode', () => {
    const promo = { ...ONE_WEEK_FREE_TRIAL_OFFER, type: 'promotional', period: { unit: 'month', value: 1 } };
    const broken = { type: 'introductory', period: 'week' };
    expect(read(nitroProduct({ subscriptionOffers: JSON.stringify([promo, broken]) }))).toEqual({ kind: 'free_trial', display: '$0.00', days: 7 });
  });

  it('parses subscriptionOffers when it arrives as a JSON string, and ignores one that does not parse', () => {
    const converted = convertNitroProductToProduct(nitroProduct(NO_INTRO));
    expect(readIntroOffer({ ...converted, subscriptionOffers: JSON.stringify([ONE_WEEK_FREE_TRIAL_OFFER]) })).toEqual({ kind: 'free_trial', display: '$0.00', days: 7 });
    expect(readIntroOffer({ ...converted, subscriptionOffers: '{not json' })).toBeNull();
  });

  it('no intro offer → null', () => {
    expect(read(nitroProduct(NO_INTRO))).toBeNull();
  });
});

describe('isoPeriodToDays', () => {
  it('reads P7D, P1W, P1M, P1Y and refuses junk', () => {
    expect(isoPeriodToDays('P7D')).toBe(7);
    expect(isoPeriodToDays('P1W')).toBe(7);
    expect(isoPeriodToDays('P1M')).toBe(30);
    expect(isoPeriodToDays('P1Y')).toBe(365);
    expect(isoPeriodToDays('P0D')).toBeNull();
    expect(isoPeriodToDays('weekly')).toBeNull();
    expect(isoPeriodToDays(undefined)).toBeNull();
  });
});

describe('readIntroOffer (Android)', () => {
  it('a zero-priced leading phase is a trial; a recurring-only offer has none', () => {
    const trial = {
      subscriptionOfferDetailsAndroid: [
        {
          offerToken: 'tok',
          pricingPhases: {
            pricingPhaseList: [
              { formattedPrice: 'Free', priceAmountMicros: '0', billingPeriod: 'P14D', billingCycleCount: 1, recurrenceMode: 2, priceCurrencyCode: 'EUR' },
              { formattedPrice: '€4,99', priceAmountMicros: '4990000', billingPeriod: 'P1M', billingCycleCount: 0, recurrenceMode: 1, priceCurrencyCode: 'EUR' },
            ],
          },
        },
      ],
    };
    expect(readIntroOffer(trial)).toEqual({ kind: 'free_trial', display: 'Free', days: 14 });

    const plain = {
      subscriptionOfferDetailsAndroid: [{ offerToken: 'tok', pricingPhases: { pricingPhaseList: [{ formattedPrice: '€4,99', priceAmountMicros: '4990000', billingPeriod: 'P1M', billingCycleCount: 0, recurrenceMode: 1 }] } }],
    };
    expect(readIntroOffer(plain)).toBeNull();
  });

  it('no offer fields → null', () => {
    expect(readIntroOffer({ id: 'x', displayPrice: '€9,99' })).toBeNull();
    expect(readIntroOffer(null)).toBeNull();
  });
});
