/**
 * The kitchen brigade (reference `docs/mockups/files/ach-06-rank-detail.jpg`):
 * one card, six rows — a check in a turquoise ring for ranks passed, the
 * current level in a solid turquoise disc on a highlighted row, the first
 * level of each rank ahead in a dashed grey ring; Holo as he is at that rank
 * (12 Oct renders) beside the name, "Level 5–7 · cooks from what's there", and
 * what changes on Holo on the right. Tapping a row opens the rank sheet.
 */

import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { ASSETS_READY, RANKS, type Rank } from '@/achievements/catalog';
import { promisesRecipe } from '@/achievements/rankRecipes';
import { RANK_HOLO } from '@/achievements/rankArt';

export interface RanksListProps {
  level: number;
  onRank: (rank: Rank) => void;
}

export const RanksList: React.FC<RanksListProps> = ({ level, onRank }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const nextRank = RANKS.find((r) => level < r.from)?.key;
  return (
    <View style={[styles.card, { backgroundColor: light ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.06)', borderColor: light ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.1)' }]} testID="ranks-list">
      {RANKS.map((rank, i) => {
        const state = level > rank.to ? 'passed' : level >= rank.from ? 'current' : 'ahead';
        const levels = rank.from === rank.to ? t('achievementsV2.ranks_screen.level_single', { level: rank.from }) : t('achievementsV2.ranks_screen.level_range', { from: rank.from, to: rank.to });
        const circle =
          state === 'passed'
            ? { borderColor: colors.deepTurquoise, borderWidth: 1.5 }
            : state === 'current'
            ? { backgroundColor: colors.deepTurquoise }
            : { borderColor: colors.textTertiary, borderWidth: 1, borderStyle: 'dashed' as const };
        return (
          <TouchableOpacity
            key={rank.key}
            onPress={() => onRank(rank)}
            activeOpacity={0.8}
            accessibilityRole="button"
            style={[
              styles.row,
              i > 0 && state !== 'current' ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider } : null,
              state === 'current' ? { backgroundColor: light ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.1)', borderColor: light ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.45)', borderWidth: 1, borderRadius: borderRadius.medium, marginHorizontal: -spacing.sm, paddingHorizontal: spacing.sm } : null,
            ]}
            testID={`ranks-list-${rank.key}-${state}`}
          >
            <View style={[styles.circle, circle]}>
              {state === 'passed' ? (
                <Ionicons name="checkmark" size={16} color={colors.deepTurquoise} />
              ) : (
                <Text style={[styles.circleText, { color: state === 'current' ? colors.luxuryBlack : colors.textTertiary }]}>{state === 'current' ? level : rank.from}</Text>
              )}
            </View>
            <Image source={RANK_HOLO[rank.key]} style={[styles.holo, state === 'ahead' ? styles.holoAhead : null]} resizeMode="contain" accessibilityIgnoresInvertColors testID={`ranks-list-${rank.key}-holo`} />
            <View style={styles.text}>
              <FitText style={[styles.name, { color: state === 'ahead' ? colors.textTertiary : colors.text }]} numberOfLines={1}>
                {t(`achievementsV2.ranks.${rank.key}.name`)}
              </FitText>
              <FitText style={[styles.meta, { color: colors.textTertiary }]} numberOfLines={2}>
                {ASSETS_READY ? `${levels} · ${t(`achievementsV2.ranks.${rank.key}.short`)}` : levels}
              </FitText>
            </View>
            {/* Accessory art is not drawn yet: until ASSETS_READY only the next rank names its recipe unlock. */}
            {ASSETS_READY ? (
              <FitText style={[styles.accessory, { color: state === 'ahead' ? colors.textTertiary : colors.deepTurquoise }]} numberOfLines={1}>
                {t(`achievementsV2.accessory.${rank.accessory}`)}
              </FitText>
            ) : rank.key === nextRank && promisesRecipe(rank) ? (
              <FitText style={[styles.accessory, { color: state === 'ahead' ? colors.textTertiary : colors.deepTurquoise }]} numberOfLines={1} testID={`ranks-list-${rank.key}-unlock`}>
                {t('achievementsV2.rank_sheet.unlock_holo_recipe')}
              </FitText>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: borderRadius.large, borderWidth: 1, paddingHorizontal: spacing.base, paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  circle: { width: 32, height: 32, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  circleText: { ...textStyles.caption, fontWeight: '700' },
  holo: { width: 36, height: 44, marginRight: spacing.sm },
  holoAhead: { opacity: 0.55 },
  text: { flex: 1, minWidth: 0 },
  name: { ...textStyles.cardTitle, fontSize: 16 },
  meta: { ...textStyles.caption, marginTop: 2 },
  accessory: { ...textStyles.caption, fontWeight: '500', marginLeft: spacing.sm, maxWidth: 110, textAlign: 'right' },
});
