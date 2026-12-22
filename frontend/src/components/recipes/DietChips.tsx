/**
 * Holo upgrade S17: "Your diet" chips (C5, `recipes-for-your-goals.jpg`).
 * Eight goals inline; "Edit" expands the full list (adds Gluten-free,
 * Sugar-free, Paleo) as a multi-select. A tap on a chip makes it the primary
 * goal, which Profile has always saved to `user_settings.diet_type`; extra
 * goals stay in `useDietGoalsStore` until S21 adds `diet_tags`.
 */

import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { DIET_GOALS, allGoals, chipOrder, useDietGoalsStore, usePrimaryGoal, type DietGoal } from '@/recipes/diets';

export interface DietChipsProps {
  testID?: string;
}

export const DietChips: React.FC<DietChipsProps> = ({ testID = 'diet-chips' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const primary = usePrimaryGoal();
  const secondary = useDietGoalsStore((s) => s.secondary);
  const pick = useDietGoalsStore((s) => s.pick);
  const setAll = useDietGoalsStore((s) => s.setAll);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DietGoal[]>([]);

  const selected = allGoals(primary, secondary);

  const startEdit = useCallback(() => {
    setDraft(selected.filter((g) => g !== 'balanced'));
    setEditing(true);
  }, [selected]);

  const toggleDraft = useCallback((g: DietGoal) => {
    setDraft((d) => (d.includes(g) ? d.filter((x) => x !== g) : [...d, g]));
  }, []);

  const done = useCallback(() => {
    setEditing(false);
    void setAll(draft);
  }, [draft, setAll]);

  const chips = editing ? DIET_GOALS.filter((g) => g !== 'balanced') : chipOrder(selected);
  const isOn = (g: DietGoal) => (editing ? draft.includes(g) : selected.includes(g) || (g === 'balanced' && selected.length === 0));

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.text }]}>{t('recipesV2.diet.title')}</Text>
        <TouchableOpacity onPress={editing ? done : startEdit} accessibilityRole="button" testID={`${testID}-edit`} style={styles.editBtn}>
          <Text style={[styles.edit, { color: colors.deepTurquoise }]}>{editing ? t('recipesV2.diet.done') : t('recipesV2.diet.edit')}</Text>
        </TouchableOpacity>
      </View>
      <ScrollView horizontal={!editing} showsHorizontalScrollIndicator={false} contentContainerStyle={editing ? styles.row : styles.rowScroll}>
        {chips.map((g) => {
          const on = isOn(g);
          return (
            <TouchableOpacity
              key={g}
              onPress={() => (editing ? toggleDraft(g) : void pick(g))}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              testID={`${testID}-${g}`}
              style={[
                styles.chip,
                { backgroundColor: on ? colors.surface : colors.card, borderColor: on ? colors.deepTurquoise : colors.cardBorder },
              ]}
            >
              <Text style={[styles.chipText, { color: on ? colors.deepTurquoise : colors.textSecondary }]}>{t(`recipesV2.diet.goals.${g}`)}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  title: { ...textStyles.cardTitle },
  editBtn: { minHeight: 32, justifyContent: 'center', paddingHorizontal: spacing.xs },
  edit: { ...textStyles.action },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  rowScroll: { flexDirection: 'row' },
  chip: { borderRadius: borderRadius.round, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginRight: spacing.sm, marginBottom: spacing.sm },
  chipText: { ...textStyles.body },
});
