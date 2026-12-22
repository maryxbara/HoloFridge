/**
 * Log weight (13 Oct): one field, Save. The weigh-in goes into the on-device
 * log (`useWeightLog`) and, when the kcal goal row has measurements, the
 * current weight is also written to the row so Holo's suggestion follows:
 * with a weight goal through PUT /weight-goal (the target moves only while
 * Apply is in force), with a plain formula goal through PUT /goal, which is
 * what the kcal goal page does. A manual target is never touched. The last
 * few weigh-ins are listed and can be swiped away.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useAnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { localDate } from '@/kcal/helpers';
import { useKcalStore } from '@/kcal/useKcalStore';
import { measurementsOf } from '@/kcal/weightGoal';
import type { NutritionGoal } from '@/kcal/types';
import { latestWeighIn, useWeightLog, WEIGHT_KG_MAX, WEIGHT_KG_MIN } from '@/health/weightLog';
import { spacing, textStyles } from '@/theme';
import { Field, num, Sheet, SwipeToRemove } from './parts';

const SHOWN = 5;

export interface LogWeightSheetProps {
  visible: boolean;
  onClose: () => void;
  goal: NutritionGoal | null;
}

export const LogWeightSheet: React.FC<LogWeightSheetProps> = ({ visible, onClose, goal }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const format = useAnalyticsFormat();
  const entries = useWeightLog((s) => s.entries);
  const addWeighIn = useWeightLog((s) => s.add);
  const removeWeighIn = useWeightLog((s) => s.remove);
  const saveGoal = useKcalStore((s) => s.saveGoal);
  const saveWeightGoal = useKcalStore((s) => s.saveWeightGoal);
  const stored = useMemo(() => measurementsOf(goal), [goal]);
  const latest = latestWeighIn(entries);

  const [weight, setWeight] = useState('');
  const [busy, setBusy] = useState(false);

  // Prefill with the latest weigh-in (or the row's weight) each time the sheet opens.
  const [seenVisible, setSeenVisible] = useState(false);
  if (visible !== seenVisible) {
    setSeenVisible(visible);
    if (visible) setWeight(latest ? String(latest.kg) : goal?.weight_kg ? String(goal.weight_kg) : '');
  }

  const w = num(weight);
  const ok = w != null && w >= WEIGHT_KG_MIN && w <= WEIGHT_KG_MAX;
  const hasWeightGoal = goal?.goal_weight_kg != null && goal.pace_kg_week != null;
  // Whether the saved kcal target will move with this weight.
  const targetFollows = !!stored && (hasWeightGoal ? !!goal?.weight_goal_applied : goal?.method === 'formula');

  const save = useCallback(async () => {
    if (!ok || busy) return;
    const kg = Math.round(w! * 10) / 10;
    addWeighIn(localDate(), kg);
    if (!stored) {
      onClose();
      return;
    }
    setBusy(true);
    const res = hasWeightGoal
      ? await saveWeightGoal({ goal_weight_kg: goal!.goal_weight_kg!, pace_kg_week: goal!.pace_kg_week!, apply: !!goal!.weight_goal_applied, measurements: { ...stored, weight_kg: kg } })
      : goal?.method === 'formula'
        ? await saveGoal({ method: 'formula', ...stored, weight_kg: kg })
        : ({ ok: true } as const);
    setBusy(false);
    if (res.ok) {
      onClose();
      return;
    }
    holoAlert(t('activity.weight.log_kept_locally'), res.reason === 'provider' || res.reason === 'network' ? t('error.provider') : undefined);
    onClose();
  }, [ok, busy, w, addWeighIn, stored, hasWeightGoal, saveWeightGoal, saveGoal, goal, onClose, t]);

  const recent = entries.slice(-SHOWN).reverse();

  return (
    <Sheet visible={visible} title={t('activity.weight.log_title')} onClose={onClose} testID="log-weight">
      <Field label={t('activity.weight.today')} value={weight} onChange={setWeight} unit={t('common.kg')} testID="log-weight-kg" />
      <Text style={[styles.hint, { color: colors.textTertiary }]}>{t(targetFollows ? 'activity.weight.log_follows' : 'activity.weight.log_on_device')}</Text>
      <Button title={t('common.save')} onPress={() => void save()} disabled={!ok} loading={busy} style={styles.button} />

      {recent.length > 0 ? (
        <View style={styles.list} testID="log-weight-list">
          <Text style={[styles.label, { color: colors.textSecondary }]}>{t('activity.weight.recent')}</Text>
          {recent.map((e, i) => (
            <SwipeToRemove key={e.date} onRemove={() => removeWeighIn(e.date)} label={t('common.delete')}>
              <View style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]} testID={`log-weight-${e.date}`}>
                <Text style={[styles.rowDate, { color: colors.textSecondary }]}>{format.day(e.date)}</Text>
                <Text style={[styles.rowKg, { color: colors.text }]}>{t('activity.weight.kg_value', { kg: e.kg })}</Text>
              </View>
            </SwipeToRemove>
          ))}
        </View>
      ) : null}
    </Sheet>
  );
};

const styles = StyleSheet.create({
  label: { ...textStyles.caption, fontWeight: '600', marginBottom: spacing.xs },
  hint: { ...textStyles.micro },
  button: { marginTop: spacing.base },
  list: { marginTop: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
  rowDate: { ...textStyles.caption },
  rowKg: { ...textStyles.body, fontWeight: '600' },
});
