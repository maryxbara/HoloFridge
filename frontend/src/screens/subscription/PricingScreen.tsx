/**
 * PricingScreen
 * Full pricing / choose-plan page. Opens from post-login, locked features, chat, and profile.
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
  StatusBar,
  Alert,
  Linking,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import * as Haptics from 'expo-haptics';

import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { spacing, borderRadius, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import {
  type PlanId,
  type BillingInterval,
  PLAN_DISPLAY,
  getRequiredPlan,
} from '@/features/subscription';
import { PlanRowV2 } from '@/components/subscription/PlanRowV2';
import { FilmUnlockCard } from '@/components/films/FilmUnlockCard';
import { isFilmFeature } from '@/features/films/filmState';
import { useLux } from '@/components/lux/kit';
import { TrialOfferSheet } from '@/components/subscription/TrialOfferSheet';
import {
  isTrialOfferSource,
  trialOffer,
  TRIAL_OFFER_PLAN,
  TRIAL_OFFER_INTERVAL,
} from '@/features/subscription/trialOffer';
import {
  restorePurchases,
  purchasePlan,
  isNativePurchaseAvailable,
  prewarmPurchaseProducts,
  releasePurchasePrewarm,
  getStorePrices,
  getStoreProductId,
  type StorePrice,
} from '@/services/purchaseService';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useOnboardingStore } from '@/onboarding/useOnboardingStore';
import { LEGAL_URLS } from '@/config/constants';

type ScreenRouteProp = RouteProp<RootStackParamList, 'Pricing'>;
type Nav = StackNavigationProp<RootStackParamList>;

/**
 * Height of the close-button row (its top padding plus the button itself).
 *
 * Holo's glow bleeds about 45 beyond its own circle, and Holo is the first
 * thing in the scroll view. Starting the scroll view below this row left the
 * glow only ~10 of room, so the scroll view's top edge cut it off and drew a
 * line across the page. The scroll view starts at the top of the safe area
 * instead and gives this height back as content padding: nothing moves, the
 * glow has room to fade, and the close button stays above it via `zIndex`.
 */
const CLOSE_ROW_HEIGHT = spacing.xs + 38;

/**
 * The server's refusal when the receipt's product is not the plan that was
 * asked for (backend `verifyReceipt`).
 *
 * On an account that is already subscribed this is usually not an error. Apple
 * applies a downgrade at the end of the period already paid for and hands back
 * a transaction still naming the old product, so there is nothing to activate
 * yet and the store sheet has already told the user as much. With no
 * subscription to change from, the same code means the claimed plan and the
 * receipt genuinely disagree, which is the tamper case and stays an error.
 */
const PRODUCT_MISMATCH_CODE = 'receipt_product_mismatch';

/**
 * The store subscription is already attached to a different Holo account
 * (backend `verifyReceipt`, 409). Nothing failed and nothing was charged
 * twice, so it is not a "purchase failed": the user only has to sign in to the
 * account that holds it.
 */
const OWNED_BY_OTHER_ACCOUNT_CODE = 'SUBSCRIPTION_OWNED_BY_OTHER_ACCOUNT';

/**
 * Whether the account is on a paid plan, re-read from the server rather than
 * taken from the persisted store: a plan that lapsed while the app was closed
 * is still in local state, and reading that as "already subscribed" would
 * present a real failure as a reassurance.
 */
async function hasPaidPlan(): Promise<boolean> {
  await useSubscriptionStore.getState().fetchSubscription();
  // The plan the user holds: a Day 21 Premium week is a gift, not a purchase.
  const s = useSubscriptionStore.getState();
  return (s.ownPlanId ?? s.planId) !== 'free';
}

export const PricingScreen: React.FC = () => {
  const { t } = useTranslation();
  const route = useRoute<ScreenRouteProp>();
  const navigation = useNavigation<Nav>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const { width } = useWindowDimensions();

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  const showOwnedByOtherAccount = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    Alert.alert(
      t('pricing.ownedByOtherAccountTitle', 'Linked to another account'),
      t(
        'pricing.ownedByOtherAccountMessage',
        'This subscription belongs to another Holo account — sign in with that account to use it.',
      ),
    );
  }, [t]);

  const source = route.params?.source;
  const sourceFeature = route.params?.sourceFeature;
  const requiredPlan = route.params?.requiredPlan;
  const returnRoute = route.params?.returnRoute;
  const returnParams = route.params?.returnParams;

  // The end of the first run opens the trial offer sheet; "See all features"
  // and "Other plans" turn it into this full page for the rest of the visit.
  const [showTrialSheet, setShowTrialSheet] = useState(() => isTrialOfferSource(source));
  // 1 Dec 2026 (Mariia: "remove yearly plan, billing only for month"): one interval, no toggle.
  const billingInterval: BillingInterval = 'monthly';
  const lux = useLux();
  const ownPlan = useSubscriptionStore((st) => st.ownPlanId ?? st.planId);
  const trainerSponsored = useSubscriptionStore((st) => st.trainerSponsored === true);
  const [selected, setSelected] = useState<PlanId>(() => (route.params?.requiredPlan === 'standard' ? 'standard' : 'premium'));
  const [isLoading, setIsLoading] = useState(false);
  const [storePrices, setStorePrices] = useState<Record<string, StorePrice>>({});
  const [pricesLoaded, setPricesLoaded] = useState(false);
  const cardWidth = width - spacing.xl * 2;

  // The store answers trial eligibility for the store account on this device,
  // which knows nothing of a plan granted by Holo, bought on Android or on
  // another Apple ID. An account that has held a plan is never promised a trial.
  const hasHeldPlan = useSubscriptionStore(
    (s) => (s.ownPlanId ?? s.planId) !== 'free' || s.subscriptionStatus != null || s.hadSubscription,
  );
  const priceFor = (planId: PlanId): StorePrice | undefined => {
    const price = storePrices[getStoreProductId(planId, billingInterval)];
    return price && hasHeldPlan ? { ...price, introOffer: null } : price;
  };


  // Load the store products while the user reads the page, so choosing a plan
  // opens the purchase sheet instead of waiting on the lookup first. The same
  // lookup carries each product's localized price, which the cards show as the
  // amount actually billed.
  useEffect(() => {
    let cancelled = false;
    prewarmPurchaseProducts();
    getStorePrices()
      .then((prices) => { if (!cancelled) setStorePrices(prices); })
      .catch(() => { /* a card without its price then says so and offers a retry */ })
      .finally(() => { if (!cancelled) setPricesLoaded(true); });
    return () => {
      cancelled = true;
      releasePurchasePrewarm();
    };
  }, []);

  const retryPrices = useCallback(() => {
    setPricesLoaded(false);
    getStorePrices()
      .then((prices) => setStorePrices(prices))
      .catch(() => {})
      .finally(() => setPricesLoaded(true));
  }, []);

  // From the first-run ready screen there is no account yet, so a plan cannot
  // be bought here: the choice is kept and Login comes next; Home then reopens
  // this page on the signed-in account (useOnboardingHandoff). "Continue with
  // Free" and the close button also lead to Login and drop the pending action.
  const isOnboarding = source === 'onboarding';
  // Offered once after "I'll do it later", at the end of the "Scan your fridge"
  // first run, and once a day to Free.
  const isSoftOffer = source === 'post_login_soft' || source === 'post_wow' || source === 'daily';
  const showFreeDismiss = source === 'post_login' || isOnboarding || isSoftOffer;
  const plans = PLAN_DISPLAY;
  const showMaybeLater = source === 'locked_feature' || source === 'chat_want_more';

  const contextPlan = requiredPlan ?? (sourceFeature ? getRequiredPlan(sourceFeature as any) : undefined);
  const contextText = contextPlan
    ? t('pricing.unlockWith', { context: contextPlan, plan: t(`pricing.plans.${contextPlan}.name`) })
    : undefined;

  const handleChoose = useCallback(async (planId: PlanId) => {
    if (planId === 'free') return;

    if (isOnboarding) {
      Haptics.selectionAsync();
      useOnboardingStore.getState().setPendingPlan(planId);
      navigation.navigate('Login' as never);
      return;
    }

    // On real native builds, trigger the actual App Store / Google Play flow
    // directly instead of the example card-form payment screen.
    if (isNativePurchaseAvailable()) {
      if (isLoading) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setIsLoading(true);
      try {
        const result = await purchasePlan(planId, billingInterval);
        if (result.success) {
          await useSubscriptionStore.getState().fetchSubscription();
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          if (returnRoute) {
            navigation.navigate(returnRoute as any, returnParams);
          } else {
            navigation.goBack();
          }
        } else if (result.code === OWNED_BY_OTHER_ACCOUNT_CODE) {
          showOwnedByOtherAccount();
        } else if (result.code === PRODUCT_MISMATCH_CODE && await hasPaidPlan()) {
          // The purchase went through; only its effective date is deferred.
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          Alert.alert(
            t('pricing.planChangeScheduledTitle', 'Plan change scheduled'),
            t(
              'pricing.planChangeScheduledMessage',
              'Your new plan takes effect at the end of your current billing period. You keep your current plan and its features until then.',
            ),
          );
        } else if (result.message && result.message !== 'Cancelled') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          Alert.alert(t('pricing.purchaseFailedTitle', 'Purchase failed'), result.message);
        }
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // Web has no StoreKit or Play Billing to fall back to. This used to open
    // PaymentScreen, a card form that never took a real payment; saying so is
    // better than a screen that looks like it charges. Unreachable on iOS and
    // Android, where isNativePurchaseAvailable() is always true.
    Alert.alert(
      t('pricing.purchaseFailedTitle', 'Purchase failed'),
      t(
        'pricing.purchaseUnavailableHere',
        'Subscriptions can only be purchased in the Holo Fridge mobile app.',
      ),
    );
  }, [billingInterval, returnRoute, returnParams, navigation, isLoading, t, isOnboarding, showOwnedByOtherAccount]);

  const handleDismiss = useCallback(() => {
    Haptics.selectionAsync();
    if (isOnboarding) {
      useOnboardingStore.getState().clearPending();
      navigation.navigate('Login' as never);
      return;
    }
    navigation.goBack();
  }, [navigation, isOnboarding]);

  const openLegal = useCallback(async (url: string) => {
    Haptics.selectionAsync();
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      Linking.openURL(url).catch(() => { /* nothing else to try */ });
    }
  }, []);

  const handleRestore = useCallback(async () => {
    Haptics.selectionAsync();
    setIsLoading(true);
    // Every outcome has to say something. Closing the screen on success and
    // staying silent on failure both read as the tap having done nothing, which
    // is what App Review sees when it taps Restore on an Apple ID that never
    // bought anything.
    const restoreFailed = (message?: string) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert(
        t('pricing.restoreFailedTitle', 'Restore failed'),
        message || t('pricing.restoreFailedMessage', "We couldn't find an earlier purchase to restore."),
      );
    };
    try {
      const result = await restorePurchases();
      if (result.success) {
        useSubscriptionStore.getState().fetchSubscription();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        // Confirmed before leaving, not after: goBack() unmounts this screen and
        // an alert queued behind it would never be shown.
        Alert.alert(
          t('pricing.restoredTitle', 'Purchases restored'),
          t('pricing.restoredMessage', 'Your subscription is active again.'),
          [{ text: t('common.ok', 'OK'), onPress: () => navigation.goBack() }],
        );
      } else if (result.code === OWNED_BY_OTHER_ACCOUNT_CODE) {
        showOwnedByOtherAccount();
      } else {
        restoreFailed(result.message);
      }
    } catch (error) {
      console.warn('[PricingScreen] Restore failed:', error);
      restoreFailed();
    } finally {
      setIsLoading(false);
    }
  }, [navigation, t, showOwnedByOtherAccount]);

  if (showTrialSheet) {
    return (
      <TrialOfferSheet
        offer={trialOffer(
          storePrices[getStoreProductId(TRIAL_OFFER_PLAN, TRIAL_OFFER_INTERVAL)],
          pricesLoaded,
          hasHeldPlan,
        )}
        busy={isLoading}
        // The sheet sells yearly only, which is `billingInterval` until the full page changes it.
        onStart={() => handleChoose(TRIAL_OFFER_PLAN)}
        onOtherPlans={() => {
          Haptics.selectionAsync();
          setShowTrialSheet(false);
        }}
        onContinueFree={handleDismiss}
        onRestore={handleRestore}
        onOpenLegal={openLegal}
      />
    );
  }

  return (
    <ScreenBackground>
      <StatusBar barStyle={isLight ? 'dark-content' : 'light-content'} />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {/* Close button row — always visible at the top */}
        <View style={styles.closeBtnRow}>
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            style={[styles.closeBtn, { backgroundColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.2)' }]}
            onPress={handleDismiss}
            hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
            activeOpacity={0.6}
          >
            <Ionicons name="close" size={22} color={isLight ? '#222' : '#fff'} />
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          {...scrollProps}
        >
        {/* Contextual banner */}
        {contextText && (
          <Animated.View entering={FadeIn.duration(200)} style={[styles.contextBanner, { backgroundColor: isLight ? 'rgba(50,192,181,0.08)' : 'rgba(50,192,181,0.15)' }]}>
            <Ionicons name="lock-open-outline" size={16} color={colors.deepTurquoise} />
            <Text style={[styles.contextText, { color: colors.deepTurquoise }]}>{contextText}</Text>
          </Animated.View>
        )}

        {/* Plans v2 (1 Dec 2026): a quiet header, two monthly plans, the chosen one opens its list. */}
        <View style={[styles.v2, { width: cardWidth }]}>
          <Animated.Text entering={FadeInDown.duration(200)} style={[styles.v2Kick, { color: lux.gold }]}>
            {t('pricing.v2.kicker')}
          </Animated.Text>
          <Animated.Text entering={FadeInDown.delay(40).duration(200)} style={[styles.v2Title, { color: lux.ink }]}>
            {t('pricing.v2.title1')}
          </Animated.Text>
          <Animated.Text entering={FadeInDown.delay(60).duration(200)} style={[styles.v2Title, { color: lux.gold }]}>
            {t('pricing.v2.title2')}
          </Animated.Text>
          <Text style={[styles.v2Sub, { color: lux.muted }]}>{t('pricing.v2.sub')}</Text>
          {trainerSponsored ? (
            <Text testID="pricing-trainer-standard" style={[styles.v2Sub, { color: lux.gold, marginTop: 6 }]}>{t('pricing.v2.trainerStandard')}</Text>
          ) : null}

          {/* Free with Holo films (2 Dec 2026): a capped Free feature can open a little more. */}
          {ownPlan === 'free' && source === 'locked_feature' && isFilmFeature(sourceFeature) ? (
            <FilmUnlockCard feature={sourceFeature as string} onUnlocked={handleDismiss} autoPlay />
          ) : null}

          {plans.map((plan) => (
            <PlanRowV2
              key={plan.id}
              plan={plan}
              billingInterval={billingInterval}
              selected={selected === plan.id}
              onSelect={(id) => {
                Haptics.selectionAsync();
                setSelected(id);
              }}
              storePrice={priceFor(plan.id)}
              priceUnavailable={pricesLoaded && !priceFor(plan.id)}
              onRetryPrice={retryPrices}
            />
          ))}

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={isLoading}
            onPress={() => handleChoose(selected)}
            accessibilityRole="button"
            testID="pricing-v2-continue"
            style={[styles.v2Cta, { backgroundColor: selected === 'premium' ? '#D4B677' : lux.teal, opacity: isLoading ? 0.6 : 1 }]}
          >
            <Text style={[styles.v2CtaText, { color: selected === 'premium' ? '#16140F' : lux.dark ? '#062523' : '#FFFFFF' }]}>
              {t('pricing.v2.continue', { plan: t(`pricing.plans.${selected}.name`) })}
            </Text>
          </TouchableOpacity>
          <Text style={[styles.v2Fine, { color: lux.muted }]}>{t('pricing.v2.fine')}</Text>
        </View>

        {/* Expo Go and web have no StoreKit or Play Billing to answer, so the
            cards above hold their headline's place rather than quoting a price.
            Says so instead of leaving the dashes looking broken.

            `__DEV__` is false in any release build and the bundler drops the
            branch, so this cannot reach a store binary. The copy is
            deliberately untranslated for the same reason. */}
        {__DEV__ && !isNativePurchaseAvailable() && (
          <Text style={[styles.devNote, { color: colors.textTertiary }]}>
            Dev build: prices are shown on device. Expo Go and web have no store to quote.
          </Text>
        )}

        {/* Trust copy */}
        <View style={styles.trustSection}>
          <Text style={[styles.trustText, { color: colors.textTertiary }]}>
            {t('pricing.trust.changePlan')}
          </Text>
          <Text style={[styles.trustText, { color: colors.textTertiary }]}>
            {t('pricing.trust.aiRefresh')}
          </Text>
          {/* Auto-renew terms and the two links App Review looks for on a
              subscription page (Guideline 3.1.2). */}
          <Text style={[styles.trustText, { color: colors.textTertiary }]}>
            {t('pricing.autoRenewNotice')}
          </Text>
          <View style={styles.legalLinks}>
            <TouchableOpacity onPress={() => openLegal(LEGAL_URLS.termsOfService)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={[styles.legalLink, { color: colors.textTertiary }]}>
                {t('privacy.termsOfUse')}
              </Text>
            </TouchableOpacity>
            <Text style={[styles.trustText, { color: colors.textTertiary }]}>·</Text>
            <TouchableOpacity onPress={() => openLegal(LEGAL_URLS.privacyPolicy)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={[styles.legalLink, { color: colors.textTertiary }]}>
                {t('privacy.privacyPolicy')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Restore purchases */}
        <TouchableOpacity style={styles.restoreBtn} onPress={handleRestore} disabled={isLoading}>
          <Text style={[styles.restoreText, { color: colors.deepTurquoise }]}>
            {t('pricing.restorePurchases', 'Restore purchases')}
          </Text>
        </TouchableOpacity>

        {/* Free dismiss / Maybe later */}
        {(showFreeDismiss || showMaybeLater) && (
          <TouchableOpacity style={styles.dismissBtn} onPress={handleDismiss}>
            <Text style={[styles.dismissText, { color: colors.textTertiary }]}>
              {showFreeDismiss ? t('pricing.continueWithFree') : t('pricing.maybeLater')}
            </Text>
          </TouchableOpacity>
        )}

        <View style={{ height: spacing['3xl'] }} />
        </ScrollView>

        <ScrollArrows {...arrowProps} />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  v2: { alignSelf: 'center' },
  v2Kick: { fontSize: 11, letterSpacing: 3, fontWeight: '600', marginTop: 6 },
  v2Title: { fontSize: 32, fontWeight: '600', letterSpacing: -0.7, lineHeight: 36 },
  v2Sub: { fontSize: 14, marginTop: 8, marginBottom: 18 },
  v2Cta: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginTop: 22 },
  v2CtaText: { fontSize: 16, fontWeight: '600' },
  v2Fine: { fontSize: 11.5, textAlign: 'center', marginTop: 10 },
  safeArea: {
    flex: 1,
  },
  scroll: {
    marginTop: -CLOSE_ROW_HEIGHT,
  },
  scrollContent: {
    paddingTop: spacing.xl + CLOSE_ROW_HEIGHT,
    paddingBottom: 40,
    alignItems: 'center',
  },
  closeBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.xs,
    paddingBottom: 0,
    // The scroll view reaches up behind this row, so the button has to be drawn
    // and hit-tested on top of it.
    zIndex: 2,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.medium,
    marginBottom: spacing.lg,
    marginHorizontal: spacing.base,
  },
  contextText: {
    fontSize: 14,
    fontWeight: '600',
  },
  holoIcon: {
    marginBottom: spacing.base,
  },
  holoGlow: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...textStyles.h1,
    fontSize: 28,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  subtitle: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    paddingHorizontal: spacing['2xl'],
    marginBottom: spacing.xl,
  },
  toggleWrap: {
    marginBottom: spacing.xl,
  },
  plansColumn: {
    width: '100%',
    alignItems: 'center',
  },
  devNote: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  trustSection: {
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  trustText: {
    fontSize: 12,
    textAlign: 'center',
  },
  legalLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  legalLink: {
    fontSize: 12,
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  dismissBtn: {
    marginTop: spacing.xl,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  dismissText: {
    fontSize: 14,
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
  restoreBtn: {
    marginTop: spacing.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  restoreText: {
    fontSize: 14,
    fontWeight: '600',
  },
});

export default PricingScreen;
