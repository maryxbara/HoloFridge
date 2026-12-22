/**
 * Holo's jar (mockup `docs/mockups/holo-jar-v2.png`): the money kept this
 * calendar month. Opens from Profile "Saved money" and the Sunday recap.
 * Every plan. The big number is the insights estimate (country averages) plus
 * the user's own prices on rescued items; it carries ≈ when any part is an
 * estimate. Fill and the goal use that same total. Under it a two-row card
 * splits the two sources; a row whose value is 0 hides when the other is not.
 * From Analytics Month / 3 months (`period`) it shows that period instead, the
 * same numbers as the Saved tile; the monthly goal is not measured against
 * 3 months.
 */

import { useUserCurrency } from '@/achievements/useSavingsCurrency';
import React, { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import i18n from '@/i18n';
import { intlLocale } from '@/i18n/intlLocale';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { FitText } from '@/components/ui/FitText';
import { Modal } from '@/components/ui/Modal';
import { AmountTextInput } from '@/components/ui/AmountTextInput';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { sheetV2 } from '@/components/profile/SettingsSheet';
import { JarVisual } from '@/components/jar/JarVisual';
import { useTheme } from '@/hooks/useTheme';
import { useUserStore } from '@/store/useUserStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useInsightsStore } from '@/store/useInsightsStore';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { convertPrice, formatPrice, getCurrencyInfo } from '@/utils/currencyConversion';
import { activeGoal, goalLine, jarEmpty, jarFill, jarMonths, parseGoal, tally, type MonthTally } from '@/jar/jar';
import { useJar, type JarState } from '@/jar/useJar';
import { useAnalyticsStore } from '@/analytics/useAnalyticsStore';
import type { PeriodRange } from '@/analytics/summary';
import type { RootStackParamList } from '@/navigation/types';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** This month as the hero sees it: estimate plus the user's own prices. */
function viewMonth(current: MonthTally, total: number, hasEstimate: boolean): MonthTally {
  return {
    ...current,
    kept: total,
    keptPriced: current.keptPriced > 0 || hasEstimate ? Math.max(current.keptPriced, 1) : 0,
    rescued: current.rescued > 0 || hasEstimate ? Math.max(current.rescued, 1) : current.rescued,
  };
}

/** The turquoise strengths the NoteCard already uses. */
const TINT = (light: boolean) => (light ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)');
const TINT_BORDER = (light: boolean) => (light ? 'rgba(50, 192, 181, 0.28)' : 'rgba(50, 192, 181, 0.32)');

function monthName(date: Date): string {
  return date.toLocaleDateString(intlLocale(i18n.language), { month: 'long' });
}

/** "9 Oct – 7 Nov": an Analytics period, last day included. */
function rangeName(range: PeriodRange): string {
  const locale = intlLocale(i18n.language);
  const opts = { day: 'numeric', month: 'short' } as const;
  const last = new Date(range.to.getFullYear(), range.to.getMonth(), range.to.getDate() - 1);
  return `${range.from.toLocaleDateString(locale, opts)} – ${last.toLocaleDateString(locale, opts)}`;
}

function signed(diff: number, currency: string): string {
  const amount = formatPrice(Math.abs(diff), currency);
  return diff > 0 ? `+${amount}` : diff < 0 ? `−${amount}` : amount;
}

export const HolosJarScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const focused = useIsFocused();
  const currency = useUserCurrency();
  const savedGoal = useUserStore((s) => s.settings?.jarGoal);
  const savedGoalCurrency = useUserStore((s) => s.settings?.jarGoalCurrency);
  const saveSettings = useUserStore((s) => s.saveSettings);
  const period = useRoute<RouteProp<RootStackParamList, 'HolosJar'>>().params?.period;
  const savedGoalValue = activeGoal(savedGoal, savedGoalCurrency, currency);
  const goal = period === 'quarter' ? null : savedGoalValue;
  const monthJar = useJar(focused && !period, currency);
  const periodData = useAnalyticsStore((s) => (period ? s.byPeriod[period]?.data : undefined));
  const periodStatus = useAnalyticsStore((s) => (period ? s.status[period] : undefined));
  const loadPeriod = useAnalyticsStore((s) => s.load);
  useEffect(() => {
    if (focused && period) loadPeriod(period).catch(() => {});
  }, [focused, period, loadPeriod]);
  const jar: JarState = !period
    ? monthJar
    : periodData
      ? { status: 'ready', months: jarMonths(), current: tally(periodData.current.fridge.rescues, currency), previous: tally(periodData.previous.fridge.rescues, currency) }
      : { status: periodStatus === 'error' ? 'error' : 'loading' };
  const [sheetOpen, setSheetOpen] = useState(false);
  const userId = useAuthStore((s) => s.user?.id);
  const country = useUserStore((s) => s.settings?.country);
  const monthEstimateBase = useInsightsStore((s) => s.summary.moneySavedMonth);
  const insightsLoaded = useInsightsStore((s) => s.summary.hasData);
  const fetchInsights = useInsightsStore((s) => s.fetchInsights);
  useEffect(() => {
    if (focused && !period && userId && !insightsLoaded) void fetchInsights(userId, country ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, userId]);
  const estimateBase = period ? (periodData?.current.fridge.estimateBase ?? 0) : monthEstimateBase;
  const estimate = estimateBase > 0 ? convertPrice(estimateBase, currency) : 0;
  const hasEstimate = estimate >= 0.01;

  const money = (n: number) => formatPrice(n, currency);
  const ready = jar.status === 'ready' ? jar : null;
  const real = ready ? ready.current.kept : 0;
  const total = ready ? round2(real + (hasEstimate ? estimate : 0)) : 0;
  const noTaps = ready ? jarEmpty(ready.current) : false;
  const empty = noTaps && !hasEstimate;
  const fill = ready ? jarFill(viewMonth(ready.current, total, hasEstimate), ready.previous, goal) : 0;
  const showAmount = !!ready && (total >= 0.01 || ready.current.keptPriced > 0);
  const showCooking = hasEstimate;
  const showRealRow = real >= 0.01;
  const showPill = showAmount && ready!.previous.keptPriced > 0;
  const line = ready ? goalLine(viewMonth(ready.current, total, hasEstimate), goal) : null;
  const amountText = hasEstimate ? t('common.approx', { amount: money(total) }) : money(total);

  const saveGoal = (value: number | null) => {
    saveSettings({ jarGoal: value, jarGoalCurrency: value === null ? null : currency });
    setSheetOpen(false);
  };

  const goalRow = (
    <TouchableOpacity
      onPress={() => setSheetOpen(true)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={savedGoalValue !== null ? `${t('jar.goal_row')}, ${money(savedGoalValue)}` : t('jar.set_goal')}
      style={[styles.row, ready && !noTaps && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]}
      testID="jar-goal-row"
    >
      <Text style={[styles.rowLabel, { color: colors.text }]} numberOfLines={1}>
        {savedGoalValue !== null ? t('jar.goal_row') : t('jar.set_goal')}
      </Text>
      {savedGoalValue !== null ? <Text style={[styles.rowValue, { color: colors.textSecondary }]}>{money(savedGoalValue)}</Text> : null}
      <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
    </TouchableOpacity>
  );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="jar-back">
            <Ionicons name="chevron-back" size={26} color={colors.textSecondary} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} numberOfLines={1} testID="jar-eyebrow">
              {t('jar.eyebrow', { month: periodData ? rangeName(periodData.range) : monthName(ready?.months.thisStart ?? new Date()) })}
            </Text>
            <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {t('jar.title')}
            </FitText>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="jar-screen">
          {jar.status === 'error' ? (
            <Text style={[styles.quiet, { color: colors.textSecondary }]} testID="jar-error">
              {t('jar.error')}
            </Text>
          ) : ready ? (
            <>
              <View style={styles.hero}>
                <JarVisual fill={fill} />
                <View style={styles.heroText}>
                  {showAmount ? (
                    <>
                      <FitText style={[styles.amount, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit testID="jar-amount">
                        {amountText}
                      </FitText>
                      {goal !== null ? (
                        <Text style={[styles.ofGoal, { color: colors.textSecondary }]} testID="jar-of-goal">
                          {total >= goal ? t('jar.goal_met', { amount: money(goal) }) : t('jar.of_goal', { goal: money(goal) })}
                        </Text>
                      ) : null}
                      {showPill ? (
                        <View style={[styles.pill, { backgroundColor: TINT(light), borderColor: TINT_BORDER(light) }]} testID="jar-vs-month">
                          <Text style={[styles.pillText, { color: colors.deepTurquoise }]} numberOfLines={1}>
                            {t('jar.vs_month', { diff: signed(ready.current.kept - ready.previous.kept, currency), month: periodData ? rangeName(periodData.previousRange) : monthName(ready.months.lastStart) })}
                          </Text>
                        </View>
                      ) : null}
                    </>
                  ) : empty ? (
                    <Text style={[styles.firstRescue, { color: colors.text }]} testID="jar-empty">
                      {t('jar.empty')}
                    </Text>
                  ) : null}
                </View>
              </View>

              {showCooking || showRealRow ? (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="jar-split">
                  {showCooking ? (
                    <View style={styles.row} testID="jar-split-cooking">
                      <View style={styles.rowText}>
                        <Text style={[styles.rowLabel, { color: colors.text }]}>{t('jar.home_cooking')}</Text>
                        <Text style={[styles.rowSub, { color: colors.textTertiary }]}>{t('jar.home_cooking_hint')}</Text>
                      </View>
                      <Text style={[styles.rowAmount, { color: colors.text }]} testID="jar-split-cooking-value">
                        {t('common.approx', { amount: money(estimate) })}
                      </Text>
                    </View>
                  ) : null}
                  {showRealRow ? (
                    <View style={[styles.row, showCooking ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider } : null]} testID="jar-split-rescued">
                      <View style={styles.rowText}>
                        <Text style={[styles.rowLabel, { color: colors.text }]}>{t('jar.rescued')}</Text>
                        <Text style={[styles.rowSub, { color: colors.textTertiary }]}>{t('jar.from_your_prices')}</Text>
                      </View>
                      <Text style={[styles.rowAmount, { color: colors.deepTurquoise }]} testID="jar-split-rescued-value">
                        {money(real)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {empty ? (
                <View style={styles.emptyAction}>
                  <Button title={t('rescue.home.action')} onPress={() => navigation.navigate('RescueMission')} />
                </View>
              ) : null}

              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                {!noTaps ? (
                  <>
                    <View style={styles.row} testID="jar-rescued">
                      <View style={styles.rowText}>
                        <Text style={[styles.rowLabel, { color: colors.text }]}>{t('jar.rescued')}</Text>
                        <Text style={[styles.rowSub, { color: colors.textTertiary }]}>{t('jar.items', { count: ready.current.rescued })}</Text>
                      </View>
                      {ready.current.keptPriced > 0 ? (
                        <Text style={[styles.rowAmount, { color: colors.deepTurquoise }]} testID="jar-rescued-value">
                          {money(ready.current.kept)}
                        </Text>
                      ) : null}
                    </View>
                    <View style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]} testID="jar-thrown">
                      <View style={styles.rowText}>
                        <Text style={[styles.rowLabel, { color: colors.text }]}>{t('jar.thrown')}</Text>
                        <Text style={[styles.rowSub, { color: colors.textTertiary }]}>
                          {`${t('jar.items', { count: ready.current.thrown })} · ${t('jar.honest_count')}`}
                        </Text>
                      </View>
                      {ready.current.lostPriced > 0 ? (
                        <Text style={[styles.rowAmount, { color: colors.textSecondary }]} testID="jar-thrown-value">
                          {money(ready.current.lost)}
                        </Text>
                      ) : null}
                    </View>
                  </>
                ) : null}
                {goalRow}
              </View>

              {line ? (
                <View style={[styles.holoLine, { backgroundColor: colors.card, borderColor: TINT_BORDER(light) }]} testID="jar-holo-line">
                  <HoloDisc size={40} />
                  <Text style={[styles.holoText, { color: colors.text }]}>{t(line.key, { amount: money(line.amount) })}</Text>
                </View>
              ) : null}

              <Text style={[styles.footnote, { color: colors.textTertiary }]}>{t('jar.footnote')}</Text>
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>

      <GoalSheet visible={sheetOpen} goal={savedGoalValue} currency={currency} onSave={saveGoal} onClose={() => setSheetOpen(false)} />
    </ScreenBackground>
  );
};

const GoalSheet: React.FC<{ visible: boolean; goal: number | null; currency: string; onSave: (value: number | null) => void; onClose: () => void }> = ({ visible, goal, currency, onSave, onClose }) => {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const light = colors.scheme === 'light';
  const [text, setText] = useState('');
  useEffect(() => {
    if (visible) setText(goal !== null ? String(goal) : '');
  }, [visible, goal]);
  const value = parseGoal(text);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent={Platform.OS === 'android'}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose} testID="jar-goal-overlay">
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={[sheetV2.modalContent, { backgroundColor: colors.surface, borderWidth: 1, borderColor: light ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.1)', ...shadows.level2 }]} testID="jar-goal-sheet">
            <View style={sheetV2.modalHeader}>
              <Text style={[sheetV2.modalTitle, { color: colors.text }]}>{t('jar.sheet.title')}</Text>
              <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} style={styles.close} testID="jar-goal-close">
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.sheetLine, { color: colors.textSecondary }]}>{t('jar.sheet.line')}</Text>
            <View style={[sheetV2.budgetInputWrapper, { backgroundColor: light ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 255, 255, 0.1)', borderColor: colors.divider }]}>
              <View style={sheetV2.currencySymbolWrapper}>
                <Text style={[styles.symbol, { color: colors.textSecondary }]}>{getCurrencyInfo(currency).symbol}</Text>
              </View>
              <AmountTextInput
                style={[styles.input, { color: colors.text }]}
                value={text}
                onChangeText={setText}
                keyboardType="decimal-pad"
                returnKeyType="done"
                onSubmitEditing={() => value !== null && onSave(value)}
                autoFocus
                accessibilityLabel={t('jar.sheet.title')}
                testID="jar-goal-input"
              />
              <View style={sheetV2.currencySymbolWrapper} />
            </View>
            <View style={styles.sheetActions}>
              <Button title={t('jar.sheet.save')} onPress={() => value !== null && onSave(value)} disabled={value === null} />
              <Button title={t('jar.sheet.no_goal')} variant="secondary" onPress={() => onSave(null)} />
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layout.screenPadding, paddingTop: spacing.md },
  headerText: { flex: 1, marginLeft: spacing.sm, marginRight: spacing.md },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  title: { ...textStyles.h1, fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  content: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.lg, paddingBottom: 140 },
  quiet: { ...textStyles.body, textAlign: 'center', paddingTop: spacing['3xl'] },
  hero: { flexDirection: 'row', alignItems: 'center' },
  heroText: { flex: 1, marginLeft: spacing.lg, alignItems: 'flex-start' },
  amount: { ...textStyles.display },
  ofGoal: { ...textStyles.body, marginTop: spacing.xs },
  pill: { borderRadius: borderRadius.round, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, marginTop: spacing.md },
  pillText: { ...textStyles.caption, fontWeight: '600' },
  firstRescue: { ...textStyles.bodyLarge },
  emptyAction: { marginTop: spacing.lg },
  card: { borderRadius: borderRadius.large, borderWidth: 1, marginTop: spacing.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.base, minHeight: 56 },
  rowText: { flex: 1, marginRight: spacing.md },
  rowLabel: { ...textStyles.bodyLarge, flex: 1 },
  rowSub: { ...textStyles.caption, marginTop: 2 },
  rowValue: { ...textStyles.body, marginRight: spacing.xs },
  rowAmount: { ...textStyles.h3, fontWeight: '700' },
  holoLine: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginTop: spacing.lg },
  holoText: { ...textStyles.body, flex: 1, marginLeft: spacing.md },
  footnote: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.lg },
  overlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.5)', justifyContent: 'center', alignItems: 'center', padding: spacing['2xl'] },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  sheetLine: { ...textStyles.body, marginBottom: spacing.lg },
  symbol: { ...textStyles.bodyLarge, fontSize: 18, fontWeight: '600', lineHeight: 22 },
  input: { ...textStyles.bodyLarge, fontSize: 18, fontWeight: '600', flex: 1, padding: 0, textAlign: 'center' },
  sheetActions: { gap: spacing.md, marginTop: spacing.md },
});
