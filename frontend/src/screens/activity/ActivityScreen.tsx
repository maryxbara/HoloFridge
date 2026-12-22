/**
 * Activity page (13 Oct, Mariia; mockups `docs/screens/redesign/activity-page.png`
 * frame A and `activity-page-v2.png` frames A–B): what the Activity widget opens. Today's steps, active kcal and
 * workouts from Apple Health / Health Connect with the source and last read;
 * the last seven days as bars (steps or active kcal); the workouts the user
 * logged by hand with their kcal estimate; the weight goal with Holo's
 * suggested daily kcal and Apply; and "Ask Holo for my activity report".
 *
 * Standard+ (Free lands on the plan page, as the kcal pages do). Health values
 * stay on the phone (A7): this page reads the on-device cache and the local
 * workout log; the only server calls are the weight goal (kcal goal row) and,
 * through the Connect card, the health consent flow. Not connected: the hero
 * card is the widget's "Connect" empty state, the week card is hidden, the
 * other two cards still work.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { scrollActivityProps } from '@/hooks/scrollActivity';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import type { RootStackParamList } from '@/navigation/types';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { AnswerNote } from '@/components/holo/chatV2/AnswerPrimitives';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { topicHoloImage } from '@/holo/topics';
import { BarChart, StatTiles } from '@/analytics/AnalyticsParts';
import Svg, { Circle } from 'react-native-svg';
import { useAnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { formatAgo, WIDGET_ICONS } from '@/widgets/WidgetFrame';
import { OpeningBubble } from '@/components/holo/chatV2/ScopedChatParts';
import { useActivityWidgetData } from '@/widgets/data/activity';
import { openHealthConnection } from '@/health/flow';
import { useActivityCache } from '@/health';
import { activityAnalytics } from '@/health/report';
import { useWorkoutLog, workoutsOn, workoutTotals, WORKOUT_TYPES, type WorkoutEntry, type WorkoutType } from '@/health/workouts';
import { useLoggedWorkouts } from '@/health/useLoggedWorkouts';
import { useWeightGoalStart, weightProgress } from '@/health/weightGoalStart';
import { latestWeighIn, useWeightLog, weightChange } from '@/health/weightLog';
import { localDate } from '@/kcal/helpers';
import { useKcalStore } from '@/kcal/useKcalStore';
import { borderRadius, spacing, textStyles } from '@/theme';
import { AddWorkoutSheet } from './AddWorkoutSheet';
import { WeightGoalSheet } from './WeightGoalSheet';
import { LogWeightSheet } from './LogWeightSheet';
import { Chip, Eyebrow, LinkText, ProgressTrack, SwipeToRemove, WORKOUT_ICONS } from './parts';
import { FitText } from '@/components/ui/FitText';

export const HOLO_ACTIVITY = topicHoloImage('activity');
const HOLO_SIZE = 34;
export const ACTIVITY_PLAN_PARAMS = {
  source: 'locked_feature',
  sourceFeature: 'activity',
  requiredPlan: 'standard',
} as const;

type WeekMetric = 'steps' | 'kcal';

const STEP_GOAL = 10000;
const GOLD = '#D9C08A';
/** Today's steps in a thin ring; the figure inside, "of 10,000" under it. */
const StepsRing: React.FC<{ steps: number | null }> = ({ steps }) => {
  const { t, i18n } = useTranslation();
  const colors = useTheme().colors;
  const SIZE = 112;
  const W = 3;
  const r = (SIZE - W) / 2;
  const c = 2 * Math.PI * r;
  const p = steps != null ? Math.min(1, steps / STEP_GOAL) : 0;
  const reached = p >= 1;
  return (
    <View style={styles.ring} testID="activity-steps-ring">
      <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={r} stroke={colors.divider} strokeWidth={W} fill="none" />
        {p > 0 ? (
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={r} stroke={reached ? GOLD : colors.deepTurquoise} strokeWidth={W} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} rotation={-90} origin={`${SIZE / 2}, ${SIZE / 2}`} />
        ) : null}
      </Svg>
      <Text style={[styles.ringValue, { color: steps != null ? colors.text : colors.textTertiary }]} numberOfLines={1} adjustsFontSizeToFit>
        {steps != null ? steps.toLocaleString(i18n?.language) : '0'}
      </Text>
      <Text style={[styles.ringLabel, { color: colors.textTertiary }]} numberOfLines={1}>
        {t('activity.of_goal', { goal: STEP_GOAL.toLocaleString(i18n?.language) })}
      </Text>
    </View>
  );
};


/** Standard+ only: Free is sent to the plan page, like the kcal pages (`useKcalPlanGate`). */
export function useActivityPlanGate(): boolean {
  const navigation = useNavigation<any>();
  const below = useSubscriptionStore((s) => normalizePlanId(s.planId) === 'free');
  useEffect(() => {
    if (!below) return;
    if (typeof navigation.replace === 'function') navigation.replace('Pricing', ACTIVITY_PLAN_PARAMS);
    else navigation.navigate('Pricing', ACTIVITY_PLAN_PARAMS);
  }, [below, navigation]);
  return below;
}

export const ActivityScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'Activity'>>();
  const colors = useTheme().colors;
  const isFocused = useSafeIsFocused();
  const reduceMotion = useReduceMotion();
  const format = useAnalyticsFormat();
  const belowPlan = useActivityPlanGate();
  const data = useActivityWidgetData({ fullReadOnOpen: true });
  const cachedDays = useActivityCache((s) => s.days);
  const entries = useLoggedWorkouts();
  const removeEntry = useWorkoutLog((s) => s.remove);
  const goal = useKcalStore((s) => s.goal);
  const loadGoal = useKcalStore((s) => s.loadGoal);
  const [metric, setMetric] = useState<WeekMetric>('steps');
  const [selected, setSelected] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState<{ type?: WorkoutType } | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const weighIns = useWeightLog((s) => s.entries);

  // The goal row carries the measurements and the weight goal; the day endpoint does not, so fetch the row when the page opens.
  useEffect(() => {
    if (isFocused && !belowPlan) loadGoal().catch(() => {});
  }, [isFocused, belowPlan, loadGoal]);

  // The report's tip action lands here with a sheet to open; open it once and clear the param.
  const wanted = route.params?.open;
  useEffect(() => {
    if (!wanted || belowPlan) return;
    if (wanted === 'addWorkout') setAddOpen({ type: route.params?.workoutType });
    else setGoalOpen(true);
    navigation.setParams({ open: undefined, workoutType: undefined });
  }, [wanted, belowPlan, route.params?.workoutType, navigation]);

  const today = localDate();
  const todayLogged = useMemo(() => workoutsOn(entries, today), [entries, today]);
  const loggedTotals = useMemo(() => workoutTotals(todayLogged), [todayLogged]);
  const startKg = useWeightGoalStart((s) => s.startKg);
  const startGoalKg = useWeightGoalStart((s) => s.goalKg);
  const analytics = useMemo(() => activityAnalytics(cachedDays, entries), [cachedDays, entries]);
  const week = analytics.current;
  const bars = useMemo(
    () =>
      week.series.map((d) => ({
        value: (metric === 'steps' ? d.steps : d.activeKcal) ?? 0,
        label: format.weekdayLetter(d.date),
        present: (metric === 'steps' ? d.steps : d.activeKcal) != null,
      })),
    [week.series, metric, format],
  );
  const tooltip = (i: number) => {
    const d = week.series[i];
    const v = metric === 'steps' ? d.steps : d.activeKcal;
    if (v == null) return `${format.weekday(d.date)} · ${t('activity.no_samples')}`;
    return `${format.weekday(d.date)} · ${metric === 'steps' ? t('widgets.activity.steps', { count: v }) : t('widgets.activity.active_kcal', { count: v })}`;
  };

  const connected = data.status !== 'empty' || ('connected' in data && data.connected);
  const permissionLost = data.status === 'permission_lost';
  const hasHero = 'activeKcal' in data;

  const confirmRemove = (e: WorkoutEntry) => {
    Alert.alert(t('activity.logged.remove_title'), t('activity.logged.remove_body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => removeEntry(e.id),
      },
    ]);
  };

  const askHolo = () => navigation.navigate('AnalyticsChat', { scope: 'activity' });

  if (belowPlan) return <ScreenBackground>{null}</ScreenBackground>;

  const connectStrip = (label: string) => (
    <TouchableOpacity onPress={() => openHealthConnection(navigation)} style={[styles.strip, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} accessibilityRole="button" testID="activity-connect">
      <Ionicons name={WIDGET_ICONS.activity} size={18} color={colors.deepTurquoise} />
      <Text style={[styles.stripText, { color: colors.text }]} numberOfLines={2}>
        {label}
      </Text>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </TouchableOpacity>
  );

  const hero = (() => {
    if (!connected || permissionLost) {
      // Workouts logged by hand carry the hero until a health app is connected (v2 mockup, frame A).
      if (todayLogged.length > 0) {
        return (
          <>
            <Card style={styles.card} padding={spacing.base}>
              <View style={styles.heroRow}>
                <View style={styles.heroBody}>
                  <Eyebrow text={t('activity.hero.logged_today')} />
                  <Text style={[styles.heroValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit testID="activity-logged-hero">
                    {loggedTotals.kcal != null
                      ? t('activity.kcal_estimate', {
                          count: loggedTotals.kcal,
                        })
                      : t('widgets.activity.minutes', {
                          count: loggedTotals.minutes,
                        })}
                  </Text>
                  <Text style={[styles.heroLine, { color: colors.textSecondary }]}>
                    {[
                      t('widgets.activity.workouts', {
                        count: loggedTotals.count,
                      }),
                      t('widgets.activity.minutes', {
                        count: loggedTotals.minutes,
                      }),
                      goal?.kcal_target ? t('activity.hero.counted') : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <HoloDisc size={36} imageSource={HOLO_ACTIVITY} />
              </View>
              <View style={styles.tiles}>
                <StatTiles
                  tiles={[
                    {
                      key: 'workouts',
                      label: t('activity.tiles.workouts'),
                      value: String(loggedTotals.count),
                    },
                    {
                      key: 'minutes',
                      label: t('activity.tiles.minutes'),
                      value: String(loggedTotals.minutes),
                    },
                    {
                      key: 'steps',
                      label: t('activity.metric.steps'),
                      value: '—',
                    },
                  ]}
                  testID="activity-logged-tiles"
                />
              </View>
            </Card>
            {connectStrip(t(permissionLost ? 'widgets.activity.permission_lost' : 'activity.hero.connect'))}
          </>
        );
      }
      // Holo says it the way he does in the chats (OpeningBubble), with the Connect strip as the action.
      return (
        <>
          <OpeningBubble
            title={t(permissionLost ? 'widgets.activity.lost_title' : 'widgets.activity.empty_title')}
            subtitle={t(permissionLost ? 'widgets.activity.permission_lost' : 'widgets.activity.empty_line')}
            holoImage={HOLO_ACTIVITY}
            style={styles.opening}
            testID="activity-empty"
          />
          {connectStrip(t(permissionLost ? 'widgets.activity.reconnect' : 'widgets.activity.connect'))}
        </>
      );
    }
    if (data.status === 'loading' || !hasHero) {
      if (data.status === 'empty') {
        return <OpeningBubble title={t('activity.today_empty_title')} subtitle={t('activity.empty')} holoImage={HOLO_ACTIVITY} style={styles.opening} testID="activity-today-empty" />;
      }
      return <ActivityIndicator color={colors.deepTurquoise} style={styles.loading} testID="activity-loading" />;
    }
    const totalActiveKcal = (data.activeKcal ?? 0) + (loggedTotals.kcal ?? 0);
    const detail: string[] = [totalActiveKcal > 0 ? t('widgets.activity.active_kcal', { count: totalActiveKcal }) : t('widgets.activity.no_kcal')];
    if (data.workouts != null && data.workouts > 0) {
      detail.push(t('widgets.activity.workouts', { count: data.workouts }));
      if (data.workoutMinutes != null && data.workoutMinutes > 0) detail.push(t('widgets.activity.minutes', { count: data.workoutMinutes }));
    }
    const source = [t(`widgets.activity.source.${data.source}`), data.updatedAt ? formatAgo(t, data.updatedAt) : null].filter(Boolean).join(' · ');
    return (
      <Card style={styles.card} padding={spacing.base}>
        <View style={styles.heroRow}>
          {/* Lux (18 Nov 2026): today's steps as a thin ring toward 10,000, gold when reached. */}
          <StepsRing steps={data.steps} />
          <View style={styles.heroBody}>
            <Text style={[styles.heroLine, { color: colors.text }]} numberOfLines={2} testID="activity-steps">
              {data.steps != null ? t('widgets.activity.steps', { count: data.steps }) : t('activity.no_steps_today')}
            </Text>
            <Text style={[styles.heroLine, { color: colors.textSecondary }]}>{detail.join(' · ')}</Text>
            {data.partial ? <Text style={[styles.heroLine, { color: colors.textTertiary }]}>{t('widgets.activity.partial')}</Text> : null}
            <Text style={[styles.source, { color: colors.textTertiary }]} numberOfLines={2} testID="activity-source">
              {source}
            </Text>
          </View>
          <HoloDisc size={36} imageSource={HOLO_ACTIVITY} />
        </View>
        <View style={styles.tiles}>
          <StatTiles
            tiles={[
              {
                key: 'kcal',
                label: t('activity.tiles.active_kcal_today'),
                value: totalActiveKcal > 0 ? format.count(totalActiveKcal) : '—',
              },
              {
                key: 'workouts',
                label: t('activity.tiles.workouts'),
                value: String((data.workouts ?? 0) + loggedTotals.count),
              },
              {
                key: 'minutes',
                label: t('activity.tiles.minutes'),
                value: String((data.workoutMinutes ?? 0) + loggedTotals.minutes),
              },
            ]}
            testID="activity-hero-tiles"
          />
        </View>
      </Card>
    );
  })();

  const weightGoal = goal?.goal_weight_kg != null && goal.weight_kg != null ? goal : null;
  const suggestion = weightGoal?.weight_goal ?? null;
  // The latest weigh-in on this phone leads; the row's weight is the fallback.
  const latest = latestWeighIn(weighIns);
  const currentKg = latest?.kg ?? weightGoal?.weight_kg ?? null;
  const change = weightChange(weighIns);
  const progress = weightGoal && currentKg != null ? weightProgress({ startKg, goalKg: startGoalKg }, currentKg, weightGoal.goal_weight_kg!) : null;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <SettingsPageHeader eyebrow={t('widgets.names.activity')} title={t('activity.title')} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="activity" />
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} {...scrollActivityProps}>
          {hero}

          {connected && !permissionLost && hasHero ? (
            <Card style={styles.card} padding={spacing.base}>
              <Eyebrow
                text={t('widgets.activity.week')}
                right={
                  <View style={styles.metricTabs}>
                    <SegmentedTabs
                      tabs={[
                        { key: 'steps', label: t('activity.metric.steps') },
                        { key: 'kcal', label: t('activity.metric.kcal') },
                      ]}
                      value={metric}
                      onChange={(k) => {
                        setMetric(k);
                        setSelected(null);
                      }}
                      compact
                      testID="activity-week-metric"
                    />
                  </View>
                }
              />
              {bars.some((b) => (b.value ?? 0) > 0) ? (
                <BarChart bars={bars} height={72} tooltip={tooltip} selected={selected} onSelect={setSelected} testID="activity-week-chart" />
              ) : (
                <Text style={[styles.quiet, { color: colors.textSecondary }]} testID="activity-week-empty">
                  {t('activity.week_empty')}
                </Text>
              )}
              <Text style={[styles.source, { color: colors.textTertiary }]} testID="activity-week-average">
                {metric === 'steps'
                  ? week.stepsAvg != null
                    ? t('widgets.activity.week_avg', { count: week.stepsAvg })
                    : t('widgets.activity.week')
                  : week.activeKcalAvg != null
                    ? t('activity.week_kcal_avg', { count: week.activeKcalAvg })
                    : t('widgets.activity.week')}
              </Text>
            </Card>
          ) : null}

          <Card style={styles.card} padding={spacing.base}>
            <Eyebrow text={t('activity.logged.title')} right={<LinkText label={t('activity.logged.add')} onPress={() => setAddOpen({})} testID="activity-add-workout" />} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow} testID="activity-quick-add">
              {WORKOUT_TYPES.map((k) => (
                <Chip key={k} label={t(`activity.types.${k}`)} icon={WORKOUT_ICONS[k]} on={false} onPress={() => setAddOpen({ type: k })} testID={`activity-quick-${k}`} />
              ))}
            </ScrollView>
            {todayLogged.length === 0 ? (
              <Text style={[styles.quiet, { color: colors.textSecondary }]} testID="activity-logged-empty">
                {t('activity.logged.empty')}
              </Text>
            ) : (
              todayLogged.map((e, i) => (
                <SwipeToRemove key={e.id} onRemove={() => removeEntry(e.id)} label={t('common.delete')}>
                  <TouchableOpacity
                    onLongPress={() => confirmRemove(e)}
                    delayLongPress={400}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityHint={t('activity.logged.hold_to_remove')}
                    style={[
                      styles.entry,
                      i > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: colors.divider,
                      },
                    ]}
                    testID={`activity-logged-${e.id}`}
                  >
                    <View style={[styles.entryIcon, { backgroundColor: colors.deepTurquoise + '1F' }]}>
                      <Ionicons name={WORKOUT_ICONS[e.type]} size={18} color={colors.deepTurquoise} />
                    </View>
                    <View style={styles.entryBody}>
                      <FitText style={[styles.entryTitle, { color: colors.text }]} numberOfLines={1}>
                        {t(`activity.types.${e.type}`)} · {t(`activity.intensity.${e.intensity}`).toLowerCase()}
                      </FitText>
                      <Text style={[styles.entryMeta, { color: colors.textTertiary }]} numberOfLines={1}>
                        {[t('widgets.activity.minutes', { count: e.minutes }), e.startedAt].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Text style={[styles.entryKcal, { color: colors.deepTurquoise }]}>{e.kcal != null ? t('activity.kcal_estimate', { count: e.kcal }) : '—'}</Text>
                  </TouchableOpacity>
                </SwipeToRemove>
              ))
            )}
            <Text style={[styles.note, { color: colors.textTertiary }]}>
              {goal?.kcal_target && loggedTotals.kcal ? `${t('activity.logged.counted', { target: format.count(goal.kcal_target), burnt: format.count(loggedTotals.kcal) })} ` : ''}
              {t('activity.logged.note')}
            </Text>
          </Card>

          <Card style={styles.card} padding={spacing.base}>
            <Eyebrow
              text={t('activity.weight.title')}
              right={
                <View style={styles.links}>
                  <LinkText label={t('activity.weight.log')} onPress={() => setLogOpen(true)} testID="activity-weight-log" />
                  {weightGoal ? <LinkText label={t('common.edit')} onPress={() => setGoalOpen(true)} testID="activity-weight-edit" /> : null}
                </View>
              }
            />
            {weightGoal ? (
              <>
                <View style={styles.goalRow}>
                  <Text style={[styles.goalValue, { color: colors.text }]} testID="activity-weight-goal">
                    {t('activity.weight.from_to', { from: currentKg, to: weightGoal.goal_weight_kg })}
                  </Text>
                  <Text style={[styles.goalMeta, { color: colors.textSecondary }]} numberOfLines={2}>
                    {[
                      weightGoal.pace_kg_week != null
                        ? t('activity.weight.pace_value', {
                            kg: weightGoal.pace_kg_week,
                          })
                        : null,
                      suggestion && suggestion.weeks > 0
                        ? t('activity.weight.about_weeks', {
                            count: suggestion.weeks,
                          })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {progress != null ? <ProgressTrack share={progress} label={t('activity.weight.progress', { pct: Math.round(progress * 100) })} testID="activity-weight-progress" /> : null}
                {latest ? (
                  <Text style={[styles.quiet, { color: colors.textTertiary }]} testID="activity-weight-last">
                    {[t('activity.weight.last_weigh_in', { kg: latest.kg, date: format.day(latest.date) }), change != null && change !== 0 ? t('activity.weight.change', { kg: `${change > 0 ? '+' : '−'}${Math.abs(change)}` }) : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ) : null}
                {suggestion ? (
                  <View style={styles.suggestRow}>
                    <Text style={[styles.suggestText, { color: colors.textSecondary }]} testID="activity-weight-suggest">
                      {weightGoal.weight_goal_applied
                        ? t('activity.weight.applied', {
                            kcal: suggestion.suggested_kcal,
                          })
                        : t('activity.weight.suggests', {
                            kcal: suggestion.suggested_kcal,
                          })}
                    </Text>
                    {!weightGoal.weight_goal_applied ? <Button title={t('activity.weight.apply_short')} onPress={() => setGoalOpen(true)} size="small" style={styles.applyPill} /> : null}
                  </View>
                ) : (
                  <Text style={[styles.quiet, { color: colors.textSecondary }]}>{t('activity.weight.need_measurements_short')}</Text>
                )}
              </>
            ) : (
              <View style={styles.suggestRow}>
                <Text style={[styles.suggestText, { color: colors.textSecondary }]} testID="activity-weight-empty">
                  {t('activity.weight.empty')}
                </Text>
                <Button title={t('activity.weight.set_goal')} onPress={() => setGoalOpen(true)} size="small" style={styles.applyPill} />
              </View>
            )}
          </Card>

          <AnswerNote text={t('activity.on_device')} testID="activity-note" />
        </ScrollView>

        <View style={styles.dock}>
          <Button
            title={t('activity.ask_holo')}
            onPress={askHolo}
            variant="primary"
            size="small"
            leading={isFocused && !reduceMotion ? <HoloHologram size={HOLO_SIZE} interactive={false} imageSource={HOLO_ACTIVITY} /> : <HoloDisc size={HOLO_SIZE} imageSource={HOLO_ACTIVITY} />}
            style={styles.ask}
            textStyle={{ ...styles.askText, color: colors.whiteGlacier }}
          />
        </View>
      </SafeAreaView>

      <AddWorkoutSheet visible={addOpen != null} initialType={addOpen?.type} onClose={() => setAddOpen(null)} />
      <WeightGoalSheet visible={goalOpen} goal={goal} onClose={() => setGoalOpen(false)} />
      <LogWeightSheet visible={logOpen} goal={goal} onClose={() => setLogOpen(false)} />
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  ring: { width: 112, height: 112, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  ringValue: { fontSize: 26, fontWeight: '600', letterSpacing: -0.6, maxWidth: 88 },
  ringLabel: { ...textStyles.micro, letterSpacing: 0.4, marginTop: 2 },
  safeArea: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  card: { marginTop: spacing.md },
  loading: { marginTop: spacing['2xl'] },
  heroRow: { flexDirection: 'row', alignItems: 'center' },
  heroBody: { flex: 1, marginRight: spacing.md },
  heroValue: { ...textStyles.h2, fontWeight: '700' },
  heroLine: { ...textStyles.body, marginTop: spacing.xs },
  source: { ...textStyles.micro, marginTop: spacing.sm },
  // The chat bubble's own bottom gap is replaced by the page's card rhythm.
  opening: { marginTop: spacing.md, marginBottom: 0 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  stripText: { ...textStyles.caption, flex: 1 },
  quickRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  tiles: { marginTop: spacing.md },
  // SegmentedTabs fills its parent; the eyebrow's right slot has no width of its own.
  metricTabs: { width: 150 },
  links: { flexDirection: 'row', gap: spacing.md },
  quiet: { ...textStyles.caption },
  note: { ...textStyles.micro, marginTop: spacing.md },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  entryIcon: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryBody: { flex: 1, marginLeft: spacing.md },
  entryTitle: { ...textStyles.body, fontWeight: '600' },
  entryMeta: { ...textStyles.micro, marginTop: 2 },
  entryKcal: { ...textStyles.body, fontWeight: '600', marginLeft: spacing.sm },
  goalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  goalValue: { ...textStyles.h3, fontWeight: '700' },
  goalMeta: { ...textStyles.caption, flexShrink: 1 },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    gap: spacing.md,
  },
  suggestText: { ...textStyles.caption, flex: 1 },
  applyPill: { borderRadius: borderRadius.round },
  dock: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  ask: { borderRadius: borderRadius.round, paddingVertical: spacing.sm },
  askText: { ...textStyles.body, fontWeight: '700' },
});

export default ActivityScreen;
