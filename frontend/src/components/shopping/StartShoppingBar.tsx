/**
 * "Start shopping · N items" (reference `shopping/01-main-week-card.jpg`).
 * Sits at the end of the list, so it shows once the user scrolls down and
 * never covers a card (Mariia, 9 Oct). Until in-store mode exists it opens
 * the list in its existing Store grouping.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing } from '@/theme';

export const START_SHOPPING_HEIGHT = 52;

export interface StartShoppingBarProps {
  label: string;
  countLabel: string;
  /** Floating above the tab bar at this offset; omitted, the bar flows with the content. */
  bottom?: number;
  onPress: () => void;
  anchor?: React.ReactNode;
  testID?: string;
}

export const StartShoppingBar: React.FC<StartShoppingBarProps> = ({ label, countLabel, bottom, onPress, anchor, testID = 'start-shopping' }) => {
  const colors = useTheme().colors;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${countLabel}`}
      style={[styles.bar, bottom == null ? styles.inline : { position: 'absolute', left: 18, right: 18, bottom }, { backgroundColor: colors.scheme === 'light' ? colors.deepTurquoise : '#2EC4B6', shadowColor: '#2EC4B6' }]}
      testID={testID}
    >
      {anchor}
      <Ionicons name="cart-outline" size={20} color={colors.luxuryBlack} />
      <FitText style={[styles.label, { color: colors.luxuryBlack }]} numberOfLines={1}>
        {label}
      </FitText>
      <Text style={[styles.count, { color: colors.luxuryBlack }]} numberOfLines={1}>
        {` · ${countLabel}`}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  bar: {
    height: START_SHOPPING_HEIGHT,
    borderRadius: borderRadius.round,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 22,
    elevation: 6,
  },
  // 01: 26 pt below the last card (its own 12 pt margin plus this).
  inline: { marginTop: 14, marginBottom: spacing.xs },
  label: { fontSize: 16, lineHeight: 21, fontWeight: '600', marginLeft: spacing.sm, flexShrink: 1 },
  count: { fontSize: 15, lineHeight: 21, fontWeight: '400', flexShrink: 0 },
});
