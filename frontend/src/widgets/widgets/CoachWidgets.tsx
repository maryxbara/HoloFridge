/**
 * Pinned Coach widgets (coach_space flag; FLAGGED_KEYS): today's workout,
 * today's meals and progress, each opening its Coach space tab
 * (handoff/coach-space/lux 06). They read the shared Coach store (one ask per
 * minute while Home is focused) and the weigh-ins on this phone; nothing is
 * written from a widget. With a trainer connected they are never empty: a
 * rest day or no plan shows Legram and one line. Workout minutes and meals
 * followed are not shown: there is no data for them yet. There is no next
 * session widget yet: the bridge has no session data (registry phase 2).
 */

import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useAuthStore } from '@/store/useAuthStore';
import { borderRadius, textStyles, spacing } from '@/theme';
import { intlLocale } from '@/i18n/intlLocale';
import { localDate } from '@/kcal/helpers';
import { useWeightLog } from '@/health/weightLog';
import { useCoachStore } from '@/coach/useCoachStore';
import { dayState, nextLine, progressRing, weightLine, weightSummary } from '@/coach/progress';
import { CoachRing, PhotoThumb } from '@/components/coach/CoachVisuals';
import { FitText } from '@/components/ui/FitText';
import type { CoachProgress, CoachToday, CoachWeek } from '@/coach/types';
import type { WeighIn } from '@/health/weightLog';
import { WidgetFrame, type WidgetFrameProps } from '../WidgetFrame';
import { WIDGET_LINKS } from '../links';
import type { WidgetSize } from '../registry';

/** A plated dish for a day with no meals yet (Flow, Nano Banana Pro), so the card is never bare. */
const MEALS_PLATE = require('@/assets/coach/meals_plate.webp');

interface Props {
  size: WidgetSize;
  holo?: WidgetFrameProps['holo'];
  /** Preview Coach: seeded data instead of the store. `week` left out is a week not known. */
  data?: { today: CoachToday | null; progress: CoachProgress | null; week?: CoachWeek | null; weighIns?: WeighIn[] };
}

function useCoachData(data: Props['data']) {
  const focused = useSafeIsFocused();
  const signedIn = useAuthStore((s) => Boolean(s.session));
  const link = useCoachStore((s) => s.link);
  const today = useCoachStore((s) => s.today);
  const progress = useCoachStore((s) => s.progress);
  const week = useCoachStore((s) => s.week);
  const weekKnown = useCoachStore((s) => s.weekKnown);
  const fetchedAt = useCoachStore((s) => s.fetchedAt);
  const load = useCoachStore((s) => s.load);
  useEffect(() => {
    if (!data && focused && signedIn) void load();
  }, [data, focused, signedIn, load]);
  if (data) return { status: 'data' as const, linked: true, today: data.today, progress: data.progress, week: data.week ?? null, weekKnown: data.week !== undefined };
  if (!fetchedAt) return { status: 'loading' as const, linked: false, today: null, progress: null, week: null, weekKnown: false };
  return { status: link ? ('data' as const) : ('empty' as const), linked: Boolean(link), today, progress, week, weekKnown };
}

/** `fit`: our own copy, shown in full (no word cut, two lines at most); a trainer's title may end in an ellipsis. */
function Lines({ title, sub, fit = false, testID }: { title: string; sub?: string | null; fit?: boolean; testID?: string }) {
  const { colors } = useTheme();
  const Line = fit ? FitText : Text;
  return (
    <View testID={testID}>
      <Line style={[styles.title, { color: colors.text }]} numberOfLines={2}>
        {title}
      </Line>
      {sub ? (
        <Line style={[styles.sub, { color: colors.textSecondary }]} numberOfLines={2}>
          {sub}
        </Line>
      ) : null}
    </View>
  );
}

function useEmpty() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  return { text: t('coach.empty.not_linked'), actionLabel: t('coach.connect'), onAction: () => navigation.navigate('Trainer') };
}

export const CoachWorkoutWidget: React.FC<Props> = ({ size, holo, data }) => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const d = useCoachData(data);
  const empty = useEmpty();
  const w = d.today?.workout ?? null;
  const state = dayState(d.today);
  const pose = state === 'rest' ? 'encouraging' : state === 'none' ? 'waiting' : 'happy';
  return (
    <WidgetFrame widgetKey="coach_workout" size={size} status={d.status} empty={empty} holo={holo} onPress={() => WIDGET_LINKS.coach_workout(navigation)} testID="widget-coach-workout">
      <View style={styles.body}>
        <PhotoThumb photos={w?.exercises[0]?.photos} fallback={pose} size={64} testID={`widget-coach-workout-${state}`} />
        {w ? (
          <Lines title={w.title} sub={w.status === 'done' ? t('coach.workout.done_label') : t('coach.workout.exercises', { count: w.exercises.length })} />
        ) : state === 'rest' ? (
          <Lines title={t('coach.rest.short')} sub={nextLine(t, intlLocale(i18n.language), d.today?.restDay?.next, 'short')} fit />
        ) : (
          <Lines title={t('coach.none.short')} fit />
        )}
      </View>
    </WidgetFrame>
  );
};

export const CoachMealsWidget: React.FC<Props> = ({ size, holo, data }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const d = useCoachData(data);
  const empty = useEmpty();
  const meals = d.today?.meals ?? [];
  const first = meals[0];
  return (
    <WidgetFrame widgetKey="coach_meals" size={size} status={d.status} empty={empty} holo={holo} onPress={() => WIDGET_LINKS.coach_meals(navigation)} testID="widget-coach-meals">
      <View style={styles.body}>
        {first ? (
          <>
            <View style={styles.count}>
              <Text style={[styles.big, { color: colors.text }]}>{meals.length}</Text>
              <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('coach.widget.meals_unit', { count: meals.length })}</Text>
            </View>
            <Lines title={first.title} sub={t(`coach.slot.${first.slot}`)} testID="widget-coach-meals-first" />
          </>
        ) : (
          <>
            <View style={[styles.plate, { borderColor: colors.cardBorder, backgroundColor: colors.card }]} testID="widget-coach-meals-plate">
              <Image source={MEALS_PLATE} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
            </View>
            <Lines title={t('coach.today.no_meals')} fit />
          </>
        )}
      </View>
    </WidgetFrame>
  );
};

export const CoachProgressWidget: React.FC<Props> = ({ size, holo, data }) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const d = useCoachData(data);
  const empty = useEmpty();
  const entries = useWeightLog((s) => s.entries);
  const summary = weightSummary(data ? data.weighIns ?? [] : entries, localDate());
  const latest = summary.latest?.kg ?? null;
  const change = weightLine(summary.weeks).change;
  const kg = new Intl.NumberFormat(intlLocale(i18n.language), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // The Progress tab's ring, counted the same way; with the week not known it would differ, so it is left out.
  const ring = d.weekKnown ? progressRing(d.week, d.progress) : null;
  return (
    <WidgetFrame widgetKey="coach_progress" size={size} status={d.status} empty={empty} holo={holo} onPress={() => WIDGET_LINKS.coach_progress(navigation)} testID="widget-coach-progress">
      <View style={[styles.body, styles.center]}>
        {ring ? (
          <CoachRing share={ring.share} size={72} stroke={6} testID="widget-coach-progress-ring">
            <Text style={[styles.ringText, { color: colors.text }]}>{ring.total != null ? `${ring.n}/${ring.total}` : String(ring.n)}</Text>
          </CoachRing>
        ) : null}
        <Lines
          title={latest != null ? t('coach.progress.kg', { kg: kg.format(latest) }) : t('coach.checkin.no_weight')}
          sub={change != null ? t('coach.progress.kg', { kg: `${change > 0 ? '+' : change < 0 ? '−' : ''}${kg.format(Math.abs(change))}` }) : null}
          testID="widget-coach-progress-lines"
        />
      </View>
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'flex-end', gap: spacing.sm },
  center: { alignItems: 'center' },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  big: { ...textStyles.h1, fontWeight: '700' },
  ringText: { ...textStyles.cardTitle },
  plate: { width: 64, height: 64, borderRadius: borderRadius.medium, borderWidth: 1, overflow: 'hidden' },
  title: { ...textStyles.cardTitle },
  sub: { ...textStyles.caption, marginTop: spacing.xs },
});
