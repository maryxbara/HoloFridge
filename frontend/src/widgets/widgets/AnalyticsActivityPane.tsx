/**
 * The Analytics widget's fifth tab, "Move" (13 Oct; mockup `activity-page.png`
 * frame D): steps a day, workouts, active kcal this week as tiles, the seven
 * days as bars with a tooltip, and the same pane as the fifth card on the
 * Analytics page. Shown only once health is connected or a workout has been
 * logged. Every number is computed on this phone from the activity cache and
 * the workout log (A7); none of it enters the Analytics report numbers, the
 * share pictures or the phone widget snapshot.
 */

import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { BarChart, StatTiles, type Tile } from '@/analytics/AnalyticsParts';
import type { AnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { useActivityCache } from '@/health';
import { activityAnalytics, type ActivityAnalytics } from '@/health/report';
import { useWorkoutLog } from '@/health/workouts';
import { useLoggedWorkouts } from '@/health/useLoggedWorkouts';
import { useHealthConsentStore } from '@/store/useHealthConsentStore';
import { spacing } from '@/theme';
import { EmptyPrompt, WIDGET_ICONS } from '../WidgetFrame';

type T = (key: string, opts?: Record<string, unknown>) => string;

/** The week's activity, recomputed when the cache or the log changes. */
export function useActivityAnalytics(): ActivityAnalytics {
  const days = useActivityCache((s) => s.days);
  const entries = useLoggedWorkouts();
  return useMemo(() => activityAnalytics(days, entries), [days, entries]);
}

/** True when the Move tab has a reason to show: health connected, or at least one workout logged. */
export function useHasActivity(): boolean {
  const connected = useHealthConsentStore((s) => s.accepted && s.connected);
  const logged = useWorkoutLog((s) => s.entries.length > 0);
  return connected || logged;
}

export function activityTiles(a: ActivityAnalytics, format: Pick<AnalyticsFormat, 'count'>, t: T): Tile[] {
  const cur = a.current;
  return [
    { key: 'steps', label: t('activity.tiles.steps'), value: cur.stepsAvg == null ? '—' : format.count(cur.stepsAvg) },
    { key: 'workouts', label: t('activity.tiles.workouts'), value: String(cur.workouts + cur.logged.count) },
    { key: 'kcal', label: t('activity.tiles.active_kcal'), value: cur.activeKcalAvg == null ? '—' : format.count(cur.activeKcalAvg) },
  ];
}

export const AnalyticsActivityPane: React.FC<{ analytics: ActivityAnalytics; format: AnalyticsFormat; chartHeight?: number; testID?: string }> = ({ analytics, format, chartHeight = 44, testID = 'widget-analytics-activity' }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const [selected, setSelected] = useState<number | null>(null);
  const cur = analytics.current;

  if (!cur.hasData) {
    return (
      <EmptyPrompt
        icon={WIDGET_ICONS.activity}
        title={t('activity.widget.empty_title')}
        text={t('activity.widget.empty_line')}
        actionLabel={t('activity.logged.add')}
        onAction={() => navigation.navigate('Activity', { open: 'addWorkout' })}
        testID={`${testID}-empty`}
      />
    );
  }

  const bars = cur.series.map((d) => ({ value: d.steps ?? 0, label: format.weekdayLetter(d.date), present: d.steps != null }));
  const tooltip = (i: number) => {
    const d = cur.series[i];
    const parts = [format.weekday(d.date), d.steps != null ? t('widgets.activity.steps', { count: d.steps }) : null, d.workouts > 0 ? t('widgets.activity.workouts', { count: d.workouts }) : null];
    return parts.filter(Boolean).join(' · ');
  };

  return (
    <View testID={testID}>
      <StatTiles tiles={activityTiles(analytics, format, t)} testID={`${testID}-tiles`} />
      <View style={styles.picture}>
        <BarChart bars={bars} height={chartHeight} selected={selected} onSelect={setSelected} tooltip={tooltip} testID={`${testID}-chart`} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  picture: { marginTop: spacing.md },
});
