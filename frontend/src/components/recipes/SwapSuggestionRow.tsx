/**
 * Holo upgrade S17: swap suggestion row (C5). "You can cook Creamy pasta with
 * 2 swaps from your fridge · SHOWS SWAPS". Replaces the "Cook it anyway"
 * button on the Recipes page; tapping opens RecipeDetail with Holo's first
 * swap bubble open. Rendered only when the guide has a `cook_it_anyway`
 * card for this page.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';

export interface SwapSuggestionRowProps {
  recipeTitle: string;
  swaps: number;
  onPress: () => void;
  testID?: string;
}

export const SwapSuggestionRow: React.FC<SwapSuggestionRowProps> = ({ recipeTitle, swaps, onPress, testID = 'swap-row' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="button" testID={testID}>
      <Card style={styles.card} padding={spacing.base}>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: colors.surface }]}>
            <Ionicons name="swap-horizontal" size={20} color={colors.deepTurquoise} />
          </View>
          <View style={styles.text}>
            <Text style={[styles.body, { color: colors.text }]}>{t('recipesV2.swap.body', { recipe: recipeTitle, count: swaps })}</Text>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('recipesV2.swap.cta')}</Text>
          </View>
          <Text style={[styles.chevron, { color: colors.textTertiary }]}>›</Text>
        </View>
      </Card>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: borderRadius.large, marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center' },
  icon: { width: 40, height: 40, borderRadius: borderRadius.medium, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  text: { flex: 1 },
  body: { ...textStyles.body },
  eyebrow: { ...textStyles.micro, letterSpacing: 1, marginTop: spacing.xs, textTransform: 'uppercase' },
  chevron: { ...textStyles.h2, marginLeft: spacing.sm },
});
