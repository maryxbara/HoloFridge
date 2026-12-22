/**
 * Card Component
 * Glassmorphic card with light/dark mode support
 */

import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle, Platform } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { layout } from '@/theme';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
}

export const Card: React.FC<CardProps> = React.memo(({
  children,
  style,
  padding = layout.cardPadding,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  
  // On iOS, use shadows for depth. On Android, skip elevation to avoid grey border effect
  const getShadowStyle = () => {
    if (Platform.OS === 'android') {
      // Android: No elevation to avoid grey border, use opaque surface instead
      return {};
    }
    // Light: enough shadow that white cards separate from pale backgrounds, and
    // tight enough to stay inside the gap above the card. A wider blur reaches
    // past that gap into the scroll view's own top edge, which clips it and
    // leaves a hairline drawn across the page above the first card.
    if (isLight) {
      return {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.14,
        shadowRadius: 8,
      };
    }
    return theme.shadows.level1;
  };

  // Platform-specific border styling: Android no border to match iOS (no grey borders)
  const getBorderStyle = () => {
    if (Platform.OS === 'android') {
      return { borderWidth: 0, borderColor: 'transparent' };
    }
    return {
      // Dark: the boards' hairline #1F2322 (polish pass, 17 Nov).
      borderColor: isLight ? 'rgba(255, 255, 255, 0.55)' : '#1F2322',
      borderWidth: 1,
    };
  };

  const borderStyle = getBorderStyle();
  const shadowStyle = getShadowStyle();

  // Android drops only the default hairline. A frame the caller asked for
  // (plan card, hero pick, week block: turquoise on iOS) stays, same as iOS.
  const requested = StyleSheet.flatten(style) as ViewStyle | undefined;
  const explicitBorder =
    Platform.OS === 'android' && requested?.borderColor && requested.borderColor !== 'transparent'
      ? { borderColor: requested.borderColor, borderWidth: requested.borderWidth ?? 1 }
      : null;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor:
            isLight
              ? 'rgba(255, 255, 255, 0.96)'
              : 'rgba(255, 255, 255, 0.035)',
          borderColor: borderStyle.borderColor,
          borderWidth: borderStyle.borderWidth,
          padding,
          ...shadowStyle,
        },
        style,
        // Android: force no border and no elevation so grey outline never shows (override any passed style)
        Platform.OS === 'android' && {
          // Light drops the outline (grey edge on pale grounds); dark keeps the boards' hairline.
          borderWidth: isLight ? 0 : 1,
          borderColor: isLight ? 'transparent' : '#1F2322',
          elevation: 0,
          // Opaque white stands in for iOS shadow contrast on pale backgrounds
          backgroundColor: isLight ? '#FFFFFF' : 'rgba(255, 255, 255, 0.035)',
        },
        explicitBorder,
      ]}
    >
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    // IMPORTANT: Do NOT use overflow: 'hidden' on Android as it blocks touch events
    // for TextInput and other interactive elements inside the card
    overflow: 'visible',
  },
});

