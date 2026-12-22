/**
 * Holo upgrade S18: "Ready for your week" (C6, `shopping-ready-for-week.jpg`).
 * Up to three actionable rows, each with its own button:
 *   - a favourite that is not at home and not on the list       → Add
 *   - tonight's pick needs an ingredient the fridge lacks        → Add
 *   - the list is over the weekly budget                         → Review
 * Nothing is added without the tap. Review opens a sheet with the server's
 * swap preview; only Apply writes, and the parent does the writing.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { formatMoney } from '@/utils/money';
import { totalSaving, type BudgetPreview, type BudgetSwap, type PreviewResult } from '@/shopping/budget';

export interface WeekRow {
  key: 'favourite' | 'recipe' | 'budget';
  text: string;
  emoji: string;
  action: 'add' | 'review';
}

export interface ReadyForWeekBlockProps {
  rows: WeekRow[];
  onAdd: (row: WeekRow) => void;
  /** Loads the preview; the sheet shows it. */
  onPreview: () => Promise<PreviewResult>;
  /** Writes the chosen swaps. Resolves when done. */
  onApply: (swaps: BudgetSwap[]) => Promise<void>;
  onLocked?: () => void;
  testID?: string;
}

export const ReadyForWeekBlock: React.FC<ReadyForWeekBlockProps> = ({ rows, onAdd, onPreview, onApply, onLocked, testID = 'week-block' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const [sheet, setSheet] = useState<{ status: 'loading' } | { status: 'ready'; preview: BudgetPreview } | { status: 'error'; reason: string } | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());

  const review = useCallback(async () => {
    setSheet({ status: 'loading' });
    const r = await onPreview();
    if (r.ok) {
      setSheet({ status: 'ready', preview: r.preview });
      return;
    }
    if (r.reason === 'locked') {
      setSheet(null);
      onLocked?.();
      return;
    }
    setSheet({ status: 'error', reason: r.reason });
  }, [onPreview, onLocked]);

  const add = useCallback(
    (row: WeekRow) => {
      if (added.has(row.key)) return;
      setAdded((s) => new Set(s).add(row.key));
      onAdd(row);
    },
    [added, onAdd],
  );

  if (rows.length === 0) return null;

  return (
    <View testID={testID}>
      <Card style={[styles.card, { borderColor: colors.deepTurquoise }]} padding={spacing.base}>
        <View style={styles.head}>
          <View style={styles.avatar}>
            <HoloHologram size={36} intensity={0.8} interactive={false} animationState="idle" />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>{t('shoppingV2.week.title')}</Text>
        </View>
        {rows.map((row) => {
          const done = added.has(row.key);
          return (
            <View key={row.key} style={[styles.row, { backgroundColor: colors.surface }]} testID={`${testID}-row-${row.key}`}>
              <View style={[styles.icon, { backgroundColor: colors.card }]}>
                {/* Product rows show the Holo product emoji; the budget row a glyph (reference `shopping-ready-for-week.jpg`). */}
                {row.key === 'budget' ? <Ionicons name="cash-outline" size={20} color={colors.deepTurquoise} /> : <HoloEmoji emoji={row.emoji} size={24} />}
              </View>
              <Text style={[styles.rowText, { color: colors.text }]}>{row.text}</Text>
              {row.action === 'add' ? (
                <TouchableOpacity
                  onPress={() => add(row)}
                  disabled={done}
                  accessibilityRole="button"
                  testID={`${testID}-add-${row.key}`}
                  style={[styles.btn, { backgroundColor: done ? colors.card : colors.deepTurquoise }]}
                >
                  <Text style={[styles.btnText, { color: done ? colors.textSecondary : colors.luxuryBlack }]}>{done ? t('shoppingV2.week.added') : t('shoppingV2.week.add')}</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={review} accessibilityRole="button" testID={`${testID}-review`} style={[styles.btn, { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1 }]}>
                  <Text style={[styles.btnText, { color: colors.text }]}>{t('shoppingV2.week.review')}</Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </Card>
      <BudgetReviewSheet state={sheet} onClose={() => setSheet(null)} onApply={onApply} />
    </View>
  );
};

interface BudgetReviewSheetProps {
  state: { status: 'loading' } | { status: 'ready'; preview: BudgetPreview } | { status: 'error'; reason: string } | null;
  onClose: () => void;
  onApply: (swaps: BudgetSwap[]) => Promise<void>;
}

export const BudgetReviewSheet: React.FC<BudgetReviewSheetProps> = ({ state, onClose, onApply }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const [off, setOff] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const preview = state?.status === 'ready' ? state.preview : null;
  const selected = useMemo(() => new Set((preview?.swaps ?? []).map((s) => s.item_id).filter((id) => !off.has(id))), [preview, off]);
  const saving = preview ? totalSaving(preview.swaps, selected) : 0;
  const money = (minor: number) => (preview ? formatMoney({ amount: minor / 100, currency: preview.currency }) : '');

  const apply = useCallback(async () => {
    if (!preview || applying) return;
    setApplying(true);
    try {
      await onApply(preview.swaps.filter((s) => selected.has(s.item_id)));
      onClose();
    } finally {
      setApplying(false);
    }
  }, [preview, applying, onApply, selected, onClose]);

  return (
    <Modal visible={state !== null} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.background, borderColor: colors.cardBorder }]} testID="budget-review-sheet">
          <Text style={[styles.sheetTitle, { color: colors.text }]}>{t('shoppingV2.review.title')}</Text>
          {state?.status === 'loading' ? <ActivityIndicator color={colors.deepTurquoise} style={styles.spinner} /> : null}
          {state?.status === 'error' ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{t(`shoppingV2.review.${state.reason}`)}</Text> : null}
          {preview ? (
            <>
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                {t('shoppingV2.review.summary', { total: money(preview.total_minor), budget: money(preview.budget_minor) })}
              </Text>
              {preview.swaps.length === 0 ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('shoppingV2.review.no_swaps')}</Text> : null}
              {preview.swaps.map((s) => {
                const on = selected.has(s.item_id);
                return (
                  <TouchableOpacity
                    key={s.item_id}
                    onPress={() => setOff((prev) => {
                      const next = new Set(prev);
                      if (next.has(s.item_id)) next.delete(s.item_id);
                      else next.add(s.item_id);
                      return next;
                    })}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    testID={`review-swap-${s.item_id}`}
                    style={[styles.swapRow, { borderColor: colors.cardBorder }]}
                  >
                    <View style={[styles.check, { borderColor: on ? colors.deepTurquoise : colors.cardBorder, backgroundColor: on ? colors.deepTurquoise : 'transparent' }]} />
                    <View style={styles.swapText}>
                      <Text style={[styles.swapMain, { color: colors.text }]}>{t('shoppingV2.review.swap', { from: s.from, to: s.to })}</Text>
                      <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('shoppingV2.review.saves', { amount: money(s.save_minor) })}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
              <Text style={[styles.total, { color: colors.text }]}>{t('shoppingV2.review.after', { amount: money(preview.total_minor - saving) })}</Text>
            </>
          ) : null}
          <View style={styles.actions}>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1 }]} testID="review-cancel">
              <Text style={[styles.btnText, { color: colors.text }]}>{t('shoppingV2.review.cancel')}</Text>
            </TouchableOpacity>
            {preview && preview.swaps.length > 0 ? (
              <TouchableOpacity onPress={apply} disabled={applying || selected.size === 0} accessibilityRole="button" style={[styles.actionBtn, styles.actionLast, { backgroundColor: colors.deepTurquoise }]} testID="review-apply">
                <Text style={[styles.btnText, { color: colors.luxuryBlack }]}>{t('shoppingV2.review.apply', { count: selected.size })}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: borderRadius.large, borderWidth: 1, marginBottom: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  avatar: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  title: { ...textStyles.cardTitle, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.medium, padding: spacing.md, marginBottom: spacing.sm },
  icon: { width: 40, height: 40, borderRadius: borderRadius.medium, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  // A step below body (Mariia, 8 Oct: "a bit smaller"), same size as the action labels.
  rowText: { ...textStyles.body, fontSize: 14, lineHeight: 20, flex: 1 },
  btn: { minHeight: 36, borderRadius: borderRadius.round, paddingHorizontal: spacing.base, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.sm },
  btnText: { ...textStyles.action },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { borderTopLeftRadius: borderRadius.extraLarge, borderTopRightRadius: borderRadius.extraLarge, borderWidth: 1, padding: spacing.lg },
  sheetTitle: { ...textStyles.h3 },
  spinner: { marginVertical: spacing.lg },
  hint: { ...textStyles.caption, marginTop: spacing.xs },
  swapRow: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, marginTop: spacing.sm },
  check: { width: 20, height: 20, borderRadius: borderRadius.small, borderWidth: 1.5, marginRight: spacing.md },
  swapText: { flex: 1 },
  swapMain: { ...textStyles.body },
  total: { ...textStyles.body, fontWeight: '600', marginTop: spacing.md },
  actions: { flexDirection: 'row', marginTop: spacing.lg },
  actionBtn: { flex: 1, minHeight: 48, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  actionLast: { marginLeft: spacing.md },
});
