/**
 * Activity widget (A7, Premium; S15 Part C2 — reference `home-widgets.jpg`):
 * steps as the big number, then "N kcal active · N workout", then the source
 * line. Values are read on the device and never sent anywhere (S7:
 * HealthKit / Health Connect through `useActivityWidgetData`). Unknown is not
 * zero: a missing type shows as a dash, a partial read says so.
 *
 * Large size (A4 "plus workouts and a 7-day mini chart"; mockup
 * `docs/screens/redesign/activity-widget-large.png`, 12 Oct): the same top
 * lines with workout minutes, then seven steps bars in the Analytics bar
 * style, weekday letters with today in turquoise, and a legend row with the
 * week's average and the source. A day without samples draws no bar.
 *
 * 18 Nov: lux pass — the colored metric boxes are gone; kcal, workouts and
 * minutes sit as thin figures split by hairlines (Analytics StatTiles), the
 * ring turns gold at the step goal.
 *
 * 13 Oct: Premium lux redesign — metric cards with icons, ring progress for steps,
 * subtle glow effects for a more interactive and luxurious feel.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { FitText } from '@/components/ui/FitText';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { intlLocale } from '@/i18n/intlLocale';
import { barShare } from '@/kcal/journal';
import { borderRadius, spacing, textStyles } from '@/theme';
import { WidgetFrame, type WidgetFrameProps, type WidgetStatus } from '../WidgetFrame';
import { WIDGET_ACTIONS, WIDGET_LINKS } from '../links';
import type { WidgetSize } from '../registry';
import { useActivityWidgetData, type ActivityWeekDay } from '../data/activity';

const BAR_AREA_HEIGHT = 40;
/** Default daily step goal for the ring progress. */
const STEP_GOAL = 10000;

export interface ActivityWidgetProps {
  size: WidgetSize;
  locked?: boolean;
  onSeePlans?: () => void;
  holo?: WidgetFrameProps['holo'];
}

/** Bars scale against the week's best day; a day with no samples draws nothing, an observed zero the 4 pt stub. */
export function stepBarHeights(days: readonly ActivityWeekDay[], area: number = BAR_AREA_HEIGHT): number[] {
  const max = Math.max(1, ...days.map((d) => d.steps ?? 0));
  return days.map((d) => (d.steps == null ? 0 : Math.max(4, area * barShare(d.steps, max))));
}

/** Mean over the days that have samples; null when none do. */
export function averageSteps(days: readonly ActivityWeekDay[]): number | null {
  const known = days.filter((d) => d.steps != null) as { steps: number }[];
  if (known.length === 0) return null;
  return Math.round(known.reduce((sum, d) => sum + d.steps, 0) / known.length);
}

/** Two-letter weekday in the app language (`intlLocale`), like the kcal week view. */
export function weekdayLabel(date: string, locale: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(locale, { weekday: 'short' }).slice(0, 2);
}

/** A mini progress ring for steps, premium lux style. */
const StepRing: React.FC<{ steps: number | null; size?: number; strokeWidth?: number; color: string; trackColor: string }> = ({
  steps,
  size = 52,
  strokeWidth = 4,
  color,
  trackColor,
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = steps != null ? Math.min(1, steps / STEP_GOAL) : 0;
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        {/* Track */}
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={trackColor} strokeWidth={strokeWidth} fill="none" />
        {/* Progress */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <Ionicons name="footsteps" size={20} color={color} />
    </View>
  );
};

/** Thin figures split by hairlines (the Analytics StatTiles look, kept local so the widget stays light). */
const StatTiles: React.FC<{ tiles: { key: string; label: string; value: string }[]; testID?: string }> = ({ tiles, testID }) => {
  const colors = useTheme().colors;
  return (
    <View style={styles.tiles} testID={testID}>
      {tiles.map((tile, i) => (
        <View key={tile.key} style={[styles.tile, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.cardBorder, paddingLeft: spacing.md }]} testID={testID ? `${testID}-${tile.key}` : undefined}>
          <Text style={[styles.tileValue, { color: tile.value === '—' ? colors.textTertiary : colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {tile.value}
          </Text>
          <Text style={[styles.tileLabel, { color: colors.textTertiary }]} numberOfLines={1}>
            {tile.label}
          </Text>
        </View>
      ))}
    </View>
  );
};

export const ActivityWidget: React.FC<ActivityWidgetProps> = ({ size, locked, onSeePlans, holo }) => {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n?.language);
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const data = useActivityWidgetData();
  const isLarge = size === 'large';

  // A permission the OS took back renders as the empty state with reconnect copy;
  // the action opens the rationale so the OS sheet can be shown again.
  const permissionLost = data.status === 'permission_lost';
  let status: WidgetStatus = permissionLost ? 'empty' : data.status;
  if (locked) status = 'locked';

  // Combine HealthKit/Health Connect kcal with manually logged workouts (13 Oct).
  const totalKcal = 'activeKcal' in data ? (data.activeKcal ?? 0) + data.loggedKcal : 0;
  const totalWorkouts = 'workouts' in data ? (data.workouts ?? 0) + data.loggedWorkouts : 0;
  const totalMinutes = 'workoutMinutes' in data ? (data.workoutMinutes ?? 0) + data.loggedMinutes : 0;

  const days = 'days' in data ? data.days : [];
  const heights = stepBarHeights(days);
  const average = averageSteps(days);
  const todayIndex = days.length - 1;

  return (
    <WidgetFrame
      widgetKey="activity"
      size={size}
      status={status}
      updatedAt={'updatedAt' in data ? data.updatedAt : null}
      empty={
        permissionLost
          ? { title: t('widgets.activity.lost_title'), text: t('widgets.activity.permission_lost'), actionLabel: t('widgets.activity.reconnect'), onAction: () => WIDGET_ACTIONS.connectHealth(navigation) }
          : { title: t('widgets.activity.empty_title'), text: t('widgets.activity.empty_line'), actionLabel: t('widgets.activity.connect'), onAction: () => WIDGET_ACTIONS.connectHealth(navigation) }
      }
      locked={{ requiredPlan: 'premium', onSeePlans: onSeePlans ?? (() => {}) }}
      onPress={() => WIDGET_LINKS.activity(navigation)}
      holo={holo}
      testID="widget-activity"
    >
      {'activeKcal' in data ? (
        <View>
          {/* Premium header: Step ring + steps count */}
          <View style={styles.header}>
            <StepRing
              steps={data.steps}
              size={64}
              strokeWidth={3}
              color={(data.steps ?? 0) >= STEP_GOAL ? '#D9C08A' : colors.deepTurquoise}
              trackColor={colors.divider}
            />
            <View style={styles.headerText}>
              <Text style={[styles.stepsValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
                {data.steps != null ? data.steps.toLocaleString(locale) : '—'}
              </Text>
              <Text style={[styles.stepsLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                {t('widgets.activity.steps_label')} · {Math.round(Math.min(1, (data.steps ?? 0) / STEP_GOAL) * 100)}%
              </Text>
            </View>
          </View>

          {/* Lux (18 Nov 2026): thin figures split by hairlines, like the Analytics widget. */}
          <StatTiles
            testID="widget-activity-tiles"
            tiles={[
              { key: 'kcal', label: t('widgets.activity.kcal_short'), value: totalKcal > 0 ? totalKcal.toLocaleString(locale) : '—' },
              { key: 'workouts', label: t('widgets.activity.workout_short'), value: totalWorkouts > 0 ? String(totalWorkouts) : '—' },
              ...(isLarge ? [{ key: 'minutes', label: t('widgets.activity.min_short'), value: totalMinutes > 0 ? String(totalMinutes) : '—' }] : []),
            ]}
          />

          {data.partial ? <Text style={[styles.partial, { color: colors.textTertiary }]}>{t('widgets.activity.partial')}</Text> : null}

          {isLarge && days.length > 0 ? (
            <>
              <View style={styles.bars} testID="widget-activity-bars">
                {days.map((d, i) => (
                  <View key={d.date} style={styles.barCol}>
                    <View style={styles.barTrack}>
                      <View style={[styles.bar, i !== todayIndex && styles.barPast, { height: heights[i], backgroundColor: colors.deepTurquoise }]} testID={`widget-activity-bar-${d.date}`} />
                    </View>
                  </View>
                ))}
              </View>
              <View style={styles.dayRow}>
                {days.map((d, i) => (
                  <Text key={d.date} style={[styles.day, { color: i === todayIndex ? colors.deepTurquoise : colors.textTertiary }, i === todayIndex && styles.dayToday]} numberOfLines={1}>
                    {weekdayLabel(d.date, locale)}
                  </Text>
                ))}
              </View>
              <View style={styles.legend}>
                <FitText style={[styles.source, { color: colors.textTertiary }]} numberOfLines={1} testID="widget-activity-week">
                  {average != null ? t('widgets.activity.week_avg', { count: average }) : t('widgets.activity.week')}
                </FitText>
                <FitText style={[styles.source, { color: colors.textTertiary }]} numberOfLines={1}>
                  {t(`widgets.activity.source.${data.source}`)}
                </FitText>
              </View>
            </>
          ) : (
            <FitText style={[styles.source, { color: colors.textTertiary }]} numberOfLines={1}>
              {t(`widgets.activity.source.${data.source}`)}
            </FitText>
          )}
        </View>
      ) : null}
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  // Premium header with step ring
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  headerText: {
    marginLeft: spacing.md,
    flex: 1,
  },
  stepsValue: {
    fontSize: 34,
    fontWeight: '600',
    lineHeight: 40,
    letterSpacing: -0.8,
  },
  stepsLabel: {
    ...textStyles.micro,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 1.6,
    marginTop: 2,
  },
  tiles: { flexDirection: 'row' },
  tile: { flex: 1, paddingRight: spacing.sm },
  tileValue: { fontSize: 20, fontWeight: '600', letterSpacing: -0.3 },
  tileLabel: { ...textStyles.micro, textTransform: 'uppercase', letterSpacing: 1.2, marginTop: 2 },
  partial: { ...textStyles.micro, marginTop: spacing.xs },
  source: { ...textStyles.micro, marginTop: spacing.sm },
  // Large: the Analytics widget's bar geometry so the two charts on Home match.
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: BAR_AREA_HEIGHT, marginTop: spacing.sm },
  barCol: { flex: 1, alignItems: 'center' },
  barTrack: { height: BAR_AREA_HEIGHT, justifyContent: 'flex-end', width: '100%', alignItems: 'center' },
  bar: { width: 12, borderRadius: borderRadius.small },
  barPast: { opacity: 0.45 },
  dayRow: { flexDirection: 'row', marginTop: spacing.xs },
  day: { ...textStyles.micro, flex: 1, textAlign: 'center' },
  dayToday: { fontWeight: '600' },
  legend: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
});
