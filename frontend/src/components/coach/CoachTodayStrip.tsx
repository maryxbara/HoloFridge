import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { LuxCard, useLux } from '@/components/lux/kit';
import { LineIcon } from '@/components/lux/LineIcon';
import { fetchCoachToday } from '@/coach/api';
import type { CoachWorkout } from '@/coach/types';
import { useInventoryStore } from '@/store/useInventoryStore';
import { intlLocale } from '@/i18n/intlLocale';

/**
 * Today's workout from the coach on the Today kcal page (18 Dec 2026, Mariia):
 * the trainer's title, how many exercises, one tap to start, and the
 * protein-rich foods already at home for the day. Shows nothing without a
 * workout today. Numbers are the trainer's own.
 */
export const CoachTodayStrip: React.FC<{ today: string }> = ({ today }) => {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const [workout, setWorkout] = useState<CoachWorkout | null>(null);
  const [session, setSession] = useState<{ startsAt: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetchCoachToday(today);
      setWorkout(r.ok ? r.data.today?.workout ?? null : null);
      setSession(r.ok ? r.data.today?.nextSession ?? null : null);
    } catch {
      // A failed read keeps what is on screen.
    }
  }, [today]);
  useEffect(() => { load(); }, [load]);

  const items = useInventoryStore((s) => s.items);
  const atHome = useMemo(() => items
    .filter((i) => typeof i.protein_per_100g === 'number' && i.protein_per_100g >= 8)
    .sort((a, b) => (b.protein_per_100g ?? 0) - (a.protein_per_100g ?? 0))
    .filter((i, k, all) => all.findIndex((x) => x.name.toLowerCase() === i.name.toLowerCase()) === k)
    .slice(0, 3)
    .map((i) => i.name), [items]);

  if (!workout || workout.status === 'skipped') return null;
  const done = workout.status === 'done';
  // 18 Dec 2026: the trainer's booked time — "Today · 07:00", or the day when it is later.
  const whenLine = (() => {
    if (!session) return null;
    const at = new Date(session.startsAt);
    if (Number.isNaN(at.getTime())) return null;
    const time = at.toLocaleTimeString(intlLocale(i18n.language), { hour: '2-digit', minute: '2-digit' });
    const isToday = at.toDateString() === new Date().toDateString();
    return `${isToday ? t('coach.today.chip') : at.toLocaleDateString(intlLocale(i18n.language), { weekday: 'short' })} · ${time}`;
  })();
  const count = workout.exercises.length;

  return (
    <LuxCard style={styles.card}>
      <TouchableOpacity
        style={styles.row}
        activeOpacity={0.8}
        onPress={() => navigation.navigate('CoachWorkout', { dayId: workout.id })}
        accessibilityRole="button"
        accessibilityLabel={`${workout.title}, ${done ? t('coach.workout.done_label') : t('coach.workout.start')}`}
        testID="coach-today-strip"
      >
        <View style={[styles.icon, { backgroundColor: p.dark ? 'rgba(50,192,181,0.14)' : 'rgba(50,192,181,0.12)' }]}>
          <LineIcon name="dumbbell" size={18} color={p.teal} />
        </View>
        <View style={styles.text}>
          <Text style={[styles.kicker, { color: p.muted }]}>{(whenLine ?? t('coach.today.workout_eyebrow')).toUpperCase()}</Text>
          <Text style={[styles.title, { color: p.ink }]} numberOfLines={1}>{workout.title}</Text>
          <Text style={[styles.sub, { color: p.muted }]}>{t('coach.workout.exercises', { count })}</Text>
        </View>
        {done ? (
          <View style={[styles.pill, { borderColor: p.teal }]}>
            <LineIcon name="check" size={13} color={p.teal} />
            <Text style={[styles.pillText, { color: p.teal }]}>{t('coach.workout.done_label')}</Text>
          </View>
        ) : (
          <View style={[styles.pill, { backgroundColor: p.teal, borderColor: p.teal }]}>
            <LineIcon name="play" size={12} color={p.dark ? '#062523' : '#FFFFFF'} />
            <Text style={[styles.pillText, { color: p.dark ? '#062523' : '#FFFFFF' }]}>{t('coach.workout.start')}</Text>
          </View>
        )}
      </TouchableOpacity>
      {atHome.length > 0 ? (
        <View style={[styles.home, { borderTopColor: p.cardBorder }]}>
          <LineIcon name="fridge" size={14} color={p.muted} />
          <Text style={[styles.homeText, { color: p.muted }]} numberOfLines={2}>
            {t('coach.protein.from_fridge')}: {atHome.join(', ')}
          </Text>
        </View>
      ) : null}
    </LuxCard>
  );
};

const styles = StyleSheet.create({
  card: { padding: 14, gap: 12, marginTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  kicker: { fontSize: 11, letterSpacing: 1.6, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '600' },
  sub: { fontSize: 13 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, borderWidth: 1 },
  pillText: { fontSize: 14, fontWeight: '600' },
  home: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  homeText: { flex: 1, fontSize: 13 },
});
