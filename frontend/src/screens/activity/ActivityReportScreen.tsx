/**
 * Holo's activity report (13 Oct; mockup `activity-page.png` frame E): a
 * headline for the goals picked in the chat, rows against last week (tap one
 * for the two weeks side by side), one tip with an action and the opt-in 8:00
 * reminder, the source line, Ask again.
 *
 * Every plan reads the same fixed sentences. Unlike the Analytics report there
 * is no Premium wording request: steps, active kcal and workouts are health
 * data and stay on this phone (A7), so nothing here is sent anywhere.
 */

import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { AnswerNote, RowPill, useChatV2Palette } from '@/components/holo/chatV2/AnswerPrimitives';
import { useTheme } from '@/hooks/useTheme';
import { toggleReportReminder } from '@/analytics/actions';
import { reminderActive, useAnalyticsPrefs } from '@/analytics/useAnalyticsPrefs';
import { useAnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { Change, CompareChart } from '@/analytics/AnalyticsParts';
import { useActivityCache } from '@/health';
import { activityAnalytics, buildActivityReport, type ActivityRow, type ActivityRowKey, type ActivityTipAction, type WeightGoalContext } from '@/health/report';
import { bodyFromGoal } from '@/health/workouts';
import { useLoggedWorkouts } from '@/health/useLoggedWorkouts';
import { latestWeighIn, useWeightLog } from '@/health/weightLog';
import { openHealthConnection } from '@/health/flow';
import { useKcalStore } from '@/kcal/useKcalStore';
import type { RootStackParamList } from '@/navigation/types';
import { borderRadius, spacing, textStyles } from '@/theme';
import { HOLO_ACTIVITY } from './ActivityScreen';

const ROW_ICONS: Record<ActivityRowKey, React.ComponentProps<typeof Ionicons>['name']> = {
  steps: 'walk-outline',
  active_kcal: 'flame-outline',
  workouts: 'barbell-outline',
  logged: 'create-outline',
};

export const ActivityReportScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const answers = useRoute<RouteProp<RootStackParamList, 'ActivityReport'>>().params.answers;
  const colors = useTheme().colors;
  const p = useChatV2Palette();
  const format = useAnalyticsFormat();
  const cachedDays = useActivityCache((s) => s.days);
  const entries = useLoggedWorkouts();
  const weighIns = useWeightLog((s) => s.entries);
  const goal = useKcalStore((s) => s.goal);
  const reminderOn = useAnalyticsPrefs((s) => reminderActive(s.reminder, 'activity'));
  const [open, setOpen] = useState<ActivityRowKey | null>(null);

  const analytics = useMemo(() => activityAnalytics(cachedDays, entries), [cachedDays, entries]);
  const weight = useMemo<WeightGoalContext>(
    () => ({
      weightKg: latestWeighIn(weighIns)?.kg ?? goal?.weight_kg ?? null,
      goalWeightKg: goal?.goal_weight_kg ?? null,
      weeks: goal?.weight_goal?.weeks ?? null,
      suggestedKcal: goal?.weight_goal?.suggested_kcal ?? null,
      applied: !!goal?.weight_goal_applied,
    }),
    [goal, weighIns],
  );
  const body = useMemo(() => bodyFromGoal(goal), [goal]);
  const report = useMemo(() => buildActivityReport(answers, analytics, weight, body), [answers, analytics, weight, body]);

  const headline = t(report.headline.key, report.headline.params);
  const tip = t(report.tip.line.key, report.tip.line.params);
  const source = t('activity.report.source', { range: format.range(analytics.current.from, analytics.current.to) });

  const runAction = (action: ActivityTipAction) => {
    switch (action.kind) {
      case 'addWorkout':
        return navigation.navigate('Activity', { open: 'addWorkout', workoutType: action.type });
      case 'weightGoal':
        return navigation.navigate('Activity', { open: 'weightGoal' });
      case 'connect':
        return openHealthConnection(navigation);
    }
  };

  const toggleReminder = (on: boolean) => {
    void toggleReportReminder(on, { key: report.tip.line.key, params: report.tip.line.params }, 'activity', t);
  };

  const askAgain = () => (typeof navigation.replace === 'function' ? navigation.replace('AnalyticsChat', { scope: 'activity' }) : navigation.navigate('AnalyticsChat', { scope: 'activity' }));

  const value = (r: ActivityRow) => {
    switch (r.key) {
      case 'steps':
        return format.count(r.value);
      case 'active_kcal':
      case 'logged':
        return t('activity.kcal_estimate', { count: r.value });
      case 'workouts':
        return String(r.value);
    }
  };

  const row = (r: ActivityRow, i: number) => {
    const expanded = open === r.key;
    const chartable = r.current.length > 0;
    return (
      <View key={r.key} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider } : null}>
        <TouchableOpacity onPress={() => chartable && setOpen(expanded ? null : r.key)} disabled={!chartable} activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ expanded }} testID={`activity-report-row-${r.key}`}>
          <View style={styles.row}>
            <Ionicons name={ROW_ICONS[r.key]} size={18} color={colors.textTertiary} />
            <FitText style={[styles.rowLabel, { color: colors.text }]} numberOfLines={1}>
              {t(`activity.report.rows.${r.key}`)}
            </FitText>
            <Text style={[styles.rowValue, { color: colors.text }]} testID={`activity-report-row-${r.key}-value`}>
              {value(r)}
            </Text>
            <View style={styles.rowChange}>
              <Change change={r.change} sameLabel={t('analytics.report.same')} testID={`activity-report-row-${r.key}-change`} />
            </View>
            {chartable ? <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textTertiary} /> : <View style={styles.chevronSpace} />}
          </View>
        </TouchableOpacity>
        {expanded ? (
          <View style={styles.chart}>
            <CompareChart current={r.current} previous={answers.compare ? r.previous : []} thisLabel={t('analytics.report.legend.this.week')} lastLabel={t('analytics.report.legend.last.week')} testID={`activity-report-chart-${r.key}`} />
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.header}>
          <SettingsPageHeader title={t('activity.report.title')} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="activity-report" />
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={[styles.headline, { backgroundColor: p.holoBubble, borderColor: p.holoBubbleBorder }]}>
            <HoloDisc size={44} imageSource={HOLO_ACTIVITY} />
            <View style={styles.headlineBody}>
              <Text style={[styles.headlineText, { color: p.text }]} testID="activity-report-headline">
                {headline}
              </Text>
            </View>
          </View>

          <Text style={[styles.kicker, { color: colors.textTertiary }]}>
            {t(answers.compare ? 'analytics.report.compared.week' : 'analytics.report.thisPeriod.week')} · {t('analytics.report.tapRow')}
          </Text>
          <Card padding={spacing.base}>{report.rows.map(row)}</Card>

          <Card padding={spacing.base} style={styles.card}>
            <Text style={[styles.kicker, styles.tipKicker, { color: colors.textTertiary }]}>{t(`activity.report.tipFor.${report.tip.goal}`)}</Text>
            <Text style={[styles.tip, { color: colors.text }]} testID="activity-report-tip">
              {tip}
            </Text>
            <View style={styles.tipActions}>
              <RowPill label={t(report.tip.actionLabel)} onPress={() => runAction(report.tip.action)} testID="activity-report-tip-action" />
              <View style={styles.remind}>
                <Text style={[styles.remindText, { color: colors.textSecondary }]}>{t('analytics.report.remind')}</Text>
                <Switch value={reminderOn} onValueChange={toggleReminder} trackColor={{ false: colors.divider, true: colors.deepTurquoise }} testID="activity-report-remind" />
              </View>
            </View>
          </Card>

          <AnswerNote text={source} testID="activity-report-source" />
          <TouchableOpacity onPress={askAgain} accessibilityRole="button" style={styles.again} testID="activity-report-again">
            <Text style={[styles.link, { color: colors.deepTurquoise }]}>{t('analytics.report.again')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing['4xl'] + 50 },
  link: { ...textStyles.action },
  headline: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: borderRadius.large - 4, padding: spacing.base, marginTop: spacing.sm },
  headlineBody: { flex: 1, marginLeft: spacing.md },
  headlineText: { fontSize: 16, lineHeight: 23 },
  kicker: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', marginTop: spacing.lg, marginBottom: spacing.sm },
  tipKicker: { marginTop: 0 },
  card: { marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  rowLabel: { ...textStyles.body, flex: 1, marginLeft: spacing.md },
  rowValue: { ...textStyles.body, fontWeight: '700', marginLeft: spacing.sm },
  rowChange: { width: 64, alignItems: 'flex-end', marginRight: spacing.sm },
  chevronSpace: { width: 14 },
  chart: { paddingBottom: spacing.md },
  tip: { ...textStyles.body },
  tipActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md },
  remind: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  remindText: { ...textStyles.caption },
  again: { alignSelf: 'center', marginTop: spacing.lg },
});

export default ActivityReportScreen;
