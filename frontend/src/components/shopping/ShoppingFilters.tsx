/**
 * Holo upgrade S18: Essentials · Favourites · Budget on one list (C6, A10).
 * The Budget filter adds the budget bar with the over-budget delta; when the
 * user has no budget set, the bar compares against what they usually spend
 * (server suggestion, 8 Oct). Essentials and Favourites fill themselves from
 * the user's actions; "Mark items" stays as a manual override on the device
 * (`shopping/essentials.ts`).
 */

import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { SHOPPING_FILTERS, nameKey, useShoppingMarksStore, type ShoppingFilterKey } from '@/shopping/essentials';
import { budgetShare } from '@/shopping/budget';

export interface ShoppingFiltersProps {
  active: ShoppingFilterKey | null;
  onChange: (next: ShoppingFilterKey | null) => void;
  /** Distinct line names on the list, for the Mark items sheet. */
  lineNames: readonly string[];
  totalMinor: number | null;
  budgetMinor: number | null;
  /** True when `budgetMinor` is the derived "usual week" rather than a budget the user set. */
  budgetIsUsual?: boolean;
  /** Formatted over-budget text, e.g. "€6 over"; null when under or unknown. */
  overText: string | null;
  testID?: string;
}

export const ShoppingFilters: React.FC<ShoppingFiltersProps> = ({ active, onChange, lineNames, totalMinor, budgetMinor, budgetIsUsual = false, overText, testID = 'shopping-filters' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const [marking, setMarking] = useState(false);
  const share = budgetShare(totalMinor, budgetMinor);

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={[styles.segment, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
        {SHOPPING_FILTERS.map((key) => {
          const on = active === key;
          return (
            <TouchableOpacity
              key={key}
              onPress={() => onChange(on ? null : key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              testID={`${testID}-${key}`}
              style={[styles.pill, on && { backgroundColor: colors.deepTurquoise }]}
            >
              <Text style={[styles.pillText, { color: on ? colors.luxuryBlack : colors.textSecondary }]}>{t(`shoppingV2.filters.${key}`)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {active === 'budget' ? (
        <View style={styles.budget} testID={`${testID}-budget-bar`}>
          <View style={[styles.track, { backgroundColor: colors.cardBorder }]}>
            <View style={[styles.fill, { width: `${Math.round((share ?? 0) * 100)}%`, backgroundColor: overText ? colors.critical : colors.deepTurquoise }]} />
          </View>
          <Text style={[styles.budgetText, { color: overText ? colors.critical : colors.textSecondary }]}>
            {budgetMinor == null ? t('shoppingV2.budget.no_budget') : overText ?? t(budgetIsUsual ? 'shoppingV2.budget.within_usual' : 'shoppingV2.budget.within')}
          </Text>
        </View>
      ) : null}

      {active === 'essentials' || active === 'favourites' ? (
        <TouchableOpacity onPress={() => setMarking(true)} accessibilityRole="button" style={styles.markBtn} testID={`${testID}-mark`}>
          <Text style={[styles.markText, { color: colors.deepTurquoise }]}>{t('shoppingV2.mark.open')}</Text>
        </TouchableOpacity>
      ) : null}

      <MarkItemsSheet visible={marking} onClose={() => setMarking(false)} lineNames={lineNames} />
    </View>
  );
};

interface MarkItemsSheetProps {
  visible: boolean;
  onClose: () => void;
  lineNames: readonly string[];
}

export const MarkItemsSheet: React.FC<MarkItemsSheetProps> = ({ visible, onClose, lineNames }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const essential = useShoppingMarksStore((s) => s.essential);
  const favourite = useShoppingMarksStore((s) => s.favourite);
  const toggleEssential = useShoppingMarksStore((s) => s.toggleEssential);
  const toggleFavourite = useShoppingMarksStore((s) => s.toggleFavourite);
  const names = [...new Set(lineNames.map((n) => n.trim()).filter(Boolean))];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.background, borderColor: colors.cardBorder }]} testID="mark-items-sheet">
          <Text style={[styles.sheetTitle, { color: colors.text }]}>{t('shoppingV2.mark.title')}</Text>
          <Text style={[styles.sheetHint, { color: colors.textSecondary }]}>{t('shoppingV2.mark.hint')}</Text>
          <ScrollView style={styles.sheetList}>
            {names.length === 0 ? <Text style={[styles.sheetHint, { color: colors.textSecondary }]}>{t('shoppingV2.mark.empty')}</Text> : null}
            {names.map((name) => {
              const key = nameKey(name);
              const isE = essential.includes(key);
              const isF = favourite.includes(key);
              return (
                <View key={key} style={[styles.markRow, { borderColor: colors.cardBorder }]}>
                  <Text style={[styles.markName, { color: colors.text }]} numberOfLines={1}>
                    {name}
                  </Text>
                  <TouchableOpacity onPress={() => toggleEssential(name)} accessibilityRole="button" accessibilityState={{ selected: isE }} testID={`mark-essential-${key}`} style={[styles.markChip, { borderColor: isE ? colors.deepTurquoise : colors.cardBorder, backgroundColor: isE ? colors.surface : colors.card }]}>
                    <Text style={[styles.markChipText, { color: isE ? colors.deepTurquoise : colors.textSecondary }]}>{t('shoppingV2.filters.essentials')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => toggleFavourite(name)} accessibilityRole="button" accessibilityState={{ selected: isF }} testID={`mark-favourite-${key}`} style={[styles.markChip, { borderColor: isF ? colors.deepTurquoise : colors.cardBorder, backgroundColor: isF ? colors.surface : colors.card }]}>
                    <Text style={[styles.markChipText, { color: isF ? colors.deepTurquoise : colors.textSecondary }]}>{t('shoppingV2.mark.favourite')}</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </ScrollView>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" style={[styles.done, { backgroundColor: colors.deepTurquoise }]} testID="mark-items-done">
            <Text style={[styles.doneText, { color: colors.luxuryBlack }]}>{t('shoppingV2.mark.done')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  segment: { flexDirection: 'row', borderRadius: borderRadius.round, borderWidth: 1, padding: spacing.xs },
  pill: { flex: 1, minHeight: 40, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  pillText: { ...textStyles.action },
  budget: { marginTop: spacing.md },
  track: { height: 6, borderRadius: borderRadius.small, overflow: 'hidden' },
  fill: { height: 6, borderRadius: borderRadius.small },
  budgetText: { ...textStyles.caption, marginTop: spacing.xs },
  markBtn: { minHeight: 32, justifyContent: 'center', marginTop: spacing.xs },
  markText: { ...textStyles.caption, fontWeight: '600' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { borderTopLeftRadius: borderRadius.extraLarge, borderTopRightRadius: borderRadius.extraLarge, borderWidth: 1, padding: spacing.lg, maxHeight: '80%' },
  sheetTitle: { ...textStyles.h3 },
  sheetHint: { ...textStyles.caption, marginTop: spacing.xs },
  sheetList: { marginTop: spacing.md },
  markRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  markName: { ...textStyles.body, flex: 1 },
  markChip: { borderRadius: borderRadius.round, borderWidth: 1, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, marginLeft: spacing.sm },
  markChipText: { ...textStyles.micro, fontWeight: '600' },
  done: { minHeight: 48, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md },
  doneText: { ...textStyles.action },
});
