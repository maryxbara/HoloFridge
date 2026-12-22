/**
 * One Analytics area in detail (12 Oct; mockup `analytics/ai-02-fridge-details.jpg`
 * for Fridge, the same pattern for Kcal, Shopping and Recipes): a ring with
 * one sentence, filter chips, the rows with their actions, and one Holo tip
 * from the user's own pattern. Rows act only through existing features and
 * only after a tap and a confirm (analytics/actions.ts).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { Card } from '@/components/ui/Card';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import { BudgetRing } from '@/components/shopping/BudgetRing';
import { AnswerNote, RowPill } from '@/components/holo/chatV2/AnswerPrimitives';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useAnalyticsStore } from '@/analytics/useAnalyticsStore';
import { useAnalyticsPrefs, hasBuyLessHint } from '@/analytics/useAnalyticsPrefs';
import { useAnalyticsFormat, type AnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { HoloNote, ProductIconBox } from '@/analytics/AnalyticsParts';
import { detailsTip } from '@/analytics/report';
import { confirmBuyLess, confirmFreeze, confirmRemindSooner, freezable, openRecipeIdeas } from '@/analytics/actions';
import { WIDGET_ACTIONS } from '@/widgets/links';
import { WIDGET_ICONS } from '@/widgets/WidgetFrame';
import { ON_TRACK_SHARE, type AnalyticsArea, type AreaNumbers, type KcalDay, type ProductLine, type RecipeLine, type WastedLine } from '@/analytics/summary';
import type { RootStackParamList } from '@/navigation/types';
import { spacing, textStyles } from '@/theme';
import { recipeTitle } from '@/utils/recipeTitle';

type T = (key: string, opts?: Record<string, unknown>) => string;

export const FILTERS: Record<AnalyticsArea, readonly string[]> = {
  fridge: ['used', 'wasted', 'most'],
  kcal: ['all', 'onTrack', 'offTrack'],
  shopping: ['most', 'recent'],
  recipes: ['recent', 'fromFridge'],
};

const DEFAULT_FILTER: Record<AnalyticsArea, string> = { fridge: 'wasted', kcal: 'all', shopping: 'most', recipes: 'recent' };

/** Ring share, ring label and the hero sentence for an area. */
export function hero(area: AnalyticsArea, n: AreaNumbers, format: AnalyticsFormat, t: T): { share: number; label: string; sentence: string } {
  switch (area) {
    case 'fridge': {
      const f = n.fridge;
      if (f.usedPct == null) return { share: 0, label: '—', sentence: t('analytics.empty.fridge') };
      const sentence = f.savedBase != null ? t('analytics.details.fridge.heroSaved', { used: f.used, wasted: f.wasted, money: format.money(f.savedBase) }) : t('analytics.details.fridge.hero', { used: f.used, wasted: f.wasted });
      return { share: f.usedPct / 100, label: `${f.usedPct}%`, sentence };
    }
    case 'kcal': {
      const k = n.kcal;
      if (k.status !== 'ready' || k.loggedDays === 0) return { share: 0, label: '—', sentence: t(k.status === 'locked' ? 'analytics.empty.kcalLocked' : 'analytics.empty.kcal') };
      if (!k.target) return { share: 1, label: format.kcal(k.average ?? 0), sentence: t('analytics.details.kcal.heroNoTarget', { kcal: format.kcal(k.average ?? 0), count: k.loggedDays }) };
      return { share: k.daysOnTrack / k.loggedDays, label: `${k.daysOnTrack}/${k.loggedDays}`, sentence: t('analytics.details.kcal.hero', { kcal: format.kcal(k.average ?? 0), target: format.kcal(k.target), n: k.daysOnTrack, total: k.loggedDays }) };
    }
    case 'shopping': {
      const s = n.shopping;
      if (s.bought === 0) return { share: 0, label: '—', sentence: t('analytics.empty.shopping') };
      const parts = [t('analytics.details.shopping.bought', { count: s.bought })];
      if (s.fromList != null) parts.push(t('analytics.details.shopping.fromList', { count: s.fromList }));
      parts.push(s.spentBase != null ? t('analytics.details.shopping.spent', { money: format.money(s.spentBase) }) : t('analytics.details.shopping.noPrices'));
      return { share: s.fromList != null ? s.fromList / s.bought : 1, label: String(s.bought), sentence: t('analytics.details.join', { list: parts.join(', ') }) };
    }
    case 'recipes': {
      const r = n.recipes;
      if (r.cooked === 0) return { share: 0, label: '—', sentence: t('analytics.empty.recipes') };
      const parts = [t('analytics.details.recipes.cooked', { count: r.cooked }), t('analytics.details.recipes.servings', { count: r.servings })];
      if (r.fromFridge != null) parts.push(t('analytics.details.recipes.fromFridge', { count: r.fromFridge }));
      return { share: r.fromFridge != null ? r.fromFridge / r.cooked : 1, label: String(r.cooked), sentence: t('analytics.details.join', { list: parts.join(', ') }) };
    }
  }
}

export function filterCount(area: AnalyticsArea, filter: string, n: AreaNumbers): number | null {
  if (area === 'fridge') return filter === 'used' ? n.fridge.used : filter === 'wasted' ? n.fridge.wasted : null;
  if (area === 'kcal' && n.kcal.status === 'ready') {
    const logged = n.kcal.days.filter((d) => d.meals > 0).length;
    if (filter === 'onTrack') return n.kcal.daysOnTrack;
    if (filter === 'offTrack') return n.kcal.target ? logged - n.kcal.daysOnTrack : null;
    return logged;
  }
  if (area === 'recipes' && filter === 'fromFridge') return n.recipes.fromFridge;
  return null;
}

const Row: React.FC<{ name: string; title: string; detail?: string | null; detailTone?: 'critical' | 'muted'; actions?: React.ReactNode; onPress?: () => void; first: boolean; testID?: string }> = ({ name, title, detail, detailTone = 'muted', actions, onPress, first, testID }) => {
  const colors = useTheme().colors;
  const body = (
    <View style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]} testID={testID}>
      <ProductIconBox name={name} />
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {detail ? <Text style={[styles.rowDetail, { color: detailTone === 'critical' ? colors.critical : colors.textTertiary }]}>{detail}</Text> : null}
        {actions ? <View style={styles.pills}>{actions}</View> : null}
      </View>
    </View>
  );
  return onPress ? (
    <TouchableOpacity onPress={onPress} activeOpacity={0.75} accessibilityRole="button">
      {body}
    </TouchableOpacity>
  ) : (
    body
  );
};

export const AnalyticsDetailsScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'AnalyticsDetails'>>();
  const { area, period } = route.params;
  const colors = useTheme().colors;
  const isFocused = useSafeIsFocused();
  const format = useAnalyticsFormat();
  const entry = useAnalyticsStore((s) => s.byPeriod[period]);
  const status = useAnalyticsStore((s) => s.status[period]);
  const load = useAnalyticsStore((s) => s.load);
  const inventory = useInventoryStore((s) => s.items);
  const buyLess = useAnalyticsPrefs((s) => s.buyLess);
  const initial = route.params.filter && FILTERS[area].includes(route.params.filter) ? route.params.filter : DEFAULT_FILTER[area];
  const [filter, setFilter] = useState<string>(initial);

  useEffect(() => {
    if (isFocused) load(period).catch(() => {});
  }, [isFocused, load, period]);

  const data = entry?.data;
  const cur = data?.current;
  const range = data ? format.range(data.range.fromDate, data.range.toDate) : '';

  const name = (p: ProductLine) => format.name(p.name);
  const titleOf = (p: ProductLine) => (format.amount(p) ? `${name(p)} · ${format.amount(p)}` : name(p));
  const hinted = (p: ProductLine) => hasBuyLessHint(buyLess, p.name);

  const rows = useMemo(() => {
    if (!cur) return null;
    if (area === 'fridge') {
      if (filter === 'wasted') {
        return cur.fridge.wastedItems.map((p: WastedLine, i) => {
          const frozen = freezable(p.name, inventory);
          return (
            <Row
              key={p.key}
              first={i === 0}
              name={p.name}
              title={titleOf(p)}
              detail={t(p.expired ? 'analytics.fridge.expiredOn' : 'analytics.fridge.thrownOn', { day: format.day(p.lastDate) }) + (p.count > 1 ? ` · ${t('analytics.times', { count: p.count })}` : '')}
              detailTone="critical"
              testID={`details-wasted-${i}`}
              actions={
                <>
                  {frozen ? <RowPill label={t('analytics.actions.freezeIt')} onPress={() => confirmFreeze(frozen, name(p), t)} testID={`details-freeze-${i}`} /> : null}
                  {hinted(p) ? <RowPill label={t('analytics.actions.buyLessOn')} testID={`details-buyless-on-${i}`} /> : <RowPill label={t('analytics.actions.buyLess')} onPress={() => confirmBuyLess([p.name], t)} testID={`details-buyless-${i}`} />}
                  {p.expired ? <RowPill label={t('analytics.actions.remindSooner')} onPress={() => confirmRemindSooner(t)} testID={`details-remind-${i}`} /> : null}
                  <RowPill label={t('analytics.actions.recipeIdeas')} onPress={() => openRecipeIdeas(navigation, [p.name])} testID={`details-recipes-${i}`} />
                </>
              }
            />
          );
        });
      }
      const list = filter === 'used' ? [...cur.fridge.usedItems].sort((a, b) => b.lastDate.localeCompare(a.lastDate)) : cur.fridge.usedItems;
      return list.map((p, i) => (
        <Row key={p.key} first={i === 0} name={p.name} title={titleOf(p)} detail={filter === 'used' ? t('analytics.fridge.usedOn', { day: format.day(p.lastDate) }) : t('analytics.times', { count: p.count })} testID={`details-used-${i}`} actions={<RowPill label={t('analytics.actions.recipeIdeas')} onPress={() => openRecipeIdeas(navigation, [p.name])} />} />
      ));
    }
    if (area === 'kcal') {
      if (cur.kcal.status !== 'ready') return null;
      const target = cur.kcal.target;
      const onTrack = (d: KcalDay) => !!target && Math.abs(d.kcal - target) <= target * ON_TRACK_SHARE;
      const days = cur.kcal.days.filter((d) => d.meals > 0).filter((d) => (filter === 'onTrack' ? onTrack(d) : filter === 'offTrack' ? !onTrack(d) : true)).reverse();
      return days.map((d, i) => (
        <TouchableOpacity key={d.date} onPress={() => navigation.navigate('KcalDay', { date: d.date })} activeOpacity={0.75} accessibilityRole="button" testID={`details-day-${i}`}>
          <View style={[styles.dayRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>{format.day(d.date)}</Text>
            <Text style={[styles.rowDetail, styles.dayValue, { color: colors.textSecondary }]}>{t('analytics.chart.dayValue', { kcal: format.kcal(d.kcal), count: d.meals })}</Text>
          </View>
        </TouchableOpacity>
      ));
    }
    if (area === 'shopping') {
      const list = filter === 'recent' ? [...cur.shopping.products].sort((a, b) => b.lastDate.localeCompare(a.lastDate)) : cur.shopping.products;
      return list.map((p, i) => (
        <Row
          key={p.key}
          first={i === 0}
          name={p.name}
          title={titleOf(p)}
          detail={filter === 'recent' ? format.day(p.lastDate) : t('analytics.times', { count: p.count })}
          testID={`details-bought-${i}`}
          actions={p.count > 1 ? hinted(p) ? <RowPill label={t('analytics.actions.buyLessOn')} /> : <RowPill label={t('analytics.actions.buyLess')} onPress={() => confirmBuyLess([p.name], t)} /> : null}
        />
      ));
    }
    const cooks: RecipeLine[] = filter === 'fromFridge' ? cur.recipes.cooks.filter((c) => c.fromFridge) : cur.recipes.cooks;
    return cooks.map((r, i) => (
      <TouchableOpacity key={`${r.id}-${r.date}-${i}`} disabled={!r.id} onPress={() => navigation.navigate('RecipeDetail', { recipeId: r.id })} activeOpacity={0.75} accessibilityRole="button" testID={`details-recipe-${i}`}>
        <View style={[styles.dayRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider }]}>
          <View style={styles.recipeText}>
            <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
              {recipeTitle(r.name) || t('analytics.recipes.unnamed')}
            </Text>
            <Text style={[styles.rowDetail, { color: colors.textTertiary }]}>
              {[format.day(r.date), t('analytics.recipes.servingsCount', { count: r.servings }), r.fromFridge ? t('analytics.recipes.fromFridgeShort') : null].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    ));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, area, filter, inventory, buyLess, format, t, navigation, colors]);

  const h = cur ? hero(area, cur, format, t) : null;
  const tip = cur ? detailsTip(area, cur, format) : null;
  const locked = cur?.kcal.status === 'locked' && area === 'kcal';

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.header}>
          <SettingsPageHeader
            title={t(`analytics.areas.${area}`)}
            onBack={() => navigation.goBack()}
            backLabel={t('common.back')}
            right={<Text style={[styles.period, { color: colors.textTertiary }]}>{t(`analytics.periods.this.${period}`)}</Text>}
            testID="analytics-details"
          />
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {!cur || !h ? (
            status === 'error' ? (
              <Text style={[styles.quiet, { color: colors.textSecondary }]}>{t('analytics.error')}</Text>
            ) : (
              <ActivityIndicator color={colors.deepTurquoise} style={styles.loading} />
            )
          ) : (
            <>
              <Card padding={spacing.base}>
                <View style={styles.hero}>
                  <BudgetRing share={h.share} label={h.label} testID="details-ring" />
                  <Text style={[styles.heroText, { color: colors.text }]} testID="details-hero">
                    {h.sentence}
                  </Text>
                </View>
                {locked ? (
                  <TouchableOpacity onPress={() => WIDGET_ACTIONS.seePlans(navigation, 'standard', 'analytics')} accessibilityRole="button">
                    <Text style={[styles.link, { color: colors.deepTurquoise }]}>{t('widgets.see_plans')}</Text>
                  </TouchableOpacity>
                ) : null}
              </Card>
              {!locked ? (
                <>
                  <View style={styles.chips}>
                    <SegmentedTabs
                      tabs={FILTERS[area].map((f) => {
                        const n = filterCount(area, f, cur);
                        return { key: f, label: n != null ? `${t(`analytics.filters.${area}.${f}`)} · ${n}` : t(`analytics.filters.${area}.${f}`) };
                      })}
                      value={filter}
                      onChange={setFilter}
                      testID="details-filters"
                    />
                  </View>
                  <Card padding={spacing.base} style={styles.card}>
                    {rows && rows.length ? rows : <Text style={[styles.quiet, { color: colors.textSecondary }]} testID="details-none">{t(`analytics.details.none.${area}`)}</Text>}
                    <AnswerNote text={t(`analytics.source.${area}`, { range })} />
                  </Card>
                </>
              ) : null}
              {tip ? <HoloNote text={t(tip.key, tip.params)} eyebrow={t(`analytics.areas.${area}`)} icon={WIDGET_ICONS[area]} style={styles.card} testID="details-tip" /> : null}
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
  period: { ...textStyles.caption },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing['4xl'] + 50 },
  hero: { flexDirection: 'row', alignItems: 'center' },
  heroText: { ...textStyles.body, flex: 1, marginLeft: spacing.base },
  link: { ...textStyles.action, marginTop: spacing.sm },
  chips: { marginTop: spacing.md },
  card: { marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: spacing.md },
  rowText: { flex: 1, marginLeft: spacing.md },
  recipeText: { flex: 1 },
  rowTitle: { ...textStyles.body, fontWeight: '600' },
  rowDetail: { ...textStyles.caption, marginTop: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  dayRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  dayValue: { marginLeft: 'auto', marginTop: 0 },
  quiet: { ...textStyles.caption },
  loading: { marginTop: spacing['2xl'] },
});
