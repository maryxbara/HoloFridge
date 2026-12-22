/**
 * The plan card (reference `docs/mockups/profile/profile-tabs-02-plan.jpg`):
 * "YOUR PLAN · Premium · Renews 23 August" with Manage on the right, three
 * small highlight chips of what the plan brings, a hairline, and a last line —
 * on Premium "Activity included · not connected", on the other plans the
 * household — with "All features ›" in turquoise.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { PlanId } from '@/features/subscription/plans';
import { planCardMeta, type PlanCardMetaInput } from '@/screens/profile/yourPlan';
import { TourAnchor } from '@/features/tour/TourAnchor';

interface Props extends PlanCardMetaInput {
  planId: PlanId;
  onManage: () => void;
  /** "All features ›"; the paywall / plan comparison. */
  onAllFeatures?: () => void;
  /** Health store connected (Premium footer line). */
  activityConnected?: boolean;
  /** Guided-tour target id; renders a TourAnchor over the card. */
  tourAnchorId?: string;
}

const HIGHLIGHTS: Record<PlanId, { icon: keyof typeof Ionicons.glyphMap; key: string }[]> = {
  free: [
    { icon: 'snow-outline', key: 'fridge' },
    { icon: 'restaurant-outline', key: 'recipes' },
    { icon: 'cart-outline', key: 'shopping' },
  ],
  standard: [
    { icon: 'flame-outline', key: 'kcal' },
    { icon: 'sparkles-outline', key: 'holo_ideas' },
    { icon: 'swap-horizontal-outline', key: 'swaps' },
  ],
  premium: [
    { icon: 'camera-outline', key: 'photo_meals' },
    { icon: 'sparkles-outline', key: 'holo_ideas' },
    { icon: 'swap-horizontal-outline', key: 'swaps' },
  ],
};

export const PlanCardV2: React.FC<Props> = ({ planId, onManage, onAllFeatures, activityConnected = false, renewsAt, familySeats, familyMembers, tourAnchorId }) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const light = colors.scheme === 'light';
  const meta = planCardMeta({ renewsAt, familySeats, familyMembers });
  const footer =
    planId === 'premium'
      ? t(activityConnected ? 'profileV2.plan.activity_connected' : 'profileV2.plan.activity_not_connected')
      : t('profileV2.plan.family_of', { count: meta.familyOf });
  // Who the plan is for is said once: on the footer below Premium, under the name on Premium.
  const sub = meta.renewsAt
    ? t('profileV2.plan.renews', { date: meta.renewsAt.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' }) })
    : planId === 'premium'
      ? t('profileV2.plan.family_of', { count: meta.familyOf })
      : null;

  return (
    // H1 (17 Nov): the plan card in soft gold, "Your plan", name, renewal, Manage.
    <View style={[styles.card, { backgroundColor: light ? 'rgba(255, 255, 255, 0.96)' : 'rgba(217, 192, 138, 0.06)', borderColor: light ? 'rgba(168, 136, 74, 0.4)' : 'rgba(217, 192, 138, 0.38)' }]} testID="plan-card-v2">
      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={[styles.eyebrow, { color: light ? '#A8884A' : '#D9C08A' }]}>{t('profileV2.plan.eyebrow')}</Text>
          <Text style={[styles.plan, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} testID="plan-card-v2-name">
            {t(`subscription.planName.${planId}`)}
          </Text>
          {sub ? (
            <Text style={[styles.meta, { color: colors.textTertiary }]} numberOfLines={1} testID="plan-card-v2-meta">
              {sub}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={onManage}
          style={[styles.manage, { borderColor: light ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.12)', backgroundColor: light ? 'transparent' : 'rgba(255, 255, 255, 0.06)' }]}
          accessibilityRole="button"
          testID="plan-card-v2-manage"
        >
          <Text style={[styles.manageText, { color: colors.text }]}>{t(planId === 'premium' ? 'profileV2.plan.manage' : 'profileV2.plan.see_plans')}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.chips} testID="plan-card-v2-chips">
        {HIGHLIGHTS[planId].map((h) => (
          <View key={h.key} style={styles.chip}>
            <Ionicons name={h.icon} size={13} color={colors.textTertiary} />
            <FitText style={[styles.chipText, { color: colors.textSecondary }]} numberOfLines={1}>
              {t(`profileV2.plan.highlights.${h.key}`)}
            </FitText>
          </View>
        ))}
      </View>

      <View style={[styles.footer, { borderTopColor: colors.divider }]}>
        <View style={styles.footerLeft}>
          <Ionicons name={planId === 'premium' ? 'heart-outline' : 'people-outline'} size={13} color={colors.textTertiary} />
          <Text style={[styles.footerText, { color: colors.textTertiary }]} numberOfLines={1} testID="plan-card-v2-footer">
            {footer}
          </Text>
        </View>
        {onAllFeatures ? (
          <TouchableOpacity onPress={onAllFeatures} accessibilityRole="link" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} testID="plan-card-v2-all-features">
            <Text style={[styles.link, { color: colors.deepTurquoise }]}>{t('profileV2.plan.all_features')} ›</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, padding: 18, marginBottom: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  text: { flex: 1, minWidth: 0 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2.5, textTransform: 'uppercase' },
  plan: { fontSize: 22, fontWeight: '600', marginTop: 6 },
  meta: { ...textStyles.caption, marginTop: 2 },
  manage: { paddingHorizontal: 16, height: 38, justifyContent: 'center', borderRadius: 999, borderWidth: 1, marginLeft: spacing.sm, alignSelf: 'center' },
  manageText: { ...textStyles.action },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.base, marginTop: spacing.base },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  chipText: { ...textStyles.caption },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, marginTop: spacing.base, paddingTop: spacing.md },
  footerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flex: 1, minWidth: 0 },
  footerText: { ...textStyles.caption, flexShrink: 1 },
  link: { ...textStyles.caption, fontWeight: '600', marginLeft: spacing.sm },
});
