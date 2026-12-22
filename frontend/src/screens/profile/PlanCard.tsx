/**
 * Plan card (S11, B5.10 group 1): plan name; "€X food saved", "N meals logged",
 * "N days in rhythm"; "Manage plan". Food saved is the number Profile already
 * computes; the other two come from `GET /api/profile/plan-stats` (counts only,
 * no nutrition values). Styles are copies of the existing plan block in
 * ProfileScreen so the card reads as the same surface.
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/useAuthStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { isPaidPlan } from '@/features/subscription/plans';
import { apiClient } from '@/services/api';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { spacing, textStyles } from '@/theme';
import { SectionCard } from './ProfileRows';

interface PlanStats {
  meals_logged: number;
  days_in_rhythm: number;
}

export async function fetchPlanStats(): Promise<PlanStats | null> {
  const token = useAuthStore.getState().session?.access_token;
  if (!token) return null;
  const tz = -new Date().getTimezoneOffset();
  const res = await apiClient.get<PlanStats>(`/api/profile/plan-stats?tz=${tz}`, token, false);
  return res.success && res.data ? res.data : null;
}

interface Props {
  /** Already formatted in the user's currency by ProfileScreen. */
  foodSaved: string;
}

export const PlanCard: React.FC<Props> = ({ foodSaved }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const isLight = colors.scheme === 'light';
  const isFocused = useSafeIsFocused();
  const planId = useSubscriptionStore((s) => s.planId);
  const [stats, setStats] = useState<PlanStats | null>(null);

  useEffect(() => {
    if (!isFocused) return;
    let cancelled = false;
    fetchPlanStats()
      .then((s) => {
        if (!cancelled && s) setStats(s);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isFocused]);

  const dash = '—';
  return (
    <SectionCard title={t('subscription.currentPlan')}>
      <View
        style={[
          styles.premiumCard,
          {
            backgroundColor: isLight ? 'rgba(50, 192, 181, 0.06)' : 'rgba(50, 192, 181, 0.12)',
            borderColor: isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(50, 192, 181, 0.25)',
          },
        ]}
      >
        <View style={styles.premiumHeader}>
          <HoloHologram size={40} intensity={0.8} interactive={false} animationState="idle" />
          <View style={{ flex: 1, marginLeft: spacing.base }}>
            <Text style={[styles.premiumTitle, { color: colors.text }]}>{t(`subscription.planName.${planId}`)}</Text>
            <Text style={[styles.premiumDescription, { color: colors.textSecondary }]}>
              {isPaidPlan(planId) ? t('subscription.activePlan') : t('subscription.freePlanDesc')}
            </Text>
          </View>
        </View>
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: colors.deepTurquoise }]}>{foodSaved}</Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('profile.planCard.food_saved')}</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.divider }]} />
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: colors.deepTurquoise }]}>{stats ? String(stats.meals_logged) : dash}</Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('profile.planCard.meals_logged')}</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.divider }]} />
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: colors.deepTurquoise }]}>{stats ? String(stats.days_in_rhythm) : dash}</Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('profile.planCard.days_in_rhythm')}</Text>
          </View>
        </View>
        <View style={{ alignItems: 'center', marginTop: spacing.sm }}>
          <Button
            title={planId === 'premium' ? t('subscription.managePlan') : t('subscription.upgrade')}
            onPress={() => navigation.navigate('Pricing', { source: 'profile' })}
            variant={planId === 'premium' ? 'secondary' : 'primary'}
            size="medium"
            style={{ minWidth: 160 }}
          />
        </View>
      </View>
    </SectionCard>
  );
};

const styles = StyleSheet.create({
  premiumCard: {
    padding: spacing.lg,
    borderRadius: 20,
    borderWidth: 1,
  },
  premiumHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  premiumTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: spacing.xs / 2,
  },
  premiumDescription: {
    ...textStyles.body,
    fontSize: 13,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 40,
    opacity: 0.3,
  },
  statValue: {
    ...textStyles.h3,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  statLabel: {
    ...textStyles.caption,
    fontSize: 10.5,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    marginTop: spacing.xs / 2,
    fontWeight: '500',
    textAlign: 'center',
  },
});
