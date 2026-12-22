/**
 * Inventory Summary Card
 * Displays inventory counts by location (fridge, freezer, pantry, longTerm)
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { BlurView } from 'expo-blur';
import Animated from 'react-native-reanimated';
import { useCardAnimation, useCardItemAnimation, useButtonPressAnimation } from '@/utils/chatAnimations';
import { getChatCardStyle, getGlassmorphicItemStyle, getGlassmorphicButtonStyle, getEnhancedShadow } from '@/utils/glassmorphism';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';
import * as Haptics from 'expo-haptics';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { RootStackParamList } from '@/navigation/types';
import { openInventory } from '@/widgets/links';

interface InventoryCounts {
  fridge: number;
  freezer: number;
  pantry: number;
  longTerm: number;
  total: number;
}

interface InventorySummaryCardProps {
  counts: InventoryCounts;
  isStreaming?: boolean;
}

type NavigationProp = StackNavigationProp<RootStackParamList>;

// Separate component for animated items to use hooks properly
interface CountItem {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  count: number;
}

const CountItemList: React.FC<{
  items: CountItem[];
  glassItemStyle: any;
  colors: any;
}> = ({ items, glassItemStyle, colors }) => {
  return (
    <View style={styles.countsContainer}>
      {items.map((location, index) => {
        // eslint-disable-next-line react-hooks/rules-of-hooks
        const itemAnimatedStyle = useCardItemAnimation(index);
        return (
          <Animated.View
            key={location.key}
            style={[itemAnimatedStyle]}
          >
            <View style={[styles.countItem, glassItemStyle]}>
              <View style={styles.countItemLeft}>
                <Ionicons
                  name={location.icon}
                  size={20}
                  color={colors.deepTurquoise}
                />
                <Text style={[styles.countLabel, { color: colors.text }]}>
                  {location.label}
                </Text>
              </View>
              <Text style={[styles.countValue, { color: colors.deepTurquoise }]}>
                {location.count}
              </Text>
            </View>
          </Animated.View>
        );
      })}
    </View>
  );
};

export const InventorySummaryCard: React.FC<InventorySummaryCardProps> = ({
  counts,
  isStreaming = false,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const navigation = useNavigation<NavigationProp>();
  const { t } = useTranslation();

  // Card entrance animation
  const cardAnimatedStyle = useCardAnimation(0);
  
  // Button press animation
  const { buttonAnimatedStyle, handlePressIn, handlePressOut } = useButtonPressAnimation();

  const glassCardStyle = getChatCardStyle(isLight);
  const shadowStyle = getEnhancedShadow();
  const glassItemStyle = getGlassmorphicItemStyle(isLight);
  const glassButtonStyle = getGlassmorphicButtonStyle(isLight, true);

  const handleViewInventory = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    openInventory(navigation);
  };

  const locationData = [
    {
      key: 'fridge',
      label: t('holoCards.inventorySummary.fridge'),
      icon: 'snow-outline' as keyof typeof Ionicons.glyphMap,
      count: counts.fridge,
    },
    {
      key: 'freezer',
      label: t('holoCards.inventorySummary.freezer'),
      icon: 'snow' as keyof typeof Ionicons.glyphMap,
      count: counts.freezer,
    },
    {
      key: 'pantry',
      label: t('holoCards.inventorySummary.pantry'),
      icon: 'albums-outline' as keyof typeof Ionicons.glyphMap,
      count: counts.pantry,
    },
    {
      key: 'longTerm',
      label: t('holoCards.inventorySummary.longTerm'),
      icon: 'archive-outline' as keyof typeof Ionicons.glyphMap,
      count: counts.longTerm,
    },
  ];

  return (
    <Animated.View style={[cardAnimatedStyle, { alignSelf: 'flex-start', marginBottom: spacing.sm }]}>
      <BlurView
        intensity={isLight ? 90 : 70}
        tint={isLight ? 'light' : 'dark'}
        style={[
          styles.card,
          {
            ...glassCardStyle,
            ...shadowStyle,
            padding: spacing.lg,
          },
        ]}
      >
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Ionicons name="cube-outline" size={20} color={colors.deepTurquoise} />
            <Text style={[styles.title, { color: colors.text }]}>
              {t('holoCards.inventorySummary.title')}
            </Text>
          </View>
          <View style={[styles.badge, glassItemStyle]}>
            <Text style={[styles.badgeText, { color: colors.deepTurquoise }]}>
              {counts.total} {counts.total === 1 ? t('holoCards.inventorySummary.item') : t('holoCards.inventorySummary.items')}
            </Text>
          </View>
        </View>

        <CountItemList items={locationData} glassItemStyle={glassItemStyle} colors={colors} />

        <Animated.View style={buttonAnimatedStyle}>
          <TouchableOpacity
            style={[
              styles.actionButton,
              {
                ...glassButtonStyle,
                ...shadowStyle,
              },
            ]}
            onPress={handleViewInventory}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            activeOpacity={0.9}
          >
            <Ionicons name="list-outline" size={18} color="#FFFFFF" />
            <Text style={[styles.actionButtonText, { color: '#FFFFFF' }]}>
              {t('holoCards.inventorySummary.viewAllItems')}
            </Text>
          </TouchableOpacity>
        </Animated.View>
      </BlurView>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    maxWidth: '90%',
    minWidth: '85%',
    overflow: 'hidden',
  },
  // A long title wraps instead of pushing the badge out of the card; the gap
  // only holds them apart when they would touch.
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  title: {
    ...textStyles.h3,
    fontSize: 16,
    fontWeight: '600',
    flexShrink: 1,
  },
  badge: {
    flexShrink: 0,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
    borderRadius: 16,
    overflow: 'hidden',
  },
  badgeText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  countsContainer: {
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  countItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 16,
    overflow: 'hidden',
  },
  countItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  countLabel: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '500',
    flexShrink: 1,
  },
  countValue: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '700',
    flexShrink: 0,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: 16,
    overflow: 'hidden',
  },
  actionButtonText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
});
