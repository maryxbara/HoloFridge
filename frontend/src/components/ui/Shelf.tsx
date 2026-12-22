/**
 * Shelf Component
 * Visual shelf container for displaying categories like items on a shelf
 */

import React from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle, Platform } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';

interface ShelfProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Shelf depth/height */
  height?: number;
  /** Show shelf edge/shadow */
  showEdge?: boolean;
  /** Shelf label/name */
  label?: string;
}

export const Shelf: React.FC<ShelfProps> = React.memo(({
  children,
  style,
  height = 120,
  showEdge = true,
  label,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  // Platform-specific shadow - avoid elevation on Android to prevent grey border
  const getShadowStyle = () => {
    if (Platform.OS === 'android') {
      return {}; // No elevation on Android
    }
    return {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 8,
    };
  };

  return (
    <View style={[styles.shelfContainer, style]}>
      {/* Shelf label */}
      {label && (
        <Text style={[styles.shelfLabel, { color: colors.text }]}>
          {label}
        </Text>
      )}
      
      {/* Shelf surface */}
      <View
        style={[
          styles.shelfSurface,
          {
            height,
            backgroundColor: isLight
              ? 'rgba(255, 255, 255, 0.6)'
              : 'rgba(255, 255, 255, 0.06)',
            borderColor: isLight
              ? 'rgba(0, 0, 0, 0.06)'
              : 'rgba(255, 255, 255, 0.1)',
          },
          getShadowStyle(),
        ]}
      >
        {children}
      </View>
      
      {/* Shelf edge/shadow */}
      {showEdge && (
        <View
          style={[
            styles.shelfEdge,
            {
              backgroundColor: isLight
                ? 'rgba(0, 0, 0, 0.05)'
                : 'rgba(255, 255, 255, 0.05)',
            },
          ]}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  shelfContainer: {
    marginBottom: 0,
    width: '100%',
  },
  shelfLabel: {
    ...textStyles.h3,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
    fontWeight: '600',
    // Android-specific: remove extra font padding for consistent text rendering
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  shelfSurface: {
    borderRadius: borderRadius.large,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'stretch',
    justifyContent: 'flex-start',
    width: '100%',
  },
  shelfEdge: {
    height: 4,
    marginTop: 0,
    marginHorizontal: 0,
    borderRadius: 0,
  },
});

