/**
 * Coach workout, one exercise at a time (handoff/coach-space/lux 01–03).
 *
 * Set: the exercise photo (start and end cross-fade; Legram when there are
 * none), kg × reps with one −/+ pair for the value that is selected, and
 * "Set done", which saves the set (coach_workout_sets) with its own
 * Idempotency-Key. Rest: a ring counting down the trainer's rest, "+ 15 s" and
 * "Skip". Done: after the last set the day is marked done; the time and kg
 * lifted come from the logged sets and are left out when there are none.
 * The elapsed chip and the rest ring tick on the phone only, and only while
 * this screen is focused. Nothing is sent to Legram yet (contract proposal).
 * `preview` (dev builds) uses a seeded workout and saves nothing.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { CoachAction, CoachCard, parts } from '@/components/coach/CoachParts';
import { CoachRing, legram, PhotoCard, PhotoChip, PhotoThumb, SegmentBar, StatRow } from '@/components/coach/CoachVisuals';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { localDate } from '@/kcal/helpers';
import { intlLocale } from '@/i18n/intlLocale';
import { exerciseTitle } from '@/trainings/plans';
import { coachKey, fetchCoachWorkout, postCoachDone, postCoachSet, type CoachPrevious } from '@/coach/api';
import { previewCoach, previewWorkout } from '@/coach/preview';
import { clock, localWorkoutStats } from '@/coach/progress';
import { useCoachStore } from '@/coach/useCoachStore';
import type { CoachExercise, CoachProgress, CoachSet, CoachWorkout, CoachWorkoutStats } from '@/coach/types';
import type { RootStackParamList } from '@/navigation/types';

const MAX_SETS = 50;
export const KG_STEP = 1;
export const REPS_STEP = 1;
export const REST_ADD_SEC = 15;
const MAX_KG = 999;
const MAX_REPS = 999;

type Phase = 'set' | 'rest' | 'done';
type Pos = { ex: number; set: number };
type Logged = { kg: number | null; reps: number | null; at: number };

const setKey = (itemId: string, i: number) => `${itemId}:${i}`;
export const setsOf = (ex: CoachExercise) => Math.min(MAX_SETS, Math.max(1, ex.sets ?? 1));

function nextPos(w: CoachWorkout, p: Pos): Pos | null {
  const ex = w.exercises[p.ex];
  if (ex && p.set + 1 < setsOf(ex)) return { ex: p.ex, set: p.set + 1 };
  return p.ex + 1 < w.exercises.length ? { ex: p.ex + 1, set: 0 } : null;
}

function firstOpen(w: CoachWorkout, logged: Record<string, Logged>): Pos {
  for (let ex = 0; ex < w.exercises.length; ex++) {
    const e = w.exercises[ex];
    for (let set = 0; set < setsOf(e); set++) if (!logged[setKey(e.id, set)]) return { ex, set };
  }
  const lastEx = Math.max(0, w.exercises.length - 1);
  return { ex: lastEx, set: w.exercises[lastEx] ? setsOf(w.exercises[lastEx]) - 1 : 0 };
}

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));

export const CoachWorkoutScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const focused = useSafeIsFocused();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'CoachWorkout'>>();
  const { dayId } = route.params;
  const preview = Boolean(route.params.preview);
  const locale = intlLocale(i18n.language);
  const number = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }), [locale]);

  const [workout, setWorkout] = useState<CoachWorkout | null>(preview ? previewWorkout(t) : null);
  const [failed, setFailed] = useState(false);
  const [pos, setPos] = useState<Pos>({ ex: 0, set: 0 });
  const [phase, setPhase] = useState<Phase>('set');
  const [logged, setLogged] = useState<Record<string, Logged>>({});
  const [draft, setDraft] = useState<{ kg: number | null; reps: number | null }>({ kg: null, reps: null });
  const [field, setField] = useState<'kg' | 'reps'>('kg');
  const [rest, setRest] = useState<{ endAt: number; total: number; next: Pos } | null>(null);
  const [stats, setStats] = useState<CoachWorkoutStats | null>(null);
  /** Last time's heaviest set per exercise, shown under the set (mockup Holo · Today). */
  const [previous, setPrevious] = useState<CoachPrevious>({});
  const [doneAt, setDoneAt] = useState<string | null>(null);
  const [progress, setProgress] = useState<CoachProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const openedAt = useRef(Date.now());
  const buzzed = useRef(false);

  const load = useCallback(async () => {
    if (preview) return;
    const r = await fetchCoachWorkout(dayId);
    if (!r.ok) {
      setFailed(true);
      return;
    }
    setFailed(false);
    const saved: Record<string, Logged> = {};
    r.data.sets.forEach((s) => {
      const at = s.done_at ? Date.parse(s.done_at) : NaN;
      saved[setKey(s.item_id, s.set_index)] = { kg: s.kg, reps: s.reps, at: Number.isFinite(at) ? at : Date.now() };
    });
    setWorkout(r.data.workout);
    setLogged(saved);
    setPrevious(r.data.previous ?? {});
    if (r.data.workout.status === 'done') {
      setStats(r.data.stats ?? null);
      setDoneAt(r.data.workout.doneAt);
      setProgress(useCoachStore.getState().progress);
      setPhase('done');
    } else {
      setPos(firstOpen(r.data.workout, saved));
    }
  }, [dayId, preview]);

  useEffect(() => {
    void load();
  }, [load]);

  const ex = workout?.exercises[pos.ex] ?? null;
  const total = workout?.exercises.length ?? 0;

  // The draft for a new set: what was logged for it, else the set before it, else the plan.
  useEffect(() => {
    if (!ex) return;
    const own = logged[setKey(ex.id, pos.set)];
    const before = pos.set > 0 ? logged[setKey(ex.id, pos.set - 1)] : undefined;
    const from = own ?? before;
    setDraft({ kg: from ? from.kg : ex.kg, reps: from ? from.reps : ex.reps });
    setField(ex.kg != null || from?.kg != null ? 'kg' : 'reps');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex?.id, pos.set]);

  const loggedTimes = Object.values(logged).map((l) => l.at);
  const startedAt = loggedTimes.length ? Math.min(...loggedTimes) : openedAt.current;

  // One clock for the elapsed chip and the rest ring, only while it is on screen.
  useEffect(() => {
    if (!focused || phase === 'done' || !workout) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), phase === 'rest' ? 250 : 1000);
    return () => clearInterval(id);
  }, [focused, phase, workout]);

  const restLeft = rest ? Math.max(0, Math.ceil((rest.endAt - now) / 1000)) : 0;
  useEffect(() => {
    if (phase !== 'rest' || restLeft > 0 || buzzed.current) return;
    buzzed.current = true;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  }, [phase, restLeft]);

  const finish = async (all: Record<string, Logged>) => {
    if (preview) {
      const seeded = previewCoach(t, localDate()).progress;
      setStats(localWorkoutStats(Object.values(all), Date.now()));
      setDoneAt(new Date().toISOString());
      setProgress({ ...seeded, workoutsThisWeek: seeded.workoutsThisWeek + 1, planDone: seeded.planDone + 1 });
      setPhase('done');
      return;
    }
    setBusy(true);
    const r = await postCoachDone(dayId, localDate(), coachKey());
    if (!r.ok) {
      setBusy(false);
      setNotice(t('coach.notice.failed'));
      return;
    }
    await useCoachStore.getState().load(true);
    setBusy(false);
    setStats(r.data.stats ?? null);
    setDoneAt(r.data.doneAt);
    setProgress(useCoachStore.getState().progress);
    setPhase('done');
  };

  const setDone = async () => {
    if (!workout || !ex || busy) return;
    const k = setKey(ex.id, pos.set);
    setNotice(null);
    let all = logged;
    if (!logged[k]) {
      const set: CoachSet = { item_id: ex.id, set_index: pos.set, kg: draft.kg, reps: draft.reps };
      if (!preview) {
        setBusy(true);
        const r = await postCoachSet(dayId, set, coachKey());
        setBusy(false);
        if (!r.ok) {
          setNotice(r.code === 'BAD_SET' ? t('coach.workout.bad_set') : t('coach.notice.failed'));
          return;
        }
      }
      all = { ...logged, [k]: { kg: draft.kg, reps: draft.reps, at: Date.now() } };
      setLogged(all);
    }
    const next = nextPos(workout, pos);
    if (!next) {
      if (workout.status !== 'done') await finish(all);
      return;
    }
    if (ex.restSec != null && ex.restSec > 0) {
      buzzed.current = false;
      setRest({ endAt: Date.now() + ex.restSec * 1000, total: ex.restSec, next });
      setNow(Date.now());
      setPhase('rest');
    } else {
      setPos(next);
    }
  };

  // On to the next exercise; the sets left here are not logged. There is no way back.
  const skipExercise = () => {
    if (!workout || busy) return;
    const to = pos.ex + 1;
    const e = workout.exercises[to];
    if (!e) return;
    let set = 0;
    while (set < setsOf(e) - 1 && logged[setKey(e.id, set)]) set++;
    setNotice(null);
    setPos({ ex: to, set });
  };

  const endRest = () => {
    if (rest) setPos(rest.next);
    setRest(null);
    setPhase('set');
  };

  const addRest = () =>
    setRest((r) => {
      if (!r) return r;
      buzzed.current = false;
      const base = Math.max(r.endAt, Date.now());
      return { ...r, endAt: base + REST_ADD_SEC * 1000, total: r.total + REST_ADD_SEC };
    });

  const step = (dir: 1 | -1) =>
    setDraft((d) =>
      field === 'kg'
        ? { ...d, kg: clamp((d.kg ?? 0) + dir * KG_STEP, MAX_KG) }
        : { ...d, reps: clamp((d.reps ?? 0) + dir * REPS_STEP, MAX_REPS) },
    );

  const target = (e: CoachExercise, kg: number | null, reps: number | null) =>
    kg != null && reps != null
      ? t('coach.workout.kg_reps', { kg: number.format(kg), reps })
      : reps != null
        ? t('coach.workout.reps_only', { count: reps })
        : e.seconds != null
          ? t('coach.workout.seconds_only', { seconds: e.seconds })
          : kg != null
            ? t('coach.progress.kg', { kg: number.format(kg) })
            : null;

  const back = (
    <TouchableOpacity
      onPress={() => navigation.goBack()}
      style={[styles.back, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      testID="coach-workout-back"
    >
      <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
    </TouchableOpacity>
  );

  const doneInEx = ex ? Array.from({ length: setsOf(ex) }, (_, i) => Boolean(logged[setKey(ex.id, i)])).filter(Boolean).length : 0;
  const header = (
    <View style={styles.top}>
      {back}
      {workout && ex && phase !== 'done' ? (
        <>
          <SegmentBar total={total} progress={pos.ex + doneInEx / setsOf(ex)} testID="coach-workout-bar" />
          <Text style={[styles.count, { color: colors.textSecondary }]} testID="coach-workout-count">
            {t('coach.workout.count', { n: pos.ex + 1, total })}
          </Text>
        </>
      ) : null}
    </View>
  );

  const renderSet = (w: CoachWorkout, e: CoachExercise) => {
    const sets = setsOf(e);
    const elapsed = clock((now - startedAt) / 1000);
    const valueTile = (key: 'kg' | 'reps', value: number | null, unit: string) => {
      const on = field === key;
      return (
        <TouchableOpacity
          onPress={() => setField(key)}
          style={styles.value}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={key === 'kg' ? t('coach.workout.kg') : t('coach.workout.reps')}
          accessibilityValue={{ text: value == null ? '' : `${number.format(value)} ${unit}` }}
          accessibilityState={{ selected: on }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(ev) => {
            setField(key);
            setDraft((d) => {
              const dir = ev.nativeEvent.actionName === 'increment' ? 1 : -1;
              return key === 'kg' ? { ...d, kg: clamp((d.kg ?? 0) + dir * KG_STEP, MAX_KG) } : { ...d, reps: clamp((d.reps ?? 0) + dir * REPS_STEP, MAX_REPS) };
            });
          }}
          testID={`coach-set-${key}`}
        >
          <View style={styles.valueRow}>
            <Text style={[styles.valueNumber, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {value == null ? '0' : number.format(value)}
            </Text>
            <Text style={[styles.valueUnit, { color: colors.textSecondary }]}>{unit}</Text>
          </View>
          <View style={[styles.valueMark, { backgroundColor: on ? colors.deepTurquoise : 'transparent' }]} />
        </TouchableOpacity>
      );
    };
    const showKg = e.kg != null || draft.kg != null;
    const timed = e.reps == null && draft.reps == null && e.seconds != null;
    return (
      <>
        <PhotoCard
          photos={e.photos}
          fallback="encouraging"
          title={exerciseTitle(e.title, i18n.language, e.ref)}
          sub={w.title}
          chipLeft={e.photos ? <PhotoChip label={t('coach.workout.start_end')} dot testID="coach-workout-start-end" /> : null}
          chipRight={<PhotoChip label={elapsed} testID="coach-workout-elapsed" />}
          testID="coach-workout-photo"
        />
        <View style={parts.wrap} testID="coach-workout-sets">
          <Card padding={spacing.base}>
            <View style={styles.setHead}>
              <Text style={[styles.setOf, { color: colors.textTertiary }]} testID="coach-workout-exercise">
                {t('coach.workout.set_of', { n: pos.set + 1, total: sets }).toUpperCase()}
              </Text>
              <View style={styles.setChips}>
                {Array.from({ length: sets }, (_, i) => {
                  const on = Boolean(logged[setKey(e.id, i)]);
                  const current = i === pos.set;
                  return (
                    <View
                      key={i}
                      style={[styles.setChip, on ? { backgroundColor: colors.deepTurquoise } : { borderWidth: 1, borderColor: current ? colors.deepTurquoise : colors.cardBorder }]}
                      accessible
                      accessibilityLabel={t('coach.workout.set', { n: i + 1 })}
                      accessibilityState={{ checked: on, selected: current }}
                      testID={`coach-set-${i}${on ? '-done' : ''}`}
                    >
                      <Text style={[styles.setChipText, { color: on ? colors.luxuryBlack : current ? colors.text : colors.textTertiary }]}>{i + 1}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
            {previous[e.id] && (previous[e.id]!.kg !== null || previous[e.id]!.reps !== null) ? (
              <Text style={[styles.lastTime, { color: colors.textSecondary }]} testID="coach-last-time">
                {previous[e.id]!.kg !== null && previous[e.id]!.reps !== null
                  ? t('coach.workout.last_time', { kg: number.format(previous[e.id]!.kg!), reps: previous[e.id]!.reps })
                  : previous[e.id]!.kg !== null
                    ? t('coach.workout.last_time_kg', { kg: number.format(previous[e.id]!.kg!) })
                    : t('coach.workout.last_time_reps', { reps: previous[e.id]!.reps })}
              </Text>
            ) : null}
            {timed ? (
              <Text style={[styles.valueNumber, styles.timed, { color: colors.text }]} testID="coach-set-seconds">
                {t('coach.workout.seconds_only', { seconds: e.seconds })}
              </Text>
            ) : (
              <View style={styles.stepper}>
                <TouchableOpacity
                  onPress={() => step(-1)}
                  style={[styles.stepBtn, { borderColor: colors.cardBorder }]}
                  accessibilityRole="button"
                  accessibilityLabel={t(field === 'kg' ? 'coach.workout.less_kg' : 'coach.workout.less_reps')}
                  testID="coach-step-down"
                >
                  <Ionicons name="remove" size={22} color={colors.text} />
                </TouchableOpacity>
                <View style={styles.values}>
                  {showKg ? valueTile('kg', draft.kg, t('coach.workout.unit_kg')) : null}
                  {showKg ? <Text style={[styles.times, { color: colors.textTertiary }]}>×</Text> : null}
                  {valueTile('reps', draft.reps, t('coach.workout.unit_reps'))}
                </View>
                <TouchableOpacity
                  onPress={() => step(1)}
                  style={[styles.stepBtn, { borderColor: colors.cardBorder }]}
                  accessibilityRole="button"
                  accessibilityLabel={t(field === 'kg' ? 'coach.workout.more_kg' : 'coach.workout.more_reps')}
                  testID="coach-step-up"
                >
                  <Ionicons name="add" size={22} color={colors.text} />
                </TouchableOpacity>
              </View>
            )}
            {/* 18 Dec 2026 (Mariia): the weight can always be logged, even when the coach gave reps only. */}
            {!showKg && !timed ? (
              <TouchableOpacity
                onPress={() => { setDraft((d) => ({ ...d, kg: 0 })); setField('kg'); }}
                style={[styles.addKg, { borderColor: colors.cardBorder }]}
                accessibilityRole="button"
                testID="coach-add-kg"
              >
                <Text style={[styles.addKgText, { color: colors.textSecondary }]}>{t('coach.workout.add_kg')}</Text>
              </TouchableOpacity>
            ) : null}
          </Card>
        </View>
        {e.note ? (
          <CoachCard testID="coach-workout-note">
            <Text style={[parts.text, { color: colors.text }]}>{e.note}</Text>
          </CoachCard>
        ) : null}
        {pos.ex < w.exercises.length - 1 ? (
          <TouchableOpacity onPress={skipExercise} disabled={busy} style={styles.skip} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} testID="coach-workout-skip-exercise">
            <Text style={[styles.skipText, { color: colors.textSecondary }]}>{t('coach.workout.skip_exercise')}</Text>
          </TouchableOpacity>
        ) : null}
      </>
    );
  };

  const renderRest = (w: CoachWorkout) => {
    if (!rest) return null;
    const nx = w.exercises[rest.next.ex];
    const left = clock(restLeft);
    // The next set starts from the one just logged in the same exercise.
    const from = nx && rest.next.set > 0 ? logged[setKey(nx.id, rest.next.set - 1)] : undefined;
    const nextTarget = nx ? target(nx, from ? from.kg : nx.kg, from ? from.reps : nx.reps) : null;
    return (
      <>
        <View style={styles.restRing}>
          <Text style={[styles.restLabel, { color: colors.textTertiary }]}>{t('coach.workout.rest_label').toUpperCase()}</Text>
          <CoachRing share={rest.total ? restLeft / rest.total : 0} size={280} stroke={14} testID="coach-rest-ring">
            <Text style={[styles.restTime, { color: colors.text }]} accessibilityLiveRegion="polite" accessibilityLabel={t('coach.workout.rest_left', { time: left })} testID="coach-rest-left">
              {left}
            </Text>
            <Text style={[styles.restOf, { color: colors.textSecondary }]}>{t('coach.workout.rest_of', { time: clock(rest.total) })}</Text>
          </CoachRing>
        </View>
        <View style={[parts.buttons, styles.restButtons]}>
          <CoachAction label={t('coach.workout.add_rest', { seconds: REST_ADD_SEC })} onPress={addRest} secondary testID="coach-rest-add" />
          <CoachAction label={t('coach.workout.skip')} onPress={endRest} secondary testID="coach-rest-skip" />
        </View>
        {nx ? (
          <View style={parts.wrap} testID="coach-rest-next">
            <Card padding={spacing.md}>
              <View style={parts.row}>
                <PhotoThumb photos={nx.photos} fallback="encouraging" />
                <View style={parts.body}>
                  <Text style={[styles.nextEyebrow, { color: colors.textTertiary }]}>{t('coach.workout.next_set', { n: rest.next.set + 1, total: setsOf(nx) }).toUpperCase()}</Text>
                  <Text style={[parts.heading, { color: colors.text }]}>{exerciseTitle(nx.title, i18n.language, nx.ref)}</Text>
                  {nextTarget ? <Text style={[parts.sub, { color: colors.textSecondary }]}>{nextTarget}</Text> : null}
                </View>
              </View>
            </Card>
          </View>
        ) : null}
      </>
    );
  };

  const renderDone = (w: CoachWorkout) => {
    const date = doneAt ?? w.doneAt;
    const day = date ? new Date(date).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }) : null;
    const p = progress;
    return (
      <>
        <View style={styles.doneHead}>
          <CoachRing share={1} size={160} stroke={10} testID="coach-done-ring">
            <Ionicons name="checkmark" size={44} color={colors.deepTurquoise} />
          </CoachRing>
          <Text style={[styles.doneTitle, { color: colors.text }]} accessibilityRole="header" testID="coach-done-title">
            {t('coach.workout.done_title', { title: w.title })}
          </Text>
          {day ? <Text style={[parts.text, { color: colors.textSecondary }]}>{day}</Text> : null}
        </View>
        <StatRow
          testID="coach-done-stats"
          stats={[
            { key: 'time', value: stats?.seconds != null ? clock(stats.seconds) : null, label: t('coach.workout.stat_time') },
            { key: 'sets', value: stats && stats.sets > 0 ? number.format(stats.sets) : null, label: t('coach.workout.stat_sets') },
            { key: 'kg', value: stats?.kgLifted != null ? number.format(stats.kgLifted) : null, label: t('coach.workout.stat_kg') },
          ]}
        />
        {p && (p.workoutsThisWeek > 0 || p.planTotal > 0) ? (
          <View style={parts.wrap} testID="coach-done-week">
            <Card padding={spacing.md}>
              <View style={parts.row}>
                <Image source={legram('proud')} style={styles.doneLegram} contentFit="contain" accessible={false} />
                <View style={parts.body}>
                  {p.planTotal > 0 ? <Text style={[parts.heading, { color: colors.text }]}>{t('coach.workout.done_plan', { done: p.planDone, total: p.planTotal })}</Text> : null}
                  {p.workoutsThisWeek > 0 ? <Text style={[parts.sub, { color: colors.textSecondary }]}>{t('coach.workout.done_week', { count: p.workoutsThisWeek })}</Text> : null}
                </View>
              </View>
            </Card>
          </View>
        ) : null}
      </>
    );
  };

  const bottom =
    !workout || !ex ? null : phase === 'set' ? (
      <CoachAction label={t('coach.workout.set_done')} onPress={() => void setDone()} disabled={busy} testID="coach-workout-set-done" />
    ) : phase === 'rest' ? (
      <CoachAction label={t('coach.workout.start_set', { n: (rest?.next.set ?? 0) + 1 })} onPress={endRest} secondary={restLeft > 0} testID="coach-rest-start" />
    ) : (
      <CoachAction label={t('coach.workout.back_today')} onPress={() => navigation.goBack()} testID="coach-done-back" />
    );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="coach-workout">
          {header}
          {!workout ? (
            failed ? (
              <CoachCard testID="coach-workout-failed">
                <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.empty.failed')}</Text>
                <View style={parts.buttons}>
                  <CoachAction label={t('coach.retry')} onPress={() => void load()} testID="coach-workout-retry" />
                </View>
              </CoachCard>
            ) : null
          ) : !ex ? (
            <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.workout.empty')}</Text>
          ) : phase === 'done' ? (
            renderDone(workout)
          ) : phase === 'rest' ? (
            renderRest(workout)
          ) : (
            renderSet(workout, ex)
          )}
          {notice ? (
            <Text style={[parts.text, { color: colors.textSecondary }]} accessibilityLiveRegion="polite" testID="coach-workout-notice">
              {notice}
            </Text>
          ) : null}
        </ScrollView>
        {bottom ? <View style={styles.bottom}>{bottom}</View> : null}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  addKg: { alignSelf: 'center', marginTop: 14, paddingHorizontal: 16, height: 34, borderRadius: 17, borderWidth: 1, justifyContent: 'center' },
  addKgText: { fontSize: 14, fontWeight: '600' },
  lastTime: { ...textStyles.caption, marginTop: spacing.xs, marginBottom: spacing.xs },
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  back: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  count: { ...textStyles.caption, fontWeight: '600' },
  setHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  setOf: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  setChips: { flexDirection: 'row', gap: spacing.sm },
  setChip: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  setChipText: { ...textStyles.caption, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepBtn: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  values: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  value: { alignItems: 'center' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  valueNumber: { ...textStyles.display },
  valueUnit: { ...textStyles.caption },
  valueMark: { height: 2, width: '100%', borderRadius: borderRadius.round },
  times: { ...textStyles.h3 },
  timed: { textAlign: 'center' },
  skip: { alignSelf: 'center', paddingVertical: spacing.sm },
  skipText: { ...textStyles.caption, fontWeight: '600' },
  restRing: { alignItems: 'center', marginBottom: spacing.xl },
  restLabel: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, marginBottom: spacing.sm },
  restTime: { ...textStyles.display },
  restOf: { ...textStyles.caption },
  restButtons: { marginTop: 0, marginBottom: spacing.base },
  nextEyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  doneHead: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl, marginBottom: spacing.xl },
  doneTitle: { ...textStyles.h1, fontWeight: '700', marginTop: spacing.base, textAlign: 'center' },
  doneLegram: { width: 56, height: 56 },
  bottom: { flexDirection: 'row', paddingHorizontal: layout.screenPadding, paddingBottom: spacing.sm },
});
