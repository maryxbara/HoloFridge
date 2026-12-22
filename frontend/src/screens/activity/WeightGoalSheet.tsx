/**
 * Weight goal (13 Oct; mockup `activity-page.png` frame C): current and goal
 * weight, a pace, the preview ("about 8 weeks · Holo suggests 1 850 kcal a
 * day"), then Apply (the stored target becomes the suggestion) or Save goal
 * only (nothing else changes). When the goal row has no measurements yet the
 * sheet asks for sex, birth year, height and activity level and saves them
 * with the goal, the way the kcal goal page does. The numbers that are
 * stored come from the server (`PUT /api/nutrition/weight-goal`); the preview
 * is the same formula run here for the live line.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useKcalStore } from '@/kcal/useKcalStore';
import { useWeightGoalStart } from '@/health/weightGoalStart';
import { useWeightLog } from '@/health/weightLog';
import { localDate } from '@/kcal/helpers';
import { measurementsOf, previewWeightGoal } from '@/kcal/weightGoal';
import { WEIGHT_GOAL_PACES, type ActivityLevel, type Measurements, type NutritionGoal, type WeightGoalPace } from '@/kcal/types';
import { borderRadius, spacing, textStyles } from '@/theme';
import { Chip, Field, LinkText, num, Sheet } from './parts';

const ACTIVITY: ActivityLevel[] = ['sedentary', 'light', 'moderate', 'active', 'very_active'];

export interface WeightGoalSheetProps {
  visible: boolean;
  onClose: () => void;
  goal: NutritionGoal | null;
}

export const WeightGoalSheet: React.FC<WeightGoalSheetProps> = ({ visible, onClose, goal }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const saveWeightGoal = useKcalStore((s) => s.saveWeightGoal);
  const stored = useMemo(() => measurementsOf(goal), [goal]);

  const [weight, setWeight] = useState(goal?.weight_kg ? String(goal.weight_kg) : '');
  const [target, setTarget] = useState(goal?.goal_weight_kg ? String(goal.goal_weight_kg) : '');
  const [pace, setPace] = useState<WeightGoalPace>(goal?.pace_kg_week ?? 0.5);
  const [sex, setSex] = useState<'male' | 'female'>(goal?.sex ?? 'female');
  const [birthYear, setBirthYear] = useState(goal?.birth_year ? String(goal.birth_year) : '');
  const [height, setHeight] = useState(goal?.height_cm ? String(goal.height_cm) : '');
  const [activity, setActivity] = useState<ActivityLevel>(goal?.activity_level ?? 'light');
  const [busy, setBusy] = useState<'apply' | 'save' | 'remove' | null>(null);

  // Fresh values from the row each time the sheet opens.
  const [seenVisible, setSeenVisible] = useState(false);
  if (visible !== seenVisible) {
    setSeenVisible(visible);
    if (visible) {
      setWeight(goal?.weight_kg ? String(goal.weight_kg) : '');
      setTarget(goal?.goal_weight_kg ? String(goal.goal_weight_kg) : '');
      setPace(goal?.pace_kg_week ?? 0.5);
    }
  }

  const w = num(weight);
  const g = num(target);
  const weightOk = w != null && w >= 30 && w <= 300;
  const goalOk = g != null && g >= 30 && g <= 300;

  // Measurements: the row's when it has them (with the weight typed here), else the four extra fields.
  const measurements = useMemo<Measurements | null>(() => {
    if (!weightOk) return null;
    if (stored) return { ...stored, weight_kg: w! };
    const y = num(birthYear);
    const h = num(height);
    if (y == null || y < 1900 || y > 2015 || h == null || h < 100 || h > 250) return null;
    return { sex, birth_year: Math.round(y), height_cm: h, weight_kg: w!, activity_level: activity };
  }, [weightOk, stored, w, birthYear, height, sex, activity]);

  const preview = measurements && goalOk ? previewWeightGoal(measurements, g!, pace) : null;
  const weightChanged = stored != null && w != null && w !== stored.weight_kg;

  const submit = useCallback(
    async (apply: boolean) => {
      if (!measurements || !goalOk || busy) return;
      setBusy(apply ? 'apply' : 'save');
      const res = await saveWeightGoal({ goal_weight_kg: g!, pace_kg_week: pace, apply, measurements: !stored || weightChanged ? measurements : undefined });
      setBusy(null);
      if (res.ok) {
        useWeightGoalStart.getState().note(w!, g!);
        useWeightLog.getState().add(localDate(), w!);
        onClose();
        return;
      }
      holoAlert(t('activity.weight.save_failed'), res.reason === 'provider' || res.reason === 'network' ? t('error.provider') : undefined);
    },
    [measurements, goalOk, busy, saveWeightGoal, g, pace, stored, weightChanged, onClose, t],
  );

  const remove = useCallback(async () => {
    if (busy) return;
    setBusy('remove');
    const res = await saveWeightGoal({ goal_weight_kg: null, pace_kg_week: null });
    setBusy(null);
    if (res.ok) {
      useWeightGoalStart.getState().clear();
      onClose();
    }
    else holoAlert(t('activity.weight.save_failed'));
  }, [busy, saveWeightGoal, onClose, t]);

  const ready = !!preview && !busy;

  return (
    <Sheet visible={visible} title={t('activity.weight.title')} onClose={onClose} testID="weight-goal">
      <View style={styles.fields}>
        <Field label={t('activity.weight.current')} value={weight} onChange={setWeight} unit={t('common.kg')} testID="weight-goal-current" style={styles.fieldHalf} />
        <Field label={t('activity.weight.goal')} value={target} onChange={setTarget} unit={t('common.kg')} testID="weight-goal-target" style={styles.fieldHalf} />
      </View>

      <Text style={[styles.label, { color: colors.textSecondary }]}>{t('activity.weight.pace')}</Text>
      <View style={styles.chips}>
        {WEIGHT_GOAL_PACES.map((p) => (
          <Chip key={p} label={t('activity.weight.pace_value', { kg: p })} on={pace === p} onPress={() => setPace(p)} testID={`weight-goal-pace-${p}`} />
        ))}
      </View>
      <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('activity.weight.pace_hint')}</Text>

      {!stored ? (
        <View style={styles.extra} testID="weight-goal-measurements">
          <Text style={[styles.label, { color: colors.textSecondary }]}>{t('activity.weight.need_measurements')}</Text>
          <View style={styles.chips}>
            <Chip label={t('kcal.sex.female')} on={sex === 'female'} onPress={() => setSex('female')} />
            <Chip label={t('kcal.sex.male')} on={sex === 'male'} onPress={() => setSex('male')} />
          </View>
          <View style={styles.fields}>
            <Field label={t('kcal.goal_birth_year')} value={birthYear} onChange={setBirthYear} keyboardType="number-pad" testID="weight-goal-year" style={styles.fieldHalf} />
            <Field label={t('kcal.goal_height')} value={height} onChange={setHeight} unit={t('kcal.units.cm')} testID="weight-goal-height" style={styles.fieldHalf} />
          </View>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{t('kcal.goal_activity')}</Text>
          <View style={styles.chips}>
            {ACTIVITY.map((a) => (
              <Chip key={a} label={t(`kcal.activity.${a}`)} on={activity === a} onPress={() => setActivity(a)} />
            ))}
          </View>
        </View>
      ) : null}

      <View style={[styles.result, { backgroundColor: colors.deepTurquoise + '1A', borderColor: colors.deepTurquoise + '59' }]} testID="weight-goal-preview">
        {preview ? (
          <>
            <Text style={[styles.resultValue, { color: colors.text }]}>
              {preview.direction === 'keep' ? t('activity.weight.keep_title') : t('activity.weight.weeks', { count: preview.weeks })}
            </Text>
            <Text style={[styles.resultLine, { color: colors.textSecondary }]}>
              {preview.direction === 'keep'
                ? t('activity.weight.keep_line', { kcal: preview.suggested_kcal })
                : t(preview.direction === 'lose' ? 'activity.weight.suggest_lose' : 'activity.weight.suggest_gain', { kcal: preview.suggested_kcal, diff: preview.deficit, upkeep: preview.tdee })}
            </Text>
            <Text style={[styles.resultLine, { color: colors.textTertiary }]}>{t('activity.weight.based_on')}</Text>
            {preview.floored ? <Text style={[styles.resultLine, { color: colors.textTertiary }]}>{t('activity.weight.floor')}</Text> : null}
          </>
        ) : (
          <Text style={[styles.resultLine, { color: colors.textSecondary }]}>{t('activity.weight.fill_in')}</Text>
        )}
      </View>

      <Button title={preview ? t('activity.weight.apply', { kcal: preview.suggested_kcal }) : t('activity.weight.apply_plain')} onPress={() => void submit(true)} disabled={!ready} loading={busy === 'apply'} style={styles.button} />
      <Button title={t('activity.weight.save_only')} onPress={() => void submit(false)} variant="secondary" disabled={!ready} loading={busy === 'save'} style={styles.button} />
      <Text style={[styles.hint, styles.centered, { color: colors.textTertiary }]}>{t('activity.weight.nothing_changes')}</Text>
      {goal?.goal_weight_kg != null ? (
        <View style={styles.remove}>
          <LinkText label={t('activity.weight.remove')} onPress={() => void remove()} testID="weight-goal-remove" />
        </View>
      ) : null}
    </Sheet>
  );
};

const styles = StyleSheet.create({
  label: { ...textStyles.caption, fontWeight: '600', marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  fields: { flexDirection: 'row', gap: spacing.md },
  fieldHalf: { flex: 1 },
  hint: { ...textStyles.micro },
  centered: { textAlign: 'center', marginTop: spacing.sm },
  extra: { marginTop: spacing.base },
  result: { borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.base, marginTop: spacing.base },
  resultValue: { ...textStyles.h3, fontWeight: '700' },
  resultLine: { ...textStyles.caption, marginTop: spacing.xs },
  button: { marginTop: spacing.md },
  remove: { alignItems: 'center', marginTop: spacing.base },
});
