/**
 * Holo upgrade S17: entry cards (C5, `recipes-for-your-goals.jpg`).
 *   "12 recipes from your fridge · Eggs, spinach, chicken, tomatoes and 3 more"
 *   "A plan for this week"      → the existing meal plan tab (MealPlanWeek in S21)
 *   "Dinners under 500 kcal"    → kcal-bounded filter on the list
 * Pure presentation; the numbers are computed by the screen.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useLux } from '@/components/lux/kit';
import { LineIcon, type LineIconName } from '@/components/lux/LineIcon';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { fridgeNames } from '@/recipes/rotation';
import { ingredientList } from '@/utils/ingredientList';

export interface EntryCardsProps {
  cookableCount: number;
  fridgeItemNames: readonly string[];
  dinnerKcal: number;
  onFromFridge: () => void;
  onPlanWeek: () => void;
  onDinnersUnder: () => void;
  testID?: string;
}

/**
 * Recipes v3 (18 Nov 2026, Mariia: the old cards under "For you today" did not
 * match the new page): one glass list, three rows with a line icon in a teal
 * tile, a hairline between them and a chevron — the boards' sheet-row style.
 */
export const EntryCards: React.FC<EntryCardsProps> = ({ cookableCount, fridgeItemNames, dinnerKcal, onFromFridge, onPlanWeek, onDinnersUnder, testID = 'entry' }) => {
  const { t } = useTranslation();
  const p = useLux();
  const { head, more } = fridgeNames(fridgeItemNames);
  const names = ingredientList(head);
  const sub = head.length === 0 ? t('recipesV2.entry.no_items') : more > 0 ? t('recipesV2.entry.names_more', { names, count: more }) : names;
  const rows: { key: string; icon: LineIconName; title: string; detail?: string; onPress: () => void; anchor: string }[] = [
    { key: 'fridge', icon: 'leaf', title: t('recipesV2.entry.from_fridge', { count: cookableCount }), detail: sub, onPress: onFromFridge, anchor: 'recipes.entryFridge' },
    { key: 'plan', icon: 'cal', title: t('recipesV2.entry.plan_week'), onPress: onPlanWeek, anchor: 'recipes.entryPlan' },
    { key: 'kcal', icon: 'flame', title: t('recipesV2.entry.dinners_under', { count: dinnerKcal }), onPress: onDinnersUnder, anchor: 'recipes.entryKcal' },
  ];

  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]} testID={testID}>
      {rows.map((r, i) => (
        <TouchableOpacity
          key={r.key}
          onPress={r.onPress}
          activeOpacity={0.75}
          accessibilityRole="button"
          style={[styles.row, i < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.line }]}
          testID={`${testID}-${r.key}`}
        >
          <View style={[styles.tile, { backgroundColor: p.dark ? '#16302D' : '#E3F2EF' }]}>
            <LineIcon name={r.icon} size={18} color={p.tealSoft} />
          </View>
          <View style={styles.text}>
            <Text style={[styles.title, { color: p.ink }]} numberOfLines={1}>{r.title}</Text>
            {r.detail ? <Text style={[styles.detail, { color: p.muted }]} numberOfLines={1}>{r.detail}</Text> : null}
          </View>
          <LineIcon name="chev" size={15} color={p.faint} />
          <TourAnchor id={r.anchor} />
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, paddingHorizontal: 16, marginTop: 6, marginBottom: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  tile: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '600', letterSpacing: -0.1 },
  detail: { fontSize: 12.5, marginTop: 2 },
});
