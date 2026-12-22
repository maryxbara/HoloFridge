/**
 * The Home card for a plan a trainer has offered.
 *
 * Renders nothing at all when there is no offer, which is almost always — a client
 * gets a plan every few weeks, and a permanent empty slot on Home would cost more
 * than the card is worth. It also renders nothing while loading, so Home never
 * reflows a beat after it appears.
 *
 * Refetched on focus rather than kept in a store: the plan can be accepted from the
 * detail screen or from a notification tap, and coming back to a card offering
 * something already accepted would be worse than a short request.
 */

import { HOME_GAP } from '@/theme/spacing';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { borderRadius } from '@/theme/borderRadius';
import { useAuthStore } from '@/store/useAuthStore';
import { fetchPendingPlans, type PendingPlanSummary } from '@/services/trainerApi';

export const TrainerPlanCard: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const signedIn = useAuthStore((state) => Boolean(state.session));
  const [plans, setPlans] = useState<PendingPlanSummary[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) {
        setPlans([]);
        return;
      }
      let alive = true;
      (async () => {
        const next = await fetchPendingPlans();
        if (alive) setPlans(next);
      })();
      return () => {
        alive = false;
      };
    }, [signedIn]),
  );

  const plan = plans[0];
  const trainer = plan?.trainerName?.trim() || t('trainer.plan.yourTrainer');

  // 3 Dec 2026 (Mariia): no second "<name> · Sharing" row on Home — the
  // "Your trainer · LEGRAM" card already opens the chat. This card is only for a plan.
  if (!plan) return null;

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => (navigation as any).navigate('TrainerPlanDetail', { planId: plan.id })}
      accessibilityRole="button"
      accessibilityLabel={t('trainer.card.title', { trainer })}
      style={[
        styles.card,
        {
          backgroundColor: isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.06)',
          borderColor: isLight ? 'rgba(50, 192, 181, 0.28)' : 'rgba(50, 192, 181, 0.32)',
        },
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: isLight ? 'rgba(50, 192, 181, 0.14)' : 'rgba(50, 192, 181, 0.18)' },
        ]}
      >
        <Ionicons
          name={plan.planType === 'training' ? 'barbell-outline' : 'restaurant-outline'}
          size={20}
          color={colors.deepTurquoise}
        />
      </View>
      <View style={styles.body}>
        <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {t('trainer.card.title', { trainer })}
        </FitText>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
          {plan.title}
        </Text>
        <Text style={[styles.hint, { color: colors.deepTurquoise }]}>
          {plans.length > 1
            ? t('trainer.card.more', { count: plans.length - 1 })
            : t('trainer.card.review')}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    padding: spacing.base,
    marginBottom: HOME_GAP,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1 },
  title: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.semiBold,
  },
  subtitle: {
    fontSize: typography.fontSize.caption,
    lineHeight: typography.lineHeight.caption,
    marginTop: 2,
  },
  hint: {
    fontSize: typography.fontSize.micro,
    fontWeight: typography.fontWeight.semiBold,
    marginTop: spacing.xs,
  },
});
