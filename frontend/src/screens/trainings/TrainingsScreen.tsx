/**
 * Trainings (17 Nov 2026), opened from the Holo hub's chip: the plan the
 * person started, and four quiet choices (goal, place, days, level) that pick
 * a plan from the Legram library (`/api/plans/library/training`, Premium).
 * Below Premium the same choices lead to the plans page.
 */
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { LineIcon } from '@/components/lux/LineIcon';
import { ExerciseMotion, hasExerciseMedia } from '@/components/trainings/ExerciseMotion';
import { todayInPlan } from '@/components/trainings/TrainingHomeCard';
import { intlLocale } from '@/i18n/intlLocale';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Chips, Eyebrow, LuxCard, LuxSheet, Pill, RoundButton, Segmented, useInsets, useLux } from '@/components/lux/kit';
import { TrainingPlanCard } from '@/components/trainings/TrainingPlanCard';
import { currentWeek, fetchTrainingPlan, useActivePlan, weekdayName, weekdayOf, type PlanSource, type TrainingPlan } from '@/trainings/plans';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';

type Goal = TrainingPlan['goal'];
type Place = TrainingPlan['place'];
type Level = TrainingPlan['level'];

export default function TrainingsScreen() {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const insets = useInsets();
  const navigation = useNavigation<any>();
  const isPremium = useSubscriptionStore((s) => normalizePlanId(s.planId)) === 'premium';
  const active = useActivePlan((s) => s.plan);
  const activeSource = useActivePlan((s) => s.source);
  const stop = useActivePlan((s) => s.stop);
  const saved = useActivePlan((s) => s.saved ?? []);

  const [goal, setGoal] = useState<Goal>('fitness');
  const [place, setPlace] = useState<Place>('dumbbells');
  const [days, setDays] = useState('3');
  const [level, setLevel] = useState<Level>('beginner');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<{ plan: TrainingPlan; source: PlanSource } | null>(null);
  const [error, setError] = useState<'none' | 'network' | null>(null);
  const [finderOpen, setFinderOpen] = useState(false);
  const [openSaved, setOpenSaved] = useState<string | null>(null);
  const startedAt = useActivePlan((s) => s.startedAt);
  const sessions = useActivePlan((s) => s.sessions);

  const pick = async () => {
    if (!isPremium) {
      navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'trainings', requiredPlan: 'premium' });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetchTrainingPlan({ goal, place, days: Number(days), level });
      if (res.ok) {
        setFound({ plan: res.plan, source: res.source });
        setFinderOpen(false);
      }
      else if (res.reason === 'premium') navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'trainings', requiredPlan: 'premium' });
      else setError(res.reason);
    } finally {
      setBusy(false);
    }
  };

  const mealsAsk = () => navigation.navigate('HoloTopicChat', { topic: 'meal_plan' });
  const goals: Goal[] = ['strength', 'muscle', 'fat_loss', 'fitness', 'mobility'];

  // Board B (17 Nov 2026): the week first, the plan's progress in gold, the
  // next session in motion, saved plans as photo cards; choosing a new plan
  // moves into a sheet.
  const locale = intlLocale(i18n?.language ?? 'en');
  const week = active ? currentWeek(startedAt, active.weeks) : 1;
  const nextInfo = active ? todayInPlan(active) : null;
  const nextIdx = nextInfo ? nextInfo.today ?? nextInfo.next : 0;
  const nextDay = active?.days?.[nextIdx];
  const trainDays = active ? active.days.map((_, i) => weekdayOf(i, active.days_per_week)) : [];
  const todayWd = (new Date().getDay() + 6) % 7;
  const savedOthers = saved.filter((x) => x.plan.id !== active?.id);
  const kindOf = (k: string) => t(`holoChatV2.plan.kind.${k}`, { defaultValue: k });

  const finder = (
    <View>
      <Text style={[styles.label, { color: p.muted }]}>{t('kcalV2.goal.goal')}</Text>
      <Chips items={goals.map((g) => ({ key: g, label: t(`holoChatV2.plan.goal.${g}`) }))} value={goal} onChange={setGoal} testID="trainings-goal" />
      <Text style={[styles.label, { color: p.muted }]}>{t('trainings.place')}</Text>
      <Segmented items={(['bodyweight', 'dumbbells', 'gym'] as Place[]).map((k) => ({ key: k, label: t(`holoChatV2.plan.place.${k}`) }))} value={place} onChange={setPlace} testID="trainings-place" />
      <Text style={[styles.label, { color: p.muted }]}>{t('trainings.days')}</Text>
      <Segmented items={['2', '3', '4', '5'].map((k) => ({ key: k, label: `${k}×` }))} value={days} onChange={setDays} testID="trainings-days" />
      <Text style={[styles.label, { color: p.muted }]}>{t('trainings.level')}</Text>
      <Segmented items={(['beginner', 'intermediate', 'advanced'] as Level[]).map((k) => ({ key: k, label: t(`holoChatV2.plan.level.${k}`) }))} value={level} onChange={setLevel} testID="trainings-level" />
      <Pill label={isPremium ? t('trainings.show') : t('trainings.premium')} onPress={pick} disabled={busy} style={{ marginTop: 20 }} testID="trainings-pick" />
      {busy ? <ActivityIndicator color={p.teal} style={{ marginTop: 16 }} /> : null}
      {error ? (
        <LuxCard style={{ marginTop: 16 }}>
          <Text style={{ color: p.soft, fontSize: 13 }}>{t(error === 'none' ? 'trainings.none' : 'trainings.network')}</Text>
        </LuxCard>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1 }} testID="trainings">
      <ScreenBackground>
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="trainings-back" />
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: p.tealSoft }]}>HOLO</Text>
            <Text style={[styles.title, { color: p.ink }]}>{t('holoTopics.chips.trainings')}</Text>
          </View>
          {active ? (
            <View style={[styles.ring, { borderColor: p.dark ? '#262A29' : 'rgba(46,196,182,0.18)' }]} accessibilityLabel={t('trainings.week_of', { n: week, count: active.weeks })} testID="trainings-ring">
              <View style={[styles.ringFill, { borderColor: p.dark ? p.gold : '#2EC4B6', transform: [{ rotate: `${Math.round((week / active.weeks) * 360) - 45}deg` }] }]} />
              <Text style={[styles.ringText, { color: p.dark ? p.gold : '#1F9E93' }]}>{`${week}/${active.weeks}`}</Text>
            </View>
          ) : (
            <View style={{ width: 44 }} />
          )}
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 60 + insets.bottom }} showsVerticalScrollIndicator={false}>
          {active && nextDay ? (
            <View style={styles.block}>
              <View style={styles.weekRow} testID="trainings-week">
                {[0, 1, 2, 3, 4, 5, 6].map((wd) => {
                  const di = trainDays.indexOf(wd);
                  const isTrain = di >= 0;
                  const doneCount = isTrain ? (sessions[`${week}-${di}`] ?? []).length : 0;
                  const isDone = isTrain && doneCount >= active.days[di].items.length;
                  const isToday = wd === todayWd;
                  return (
                    <View key={wd} style={styles.wd}>
                      <View
                        style={[
                          styles.wdDot,
                          { borderColor: p.dark ? '#2A2E2D' : '#E2DED5' },
                          isDone && { backgroundColor: p.teal, borderColor: p.teal },
                          isToday && !isDone && { borderColor: p.tealSoft, shadowColor: p.teal, shadowOpacity: 0.6, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
                        ]}
                      >
                        {isDone ? <LineIcon name="check" size={12} color="#062523" strokeWidth={2.2} /> : <Text style={{ fontSize: 11, color: isTrain ? p.ink : p.faint }}>{isTrain ? '●' : '·'}</Text>}
                      </View>
                      <Text style={[styles.wdText, { color: isToday ? p.ink : p.muted }]}>{weekdayName(wd, locale)}</Text>
                    </View>
                  );
                })}
              </View>

              <View style={styles.hero} testID="trainings-next">
                {hasExerciseMedia(nextDay.items[0]?.ref) ? <ExerciseMotion exRef={nextDay.items[0].ref} radius={0} style={StyleSheet.absoluteFill} /> : null}
                <LinearGradient colors={['rgba(11,12,12,0)', 'rgba(11,12,12,0.3)', 'rgba(11,12,12,0.92)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
                <View style={styles.heroOver}>
                  <Text style={styles.heroEyebrow}>{(nextInfo?.today != null ? t('trainings.today') : t('trainings.next_on', { day: weekdayName(weekdayOf(nextIdx, active.days_per_week), locale, 'long') })).toUpperCase()}</Text>
                  <Text style={styles.heroTitle}>{kindOf(nextDay.kind)}</Text>
                  <View style={styles.heroRow}>
                    <Text style={styles.heroMeta}>{t('holoChatV2.plan.day_detail', { count: nextDay.items.length, minutes: nextDay.minutes })}</Text>
                    <Pill small label={t('trainings.start_short')} onPress={() => navigation.navigate('Workout', { plan: active, day: nextIdx, source: activeSource })} style={{ height: 36, paddingHorizontal: 18 }} testID="trainings-next-start" />
                  </View>
                </View>
              </View>

              <Eyebrow text={t('trainings.yours')} style={styles.eyebrowGap} />
              <TrainingPlanCard plan={active} source={activeSource} onMeals={mealsAsk} testID="trainings-active" />
              <Pill small kind="ghost" label={t('trainings.stop')} onPress={stop} style={styles.stop} testID="trainings-stop" />
            </View>
          ) : null}

          <View style={styles.block} testID="trainings-saved">
            <Eyebrow text={t('trainings.saved')} style={styles.eyebrowGap} />
            {savedOthers.length === 0 ? (
              <LuxCard>
                <Text style={{ color: p.muted, fontSize: 13, lineHeight: 19 }} testID="trainings-saved-empty">{t('trainings.saved_empty')}</Text>
              </LuxCard>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                {savedOthers.map((x) => {
                  const ref = x.plan.days[0]?.items[0]?.ref;
                  return (
                    <TouchableOpacity key={x.plan.id} style={styles.savedCard} onPress={() => setOpenSaved(x.plan.id)} accessibilityRole="button" testID={`trainings-saved-${x.plan.id}`}>
                      <View style={styles.savedPhoto}>{hasExerciseMedia(ref) ? <ExerciseMotion exRef={ref!} still radius={16} style={StyleSheet.absoluteFill} /> : null}</View>
                      <Text style={[styles.savedTitle, { color: p.ink }]} numberOfLines={1}>
                        {t('trainings.plan_name', { goal: t(`holoChatV2.plan.goal.${x.plan.goal}`, { defaultValue: x.plan.goal }), count: x.plan.weeks })}
                      </Text>
                      <Text style={[styles.savedMeta, { color: p.muted }]}>{`${t(`holoChatV2.plan.place.${x.plan.place}`, { defaultValue: x.plan.place })} · ${x.plan.days_per_week}×`}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
            {savedOthers
              .filter((x) => x.plan.id === openSaved)
              .map((x) => (
                <View key={x.plan.id} style={{ marginTop: 14 }}>
                  <TrainingPlanCard plan={x.plan} source={x.source} onMeals={mealsAsk} testID={`trainings-saved-card-${x.plan.id}`} />
                </View>
              ))}
          </View>

          <View style={styles.block}>
            {active ? (
              <Pill kind="ghost" label={t('trainings.find_new')} onPress={() => setFinderOpen(true)} style={{ marginTop: 22, alignSelf: 'flex-start' }} testID="trainings-find" />
            ) : (
              <>
                <Eyebrow text={t('trainings.find')} style={styles.eyebrowGap} />
                {finder}
              </>
            )}
            {found ? (
              <View style={{ marginTop: 18 }}>
                <TrainingPlanCard plan={found.plan} source={found.source} onMeals={mealsAsk} testID="trainings-found" />
              </View>
            ) : null}
          </View>
        </ScrollView>
        <LuxSheet visible={finderOpen} onClose={() => setFinderOpen(false)} title={t('trainings.find')} testID="trainings-finder">
          {finder}
        </LuxSheet>
      </ScreenBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8 },
  headerText: { flex: 1, alignItems: 'center' },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '600', marginTop: 4 },
  block: { marginHorizontal: 16, marginTop: 8 },
  eyebrowGap: { marginTop: 18, marginBottom: 10, marginLeft: 8 },
  label: { fontSize: 13, marginTop: 16, marginBottom: 8, marginLeft: 4 },
  stop: { alignSelf: 'center', marginTop: 12 },
  ring: { width: 48, height: 48, borderRadius: 24, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  ringFill: { position: 'absolute', top: -3, left: -3, width: 48, height: 48, borderRadius: 24, borderWidth: 3, borderLeftColor: 'transparent', borderBottomColor: 'transparent' },
  ringText: { fontSize: 11, fontWeight: '600' },
  weekRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
  wd: { alignItems: 'center', gap: 6, flex: 1 },
  wdDot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  wdText: { fontSize: 10 },
  hero: { height: 230, borderRadius: 26, overflow: 'hidden', marginTop: 18, backgroundColor: '#3A3A38', justifyContent: 'flex-end' },
  heroOver: { padding: 18 },
  heroEyebrow: { fontSize: 10, letterSpacing: 2.2, fontWeight: '600', color: '#5ED6CB' },
  heroTitle: { fontSize: 22, fontWeight: '600', color: '#F4F2EC', marginTop: 6, letterSpacing: -0.3 },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  heroMeta: { fontSize: 12, color: 'rgba(244,242,236,0.78)' },
  savedCard: { width: 168 },
  savedPhoto: { height: 96, borderRadius: 16, overflow: 'hidden', backgroundColor: '#3A3A38' },
  savedTitle: { fontSize: 14, fontWeight: '500', marginTop: 8 },
  savedMeta: { fontSize: 11, marginTop: 2 },
});
