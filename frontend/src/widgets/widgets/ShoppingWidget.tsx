/**
 * Shopping widget (A4; S15 Part C2): the current list as a checklist (Mariia's
 * mockup, 12 Oct): a circle per product, ticked ones struck through, and on a
 * wide widget the number left to buy, centred, with "+ Add" under it. Ticking saves
 * the item as checked (the Shopping screen's "in cart"); the tap is the
 * user's. A ticked product stays in the rows until Home is rebuilt, so the tap
 * can be undone where it was made.
 * 8A (mockup approved 7 Oct): when the user has a weekly budget and the
 * Shopping screen has priced the current list, the small widget adds a thin
 * budget bar and "€48 of €60". Reads the stores only; the only write is the
 * tick.
 */

import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { translateProductName } from '@/utils/productNameTranslation';
import { useTheme } from '@/hooks/useTheme';
import { useShoppingListStore, type ShoppingListItem, type ShoppingListEstimate } from '@/store/useShoppingListStore';
import { useUserStore } from '@/store/useUserStore';
import { budgetShare, overBy } from '@/shopping/budget';
import { formatMoney, fromMinor, toMinor } from '@/utils/money';
import { borderRadius, spacing, textStyles } from '@/theme';
import { WidgetFrame, type WidgetFrameProps, type WidgetStatus } from '../WidgetFrame';
import { WIDGET_LINKS } from '../links';
import type { WidgetSize } from '../registry';
import { TourAnchor } from '@/features/tour/TourAnchor';

/** Narrower than this, the number and "+ Add" leave the side column for one line under the rows. */
export const WIDE_MIN_WIDTH = 280;

export function listItems(lists: readonly { id: string; items?: ShoppingListItem[] }[], currentListId: string | null): ShoppingListItem[] {
  const list = (currentListId && lists.find((l) => l.id === currentListId)) || lists[0];
  return list?.items ?? [];
}

/**
 * The checklist rows: open products, plus the ones ticked here (`touched`) so
 * they stay struck through in place; at most `max`, in list order.
 */
export function checklistRows(items: readonly ShoppingListItem[], touched: ReadonlySet<string>, max: number): ShoppingListItem[] {
  return items.filter((i) => !i.is_checked || touched.has(i.id)).slice(0, max);
}

export interface BudgetLine {
  share: number;
  over: boolean;
  total: string;
  budget: string;
  overAmount: string | null;
}

/**
 * Bar + labels for the widget, or null when there is nothing honest to show:
 * no weekly budget, no estimate, or an estimate for another list.
 */
export function budgetLine(
  estimate: ShoppingListEstimate | null,
  currentListId: string | null,
  weeklyBudget: number | null | undefined,
  currency: string,
): BudgetLine | null {
  if (weeklyBudget == null || weeklyBudget <= 0 || !estimate) return null;
  if (estimate.listId !== currentListId) return null;
  const budgetMinor = toMinor(weeklyBudget, currency);
  const share = budgetShare(estimate.totalMinor, budgetMinor);
  if (share == null) return null;
  const overMinor = overBy(estimate.totalMinor, budgetMinor);
  return {
    share,
    over: overMinor > 0,
    total: formatMoney({ amount: fromMinor(estimate.totalMinor, estimate.currency), currency: estimate.currency }),
    budget: formatMoney({ amount: weeklyBudget, currency }),
    overAmount: overMinor > 0 ? formatMoney({ amount: fromMinor(overMinor, currency), currency }) : null,
  };
}

export interface ShoppingWidgetProps {
  size: WidgetSize;
  locked?: boolean;
  onSeePlans?: () => void;
  holo?: WidgetFrameProps['holo'];
}

export const ShoppingWidget: React.FC<ShoppingWidgetProps> = ({ size, locked, onSeePlans, holo }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const lists = useShoppingListStore((s) => s.lists);
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const isLoading = useShoppingListStore((s) => s.isLoading);
  const error = useShoppingListStore((s) => s.error);
  const lastEstimate = useShoppingListStore((s) => s.lastEstimate);
  const weeklyBudget = useUserStore((s) => s.settings.weeklyBudget);
  const currency = useUserStore((s) => s.settings.currency?.code) || 'USD';

  const toggleItem = useShoppingListStore((s) => s.toggleItem);
  const all = useMemo(() => listItems(lists, currentListId), [lists, currentListId]);
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [width, setWidth] = useState<number | null>(null);
  const wide = width == null || width >= WIDE_MIN_WIDTH;

  const isChecked = (item: ShoppingListItem) => (pending.has(item.id) ? !item.is_checked : item.is_checked);
  const left = all.filter((i) => !isChecked(i)).length;
  const rows = checklistRows(all, touched, size === 'large' ? 4 : 3);
  const budget = useMemo(
    () => budgetLine(lastEstimate, currentListId, weeklyBudget, currency),
    [lastEstimate, currentListId, weeklyBudget, currency],
  );

  const toggle = (id: string) => {
    if (pending.has(id)) return;
    setTouched((prev) => new Set(prev).add(id));
    setPending((prev) => new Set(prev).add(id));
    toggleItem(id)
      .catch(() => {})
      .finally(() =>
        setPending((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        }),
      );
  };

  let status: WidgetStatus = 'data';
  if (locked) status = 'locked';
  else if (isLoading && lists.length === 0) status = 'loading';
  else if (error && lists.length > 0) status = 'error';
  else if (rows.length === 0) status = 'empty';

  const budgetView = size !== 'large' && budget ? (
    <View testID="widget-shopping-budget">
      <View style={[styles.track, { backgroundColor: colors.cardBorder }]}>
        <View
          style={[styles.fill, { width: `${Math.round(budget.share * 100)}%`, backgroundColor: budget.over ? colors.critical : colors.deepTurquoise }]}
          testID="widget-shopping-budget-fill"
        />
      </View>
      <FitText style={[styles.preview, { color: colors.textSecondary }]} numberOfLines={2} testID="widget-shopping-budget-text">
        {[
          t('widgets.shopping.budget_of', { total: budget.total, budget: budget.budget }),
          budget.overAmount ? t('widgets.shopping.budget_over', { amount: budget.overAmount }) : null,
        ].filter(Boolean).join(' · ')}
      </FitText>
    </View>
  ) : null;

  const addButton = (
    <TouchableOpacity
      onPress={() => navigation.navigate('AddShoppingItem')}
      activeOpacity={0.8}
      accessibilityRole="button"
      style={[styles.add, { backgroundColor: colors.deepTurquoise }]}
      testID="widget-shopping-add"
    >
      <Ionicons name="add" size={16} color={colors.whiteGlacier} />
      <Text style={[styles.addText, { color: colors.whiteGlacier }]}>{t('common.add')}</Text>
    </TouchableOpacity>
  );

  return (
    <WidgetFrame
      widgetKey="shopping"
      size={size}
      status={status}
      empty={{ title: t('widgets.shopping.empty_title'), text: t('widgets.shopping.empty_line'), actionLabel: t('quick.open_shopping'), onAction: () => WIDGET_LINKS.shopping(navigation) }}
      locked={{ requiredPlan: 'free', onSeePlans: onSeePlans ?? (() => {}) }}
      onPress={() => WIDGET_LINKS.shopping(navigation)}
      holo={holo}
      testID="widget-shopping"
    >
      {/* 13 Oct: count first so the headline is visible even when the widget is compact; the sentence carries
          the number ("Залишилось 6 продуктів"), the bare "left to buy" label lost it. */}
      <FitText style={[styles.main, { color: colors.text }]} numberOfLines={2} testID="widget-shopping-count">
        {t('widgets.shopping.count', { count: left })}
      </FitText>
      <View style={styles.body} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} testID="widget-shopping-body">
        <View style={styles.rows} testID="widget-shopping-rows">
          {rows.map((item, index) => {
            const checked = isChecked(item);
            const name = translateProductName(item.name);
            return (
              <View
                key={item.id}
                style={[styles.row, index < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.divider }]}
                testID={`widget-shopping-row-${item.id}`}
              >
                <TouchableOpacity
                  onPress={() => toggle(item.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  accessibilityLabel={name}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  style={[
                    styles.circle,
                    { borderColor: checked ? colors.deepTurquoise : colors.textTertiary, backgroundColor: checked ? colors.deepTurquoise : 'transparent' },
                  ]}
                  testID={`widget-shopping-check-${item.id}`}
                >
                  {checked ? <Ionicons name="checkmark" size={14} color={colors.whiteGlacier} /> : null}
                </TouchableOpacity>
                <Text
                  style={[styles.name, { color: checked ? colors.textTertiary : colors.text }, checked && styles.struck]}
                  numberOfLines={1}
                  testID={`widget-shopping-name-${item.id}`}
                >
                  {name}
                </Text>
                {index === 0 ? <TourAnchor id="home.shoppingRow" /> : null}
              </View>
            );
          })}
        </View>
        {wide ? (
          <View style={styles.side} testID="widget-shopping-side">
            {addButton}
          </View>
        ) : null}
      </View>
      {budgetView}
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  // 14 px, the Recipes / Meal plan title size: "Залишилось 6 продуктів" read too big at body size (Mariia, 13 Oct).
  main: { fontSize: 14, lineHeight: 18, fontWeight: '700' },
  body: { flexDirection: 'row', marginTop: spacing.xs },
  rows: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs + 2 },
  circle: { width: 22, height: 22, borderRadius: borderRadius.round, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  // 14 px like the headline (Mariia, 13 Oct); the body line height stays so the rows keep their height.
  name: { ...textStyles.body, fontSize: 14, flex: 1 },
  struck: { textDecorationLine: 'line-through' },
  // The number and its label centred (the Analytics stat size, the empty card's title text), over the app's primary button.
  side: { width: 112, marginLeft: spacing.base, justifyContent: 'flex-end' },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, alignSelf: 'center', paddingHorizontal: spacing.lg, height: 40, borderRadius: borderRadius.medium },
  addText: { ...textStyles.caption, fontSize: 14, fontWeight: '600' },
  preview: { ...textStyles.caption, marginTop: spacing.xs },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: spacing.xs },
  fill: { height: 6, borderRadius: 3 },
});
