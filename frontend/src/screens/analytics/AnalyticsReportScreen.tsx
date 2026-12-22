/**
 * The report (12 Oct; mockup `analytics/ai-03-report-interactive.jpg`): a
 * headline for the chosen goals, "compared with last period" rows (tap one for
 * this period against the last), one tip with an action and an opt-in 8:00
 * reminder, the source line, Share (the share pictures page) and Ask again.
 *
 * Free and Standard read fixed sentences around the computed numbers and make
 * no request at all. Premium asks the server to word the headline and tip from
 * those numbers only (analytics/reportApi.ts); anything but a clean answer
 * keeps the fixed sentences, and the page looks the same either way.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { HOLO_ANALYTICS } from '@/analytics/AnalyticsParts';
import { AnswerNote, RowPill, TypingDots, useChatV2Palette } from '@/components/holo/chatV2/AnswerPrimitives';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { useAnalyticsStore } from '@/analytics/useAnalyticsStore';
import { reminderActive, useAnalyticsPrefs } from '@/analytics/useAnalyticsPrefs';
import { useAnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { Change, CompareChart } from '@/analytics/AnalyticsParts';
import { buildReport, type CompareRow, type Report, type RowKey, type TipAction } from '@/analytics/report';
import { fetchAiReport, type AiReportText } from '@/analytics/reportApi';
import { confirmBuyLess, openRecipeIdeas, toggleReportReminder } from '@/analytics/actions';
import { WIDGET_ACTIONS, WIDGET_LINKS } from '@/widgets/links';
import type { RootStackParamList } from '@/navigation/types';
import { borderRadius, spacing, textStyles } from '@/theme';

const ROW_ICONS: Record<RowKey, React.ComponentProps<typeof Ionicons>['name']> = {
  kcal: 'flame-outline',
  used: 'snow-outline',
  cooked: 'restaurant-outline',
  bought: 'cart-outline',
};

const ROW_SUFFIX: Record<RowKey, string> = { kcal: '', used: '%', cooked: '', bought: '' };

type T = (key: string, opts?: Record<string, unknown>) => string;

/** What Share sends: the same words the page shows. */
export function shareText(report: Report, headline: string, tip: string, source: string, t: T): string {
  const rows = report.rows.map((r) => {
    const change = r.change == null ? '' : r.change === 0 ? ` (${t('analytics.report.same')})` : ` (${r.change > 0 ? '▲' : '▼'} ${Math.abs(Math.round(r.change))}${ROW_SUFFIX[r.key]})`;
    return `${t(`analytics.report.rows.${r.key}`)}: ${r.value}${change}`;
  });
  return [headline, '', ...rows, '', tip, '', source].join('\n');
}

export const AnalyticsReportScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'AnalyticsReport'>>();
  const answers = route.params.answers;
  const colors = useTheme().colors;
  const p = useChatV2Palette();
  const reduceMotion = useReduceMotion();
  const isFocused = useSafeIsFocused();
  const format = useAnalyticsFormat();
  const plan = useSubscriptionStore((s) => normalizePlanId(s.planId));
  const entry = useAnalyticsStore((s) => s.byPeriod[answers.period]);
  const status = useAnalyticsStore((s) => s.status[answers.period]);
  const load = useAnalyticsStore((s) => s.load);
  const reminderOn = useAnalyticsPrefs((s) => reminderActive(s.reminder, 'analytics'));
  const [open, setOpen] = useState<RowKey | null>(null);
  const [ai, setAi] = useState<{ state: 'idle' | 'pending' | 'done'; text: AiReportText | null; language?: string }>({ state: 'idle', text: null });
  const asked = useRef(false);

  useEffect(() => {
    if (isFocused) load(answers.period).catch(() => {});
  }, [isFocused, load, answers.period]);

  const data = entry?.data;
  const report = useMemo(() => (data ? buildReport(answers, data, format) : null), [data, answers, format]);

  useEffect(() => {
    if (!report || !data || plan !== 'premium' || asked.current) return;
    asked.current = true;
    setAi({ state: 'pending', text: null });
    const language = i18n?.language ?? 'en';
    fetchAiReport({ plan, answers, numbers: report.numbers, range: { from: data.range.fromDate, to: data.range.toDate }, language })
      .then((text) => setAi({ state: 'done', text, language }))
      .catch(() => setAi({ state: 'done', text: null }));
  }, [report, data, plan, answers, i18n?.language]);

  const pending = plan === 'premium' && ai.state !== 'done';
  const headline = report ? ai.text?.headline ?? t(report.headline.key, report.headline.params) : '';
  const tip = report ? ai.text?.tip ?? t(report.tip.line.key, report.tip.line.params) : '';
  const range = data ? format.range(data.range.fromDate, data.range.toDate) : '';
  const source = t('analytics.report.source', { range });

  const runAction = (action: TipAction) => {
    switch (action.kind) {
      case 'buyLess':
        return confirmBuyLess(action.names, t);
      case 'fridgeDetails':
        return navigation.navigate('AnalyticsDetails', { area: 'fridge', period: answers.period, filter: 'wasted' });
      case 'shopping':
        return WIDGET_LINKS.shopping(navigation);
      case 'recipes':
        return openRecipeIdeas(navigation, action.product ? [action.product] : undefined);
      case 'seePlans':
        return WIDGET_ACTIONS.seePlans(navigation, 'standard', 'analytics');
    }
  };

  const toggleReminder = (on: boolean) => {
    if (!report) return;
    const worded = ai.text?.tip && ai.language ? { text: ai.text.tip, language: ai.language } : {};
    void toggleReportReminder(on, { key: report.tip.line.key, params: report.tip.line.params, products: report.tip.line.products, ...worded }, 'analytics', t);
  };

  /** The share pictures page; it keeps the plain-text share as "Share as text" and as the fallback. */
  const share = () => {
    if (!report) return;
    navigation.navigate('AnalyticsShare', { answers, headline, text: shareText(report, headline, tip, source, t) });
  };

  const askAgain = () => (typeof navigation.replace === 'function' ? navigation.replace('AnalyticsChat') : navigation.navigate('AnalyticsChat'));

  const row = (r: CompareRow, i: number) => {
    const expanded = open === r.key;
    return (
      <View key={r.key} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider } : null}>
        <TouchableOpacity onPress={() => setOpen(expanded ? null : r.key)} activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ expanded }} testID={`report-row-${r.key}`}>
          <View style={styles.row}>
            <Ionicons name={ROW_ICONS[r.key]} size={18} color={colors.textTertiary} />
            <FitText style={[styles.rowLabel, { color: colors.text }]} numberOfLines={1}>
              {t(`analytics.report.rows.${r.key}`)}
            </FitText>
            <Text style={[styles.rowValue, { color: colors.text }]} testID={`report-row-${r.key}-value`}>
              {r.value}
            </Text>
            <View style={styles.rowChange}>
              <Change change={r.change} suffix={ROW_SUFFIX[r.key]} sameLabel={t('analytics.report.same')} testID={`report-row-${r.key}-change`} />
            </View>
            <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textTertiary} />
          </View>
        </TouchableOpacity>
        {expanded ? (
          <View style={styles.chart}>
            <CompareChart
              current={r.current}
              previous={answers.compare ? r.previous : []}
              thisLabel={t(`analytics.report.legend.this.${answers.period}`)}
              lastLabel={t(`analytics.report.legend.last.${answers.period}`)}
              testID={`report-chart-${r.key}`}
            />
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.header}>
          <SettingsPageHeader
            title={t(`analytics.report.title.${answers.period}`)}
            onBack={() => navigation.goBack()}
            backLabel={t('common.back')}
            right={
              report ? (
                <TouchableOpacity onPress={share} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} testID="report-share">
                  <Text style={[styles.link, { color: colors.deepTurquoise }]}>{t('analytics.report.share')}</Text>
                </TouchableOpacity>
              ) : null
            }
            testID="analytics-report"
          />
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {!report ? (
            status === 'error' ? (
              <Text style={[styles.quiet, { color: colors.textSecondary }]}>{t('analytics.error')}</Text>
            ) : (
              <ActivityIndicator color={colors.deepTurquoise} style={styles.loading} testID="report-loading" />
            )
          ) : (
            <>
              <View style={[styles.headline, { backgroundColor: p.holoBubble, borderColor: p.holoBubbleBorder }]}>
                <HoloDisc size={44} imageSource={HOLO_ANALYTICS} />
                <View style={styles.headlineBody}>
                  {pending ? (
                    reduceMotion ? (
                      <Text style={[styles.headlineText, { color: p.muted }]}>…</Text>
                    ) : (
                      <TypingDots testID="report-typing" />
                    )
                  ) : (
                    <Text style={[styles.headlineText, { color: p.text }]} testID="report-headline">
                      {headline}
                    </Text>
                  )}
                </View>
              </View>

              <Text style={[styles.kicker, { color: colors.textTertiary }]}>
                {t(answers.compare ? `analytics.report.compared.${answers.period}` : `analytics.report.thisPeriod.${answers.period}`)} · {t('analytics.report.tapRow')}
              </Text>
              <Card padding={spacing.base}>{report.rows.map(row)}</Card>

              {!pending ? (
                <Card padding={spacing.base} style={styles.card}>
                  <Text style={[styles.kicker, styles.tipKicker, { color: colors.textTertiary }]}>{t(`analytics.report.tipFor.${report.tip.goal}`)}</Text>
                  <Text style={[styles.tip, { color: colors.text }]} testID="report-tip">
                    {tip}
                  </Text>
                  <View style={styles.tipActions}>
                    <RowPill label={t(report.tip.actionLabel)} onPress={() => runAction(report.tip.action)} testID="report-tip-action" />
                    <View style={styles.remind}>
                      <Text style={[styles.remindText, { color: colors.textSecondary }]}>{t('analytics.report.remind')}</Text>
                      <Switch value={reminderOn} onValueChange={toggleReminder} trackColor={{ false: colors.divider, true: colors.deepTurquoise }} testID="report-remind" />
                    </View>
                  </View>
                </Card>
              ) : null}

              <AnswerNote text={source} testID="report-source" />
              <TouchableOpacity onPress={askAgain} accessibilityRole="button" style={styles.again} testID="report-again">
                <Text style={[styles.link, { color: colors.deepTurquoise }]}>{t('analytics.report.again')}</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing['4xl'] + 50 },
  link: { ...textStyles.action },
  quiet: { ...textStyles.caption, marginTop: spacing.base },
  loading: { marginTop: spacing['2xl'] },
  headline: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: borderRadius.large - 4, padding: spacing.base, marginTop: spacing.sm },
  headlineBody: { flex: 1, marginLeft: spacing.md },
  headlineText: { fontSize: 16, lineHeight: 23 },
  kicker: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', marginTop: spacing.lg, marginBottom: spacing.sm },
  tipKicker: { marginTop: 0 },
  card: { marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  rowLabel: { ...textStyles.body, flex: 1, marginLeft: spacing.md },
  rowValue: { ...textStyles.body, fontWeight: '700', marginLeft: spacing.sm },
  rowChange: { width: 64, alignItems: 'flex-end', marginRight: spacing.sm },
  chart: { paddingBottom: spacing.md },
  tip: { ...textStyles.body },
  tipActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md },
  remind: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  remindText: { ...textStyles.caption },
  again: { alignSelf: 'center', marginTop: spacing.lg },
});
