/**
 * My Coach (L5): the calm one-page view of the trainer's day, opened right
 * after linking a trainer and from the My Coach Home widget. Header
 * "MY COACH · <trainer>", today's workout (first exercise photo, exercises and
 * an estimated length, Start), today's meals (the trainer's kcal and how many
 * meals the fridge already covers), the coach's newest message, and a quiet
 * footer: it is free while the coach uses LEGRAM.
 *
 * Only what the bridge already sends (coach store + thread); numbers it does
 * not send are left out or labelled as an estimate (coach/myCoach.ts). Every
 * card has a calm empty state. Nothing is written from this page.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { CoachAction, CoachCard, CoachPill, parts } from '@/components/coach/CoachParts';
import { LegramNote, PhotoCard, PhotoChip } from '@/components/coach/CoachVisuals';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { layout, spacing, textStyles } from '@/theme';
import { intlLocale } from '@/i18n/intlLocale';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { fetchTrainerThread, type ThreadMessage } from '@/services/trainerApi';
import { useCoachStore } from '@/coach/useCoachStore';
import { dayState, nextLine } from '@/coach/progress';
import { estimateMinutes, latestFromCoach, mealsInFridge, mealsKcal, messageText } from '@/coach/myCoach';
import type { RootStackParamList } from '@/navigation/types';

export const MyCoachScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'MyCoach'>>();
  const welcome = Boolean(route.params?.welcome);
  const focused = useSafeIsFocused();
  const signedIn = useAuthStore((s) => Boolean(s.session));
  const locale = intlLocale(i18n.language);
  const num = useMemo(() => new Intl.NumberFormat(locale), [locale]);

  const link = useCoachStore((s) => s.link);
  const today = useCoachStore((s) => s.today);
  const unread = useCoachStore((s) => s.unread);
  const fetchedAt = useCoachStore((s) => s.fetchedAt);
  const load = useCoachStore((s) => s.load);
  const items = useInventoryStore((s) => s.items);

  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    if (!signedIn) return;
    // Right after linking the store may still hold "no trainer": ask again now.
    await load(welcome || !useCoachStore.getState().link);
    setFailed(!useCoachStore.getState().fetchedAt);
    const th = await fetchTrainerThread().catch(() => null);
    setMessages(th?.messages ?? []);
  }, [load, signedIn, welcome]);

  useEffect(() => {
    if (focused) void refresh();
  }, [focused, refresh]);

  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main'));
  const name = link?.trainerName || t('academy.widget.trainer.name_fallback');

  const fridgeNames = useMemo(() => items.map((i) => i.name), [items]);
  const meals = today?.meals ?? [];
  const kcal = mealsKcal(meals);
  const inFridge = mealsInFridge(meals, fridgeNames);
  const note = latestFromCoach(messages);

  const renderWorkout = () => {
    if (!today) return null;
    const w = today.workout;
    const state = dayState(today);
    if (state !== 'workout' || !w) {
      const rest = state === 'rest';
      return (
        <CoachCard eyebrow={t('coach.my.workout_eyebrow')} testID="my-coach-workout-empty">
          <LegramNote
            pose={rest ? 'encouraging' : 'waiting'}
            title={rest ? t('coach.rest.title') : t('coach.none.title', { name })}
            sub={rest ? nextLine(t, locale, today.restDay?.next) : null}
          />
        </CoachCard>
      );
    }
    const minutes = estimateMinutes(w);
    const line = [t('coach.workout.exercises', { count: w.exercises.length }), minutes != null ? t('coach.my.minutes_est', { min: minutes }) : null]
      .filter(Boolean)
      .join(' · ');
    const planned = w.status === 'planned';
    return (
      <View style={parts.wrap} testID="my-coach-workout">
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => navigation.navigate('CoachWorkout', { dayId: w.id })}
          accessibilityRole="button"
          accessibilityLabel={[w.title, line].join(', ')}
        >
          <PhotoCard
            photos={w.exercises[0]?.photos}
            height={260}
            title={w.title}
            sub={w.status === 'done' ? t('coach.workout.done_label') : w.status === 'skipped' ? t('coach.workout.skipped_label') : line}
            chipLeft={<PhotoChip label={t('coach.my.workout_eyebrow')} dot={planned} />}
            testID="my-coach-workout-photo"
          />
        </TouchableOpacity>
        {planned ? (
          <View style={parts.buttons}>
            <CoachAction label={t('coach.my.start')} onPress={() => navigation.navigate('CoachWorkout', { dayId: w.id })} testID="my-coach-start" />
          </View>
        ) : null}
      </View>
    );
  };

  const renderMeals = () => {
    if (!today) return null;
    if (!meals.length) {
      // 18 Dec 2026: only when a meal plan is on its way; a training-only coach shows no empty card.
      if (!today.pendingMealPlan) return null;
      return (
        <CoachCard eyebrow={t('coach.my.meals_eyebrow')} testID="my-coach-meals-empty">
          <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.today.no_meals')}</Text>
        </CoachCard>
      );
    }
    const head = [kcal != null ? t('coach.meal.kcal', { kcal: num.format(kcal) }) : null, inFridge ? t('coach.my.in_fridge', { have: inFridge.have, count: inFridge.total }) : null].filter(Boolean).join(' · ');
    return (
      <CoachCard eyebrow={t('coach.my.meals_eyebrow')} testID="my-coach-meals">
        <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate('CoachSpace', { tab: 'plan' })} accessibilityRole="button" accessibilityLabel={head || t('coach.my.meals_eyebrow')}>
          <Text style={[styles.lead, { color: colors.text }]} testID="my-coach-meals-line">
            {head || t('coach.today.meals', { count: meals.length })}
          </Text>
          <View style={styles.meals}>
            {meals.map((m) => (
              <View key={`${m.slot}-${m.title}`} style={styles.mealRow}>
                <Text style={[styles.slot, { color: colors.textTertiary }]}>{t(`coach.slot.${m.slot}`).toUpperCase()}</Text>
                <Text style={[parts.text, styles.mealTitle, { color: colors.textSecondary }]} numberOfLines={1}>
                  {m.title}
                </Text>
              </View>
            ))}
          </View>
        </TouchableOpacity>
      </CoachCard>
    );
  };

  const renderNote = () => {
    const words = note ? messageText(note) ?? t('coach.messages.card') : null;
    return (
      <CoachCard eyebrow={t('coach.my.note_eyebrow')} testID="my-coach-note">
        <View style={parts.row}>
          <Text style={[parts.text, parts.body, { color: words ? colors.text : colors.textSecondary }]} numberOfLines={4}>
            {words ?? (messages ? t('coach.my.note_empty', { name }) : ' ')}
          </Text>
          {unread > 0 ? <CoachPill label={t('academy.widget.trainer.new', { count: unread })} testID="my-coach-unread" /> : null}
        </View>
        <View style={parts.buttons}>
          <CoachAction label={t('coach.messages.open')} onPress={() => navigation.navigate('TrainerThread')} secondary testID="my-coach-messages" />
        </View>
      </CoachCard>
    );
  };

  const body = () => {
    if (!fetchedAt) {
      return failed ? (
        <CoachCard testID="my-coach-failed">
          <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.empty.failed')}</Text>
          <View style={parts.buttons}>
            <CoachAction label={t('coach.retry')} onPress={() => void refresh()} testID="my-coach-retry" />
          </View>
        </CoachCard>
      ) : null;
    }
    if (!link) {
      return (
        <CoachCard testID="my-coach-not-linked">
          <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.empty.not_linked')}</Text>
          <View style={parts.buttons}>
            <CoachAction label={t('coach.connect')} onPress={() => navigation.navigate('Trainer')} testID="my-coach-connect" />
          </View>
        </CoachCard>
      );
    }
    return (
      <>
        {renderWorkout()}
        {renderMeals()}
        {renderNote()}
        <TouchableOpacity onPress={() => navigation.navigate('CoachSpace', { tab: 'today' })} style={styles.more} accessibilityRole="button" testID="my-coach-space">
          <Text style={[textStyles.action, { color: colors.textSecondary }]}>{t('coach.open')}</Text>
        </TouchableOpacity>
        <Text style={[styles.footer, { color: colors.textTertiary }]} testID="my-coach-footer">
          {t('coach.my.footer')}
        </Text>
      </>
    );
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="my-coach">
          <View style={styles.top}>
            <TouchableOpacity
              onPress={back}
              style={[styles.back, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID="my-coach-back"
            >
              <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={[parts.eyebrow, { color: colors.textTertiary }]} numberOfLines={1} testID="my-coach-eyebrow">
            {(link ? `${t('coach.my.title')} · ${name}` : t('coach.my.title')).toUpperCase()}
          </Text>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {welcome && link ? t('coach.my.welcome_title') : t('coach.my.headline')}
          </Text>
          {welcome && link ? <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('coach.my.welcome_sub', { name })}</Text> : null}
          <View style={styles.gap} />
          {body()}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg },
  back: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { ...textStyles.h1 },
  subtitle: { ...textStyles.body, marginTop: spacing.sm },
  gap: { height: spacing.lg },
  lead: { ...textStyles.cardTitle },
  meals: { marginTop: spacing.md, gap: spacing.sm },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  slot: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, width: 88 },
  mealTitle: { flex: 1 },
  more: { alignSelf: 'center', paddingVertical: spacing.md },
  footer: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.md },
});
