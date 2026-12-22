/**
 * Meal macros and the Holo A–E grade. Numbers are server values (or those
 * values scaled by the grams the user picked). The grade is Holo's estimate
 * from kcal and macros — never labelled Nutri-Score.
 *
 * The scale shows every letter; the current one is the filled disc. Compact
 * surfaces (journal rows) use the same filled letter alone.
 */

import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type LayoutRectangle, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { holoMealGrade, holoMealReport, type GradeInput, type HoloGrade } from '@/kcal/holoGrade';
import { useKcalPrefs } from '@/kcal/useKcalPrefs';
import { HoloTrigger } from '@/components/holo/HoloTrigger';
import { SuggestionBubbles, type HoloBubbleItem } from '@/components/holo/SuggestionBubbles';
import { topicHoloImage } from '@/holo/topics';
import type { MealSlot } from '@/kcal/types';

const LETTERS: readonly HoloGrade[] = ['A', 'B', 'C', 'D', 'E'];

type Tone = {
  fresh: string;
  mintTeal: string;
  warning: string;
  goldDark: string;
  critical: string;
  luxuryBlack: string;
  whiteGlacier: string;
  textTertiary: string;
  cardBorder: string;
};

function gradeTint(grade: HoloGrade, c: Tone): string {
  if (grade === 'A') return c.fresh;
  if (grade === 'B') return c.mintTeal;
  if (grade === 'C') return c.warning;
  if (grade === 'D') return c.goldDark;
  return c.critical;
}

function gradeOnFill(grade: HoloGrade, c: Tone): string {
  return grade === 'C' || grade === 'D' ? c.luxuryBlack : c.whiteGlacier;
}

export const MealMacros: React.FC<{ protein_g: number; carbs_g: number; fat_g: number; style?: StyleProp<ViewStyle> }> = ({ protein_g, carbs_g, fat_g, style }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  return (
    <View style={[styles.macroRow, style]} testID="meal-macros">
      <Macro value={protein_g} label={t('kcal.macro.protein')} colors={colors} />
      <Macro value={carbs_g} label={t('kcal.macro.carbs')} colors={colors} />
      <Macro value={fat_g} label={t('kcal.macro.fat')} colors={colors} last />
    </View>
  );
};

const Macro: React.FC<{
  value: number;
  label: string;
  last?: boolean;
  colors: { text: string; textTertiary: string; cardBorder: string };
}> = ({ value, label, last, colors }) => (
  <View style={[styles.macro, !last && { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.cardBorder }]}>
    <Text style={[styles.macroValue, { color: colors.text }]}>{value} g</Text>
    <Text style={[styles.macroLabel, { color: colors.textTertiary }]}>{label}</Text>
  </View>
);

/** Filled A–E disc for journal rows. */
export const HoloGradeLetter: React.FC<{ grade: HoloGrade }> = ({ grade }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const fill = gradeTint(grade, colors);
  return (
    <View
      style={[styles.disc, styles.discCompact, { backgroundColor: fill }]}
      testID={`holo-grade-${grade}`}
      accessibilityRole="text"
      accessibilityLabel={t('kcal.grade_a11y', { letter: grade })}
    >
      <Text style={[styles.discLetter, styles.discLetterCompact, { color: gradeOnFill(grade, colors) }]}>{grade}</Text>
    </View>
  );
};

/** Full A–E scale, Holo's why/report bubble, and a quiet show/hide control. */
export const HoloGradeScale: React.FC<{ grade: HoloGrade | null; input: GradeInput }> = ({ grade, input }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const show = useKcalPrefs((s) => s.showGrade);
  const setShow = useKcalPrefs((s) => s.setShowGrade);
  return (
    <View style={styles.scaleBlock} testID="holo-grade-toggle">
      <View style={styles.scaleHead}>
        <Text style={[styles.scaleTitle, { color: colors.textSecondary }]}>{t('kcal.grade')}</Text>
        <TouchableOpacity onPress={() => setShow(!show)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel={show ? t('kcal.grade_off') : t('kcal.grade_on')} testID="holo-grade-switch">
          <Text style={[styles.scaleAction, { color: colors.textTertiary }]}>{show ? t('kcal.grade_hide') : t('kcal.grade_show')}</Text>
        </TouchableOpacity>
      </View>
      {show && grade ? (
        <>
          <View style={styles.scaleRow} testID="holo-grade-scale" accessibilityRole="text" accessibilityLabel={t('kcal.grade_a11y', { letter: grade })}>
            {LETTERS.map((letter) => {
              const on = letter === grade;
              const tint = gradeTint(letter, colors);
              return (
                <View
                  key={letter}
                  style={[
                    styles.disc,
                    on ? { backgroundColor: tint, shadowColor: tint, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } } : { backgroundColor: 'transparent', borderColor: colors.cardBorder, borderWidth: StyleSheet.hairlineWidth },
                  ]}
                  testID={on ? `holo-grade-${letter}` : `holo-grade-slot-${letter}`}
                >
                  <Text style={[styles.discLetter, { color: on ? gradeOnFill(letter, colors) : colors.textTertiary }]}>{letter}</Text>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
};

const HOLO_DIETING = topicHoloImage('dieting');

/** Dietitian lines for the header hologram — one meal type only. */
export function gradeHoloItems(t: TFunction, input: GradeInput, slot: MealSlot): HoloBubbleItem[] {
  const report = holoMealReport(input);
  if (!report) return [];
  const slotLabel = t(`kcal.slot.${slot}`);
  const close: HoloBubbleItem['onPress'] = () => undefined;
  return [
    { key: 'meaning', icon: 'restaurant-outline', eyebrow: slotLabel, text: t(`kcal.grade_meaning.${report.grade}`, { slot: slotLabel }), onPress: close },
    {
      key: 'why',
      icon: 'analytics-outline',
      eyebrow: t('kcal.grade_eyebrow', { letter: report.grade }),
      text: t(`kcal.grade_why.${report.reason}`, { letter: report.grade, kcal100: report.kcal_100g ?? 0, protein: report.protein_g, protein_pct: report.protein_pct, fat_pct: report.fat_pct }),
      onPress: close,
    },
    {
      key: 'read',
      icon: 'nutrition-outline',
      eyebrow: t('kcal.grade'),
      text: t(`kcal.grade_read.${report.lead}`, { kcal: report.kcal, protein: report.protein_g, carbs: report.carbs_g, fat: report.fat_g, protein_pct: report.protein_pct, carbs_pct: report.carbs_pct, fat_pct: report.fat_pct }),
      onPress: close,
    },
  ];
}

/** Header hologram: same bubbles as the kcal widget, auto-opens on this meal's type. */
export const HoloGradeSpeak: React.FC<{ input: GradeInput; slot?: MealSlot | null; autoOpen?: boolean }> = ({ input, slot, autoOpen = true }) => {
  const { t } = useTranslation();
  const show = useKcalPrefs((s) => s.showGrade);
  const [anchor, setAnchor] = useState<LayoutRectangle | null>(null);
  const items = useMemo(() => (show && slot ? gradeHoloItems(t, input, slot) : []), [show, slot, input, t]);
  if (!items.length) return <View style={styles.headerHolo} />;
  return (
    <View style={styles.headerHolo}>
      <HoloTrigger size={46} autoOpen={autoOpen} onPress={setAnchor} imageSource={HOLO_DIETING} accessibilityLabel={t('kcal.grade')} testID="holo-grade-holo" />
      <SuggestionBubbles visible={anchor != null} anchor={anchor} cards={[]} items={items} holoImage={HOLO_DIETING} onClose={() => setAnchor(null)} testID="holo-grade-bubbles" />
    </View>
  );
};

/** Quiet show/hide on the journal footer (no scale). */
export const HoloGradeToggle: React.FC = () => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const show = useKcalPrefs((s) => s.showGrade);
  const setShow = useKcalPrefs((s) => s.setShowGrade);
  return (
    <TouchableOpacity onPress={() => setShow(!show)} style={styles.footerToggle} accessibilityRole="button" accessibilityLabel={show ? t('kcal.grade_off') : t('kcal.grade_on')} testID="holo-grade-toggle">
      <Text style={[styles.footerToggleText, { color: colors.textTertiary }]}>{show ? t('kcal.grade_off') : t('kcal.grade_on')}</Text>
    </TouchableOpacity>
  );
};

/** Grade letter when the pref is on and the meal can be graded. */
export function useMealGrade(input: GradeInput): HoloGrade | null {
  const show = useKcalPrefs((s) => s.showGrade);
  if (!show) return null;
  return holoMealGrade(input);
}

const styles = StyleSheet.create({
  macroRow: { flexDirection: 'row' },
  macro: { flex: 1, alignItems: 'center' },
  macroValue: { ...textStyles.bodyLarge, fontWeight: '600' },
  macroLabel: { ...textStyles.caption, marginTop: 2 },
  disc: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discCompact: { width: 22, height: 22, marginLeft: spacing.sm },
  discLetter: { ...textStyles.body, fontWeight: '700' },
  discLetterCompact: { ...textStyles.caption, fontWeight: '700' },
  scaleBlock: { marginTop: spacing.lg },
  scaleHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  scaleTitle: { ...textStyles.caption, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  scaleAction: { ...textStyles.caption },
  scaleRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.sm },
  headerHolo: { minWidth: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  footerToggle: { alignSelf: 'center', marginTop: spacing.xl, minHeight: 32, justifyContent: 'center' },
  footerToggleText: { ...textStyles.caption },
});
