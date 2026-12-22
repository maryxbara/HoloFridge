/**
 * Your goal (board E2, 17 Nov 2026): the daily number large, Lose / Keep /
 * Gain, Gentle / Steady / Fast, then "About you" (height and weight, activity,
 * goal weight when losing or gaining, protein) and Save goal.
 *
 * The number is the server's own formula, mirrored for the preview
 * (`previewWeightGoal`, Mifflin–St Jeor): Keep is the upkeep, Lose and Gain
 * move toward the goal weight at the chosen pace. Save stores the
 * measurements (`PUT /api/nutrition/goal`, formula) and then the weight goal
 * with Apply, so what is saved is always the server's answer. "Set the number
 * yourself" keeps the manual target. Nothing is read from Health here.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import type { RootStackParamList } from '@/navigation/types';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useKcalStore } from '@/kcal/useKcalStore';
import { useKcalPlanGate } from '@/kcal/useKcalPlanGate';
import { measurementsOf, previewWeightGoal } from '@/kcal/weightGoal';
import { WEIGHT_GOAL_PACES, type ActivityLevel, type Measurements, type WeightGoalPace } from '@/kcal/types';
import { Eyebrow, IconTile, LuxSheet, Pill, RoundButton, Segmented, SheetOption, useInsets, useLux } from '@/components/lux/kit';
import { LineIcon } from '@/components/lux/LineIcon';

const ACTIVITY: ActivityLevel[] = ['sedentary', 'light', 'moderate', 'active', 'very_active'];
type Direction = 'lose' | 'keep' | 'gain';
const PACE_KEYS: Record<WeightGoalPace, 'gentle' | 'steady' | 'fast'> = { 0.25: 'gentle', 0.5: 'steady', 0.75: 'fast' };

function num(text: string): number | null {
  const n = Number(String(text).replace(',', '.').trim());
  return text.trim() && Number.isFinite(n) ? n : null;
}

export const KcalGoalScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const wantedMethod = useRoute<RouteProp<RootStackParamList, 'KcalGoal'>>().params?.method;
  const p = useLux();
  const insets = useInsets();
  const goal = useKcalStore((s) => s.goal);
  const saveGoal = useKcalStore((s) => s.saveGoal);
  const saveWeightGoal = useKcalStore((s) => s.saveWeightGoal);
  const loadGoal = useKcalStore((s) => s.loadGoal);
  useEffect(() => {
    loadGoal().catch(() => {});
  }, [loadGoal]);
  const belowPlan = useKcalPlanGate();

  const [manual, setManual] = useState<boolean>((wantedMethod ?? goal?.method) === 'manual' && !measurementsOf(goal));
  const [kcal, setKcal] = useState(goal?.kcal_target ? String(goal.kcal_target) : '');
  const [sex, setSex] = useState<'male' | 'female'>(goal?.sex ?? 'female');
  const [birthYear, setBirthYear] = useState(goal?.birth_year ? String(goal.birth_year) : '');
  const [height, setHeight] = useState(goal?.height_cm ? String(goal.height_cm) : '');
  const [weight, setWeight] = useState(goal?.weight_kg ? String(goal.weight_kg) : '');
  const [activity, setActivity] = useState<ActivityLevel>(goal?.activity_level ?? 'light');
  const [direction, setDirection] = useState<Direction>(goal?.weight_goal?.direction ?? 'keep');
  const [pace, setPace] = useState<WeightGoalPace>((goal?.pace_kg_week as WeightGoalPace) ?? 0.5);
  const [goalWeight, setGoalWeight] = useState(goal?.goal_weight_kg ? String(goal.goal_weight_kg) : '');
  const [sheet, setSheet] = useState<null | 'body' | 'activity' | 'goal_weight' | 'manual'>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!goal) return;
    setKcal(goal.kcal_target ? String(goal.kcal_target) : '');
    if (goal.sex) setSex(goal.sex);
    if (goal.birth_year) setBirthYear(String(goal.birth_year));
    if (goal.height_cm) setHeight(String(goal.height_cm));
    if (goal.weight_kg) setWeight(String(goal.weight_kg));
    if (goal.activity_level) setActivity(goal.activity_level);
    if (goal.weight_goal?.direction) setDirection(goal.weight_goal.direction);
    if (goal.pace_kg_week) setPace(goal.pace_kg_week as WeightGoalPace);
    if (goal.goal_weight_kg) setGoalWeight(String(goal.goal_weight_kg));
    setManual((wantedMethod ?? goal.method) === 'manual' && !measurementsOf(goal));
  }, [goal, wantedMethod]);

  const m = useMemo<Measurements | null>(() => {
    const y = num(birthYear);
    const h = num(height);
    const w = num(weight);
    if (y == null || y < 1900 || y > 2015 || h == null || h < 100 || h > 250 || w == null || w < 30 || w > 300) return null;
    return { sex, birth_year: Math.round(y), height_cm: h, weight_kg: w, activity_level: activity };
  }, [sex, birthYear, height, weight, activity]);

  const gw = num(goalWeight);
  const goalWeightOk = gw != null && gw >= 30 && gw <= 300 && m != null && (direction === 'lose' ? gw < m.weight_kg : gw > m.weight_kg);
  const preview = m ? (direction === 'keep' ? previewWeightGoal(m, m.weight_kg, 0) : goalWeightOk ? previewWeightGoal(m, gw!, pace) : null) : null;
  const manualK = num(kcal);
  const manualOk = manualK != null && manualK >= 800 && manualK <= 6000;
  const shown = manual ? (manualOk ? Math.round(manualK!) : null) : preview?.suggested_kcal ?? null;
  const canSave = manual ? manualOk : !!m && (direction === 'keep' || goalWeightOk);
  const fmt = (n: number) => new Intl.NumberFormat((i18n?.language ?? 'en') === 'ua' ? 'uk' : i18n?.language ?? 'en').format(n);

  const save = useCallback(async () => {
    if (!canSave || busy) return;
    setBusy(true);
    try {
      if (manual) {
        const res = await saveGoal({ method: 'manual', kcal_target: Math.round(manualK!) });
        if (!res.ok) throw res;
      } else {
        const res = await saveGoal({ method: 'formula', ...m! });
        if (!res.ok) throw res;
        const wg = direction === 'keep' ? await saveWeightGoal({ goal_weight_kg: null, pace_kg_week: null }) : await saveWeightGoal({ goal_weight_kg: gw!, pace_kg_week: pace, apply: true });
        if (!wg.ok) throw wg;
      }
      navigation.goBack();
    } catch (res: any) {
      holoAlert(t('kcal.goal_failed'), res?.reason === 'provider' || res?.reason === 'network' ? t('error.provider') : undefined);
    } finally {
      setBusy(false);
    }
  }, [canSave, busy, manual, saveGoal, manualK, m, direction, saveWeightGoal, gw, pace, navigation, t]);

  if (belowPlan) return <ScreenBackground>{null}</ScreenBackground>;

  const field = (label: string, value: string, onChange: (v: string) => void, unit: string, testID: string) => (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: p.muted }]}>{label}</Text>
      <View style={[styles.fieldRow, { backgroundColor: p.glass, borderColor: p.glassBorder }]}>
        <TextInput style={[styles.fieldInput, { color: p.ink }]} value={value} onChangeText={onChange} keyboardType="decimal-pad" placeholderTextColor={p.faint} testID={testID} />
        {unit ? <Text style={[styles.unit, { color: p.muted }]}>{unit}</Text> : null}
      </View>
    </View>
  );
  const aboutRow = (icon: 'users' | 'bolt' | 'leaf' | 'flame', title: string, detail: string, onPress: (() => void) | null, testID: string, last = false) => (
    <TouchableOpacity disabled={!onPress} onPress={onPress ?? undefined} activeOpacity={0.75} accessibilityRole="button" testID={testID} style={[styles.about, !last && { borderBottomWidth: 1, borderBottomColor: p.line }]}>
      <IconTile icon={icon} size={36} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.aboutTitle, { color: p.ink }]}>{title}</Text>
        <Text style={[styles.aboutDetail, { color: p.muted }]}>{detail}</Text>
      </View>
      {onPress ? <LineIcon name="chev" size={16} color={p.faint} /> : null}
    </TouchableOpacity>
  );

  const bodyLine = m ? `${m.height_cm} ${t('kcal.units.cm')} · ${m.weight_kg} ${t('common.kg')}` : t('kcalV2.goal.add_body');
  const protein = goal?.protein_g ? t('kcalV2.goal.protein_line', { count: Math.round(goal.protein_g) }) : t('kcalV2.goal.protein_auto');

  return (
    <ScreenBackground>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="goal-back" />
        <Text style={[styles.headerTitle, { color: p.ink }]}>{t('kcalV2.goal.title')}</Text>
        <View style={{ width: 44 }} />
      </View>
      <KeyboardAwareScrollView contentContainerStyle={[styles.content, { paddingBottom: 150 + insets.bottom }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Text style={[styles.big, { color: p.ink }]} testID="goal-number">
            {shown != null ? fmt(shown) : '—'}
          </Text>
          <Text style={[styles.bigSub, { color: p.muted }]}>{t('kcalV2.goal.per_day')}</Text>
        </View>

        {manual ? (
          <>
            {field(t('kcal.goal_kcal'), kcal, setKcal, t('kcal.units.kcal'), 'goal-kcal')}
            <TouchableOpacity onPress={() => setManual(false)} accessibilityRole="button" style={styles.link} testID="goal-formula">
              <Text style={[styles.linkText, { color: p.tealSoft }]}>{t('kcalV2.goal.calculate')}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Text style={[styles.label, { color: p.muted }]}>{t('kcalV2.goal.goal')}</Text>
            <Segmented
              items={(['lose', 'keep', 'gain'] as Direction[]).map((d) => ({ key: d, label: t(`kcalV2.goal.${d}`) }))}
              value={direction}
              onChange={setDirection}
              testID="goal-direction"
            />
            {direction !== 'keep' ? (
              <>
                <Text style={[styles.label, { color: p.muted }]}>{t('kcalV2.goal.pace')}</Text>
                <Segmented items={WEIGHT_GOAL_PACES.map((v) => ({ key: String(v), label: t(`kcalV2.goal.${PACE_KEYS[v]}`) }))} value={String(pace)} onChange={(v) => setPace(Number(v) as WeightGoalPace)} testID="goal-pace" />
                {preview && preview.weeks > 0 ? <Text style={[styles.hint, { color: p.muted }]}>{t('kcalV2.goal.weeks', { count: preview.weeks })}</Text> : null}
              </>
            ) : null}

            <Eyebrow text={t('kcalV2.goal.about')} style={styles.aboutEyebrow} />
            <View style={[styles.aboutCard, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
              {aboutRow('users', t('kcalV2.goal.body'), bodyLine, () => setSheet('body'), 'goal-body')}
              {aboutRow('bolt', t('kcal.goal_activity'), t(`kcal.activity.${activity}`), () => setSheet('activity'), 'goal-activity')}
              {direction !== 'keep' ? aboutRow('flame', t('kcalV2.goal.goal_weight'), gw != null ? `${gw} ${t('common.kg')}` : t('kcalV2.goal.add_goal_weight'), () => setSheet('goal_weight'), 'goal-goal-weight') : null}
              {aboutRow('leaf', t('kcal.macro.protein'), protein, null, 'goal-protein', true)}
            </View>
            {direction !== 'keep' && gw != null && !goalWeightOk ? <Text style={[styles.hint, { color: p.gold }]}>{t(`kcalV2.goal.goal_weight_${direction}`)}</Text> : null}
            <TouchableOpacity onPress={() => setManual(true)} accessibilityRole="button" style={styles.link} testID="goal-manual">
              <Text style={[styles.linkText, { color: p.tealSoft }]}>{t('kcalV2.goal.manual')}</Text>
            </TouchableOpacity>
          </>
        )}
      </KeyboardAwareScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>
        <Pill label={t('kcalV2.goal.save')} onPress={save} disabled={!canSave || busy} testID="goal-save" />
        <Text style={[styles.note, { color: p.faint }]}>{t('kcalV2.goal.note')}</Text>
      </View>

      <LuxSheet visible={sheet === 'body'} onClose={() => setSheet(null)} title={t('kcalV2.goal.body')} testID="goal-body-sheet">
        <Segmented items={[{ key: 'female' as const, label: t('kcal.sex.female') }, { key: 'male' as const, label: t('kcal.sex.male') }]} value={sex} onChange={setSex} testID="goal-sex" />
        <View style={{ height: 14 }} />
        {field(t('kcal.goal_birth_year'), birthYear, setBirthYear, '', 'goal-year')}
        {field(t('kcal.goal_height'), height, setHeight, t('kcal.units.cm'), 'goal-height')}
        {field(t('kcal.goal_weight'), weight, setWeight, t('common.kg'), 'goal-weight')}
        <Pill label={t('kcalV2.goal.done')} onPress={() => setSheet(null)} style={{ marginTop: 6 }} />
      </LuxSheet>
      <LuxSheet visible={sheet === 'activity'} onClose={() => setSheet(null)} title={t('kcal.goal_activity')} testID="goal-activity-sheet">
        {ACTIVITY.map((a, i) => (
          <SheetOption
            key={a}
            icon={a === activity ? 'check' : 'bolt'}
            title={t(`kcal.activity.${a}`)}
            detail={t(`kcalV2.goal.activity_d.${a}`)}
            onPress={() => {
              setActivity(a);
              setSheet(null);
            }}
            divider={i < ACTIVITY.length - 1}
            testID={`goal-activity-${a}`}
          />
        ))}
      </LuxSheet>
      <LuxSheet visible={sheet === 'goal_weight'} onClose={() => setSheet(null)} title={t('kcalV2.goal.goal_weight')} testID="goal-weight-sheet">
        {field(t('kcalV2.goal.goal_weight'), goalWeight, setGoalWeight, t('common.kg'), 'goal-goal-weight-input')}
        <Pill label={t('kcalV2.goal.done')} onPress={() => setSheet(null)} style={{ marginTop: 6 }} />
      </LuxSheet>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 6 },
  headerTitle: { fontSize: 17, fontWeight: '600' },
  content: { paddingHorizontal: 16 },
  hero: { alignItems: 'center', marginTop: 18, marginBottom: 26 },
  big: { fontSize: 56, fontWeight: '600', letterSpacing: -1.5 },
  bigSub: { fontSize: 14, marginTop: 2 },
  label: { fontSize: 13, marginBottom: 8, marginTop: 16, marginLeft: 4 },
  hint: { fontSize: 12, marginTop: 8, marginLeft: 4 },
  aboutEyebrow: { marginTop: 24, marginBottom: 10, marginLeft: 8 },
  aboutCard: { borderRadius: 24, borderWidth: 1, paddingHorizontal: 16 },
  about: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  aboutTitle: { fontSize: 15, fontWeight: '600' },
  aboutDetail: { fontSize: 12, marginTop: 2 },
  link: { alignItems: 'center', paddingVertical: 16 },
  linkText: { fontSize: 14, fontWeight: '600' },
  footer: { position: 'absolute', left: 16, right: 16, bottom: 0 },
  note: { fontSize: 11, textAlign: 'center', marginTop: 10 },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: 12, marginBottom: 6, marginLeft: 4 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, paddingHorizontal: 16, minHeight: 52 },
  fieldInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  unit: { fontSize: 14 },
});
