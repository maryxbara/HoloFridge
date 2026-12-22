/**
 * Add workout (13 Oct; mockups `activity-page.png` frame B and
 * `activity-page-v2.png` frame C): type chips with icons, a minute stepper
 * with presets, start time, intensity, the live kcal estimate from the person's weight, age,
 * height and sex (kcal goal row), Save. The entry stays on this phone
 * (`useWorkoutLog`); the kcal goal does not change. Without measurements the
 * estimate card asks for them and opens the kcal goal page, where they are
 * saved on the server with the formula goal.
 */

import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { localDate } from '@/kcal/helpers';
import { useKcalStore } from '@/kcal/useKcalStore';
import { bodyFromGoal, useWorkoutLog, workoutKcal, WORKOUT_INTENSITIES, WORKOUT_MINUTES_MAX, WORKOUT_MINUTES_MIN, WORKOUT_TYPES, type WorkoutIntensity, type WorkoutType } from '@/health/workouts';
import { borderRadius, spacing, textStyles } from '@/theme';
import { Chip, clock, Field, LinkText, MiniRing, parseClock, Sheet, Stepper, WORKOUT_ICONS } from './parts';

/** Minute presets under the stepper (v2 mockup). */
export const MINUTE_PRESETS = [15, 30, 45, 60] as const;
const MINUTE_STEP = 5;

export interface AddWorkoutSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Pre-picked type (the report's "Add a walk"). */
  initialType?: WorkoutType;
}

export const AddWorkoutSheet: React.FC<AddWorkoutSheetProps> = ({ visible, onClose, initialType }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const goal = useKcalStore((s) => s.goal);
  const add = useWorkoutLog((s) => s.add);
  const [type, setType] = useState<WorkoutType>(initialType ?? 'walk');
  const [intensity, setIntensity] = useState<WorkoutIntensity>('moderate');
  const [minutes, setMinutes] = useState(30);
  const [started, setStarted] = useState(() => clock(new Date()));

  // Re-open with the caller's type and a fresh clock.
  const [seenVisible, setSeenVisible] = useState(false);
  if (visible !== seenVisible) {
    setSeenVisible(visible);
    if (visible) {
      setType(initialType ?? 'walk');
      setStarted(clock(new Date()));
    }
  }

  const body = useMemo(() => bodyFromGoal(goal), [goal]);
  const mins = minutes;
  const minutesOk = mins >= WORKOUT_MINUTES_MIN && mins <= WORKOUT_MINUTES_MAX;
  const kcal = body && minutesOk ? workoutKcal(type, intensity, mins, body) : null;
  const startedAt = parseClock(started);
  // The estimate's share of the daily target, for the small ring beside it.
  const share = kcal != null && goal?.kcal_target ? kcal / goal.kcal_target : null;

  const save = () => {
    if (!minutesOk) return;
    add({ date: localDate(), startedAt, type, intensity, minutes: mins, kcal });
    onClose();
  };

  const addMeasurements = () => {
    onClose();
    navigation.navigate('KcalGoal', { method: 'formula' });
  };

  return (
    <Sheet visible={visible} title={t('activity.add.title')} onClose={onClose} testID="add-workout">
      <Text style={[styles.label, { color: colors.textSecondary }]}>{t('activity.add.type')}</Text>
      <View style={styles.chips}>
        {WORKOUT_TYPES.map((k) => (
          <Chip key={k} label={t(`activity.types.${k}`)} icon={WORKOUT_ICONS[k]} on={type === k} onPress={() => setType(k)} testID={`add-workout-type-${k}`} />
        ))}
      </View>

      <View style={styles.fields}>
        <View style={styles.fieldHalf}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{t('activity.add.minutes')}</Text>
          <Stepper
            value={minutes}
            onChange={setMinutes}
            step={MINUTE_STEP}
            min={WORKOUT_MINUTES_MIN}
            max={WORKOUT_MINUTES_MAX}
            unit={t('activity.add.min')}
            lessLabel={t('activity.add.fewer_minutes', { count: MINUTE_STEP })}
            moreLabel={t('activity.add.more_minutes', { count: MINUTE_STEP })}
            testID="add-workout-minutes"
          />
        </View>
        <Field label={t('activity.add.started')} value={started} onChange={setStarted} keyboardType="numbers-and-punctuation" placeholder="07:40" testID="add-workout-started" style={styles.fieldHalf} />
      </View>
      <View style={styles.chips}>
        {MINUTE_PRESETS.map((m) => (
          <Chip key={m} label={String(m)} on={minutes === m} onPress={() => setMinutes(m)} testID={`add-workout-preset-${m}`} />
        ))}
      </View>

      <Text style={[styles.label, { color: colors.textSecondary }]}>{t('activity.add.intensity')}</Text>
      <View style={styles.chips}>
        {WORKOUT_INTENSITIES.map((k) => (
          <Chip key={k} label={t(`activity.intensity.${k}`)} on={intensity === k} onPress={() => setIntensity(k)} testID={`add-workout-intensity-${k}`} />
        ))}
      </View>

      <View
        style={[
          styles.estimate,
          {
            backgroundColor: colors.deepTurquoise + '1A',
            borderColor: colors.deepTurquoise + '59',
          },
        ]}
        testID="add-workout-estimate"
      >
        {body ? (
          <View style={styles.estimateRow}>
            <View style={styles.estimateBody}>
              <Text style={[styles.estimateValue, { color: colors.deepTurquoise }]}>{kcal != null ? t('activity.kcal_estimate', { count: kcal }) : '—'}</Text>
              <Text style={[styles.estimateLine, { color: colors.textSecondary }]}>
                {t('activity.add.estimate_from', {
                  minutes: minutesOk ? mins : 0,
                  type: t(`activity.types.${type}`).toLowerCase(),
                  kg: body.weightKg,
                  age: body.ageYears,
                })}
              </Text>
            </View>
            {share != null ? <MiniRing share={share} testID="add-workout-estimate-ring" /> : null}
          </View>
        ) : (
          <>
            <Text style={[styles.estimateLine, { color: colors.text }]}>{t('activity.add.need_measurements')}</Text>
            <LinkText label={t('activity.add.add_measurements')} onPress={addMeasurements} testID="add-workout-measurements" />
          </>
        )}
      </View>

      <Text style={[styles.note, { color: colors.textTertiary }]}>{t('activity.add.note')}</Text>
      <Button title={t('common.save')} onPress={save} disabled={!minutesOk} style={styles.save} />
    </Sheet>
  );
};

const styles = StyleSheet.create({
  label: { ...textStyles.caption, fontWeight: '600', marginBottom: spacing.xs },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.base,
  },
  fields: { flexDirection: 'row', gap: spacing.md },
  fieldHalf: { flex: 1 },
  estimate: {
    borderWidth: 1,
    borderRadius: borderRadius.large,
    padding: spacing.base,
    marginTop: spacing.xs,
  },
  estimateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  estimateBody: { flex: 1 },
  estimateValue: { ...textStyles.h3, fontWeight: '700' },
  estimateLine: { ...textStyles.caption, marginTop: spacing.xs },
  note: { ...textStyles.micro, marginTop: spacing.md },
  save: { marginTop: spacing.base },
});
