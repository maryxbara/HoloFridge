/**
 * Coach space (coach_space flag): the trainer's plan as Legram sent it, in
 * the Analytics layout: a header and four tabs, Today, Plan, Progress and
 * Messages (handoff/coach-space/lux 04–05). Legram is the source of truth;
 * Holo shows it and keeps what the person did. Every change waits for a tap:
 * - "Add to my week" accepts the newest pending meal plan (existing accept).
 * - Today: "Add to list" on a meal adds that meal's missing foods.
 * - Plan: "Add missing items to my list" shows the missing foods first, then adds them.
 * - Progress: Log weight uses the Activity sheet; with weight sharing on,
 *   today's weigh-in is sent once more to the server (one per day).
 * - Photos stay on this phone.
 * Numbers without data are left out: workout minutes, meals followed.
 * The Messages tab shows the newest messages and opens the existing thread.
 * `preview` (dev builds) shows seeded data and sends nothing.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { Card } from '@/components/ui/Card';
import { CoachAction, CoachCard, CoachRow, parts } from '@/components/coach/CoachParts';
import { CoachRing, legram, LegramNote, PhotoCard, PhotoChip, WeekDots, WeightChart } from '@/components/coach/CoachVisuals';
import { LogWeightSheet } from '@/screens/activity/LogWeightSheet';
import { CoachCheckin } from '@/components/coach/CoachCheckin';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { layout, spacing, textStyles } from '@/theme';
import { intlLocale } from '@/i18n/intlLocale';
import { exerciseTitle } from '@/trainings/plans';
import { localDate } from '@/kcal/helpers';
import { useKcalStore } from '@/kcal/useKcalStore';
import type { WeekDay } from '@/kcal/types';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useWeightLog, type WeighIn } from '@/health/weightLog';
import { acceptPlan, fetchTrainerThread, type ThreadMessage } from '@/services/trainerApi';
import { coachKey, fetchCoachMissing, fetchCoachProgress, fetchCoachToday, fetchCoachWeek, postCoachMissing, postCoachWeight } from '@/coach/api';
import { checkInsThisWeek, dayState, doneDays, mondayOf, nextLine, progressRing, weekDays, weightLine, weightSummary } from '@/coach/progress';
import { keepPhoto, useProgressPhotos } from '@/coach/progressPhotos';
import { previewCoach } from '@/coach/preview';
import { useCoachStore } from '@/coach/useCoachStore';
import type { CoachLink, CoachMeal, CoachProgress, CoachTab, CoachToday, CoachWeek, CoachWorkout, MealSlot } from '@/coach/types';
import type { RootStackParamList } from '@/navigation/types';

const TABS: readonly CoachTab[] = ['today', 'plan', 'progress', 'messages'];
const SHOWN_MESSAGES = 3;

interface Data {
  link: CoachLink | null;
  today: CoachToday | null;
  week: CoachWeek | null;
  progress: CoachProgress | null;
  /** null until the thread has answered. */
  messages: ThreadMessage[] | null;
}

/** What Home's Coach card already fetched today, so the screen opens on it while it asks again. */
function cachedData(today: string): Data | null {
  const s = useCoachStore.getState();
  if (!s.link || !s.fetchedAt || localDate(new Date(s.fetchedAt)) !== today) return null;
  return { link: s.link, today: s.today, week: s.week, progress: s.progress, messages: null };
}

interface Missing {
  from: string;
  to: string;
  names: string[];
  /** The plan's foods already in the fridge, when the server counted them. */
  atHome?: number;
}

const messageText = (m: ThreadMessage): string | null => {
  const b = (m.body ?? {}) as { text?: unknown; title?: unknown; note?: unknown };
  const v = [b.text, b.title, b.note].find((x) => typeof x === 'string' && x.trim());
  return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : null;
};

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const CoachSpaceScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'CoachSpace'>>();
  const preview = Boolean(route.params?.preview);
  const focused = useSafeIsFocused();
  const today = localDate();
  const locale = intlLocale(i18n.language);
  const kg = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale]);
  const previewState = route.params?.previewState;
  const seeded = useMemo(
    () => (preview ? previewCoach(t, today, { pending: !previewState, rest: previewState === 'rest', empty: previewState === 'empty' }) : null),
    [preview, previewState, t, today],
  );

  const [tab, setTab] = useState<CoachTab>(route.params?.tab ?? 'today');
  const [data, setData] = useState<Data | null>(() =>
    seeded ? { link: seeded.link, today: seeded.today, week: seeded.week, progress: seeded.progress, messages: seeded.messages } : cachedData(today),
  );
  const [failed, setFailed] = useState(false);
  const [off, setOff] = useState(false);
  const [day, setDay] = useState(today);
  const [missing, setMissing] = useState<Missing | null>(null);
  const [bySlot, setBySlot] = useState<Partial<Record<MealSlot, string[]>>>(seeded?.missingBySlot ?? {});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [weightOpen, setWeightOpen] = useState(false);

  const goal = useKcalStore((s) => s.goal);
  /** Today's protein against the goal the trainer set (mockup Holo · Protein): daily totals only. */
  const kcalToday = useKcalStore((s) => s.today);
  const loadKcalWeek = useKcalStore((s) => s.loadWeek);
  const [proteinWeek, setProteinWeek] = useState<WeekDay[]>([]);
  useEffect(() => {
    if (!goal?.protein_g || preview) return;
    let live = true;
    loadKcalWeek(mondayOf(today)).then((w) => { if (live && w) setProteinWeek(w.days); }).catch(() => undefined);
    return () => { live = false; };
  }, [goal?.protein_g, loadKcalWeek, preview, today]);
  /** Protein-rich foods already in the fridge, by grams per 100 g (only what the label or database gave). */
  const fridgeItems = useInventoryStore((s) => s.items);
  const proteinIdeas = useMemo(() => fridgeItems
    .filter((i) => typeof i.protein_per_100g === 'number' && i.protein_per_100g >= 8)
    .sort((a, b) => (b.protein_per_100g ?? 0) - (a.protein_per_100g ?? 0))
    .filter((i, k, all) => all.findIndex((x) => x.name.toLowerCase() === i.name.toLowerCase()) === k)
    .slice(0, 3), [fridgeItems]);
  const ownWeighIns = useWeightLog((s) => s.entries);
  const weighIns: WeighIn[] = seeded ? seeded.weighIns : ownWeighIns;
  const photos = useProgressPhotos((s) => s.photos);
  const addPhoto = useProgressPhotos((s) => s.add);
  const sentWeight = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (preview) return;
    // The thread and the shopping-list match are slower; the page draws without waiting for them.
    const thread = fetchTrainerThread().catch(() => null);
    const miss = fetchCoachMissing(today, today).catch(() => null);
    const [td, wk, pr] = await Promise.all([fetchCoachToday(today), fetchCoachWeek(today), fetchCoachProgress(today)]);
    if (!td.ok) {
      const disabled = td.code === 'FEATURE_DISABLED';
      setOff(disabled);
      setFailed(!disabled);
      return;
    }
    setOff(false);
    setFailed(false);
    setData((prev) => ({
      link: td.data.link,
      today: td.data.today ?? null,
      week: wk.ok ? wk.data.week ?? null : null,
      progress: pr.ok ? pr.data.progress ?? null : null,
      messages: prev?.messages ?? null,
    }));
    void miss.then((m) => setBySlot(m?.ok ? m.data.bySlot ?? {} : {}));
    void thread.then((th) => setData((prev) => (prev ? { ...prev, messages: th?.messages ?? [] } : prev)));
  }, [preview, today]);

  useEffect(() => {
    if (focused) void load();
  }, [focused, load]);

  const run = async (work: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      setNotice(await work());
    } finally {
      setBusy(false);
    }
  };

  const addToWeek = (planId: string) =>
    run(async () => {
      if (preview) return t('coach.notice.added_week');
      const r = await acceptPlan(planId);
      if (!r.ok) return t('coach.notice.failed');
      await load();
      void useCoachStore.getState().load(true);
      return t('coach.notice.added_week');
    });

  const findMissing = (from: string, to: string) =>
    run(async () => {
      if (preview) {
        setMissing({ from, to, names: seeded?.missing ?? [] });
        return null;
      }
      const r = await fetchCoachMissing(from, to);
      if (!r.ok) return t('coach.notice.failed');
      if (!r.data.names.length) return t('coach.notice.nothing_missing');
      setMissing({ from, to, names: r.data.names, atHome: r.data.atHome });
      return null;
    });

  const addMissing = () =>
    run(async () => {
      if (!missing) return null;
      let count = missing.names.length;
      if (!preview) {
        const r = await postCoachMissing(missing.from, missing.to, coachKey());
        if (!r.ok) return t('coach.notice.failed');
        count = r.data.added.length;
        void load();
      }
      setMissing(null);
      return count ? t('coach.notice.added_list', { count }) : t('coach.notice.nothing_missing');
    });

  const addMealMissing = (slot: MealSlot) =>
    run(async () => {
      let count = bySlot[slot]?.length ?? 0;
      if (!preview) {
        const r = await postCoachMissing(today, today, coachKey(), slot);
        if (!r.ok) return t('coach.notice.failed');
        count = r.data.added.length;
      }
      setBySlot((s) => {
        const rest = { ...s };
        delete rest[slot];
        return rest;
      });
      return count ? t('coach.notice.added_list', { count }) : t('coach.notice.nothing_missing');
    });

  const closeWeight = () => {
    setWeightOpen(false);
    if (preview || !data?.link?.sharesWeight) return;
    const entry = useWeightLog.getState().entries.find((e) => e.date === today);
    const key = entry ? `${entry.date}:${entry.kg}` : null;
    if (!entry || key === sentWeight.current) return;
    sentWeight.current = key;
    void postCoachWeight(entry.date, entry.kg, coachKey()).then((r) => {
      if (!r.ok) sentWeight.current = null;
    });
  };

  const takePhoto = () =>
    run(async () => {
      if (preview) return t('coach.notice.photo_kept');
      const picker = require('expo-image-picker');
      const perm = await picker.requestCameraPermissionsAsync();
      if (!perm.granted) return t('coach.notice.camera_denied');
      const shot = await picker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6, exif: false, base64: false, allowsEditing: false });
      if (shot.canceled || !shot.assets?.[0]?.uri) return null;
      const uri = await keepPhoto(shot.assets[0].uri, today);
      if (!uri) return t('coach.notice.failed');
      addPhoto({ date: today, uri });
      return t('coach.notice.photo_kept');
    });

  const startWorkout = (w: CoachWorkout) => navigation.navigate('CoachWorkout', { dayId: w.id, ...(preview ? { preview: true } : {}) });

  const workoutSub = (w: CoachWorkout) =>
    w.status === 'done' ? t('coach.workout.done_label') : w.status === 'skipped' ? t('coach.workout.skipped_label') : t('coach.workout.exercises', { count: w.exercises.length });

  const workoutRow = (w: CoachWorkout) => (
    <CoachRow
      key={w.id}
      icon="barbell-outline"
      title={w.title}
      sub={workoutSub(w)}
      right={w.status === 'planned' ? <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} /> : null}
      onPress={w.status === 'planned' ? () => startWorkout(w) : undefined}
      testID={`coach-workout-${w.id}`}
    />
  );

  const mealRow = (m: CoachMeal, i: number) => (
    <CoachRow
      key={`${m.slot}-${i}`}
      icon="restaurant-outline"
      title={m.title}
      sub={[t(`coach.slot.${m.slot}`), m.kcal != null ? t('coach.meal.kcal', { kcal: m.kcal }) : null].filter(Boolean).join(' · ')}
      testID={`coach-meal-${i}`}
    />
  );

  const missingCard = (from: string, to: string, testID: string) =>
    missing && missing.from === from && missing.to === to ? (
      <CoachCard eyebrow={t('coach.missing.eyebrow')} testID={`${testID}-confirm`}>
        {missing.atHome ? (
          <View style={styles.missingTags} testID={`${testID}-tags`}>
            <Text style={[styles.missingTag, { color: colors.deepTurquoise, backgroundColor: 'rgba(63,201,186,0.14)' }]}>{t('coach.missing.at_home', { count: missing.atHome })}</Text>
            <Text style={[styles.missingTag, { color: '#1A1503', backgroundColor: 'rgba(201,169,69,0.35)' }]}>{t('coach.missing.to_buy', { count: missing.names.length })}</Text>
          </View>
        ) : null}
        <Text style={[parts.text, { color: colors.text }]}>{t('coach.missing.found', { count: missing.names.length })}</Text>
        {missing.names.map((n) => (
          <Text key={n} style={[parts.sub, { color: colors.textSecondary }]}>
            {n}
          </Text>
        ))}
        <View style={parts.buttons}>
          <CoachAction label={t('coach.missing.add')} onPress={addMissing} disabled={busy || !missing.names.length} testID={`${testID}-add`} />
          <CoachAction label={t('common.cancel')} onPress={() => setMissing(null)} secondary testID={`${testID}-cancel`} />
        </View>
      </CoachCard>
    ) : (
      <View style={parts.buttons}>
        <CoachAction label={t('coach.missing.find')} onPress={() => findMissing(from, to)} secondary disabled={busy} testID={testID} />
      </View>
    );

  const workoutCard = (w: CoachWorkout) => {
    const first = w.exercises[0];
    const sub =
      w.status === 'planned'
        ? [t('coach.workout.exercises', { count: w.exercises.length }), first ? t('coach.today.starts_with', { title: exerciseTitle(first.title, i18n.language, first.ref) }) : null].filter(Boolean).join(' · ')
        : workoutSub(w);
    return (
      <View testID="coach-today-workout">
        <PhotoCard
          photos={first?.photos}
          fallback="happy"
          height={240}
          title={w.title}
          sub={sub}
          chipLeft={<PhotoChip label={t('coach.today.chip')} dot />}
          testID="coach-today-photo"
        />
        {w.status !== 'skipped' ? (
          <View style={[parts.buttons, styles.startRow]}>
            <CoachAction
              label={w.status === 'done' ? t('coach.workout.view') : t('coach.workout.start')}
              onPress={() => startWorkout(w)}
              secondary={w.status === 'done'}
              testID="coach-today-start"
            />
          </View>
        ) : null}
      </View>
    );
  };

  const stateCard = (d: Data) =>
    dayState(d.today) === 'rest' ? (
      <CoachCard testID="coach-today-rest">
        <LegramNote pose="encouraging" title={t('coach.rest.title')} sub={nextLine(t, locale, d.today?.restDay?.next)} size={72} testID="coach-today-rest-note" />
      </CoachCard>
    ) : (
      <CoachCard testID="coach-today-none">
        <LegramNote pose="waiting" title={t('coach.none.title', { name: d.link?.trainerName || t('coach.title') })} size={72} testID="coach-today-none-note" />
      </CoachCard>
    );

  const todayMealRow = (m: CoachMeal, i: number, meals: CoachMeal[]) => {
    const firstOfSlot = meals.findIndex((x) => x.slot === m.slot) === i;
    const lacking = firstOfSlot ? bySlot[m.slot]?.length ?? 0 : 0;
    return (
      <View key={`${m.slot}-${i}`} style={[styles.mealRow, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider } : null]} testID={`coach-meal-${i}`}>
        <View style={parts.body}>
          <Text style={[parts.title, { color: colors.text }]} numberOfLines={2}>
            {m.title}
          </Text>
          <Text style={[parts.sub, { color: colors.textSecondary }]}>
            {[t(`coach.slot.${m.slot}`), m.kcal != null ? t('coach.meal.kcal', { kcal: m.kcal }) : null, lacking ? t('coach.today.missing', { count: lacking }) : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {lacking ? <CoachAction label={t('coach.missing.add')} onPress={() => addMealMissing(m.slot)} small disabled={busy} testID={`coach-meal-${i}-add`} /> : null}
      </View>
    );
  };

  const renderToday = (d: Data) => {
    const w = d.today?.workout ?? null;
    const meals = d.today?.meals ?? [];
    const pending = d.today?.pendingMealPlan ?? null;
    return (
      <View testID="coach-tab-today">
        {w ? workoutCard(w) : stateCard(d)}
        {/* 18 Dec 2026: no meals card when the coach sends no meal plan at all. */}
        {meals.length || pending || !d.week || d.week.days.some((x) => x.meals.length) ? (
        <CoachCard testID="coach-today-meals">
          <View style={styles.cardHead}>
            <Text style={[parts.eyebrow, styles.headEyebrow, { color: colors.textTertiary }]}>{t('coach.today.meals_title').toUpperCase()}</Text>
            {pending ? <CoachAction label={t('coach.plan.add_week')} onPress={() => addToWeek(pending.id)} small disabled={busy} testID="coach-today-add-week" /> : null}
          </View>
          {pending ? (
            <Text style={[parts.sub, styles.pending, { color: colors.textSecondary }]} testID="coach-today-pending">
              {t('coach.plan.pending', { title: pending.title })}
            </Text>
          ) : null}
          {meals.length ? meals.map((m, i) => todayMealRow(m, i, meals)) : <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.today.no_meals')}</Text>}
        </CoachCard>
        ) : null}
        {proteinCard()}
        {d.link?.sharesCheckin || preview ? (
          <CoachCheckin weekStart={mondayOf(today)} coach={d.link?.trainerName || t('coach.title')} preview={!!preview} />
        ) : null}
      </View>
    );
  };

  /** Protein so far today against the trainer's goal; hidden when either is unknown. */
  const proteinCard = () => {
    const target = goal?.protein_g ?? null;
    if (!target || target <= 0 || !kcalToday || kcalToday.date !== today) return null;
    const eaten = Math.round(kcalToday.totals.protein_g);
    const left = Math.max(0, Math.round(target - eaten));
    const dayName = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    const bars = proteinWeek.filter((x) => x.date <= today).map((x) => ({ date: x.date, protein: x.date === today ? eaten : x.protein_g, label: dayName.format(new Date(`${x.date}T00:00:00Z`)) }));
    // Logged days before today in a row under 90 % of the goal, counted back from yesterday.
    let lowRun = 0;
    for (const b of [...bars].reverse().filter((x) => x.date < today)) { if (b.protein > 0 && b.protein < target * 0.9) lowRun += 1; else break; }
    return (
      <CoachCard testID="coach-today-protein">
        <View style={styles.proteinRow}>
          <CoachRing share={eaten / target} size={92} stroke={8} testID="coach-protein-ring">
            <Text style={[styles.proteinNumber, { color: colors.text }]}>{eaten}</Text>
            <Text style={[parts.sub, { color: colors.textSecondary }]}>{t('coach.protein.of', { target: Math.round(target) })}</Text>
          </CoachRing>
          <View style={styles.proteinText}>
            <Text style={[parts.heading, { color: colors.text }]}>{left > 0 ? t('coach.protein.left', { grams: left }) : t('coach.protein.done')}</Text>
            <Text style={[parts.sub, { color: colors.textSecondary }]}>{t('coach.protein.from_photos')}</Text>
          </View>
        </View>
        {bars.length ? (
          <View style={styles.weekBlock} testID="coach-protein-week">
            <Text style={[parts.eyebrow, { color: colors.textTertiary }]}>{t('coach.protein.this_week').toUpperCase()}</Text>
            <View style={styles.bars}>
              {bars.map((b) => (
                <View key={b.date} style={styles.barCol}>
                  <View style={[styles.barTrack, { backgroundColor: colors.cardBorder }]}>
                    <View style={[styles.barFill, { height: `${Math.min(100, Math.round((b.protein / target) * 100))}%`, backgroundColor: b.protein >= target * 0.9 ? colors.deepTurquoise : '#C9A945' }]} />
                  </View>
                  <Text style={[styles.barDay, { color: colors.textTertiary }]}>{b.label}</Text>
                </View>
              ))}
            </View>
            {lowRun >= 3 ? <Text style={[parts.sub, { color: colors.textSecondary }]}>{t('coach.protein.low_run', { count: lowRun })}</Text> : null}
          </View>
        ) : null}
        {left > 0 && proteinIdeas.length ? (
          <View style={styles.ideas} testID="coach-protein-ideas">
            <Text style={[parts.eyebrow, { color: colors.textTertiary }]}>{t('coach.protein.from_fridge').toUpperCase()}</Text>
            {proteinIdeas.map((i) => (
              <View key={i.id} style={styles.ideaRow}>
                <Text style={[parts.text, { color: colors.text, flex: 1 }]} numberOfLines={1}>{i.name}</Text>
                <Text style={[parts.sub, { color: colors.deepTurquoise }]}>{t('coach.protein.per100', { grams: Math.round(i.protein_per_100g ?? 0) })}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <Text style={[styles.proteinPrivacy, { color: colors.textTertiary }]}>{t('coach.protein.only_totals', { name: data?.link?.trainerName || t('coach.title') })}</Text>
      </CoachCard>
    );
  };

  const renderPlan = (d: Data) => {
    const week = d.week;
    if (!week) return <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.empty.plan')}</Text>;
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    const tabs = week.days.map((x) => ({ key: x.date, label: weekday.format(new Date(`${x.date}T00:00:00Z`)) }));
    const selected = week.days.find((x) => x.date === day) ?? week.days[0];
    // 18 Dec 2026: today's workout (rotation, not dated by the trainer) also shows on today's tab.
    const todayW = d.today?.workout ?? null;
    const dayWorkouts = selected.date === today && todayW && !selected.workouts.some((x) => x.id === todayW.id)
      ? [todayW, ...selected.workouts]
      : selected.workouts;
    const to = addDays(week.from, 6);
    return (
      <View testID="coach-tab-plan">
        <View style={styles.strip}>
          <SegmentedTabs tabs={tabs} value={selected.date} onChange={setDay} compact testID="coach-week" />
        </View>
        <CoachCard eyebrow={t('coach.plan.day_eyebrow')} testID="coach-plan-day">
          {dayWorkouts.map(workoutRow)}
          {selected.meals.map(mealRow)}
          {!dayWorkouts.length && !selected.meals.length ? <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.plan.day_empty')}</Text> : null}
        </CoachCard>
        {week.pendingMealPlan ? (
          <CoachCard eyebrow={t('coach.today.meals_eyebrow')} testID="coach-plan-pending">
            <CoachRow icon="calendar-outline" title={t('coach.plan.pending', { title: week.pendingMealPlan.title })} />
            <View style={parts.buttons}>
              <CoachAction label={t('coach.plan.add_week')} onPress={() => addToWeek(week.pendingMealPlan!.id)} disabled={busy} testID="coach-plan-add-week" />
            </View>
          </CoachCard>
        ) : null}
        <CoachCard eyebrow={t('coach.plan.training_eyebrow')} testID="coach-plan-training">
          {week.training.length ? week.training.map(workoutRow) : <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.plan.no_training')}</Text>}
        </CoachCard>
        {week.days.some((x) => x.meals.length) ? <CoachCard testID="coach-plan-missing">{missingCard(week.from, to, 'coach-plan-missing-find')}</CoachCard> : null}
      </View>
    );
  };

  const renderProgress = (d: Data) => {
    const w = weightSummary(weighIns, today);
    const line = weightLine(w.weeks);
    const p = d.progress;
    const short = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const dateOf = (i: number) => (w.weeks[i] ? short.format(new Date(`${w.weeks[i].from}T00:00:00Z`)) : '');
    const shownFrom = line.points.length > 1 ? line.points[0].index : 0;
    const shownTo = line.points.length > 1 ? line.points[line.points.length - 1].index : w.weeks.length - 1;
    const axis: [string, string, string] =
      line.points.length > 1 ? [dateOf(shownFrom), shownTo - shownFrom >= 2 ? dateOf(Math.round((shownFrom + shownTo) / 2)) : '', dateOf(shownTo)] : [dateOf(0), dateOf(4), dateOf(shownTo)];
    const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${kg.format(Math.abs(n))}`;
    const latest = w.latest;

    const r = progressRing(d.week, p);
    const ring = { n: r.n, share: r.share, sub: r.kind === 'week' ? t('coach.progress.of_week', { total: r.total }) : r.kind === 'plan' ? t('coach.progress.of_plan', { total: r.total }) : t('coach.progress.this_week') };

    const done = doneDays(d.week);
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    const dots = weekDays(d.week?.from ?? mondayOf(today)).map((date) => ({
      date,
      label: weekday.format(new Date(`${date}T00:00:00Z`)),
      done: done.has(date),
      today: date === today,
    }));

    return (
      <View testID="coach-tab-progress">
        {latest || line.points.length ? (
        <CoachCard testID="coach-progress-weight">
          <Text style={[parts.eyebrow, { color: colors.textTertiary }]}>{t('coach.progress.weight_eyebrow').toUpperCase()}</Text>
          <View style={styles.weightHead}>
            {latest ? (
              <View style={styles.weightValue}>
                <Text style={[styles.weightNumber, { color: colors.text }]} testID="coach-progress-kg">
                  {kg.format(latest.kg)}
                </Text>
                <Text style={[parts.sub, { color: colors.textSecondary }]}>{t('coach.workout.unit_kg')}</Text>
              </View>
            ) : (
              <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.checkin.no_weight')}</Text>
            )}
            {line.change != null && line.weeks != null ? (
              <View style={[parts.pill, { borderColor: colors.cardBorder }]} testID="coach-progress-change">
                <Text style={[parts.pillText, { color: colors.textSecondary }]}>{t('coach.progress.change_weeks', { kg: signed(line.change), count: line.weeks })}</Text>
              </View>
            ) : null}
          </View>
          {line.points.length ? <WeightChart points={line.points} slots={w.weeks.length} labels={axis} testID="coach-progress-chart" /> : null}
        </CoachCard>
        ) : null /* 18 Dec 2026: no weigh-ins yet is said once, in the check-in card. */}
        <CoachCard eyebrow={t('coach.checkin.eyebrow')} testID="coach-progress-checkin">
          <CoachRow
            icon="scale-outline"
            title={latest ? t('coach.checkin.latest', { kg: kg.format(latest.kg) }) : t('coach.checkin.no_weight')}
            sub={d.link?.sharesWeight ? t('coach.checkin.shared') : t('coach.checkin.not_shared')}
          />
          <CoachRow icon="camera-outline" title={t('coach.checkin.photos', { count: photos.length })} sub={t('coach.checkin.photos_local')} />
          <CoachRow icon="calendar-outline" title={t('coach.progress.checkins_week', { count: checkInsThisWeek(weighIns, photos, today) })} />
          <View style={parts.buttons}>
            <CoachAction label={t('coach.checkin.log_weight')} onPress={() => setWeightOpen(true)} testID="coach-checkin-weight" />
            <CoachAction label={t('coach.checkin.add_photo')} onPress={takePhoto} secondary disabled={busy} testID="coach-checkin-photo" />
          </View>
        </CoachCard>
        <CoachCard testID="coach-progress-training">
          <View style={styles.ringCard}>
            <CoachRing share={ring.share} size={104} stroke={8} testID="coach-progress-ring">
              {ring.n > 0 ? <Text style={[styles.ringNumber, { color: colors.text }]} testID="coach-progress-ring-n">{ring.n}</Text> : null}
            </CoachRing>
            <Text style={[parts.heading, styles.ringTitle, { color: colors.text }]}>{t('coach.progress.workouts')}</Text>
            <Text style={[parts.sub, { color: colors.textSecondary }]} testID="coach-progress-ring-sub">
              {ring.n > 0 ? ring.sub : t('coach.progress.first_session')}
            </Text>
          </View>
        </CoachCard>
        <CoachCard testID="coach-progress-week">
          <Text style={[parts.eyebrow, { color: colors.textTertiary }]}>{t('coach.progress.this_week_eyebrow').toUpperCase()}</Text>
          <WeekDots days={dots} testID="coach-progress-dots" />
        </CoachCard>
      </View>
    );
  };

  const renderMessages = (d: Data) => {
    const latest = (d.messages ?? []).slice(-SHOWN_MESSAGES).reverse();
    return (
      <View testID="coach-tab-messages">
        <CoachCard eyebrow={t('coach.messages.eyebrow')} testID="coach-messages">
          {latest.length ? (
            latest.map((m) => (
              <CoachRow
                key={m.id}
                icon={m.sender === 'client' ? 'person-outline' : 'chatbubble-outline'}
                title={messageText(m) ?? t('coach.messages.card')}
                sub={m.sender === 'client' ? t('coach.messages.you') : d.link?.trainerName ?? null}
              />
            ))
          ) : d.messages ? (
            <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.messages.empty')}</Text>
          ) : null}
          <View style={parts.buttons}>
            <CoachAction label={t('coach.messages.open')} onPress={() => (preview ? undefined : navigation.navigate('TrainerThread'))} testID="coach-messages-open" />
          </View>
        </CoachCard>
      </View>
    );
  };

  const body = () => {
    if (!data) {
      if (off) {
        return (
          <CoachCard testID="coach-off">
            <LegramNote pose="waiting" title={t('coach.empty.waiting')} size={72} testID="coach-off-note" />
          </CoachCard>
        );
      }
      return failed ? (
        <CoachCard testID="coach-failed">
          <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.empty.failed')}</Text>
          <View style={parts.buttons}>
            <CoachAction label={t('coach.retry')} onPress={() => void load()} testID="coach-retry" />
          </View>
        </CoachCard>
      ) : null;
    }
    if (!data.link) {
      return (
        <CoachCard testID="coach-not-linked">
          <Text style={[parts.text, { color: colors.textSecondary }]}>{t('coach.empty.not_linked')}</Text>
          <View style={parts.buttons}>
            <CoachAction label={t('coach.connect')} onPress={() => navigation.navigate('Trainer')} testID="coach-connect" />
          </View>
        </CoachCard>
      );
    }
    if (tab === 'plan') return renderPlan(data);
    if (tab === 'progress') return renderProgress(data);
    if (tab === 'messages') return renderMessages(data);
    return renderToday(data);
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="coach-space">
          <View style={styles.top}>
            <TouchableOpacity
              onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main'))}
              style={[styles.back, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID="coach-back"
            >
              <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <View style={styles.head}>
            <Image source={legram('happy')} style={styles.headLegram} contentFit="contain" accessible={false} testID="coach-head-legram" />
            <View style={parts.body}>
              <Text style={[parts.eyebrow, styles.headEyebrow, { color: colors.textTertiary }]}>{t('coach.eyebrow').toUpperCase()}</Text>
              <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header" numberOfLines={1}>
                {data?.link?.trainerName || t('coach.title')}
              </Text>
            </View>
          </View>
          {data?.link ? (
            <View style={styles.tabs}>
              <SegmentedTabs tabs={TABS.map((key) => ({ key, label: t(`coach.tab.${key}`) }))} value={tab} onChange={(k) => { setTab(k); setNotice(null); setMissing(null); }} testID="coach-tabs" />
            </View>
          ) : null}
          {notice ? (
            <Text style={[styles.notice, { color: colors.textSecondary }]} accessibilityLiveRegion="polite" testID="coach-notice">
              {notice}
            </Text>
          ) : null}
          {body()}
        </ScrollView>
      </SafeAreaView>
      <LogWeightSheet visible={weightOpen} goal={goal} onClose={closeWeight} />
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  weekBlock: { marginTop: spacing.base, gap: spacing.sm },
  bars: { flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-end' },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  barTrack: { width: '100%', height: 72, borderRadius: 10, overflow: 'hidden', justifyContent: 'flex-end' },
  barFill: { width: '100%', borderRadius: 10 },
  barDay: { ...textStyles.caption },
  ideas: { marginTop: spacing.base, gap: spacing.xs },
  ideaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  proteinPrivacy: { ...textStyles.caption, marginTop: spacing.base },
  proteinRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  proteinText: { flex: 1, gap: spacing.xs },
  proteinNumber: { ...textStyles.h2, fontWeight: '700' },
  missingTags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.xs },
  missingTag: { ...textStyles.caption, fontWeight: '600', overflow: 'hidden', borderRadius: 999, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  back: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { ...textStyles.h1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headLegram: { width: 52, height: 52 },
  headEyebrow: { marginBottom: 0 },
  tabs: { marginTop: spacing.lg, marginBottom: spacing.lg },
  strip: { marginBottom: spacing.base },
  notice: { ...textStyles.caption, marginBottom: spacing.md },
  startRow: { marginTop: 0, marginBottom: spacing.base },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36, marginBottom: spacing.sm },
  pending: { marginBottom: spacing.sm },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  weightHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  weightValue: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  weightNumber: { ...textStyles.display },
  ringCard: { alignItems: 'center', paddingVertical: spacing.sm },
  ringNumber: { ...textStyles.h2, fontWeight: '700' },
  ringTitle: { marginTop: spacing.md },
});
