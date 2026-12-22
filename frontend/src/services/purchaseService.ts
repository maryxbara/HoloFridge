/**
 * Purchase Service
 *
 * Two paths:
 *   - On a native binary with the StoreKit / Play Billing modules linked, we
 *     use `react-native-iap` to drive the actual purchase flow and forward the
 *     resulting receipt to the backend for server-side verification.
 *   - In Expo Go / web (where `react-native-iap` cannot load because its
 *     native module isn't bundled), we fall back to the legacy backend
 *     "purchase-intent" path so the in-app UX still works in dev. The backend
 *     refuses to flip entitlements in production unless a receipt is verified
 *     (see `STRICT_RECEIPT_VALIDATION`).
 *
 * Server contract:
 *   POST /api/users/subscription/verify-receipt
 *     { platform: 'ios'|'android', receipt, planId, billingInterval,
 *       familySeats?, productId, transactionId? }
 *   POST /api/users/subscription/restore  -> { planId? }
 */

import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import { apiClient } from './api';
import { useAuthStore } from '@/store/useAuthStore';
import { APPLE_SUBSCRIPTION_GROUP_ID } from '@/config/constants';
import { PLAN_DISPLAY, type PlanId, type BillingInterval } from '@/features/subscription/plans';
import { introOfferEligibility, recordStorePurchase, syncStorePurchases, type IntroEligibilityAnswer } from './revenueCat';

export interface PurchaseResult {
  success: boolean;
  planId?: PlanId;
  message?: string;
  /**
   * The server's machine-readable refusal code, when it sent one. A caller needs
   * it to tell a refusal that is really an error from one that only describes
   * when the store will apply what the user bought.
   */
  code?: string;
}

const BUNDLE_ID = 'com.holofridge.app';

/** Attempts the store's product lookup gets before the purchase sheet opens. */
const PRODUCT_FETCH_ATTEMPTS = 3;
const PRODUCT_FETCH_RETRY_DELAY_MS = 400;

export function getStoreProductId(planId: PlanId, billingInterval: BillingInterval): string {
  return `${BUNDLE_ID}.${planId}.${billingInterval}`;
}

/**
 * Detect whether we're running inside Expo Go. The native StoreKit / Play
 * Billing modules cannot be required there, so we MUST take the fallback
 * path. `Constants.appOwnership === 'expo'` is the canonical check.
 */
function isExpoGo(): boolean {
  return (Constants as any).appOwnership === 'expo';
}

/** Why the store module could not be loaded, for surfacing to the caller. */
let iapLoadError: string | null = null;

/**
 * Load `react-native-iap` lazily so that requiring this file in environments
 * where the native module isn't linked does not crash on import.
 *
 * The import throws rather than returning undefined when the Nitro native
 * module is missing from the binary, so keep the reason: on a device that is a
 * broken build, not a cue to offer some other form of checkout.
 */
function loadIap(): any | null {
  if (Platform.OS === 'web') return null;
  if (isExpoGo()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-iap');
  } catch (err: any) {
    iapLoadError = err?.message ?? String(err);
    console.warn('[purchaseService] react-native-iap failed to load:', iapLoadError);
    return null;
  }
}

/** How long a pre-warmed product stays usable before we look it up again. */
const PREWARM_TTL_MS = 5 * 60_000;

/**
 * Products fetched while the user reads the paywall, so the tap that follows
 * goes straight to the purchase sheet. Keyed by SKU, holding the Android offer
 * token the purchase would otherwise stop to look up.
 *
 * The cache lives exactly as long as the store connection that filled it: both
 * platforms drop their own product cache when the connection ends, and an
 * Android offer token belongs to the query that produced it. Selling a token
 * from a closed connection is how you get "SKU not found" for a product that
 * exists, so `closeConnection` clears the two together and the generation
 * counter keeps a fetch that was already in flight from writing into the cache
 * afterwards. A cleared cache costs nothing: the tap takes the lookup path it
 * has always taken.
 */
let warmOffers: Map<string, string> | null = null;
let warmedAt = 0;
let connectionGeneration = 0;
let prewarmInFlight: Promise<void> | null = null;
/** A purchase owns the connection while it runs; closing it then would kill the sheet. */
let purchaseInFlight = false;

/** What the store charges for one billing period of a single SKU. */
export interface StorePrice {
  /** Already formatted by the store for its own locale, e.g. "€9,99" or "$9.99". */
  display: string;
  /** The same amount as a number, when the store gives one. */
  amount: number | null;
  /** ISO 4217 code the amount is in, e.g. "EUR". Empty if the store withheld it. */
  currency: string;
  /**
   * An introductory offer this user is eligible for, or null (B5.11: the trial
   * line is shown only when the store says so). Play lists only the offers the
   * account qualifies for; on iOS see iosIntroEligibility.
   */
  introOffer?: IntroOffer | null;
}

export interface IntroOffer {
  kind: 'free_trial' | 'intro_price';
  /** Store-formatted price of the offer period ("€0,00" for a trial). */
  display: string;
  /** Length of the offer in days when the store gives a period, else null. */
  days: number | null;
}

/** ISO 8601 duration (P7D, P1W, P1M, P1Y) → days, or null when unreadable. */
export function isoPeriodToDays(period: string | null | undefined): number | null {
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/.exec(String(period ?? ''));
  if (!m) return null;
  const [, y, mo, w, d] = m.map((v) => (v == null ? 0 : Number(v)));
  const days = y * 365 + mo * 30 + w * 7 + d;
  return days > 0 ? days : null;
}

/** Lower case with separators dropped, so 'free-trial', 'FREE_TRIAL' and 'freeTrial' compare equal. */
function token(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase().replace(/[^a-z]/g, '') : '';
}

const DAYS_PER_UNIT: Record<string, number> = {
  day: 1, days: 1, d: 1,
  week: 7, weeks: 7, w: 7,
  month: 30, months: 30, m: 30,
  year: 365, years: 365, y: 365,
};
/** StoreKit 1's SKProduct.PeriodUnit, should a unit arrive as its raw number. */
const DAYS_PER_STOREKIT1_UNIT = [1, 7, 30, 365];

/** A period unit in any casing, as a word or StoreKit 1's number → days in one unit, else null. */
function daysPerUnit(unit: unknown): number | null {
  if (typeof unit === 'number') return DAYS_PER_STOREKIT1_UNIT[unit] ?? null;
  return DAYS_PER_UNIT[token(unit)] ?? null;
}

/** iOS period {unit, value}, or an ISO 8601 string → days. */
function iosPeriodToDays(period: unknown): number | null {
  if (typeof period === 'string') return isoPeriodToDays(period.toUpperCase());
  if (!period || typeof period !== 'object') return null;
  const { unit, value } = period as { unit?: unknown; value?: unknown };
  const n = Number(value);
  const per = daysPerUnit(unit);
  return per != null && Number.isFinite(n) && n > 0 ? per * n : null;
}

function iosOfferKind(paymentMode: unknown): IntroOffer['kind'] | null {
  const mode = token(paymentMode);
  if (mode === 'freetrial') return 'free_trial';
  if (mode === 'payasyougo' || mode === 'payupfront') return 'intro_price';
  return null;
}

/**
 * The introductory entry of `subscriptionOffers`. The library's bridge parses
 * the native JSON string into an array before we see it (or drops it to null
 * when it cannot); a string that reaches us is parsed here the same way.
 */
function iosIntroductorySubscriptionOffer(product: any): any | null {
  let offers = product?.subscriptionOffers;
  if (typeof offers === 'string') {
    try { offers = JSON.parse(offers); } catch { return null; }
  }
  if (!Array.isArray(offers)) return null;
  return offers.find((o: any) => o && typeof o === 'object' && token(o.type) === 'introductory') ?? null;
}

/**
 * iOS, from the shape react-native-iap 15.3.1 returns: its product bridge
 * always sets `subscriptionInfoIOS` to undefined, so the offer is read from
 * `subscriptionOffers` first, then from the flat `introductoryPrice*IOS`
 * fields. A length that cannot be worked out is null, never a guess.
 */
function readIosIntroOffer(product: any): IntroOffer | null {
  const offer = iosIntroductorySubscriptionOffer(product);
  const offerKind = iosOfferKind(offer?.paymentMode);
  const flatKind = iosOfferKind(product?.introductoryPricePaymentModeIOS);
  // openiap folds the period value into this count (a 2-week trial is
  // unit "week", count "2"), so it is multiplied by the unit alone.
  const flatPeriod = product?.introductoryPriceSubscriptionPeriodIOS;
  const flatCount = Number(product?.introductoryPriceNumberOfPeriodsIOS);
  const flatDays = !flatKind
    ? null
    : typeof flatPeriod === 'string' && /^p/i.test(flatPeriod)
      ? (() => {
          const days = iosPeriodToDays(flatPeriod);
          return days != null && Number.isInteger(flatCount) && flatCount > 0 ? days * flatCount : days;
        })()
      : iosPeriodToDays({ unit: flatPeriod, value: flatCount });

  if (offerKind) {
    const perPeriod = iosPeriodToDays(offer.period);
    const count = Number(offer.periodCount);
    const offerDays = perPeriod != null && Number.isInteger(count) && count > 0 ? perPeriod * count : null;
    return {
      kind: offerKind,
      display: typeof offer.displayPrice === 'string' ? offer.displayPrice : '',
      days: offerDays ?? (flatKind === offerKind ? flatDays : null),
    };
  }
  if (!flatKind) return null;
  return {
    kind: flatKind,
    display: typeof product.introductoryPriceIOS === 'string' ? product.introductoryPriceIOS : '',
    days: flatDays,
  };
}

/**
 * The introductory offer on a product, read from the store's own fields.
 * Android: a zero-priced leading phase of the chosen offer is a free trial, a
 * non-zero finite phase ahead of the recurring one is an intro price. iOS: see
 * readIosIntroOffer; eligibility is resolved separately.
 */
export function readIntroOffer(product: any): IntroOffer | null {
  if (token(product?.platform) === 'ios') return readIosIntroOffer(product);
  const offer = selectAndroidOffer(product);
  const phases = offer?.pricingPhases?.pricingPhaseList;
  if (!Array.isArray(phases) || phases.length < 2) return null;
  const first = phases[0];
  if (first?.recurrenceMode === 1) return null;
  const micros = Number(first?.priceAmountMicros);
  const cycles = Number(first?.billingCycleCount) > 0 ? Number(first.billingCycleCount) : 1;
  const days = isoPeriodToDays(first?.billingPeriod);
  return {
    kind: micros === 0 ? 'free_trial' : 'intro_price',
    display: typeof first?.formattedPrice === 'string' ? first.formattedPrice : '',
    days: days == null ? null : days * cycles,
  };
}

/**
 * The store's own price per SKU.
 *
 * Apple bills in the storefront's currency at the storefront's price tier, which
 * is not the euro figure on the plan cards. Guideline 3.1.2 wants the amount the
 * user will actually be charged, so the paywall shows this when the store answers
 * and says nothing extra when it does not. The amount and currency come along so
 * the card can quote a weekly equivalent in the same money it will be billed in.
 *
 * Outlives `warmOffers`: an Android offer token belongs to the connection that
 * produced it, but a price stays true after the connection ends.
 */
let storePrices: Map<string, StorePrice> = new Map();

function readWarmOffer(sku: string): string | null {
  if (!warmOffers) return null;
  if (Date.now() - warmedAt > PREWARM_TTL_MS) return null;
  return warmOffers.get(sku) ?? null;
}

async function closeConnection(iap: any): Promise<void> {
  connectionGeneration += 1;
  warmOffers = null;
  try { await iap.endConnection(); } catch { /* ignore */ }
}

/** Every SKU the paywall can sell, so switching billing interval stays warm. */
function purchasableSkus(): string[] {
  const intervals: BillingInterval[] = ['monthly', 'yearly'];
  return PLAN_DISPLAY
    .filter((plan) => plan.id !== 'free')
    .flatMap((plan) => intervals.map((interval) => getStoreProductId(plan.id, interval)));
}

/**
 * The Android offer the paywall quotes and the purchase buys. Play returns one
 * entry per offer on a subscription, and the price on the card has to come from
 * the same entry the offer token does — quoting one offer while buying another
 * is how a card advertises a price the sheet never charges.
 *
 * A free-trial offer (first phase priced at zero) wins; otherwise the base plan,
 * the entry without an `offerId`. Play leaves out offers the user is not
 * eligible for, so an ineligible user gets the base plan. The first entry is
 * the last resort when neither can be told apart.
 */
function selectAndroidOffer(product: any): any | null {
  const offers = product?.subscriptionOfferDetailsAndroid;
  if (!Array.isArray(offers) || offers.length === 0) return null;
  return offers.find(isFreeTrialOffer)
    ?? offers.find((offer: any) => offer && !offer.offerId)
    ?? offers[0]
    ?? null;
}

function isFreeTrialOffer(offer: any): boolean {
  // Play sends micros as a string, and Number('') is 0.
  const micros = offer?.pricingPhases?.pricingPhaseList?.[0]?.priceAmountMicros;
  if (micros === undefined || micros === null || micros === '') return false;
  return Number(micros) === 0;
}

function readOfferToken(product: any): string {
  return selectAndroidOffer(product)?.offerToken ?? '';
}

/**
 * The phase of an offer the user goes on paying. Phases run in order and a free
 * trial or an introductory rate can sit ahead of the standing one, so the first
 * phase is often zero and quoting it would advertise the plan as free.
 * `recurrenceMode` 1 is Play's INFINITE_RECURRING — the rate that does not run
 * out; without one, the last priced phase is what the earlier ones lead to.
 */
function selectAndroidPricingPhase(offer: any): any | null {
  const phases = offer?.pricingPhases?.pricingPhaseList;
  if (!Array.isArray(phases) || phases.length === 0) return null;
  const recurring = phases.find((phase: any) => phase?.recurrenceMode === 1);
  if (recurring) return recurring;
  const priced = phases.filter((phase: any) => Number(phase?.priceAmountMicros) > 0);
  return priced.length > 0 ? priced[priced.length - 1] : phases[phases.length - 1];
}

/**
 * The localized, currency-formatted price the store will charge for one period.
 * `displayPrice` is the openiap/v15 field; `localizedPrice` is the pre-v15 name
 * some minor versions still answer with.
 */
function readDisplayPrice(product: any): string {
  const value = product?.displayPrice ?? product?.localizedPrice;
  return typeof value === 'string' ? value : '';
}

/**
 * Play reports a subscription's price inside the chosen offer's pricing phases
 * rather than on the product, so `displayPrice` is absent on Android entirely
 * and the card had nothing to show. Read from the same offer the token comes
 * from, so the quote and the charge cannot disagree.
 */
function readAndroidStorePrice(product: any): StorePrice | null {
  const phase = selectAndroidPricingPhase(selectAndroidOffer(product));
  const display = typeof phase?.formattedPrice === 'string' ? phase.formattedPrice : '';
  if (!display) return null;
  // Play sends micros as a string.
  const micros = Number(phase.priceAmountMicros);
  const amount = Number.isFinite(micros) && micros > 0 ? micros / 1_000_000 : null;
  const currency = typeof phase.priceCurrencyCode === 'string' ? phase.priceCurrencyCode : '';
  return { display, amount, currency };
}

/**
 * The same price as a number and its currency, which the card needs to quote a
 * weekly equivalent. Either may be missing, and on a store that reports neither
 * there is no price at all — the caller shows nothing rather than a figure of
 * our own.
 */
function readStorePrice(product: any): StorePrice | null {
  const display = readDisplayPrice(product);
  if (!display) return readAndroidStorePrice(product);
  const amount = typeof product?.price === 'number' && Number.isFinite(product.price)
    ? product.price
    : null;
  const currency = typeof product?.currency === 'string' ? product.currency : '';
  return { display, amount, currency };
}

/** The product the intro-offer diagnostic reports on: the one the paywall leads with. */
const INTRO_DIAG_SKU = getStoreProductId('premium', 'yearly');

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** StoreKit's answer as received: its value and type, or why it threw. */
type StoreKitIntroAnswer = { value: string; type: string } | { error: string };

interface IosIntroEligibility {
  /** Products whose intro offer this Apple ID may start. */
  eligible: Set<string>;
  /** Null when not asked. */
  storeKit: StoreKitIntroAnswer | null;
  revenueCat: IntroEligibilityAnswer | null;
}

type IntroDiagEligibility = Pick<IosIntroEligibility, 'storeKit' | 'revenueCat'>;

/**
 * iOS: which of these products' intro offers this Apple ID may start. StoreKit
 * answers for the group we name; when it does not say yes — false, a throw or
 * no boolean at all — RevenueCat is asked per product, which rests on each
 * product's own group. A product is eligible only on an ELIGIBLE from one of
 * the two; with neither, no trial is promised.
 */
async function iosIntroEligibility(iap: any, productIds: string[]): Promise<IosIntroEligibility> {
  if (productIds.length === 0) return { eligible: new Set(), storeKit: null, revenueCat: null };
  let storeKit: StoreKitIntroAnswer | null = null;
  if (typeof iap.isEligibleForIntroOfferIOS === 'function') {
    try {
      const answer = await iap.isEligibleForIntroOfferIOS(APPLE_SUBSCRIPTION_GROUP_ID);
      storeKit = { value: String(answer), type: typeof answer };
      if (answer === true) return { eligible: new Set(productIds), storeKit, revenueCat: null };
    } catch (err) {
      storeKit = { error: errorText(err) };
    }
  }
  const revenueCat = await introOfferEligibility(productIds);
  return { eligible: new Set('eligible' in revenueCat ? revenueCat.eligible : []), storeKit, revenueCat };
}

/** subscriptionFamilyId from StoreKit's own product JSON, to compare with the group we ask about. */
function productGroupId(product: any): string | null {
  try {
    const id = JSON.parse(String(product?.jsonRepresentationIOS ?? ''))?.attributes?.subscriptionFamilyId;
    return id == null ? null : String(id);
  } catch {
    return null;
  }
}

/**
 * Temporary (27 Oct 2026): an App Store user whose purchase sheet shows the
 * free trial sees no trial line on the card. One Sentry message per product
 * load, store fields only, no user. Raw fields are sent as JSON strings so
 * Sentry's depth limit does not flatten them.
 */
async function reportIntroDiag(iap: any, product: any, eligibility: IntroDiagEligibility, fetchError?: unknown): Promise<void> {
  let storefront: string;
  try {
    storefront = String(await iap.getStorefrontIOS());
  } catch (err) {
    storefront = `error: ${errorText(err)}`;
  }
  let intro: string;
  try {
    intro = JSON.stringify(product ? readIntroOffer(product) : null);
  } catch (err) {
    intro = `error: ${errorText(err)}`;
  }
  const raw = (value: unknown) => (value === undefined ? 'undefined' : JSON.stringify(value));
  try {
    const { captureAnonymousMessage } = require('@/config/sentry') as typeof import('@/config/sentry');
    captureAnonymousMessage('paywall_intro_diag', 'info', {
      paywall_intro: {
        storefront,
        productId: INTRO_DIAG_SKU,
        productFound: !!product,
        fetchError: fetchError === undefined ? null : errorText(fetchError),
        platform: product?.platform ?? null,
        displayPrice: product?.displayPrice ?? null,
        currency: product?.currency ?? null,
        subscriptionOffers: raw(product?.subscriptionOffers),
        introductoryPriceIOS: raw(product?.introductoryPriceIOS),
        introductoryPriceAsAmountIOS: raw(product?.introductoryPriceAsAmountIOS),
        introductoryPricePaymentModeIOS: raw(product?.introductoryPricePaymentModeIOS),
        introductoryPriceNumberOfPeriodsIOS: raw(product?.introductoryPriceNumberOfPeriodsIOS),
        introductoryPriceSubscriptionPeriodIOS: raw(product?.introductoryPriceSubscriptionPeriodIOS),
        readIntroOffer: intro,
        askedGroupId: APPLE_SUBSCRIPTION_GROUP_ID,
        productGroupId: productGroupId(product),
        eligibility: JSON.stringify(eligibility),
      },
    });
  } catch {
    // Reporting must never touch the paywall.
  }
}

/**
 * Open the store connection and load the plan products in the background.
 * Fire-and-forget: a failure here is silent, because the purchase keeps its own
 * lookup and simply pays for it as before.
 */
export function prewarmPurchaseProducts(): void {
  void loadStoreProducts();
}

function loadStoreProducts(): Promise<void> {
  if (prewarmInFlight) return prewarmInFlight;
  if (warmOffers && Date.now() - warmedAt <= PREWARM_TTL_MS) return Promise.resolve();

  const iap = loadIap();
  if (!iap || !isNativePurchaseAvailable()) return Promise.resolve();

  const generation = connectionGeneration;
  const run = (async () => {
    try {
      await iap.initConnection();
      const products = await iap.fetchProducts({ skus: purchasableSkus(), type: 'subs' });
      const list = Array.isArray(products) ? products : products ? [products] : [];
      const offers = new Map<string, string>();
      const prices = new Map<string, StorePrice>();
      const intros = new Map<string, IntroOffer>();
      const storeKitIntroIds: string[] = [];
      for (const product of list) {
        if (!product?.id) continue;
        offers.set(product.id, readOfferToken(product));
        const price = readStorePrice(product);
        if (!price) continue;
        prices.set(product.id, price);
        const intro = readIntroOffer(product);
        if (!intro) continue;
        intros.set(product.id, intro);
        if (token(product.platform) === 'ios') storeKitIntroIds.push(product.id);
      }
      // Only an offer the store says this account qualifies for reaches the
      // card. Play lists only the offers the account qualifies for already;
      // a StoreKit offer has to be confirmed.
      const eligibility = await iosIntroEligibility(iap, storeKitIntroIds);
      for (const [id, intro] of intros) {
        const price = prices.get(id);
        const eligible = storeKitIntroIds.includes(id) ? eligibility.eligible.has(id) : true;
        if (price && eligible) prices.set(id, { ...price, introOffer: intro });
      }
      if (Platform.OS === 'ios') {
        void reportIntroDiag(iap, list.find((p: any) => p?.id === INTRO_DIAG_SKU) ?? null, {
          storeKit: eligibility.storeKit,
          revenueCat: eligibility.revenueCat,
        });
      }
      // A price the store quoted stays true regardless of which connection is
      // open, so it is kept even when the offer tokens below are discarded.
      if (prices.size > 0) storePrices = prices;
      // The connection this ran against may have been closed meanwhile — by a
      // purchase finishing or the paywall going away — which leaves these
      // products stale before they were ever used.
      if (offers.size > 0 && generation === connectionGeneration) {
        warmOffers = offers;
        warmedAt = Date.now();
      }
    } catch (err) {
      // The purchase falls back to its own lookup.
      if (Platform.OS === 'ios') void reportIntroDiag(iap, null, { storeKit: null, revenueCat: null }, err);
    }
    finally { prewarmInFlight = null; }
  })();

  prewarmInFlight = run;
  return run;
}

/**
 * The store's price per SKU, for the paywall to quote what it will charge.
 * Loads the products if they are not already warm.
 *
 * An empty map is the normal answer off-device (Expo Go, web) and whenever the
 * store lookup fails; the caller must treat the price as simply unknown.
 */
export async function getStorePrices(): Promise<Record<string, StorePrice>> {
  await loadStoreProducts();
  return Object.fromEntries(storePrices);
}

/**
 * How much paying for a year up front saves against paying monthly, as a whole
 * percent of the store's own two amounts for one plan.
 *
 * Null whenever the claim cannot be made honestly: either amount missing, a
 * non-positive price, or a yearly price that saves nothing. The caller hides the
 * badge rather than showing a number.
 *
 * Necessarily per storefront. Apple's price tiers are not a fixed ratio between
 * currencies, so the saving genuinely differs by country and cannot be the
 * constant it used to be in the translation files.
 */
export function getStoreYearlySavingsPercent(
  prices: Record<string, StorePrice>,
  planId: PlanId,
): number | null {
  const monthly = prices[getStoreProductId(planId, 'monthly')]?.amount ?? null;
  const yearly = prices[getStoreProductId(planId, 'yearly')]?.amount ?? null;
  if (monthly === null || yearly === null) return null;
  if (monthly <= 0 || yearly <= 0) return null;
  const perYearAtMonthlyRate = monthly * 12;
  if (yearly >= perYearAtMonthlyRate) return null;
  return Math.round((1 - yearly / perYearAtMonthlyRate) * 100);
}

/**
 * The largest saving any plan offers, for the billing toggle's "save up to"
 * badge. Null when no plan produced a figure.
 */
export function getBestYearlySavingsPercent(
  prices: Record<string, StorePrice>,
): number | null {
  const percents = PLAN_DISPLAY
    .filter((plan) => plan.id !== 'free')
    .map((plan) => getStoreYearlySavingsPercent(prices, plan.id))
    .filter((percent): percent is number => percent !== null);
  return percents.length > 0 ? Math.max(...percents) : null;
}

/**
 * Drop the pre-warmed products and close the connection they belong to, for
 * when the paywall is dismissed without a purchase. A purchase in flight owns
 * the connection and closes it itself.
 */
export function releasePurchasePrewarm(): void {
  if (purchaseInFlight) return;
  const iap = loadIap();
  if (!iap) return;
  void closeConnection(iap);
}

async function postPurchaseIntent(
  planId: PlanId,
  billingInterval: BillingInterval,
  familySeats: number | undefined,
  token: string,
): Promise<PurchaseResult> {
  try {
    const response = await apiClient.post<{ planId?: PlanId; message?: string }>(
      '/api/users/subscription/purchase-intent',
      { planId, billingInterval, familySeats },
      token,
    );
    if (response.success) {
      return {
        success: true,
        planId: response.data?.planId ?? planId,
        message: response.data?.message,
      };
    }
    return { success: false, message: response.message ?? 'Purchase failed' };
  } catch (error: any) {
    return { success: false, message: error?.message ?? 'Purchase failed' };
  }
}

async function verifyReceiptWithBackend(
  platform: 'ios' | 'android',
  receipt: string,
  planId: PlanId,
  billingInterval: BillingInterval,
  familySeats: number | undefined,
  productId: string,
  transactionId: string | undefined,
  token: string,
): Promise<PurchaseResult> {
  const response = await apiClient.post<{ planId?: PlanId; message?: string }>(
    '/api/users/subscription/verify-receipt',
    { platform, receipt, planId, billingInterval, familySeats, productId, transactionId },
    token,
    60_000, // give the backend up to 60s to call Apple/Google
  );
  if (response.success) {
    return {
      success: true,
      planId: response.data?.planId ?? planId,
      message: response.data?.message,
    };
  }
  return {
    success: false,
    message: response.message ?? 'Receipt verification failed',
    code: response.code,
  };
}

/**
 * Initiate a real subscription purchase via StoreKit / Play Billing, then
 * forward the receipt to the backend for verification.
 *
 * react-native-iap v15 (Nitro / openiap) is event-based: `requestPurchase`
 * opens the store sheet and the resulting purchase is delivered through the
 * `purchaseUpdatedListener` / `purchaseErrorListener` events, NOT via the
 * call's return value. (The old `getSubscriptions` / `requestSubscription`
 * methods were removed in v15 — calling them threw synchronously, which is
 * why tapping a plan never opened the store sheet.) We register the listeners
 * first, launch the sheet, then await whichever event fires.
 */
async function nativePurchasePlan(
  iap: any,
  planId: PlanId,
  billingInterval: BillingInterval,
  familySeats: number | undefined,
  token: string,
): Promise<PurchaseResult> {
  const sku = getStoreProductId(planId, billingInterval);
  const platform = Platform.OS as 'ios' | 'android';

  let updateSub: { remove?: () => void } | undefined;
  let errorSub: { remove?: () => void } | undefined;

  try {
    purchaseInFlight = true;
    await iap.initConnection();

    // Load the subscription so we can (a) confirm it exists in the store and
    // (b) pull the Android offer token. Play Billing 5+ REQUIRES a real offer
    // token to open the purchase sheet — an empty token (the previous bug) or a
    // missing one makes the sheet silently fail to appear.
    //
    // The store's product lookup fails transiently — a sandbox hiccup or a
    // moment of bad connectivity answers with an empty list — and the purchase
    // request then repeats that same one-shot lookup and reports "SKU not
    // found" for a product that plainly exists, as a tester saw for three SKUs
    // that each worked a minute later. A fetch that succeeds caches the product
    // for the rest of the connection, so retrying it is what keeps a tap from
    // dying on a blip. If it still comes back empty we go ahead anyway: the
    // store has the final say on whether the SKU exists.
    //
    // Reading the paywall usually pre-warms all of this, in which case the
    // sheet opens without waiting for any of it.
    let androidOfferToken = '';
    const warmOffer = readWarmOffer(sku);
    if (warmOffer !== null) {
      androidOfferToken = warmOffer;
    } else {
      for (let attempt = 0; attempt < PRODUCT_FETCH_ATTEMPTS; attempt++) {
        if (attempt > 0) {
          await new Promise((resolve) => setTimeout(resolve, PRODUCT_FETCH_RETRY_DELAY_MS * attempt));
        }
        try {
          const products = await iap.fetchProducts({ skus: [sku], type: 'subs' });
          const list = Array.isArray(products) ? products : products ? [products] : [];
          const product = list.find((p: any) => p?.id === sku);
          if (!product) continue;
          androidOfferToken = readOfferToken(product);
          break;
        } catch { /* transient — retry, then let requestPurchase surface it */ }
      }
    }

    // Register the result listeners BEFORE requesting so a fast native callback
    // is never missed.
    const purchasePromise = new Promise<any>((resolve, reject) => {
      updateSub = iap.purchaseUpdatedListener((purchase: any) => resolve(purchase));
      errorSub = iap.purchaseErrorListener((err: any) => reject(err));
    });

    // Open the native purchase sheet (v15 API). Provide both the new
    // apple/google fields and the deprecated ios/android aliases so this works
    // across v15 minor versions.
    await iap.requestPurchase({
      type: 'subs',
      request: {
        apple: { sku },
        ios: { sku },
        google: { skus: [sku], subscriptionOffers: [{ sku, offerToken: androidOfferToken }] },
        android: { skus: [sku], subscriptionOffers: [{ sku, offerToken: androidOfferToken }] },
      },
    });

    // requestPurchase can also resolve with the purchase (or an array) on some
    // platforms; the listener is the reliable source, so we await that.
    const purchase = await purchasePromise;
    const tx = Array.isArray(purchase) ? purchase[0] : purchase;

    // Unified token: iOS JWS or Android purchaseToken.
    const receipt: string | undefined = tx?.purchaseToken || tx?.transactionReceipt;
    const transactionId: string | undefined =
      tx?.id || tx?.transactionId || tx?.originalTransactionIdentifierIOS;
    if (!receipt) {
      return { success: false, message: 'No receipt returned by the store' };
    }

    // Runs alongside the backend check; awaited before finishTransaction.
    const recorded = recordStorePurchase(sku);
    const verifyResult = await verifyReceiptWithBackend(
      platform,
      receipt,
      planId,
      billingInterval,
      familySeats,
      sku,
      transactionId,
      token,
    );
    await recorded;

    // On Android we must `finishTransaction` so Google flips the purchase to
    // "acknowledged". On iOS we also call it to remove the transaction from
    // the queue. Failure here is non-fatal.
    if (verifyResult.success) {
      try { await iap.finishTransaction({ purchase: tx, isConsumable: false }); }
      catch { /* ignore */ }
    }

    return verifyResult;
  } catch (err: any) {
    // User-cancelled purchases: v15 uses 'user-cancelled'; older builds used
    // 'E_USER_CANCELLED'. Map both to a non-error response.
    const code = err?.code;
    if (code === 'user-cancelled' || code === 'E_USER_CANCELLED') {
      return { success: false, message: 'Cancelled' };
    }
    return { success: false, message: err?.message ?? 'Purchase failed' };
  } finally {
    try { updateSub?.remove?.(); } catch { /* ignore */ }
    try { errorSub?.remove?.(); } catch { /* ignore */ }
    await closeConnection(iap);
    purchaseInFlight = false;
  }
}

/**
 * Whether purchases must be driven by the platform store rather than the
 * example card-form screen. On a phone they always must: billing for digital
 * subscriptions through anything else breaks App Store guideline 3.1.1 and
 * Play's billing policy. Previously this also required the native module to
 * load, so an iOS build shipped without StoreKit linked quietly showed the
 * card form instead of the App Store sheet.
 */
export function isNativePurchaseAvailable(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/**
 * Initiate a plan purchase.
 *
 * Uses the native StoreKit / Play Billing flow when available; falls back to
 * the dev-only "purchase-intent" endpoint when running in Expo Go or web.
 */
export async function purchasePlan(
  planId: PlanId,
  billingInterval: BillingInterval,
  familySeats?: number,
): Promise<PurchaseResult> {
  const token = useAuthStore.getState().session?.access_token;
  if (!token) return { success: false, message: 'Authentication required' };

  const iap = loadIap();
  if (iap && (Platform.OS === 'ios' || Platform.OS === 'android')) {
    return nativePurchasePlan(iap, planId, billingInterval, familySeats, token);
  }
  // Expo Go and web cannot reach StoreKit / Play Billing at all, so they keep
  // the dev-only intent path. A device build that lands here shipped without
  // the store module and has to say so — the intent endpoint returns product
  // ids without activating anything in production, which would look like a
  // successful purchase that granted nothing.
  if (!isExpoGo() && (Platform.OS === 'ios' || Platform.OS === 'android')) {
    return {
      success: false,
      message: iapLoadError
        ? `The store is unavailable in this build: ${iapLoadError}`
        : 'In-app purchases are unavailable in this build',
    };
  }
  return postPurchaseIntent(planId, billingInterval, familySeats, token);
}

/**
 * Restore previous purchases. On a native binary we ask the store for
 * available purchases and re-verify the latest one with the backend.
 */
export async function restorePurchases(): Promise<PurchaseResult> {
  const token = useAuthStore.getState().session?.access_token;
  if (!token) return { success: false, message: 'Authentication required' };

  const iap = loadIap();
  if (iap && (Platform.OS === 'ios' || Platform.OS === 'android')) {
    try {
      await iap.initConnection();
      const purchases: any[] = await iap.getAvailablePurchases();
      const latest = purchases?.[0];
      void syncStorePurchases();
      if (!latest) {
        return { success: false, message: 'No active purchase found' };
      }
      const platform = Platform.OS as 'ios' | 'android';
      const receipt: string | undefined = latest.purchaseToken || latest.transactionReceipt;
      if (!receipt) return { success: false, message: 'No receipt to restore' };

      // Derive plan + interval from the product id we set at purchase time:
      //   com.holofridge.app.{planId}.{billingInterval}
      const parts: string[] = (latest.productId ?? '').split('.');
      const planId = (parts[parts.length - 2] as PlanId) ?? 'premium';
      const billingInterval = (parts[parts.length - 1] as BillingInterval) ?? 'monthly';

      return verifyReceiptWithBackend(
        platform,
        receipt,
        planId,
        billingInterval,
        undefined,
        latest.productId,
        latest.transactionId || latest.id,
        token,
      );
    } catch (err: any) {
      return { success: false, message: err?.message ?? 'Restore failed' };
    } finally {
      await closeConnection(iap);
    }
  }

  // Fallback: ask backend for any known active subscription.
  try {
    const response = await apiClient.post<{ planId?: PlanId }>(
      '/api/users/subscription/restore',
      {},
      token,
    );
    return {
      success: response.success,
      planId: response.data?.planId,
      message: response.message,
    };
  } catch (error: any) {
    return { success: false, message: error?.message ?? 'Restore failed' };
  }
}

/**
 * Get the current entitlement from the server.
 */
export async function getCurrentEntitlement(): Promise<{
  planId: PlanId;
  billingInterval: BillingInterval | null;
  familySeats: number;
} | null> {
  const token = useAuthStore.getState().session?.access_token;
  if (!token) return null;

  try {
    const response = await apiClient.get<{ planId?: PlanId; billingInterval?: BillingInterval; familySeats?: number }>('/api/users/subscription', token);
    if (response.success && response.data) {
      return {
        planId: response.data.planId ?? 'free',
        billingInterval: response.data.billingInterval ?? null,
        familySeats: response.data.familySeats ?? 1,
      };
    }
    return null;
  } catch {
    return null;
  }
}

const STORE_SUBSCRIPTIONS_URL = {
  ios: 'https://apps.apple.com/account/subscriptions',
  android: 'https://play.google.com/store/account/subscriptions',
} as const;

/**
 * The store's own subscription page (App Store / Google Play), where renewal
 * is turned on or off. Falls back to the store's web address when the IAP
 * module is not in this binary.
 */
export async function openStoreSubscriptions(): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  const iap = loadIap();
  if (typeof iap?.deepLinkToSubscriptions === 'function') {
    try {
      await iap.deepLinkToSubscriptions();
      return;
    } catch (err) {
      console.warn('[purchaseService] deepLinkToSubscriptions failed:', err);
    }
  }
  await Linking.openURL(STORE_SUBSCRIPTIONS_URL[Platform.OS]).catch(() => {});
}
