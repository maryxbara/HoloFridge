/**
 * Chat v2 shopping answer (mockup `00-chatref-1`, Shopping): the first few
 * lines Holo would add, "+ N more", then "Add N to list" / "Review". Adding
 * goes through the shared quick-action runner (Standard gate, one toast);
 * Review opens the list. Nothing is added without the tap.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { translateProductName } from '@/utils/productNameTranslation';
import { useProductNameCache } from '@/utils/productNameCache';
import { useTranslation } from 'react-i18next';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { isRecipeUnit, isVolumeUnit, isWeightUnit, normalizeUnit } from '@/utils/amountSystem';
import { spacing } from '@/theme';
import type { HoloQuickAction } from '@/components/holo/HoloQuickActions';
import { AnswerActions, AnswerNote, AnswerRow, useChatV2Palette } from './AnswerPrimitives';

export interface ShoppingAnswer {
  title?: string;
  groups: Array<{ group: string; items: Array<{ name: string; qty?: string; note?: string }> }>;
  budget_tip?: string;
}

interface Props {
  shoppingList: ShoppingAnswer;
  onQuickAction?: (action: HoloQuickAction) => void | Promise<void>;
  testID?: string;
}

const COLLAPSED = 3;

/** "Milk (1 l)" — the shape the runner's ingredient parser reads back. */
export function shoppingLines(list: ShoppingAnswer): string[] {
  return answerRows(list).map((i) => (i.qty ? `${translateProductName(i.name)} (${i.qty})` : translateProductName(i.name)));
}

/** Chat history is cached on the device, so a stored answer may predate the `groups` shape. */
function answerRows(list: ShoppingAnswer) {
  const groups = Array.isArray(list?.groups) ? list.groups : [];
  return groups.flatMap((g) => (Array.isArray(g?.items) ? g.items : []).map((i) => ({ ...i, group: g.group })));
}

const AMOUNT = /^(\d+(?:\.\d+)?)\s*([a-zA-Z][a-zA-Z ]*)?$/;

/**
 * A card amount the way the app writes amounts ("300 г", "2 шт"). The server
 * writes "300 g" / "2 pcs"; a qty in any other shape (a model's "1 пачка")
 * is shown as it came.
 */
export function displayQty(
  qty: string,
  formatWithUnit: (value: number, unit: string) => string,
  translateUnit: (unit: string) => string,
): string {
  const match = AMOUNT.exec(qty.trim());
  if (!match) return qty;
  const value = Number(match[1]);
  const unit = normalizeUnit(match[2] ?? 'pcs');
  if (unit === 'pcs') return `${match[1]} ${translateUnit('pcs')}`;
  if (!isWeightUnit(unit) && !isVolumeUnit(unit) && !isRecipeUnit(unit)) return qty;
  return formatWithUnit(value, unit);
}

export const ShoppingAnswerCard: React.FC<Props> = ({ shoppingList, onQuickAction, testID = 'shopping-answer' }) => {
  const { t } = useTranslation();
  useProductNameCache((st) => st.version);
  const { formatWithUnit, translateUnit } = useMeasurementSystem();
  const p = useChatV2Palette();
  const [expanded, setExpanded] = React.useState(false);

  const rows = React.useMemo(() => answerRows(shoppingList), [shoppingList]);
  if (rows.length === 0) return null;
  const visible = expanded ? rows : rows.slice(0, COLLAPSED);
  const hidden = rows.length - visible.length;

  const addAll = () =>
    void onQuickAction?.({
      id: 'shopping:add',
      label: t('holoChatV2.shopping.add', { count: rows.length }),
      run: { kind: 'add_to_shopping', items: shoppingLines(shoppingList) },
    });
  const review = () => void onQuickAction?.({ id: 'nav:shopping', label: t('holoChatV2.shopping.review'), run: { kind: 'navigate', target: 'shopping' } });

  return (
    <View testID={testID}>
      {visible.map((item, index) => (
        <AnswerRow
          key={`${item.name}-${index}`}
          emoji={resolveProductEmoji(item.name)}
          title={item.qty ? `${translateProductName(item.name)} · ${displayQty(item.qty, formatWithUnit, translateUnit)}` : translateProductName(item.name)}
          detail={item.note || null}
          divider={index < visible.length - 1 || hidden > 0}
          testID={`${testID}-row-${index}`}
        />
      ))}
      {hidden > 0 ? (
        <TouchableOpacity onPress={() => setExpanded(true)} style={styles.more} accessibilityRole="button" testID={`${testID}-more`}>
          <Text style={[styles.moreText, { color: p.primary }]}>{t('holoChatV2.more', { count: hidden })}</Text>
        </TouchableOpacity>
      ) : null}
      {onQuickAction ? (
        <AnswerActions
          primary={{ label: t('holoChatV2.shopping.add', { count: rows.length }), onPress: addAll, testID: `${testID}-add` }}
          secondary={{ label: t('holoChatV2.shopping.review'), onPress: review, testID: `${testID}-review` }}
        />
      ) : null}
      <AnswerNote text={shoppingList.budget_tip?.trim() || t('holoChatV2.shopping.note')} />
    </View>
  );
};

const styles = StyleSheet.create({
  more: { paddingVertical: spacing.sm },
  moreText: { fontSize: 14, fontWeight: '600' },
});
