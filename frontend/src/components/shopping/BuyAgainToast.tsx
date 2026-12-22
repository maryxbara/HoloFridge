/**
 * "3 added · €4.98 to your list. Undo" above the tab bar (reference
 * `shopping/buyagain-05-added.jpg`). The screen owns the timer and the undo.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { HoloBadge } from '@/components/shopping/BuyAgainCards';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing } from '@/theme';

export interface BuyAgainToastProps {
  text: string;
  undoLabel: string;
  onUndo: () => void;
  bottom: number;
  testID?: string;
}

export const BuyAgainToast: React.FC<BuyAgainToastProps> = ({ text, undoLabel, onUndo, bottom, testID = 'buyagain-toast' }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  return (
    <View
      style={[
        styles.toast,
        {
          bottom,
          backgroundColor: isLight ? 'rgba(255,255,255,0.98)' : 'rgba(28, 40, 40, 0.96)',
          borderColor: isLight ? 'rgba(50, 192, 181, 0.30)' : 'rgba(64, 224, 208, 0.30)',
        },
      ]}
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      <HoloBadge size={30} />
      <Text style={[styles.text, { color: colors.text }]} numberOfLines={2}>
        {text}
      </Text>
      <TouchableOpacity onPress={onUndo} hitSlop={10} accessibilityRole="button" testID={`${testID}-undo`}>
        <Text style={[styles.undo, { color: colors.deepTurquoise }]}>{undoLabel}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 18,
    right: 18,
    minHeight: 52,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 10,
    paddingRight: spacing.lg,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 6,
  },
  text: { flex: 1, fontSize: 14, lineHeight: 19, marginHorizontal: spacing.md },
  undo: { fontSize: 14, fontWeight: '700' },
});
