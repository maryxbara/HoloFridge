/**
 * Analytics widget (12 Oct; every plan; references `analytics/widget idea/
 * 00-widget-interactive.jpg` and `wi-1..4`): this week in four tabs — Fridge ·
 * Kcal · Shopping · Recipes — each with three tiles and one picture of the
 * week (this month instead when the week is nearly empty and the month has more); with nothing recorded yet, a card (the area's icon
 * tile, a title, one line) and one primary action (`analytics/widget idea/
 * 00-overview-*`, Mariia 12 Oct). With data, the body keeps one height
 * whatever the tab; the last tab is remembered on the device. The Holo button
 * top right opens bubbles like the other widgets: this tab's line, the week,
 * and the report chat. The card opens Analytics.
 * Every number comes from `computeAnalytics` (analytics/summary.ts); the fifth
 * tab, Move (13 Oct), is the exception: steps and workouts computed on this
 * phone (`AnalyticsActivityPane`), shown once health is connected or a
 * workout is logged, and never part of the Analytics report numbers.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { useAnalyticsStore } from '@/analytics/useAnalyticsStore';
import { useAnalyticsPrefs, type AnalyticsWidgetTab } from '@/analytics/useAnalyticsPrefs';
import { useAnalyticsFormat, type AnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { BarChart, ProductCard, StatTiles } from '@/analytics/AnalyticsParts';
import { areaHasData, areaTiles } from '@/analytics/tiles';
import { pageSummary, widgetNote } from '@/analytics/report';
import { activityNote } from '@/health/report';
import { AnalyticsActivityPane, useActivityAnalytics, useHasActivity } from './AnalyticsActivityPane';
import { useRecipePhotos } from '@/analytics/useRecipePhotos';
import { areaChart } from '@/analytics/charts';
import { ANALYTICS_AREAS, activityCount, type Analytics, type AnalyticsArea, type AnalyticsPeriod } from '@/analytics/summary';
import { borderRadius, spacing, textStyles } from '@/theme';
import { EmptyPrompt, WIDGET_ICONS, WidgetFrame, type WidgetFrameProps, type WidgetStatus } from '../WidgetFrame';
import { useExampleRecipeImages } from '@/widgets/data/recipes';
import type { HoloBubbleItem } from '@/components/holo/SuggestionBubbles';
import { WIDGET_ACTIONS, WIDGET_LINKS } from '../links';
import type { WidgetSize } from '../registry';
import { recipeTitle } from '@/utils/recipeTitle';

/**
 * Tiles + one chart / product row / recipe pair, the same for every tab:
 * outlined tiles 63 + gap 12 + a product or recipe card 105 (48 pt picture, title, meta).
 */
export const PANE_HEIGHT = 180;
const TOP_PRODUCTS = 3;
const LAST_RECIPES = 2;
/** A week with fewer things done than this shows the month instead (Mariia, 12 Oct). */
export const QUIET_WEEK = 3;

export interface AnalyticsWidgetProps {
  size: WidgetSize;
  locked?: boolean;
  onSeePlans?: () => void;
  holo?: WidgetFrameProps['holo'];
}

/** Nothing recorded yet: the first step, with the app's existing labels, and which example photo. */
const EMPTY_ACTION: Record<AnalyticsArea, { label: string; photo: number; go: (nav: any) => void }> = {
  fridge: { label: 'quick.open_fridge', photo: 1, go: (nav) => WIDGET_LINKS.fridge(nav) },
  kcal: { label: 'widgets.kcal.log', photo: 0, go: (nav) => WIDGET_LINKS.kcal(nav) },
  shopping: { label: 'analytics.actions.openShopping', photo: 2, go: (nav) => WIDGET_LINKS.shopping(nav) },
  recipes: { label: 'widgets.recipes.browse', photo: 0, go: (nav) => WIDGET_LINKS.recipes(nav) },
};

const Quiet: React.FC<{ text: string; testID?: string }> = ({ text, testID }) => {
  const colors = useTheme().colors;
  return (
    <FitText style={[styles.quiet, { color: colors.textSecondary }]} numberOfLines={2} testID={testID}>
      {text}
    </FitText>
  );
};

const Pane: React.FC<{ area: AnalyticsArea; data: Analytics; format: AnalyticsFormat; onSeePlans: () => void }> = ({ area, data, format, onSeePlans }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const examples = useExampleRecipeImages(true, 3);
  const [selected, setSelected] = useState<number | null>(null);
  const cur = data.current;
  const has = areaHasData(area, cur);
  const recipes = cur.recipes.cooks.slice(0, LAST_RECIPES);
  const photos = useRecipePhotos(area === 'recipes' ? recipes.map((r) => r.id) : []);

  useEffect(() => setSelected(null), [area]);

  const tiles = (
    <StatTiles
      tiles={areaTiles(area, cur, format, t).map((tile) => (area === 'fridge' && tile.key === 'saved' ? { ...tile, onPress: () => navigation.navigate('HolosJar') } : tile))}
      testID={`widget-analytics-${area}-tiles`}
    />
  );

  if (area === 'kcal' && cur.kcal.status === 'locked') {
    return (
      <View>
        {tiles}
        <Quiet text={t('analytics.empty.kcalLocked')} testID="widget-analytics-kcal-locked" />
        <TouchableOpacity onPress={onSeePlans} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={[styles.link, { color: colors.deepTurquoise }]}>{t('widgets.see_plans')}</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (!has) {
    const action = EMPTY_ACTION[area];
    return (
      <EmptyPrompt
        icon={WIDGET_ICONS[area]}
        image={examples[action.photo] ?? examples[0]}
        title={t(`analytics.widget.empty.${area}.title`)}
        text={t(`analytics.widget.empty.${area}.line`)}
        actionLabel={t(action.label)}
        onAction={() => action.go(navigation)}
        testID={`widget-analytics-${area}-empty`}
      />
    );
  }

  let picture: React.ReactNode = null;
  if (area === 'fridge' || area === 'kcal') {
    const chart = areaChart(area, cur, data.range, data.period, format, t);
    picture =
      area === 'kcal' ? (
        <BarChart
          bars={chart.bars}
          height={80}
          target={cur.kcal.status === 'ready' ? cur.kcal.target : null}
          selected={selected}
          onSelect={setSelected}
          tooltip={chart.tooltip}
          testID="widget-analytics-kcal-chart"
        />
      ) : (
        <BarChart bars={chart.bars} height={88} testID="widget-analytics-fridge-chart" />
      );
  } else if (area === 'shopping') {
    picture = (
      <View style={styles.products} testID="widget-analytics-shopping-top">
        {cur.shopping.products.slice(0, TOP_PRODUCTS).map((p) => (
          <ProductCard key={p.key} name={p.name} title={format.name(p.name)} meta={t('analytics.times', { count: p.count })} />
        ))}
      </View>
    );
  } else {
    picture = (
      <View style={styles.recipes} testID="widget-analytics-recipes-last">
        {recipes.map((r, i) => (
          <View key={`${r.id}-${i}`} style={[styles.recipe, { borderColor: colors.cardBorder }]}>
            <Image source={photos[r.id]?.image} style={[styles.recipePhoto, { backgroundColor: colors.surface }]} resizeMode="cover" accessibilityIgnoresInvertColors />
            <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
              {recipeTitle(photos[r.id]?.title || r.name) || t('analytics.recipes.unnamed')}
            </Text>
            <FitText style={[styles.cardMeta, { color: colors.textTertiary }]} numberOfLines={1}>
              {r.fromFridge ? t('analytics.recipes.dayFromFridge', { day: format.weekday(r.date) }) : format.weekday(r.date)}
            </FitText>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View>
      {tiles}
      <View style={styles.picture}>{picture}</View>
    </View>
  );
};

export const AnalyticsWidget: React.FC<AnalyticsWidgetProps> = ({ size, locked, onSeePlans }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const isFocused = useSafeIsFocused();
  const format = useAnalyticsFormat();
  const week = useAnalyticsStore((s) => s.byPeriod.week);
  const month = useAnalyticsStore((s) => s.byPeriod.month);
  const weekQuiet = !!week && activityCount(week.data.current) < QUIET_WEEK;
  const period: AnalyticsPeriod = weekQuiet && month && activityCount(month.data.current) > activityCount(week.data.current) ? 'month' : 'week';
  const entry = period === 'month' ? month : week;
  const loadStatus = useAnalyticsStore((s) => s.status[period]);
  const load = useAnalyticsStore((s) => s.load);
  const savedTab = useAnalyticsPrefs((s) => s.widgetTab);
  const setTab = useAnalyticsPrefs((s) => s.setWidgetTab);
  const hasActivity = useHasActivity();
  const activity = useActivityAnalytics();
  // A remembered Move tab falls back to Fridge once health is disconnected and the log is empty.
  const tab: AnalyticsWidgetTab = savedTab === 'activity' && !hasActivity ? 'fridge' : savedTab;

  useEffect(() => {
    if (isFocused) load('week').catch(() => {});
  }, [isFocused, load]);
  useEffect(() => {
    if (isFocused && weekQuiet) load('month').catch(() => {});
  }, [isFocused, weekQuiet, load]);

  const data = entry?.data;
  const kcalLocked = data?.current.kcal.status === 'locked';
  const seeKcalPlans = () => WIDGET_ACTIONS.seePlans(navigation, 'standard', 'analytics');
  // Holo's bubbles: this tab's line, the week in one sentence, the report.
  const bubbles = useMemo<HoloBubbleItem[]>(() => {
    if (!data) return [];
    const summary = pageSummary(data);
    if (tab === 'activity') {
      const note = activityNote(activity);
      return [
        { key: 'note', icon: WIDGET_ICONS.activity, eyebrow: t('analytics.areas.activity'), text: t(note.key, note.params), onPress: () => WIDGET_LINKS.activity(navigation) },
        { key: 'summary', icon: WIDGET_ICONS.analytics, eyebrow: t('analytics.title'), text: t(summary.key, summary.params), onPress: () => WIDGET_LINKS.analytics(navigation) },
        { key: 'report', icon: 'chatbubble-ellipses-outline', eyebrow: t('activity.chat.title'), text: t('activity.ask_holo'), onPress: () => WIDGET_ACTIONS.activityChat(navigation) },
      ];
    }
    const note = widgetNote(tab, data, format);
    return [
      {
        key: 'note',
        icon: WIDGET_ICONS[tab],
        eyebrow: t(`analytics.areas.${tab}`),
        text: t(note.key, note.params),
        onPress: () => (tab === 'kcal' && kcalLocked ? seeKcalPlans() : navigation.navigate('AnalyticsDetails', { area: tab, period })),
      },
      { key: 'summary', icon: WIDGET_ICONS.analytics, eyebrow: t('analytics.title'), text: t(summary.key, summary.params), onPress: () => WIDGET_LINKS.analytics(navigation) },
      { key: 'report', icon: 'chatbubble-ellipses-outline', eyebrow: t('analytics.chat.title'), text: t('analytics.askHolo'), onPress: () => WIDGET_ACTIONS.analyticsChat(navigation) },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, tab, period, format, t, kcalLocked, navigation, activity]);

  let status: WidgetStatus;
  if (locked) status = 'locked';
  else if (!entry) status = loadStatus === 'error' ? 'empty' : 'loading';
  else status = loadStatus === 'error' ? 'stale' : 'data';

  // An empty tab sizes to its card and button: no space below, the button's glow not clipped.
  const paneEmpty = !!data && (tab === 'activity' ? !activity.current.hasData : !(tab === 'kcal' && kcalLocked) && !areaHasData(tab, data.current));
  const tabKeys: readonly AnalyticsWidgetTab[] = hasActivity ? [...ANALYTICS_AREAS, 'activity'] : ANALYTICS_AREAS;
  const tabs = tabKeys.map((a) => ({ key: a, label: t(`analytics.areas.${a}`), icon: WIDGET_ICONS[a] }));

  return (
    <WidgetFrame
      widgetKey="analytics"
      size={size}
      status={status}
      titleSuffix={t(`analytics.periods.this.${period}`)}
      updatedAt={entry?.loadedAt}
      empty={{ text: t('analytics.error'), actionLabel: t('analytics.widget.open'), onAction: () => WIDGET_LINKS.analytics(navigation) }}
      locked={{ requiredPlan: 'free', onSeePlans: onSeePlans ?? (() => {}) }}
      onPress={() => WIDGET_LINKS.analytics(navigation)}
      holo={{ cards: [], hasNew: false, items: bubbles }}
      testID="widget-analytics"
    >
      {data ? (
        <View>
          <SegmentedTabs tabs={tabs} value={tab} onChange={setTab} compact testID="widget-analytics-tabs" tourAnchorId="home.analyticsTabs" />
          <View style={paneEmpty ? styles.paneEmpty : styles.pane} testID={`widget-analytics-pane-${tab}`}>
            {tab === 'activity' ? <AnalyticsActivityPane analytics={activity} format={format} /> : <Pane area={tab} data={data} format={format} onSeePlans={seeKcalPlans} />}
          </View>
        </View>
      ) : null}
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  pane: { height: PANE_HEIGHT, marginTop: spacing.md, overflow: 'hidden' },
  paneEmpty: { marginTop: spacing.md },
  picture: { marginTop: spacing.md },
  quiet: { ...textStyles.caption, marginTop: spacing.md },
  link: { ...textStyles.action, marginTop: spacing.sm },
  products: { flexDirection: 'row', gap: spacing.sm },
  // Shopping and recipe cards: the Meal plan slot (48 pt picture, caption title, micro meta).
  recipes: { flexDirection: 'row', gap: spacing.sm },
  recipe: { flex: 1, borderWidth: 1, borderRadius: borderRadius.medium, padding: spacing.sm },
  recipePhoto: { width: '100%', height: 48, borderRadius: borderRadius.small },
  cardTitle: { ...textStyles.caption, fontWeight: '600', marginTop: spacing.xs },
  cardMeta: { ...textStyles.micro, marginTop: 2 },
});
