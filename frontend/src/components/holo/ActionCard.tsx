/**
 * Action Card Component
 * Displays action results (recipes, inventory updates) seamlessly in chat
 */

import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity as RNTouchableOpacity, Animated, Platform } from 'react-native';
import { TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';

// Use gesture handler TouchableOpacity on Android for better touch handling
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { spacing, textStyles } from '@/theme';

export interface ActionCardProps {
  type: 'generate_recipe' | 'adjust_recipe' | 'update_inventory' | 'create_shopping' | 'suggest_meals';
  data: any;
  message: string;
  onAction?: (action: string, params?: any) => void;
}

export const ActionCard: React.FC<ActionCardProps> = ({ type, data, message, onAction }) => {
  const theme = useTheme();
  const colors = theme.colors;
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [animation] = useState(new Animated.Value(0));

  // Product translation - extract item names from data
  const itemNames = React.useMemo(() => {
    if (data?.items) {
      return data.items.map((item: any) => item.name || '');
    }
    return [];
  }, [data]);
  const { getTranslatedName } = useProductTranslation(itemNames);
  const { formatWithUnit } = useMeasurementSystem();

  const toggleExpand = () => {
    setExpanded(!expanded);
    Animated.spring(animation, {
      toValue: expanded ? 0 : 1,
      useNativeDriver: true,
      tension: 50,
      friction: 7,
    }).start();
  };

  const renderContent = () => {
    switch (type) {
      case 'generate_recipe':
        return (
          <View style={styles.content}>
            <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
            {data.ingredients && data.ingredients.length > 0 && (
              <View style={styles.ingredientsList}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{t('holoCards.actionCard.using')}</Text>
                {data.ingredients.slice(0, 3).map((ingredient: string, index: number) => (
                  <Text key={index} style={[styles.ingredient, { color: colors.text }]}>
                    • {ingredient}
                  </Text>
                ))}
                {data.ingredients.length > 3 && (
                  <Text style={[styles.ingredient, { color: colors.textSecondary }]}>
                    • +{data.ingredients.length - 3} more
                  </Text>
                )}
              </View>
            )}
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.deepTurquoise }]}
              onPress={() => onAction?.('generate', data)}
            >
              <Text style={styles.actionButtonText}>{t('holoCards.actionCard.generateRecipe')}</Text>
            </TouchableOpacity>
          </View>
        );

      case 'adjust_recipe':
        return (
          <View style={styles.content}>
            <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
            {data.targetServings && (
              <Text style={[styles.detail, { color: colors.textSecondary }]}>
                Target servings: {data.targetServings}
              </Text>
            )}
            {data.multiplier && (
              <Text style={[styles.detail, { color: colors.textSecondary }]}>
                Multiplier: {data.multiplier}x
              </Text>
            )}
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.deepTurquoise }]}
              onPress={() => onAction?.('adjust', data)}
            >
              <Text style={styles.actionButtonText}>{t('holoCards.actionCard.applyAdjustment')}</Text>
            </TouchableOpacity>
          </View>
        );

      case 'update_inventory':
        return (
          <View style={styles.content}>
            <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
            {data.removed && (
              <Text style={[styles.detail, { color: colors.fresh }]}>
                ✓ Removed: {data.removed.name}
              </Text>
            )}
            {data.matches && data.needsConfirmation && (
              <View style={styles.matchesList}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{t('holoCards.actionCard.selectItem')}</Text>
                {data.matches.map((item: any, index: number) => (
                  <TouchableOpacity
                    key={index}
                    style={[styles.matchItem, { backgroundColor: colors.surface }]}
                    onPress={() => onAction?.('remove', { itemId: item.id })}
                  >
                    <Text style={[styles.matchText, { color: colors.text }]}>{getTranslatedName(item.name)}</Text>
                    <Text style={[styles.matchQuantity, { color: colors.textSecondary }]}>
                      {formatWithUnit(item.quantity, item.unit)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        );

      case 'create_shopping':
        return (
          <View style={styles.content}>
            <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
            {data.items && data.items.length > 0 && (
              <View style={styles.itemsList}>
                {data.items.map((item: any, index: number) => (
                  <Text key={index} style={[styles.item, { color: colors.text }]}>
                    ✓ {getTranslatedName(item.name)}
                  </Text>
                ))}
              </View>
            )}
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.deepTurquoise }]}
              onPress={() => onAction?.('view_shopping', {})}
            >
              <Text style={styles.actionButtonText}>{t('holoCards.actionCard.viewShoppingList')}</Text>
            </TouchableOpacity>
          </View>
        );

      case 'suggest_meals':
        return (
          <View style={styles.content}>
            <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
            {data.expiringItems && data.expiringItems.length > 0 && (
              <View style={styles.priorityBox}>
                <Text style={[styles.priorityLabel, { color: colors.warning }]}>{t('holoCards.actionCard.priorityItems')}</Text>
                {data.expiringItems.map((item: string, index: number) => (
                  <Text key={index} style={[styles.priorityItem, { color: colors.text }]}>
                    • {item}
                  </Text>
                ))}
              </View>
            )}
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.deepTurquoise }]}
              onPress={() => onAction?.('view_recipes', data)}
            >
              <Text style={styles.actionButtonText}>{t('holoCards.actionCard.viewSuggestions')}</Text>
            </TouchableOpacity>
          </View>
        );

      default:
        return (
          <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
        );
    }
  };

  const getTitle = (actionType: string): string => {
    switch (actionType) {
      case 'generate_recipe':
        return t('holoCards.actionCard.titles.recipeGeneration');
      case 'adjust_recipe':
        return t('holoCards.actionCard.titles.recipeAdjustment');
      case 'update_inventory':
        return t('holoCards.actionCard.titles.inventoryUpdate');
      case 'create_shopping':
        return t('holoCards.actionCard.titles.shoppingList');
      case 'suggest_meals':
        return t('holoCards.actionCard.titles.mealSuggestions');
      default:
        return t('holoCards.actionCard.titles.action');
    }
  };

  return (
    <Card style={[styles.card, { backgroundColor: colors.surface }]}>
      <TouchableOpacity
        style={styles.header}
        onPress={toggleExpand}
        activeOpacity={0.7}
      >
        <View style={styles.headerContent}>
          <Ionicons
            name={getIconName(type)}
            size={20}
            color={colors.deepTurquoise}
            style={styles.icon}
          />
          <Text style={[styles.title, { color: colors.text }]}>
            {getTitle(type)}
          </Text>
        </View>
        <Animated.View
          style={{
            transform: [{
              rotate: animation.interpolate({
                inputRange: [0, 1],
                outputRange: ['0deg', '180deg'],
              }),
            }],
          }}
        >
          <Ionicons name="chevron-down" size={20} color={colors.textSecondary} />
        </Animated.View>
      </TouchableOpacity>

      {expanded && renderContent()}
    </Card>
  );
};

function getIconName(type: string): any {
  switch (type) {
    case 'generate_recipe':
      return 'restaurant';
    case 'adjust_recipe':
      return 'resize';
    case 'update_inventory':
      return 'checkbox';
    case 'create_shopping':
      return 'cart';
    case 'suggest_meals':
      return 'bulb';
    default:
      return 'information-circle';
  }
}


const styles = StyleSheet.create({
  card: {
    marginVertical: spacing.xs,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  icon: {
    marginRight: spacing.sm,
  },
  title: {
    ...textStyles.body,
    fontWeight: '600',
  },
  content: {
    padding: spacing.md,
    paddingTop: 0,
  },
  message: {
    ...textStyles.body,
    marginBottom: spacing.md,
  },
  label: {
    ...textStyles.caption,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  ingredientsList: {
    marginBottom: spacing.md,
  },
  ingredient: {
    ...textStyles.body,
    marginLeft: spacing.sm,
    marginVertical: spacing.xs,
  },
  detail: {
    ...textStyles.body,
    marginBottom: spacing.xs,
  },
  actionButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  actionButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  matchesList: {
    marginTop: spacing.sm,
  },
  matchItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: 8,
    marginVertical: spacing.xs,
  },
  matchText: {
    ...textStyles.body,
    flex: 1,
  },
  matchQuantity: {
    ...textStyles.caption,
  },
  itemsList: {
    marginVertical: spacing.sm,
  },
  item: {
    ...textStyles.body,
    marginVertical: spacing.xs,
  },
  priorityBox: {
    marginVertical: spacing.sm,
    padding: spacing.sm,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 193, 7, 0.1)',
  },
  priorityLabel: {
    ...textStyles.caption,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  priorityItem: {
    ...textStyles.body,
    marginLeft: spacing.sm,
    marginVertical: spacing.xs,
  },
});

