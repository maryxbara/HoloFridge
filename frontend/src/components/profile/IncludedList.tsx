/**
 * "INCLUDED IN PREMIUM" (reference `docs/mockups/profile/profile-tabs-02-plan.jpg`):
 * an eyebrow and one card of rows — Photo meals with a chevron (no allowance
 * count), Holo suggestions with a live switch, Activity · Apple Health with
 * "Connect" in turquoise until it is connected, Home Screen widgets, Smart
 * substitutions. Rows above the plan sit under "Above your plan" with a quiet
 * lock and "See plans". The model comes from `buildIncludedRows`.
 */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { GroupCard, GroupEyebrow, GroupRow } from '@/components/profile/ProfileGroup';
import type { PlanId } from '@/features/subscription/plans';
import { splitIncluded, type IncludedRow, type IncludedRowId } from '@/screens/profile/yourPlan';
import { TourAnchor } from '@/features/tour/TourAnchor';

interface Props {
  planId: PlanId;
  rows: readonly IncludedRow[];
  onToggle: (id: IncludedRowId, next: boolean) => void;
  onOpen: (id: IncludedRowId) => void;
  onSeePlans: (requiredPlan: PlanId) => void;
  /** Guided-tour target id; renders a TourAnchor over the list. */
  tourAnchorId?: string;
}

const HOLO_PNG = require('@/assets/holo/holo.png');

const ICONS: Record<IncludedRowId, keyof typeof Ionicons.glyphMap> = {
  photo_meals: 'camera-outline',
  holo_suggestions: 'sparkles-outline',
  activity: 'heart-outline',
  widgets: 'grid-outline',
  substitutions: 'swap-horizontal-outline',
};

export const IncludedList: React.FC<Props> = ({ planId, rows, onToggle, onOpen, onSeePlans, tourAnchorId }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { available, locked } = splitIncluded(rows);

  const renderRow = (row: IncludedRow, i: number) => {
    // Plain Holo picture in the icon box (Mariia, 9 Oct) — no hologram glow.
    const iconNode = row.id === 'holo_suggestions' ? <Image source={HOLO_PNG} style={styles.holo} resizeMode="contain" accessibilityIgnoresInvertColors /> : undefined;
    const label = row.id === 'activity' ? t('profileV2.included.activity_short') : t(row.labelKey);
    const common = { label, icon: ICONS[row.id], iconNode, first: i === 0, testID: `included-row-${row.id}` };
    if (row.kind === 'lock') {
      return <GroupRow key={row.id} {...common} control={<Ionicons name="lock-closed-outline" size={16} color={colors.textTertiary} />} onPress={() => onSeePlans(row.requiredPlan ?? 'premium')} />;
    }
    if (row.id === 'activity') {
      return (
        <GroupRow
          key={row.id}
          {...common}
          subtitle={row.value ? undefined : t('profileV2.included.activity_connect')}
          value={row.value ? t('profileV2.included.connected') : t('profileV2.included.connect')}
          valueColor={row.value ? colors.textTertiary : colors.deepTurquoise}
          control={row.value ? 'chevron' : 'none'}
          onPress={() => onToggle('activity', !row.value)}
        />
      );
    }
    if (row.kind === 'switch') {
      return <GroupRow key={row.id} {...common} switchValue={row.value} onSwitch={(next) => onToggle(row.id, next)} />;
    }
    return <GroupRow key={row.id} {...common} onPress={() => onOpen(row.id)} />;
  };

  return (
    <View testID="included-list">
      <GroupEyebrow label={t('profileV2.included.title', { plan: t(`subscription.planName.${planId}`) })} />
      <GroupCard>{available.map(renderRow)}</GroupCard>
      {locked.length > 0 ? (
        <>
          <GroupEyebrow label={t('profileV2.included.locked_title')} link={t('profileV2.plan.see_plans')} onLink={() => onSeePlans(locked[0].requiredPlan ?? 'premium')} testID="included-see-plans" />
          <GroupCard>{locked.map(renderRow)}</GroupCard>
        </>
      ) : null}
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  // Fits the 34pt GroupRow icon box like the 16pt Ionicons do, a touch larger so Holo reads.
  holo: { width: 26, height: 26 },
});
