/**
 * PlanCard
 * Individual plan card for the Pricing screen.
 * Premium is highlighted with turquoise glow.
 */

import { FREE_TRIAL } from '@/features/subscription/trialOffer';
import React from 'react';
import { View, Text, TouchableOpacity, Pressable, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { spacing, borderRadius, textStyles } from '@/theme';
import {
  type PlanId,
  type BillingInterval,
  type PlanDisplayInfo,
} from '@/features/subscription/plans';
import type { StorePrice } from '@/services/purchaseService';

const WEEKS_PER_YEAR = 52;

/**
 * Holds the headline's place until the store answers. Deliberately not a price:
 * anything numeric here would be ours rather than the store's, and a storefront
 * billing in dollars must never be shown a figure in euros while it waits.
 */
const PRICE_PLACEHOLDER = '—';

/**
 * The store's charge expressed per week, in the currency the store quoted.
 * Empty when the store gave no number, or when the runtime cannot format that
 * currency, so the note is left off rather than inventing a figure.
 */
function weeklyFromStore(price: StorePrice, billingInterval: BillingInterval): string {
  if (price.amount === null || !price.currency) return '';
  const perYear = billingInterval === 'yearly' ? price.amount : price.amount * 12;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: price.currency,
    }).format(perYear / WEEKS_PER_YEAR);
  } catch {
    return '';
  }
}

interface Props {
  plan: PlanDisplayInfo;
  billingInterval: BillingInterval;
  onChoose: (planId: PlanId) => void;
  index: number;
  isActive?: boolean;
  /**
   * What the store charges for one period of this plan, e.g. "€9,99" plus the
   * amount and currency behind it. Undefined until the store answers, and
   * off-device it never does — the card then holds the headline's place and
   * shows no weekly note, rather than quoting a price of our own.
   */
  storePrice?: StorePrice;
  /** The store answered (or failed) without this plan's price: say so and offer a retry, never a bare dash. */
  priceUnavailable?: boolean;
  onRetryPrice?: () => void;
}

export const PlanCard: React.FC<Props> = React.memo(({
  plan,
  billingInterval,
  onChoose,
  index,
  isActive = false,
  storePrice,
  priceUnavailable = false,
  onRetryPrice,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  // Apple Guideline 3.1.2(c): the billed amount must be the most prominent
  // price. The weekly figure is subordinate.
  //
  // The headline is the store's own quote for the real billing period, and only
  // that. Nothing here reconstructs a price from a local table.
  const hasStorePrice = !!storePrice;
  // Nothing to buy without the store's price, as on the trial sheet.
  const showUnavailable = !storePrice && priceUnavailable;
  const priceLabel = storePrice ? storePrice.display : PRICE_PLACEHOLDER;
  const periodLabel = billingInterval === 'yearly' ? t('pricing.perYear') : t('pricing.perMonth');

  // The same charge per week, divided from the store's own amount so it is in
  // the money the user will be billed. Absent when there is nothing to divide.
  const storeWeekly = storePrice ? weeklyFromStore(storePrice, billingInterval) : '';
  const weeklyLabel = storeWeekly ? t('pricing.approxPerWeek', { price: storeWeekly }) : '';
  // No free trial for now (17 Nov 2026): no trial line on any plan.
  const intro = FREE_TRIAL.enabled ? storePrice?.introOffer ?? null : null;
  // A free trial of unknown length says nothing: "€0,00 first" would misstate it.
  const trialLabel = !intro
    ? ''
    : intro.kind === 'free_trial'
      ? intro.days
        ? t('paywall.trial', { count: intro.days, price: priceLabel, period: periodLabel })
        : ''
      : intro.display
        ? t('paywall.intro_price', { intro: intro.display, price: priceLabel, period: periodLabel })
        : '';

  const cardBg = isLight
    ? 'rgba(255, 255, 255, 0.85)'
    : 'rgba(255, 255, 255, 0.08)';
  const cardBorder = colors.deepTurquoise;

  const handleChoose = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onChoose(plan.id);
  };

  return (
    <View style={styles.cardOuter}>
      {/* Holo-style glow behind the card */}
      <View style={[
        styles.glowLayer,
        {
          backgroundColor: isActive
            ? (isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.08)')
            : (isLight ? 'rgba(50, 192, 181, 0.05)' : 'rgba(50, 192, 181, 0.03)'),
          borderRadius: borderRadius.extraLarge + 8,
        },
      ]} />
      <Animated.View
        entering={FadeInDown.delay(index * 40).duration(200)}
        style={[
          styles.card,
          {
            backgroundColor: cardBg,
            borderColor: cardBorder,
            borderWidth: 2,
            borderRadius: borderRadius.extraLarge,
          },
          // iOS only: soft/colored shadows. On Android `elevation` renders these
          // as a hard neon rectangle, so we rely on the glowLayer + border instead
          // to match the iOS look.
          isActive && Platform.OS === 'ios' && (isLight
            ? {
                shadowColor: '#32C0B5',
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: 0.25,
                shadowRadius: 20,
              }
            : {
                shadowColor: '#A6F5E8',
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: 0.25,
                shadowRadius: 24,
              }),
          !isActive && Platform.OS === 'ios' && (isLight
            ? {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.04,
                shadowRadius: 8,
              }
            : {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.4,
                shadowRadius: 8,
              }),
        ]}
      >
      {plan.highlighted && (
        <View style={[styles.pill, { backgroundColor: colors.deepTurquoise }]}>
          <Text style={styles.pillText}>{t('pricing.bestChoice')}</Text>
        </View>
      )}

      <Text style={[styles.planName, { color: colors.text }]}>
        {t(plan.nameKey)}
      </Text>

      <Text style={[styles.subtitle, { color: colors.textTertiary }]}>
        {t(plan.subtitleKey)}
      </Text>

      {showUnavailable ? (
        <View testID={`plan-card-${plan.id}-price-unavailable`}>
          <Text style={[styles.weeklyNote, { color: colors.textTertiary }]}>{t('pricing.trialSheet.priceUnavailable')}</Text>
          <TouchableOpacity onPress={onRetryPrice} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} testID={`plan-card-${plan.id}-price-retry`}>
            <Text style={[styles.weeklyNote, { color: colors.deepTurquoise }]}>{t('common.retry')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <Pressable style={styles.priceRow} onPress={handleChoose} accessibilityRole="button" testID={`plan-card-${plan.id}-price`}>
          <Text style={[styles.price, { color: hasStorePrice ? colors.text : colors.textTertiary }]}>{priceLabel}</Text>
          <Text style={[styles.period, { color: colors.textTertiary }]}>{periodLabel}</Text>
        </Pressable>
      )}
      {weeklyLabel ? (
        <Text style={[styles.weeklyNote, { color: colors.textTertiary }]}>{weeklyLabel}</Text>
      ) : null}
      {/* B5.11: the trial line appears only when the store reports an offer this
          account is eligible for. A free trial leads with its length; the
          billed amount above stays the largest text (3.1.2(c)), and the whole
          sentence is what a screen reader hears. */}
      {trialLabel && intro?.kind === 'free_trial' && intro.days ? (
        <Pressable
          accessible
          accessibilityLabel={trialLabel}
          accessibilityRole="button"
          onPress={handleChoose}
          style={[styles.trial, { borderColor: colors.divider }]}
          testID={`plan-card-${plan.id}-trial`}
        >
          <Text style={[styles.trialHead, { color: colors.deepTurquoise }]}>
            {t('paywall.trial_head', { count: intro.days })}
          </Text>
          <Text style={[styles.trialThen, { color: colors.textTertiary }]}>
            {t('paywall.trial_then', { price: priceLabel, period: periodLabel })}
          </Text>
        </Pressable>
      ) : trialLabel ? (
        <Text style={[styles.weeklyNote, { color: colors.textSecondary }]} onPress={handleChoose} accessibilityRole="button" testID={`plan-card-${plan.id}-trial`}>{trialLabel}</Text>
      ) : null}

      <View style={styles.bullets}>
        {plan.bulletKeys.map((key, i) => (
          <View key={i} style={styles.bulletRow}>
            <Ionicons name="checkmark-circle" size={18} color={colors.deepTurquoise} />
            <Text style={[styles.bulletText, { color: colors.text }]}>{t(key)}</Text>
          </View>
        ))}
      </View>

      <TouchableOpacity
        style={[
          styles.cta,
          {
            backgroundColor: isActive ? colors.deepTurquoise : isLight ? 'rgba(50,192,181,0.1)' : 'rgba(50,192,181,0.2)',
            borderRadius: borderRadius.large,
          },
        ]}
        onPress={handleChoose}
        disabled={showUnavailable}
        accessibilityRole="button"
        accessibilityState={{ disabled: showUnavailable }}
        activeOpacity={0.7}
        testID={`plan-card-${plan.id}-choose`}
      >
        <Text style={[styles.ctaText, { color: isActive ? '#fff' : colors.deepTurquoise }]}>
          {t(plan.ctaKey)}
        </Text>
      </TouchableOpacity>
    </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  cardOuter: {
    width: '100%',
    position: 'relative',
  },
  glowLayer: {
    position: 'absolute',
    top: -6,
    left: -6,
    right: -6,
    bottom: -6,
  },
  card: {
    padding: spacing.xl,
    width: '100%',
    overflow: 'visible',
  },
  pill: {
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 12,
    marginBottom: spacing.md,
  },
  pillText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  planName: {
    ...textStyles.h2,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  price: {
    fontSize: 32,
    fontWeight: '800',
  },
  period: {
    fontSize: 14,
    fontWeight: '500',
  },
  weeklyNote: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  trial: {
    alignItems: 'center',
    marginTop: spacing.xs,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  trialHead: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  trialThen: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 2,
  },
  bullets: {
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  bulletText: {
    fontSize: 14,
    flex: 1,
    lineHeight: 20,
  },
  cta: {
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontSize: 16,
    fontWeight: '700',
  },
});
