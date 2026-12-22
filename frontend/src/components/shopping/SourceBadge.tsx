/**
 * Holo upgrade S18: line origin badge (C6). `Holo` for lines added from a
 * suggestion or the chat, `recipe` for lines from a recipe or plan that do
 * not already carry the recipe-name chip. Manual lines render nothing.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';

export interface SourceBadgeProps {
  kind: 'holo' | 'recipe' | null;
  testID?: string;
}

export const SourceBadge: React.FC<SourceBadgeProps> = ({ kind, testID }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  if (!kind) return null;
  return (
    <View style={[styles.badge, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]} testID={testID}>
      <Text style={[styles.text, { color: kind === 'holo' ? colors.deepTurquoise : colors.textSecondary }]}>{t(`shoppingV2.badge.${kind}`)}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: { borderRadius: borderRadius.round, borderWidth: 1, paddingHorizontal: spacing.sm, paddingVertical: 2, marginLeft: spacing.sm, alignSelf: 'center' },
  text: { ...textStyles.micro, fontWeight: '600' },
});
