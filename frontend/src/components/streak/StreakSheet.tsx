/**
 * The streak sheet, opened from the flame by the greeting (reference
 * `docs/mockups/streak-holo-recipe/streak-02-flame-sheet.jpg`): days in a row,
 * this week Monday to Sunday, the road to the next kept recipe and the recipes
 * unlocked so far. Read-only; rows open the recipe page or Holo's recipes.
 */

import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { FlameCircle } from '@/components/streak/StreakFlame';
import { StreakRecipeRow } from '@/components/streak/StreakRecipeRow';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { useFlameColors } from '@/streak/palette';
import { rewardFor, rewardRecipeId } from '@/streak/rewards';
import { useStreakRecipes } from '@/streak/useStreakRecipes';
import { milestoneTrack, nextLockedReward, weekRow } from '@/streak/view';

/** Unlocked rows shown in the sheet; the rest are on Holo's recipes. */
export const SHEET_UNLOCKED_ROWS = 2;
const NODE = 20;

export interface StreakSheetProps {
  visible: boolean;
  count: number;
  days: readonly string[];
  unlocked: readonly number[];
  today: string;
  onOpenRecipe: (recipeId: string) => void;
  onSeeAll: () => void;
  onClose: () => void;
}

export const StreakSheet: React.FC<StreakSheetProps> = ({ visible, count, days, unlocked, today, onOpenRecipe, onSeeAll, onClose }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const flame = useFlameColors();
  const { byId, avoided } = useStreakRecipes();
  if (!visible) return null;

  const week = weekRow(days, today);
  const track = milestoneTrack(count);
  const next = nextLockedReward(count, unlocked);
  const opened = unlocked.slice(-SHEET_UNLOCKED_ROWS).map((day) => rewardFor(day)).filter((r): r is NonNullable<typeof r> => !!r);
  const rows = [...opened.map((reward) => ({ reward, locked: false })), ...(next ? [{ reward: next, locked: true }] : [])];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityLabel={t('streak.unlock.later')} />
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]} testID="streak-sheet">
          <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
          <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={styles.scrollContent}>
            <View style={styles.header}>
              <FlameCircle size={72} />
              <View style={styles.headerText}>
                <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
                  {t('streak.days_in_row', { count })}
                </FitText>
                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('streak.sheet.keep')}</Text>
              </View>
              <TouchableOpacity
                onPress={onSeeAll}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={t('streak.sheet.holo_a11y')}
                style={[styles.holo, { borderColor: colors.deepTurquoise }]}
                testID="streak-sheet-holo"
              >
                <HoloHologram size={40} intensity={0.8} interactive={false} animationState="idle" />
              </TouchableOpacity>
            </View>

            <View style={styles.week} testID="streak-week">
              {week.map((d) => (
                <View key={d.day} style={styles.weekDay}>
                  <FlameCircle
                    size={38}
                    variant={d.state === 'today' ? 'solid' : d.state === 'done' ? 'tinted' : d.state === 'future' ? 'dashed' : 'muted'}
                    testID={`streak-week-${d.weekday}-${d.state}`}
                  />
                  <Text style={[styles.weekLabel, { color: colors.textSecondary }]}>{t(`recipesScreen.mealPlan.daysShort.${d.weekday}`)}</Text>
                </View>
              ))}
            </View>

            <View style={[styles.nextCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              <View style={styles.nextHead}>
                <Text style={[styles.nextTitle, { color: colors.text }]}>
                  {next ? t('streak.sheet.next_in', { count: next.day - count }) : t('streak.sheet.all_open')}
                </Text>
                {next ? <Text style={[styles.nextDay, { color: colors.textTertiary }]}>{t('streak.day_n', { day: next.day })}</Text> : null}
              </View>
              <View style={styles.track} testID="streak-track">
                <View style={[styles.line, { backgroundColor: colors.divider }]}>
                  <View style={[styles.fill, { width: `${Math.round(track.fill * 100)}%`, backgroundColor: flame.flame }]} />
                </View>
                {track.nodes.map((node, i) => {
                  const left = `${(i / (track.nodes.length - 1)) * 100}%` as const;
                  const ring =
                    node.state === 'passed'
                      ? { backgroundColor: flame.flame, borderColor: flame.flame }
                      : node.state === 'next'
                      ? { backgroundColor: colors.surface, borderColor: colors.text }
                      : { backgroundColor: colors.surface, borderColor: flame.flame };
                  return (
                    <View key={node.day} style={[styles.nodeWrap, { left }]} testID={`streak-node-${node.day}-${node.state}`}>
                      <View style={[styles.node, ring]} />
                      <Text style={[styles.nodeLabel, { color: node.state === 'next' ? colors.text : flame.flame }]}>{node.day}</Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {rows.length > 0 ? (
              <>
                <View style={styles.listHead}>
                  <Text style={[styles.eyebrow, { color: colors.textTertiary }]}>{t('streak.sheet.your_recipes')}</Text>
                  <TouchableOpacity onPress={onSeeAll} accessibilityRole="button" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} testID="streak-sheet-see-all">
                    <Text style={[styles.seeAll, { color: colors.deepTurquoise }]}>{t('streak.sheet.see_all')}</Text>
                  </TouchableOpacity>
                </View>
                {rows.map(({ reward, locked }, i) => {
                  const id = rewardRecipeId(reward, avoided);
                  return (
                    <StreakRecipeRow
                      key={reward.day}
                      day={reward.day}
                      recipeId={id}
                      recipe={byId[id]}
                      locked={locked}
                      onPress={() => onOpenRecipe(id)}
                      last={i === rows.length - 1}
                      testID={`streak-sheet-recipe-${reward.day}`}
                    />
                  );
                })}
              </>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
    paddingBottom: spacing['2xl'],
    maxHeight: '85%',
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: borderRadius.round, opacity: 0.4 },
  // The sheet's side padding and the handle's gap live inside the scroll view, so its clipping edge sits
  // that far out and the header Holo's glow fades out before it instead of being cut off in a box.
  scrollContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerText: { flex: 1, marginHorizontal: spacing.base },
  title: { ...textStyles.h3, fontWeight: '600' },
  subtitle: { ...textStyles.caption, marginTop: 2 },
  holo: { width: 48, height: 48, borderRadius: borderRadius.round, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(50, 192, 181, 0.22)' },
  week: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xl },
  weekDay: { alignItems: 'center' },
  weekLabel: { ...textStyles.caption, marginTop: spacing.xs },
  nextCard: { borderRadius: borderRadius.large, borderWidth: StyleSheet.hairlineWidth, padding: spacing.base, marginTop: spacing.xl },
  nextHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nextTitle: { ...textStyles.cardTitle, flex: 1 },
  nextDay: { ...textStyles.caption, marginLeft: spacing.sm },
  track: { height: NODE + 22, marginTop: spacing.md, marginHorizontal: NODE / 2 },
  line: { position: 'absolute', left: 0, right: 0, top: NODE / 2 - 3, height: 6, borderRadius: borderRadius.round, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: borderRadius.round },
  nodeWrap: { position: 'absolute', top: 0, width: NODE * 2, marginLeft: -NODE, alignItems: 'center' },
  node: { width: NODE, height: NODE, borderRadius: borderRadius.round, borderWidth: 2 },
  nodeLabel: { ...textStyles.caption, fontWeight: '600', marginTop: spacing.xs },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl, marginBottom: spacing.xs },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  seeAll: { ...textStyles.caption, fontWeight: '600' },
});
