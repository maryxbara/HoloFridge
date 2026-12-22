/**
 * Home Coach card: replaces the Academy trainer card when coach_space is on
 * and a trainer is connected (handoff/coach-space/lux 06). Never empty, in
 * one of three states: today's workout with Start, a rest day with the next
 * workout, or no plan yet. A tap opens the Coach space. Workout minutes and
 * the next session are not shown: the bridge has no data for them yet
 * (contract proposal, docs/bridge).
 */

import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useAuthStore } from '@/store/useAuthStore';
import { useCoachStore } from '@/coach/useCoachStore';
import { dayState, nextLine } from '@/coach/progress';
import { intlLocale } from '@/i18n/intlLocale';
import { spacing, textStyles } from '@/theme';
import type { CoachLink, CoachToday } from '@/coach/types';
import { CoachAction, CoachCard, CoachPill, parts } from './CoachParts';
import { legram, LegramNote, PhotoThumb } from './CoachVisuals';

export interface CoachHomeData {
  link: CoachLink;
  today: CoachToday;
  unread: number;
}

export function CoachHomeCardView({ d, onOpen, onStart }: { d: CoachHomeData; onOpen: () => void; onStart: (dayId: string) => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const w = d.today.workout;
  const meals = d.today.meals;
  const name = d.link.trainerName || t('academy.widget.trainer.name_fallback');
  const state = dayState(d.today);
  const mealsLine = meals.length ? t('coach.home.meals', { count: meals.length, title: meals[0].title }) : null;
  const unread = d.unread > 0 ? <CoachPill label={t('academy.widget.trainer.new', { count: d.unread })} testID="home-coach-unread" /> : null;

  if (state !== 'workout' || !w) {
    const rest = state === 'rest';
    return (
      <CoachCard testID="home-coach-card">
        <TouchableOpacity
          onPress={onOpen}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={[t('academy.widget.trainer.eyebrow'), name].join(', ')}
          testID={rest ? 'home-coach-rest' : 'home-coach-none'}
        >
          <View style={parts.row}>
            <Text style={[parts.eyebrow, styles.eyebrow, { color: colors.textTertiary }]} numberOfLines={1}>
              {(rest ? t('coach.rest.eyebrow') : t('coach.home.eyebrow', { name })).toUpperCase()}
            </Text>
            {unread}
          </View>
          <LegramNote
            pose={rest ? 'encouraging' : 'waiting'}
            title={rest ? t('coach.rest.title') : t('coach.none.title', { name })}
            sub={[rest ? nextLine(t, intlLocale(i18n.language), d.today.restDay?.next) : null, mealsLine].filter(Boolean).join('\n') || null}
            testID="home-coach-note"
          />
        </TouchableOpacity>
      </CoachCard>
    );
  }

  const planned = w.status === 'planned';
  return (
    <CoachCard testID="home-coach-card">
      <TouchableOpacity onPress={onOpen} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={[t('academy.widget.trainer.eyebrow'), name].join(', ')} testID="home-coach-open">
        <View style={parts.row}>
          <Image source={legram('happy')} style={styles.legram} contentFit="contain" accessible={false} />
          <View style={parts.body}>
            <Text style={[parts.eyebrow, styles.eyebrow, { color: colors.textTertiary }]} numberOfLines={1}>
              {t('coach.home.eyebrow', { name }).toUpperCase()}
            </Text>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
              {w.status === 'done' ? t('coach.workout.done_title', { title: w.title }) : t('coach.home.today', { title: w.title })}
            </Text>
          </View>
          {unread}
        </View>
        <View style={[parts.row, styles.detail]} testID="home-coach-workout">
          <PhotoThumb photos={w.exercises[0]?.photos} fallback="happy" size={96} testID="home-coach-thumb" />
          <View style={parts.body}>
            <Text style={[parts.text, { color: colors.textSecondary }]}>
              {w.status === 'skipped' ? t('coach.workout.skipped_label') : t('coach.workout.exercises', { count: w.exercises.length })}
            </Text>
            {/* 18 Dec 2026: a coach who sends only training: no "No meals" line. */}
            {mealsLine ? (
              <Text style={[parts.text, { color: colors.textSecondary }]} testID="home-coach-meals">
                {mealsLine}
              </Text>
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
      <View style={parts.buttons}>
        {planned ? <CoachAction label={t('coach.workout.start')} onPress={() => onStart(w.id)} testID="home-coach-start" /> : null}
        <CoachAction label={t('coach.home.open')} onPress={onOpen} secondary={planned} testID="home-coach-space" />
      </View>
    </CoachCard>
  );
}

/** The card's data, loaded on focus; null while no trainer is connected (Home v3 shows no Coach block then). */
export function useCoachHome(enabled = true): CoachHomeData | null {
  const focused = useSafeIsFocused();
  const signedIn = useAuthStore((s) => Boolean(s.session));
  const link = useCoachStore((s) => s.link);
  const today = useCoachStore((s) => s.today);
  const unread = useCoachStore((s) => s.unread);
  const load = useCoachStore((s) => s.load);

  useEffect(() => {
    if (enabled && focused && signedIn) void load();
  }, [enabled, focused, signedIn, load]);

  return enabled && link && today ? { link, today, unread } : null;
}

export const CoachHomeCard: React.FC = () => {
  const navigation = useNavigation<any>();
  const d = useCoachHome();
  if (!d) return null;
  return (
    <CoachHomeCardView
      d={d}
      onOpen={() => navigation.navigate('CoachSpace', { tab: 'today' })}
      onStart={(dayId) => navigation.navigate('CoachWorkout', { dayId })}
    />
  );
};

const styles = StyleSheet.create({
  legram: { width: 44, height: 44 },
  eyebrow: { flex: 1, marginBottom: spacing.xs },
  title: { ...textStyles.h3, fontWeight: '600' },
  detail: { marginTop: spacing.md },
});
