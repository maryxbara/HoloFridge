/**
 * Category Header Component
 * Beautiful category headers with icons for shopping list
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity as RNTouchableOpacity, Animated, Platform } from 'react-native';
import { TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';

// Use gesture handler TouchableOpacity on Android for better touch handling
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

interface CategoryHeaderProps {
  title: string;
  itemCount: number;
  icon?: string;
  isExpanded?: boolean;
  onToggle?: () => void;
}

export const CategoryHeader: React.FC<CategoryHeaderProps> = ({
  title,
  itemCount,
  icon,
  isExpanded = true,
  onToggle,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const rotateAnim = React.useRef(new Animated.Value(isExpanded ? 1 : 0)).current;
  
  React.useEffect(() => {
    Animated.spring(rotateAnim, {
      toValue: isExpanded ? 1 : 0,
      tension: 50,
      friction: 7,
      useNativeDriver: true,
    }).start();
  }, [isExpanded]);
  
  const rotation = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '90deg'],
  });
  
  const getCategoryIcon = (categoryTitle: string): string => {
    const titleLower = categoryTitle.toLowerCase();
    if (titleLower.includes('vegetable') || titleLower.includes('fruit')) return '🥬';
    if (titleLower.includes('dairy') || titleLower.includes('egg')) return '🥛';
    if (titleLower.includes('meat') || titleLower.includes('fish') || titleLower.includes('protein')) return '🥩';
    if (titleLower.includes('grain') || titleLower.includes('bakery') || titleLower.includes('bread')) return '🍞';
    if (titleLower.includes('pasta') || titleLower.includes('rice')) return '🍚';
    if (titleLower.includes('fat') || titleLower.includes('oil')) return '🫒';
    if (titleLower.includes('ready') || titleLower.includes('leftover') || titleLower.includes('meal')) return '🍱';
    if (titleLower.includes('sweet') || titleLower.includes('snack')) return '🍫';
    if (titleLower.includes('spice') || titleLower.includes('seasoning')) return '🧂';
    if (titleLower.includes('can') || titleLower.includes('jar')) return '🥫';
    if (titleLower.includes('tea') || titleLower.includes('coffee')) return '☕️';
    if (titleLower.includes('legume') || titleLower.includes('bean')) return '🫘';
    if (titleLower.includes('baking')) return '🥐';
    return '📦';
  };
  
  const categoryIcon = icon || getCategoryIcon(title);
  
  return (
    <TouchableOpacity
      onPress={onToggle}
      activeOpacity={onToggle ? 0.7 : 1}
      style={[
        styles.container,
        {
          backgroundColor: isLight
            ? 'rgba(255, 255, 255, 0.5)'
            : 'rgba(255, 255, 255, 0.05)',
          borderBottomColor: isLight
            ? 'rgba(0, 0, 0, 0.06)'
            : 'rgba(255, 255, 255, 0.1)',
        },
      ]}
    >
      <View style={styles.leftContent}>
        <View
          style={[
            styles.iconContainer,
            {
              backgroundColor: isLight
                ? 'rgba(50, 192, 181, 0.1)'
                : 'rgba(50, 192, 181, 0.2)',
            },
          ]}
        >
          <Text style={styles.iconText}>{categoryIcon}</Text>
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      </View>
      
      <View style={styles.rightContent}>
        <View
          style={[
            styles.badge,
            {
              backgroundColor: isLight
                ? 'rgba(50, 192, 181, 0.15)'
                : 'rgba(50, 192, 181, 0.25)',
            },
          ]}
        >
          <Text style={[styles.badgeText, { color: colors.deepTurquoise }]}>
            {itemCount}
          </Text>
        </View>
        
        {onToggle && (
          <Animated.View style={{ transform: [{ rotate: rotation }] }}>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={colors.textSecondary}
            />
          </Animated.View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
  },
  leftContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.base,
  },
  iconText: {
    fontSize: 18,
  },
  title: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  rightContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
    borderRadius: 12,
    minWidth: 28,
    alignItems: 'center',
  },
  badgeText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
});

