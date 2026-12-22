/**
 * Inventory List Card
 * Interactive card showing inventory items with categories
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { BlurView } from 'expo-blur';
import Animated from 'react-native-reanimated';
import { useCardAnimation, useCardItemAnimation, useButtonPressAnimation } from '@/utils/chatAnimations';
import { getChatCardStyle, getGlassmorphicItemStyle, getGlassmorphicButtonStyle, getEnhancedShadow } from '@/utils/glassmorphism';
import { useTheme } from '@/hooks/useTheme';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { spacing, textStyles } from '@/theme';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import * as Haptics from 'expo-haptics';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { RootStackParamList } from '@/navigation/types';
import { openInventory } from '@/widgets/links';

interface InventoryItem {
  id?: string;
  name: string;
  category?: string;
  location?: string;
  quantity?: number;
  unit?: string;
}

interface InventoryListCardProps {
  items: InventoryItem[];
  title?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  isStreaming?: boolean;
}

type NavigationProp = StackNavigationProp<RootStackParamList>;

export const InventoryListCard: React.FC<InventoryListCardProps> = ({
  items,
  title,
  icon = 'cube-outline',
  isStreaming = false,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const navigation = useNavigation<NavigationProp>();
  const { formatWithUnit } = useMeasurementSystem();
  const { t } = useTranslation();
  
  // Use translated default title if not provided
  const displayTitle = title || t('holoCards.inventory.yourInventory');

  // Card entrance animation
  const cardAnimatedStyle = useCardAnimation(0);
  
  // Button press animations
  const { buttonAnimatedStyle: button1AnimatedStyle, handlePressIn: handlePressIn1, handlePressOut: handlePressOut1 } = useButtonPressAnimation();
  const { buttonAnimatedStyle: button2AnimatedStyle, handlePressIn: handlePressIn2, handlePressOut: handlePressOut2 } = useButtonPressAnimation();

  const glassCardStyle = getChatCardStyle(isLight);
  const shadowStyle = getEnhancedShadow();
  const glassItemStyle = getGlassmorphicItemStyle(isLight);
  const glassButtonStyle = getGlassmorphicButtonStyle(isLight, false);
  const glassButtonPrimaryStyle = getGlassmorphicButtonStyle(isLight, true);

  // Product translation
  const productNames = items.map(item => item.name);
  const { getTranslatedName } = useProductTranslation(productNames);

  const getCategoryIcon = (category?: string): keyof typeof Ionicons.glyphMap => {
    if (!category) return 'cube-outline';
    const lowerCategory = category.toLowerCase();
    if (lowerCategory.includes('fruit')) return 'leaf-outline';
    if (lowerCategory.includes('vegetable')) return 'nutrition-outline';
    if (lowerCategory.includes('meat') || lowerCategory.includes('protein')) return 'fish-outline';
    if (lowerCategory.includes('dairy')) return 'water-outline';
    if (lowerCategory.includes('grain') || lowerCategory.includes('bread')) return 'pizza-outline';
    return 'cube-outline';
  };

  const getLocationIcon = (location?: string): keyof typeof Ionicons.glyphMap => {
    if (!location) return 'home-outline';
    const lowerLocation = location.toLowerCase();
    if (lowerLocation.includes('fridge')) return 'snow-outline';
    if (lowerLocation.includes('freezer')) return 'snow';
    if (lowerLocation.includes('pantry')) return 'albums-outline';
    return 'home-outline';
  };

  const handleViewInventory = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    openInventory(navigation);
  };

  const handleAddItem = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    navigation.navigate('AddItem');
  };

  // Group items by category
  const groupedItems = items.reduce((acc, item) => {
    const category = item.category || 'Other';
    if (!acc[category]) {
      acc[category] = [];
    }
    acc[category].push(item);
    return acc;
  }, {} as Record<string, InventoryItem[]>);

  if (items.length === 0) {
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
              padding: spacing.xl,
            },
          ]}
        >
          <View style={styles.emptyContainer}>
            <Ionicons name="cube-outline" size={48} color={colors.textSecondary} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {t('holoCards.inventory.noItemsFound')}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              {t('holoCards.inventory.inventoryEmpty')}
            </Text>
          </View>
        </BlurView>
      </Animated.View>
    );
  }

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
          <Ionicons name={icon} size={20} color={colors.deepTurquoise} />
          <Text style={[styles.title, { color: colors.text }]}>
            {displayTitle}
          </Text>
        </View>
          <View style={[styles.badge, glassItemStyle]}>
          <Text style={[styles.badgeText, { color: colors.deepTurquoise }]}>
            {items.length} {items.length === 1 ? t('holoCards.inventory.item') : t('holoCards.inventory.items')}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.itemsContainer}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled={true}
      >
        {Object.entries(groupedItems).map(([category, categoryItems]) => (
          <View key={category} style={styles.categorySection}>
            <Text style={[styles.categoryTitle, { color: colors.textSecondary }]}>
              {category}
            </Text>
              {categoryItems.map((item, index) => {
                const globalIndex = Object.keys(groupedItems).indexOf(category) * 100 + index;
                return (
                  <InventoryItemRow
                key={item.id || `${item.name}-${index}`}
                    item={item}
                    index={globalIndex}
                    glassItemStyle={glassItemStyle}
                    colors={colors}
                    getCategoryIcon={getCategoryIcon}
                    getLocationIcon={getLocationIcon}
                    getTranslatedName={getTranslatedName}
                    formatWithUnit={formatWithUnit}
                  />
                );
              })}
            </View>
          ))}
        </ScrollView>

        <View style={styles.actions}>
          <Animated.View style={button1AnimatedStyle}>
            <TouchableOpacity
              style={[
                styles.actionButton,
                {
                  ...glassButtonStyle,
                  ...shadowStyle,
                },
              ]}
              onPress={handleAddItem}
              onPressIn={handlePressIn1}
              onPressOut={handlePressOut1}
              activeOpacity={0.9}
            >
              <Ionicons name="add-circle-outline" size={18} color={colors.deepTurquoise} />
              <Text style={[styles.actionButtonText, { color: colors.deepTurquoise }]}>
                {t('holoCards.inventory.addItem')}
              </Text>
            </TouchableOpacity>
          </Animated.View>
          <Animated.View style={button2AnimatedStyle}>
            <TouchableOpacity
              style={[
                styles.actionButton,
                styles.primaryButton,
                {
                  ...glassButtonPrimaryStyle,
                  ...shadowStyle,
                },
              ]}
              onPress={handleViewInventory}
              onPressIn={handlePressIn2}
              onPressOut={handlePressOut2}
              activeOpacity={0.9}
            >
              <Ionicons name="list-outline" size={18} color="#FFFFFF" />
              <Text style={[styles.actionButtonText, { color: '#FFFFFF' }]}>
                {t('holoCards.inventory.viewAll')}
              </Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </BlurView>
    </Animated.View>
  );
};

// Separate component for animated items
const InventoryItemRow: React.FC<{
  item: InventoryItem;
  index: number;
  glassItemStyle: any;
  colors: any;
  getCategoryIcon: (category?: string) => keyof typeof Ionicons.glyphMap;
  getLocationIcon: (location?: string) => keyof typeof Ionicons.glyphMap;
  getTranslatedName: (name: string) => string;
  formatWithUnit: (quantity: number, unit: string) => string;
}> = ({ item, index, glassItemStyle, colors, getCategoryIcon, getLocationIcon, getTranslatedName, formatWithUnit }) => {
  const itemAnimatedStyle = useCardItemAnimation(index);
  
  return (
    <Animated.View style={[itemAnimatedStyle]}>
      <View style={[styles.item, glassItemStyle]}>
                <View style={styles.itemLeft}>
          <View style={[styles.iconCircle, { backgroundColor: colors.deepTurquoise + '25' }]}>
                    <Ionicons
                      name={getCategoryIcon(item.category)}
                      size={18}
                      color={colors.deepTurquoise}
                    />
                  </View>
                  <View style={styles.itemInfo}>
                    <Text 
                      style={[styles.itemName, { color: colors.text }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {getTranslatedName(item.name)}
                    </Text>
                    {item.location && (
                      <View style={styles.locationRow}>
                        <Ionicons
                          name={getLocationIcon(item.location)}
                          size={12}
                          color={colors.textSecondary}
                        />
                        <Text style={[styles.itemLocation, { color: colors.textSecondary }]}>
                          {item.location}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
                {item.quantity && item.unit && (
                  <View style={styles.itemRight}>
                    <Text style={[styles.quantityText, { color: colors.text }]}>
                      {formatWithUnit(item.quantity, item.unit)}
                    </Text>
                  </View>
                )}
              </View>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    ...textStyles.h3,
    fontSize: 16,
    fontWeight: '600',
  },
  badge: {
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
  itemsContainer: {
    maxHeight: 300,
    marginBottom: spacing.md,
  },
  categorySection: {
    marginBottom: spacing.md,
  },
  categoryTitle: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: spacing.xs,
    marginLeft: spacing.xs,
  },
  item: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: 16,
    marginBottom: spacing.sm,
    overflow: 'hidden',
  },
  itemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0, // Allow flex shrinking
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'hidden',
  },
  itemInfo: {
    flex: 1,
    minWidth: 0, // Allow flex shrinking for text truncation
  },
  itemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 2,
    flex: 1,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  itemLocation: {
    ...textStyles.caption,
    fontSize: 12,
  },
  itemRight: {
    alignItems: 'flex-end',
    flexShrink: 0, // Don't shrink quantity
    marginLeft: spacing.sm,
  },
  quantityText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: 16,
    overflow: 'hidden',
  },
  primaryButton: {
    // Primary button styles
  },
  actionButtonText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  emptyTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  emptySubtitle: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },
});

