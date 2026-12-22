/**
 * Holo's small speech bubble (8 Oct, Mariia): the look of the shopping list's
 * (i) tooltip — frosted dark glass, a thin turquoise border and a soft turquoise
 * glow — shared by the Home widget bubbles and the recipe swap hints, so Holo
 * speaks the same way everywhere. Values mirror `totalInfoTooltip` in
 * ShoppingListScreen; that screen keeps its own copy.
 */

import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '@/hooks/useTheme';

export interface GlowBubbleProps {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Layout of the content inside the glass (row for text + pill). */
  contentStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export const GlowBubble: React.FC<GlowBubbleProps> = ({ children, onPress, style, contentStyle, accessibilityLabel, testID }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const inner = (
    <View style={styles.clip}>
      {Platform.OS === 'ios' ? (
        <BlurView intensity={50} tint={isLight ? 'light' : 'dark'}>
          <View style={[styles.inner, { backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(18,18,18,0.55)' }, contentStyle]}>{children}</View>
        </BlurView>
      ) : (
        <View style={[styles.inner, { backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(24,26,28,0.97)' }, contentStyle]}>{children}</View>
      )}
    </View>
  );
  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={[styles.bubble, style]} testID={testID}>
        {inner}
      </TouchableOpacity>
    );
  }
  return (
    <View style={[styles.bubble, style]} accessibilityLabel={accessibilityLabel} testID={testID}>
      {inner}
    </View>
  );
};

/** The tooltip's text: 13/19, medium. */
export const glowBubbleText: TextStyle = { fontSize: 13, fontWeight: '500', lineHeight: 19 };

const styles = StyleSheet.create({
  bubble: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.35)',
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  clip: { borderRadius: 15, overflow: 'hidden' },
  inner: { paddingHorizontal: 14, paddingVertical: 12 },
});
