/**
 * Week view of the kcal journal (S16, Part C4 / A5 — Standard sees the week):
 * seven bars against the target line, the average over logged days and how
 * many of them stayed in target. Tapping a bar opens that day. Every number is
 * a server day total from `/api/meals/week`; the view only scales bars.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { intlLocale } from '@/i18n/intlLocale';
import { borderRadius, spacing, textStyles } from '@/theme';
import { localDate, shiftDate } from '@/kcal/helpers';
import { barShare, isSelectableDay, weekStats } from '@/kcal/journal';
import { useKcalStore } from '@/kcal/useKcalStore';

const BAR_AREA_HEIGHT = 120;

export interface KcalWeekProps {
  /** Monday of the week shown. */
  start: string;
  onChangeStart: (start: string) => void;
  onSelectDay: (date: string) => void;
  selectedDate?: string;
}

export const KcalWeek: React.FC<KcalWeekProps> = ({ start, onChangeStart, onSelectDay, selectedDate }) => {
  const { t, i18n } = useTranslation();
  // Dates in the app language, not the phone's (13 Oct).
  const locale = intlLocale(i18n?.language);
  const colors = useTheme().colors;
  const week = useKcalStore((s) => s.weeks[start]) ?? null;
  const loadWeek = useKcalStore((s) => s.loadWeek);
  const goal = useKcalStore((s) => s.goal);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (week) return;
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    loadWeek(start).then((w) => {
      if (cancelled) return;
      setLoading(false);
      if (!w) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [start, week, loadWeek]);

  const today = localDate();
  const target = week?.target ?? goal?.kcal_target ?? null;
  const stats = useMemo(() => (week ? weekStats(week.days, target) : null), [week, target]);
  const canGoForward = shiftDate(start, 7) <= today;
  const rangeLabel = `${fmt(start, locale)} – ${fmt(shiftDate(start, 6), locale)}`;

  return (
    <View testID="kcal-week">
      <View style={styles.nav}>
        <TouchableOpacity onPress={() => onChangeStart(shiftDate(start, -7))} style={styles.navButton} accessibilityRole="button" accessibilityLabel={t('kcal.previous_week')} testID="kcal-week-prev">
          <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
        <Text style={[styles.navLabel, { color: colors.textSecondary }]}>{rangeLabel}</Text>
        <TouchableOpacity onPress={() => onChangeStart(shiftDate(start, 7))} disabled={!canGoForward} style={[styles.navButton, !canGoForward && styles.navDisabled]} accessibilityRole="button" accessibilityLabel={t('kcal.next_week')} testID="kcal-week-next">
          <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <Card style={styles.card}>
        {!week && loading ? <ActivityIndicator color={colors.deepTurquoise} style={styles.spinner} /> : null}
        {!week && failed ? <Text style={[styles.empty, { color: colors.textSecondary }]}>{t('kcal.week_failed')}</Text> : null}
        {week && stats ? (
          <>
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={[styles.statValue, { color: colors.text }]}>{stats.average != null ? t('kcal.week_average_value', { count: stats.average }) : '—'}</Text>
                <Text style={[styles.statLabel, { color: colors.textTertiary }]}>{t('kcal.week_average').toUpperCase()}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={[styles.statValue, { color: colors.text }]}>{stats.inTarget != null ? `${stats.inTarget} / ${stats.logged}` : `${stats.logged}`}</Text>
                <Text style={[styles.statLabel, { color: colors.textTertiary }]}>{(stats.inTarget != null ? t('kcal.week_in_target') : t('kcal.week_logged')).toUpperCase()}</Text>
              </View>
            </View>

            <View style={styles.bars}>
              {target != null ? <View style={[styles.targetLine, { borderColor: colors.textTertiary, bottom: BAR_AREA_HEIGHT * barShare(target, stats.max) }]} pointerEvents="none" /> : null}
              {week.days.map((d) => {
                const selectable = isSelectableDay(d.date, today);
                const share = barShare(d.kcal, stats.max);
                const over = target != null && d.kcal > target;
                const selected = d.date === selectedDate;
                return (
                  <TouchableOpacity
                    key={d.date}
                    onPress={() => onSelectDay(d.date)}
                    disabled={!selectable}
                    style={[styles.barCol, !selectable && styles.navDisabled]}
                    accessibilityRole="button"
                    accessibilityLabel={`${weekdayLabel(d.date, locale)} ${d.kcal} kcal`}
                    testID={`kcal-week-day-${d.date}`}
                  >
                    <View style={styles.barTrack}>
                      <View style={[styles.bar, { height: Math.max(d.meals > 0 ? 4 : 0, BAR_AREA_HEIGHT * share), backgroundColor: over ? colors.critical : colors.deepTurquoise }]} />
                    </View>
                    <Text style={[styles.barLabel, { color: selected || d.date === today ? colors.text : colors.textTertiary }, selected && styles.barLabelSelected]}>{weekdayLabel(d.date, locale)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {target != null ? <Text style={[styles.targetNote, { color: colors.textTertiary }]}>{t('kcal.week_target_note', { count: target })}</Text> : null}
          </>
        ) : null}
      </Card>
    </View>
  );
};

function fmt(date: string, locale: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

function weekdayLabel(date: string, locale: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(locale, { weekday: 'short' }).slice(0, 2);
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  navButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  navDisabled: { opacity: 0.3 },
  navLabel: { ...textStyles.caption, minWidth: 140, textAlign: 'center' },
  card: { borderRadius: borderRadius.extraLarge },
  spinner: { marginVertical: spacing.xl },
  empty: { ...textStyles.body, textAlign: 'center', marginVertical: spacing.lg },
  statsRow: { flexDirection: 'row', marginBottom: spacing.lg },
  stat: { flex: 1 },
  statValue: { ...textStyles.h3, fontWeight: '700' },
  statLabel: { ...textStyles.micro, letterSpacing: 1, marginTop: 2 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: BAR_AREA_HEIGHT + 24 },
  targetLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed', marginBottom: 24 },
  barCol: { flex: 1, alignItems: 'center' },
  barTrack: { height: BAR_AREA_HEIGHT, justifyContent: 'flex-end', width: '100%', alignItems: 'center' },
  bar: { width: 18, borderRadius: borderRadius.small },
  barLabel: { ...textStyles.micro, marginTop: spacing.xs, height: 20 },
  barLabelSelected: { fontWeight: '700' },
  targetNote: { ...textStyles.micro, marginTop: spacing.sm, textAlign: 'right' },
});
