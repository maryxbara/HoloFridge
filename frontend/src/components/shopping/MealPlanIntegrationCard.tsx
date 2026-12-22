/**
 * Meal Plan Integration Card
 * Premium feature card for generating shopping lists from meal plans
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity as RNTouchableOpacity, ActivityIndicator, Platform } from 'react-native';
import { TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';

// Use gesture handler TouchableOpacity on Android for better touch handling
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { PremiumBadge } from '@/components/ui/PremiumBadge';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';
import type { MealPlan } from '@/store/useMealPlanStore';
import { useUserStore } from '@/store/useUserStore';
import { convertAndFormat } from '@/utils/currencyConversion';

interface MealPlanIntegrationCardProps {
  mealPlan: MealPlan | null;
  onGenerateShoppingList: () => void;
  onViewMealPlan: () => void;
  isGenerating?: boolean;
}

export const MealPlanIntegrationCard: React.FC<MealPlanIntegrationCardProps> = React.memo(({
  mealPlan,
  onGenerateShoppingList,
  onViewMealPlan,
  isGenerating = false,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const userCurrency = useUserStore((s) => s.settings.currency);
  const currencyCode = userCurrency?.code || 'USD';
  const isLight = colors.scheme === 'light';
  const { t } = useTranslation();
  
  if (!mealPlan) {
    return (
      <Card style={styles.card} padding={spacing.lg}>
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Ionicons name="calendar" size={24} color={colors.deepTurquoise} />
            <Text style={[styles.title, { color: colors.text }]}>
              {t('shoppingComponents.mealPlanIntegration.mealPlanning')}
            </Text>
            <PremiumBadge size="small" />
          </View>
        </View>
        
        <Text style={[styles.description, { color: colors.textSecondary }]}>
          {t('shoppingComponents.mealPlanIntegration.createDescription')}
        </Text>
        
        <TouchableOpacity
          onPress={onViewMealPlan}
          style={[
            styles.button,
            {
              backgroundColor: isLight
                ? 'rgba(50, 192, 181, 0.1)'
                : 'rgba(50, 192, 181, 0.2)',
            },
          ]}
        >
          <Text style={[styles.buttonText, { color: colors.deepTurquoise }]}>
            {t('shoppingComponents.mealPlanIntegration.createMealPlan')}
          </Text>
          <Ionicons name="arrow-forward" size={18} color={colors.deepTurquoise} />
        </TouchableOpacity>
      </Card>
    );
  }
  
  // Calculate stats from meal plan
  const totalMeals = mealPlan.meals.length;
  const estimatedCost = mealPlan.totalBudget;
  const daysInPlan = Math.ceil(
    (new Date(mealPlan.endDate).getTime() - new Date(mealPlan.startDate).getTime()) / 
    (1000 * 60 * 60 * 24)
  ) + 1;
  
  return (
    <Card style={styles.card} padding={spacing.lg}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Ionicons name="calendar" size={24} color={colors.deepTurquoise} />
          <Text style={[styles.title, { color: colors.text }]}>
            {t('shoppingComponents.mealPlanIntegration.activeMealPlan')}
          </Text>
          <PremiumBadge size="small" />
        </View>
        <TouchableOpacity onPress={onViewMealPlan}>
          <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
      
      <View style={styles.statsContainer}>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: colors.text }]}>{daysInPlan}</Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('shoppingComponents.mealPlanIntegration.days')}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: colors.text }]}>{totalMeals}</Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('shoppingComponents.mealPlanIntegration.meals')}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: colors.text }]}>
            {convertAndFormat(estimatedCost, currencyCode)}
          </Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('shoppingComponents.mealPlanIntegration.budget')}</Text>
        </View>
      </View>
      
      <TouchableOpacity
        onPress={onGenerateShoppingList}
        disabled={isGenerating}
        style={[
          styles.generateButton,
          { backgroundColor: colors.deepTurquoise },
          isGenerating && styles.buttonDisabled,
        ]}
      >
        {isGenerating ? (
          <>
            <ActivityIndicator color="#FFFFFF" size="small" />
            <Text style={[styles.generateButtonText, { marginLeft: spacing.sm }]}>
              {t('shoppingComponents.mealPlanIntegration.generating')}
            </Text>
          </>
        ) : (
          <>
            <Ionicons name="cart" size={20} color="#FFFFFF" />
            <Text style={styles.generateButtonText}>
              {t('shoppingComponents.mealPlanIntegration.generateShoppingList')}
            </Text>
          </>
        )}
      </TouchableOpacity>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.base,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  title: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
  },
  description: {
    ...textStyles.body,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: spacing.base,
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: spacing.base,
    paddingVertical: spacing.base,
  },
  stat: {
    alignItems: 'center',
  },
  statValue: {
    ...textStyles.h3,
    fontSize: 24,
    fontWeight: '700',
  },
  statLabel: {
    ...textStyles.caption,
    fontSize: 12,
    marginTop: spacing.xs / 2,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.base,
    paddingHorizontal: spacing.lg,
    borderRadius: 16,
    gap: spacing.sm,
  },
  buttonText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  generateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.base,
    paddingHorizontal: spacing.lg,
    borderRadius: 16,
    gap: spacing.sm,
  },
  generateButtonText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});

