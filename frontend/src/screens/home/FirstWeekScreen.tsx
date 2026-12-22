/**
 * First week with Holo (reference `11 · First week with Holo`): seven rows,
 * done / today / upcoming, and under them what the chosen day teaches with
 * one button to the real screen. Rules only, no AI, every plan: each button
 * opens a screen Free can use.
 *
 * Days 3 and 7 show the streak's recipe for that day. It opens once the
 * streak has unlocked it; this page never unlocks anything.
 */

import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { FitText } from '@/components/ui/FitText';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { openInventory } from '@/widgets/links';
import { rewardFor, rewardRecipeId } from '@/streak/rewards';
import { useStreakStore } from '@/streak/useStreakStore';
import { useStreakRecipes } from '@/streak/useStreakRecipes';
import { FILL_TARGET, FIRST_WEEK_DAYS, QUEST, rowState, type QuestDay, type RowState } from '@/firstweek/quest';
import { useFirstWeek, useFirstWeekRefresh } from '@/firstweek/progress';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { TourScrollHost } from '@/features/tour/TourScrollHost';

/** The `deepTurquoise` and `warning` tints the app already uses for pills and selected cards. */
const TEAL_TINT = 'rgba(50, 192, 181, 0.12)';
const TEAL_BORDER = 'rgba(50, 192, 181, 0.4)';
const AMBER_TINT = 'rgba(245, 193, 86, 0.14)';
const CIRCLE = 40;

export const FirstWeekScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const isFocused = useSafeIsFocused();
  const { done, day } = useFirstWeek();
  const added = useFirstWeekRefresh(isFocused);
  const unlocked = useStreakStore((s) => s.unlocked);
  const { avoided } = useStreakRecipes();
  const [picked, setPicked] = useState<number | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const selected = QUEST.find((d) => d.day === (picked ?? day ?? FIRST_WEEK_DAYS))!;

  const rewardRecipe = (rewardDay: number) => {
    const reward = rewardFor(rewardDay);
    return reward && unlocked.includes(rewardDay) ? rewardRecipeId(reward, avoided) : null;
  };

  const openDay = (d: QuestDay) => {
    switch (d.key) {
      case 'fill':
        navigation.navigate('AddItem');
        break;
      case 'meet':
        openInventory(navigation);
        break;
      case 'rescue':
        navigation.navigate('RescueMission');
        break;
      case 'list':
        navigation.popTo('Main', { screen: 'ShoppingList' });
        break;
      case 'grow':
        navigation.navigate('Achievements');
        break;
      case 'cook':
        navigation.popTo('Main', { screen: 'Recipes' });
        break;
      case 'week': {
        const recipeId = rewardRecipe(7);
        if (recipeId) navigation.navigate('RecipeDetail', { recipeId });
        else navigation.navigate('StreakRecipes');
        break;
      }
    }
  };

  const circleLook = (state: RowState) =>
    state === 'done'
      ? { box: { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise }, text: colors.luxuryBlack }
      : state === 'today'
      ? { box: { borderColor: colors.deepTurquoise }, text: colors.text }
      : { box: { borderColor: colors.divider }, text: colors.textTertiary };

  const selectedReward = selected.rewardDay ? rewardRecipe(selected.rewardDay) : null;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="first-week-back">
            <Ionicons name="chevron-back" size={26} color={colors.textSecondary} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('firstweek.eyebrow')}</Text>
            <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {day !== null ? t('firstweek.title', { day, total: FIRST_WEEK_DAYS }) : t('firstweek.all_done')}
            </FitText>
          </View>
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="first-week">
          <TourScrollHost pageId="firstWeek" scrollRef={scrollRef} />
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('firstweek.subtitle')}</Text>

          <View>
            {QUEST.map((d) => {
              const state = rowState(d.day, done);
              const look = circleLook(state);
              const isSelected = d.day === selected.day;
              return (
                <TouchableOpacity
                  key={d.day}
                  onPress={() => setPicked(d.day)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  style={[styles.row, { backgroundColor: isSelected ? TEAL_TINT : colors.card, borderColor: isSelected ? TEAL_BORDER : colors.cardBorder }]}
                  testID={`first-week-day-${d.day}-${state}`}
                >
                  <View style={[styles.circle, look.box]}>
                    {state === 'done' ? (
                      <Ionicons name="checkmark" size={20} color={look.text} />
                    ) : (
                      <Text style={[styles.circleText, { color: look.text }]}>{d.day}</Text>
                    )}
                  </View>
                  <View style={styles.rowText}>
                    <Text style={[styles.dayLabel, { color: colors.textTertiary }]}>{t('firstweek.day_label', { day: d.day })}</Text>
                    <Text style={[styles.rowTitle, { color: state === 'upcoming' ? colors.textSecondary : colors.text }]} numberOfLines={1}>
                      {t(`firstweek.days.${d.key}.title`)}
                    </Text>
                  </View>
                  {state === 'done' ? (
                    <View style={[styles.tag, { backgroundColor: TEAL_TINT }]}>
                      <Text style={[styles.tagText, { color: colors.deepTurquoise }]}>{t('firstweek.tag.done')}</Text>
                    </View>
                  ) : d.rewardDay ? (
                    <View style={[styles.tag, { backgroundColor: AMBER_TINT }]}>
                      <Text style={[styles.tagText, { color: colors.warning }]}>{t('firstweek.tag.recipe')}</Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              );
            })}
            <TourAnchor id="firstWeek.days" />
          </View>

          <View style={[styles.learn, { backgroundColor: colors.card, borderColor: TEAL_BORDER }]} testID={`first-week-learn-${selected.day}`}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('firstweek.learn_label', { day: selected.day })}</Text>
            <Text style={[styles.learnText, { color: colors.text }]}>{t(`firstweek.days.${selected.key}.learn`)}</Text>
            {selected.key === 'fill' && !done.has(1) && added !== null ? (
              <Text style={[styles.note, { color: colors.textTertiary }]}>{t('firstweek.fill_progress', { added: Math.min(added, FILL_TARGET), total: FILL_TARGET })}</Text>
            ) : null}
            {selected.rewardDay ? (
              <Text style={[styles.note, { color: colors.textTertiary }]}>
                {selectedReward ? t('firstweek.reward.ready', { day: selected.rewardDay }) : t('firstweek.reward.locked', { day: selected.rewardDay })}
              </Text>
            ) : null}
            <View style={styles.learnAction}>
              <Button title={t(`firstweek.days.${selected.key}.action`)} onPress={() => openDay(selected)} />
            </View>
            {selectedReward && selected.key !== 'week' ? (
              <View style={styles.learnSecondary}>
                <Button title={t('firstweek.reward.open')} variant="secondary" onPress={() => navigation.navigate('RecipeDetail', { recipeId: selectedReward })} />
              </View>
            ) : null}
            <TourAnchor id="firstWeek.learn" />
          </View>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layout.screenPadding, paddingTop: spacing.md },
  headerText: { flex: 1, marginLeft: spacing.sm, marginRight: spacing.md },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  title: { ...textStyles.h2, fontSize: 22, fontWeight: '600', letterSpacing: -0.2 },
  content: { paddingHorizontal: layout.screenPadding, paddingBottom: 140 },
  subtitle: { ...textStyles.caption, marginTop: spacing.md, marginBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.md, marginBottom: spacing.sm },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: borderRadius.round, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  circleText: { ...textStyles.body, fontWeight: '600' },
  rowText: { flex: 1, marginLeft: spacing.md, marginRight: spacing.sm },
  dayLabel: { ...textStyles.micro, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  rowTitle: { ...textStyles.cardTitle },
  tag: { borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  tagText: { ...textStyles.caption, fontWeight: '600' },
  learn: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.lg, marginTop: spacing.base },
  learnText: { ...textStyles.body, fontWeight: '600', marginTop: spacing.sm },
  note: { ...textStyles.caption, marginTop: spacing.sm },
  learnAction: { marginTop: spacing.base },
  learnSecondary: { marginTop: spacing.sm },
});
