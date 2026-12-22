/**
 * Premium Badge Component
 * Small badge indicating premium features
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

interface PremiumBadgeProps {
  size?: 'small' | 'medium';
  showIcon?: boolean;
}

export const PremiumBadge: React.FC<PremiumBadgeProps> = ({ 
  size = 'small',
  showIcon = true,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  
  const badgeSize = size === 'small' ? styles.badgeSmall : styles.badgeMedium;
  const textSize = size === 'small' ? styles.textSmall : styles.textMedium;
  const iconSize = size === 'small' ? 12 : 16;
  
  return (
    <View
      style={[
        styles.badge,
        badgeSize,
        {
          backgroundColor: isLight 
            ? 'rgba(255, 215, 0, 0.15)' 
            : 'rgba(255, 215, 0, 0.25)',
          borderColor: isLight
            ? 'rgba(255, 215, 0, 0.4)'
            : 'rgba(255, 215, 0, 0.5)',
        },
      ]}
    >
      {showIcon && (
        <Ionicons 
          name="diamond" 
          size={iconSize} 
          color="#FFD700"
          style={styles.icon}
        />
      )}
      <Text style={[styles.text, textSize, { color: '#FFD700' }]}>
        Premium
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
  },
  badgeSmall: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  badgeMedium: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
  },
  icon: {
    marginRight: spacing.xs / 2,
  },
  text: {
    ...textStyles.caption,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  textSmall: {
    fontSize: 10,
  },
  textMedium: {
    fontSize: 12,
  },
});

