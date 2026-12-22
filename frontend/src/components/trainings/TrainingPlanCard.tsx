/**
 * The Legram plan card (board G1, 17 Nov 2026): gold eyebrow "Legram plan ·
 * Home 3×", the plan's name, one row per training day (weekday, kind,
 * "6 exercises · 45 min") opening that workout, then "Start the plan" and
 * "Meals for it". The source line under it names the library and its count.
 * Used in Holo's chat and on Trainings.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { intlLocale } from '@/i18n/intlLocale';
import { LineIcon } from '@/components/lux/LineIcon';
import { Pill, useLux } from '@/components/lux/kit';
import { ExerciseMotion, hasExerciseMedia } from './ExerciseMotion';
import { KitPicker } from './KitPicker';
import { useActivePlan, weekdayName, weekdayOf, type PlanSource, type TrainingPlan } from '@/trainings/plans';

export const TrainingPlanCard: React.FC<{ plan: TrainingPlan; source?: PlanSource | null; onMeals?: () => void; testID?: string }> = ({ plan, source, onMeals, testID = 'plan-training' }) => {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const start = useActivePlan((s) => s.start);
  const active = useActivePlan((s) => s.plan?.id === plan.id);
  const saved = useActivePlan((s) => (s.saved ?? []).some((x) => x.plan.id === plan?.id));
  const toggleSaved = useActivePlan((s) => s.toggleSaved);
  if (!plan || !Array.isArray(plan.days) || plan.days.length === 0) return null;
  const locale = intlLocale(i18n?.language ?? 'en');
  const label = (key: string, fallback: string) => t(key, { defaultValue: '' }) || fallback;
  // One session for a muscle group (25 Nov 2026): "Back · one workout", no weekdays, not made the active plan.
  const session = (plan as { session?: boolean }).session === true || (plan.days_per_week === 1 && plan.weeks === 1);
  const place = label(`holoChatV2.plan.place.${plan.place}`, plan.place);
  const eyebrow = session ? `${t('trainings.legram_session')} · ${place}` : `${t('trainings.legram_plan')} · ${place} ${plan.days_per_week}×`;
  const title = session
    ? t('trainings.session_title', { focus: label(`holoChatV2.plan.kind.${plan.days[0]?.kind}`, plan.days[0]?.kind ?? '') })
    : t('trainings.plan_name', { goal: label(`holoChatV2.plan.goal.${plan.goal}`, plan.goal), count: plan.weeks });

  const openDay = (day: number) => navigation.navigate('Workout', { plan, day, source: source ?? null });
  const startPlan = () => {
    start(plan, source ?? null);
    openDay(0);
  };

  // 24 Nov 2026 (Mariia): in light the plan card is white glass with turquoise, like the winter collection; gold stays for dark.
  const accent = p.dark ? p.gold : '#1F9E93';
  return (
    <View testID={testID}>
      <View style={[styles.card, p.dark ? { borderColor: 'rgba(217,192,138,0.35)', backgroundColor: 'rgba(217,192,138,0.05)' } : { borderColor: 'rgba(46,196,182,0.30)', backgroundColor: 'rgba(255,255,255,0.92)', shadowColor: '#2EC4B6', shadowOpacity: 0.10, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } }]}>
        <View style={styles.top}>
          <Text style={[styles.eyebrow, { color: accent, flex: 1 }]}>{eyebrow.toUpperCase()}</Text>
          <TouchableOpacity
            onPress={() => toggleSaved(plan, source ?? null)}
            accessibilityRole="button"
            accessibilityState={{ selected: saved }}
            accessibilityLabel={saved ? t('trainings.unsave') : t('trainings.save')}
            hitSlop={10}
            style={[styles.saveBtn, { borderColor: saved ? (p.dark ? 'rgba(217,192,138,0.6)' : 'rgba(46,196,182,0.5)') : p.cardBorder, backgroundColor: saved ? (p.dark ? 'rgba(217,192,138,0.14)' : 'rgba(46,196,182,0.10)') : 'transparent' }]}
            testID={`${testID}-save`}
          >
            <LineIcon name="heart" size={15} color={saved ? accent : p.muted} />
          </TouchableOpacity>
        </View>
        <Text style={[styles.title, { color: p.ink }]}>{title}</Text>
        <Text style={[styles.level, { color: p.muted }]}>{label(`holoChatV2.plan.level.${plan.level}`, plan.level)}</Text>
        <Text style={[styles.kitLabel, { color: p.muted }]}>{t('trainings.kit.where')}</Text>
        <KitPicker compact testID={`${testID}-kit`} />
        {plan.days.map((day, i) => (
          <TouchableOpacity
            key={`${plan.id}-${i}`}
            onPress={() => openDay(i)}
            accessibilityRole="button"
            activeOpacity={0.75}
            style={[styles.row, i < plan.days.length - 1 && { borderBottomWidth: 1, borderBottomColor: p.line }]}
            testID={`${testID}-day-${i}`}
          >
            {session ? null : <Text style={[styles.weekday, { color: p.muted }]}>{weekdayName(weekdayOf(i, plan.days_per_week), locale)}</Text>}
            {hasExerciseMedia(day.items[0]?.ref) ? <ExerciseMotion exRef={day.items[0].ref} still radius={10} style={styles.thumb} /> : null}
            <View style={{ flex: 1 }}>
              <Text style={[styles.kind, { color: p.ink }]} numberOfLines={1}>
                {session ? t('trainings.session_exercises', { count: day.items.length }) : label(`holoChatV2.plan.kind.${day.kind}`, day.kind)}
              </Text>
              <Text style={[styles.meta, { color: p.muted }]}>{t('holoChatV2.plan.day_detail', { count: day.items.length, minutes: day.minutes })}</Text>
            </View>
            <LineIcon name="chev" size={16} color={p.faint} />
          </TouchableOpacity>
        ))}
        <View style={styles.actions}>
          <Pill
            small
            label={session ? t('trainings.start_session') : active ? t('trainings.continue') : t('trainings.start')}
            onPress={session ? () => openDay(0) : active ? () => openDay(0) : startPlan}
            testID={`${testID}-start`}
            style={styles.btn}
          />
          {onMeals ? <Pill small kind="ghost" label={t('trainings.meals')} onPress={onMeals} testID={`${testID}-meals`} style={styles.btn} /> : null}
        </View>
      </View>
      <Text style={[styles.source, { color: p.faint }]} testID={`${testID}-source`}>
        {t('holoChatV2.plan.training_source', { count: source?.count ?? 0 })}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14 },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  saveBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 54 },
  title: { fontSize: 18, fontWeight: '600', marginTop: 8 },
  level: { fontSize: 12, marginTop: 2, marginBottom: 10 },
  kitLabel: { fontSize: 11, letterSpacing: 1.2, fontWeight: '600', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  weekday: { width: 34, fontSize: 12 },
  kind: { fontSize: 15, fontWeight: '500' },
  meta: { fontSize: 12, marginTop: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  btn: { height: 40, paddingHorizontal: 16, flexGrow: 1, flexBasis: 140, maxWidth: '100%' },
  source: { fontSize: 11, lineHeight: 16, marginTop: 10, marginHorizontal: 4 },
});
