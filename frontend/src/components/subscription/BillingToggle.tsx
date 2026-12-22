/**
 * BillingToggle
 * Yearly / Monthly segmented control with a "save up to" badge on yearly,
 * whose percentage comes from the store's own prices.
 */

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { spacing, borderRadius } from '@/theme';
import type { BillingInterval } from '@/features/subscription/plans';

interface Props {
  value: BillingInterval;
  onChange: (interval: BillingInterval) => void;
  /**
   * What yearly billing saves against monthly, as a whole percent taken from
   * the store's own prices. Null or absent hides the badge: it is a claim about
   * money, and without the store's numbers there is nothing to base it on.
   */
  savingsPercent?: number | null;
}

export const BillingToggle: React.FC<Props> = React.memo(({ value, onChange, savingsPercent }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const handlePress = (interval: BillingInterval) => {
    if (interval !== value) {
      Haptics.selectionAsync();
      onChange(interval);
    }
  };

  const activeColor = colors.deepTurquoise;
  const activeBg = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.2)';
  const inactiveBg = 'transparent';
  const trackBg = isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)';

  return (
    <View style={styles.wrapper}>
      <View style={[styles.track, { backgroundColor: trackBg, borderRadius: borderRadius.large }]}>
        <TouchableOpacity
          style={[
            styles.segment,
            { backgroundColor: value === 'yearly' ? activeBg : inactiveBg, borderRadius: borderRadius.large - 2 },
          ]}
          onPress={() => handlePress('yearly')}
          activeOpacity={0.7}
        >
          <Text style={[styles.label, { color: value === 'yearly' ? activeColor : colors.textTertiary }]}>
            {t('pricing.billing.yearly')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segment,
            { backgroundColor: value === 'monthly' ? activeBg : inactiveBg, borderRadius: borderRadius.large - 2 },
          ]}
          onPress={() => handlePress('monthly')}
          activeOpacity={0.7}
        >
          <Text style={[styles.label, { color: value === 'monthly' ? activeColor : colors.textTertiary }]}>
            {t('pricing.billing.monthly')}
          </Text>
        </TouchableOpacity>
      </View>

      {value === 'yearly' && savingsPercent != null && (
        <Animated.View
          entering={FadeIn.duration(300)}
          style={[styles.badge, { backgroundColor: activeColor }]}
        >
          <Text style={styles.badgeText}>
            {t('pricing.billing.bestValue', { percent: savingsPercent })}
          </Text>
        </Animated.View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  track: {
    flexDirection: 'row',
    padding: 3,
  },
  segment: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 120,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
  },
  badge: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 12,
  },
  badgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
});
