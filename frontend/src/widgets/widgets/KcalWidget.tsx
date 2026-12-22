/**
 * Kcal widget (A5, Standard+; S15 Part C2 — reference `home-widgets.jpg`):
 * the ring (eaten / target), "N left" and the P · C · F line. Large adds
 * "Log meal" and the last meal. Data from `useKcalWidgetData` (S4): the day's
 * totals from `/api/meals` and the goal from `/api/nutrition/goal`. Opens the
 * kcal day page.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';
import { WidgetFrame, type WidgetFrameProps, type WidgetStatus } from '../WidgetFrame';
import { WIDGET_ACTIONS, WIDGET_LINKS } from '../links';
import type { WidgetSize } from '../registry';
import { useKcalWidgetData } from '../data/kcal';
import { useBelowKcalPlan } from '@/kcal/useKcalPlanGate';
import { KcalRing } from '../KcalRing';

export interface KcalWidgetProps {
  size: WidgetSize;
  locked?: boolean;
  onSeePlans?: () => void;
  holo?: WidgetFrameProps['holo'];
}

export interface MacroLetters { p: string; c: string; f: string }

/** "P 62 · C 140 · F 38" — only the macros that are known; nothing when none are. Letters per locale (ru "Б · У · Ж"). */
export function macroLine(d: { protein_g?: number; carbs_g?: number; fat_g?: number }, letters: MacroLetters = { p: 'P', c: 'C', f: 'F' }): string | null {
  const parts: string[] = [];
  if (d.protein_g != null) parts.push(`${letters.p} ${Math.round(d.protein_g)}`);
  if (d.carbs_g != null) parts.push(`${letters.c} ${Math.round(d.carbs_g)}`);
  if (d.fat_g != null) parts.push(`${letters.f} ${Math.round(d.fat_g)}`);
  return parts.length ? parts.join(' · ') : null;
}

export const KcalWidget: React.FC<KcalWidgetProps> = ({ size, locked, onSeePlans, holo }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  // Free sees the Analytics kcal lock and loads nothing (2 Nov, Mariia); the whole card opens the plans.
  const belowPlan = useBelowKcalPlan();
  const data = useKcalWidgetData(!belowPlan);
  const seePlans = () => WIDGET_ACTIONS.seePlans(navigation, 'standard', 'kcal');

  let status: WidgetStatus = data.status;
  if (locked || belowPlan) status = 'locked';

  const remaining = 'target' in data ? Math.max(0, data.target - data.eaten) : 0;
  const macros = 'target' in data ? macroLine(data, { p: t('widgets.kcal.macro_p'), c: t('widgets.kcal.macro_c'), f: t('widgets.kcal.macro_f') }) : null;

  return (
    <WidgetFrame
      widgetKey="kcal"
      size={size}
      status={status}
      updatedAt={'updatedAt' in data ? data.updatedAt : null}
      empty={{ title: t('widgets.kcal.empty_title'), text: t('widgets.kcal.empty_line'), actionLabel: t('widgets.kcal.set_target'), onAction: belowPlan ? seePlans : () => navigation.navigate('KcalGoal') }}
      locked={belowPlan ? { requiredPlan: 'standard', onSeePlans: seePlans, line: t('analytics.empty.kcalLocked') } : { requiredPlan: 'standard', onSeePlans: onSeePlans ?? (() => {}) }}
      onPress={belowPlan ? seePlans : () => WIDGET_LINKS.kcal(navigation)}
      holo={holo}
      testID="widget-kcal"
    >
      {!belowPlan && 'target' in data ? (
        <View style={styles.row}>
          <KcalRing eaten={data.eaten} target={data.target} size={size === 'large' ? 96 : 68} testID="widget-kcal-ring" tourAnchorId="home.kcalRing" />
          <View style={styles.text}>
            {/* One line each beside the ring, shrunk to fit rather than broken mid-word. */}
            <Text style={[styles.remaining, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {t('widgets.kcal.remaining', { count: remaining })}
            </Text>
            {macros ? (
              <Text style={[styles.sub, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {macros}
              </Text>
            ) : null}
            {size === 'large' && data.lastMeal ? (
              <FitText style={[styles.sub, { color: colors.textTertiary }]} numberOfLines={1}>
                {t('widgets.kcal.last', { meal: data.lastMeal })}
              </FitText>
            ) : null}
            {size === 'large' ? <Text style={[styles.action, { color: colors.deepTurquoise }]}>{t('widgets.kcal.log')}</Text> : null}
          </View>
        </View>
      ) : null}
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  text: { flex: 1, marginLeft: spacing.lg },
  // Board L (17 Nov): the number left large and light, macros in one quiet line.
  remaining: { fontSize: 19, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 },
  sub: { fontSize: 13, marginTop: 6 },
  action: { ...textStyles.action, marginTop: spacing.sm },
});
