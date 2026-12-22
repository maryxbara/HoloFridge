/**
 * One training day (board G2, 17 Nov 2026): "Week 2 · Monday", the day's kind,
 * the exercise now in motion (Legram's start and end photos), then done · time · ~kcal, the exercises to tick (sets × reps, rest),
 * and "Next: <exercise>" until "Finish". Finish logs a strength workout with
 * the minutes it took, so Activity and the kcal day count it.
 *
 * ~kcal is the app's own workout estimate (MET × the person's BMR from their
 * goal measurements, `workoutKcal`), shown only when the measurements exist.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { LineIcon } from '@/components/lux/LineIcon';
import { ExerciseMotion, hasExerciseMedia } from '@/components/trainings/ExerciseMotion';
import { Pill, RoundButton, useInsets, useLux } from '@/components/lux/kit';
import { intlLocale } from '@/i18n/intlLocale';
import { useKcalStore } from '@/kcal/useKcalStore';
import { bodyFromGoal, useWorkoutLog, workoutKcal } from '@/health/workouts';
import { localDate } from '@/kcal/helpers';
import { applyKit, useTrainingKit } from '@/trainings/kit';
import { KitPicker } from '@/components/trainings/KitPicker';
import { currentWeek, exerciseName, repsLabel, useActivePlan, weekdayName, weekdayOf, type PlanSource, type TrainingPlan } from '@/trainings/plans';

const HOLO = require('@/assets/holo/holo_topic_activity.png');

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function WorkoutScreen() {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const insets = useInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { plan, day = 0 } = (route.params ?? {}) as { plan: TrainingPlan; day?: number; source?: PlanSource | null };
  useKeepAwake();

  const activeId = useActivePlan((s) => s.plan?.id);
  const startedAt = useActivePlan((s) => s.startedAt);
  const sessions = useActivePlan((s) => s.sessions);
  const setDone = useActivePlan((s) => s.setDone);
  const addWorkout = useWorkoutLog((s) => s.add);
  const goal = useKcalStore((s) => s.goal);

  const week = activeId === plan?.id ? currentWeek(startedAt, plan.weeks) : 1;
  const key = `${week}-${day}`;
  const [done, setDoneLocal] = useState<number[]>(activeId === plan?.id ? sessions[key] ?? [] : []);
  const [open, setOpen] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const began = useRef(Date.now());

  useEffect(() => {
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - began.current) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  // L1–L6 (18 Nov 2026): the same plan in the gym, at home or on the road.
  const kitMode = useTrainingKit((s) => s.mode);
  const kitMine = useTrainingKit((s) => s.mine);
  const kitted = useMemo(() => applyKit(plan?.days?.[day]?.items ?? [], kitMode, kitMine ?? []), [plan, day, kitMode, kitMine]);
  const items = useMemo(() => kitted.map((k) => k.item), [kitted]);
  const nextIndex = items.findIndex((_, i) => !done.includes(i));
  const body = useMemo(() => bodyFromGoal(goal), [goal]);
  const minutes = Math.max(1, Math.round(seconds / 60));
  const kcal = body && minutes >= 5 ? workoutKcal('strength', 'moderate', minutes, body) : null;

  if (!plan || !items.length) {
    return (
      <ScreenBackground>
        <View style={{ paddingTop: insets.top + 16, paddingHorizontal: 16 }}>
          <RoundButton icon="close" label={t('common.close')} onPress={() => navigation.goBack()} testID="workout-close" />
        </View>
      </ScreenBackground>
    );
  }

  const persist = (next: number[]) => {
    setDoneLocal(next);
    if (activeId === plan.id) setDone(key, next);
  };
  const toggle = (i: number) => {
    void Haptics.selectionAsync().catch(() => undefined);
    persist(done.includes(i) ? done.filter((x) => x !== i) : [...done, i]);
  };
  const finish = () => {
    if (minutes >= 5) {
      addWorkout({ date: localDate(), startedAt: null, type: 'strength', intensity: 'moderate', minutes: Math.min(300, minutes), kcal });
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    navigation.goBack();
  };
  const next = () => {
    if (nextIndex < 0) return finish();
    toggle(nextIndex);
  };

  const locale = intlLocale(i18n?.language ?? 'en');
  const kind = t(`holoChatV2.plan.kind.${plan.days[day].kind}`, { defaultValue: plan.days[day].kind });
  const eyebrow = `${t('trainings.week', { n: week })} · ${weekdayName(weekdayOf(day, plan.days_per_week), locale, 'long')}`.toUpperCase();
  const allDone = nextIndex < 0;
  const current = items[allDone ? items.length - 1 : nextIndex];

  return (
    <View style={{ flex: 1 }} testID="workout">
      <ScreenBackground>
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <RoundButton icon="close" label={t('common.close')} onPress={() => navigation.goBack()} testID="workout-close" />
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: p.tealSoft }]}>{eyebrow}</Text>
            <Text style={[styles.title, { color: p.ink }]}>{kind}</Text>
          </View>
          <View style={{ width: 44 }} />
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 130 + insets.bottom }} showsVerticalScrollIndicator={false}>
          <View style={styles.kitWrap}>
            <KitPicker testID="workout-kit" />
          </View>
          {hasExerciseMedia(current?.ref) ? (
            <View style={styles.heroWrap}>
              <ExerciseMotion exRef={current!.ref} style={styles.hero} radius={26} testID="workout-motion" />
              <Text style={[styles.nowEyebrow, { color: p.tealSoft }]}>{(allDone ? t('trainings.done') : t('trainings.now')).toUpperCase()}</Text>
              <Text style={[styles.nowName, { color: p.ink }]} numberOfLines={1}>{exerciseName(current!, i18n?.language)}</Text>
              <Text style={[styles.nowMeta, { color: p.muted }]}>{t('holoChatV2.plan.item_meta', { sets: current!.sets, reps: repsLabel(current!.reps, t), rest: current!.rest_s })}</Text>
            </View>
          ) : (
            <Image source={HOLO} style={styles.holo} resizeMode="contain" accessibilityIgnoresInvertColors />
          )}
          <View style={[styles.stats, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
            <View style={styles.stat}>
              <Text style={[styles.statVal, { color: p.ink }]} testID="workout-done">
                {t('trainings.of', { done: done.length, count: items.length })}
              </Text>
              <Text style={[styles.statLabel, { color: p.muted }]}>{t('trainings.done')}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={[styles.statVal, { color: p.ink }]}>{clock(seconds)}</Text>
              <Text style={[styles.statLabel, { color: p.muted }]}>{t('trainings.time')}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={[styles.statVal, { color: p.ink }]}>{kcal != null ? `~${kcal}` : '—'}</Text>
              <Text style={[styles.statLabel, { color: p.muted }]}>{t('recipeDetailScreen.units.kcal').toLowerCase()}</Text>
            </View>
          </View>

          <View style={[styles.list, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
            {items.map((it, i) => {
              const isDone = done.includes(i);
              const expanded = open === i;
              return (
                <View key={`${it.ref}-${i}`} style={[i < items.length - 1 && { borderBottomWidth: 1, borderBottomColor: p.line }]}>
                  <View style={styles.row}>
                    <TouchableOpacity onPress={() => toggle(i)} accessibilityRole="checkbox" accessibilityState={{ checked: isDone }} hitSlop={8} testID={`workout-check-${i}`}>
                      <View style={[styles.check, isDone ? { backgroundColor: p.teal, borderColor: p.teal } : { borderColor: p.ring }]}>{isDone ? <LineIcon name="check" size={14} color="#062523" strokeWidth={2.2} /> : null}</View>
                    </TouchableOpacity>
                    {hasExerciseMedia(it.ref) ? <ExerciseMotion exRef={it.ref} still radius={10} style={[styles.thumb, isDone && { opacity: 0.5 }]} /> : null}
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => setOpen(expanded ? null : i)} accessibilityRole="button" testID={`workout-row-${i}`}>
                      <Text style={[styles.name, { color: isDone ? p.muted : p.ink }]}>{exerciseName(it, i18n?.language)}</Text>
                      <Text style={[styles.meta, { color: p.muted }]}>{`${it.sets} × ${repsLabel(it.reps, t)}`}</Text>
                      {kitted[i]?.swappedFrom ? (
                        <Text style={[styles.kitNote, { color: p.tealSoft }]} numberOfLines={1} testID={`workout-swapped-${i}`}>
                          {t('trainings.kit.swapped', { name: exerciseName({ ref: kitted[i].swappedFrom!, name: '' }, i18n?.language) })}
                        </Text>
                      ) : kitted[i]?.needsKit ? (
                        <Text style={[styles.kitNote, { color: p.muted }]} numberOfLines={1}>
                          {t('trainings.kit.needs')}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                    <LineIcon name="chev" size={16} color={p.faint} />
                  </View>
                  {expanded ? (
                    <View style={styles.detailWrap}>
                      {hasExerciseMedia(it.ref) ? <ExerciseMotion exRef={it.ref} radius={18} testID={`workout-detail-motion-${i}`} /> : null}
                      <Text style={[styles.detail, { color: p.soft }]} testID={`workout-detail-${i}`}>
                        {t('holoChatV2.plan.item_meta', { sets: it.sets, reps: repsLabel(it.reps, t), rest: it.rest_s })}
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
          <Text style={[styles.source, { color: p.faint }]}>{t('trainings.source_line')}</Text>
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: insets.bottom + 18 }]}>
          <Pill label={allDone ? t('trainings.finish') : t('trainings.next', { name: exerciseName(items[nextIndex], i18n?.language) })} onPress={next} testID="workout-next" />
        </View>
      </ScreenBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  kitWrap: { marginHorizontal: 20, marginBottom: 16 },
  kitNote: { fontSize: 12, marginTop: 2 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  headerText: { flex: 1, alignItems: 'center' },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '600', marginTop: 4 },
  holo: { width: '100%', height: 190, marginTop: 8 },
  stats: { flexDirection: 'row', marginHorizontal: 16, marginTop: 14, borderRadius: 24, borderWidth: 1, paddingVertical: 14 },
  stat: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 19, fontWeight: '600' },
  statLabel: { fontSize: 11, marginTop: 2 },
  list: { marginHorizontal: 16, marginTop: 26, borderRadius: 24, borderWidth: 1, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, fontWeight: '500' },
  meta: { fontSize: 12, marginTop: 2 },
  detail: { fontSize: 13, paddingTop: 10 },
  detailWrap: { paddingLeft: 38, paddingBottom: 14 },
  heroWrap: { marginHorizontal: 16, marginTop: 10, alignItems: 'center' },
  hero: { width: '100%' },
  nowEyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', marginTop: 16 },
  nowName: { fontSize: 22, fontWeight: '600', letterSpacing: -0.3, marginTop: 6 },
  nowMeta: { fontSize: 13, marginTop: 4 },
  thumb: { width: 58 },
  source: { fontSize: 11, textAlign: 'center', marginTop: 14, marginHorizontal: 24 },
  footer: { position: 'absolute', left: 16, right: 16, bottom: 0 },
});
