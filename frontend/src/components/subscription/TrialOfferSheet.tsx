/**
 * TrialOfferSheet
 * The bottom sheet the first run ends on: one offer (Premium yearly), four
 * reasons, and the way out. PricingScreen renders it for the sources in
 * TRIAL_OFFER_SOURCES and owns every action behind it.
 */

import React from 'react';
import {
  View,
  Text,
  Image,
  Pressable,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/hooks/useTheme';
import { spacing, borderRadius } from '@/theme';
import { LEGAL_URLS } from '@/config/constants';
import type { TrialOffer } from '@/features/subscription/trialOffer';

const HOLO_CHEF = require('@/assets/holo/holo_chef.png');

const CHECK_KEYS = [
  'pricing.trialSheet.checks.fridgeRecipes',
  'pricing.trialSheet.checks.photoMeal',
  'pricing.trialSheet.checks.shoppingBudget',
  'pricing.trialSheet.checks.familyFridge',
] as const;

interface Props {
  offer: TrialOffer;
  /** A purchase or restore is running. */
  busy: boolean;
  onStart: () => void;
  /** "See all features" and "Other plans": the full plan page. */
  onOtherPlans: () => void;
  onContinueFree: () => void;
  onRestore: () => void;
  onOpenLegal: (url: string) => void;
}

export const TrialOfferSheet: React.FC<Props> = ({
  offer,
  busy,
  onStart,
  onOtherPlans,
  onContinueFree,
  onRestore,
  onOpenLegal,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const period = t('pricing.perYear');

  const headline = offer.kind === 'trial'
    ? offer.days
      ? t('pricing.trialSheet.headlineTrial', { count: offer.days })
      : t('pricing.trialSheet.headlineFreeTrial')
    : t('pricing.trialSheet.headline');
  // Apple 3.1.2(c): the billed amount is as prominent as the trial, so this
  // line takes the headline's style.
  const priceLine = offer.kind === 'trial'
    ? t('pricing.trialSheet.thenPrice', { price: offer.price, period })
    : offer.kind === 'billed'
      ? t('pricing.trialSheet.billedPrice', { price: offer.price, period })
      : null;
  const startLabel = offer.kind === 'trial'
    ? offer.days
      ? t('pricing.trialSheet.startTrial', { count: offer.days })
      : t('pricing.trialSheet.startFreeTrial')
    : offer.kind === 'billed'
      ? t('pricing.trialSheet.startBilled', { price: offer.price, period })
      : null;
  const canStart = startLabel !== null && !busy;

  return (
    <View style={styles.root}>
      <Animated.View entering={FadeIn.duration(200)} style={[StyleSheet.absoluteFill, styles.overlay]}>
        <Pressable
          testID="trial-sheet-backdrop"
          style={StyleSheet.absoluteFill}
          onPress={onContinueFree}
          accessibilityRole="button"
          accessibilityLabel={t('pricing.continueWithFree')}
        />
      </Animated.View>

      <Animated.View
        entering={FadeInDown.duration(250)}
        style={[styles.sheet, { backgroundColor: colors.background }]}
      >
        <SafeAreaView edges={['bottom']} style={styles.sheetInner}>
          <View style={styles.handle} />

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} bounces={false} showsVerticalScrollIndicator={false}>
            <Image source={HOLO_CHEF} style={styles.holo} resizeMode="contain" />

            <Text testID="trial-sheet-headline" style={[styles.headline, { color: colors.text }]}>
              {headline}
            </Text>
            {priceLine ? (
              <Text testID="trial-sheet-price" style={[styles.headline, { color: colors.text }]}>
                {priceLine}
              </Text>
            ) : (
              <View testID="trial-sheet-price-pending" style={styles.pendingRow}>
                {offer.kind === 'loading' ? <ActivityIndicator size="small" color={colors.textTertiary} /> : null}
                <Text style={[styles.pendingText, { color: colors.textTertiary }]}>
                  {offer.kind === 'loading'
                    ? t('pricing.trialSheet.priceLoading')
                    : t('pricing.trialSheet.priceUnavailable')}
                </Text>
              </View>
            )}

            <View style={styles.checks}>
              {CHECK_KEYS.map((key) => (
                <View key={key} style={styles.checkRow}>
                  <Ionicons name="checkmark" size={18} color={colors.text} />
                  <Text style={[styles.checkText, { color: colors.text }]}>{t(key)}</Text>
                </View>
              ))}
            </View>

            <TouchableOpacity
              testID="trial-sheet-see-all"
              style={styles.seeAll}
              onPress={onOtherPlans}
              accessibilityRole="button"
            >
              <Text style={[styles.seeAllText, { color: colors.textSecondary }]}>
                {t('pricing.trialSheet.seeAll')}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
            </TouchableOpacity>

            {/* Auto-renew terms and the two links App Review looks for on a
                subscription page (Guideline 3.1.2), as on the full page. */}
            <View style={styles.legal}>
              <Text style={[styles.legalText, { color: colors.textTertiary }]}>
                {t('pricing.autoRenewNotice')}
              </Text>
              <View style={styles.legalLinks}>
                <TouchableOpacity onPress={() => onOpenLegal(LEGAL_URLS.termsOfService)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={[styles.legalLink, { color: colors.textTertiary }]}>{t('privacy.termsOfUse')}</Text>
                </TouchableOpacity>
                <Text style={[styles.legalText, { color: colors.textTertiary }]}>·</Text>
                <TouchableOpacity onPress={() => onOpenLegal(LEGAL_URLS.privacyPolicy)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={[styles.legalLink, { color: colors.textTertiary }]}>{t('privacy.privacyPolicy')}</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity testID="trial-sheet-restore" onPress={onRestore} disabled={busy} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={[styles.legalLink, { color: colors.textTertiary }]}>{t('pricing.restorePurchases')}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            {/* Nothing to buy without the store's price: the note above says so
                and the two ways on below stay. */}
            {offer.kind !== 'unavailable' ? (
              <TouchableOpacity
                testID="trial-sheet-start"
                style={[styles.primary, { backgroundColor: colors.deepTurquoise, opacity: canStart ? 1 : 0.5 }]}
                onPress={onStart}
                disabled={!canStart}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canStart, busy }}
              >
                {busy || startLabel === null ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.primaryText}>{startLabel}</Text>
                )}
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity testID="trial-sheet-other-plans" style={styles.secondary} onPress={onOtherPlans}>
              <Text style={[styles.secondaryText, { color: colors.textSecondary }]}>
                {t('pricing.trialSheet.otherPlans')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity testID="trial-sheet-continue-free" style={styles.secondary} onPress={onContinueFree}>
              <Text style={[styles.secondaryText, styles.underline, { color: colors.textTertiary }]}>
                {t('pricing.continueWithFree')}
              </Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  overlay: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
  },
  sheetInner: {
    flexShrink: 1,
    paddingTop: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(128,128,128,0.4)',
    marginBottom: spacing.base,
  },
  body: {
    flexShrink: 1,
  },
  bodyContent: {
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
  },
  holo: {
    width: 56,
    height: 56,
    marginBottom: spacing.md,
  },
  headline: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
    textAlign: 'center',
  },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 28,
  },
  pendingText: {
    fontSize: 14,
    textAlign: 'center',
    flexShrink: 1,
  },
  checks: {
    alignSelf: 'stretch',
    marginTop: spacing.xl,
    gap: spacing.md,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  checkText: {
    fontSize: 15,
    lineHeight: 20,
    flex: 1,
  },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: spacing.base,
    minHeight: 32,
  },
  seeAllText: {
    fontSize: 14,
    fontWeight: '600',
  },
  legal: {
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.base,
    marginBottom: spacing.base,
  },
  legalText: {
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
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  primary: {
    borderRadius: borderRadius.large,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  primaryText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  secondary: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: '500',
  },
  underline: {
    textDecorationLine: 'underline',
  },
});

export default TrialOfferSheet;
