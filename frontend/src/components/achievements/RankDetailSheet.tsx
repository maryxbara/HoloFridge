/**
 * The rank sheet (reference `docs/mockups/files/ach-06-rank-detail.jpg`):
 * "NEXT RANK · LEVEL 8", the name, its one sentence, Holo now against Holo
 * then (the accessory names under each), chips for what the rank opens, the XP
 * line to it and "about 5 weeks at your pace". For a rank already reached it
 * reads "YOUR RANK" / "REACHED" instead.
 */

import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { HoloAvatar } from '@/components/achievements/HoloAvatar';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { ASSETS_READY, RANK_RING, rankForLevel, xpForLevel, type LevelProgress, type Rank } from '@/achievements/catalog';
import { promisesRecipe } from '@/achievements/rankRecipes';

export interface RankDetailSheetProps {
  rank: Rank | null;
  progress: LevelProgress;
  /** Weeks to this rank at the current pace; null when unknown. */
  weeksAtPace: number | null;
  onClose: () => void;
}

export const RankDetailSheet: React.FC<RankDetailSheetProps> = ({ rank, progress, weeksAtPace, onClose }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  if (!rank) return null;
  const current = rankForLevel(progress.level);
  const state = progress.level > rank.to ? 'passed' : progress.level >= rank.from ? 'current' : 'ahead';
  const at = xpForLevel(rank.from);
  const share = state === 'ahead' ? Math.max(0, Math.min(1, progress.totalXp / at)) : 1;
  const eyebrow =
    state === 'ahead'
      ? t('achievementsV2.rank_sheet.next', { level: rank.from })
      : state === 'current'
      ? t('achievementsV2.rank_sheet.yours', { level: progress.level })
      : t('achievementsV2.rank_sheet.reached');
  // App icons and the Maître card are assets not drawn yet: until ASSETS_READY only the recipe unlock is promised,
  // and that one only once a recipe is kept for the rank.
  const unlocks = rank.unlocks
    .filter((u) => (u === 'holo_recipe' ? promisesRecipe(rank) : ASSETS_READY))
    .map((u) => (u === 'app_icon' ? t('achievementsV2.rank_sheet.unlock_app_icon', { rank: t(`achievementsV2.ranks.${rank.key}.name`) }) : t(`achievementsV2.rank_sheet.unlock_${u}`)));

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityLabel={t('common.close')} />
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]} testID="rank-sheet">
          <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} testID="rank-sheet-eyebrow">
            {eyebrow}
          </Text>
          <Text style={[styles.title, { color: colors.text }]} testID="rank-sheet-title">
            {t(`achievementsV2.ranks.${rank.key}.name`)}
          </Text>
          <Text style={[styles.sentence, { color: colors.textTertiary }]}>{t(`achievementsV2.ranks.${rank.key}.sentence`)}</Text>

          <View style={styles.compare}>
            <View style={styles.side}>
              <HoloAvatar size={84} ringColor={RANK_RING[current.accessory]} rank={current.key} glow />
              <FitText style={[styles.sideLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                {ASSETS_READY ? t('achievementsV2.rank_sheet.now', { accessory: t(`achievementsV2.accessory.${current.accessory}`) }) : t(`achievementsV2.ranks.${current.key}.name`)}
              </FitText>
            </View>
            {rank.key !== current.key ? (
              <>
                <Ionicons name="arrow-forward" size={18} color={colors.textTertiary} style={styles.arrow} />
                <View style={styles.side}>
                  <HoloAvatar size={84} ringColor={RANK_RING[rank.accessory]} rank={rank.key} dim={state === 'ahead'} />
                  <FitText style={[styles.sideLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                    {ASSETS_READY ? t(`achievementsV2.accessory.${rank.accessory}`) : t(`achievementsV2.ranks.${rank.key}.name`)}
                  </FitText>
                </View>
              </>
            ) : null}
          </View>

          {unlocks.length > 0 ? (
            <View style={styles.chips}>
              {unlocks.map((u) => (
                <View key={u} style={[styles.chip, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}>
                  <Text style={[styles.chipText, { color: colors.text }]} numberOfLines={1}>
                    + {u}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.xpRow}>
            <Text style={[styles.xp, { color: colors.textTertiary }]} testID="rank-sheet-xp">
              {state === 'ahead' ? t('achievementsV2.rank_sheet.xp', { have: progress.totalXp, need: at }) : t('achievementsV2.level.total_xp', { xp: progress.totalXp })}
            </Text>
            {state === 'ahead' && weeksAtPace ? (
              <FitText style={[styles.pace, { color: colors.textTertiary }]} numberOfLines={1}>
                {t('achievementsV2.rank_sheet.weeks', { count: weeksAtPace })}
              </FitText>
            ) : null}
          </View>
          <View style={[styles.bar, { backgroundColor: colors.divider }]}>
            <View style={[styles.fill, { width: `${Math.round(share * 100)}%`, backgroundColor: colors.deepTurquoise }]} />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: { borderTopLeftRadius: borderRadius.large, borderTopRightRadius: borderRadius.large, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing['2xl'], alignItems: 'center' },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: borderRadius.round, opacity: 0.4, marginBottom: spacing.lg },
  eyebrow: { ...textStyles.micro, fontWeight: '700', letterSpacing: 3, textTransform: 'uppercase' },
  title: { ...textStyles.h1, fontWeight: '700', marginTop: spacing.xs },
  sentence: { ...textStyles.body, textAlign: 'center', marginTop: spacing.xs },
  compare: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: spacing.xl },
  side: { alignItems: 'center', width: 120 },
  sideLabel: { ...textStyles.caption, marginTop: spacing.sm },
  arrow: { marginHorizontal: spacing.sm, marginBottom: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.lg },
  chip: { paddingHorizontal: spacing.base, paddingVertical: spacing.sm, borderRadius: borderRadius.round, borderWidth: StyleSheet.hairlineWidth },
  chipText: { ...textStyles.action },
  xpRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: spacing.xl },
  xp: { ...textStyles.caption },
  pace: { ...textStyles.caption, marginLeft: spacing.sm },
  bar: { alignSelf: 'stretch', height: 4, borderRadius: borderRadius.round, overflow: 'hidden', marginTop: spacing.sm },
  fill: { height: '100%', borderRadius: borderRadius.round },
});
