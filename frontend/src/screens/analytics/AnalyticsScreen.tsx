/**
 * Analytics page (12 Oct; every plan; mockup `analytics/ai-01-page-interactive.jpg`):
 * Week / Month / 3 months, Holo's one-line summary against the period before,
 * then all four areas on one scroll — Fridge (expands in place with what went
 * to waste), Kcal (tap a day), Shopping, Recipes — each with "Details ›" and
 * the line saying where its numbers come from. "Ask Holo for my report" stays
 * at the bottom. Reached from the Analytics widget and from Profile.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { Card } from '@/components/ui/Card';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import { AnswerNote, RowPill } from '@/components/holo/chatV2/AnswerPrimitives';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { Button } from '@/components/ui/Button';
import { useAnalyticsStore } from '@/analytics/useAnalyticsStore';
import { useAnalyticsFormat, type AnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { BarChart, HOLO_ANALYTICS, HoloSummary, ProductIconBox, StatTiles, MacroRings } from '@/analytics/AnalyticsParts';
import { areaHasData, areaTiles } from '@/analytics/tiles';
import { areaChart } from '@/analytics/charts';
import { pageSummary } from '@/analytics/report';
import { confirmBuyLess } from '@/analytics/actions';
import { ANALYTICS_AREAS, ANALYTICS_PERIODS, type Analytics, type AnalyticsArea, type AnalyticsPeriod, type WastedLine } from '@/analytics/summary';
import { WIDGET_ACTIONS, WIDGET_LINKS } from '@/widgets/links';
import { AnalyticsActivityPane, useActivityAnalytics, useHasActivity } from '@/widgets/widgets/AnalyticsActivityPane';
import { WIDGET_ICONS } from '@/widgets/WidgetFrame';
import { borderRadius, spacing, textStyles } from '@/theme';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { TourScrollHost } from '@/features/tour/TourScrollHost';

const WASTED_SHOWN = 3;
const HOLO_SIZE = 34;

type T = (key: string, opts?: Record<string, unknown>) => string;

export function wastedDetail(p: WastedLine, format: Pick<AnalyticsFormat, 'weekday' | 'day'>, t: T, long = false): string {
  const day = long ? format.day(p.lastDate) : format.weekday(p.lastDate);
  return t(p.expired ? 'analytics.fridge.expiredOn' : 'analytics.fridge.thrownOn', { day });
}

const AreaHeader: React.FC<{ area: AnalyticsArea | 'activity'; right?: React.ReactNode }> = ({ area, right }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  return (
    <View style={styles.areaHeader}>
      <Ionicons name={WIDGET_ICONS[area]} size={16} color={colors.textTertiary} />
      <Text style={[styles.areaTitle, { color: colors.textTertiary }]}>{t(`analytics.areas.${area}`)}</Text>
      <View style={styles.areaRight}>{right}</View>
    </View>
  );
};

const LinkText: React.FC<{ label: string; onPress: () => void; testID?: string }> = ({ label, onPress, testID }) => {
  const colors = useTheme().colors;
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} testID={testID}>
      <Text style={[styles.link, { color: colors.deepTurquoise }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const AreaCard: React.FC<{ area: AnalyticsArea; data: Analytics; format: AnalyticsFormat; onDetails: () => void; onSeePlans: () => void; tourAnchorId?: string }> = ({ area, data, format, onDetails, onSeePlans, tourAnchorId }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const navigation = useNavigation<any>();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const cur = data.current;
  const has = areaHasData(area, cur);
  const range = format.range(data.range.fromDate, data.range.toDate);

  useEffect(() => setSelected(null), [data]);

  const quiet = (text: string, testID?: string) => (
    <Text style={[styles.quiet, { color: colors.textSecondary }]} testID={testID}>
      {text}
    </Text>
  );

  let body: React.ReactNode;
  if (area === 'kcal') {
    const k = cur.kcal;
    if (k.status === 'locked') {
      body = (
        <>
          {quiet(t('analytics.empty.kcalLocked'), 'analytics-kcal-locked')}
          <LinkText label={t('widgets.see_plans')} onPress={onSeePlans} />
        </>
      );
    } else if (k.status !== 'ready') {
      body = quiet(t('analytics.empty.kcalUnavailable'));
    } else if (!has) {
      body = quiet(t('analytics.empty.kcal'), 'analytics-kcal-empty');
    } else {
      const chart = areaChart('kcal', cur, data.range, data.period, format, t);
      body = (
        <>
          <View style={styles.kcalLine}>
            <Text style={[styles.kcalText, { color: colors.text }]} testID="analytics-kcal-average">
              {k.target ? t('analytics.kcal.averageOf', { average: format.kcal(k.average ?? 0), target: format.kcal(k.target) }) : t('analytics.kcal.average', { average: format.kcal(k.average ?? 0) })}
            </Text>
            <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('analytics.kcal.tapDay')}</Text>
          </View>
          <BarChart bars={chart.bars} height={72} target={k.target} selected={selected} onSelect={setSelected} tooltip={chart.tooltip} testID="analytics-kcal-chart" />
          {k.macros ? (
            <MacroRings
              macros={k.macros}
              labels={{ protein: t('analytics.macros.protein'), carbs: t('analytics.macros.carbs'), fat: t('analytics.macros.fat') }}
              testID="analytics-kcal-macros"
            />
          ) : null}
        </>
      );
    }
  } else {
    const wasted = cur.fridge.wastedItems.slice(0, WASTED_SHOWN);
    body = (
      <>
        <StatTiles
          tiles={areaTiles(area, cur, format, t).map((tile) => (area === 'fridge' && tile.key === 'saved' ? { ...tile, onPress: () => (data.period === 'week' ? navigation.navigate('HolosJar') : navigation.navigate('HolosJar', { period: data.period })) } : tile))}
          testID={`analytics-${area}-tiles`}
        />
        {!has ? quiet(t(`analytics.empty.${area}`), `analytics-${area}-empty`) : null}
        {area === 'fridge' && open && wasted.length > 0 ? (
          <View testID="analytics-fridge-expanded">
            {wasted.map((p, i) => (
              <View key={p.key} style={[styles.wasteRow, { borderTopColor: colors.divider }]} testID={`analytics-wasted-${i}`}>
                <ProductIconBox name={p.name} />
                <View style={styles.wasteText}>
                  <Text style={[styles.wasteName, { color: colors.text }]} numberOfLines={1}>
                    {format.name(p.name)}
                    {format.amount(p) ? <Text style={{ color: colors.textTertiary }}>{` · ${format.amount(p)}`}</Text> : null}
                  </Text>
                  <Text style={[styles.hint, { color: colors.textTertiary }]}>{wastedDetail(p, format, t)}</Text>
                </View>
              </View>
            ))}
            <View style={styles.pills}>
              <RowPill label={t('analytics.actions.freezeNextTime')} onPress={() => navigation.navigate('AnalyticsDetails', { area: 'fridge', period: data.period, filter: 'wasted' })} testID="analytics-freeze-next" />
              <RowPill label={t('analytics.actions.buySmaller')} onPress={() => confirmBuyLess(wasted.map((p) => p.name), t)} testID="analytics-buy-smaller" />
            </View>
          </View>
        ) : null}
      </>
    );
  }

  const canExpand = area === 'fridge' && cur.fridge.wastedItems.length > 0;
  return (
    <Card style={styles.card} padding={spacing.base}>
      <AreaHeader
        area={area}
        right={
          <View style={styles.headerLinks}>
            {canExpand ? <LinkText label={open ? t('analytics.less') : t('analytics.more')} onPress={() => setOpen((o) => !o)} testID="analytics-fridge-toggle" /> : null}
            <LinkText label={t('analytics.detailsLink')} onPress={onDetails} testID={`analytics-${area}-details`} />
          </View>
        }
      />
      {body}
      <AnswerNote text={t(`analytics.source.${area}`, { range })} testID={`analytics-${area}-source`} />
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </Card>
  );
};

/** The fifth card (13 Oct): this week's activity, computed on this phone; "Details ›" opens the Activity page. */
const ActivityCard: React.FC<{ format: AnalyticsFormat }> = ({ format }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const analytics = useActivityAnalytics();
  return (
    <Card style={styles.card} padding={spacing.base}>
      <AreaHeader area="activity" right={<LinkText label={t('analytics.detailsLink')} onPress={() => WIDGET_LINKS.activity(navigation)} testID="analytics-activity-details" />} />
      <AnalyticsActivityPane analytics={analytics} format={format} chartHeight={72} testID="analytics-activity" />
      <AnswerNote text={t('analytics.source.activity', { range: format.range(analytics.current.from, analytics.current.to) })} testID="analytics-activity-source" />
    </Card>
  );
};

export const AnalyticsScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const isFocused = useSafeIsFocused();
  const reduceMotion = useReduceMotion();
  const format = useAnalyticsFormat();
  const [period, setPeriod] = useState<AnalyticsPeriod>('week');
  const entry = useAnalyticsStore((s) => s.byPeriod[period]);
  const status = useAnalyticsStore((s) => s.status[period]);
  const load = useAnalyticsStore((s) => s.load);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (isFocused) load(period).catch(() => {});
  }, [isFocused, load, period]);

  const seePlans = () => WIDGET_ACTIONS.seePlans(navigation, 'standard', 'analytics');
  const hasActivity = useHasActivity();
  const data = entry?.data;
  const summary = data ? pageSummary(data) : null;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <SettingsPageHeader title={t('analytics.title')} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="analytics" />
        </View>
        <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <TourScrollHost pageId="analytics" scrollRef={scrollRef} />
          <SegmentedTabs tabs={ANALYTICS_PERIODS.map((p) => ({ key: p, label: t(`analytics.periods.${p}`) }))} value={period} onChange={setPeriod} testID="analytics-period" tourAnchorId="analytics.period" />
          {!data ? (
            status === 'error' ? (
              <Text style={[styles.quiet, { color: colors.textSecondary }]} testID="analytics-error">
                {t('analytics.error')}
              </Text>
            ) : (
              <ActivityIndicator color={colors.deepTurquoise} style={styles.loading} testID="analytics-loading" />
            )
          ) : (
            <>
              {summary ? (
                <Card style={styles.card} padding={spacing.base}>
                  <HoloSummary title={t(`analytics.periods.this.${period}`)} text={t(summary.key, summary.params)} ringPct={data!.current.fridge.usedPct} ringLabel={t('analytics.ring.used_in_time')} testID="analytics-summary" />
                  <TourAnchor id="analytics.summary" />
                </Card>
              ) : null}
              {ANALYTICS_AREAS.map((area, index) => (
                <AreaCard key={area} area={area} data={data} format={format} onSeePlans={seePlans} onDetails={() => navigation.navigate('AnalyticsDetails', { area, period })} tourAnchorId={index === 0 ? 'analytics.firstArea' : undefined} />
              ))}
              {hasActivity ? <ActivityCard format={format} /> : null}
            </>
          )}
        </ScrollView>
        <View style={styles.dock}>
          <View testID="analytics-ask">
            <Button
              title={t('analytics.askHolo')}
              onPress={() => WIDGET_ACTIONS.analyticsChat(navigation)}
              variant="primary"
              size="small"
              leading={isFocused && !reduceMotion ? <HoloHologram size={HOLO_SIZE} interactive={false} imageSource={HOLO_ANALYTICS} /> : <HoloDisc size={HOLO_SIZE} imageSource={HOLO_ANALYTICS} />}
              style={styles.ask}
              textStyle={{ ...styles.askText, color: colors.whiteGlacier }}
            />
            <TourAnchor id="analytics.ask" />
          </View>
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  card: { marginTop: spacing.md },
  areaHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  areaTitle: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', marginLeft: spacing.sm },
  areaRight: { marginLeft: 'auto' },
  headerLinks: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  link: { ...textStyles.action },
  quiet: { ...textStyles.caption, marginTop: spacing.sm },
  hint: { ...textStyles.micro },
  kcalLine: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: spacing.xs },
  kcalText: { ...textStyles.caption },
  wasteRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, marginTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  wasteText: { flex: 1, marginLeft: spacing.md },
  wasteName: { ...textStyles.body, fontWeight: '600' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  loading: { marginTop: spacing['2xl'] },
  dock: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm },
  // Reference `ai-01`: the primary button as a pill, Holo's hologram before white text.
  ask: { borderRadius: borderRadius.round, paddingVertical: spacing.sm },
  askText: { ...textStyles.body, fontWeight: '700' },
});
