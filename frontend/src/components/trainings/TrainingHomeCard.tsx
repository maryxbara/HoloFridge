/**
 * Today's training on Home (board A, 17 Nov 2026): while a Legram plan runs,
 * a gold-edged card under the fridge with the day's first exercise in motion,
 * "TODAY · WEEK 1 · MONDAY", the kind, "7 exercises · 55 min" and Start. On a
 * rest day it folds to one quiet line naming the next training day. Without a
 * plan it is not there.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import { useLux } from '@/components/lux/kit';
import { LineIcon } from '@/components/lux/LineIcon';
import { intlLocale } from '@/i18n/intlLocale';
import { currentWeek, useActivePlan, weekdayName, weekdayOf, type TrainingPlan } from '@/trainings/plans';
import { ExerciseMotion, hasExerciseMedia } from './ExerciseMotion';

/** Today's day index in the plan, or the next one and how many days away (Mon = weekday 0). */
export function todayInPlan(plan: Pick<TrainingPlan, 'days' | 'days_per_week'>, now: Date = new Date()): { today: number | null; next: number } {
  const wd = (now.getDay() + 6) % 7;
  const days = plan.days.map((_, i) => weekdayOf(i, plan.days_per_week));
  const today = days.indexOf(wd);
  let next = 0;
  let best = 8;
  days.forEach((d, i) => {
    const gap = (d - wd + 7) % 7 || 7;
    if (gap < best) {
      best = gap;
      next = i;
    }
  });
  return { today: today >= 0 ? today : null, next };
}

export const TrainingHomeCard: React.FC<{ testID?: string }> = ({ testID = 'home-training' }) => {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const plan = useActivePlan((s) => s.plan);
  const startedAt = useActivePlan((s) => s.startedAt);
  const sessions = useActivePlan((s) => s.sessions);
  if (!plan || !Array.isArray(plan.days) || plan.days.length === 0) return null;

  const locale = intlLocale(i18n?.language ?? 'en');
  const week = currentWeek(startedAt, plan.weeks);
  const { today, next } = todayInPlan(plan);
  const kindOf = (i: number) => t(`holoChatV2.plan.kind.${plan.days[i].kind}`, { defaultValue: plan.days[i].kind });

  if (today == null) {
    return (
      <TouchableOpacity onPress={() => navigation.navigate('Trainings')} accessibilityRole="button" style={[styles.rest, { borderColor: p.cardBorder, backgroundColor: p.card }]} testID={`${testID}-rest`}>
        <LineIcon name="dumbbell" size={16} color={p.dark ? p.gold : '#1F9E93'} />
        <Text style={[styles.restText, { color: p.soft }]} numberOfLines={1}>
          {t('trainings.rest', { day: weekdayName(weekdayOf(next, plan.days_per_week), locale, 'long'), kind: kindOf(next) })}
        </Text>
        <LineIcon name="chev" size={14} color={p.faint} />
      </TouchableOpacity>
    );
  }

  const day = plan.days[today];
  const first = day.items[0];
  const done = (sessions[`${week}-${today}`] ?? []).length;
  const finished = done >= day.items.length && day.items.length > 0;
  const eyebrow = `${t('trainings.today')} · ${t('trainings.week', { n: week })} · ${weekdayName(weekdayOf(today, plan.days_per_week), locale, 'long')}`.toUpperCase();
  const open = () => navigation.navigate('Workout', { plan, day: today, source: null });

  return (
    <TouchableOpacity onPress={() => navigation.navigate('Trainings')} activeOpacity={0.9} accessibilityRole="button" style={[styles.card, { borderColor: p.dark ? 'rgba(217,192,138,0.38)' : 'rgba(46,196,182,0.30)' }]} testID={testID}>
      <View style={styles.photo}>
        {hasExerciseMedia(first?.ref) ? <ExerciseMotion exRef={first.ref} radius={0} style={StyleSheet.absoluteFill} /> : null}
        <LinearGradient colors={['rgba(11,12,12,0)', 'rgba(11,12,12,0.25)', 'rgba(11,12,12,0.92)']} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
        <View style={styles.over}>
          <Text style={[styles.eyebrow, !p.dark && { color: '#7FE3D8' }]}>{eyebrow}</Text>
          <Text style={styles.title}>{kindOf(today)}</Text>
          <Text style={styles.meta}>{t('holoChatV2.plan.day_detail', { count: day.items.length, minutes: day.minutes })}</Text>
        </View>
      </View>
      <View style={[styles.foot, { backgroundColor: p.dark ? 'rgba(217,192,138,0.05)' : '#F4FAFA' }]}>
        <View style={styles.dots}>
          {day.items.map((_, i) => (
            <View key={i} style={[styles.dot, { backgroundColor: i < done ? p.teal : p.dark ? '#2A2E2D' : 'rgba(46,196,182,0.18)' }]} />
          ))}
        </View>
        <TouchableOpacity onPress={open} accessibilityRole="button" style={[styles.start, finished ? { backgroundColor: 'transparent', borderWidth: 1, borderColor: p.cardBorder } : { backgroundColor: p.teal }]} testID={`${testID}-start`}>
          <Text style={[styles.startText, { color: finished ? p.soft : '#062523' }]}>{finished ? t('trainings.done_today') : done > 0 ? t('trainings.continue_short') : t('trainings.start_short')}</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, overflow: 'hidden' },
  photo: { height: 168, backgroundColor: '#3A3A38', justifyContent: 'flex-end' },
  over: { padding: 16 },
  eyebrow: { fontSize: 10, letterSpacing: 2.2, fontWeight: '600', color: '#D9C08A' },
  title: { fontSize: 20, fontWeight: '600', color: '#F4F2EC', marginTop: 6, letterSpacing: -0.2 },
  meta: { fontSize: 12, color: 'rgba(244,242,236,0.75)', marginTop: 3 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  dots: { flexDirection: 'row', gap: 5, flex: 1, flexWrap: 'wrap' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  start: { height: 38, paddingHorizontal: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  startText: { fontSize: 14, fontWeight: '600' },
  rest: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 14 },
  restText: { flex: 1, fontSize: 13 },
});
