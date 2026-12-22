/**
 * Generate Shopping List from Meal Plan Modal
 * Allows users to generate shopping lists from their meal plans
 * Premium feature
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { useMealPlanStore } from '@/store/useMealPlanStore';
import { useShoppingListStore, normalizeToShoppingPieces } from '@/store/useShoppingListStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { isShoppingLimitError } from '@/features/subscription/shoppingLimit';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useTranslation } from 'react-i18next';

// Month names for date display
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface GenerateFromMealPlanModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function GenerateFromMealPlanModal({ visible, onClose, onSuccess }: GenerateFromMealPlanModalProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const { mealPlans, currentPlan, fetchMealPlans } = useMealPlanStore();
  const { addItemsWithAI, createList, lists } = useShoppingListStore();
  const handleShoppingLimit = useShoppingLimitGate();
  
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [previewItems, setPreviewItems] = useState<any[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  // Product translation
  const productNames = previewItems.map(item => item.name);
  const { getTranslatedName } = useProductTranslation(productNames);

  useEffect(() => {
    if (visible) {
      const { user } = useAuthStore.getState();
      if (user?.id) {
        fetchMealPlans(user.id);
      }
      if (currentPlan) {
        setSelectedPlanId(currentPlan.id);
      }
    }
  }, [visible]);

  useEffect(() => {
    if (selectedPlanId) {
      loadPreview();
    }
  }, [selectedPlanId]);

  const loadPreview = async () => {
    if (!selectedPlanId) return;

    setIsLoadingPreview(true);
    try {
      const plan = mealPlans.find(p => p.id === selectedPlanId);
      if (!plan) return;

      // Aggregate all ingredients from the meal plan
      const ingredientMap = new Map<string, any>();
      
      plan.meals.forEach(meal => {
        meal.ingredients.forEach(ingredient => {
          const key = (ingredient.name || '').toLowerCase();
          if (ingredientMap.has(key)) {
            const existing = ingredientMap.get(key);
            existing.quantity += ingredient.quantity;
          } else {
            ingredientMap.set(key, {
              name: ingredient.name,
              quantity: ingredient.quantity,
              unit: ingredient.unit,
              category: ingredient.category,
            });
          }
        });
      });

      setPreviewItems(Array.from(ingredientMap.values()));
    } catch (error) {
      console.error('Failed to load preview:', error);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleGenerate = async () => {
    if (!selectedPlanId || previewItems.length === 0) return;

    setIsGenerating(true);
    try {
      // Get or create a shopping list
      let targetListId = lists[0]?.id;
      if (!targetListId) {
        // Create a new list if none exists
        const { user } = useAuthStore.getState();
        targetListId = await createList('Shopping List', user?.id);
      } else {
        targetListId = lists[0].id;
      }

      // Add items to the shopping list using addItemsWithAI
      await addItemsWithAI(
        targetListId,
        previewItems.map(item => ({
          name: item.name,
          quantity: item.quantity,
          unit: item.unit || 'pieces',
          aisle_category: item.category || 'Vegetables & Fruits',
          is_checked: false,
        })),
        'recipe'
      );

      onSuccess();
      onClose();
    } catch (error) {
      if (isShoppingLimitError(error)) {
        onClose();
        handleShoppingLimit(error);
        return;
      }
      console.error('Failed to generate shopping list:', error);
    } finally {
      setIsGenerating(false);
    }
  };

  const renderPlanOption = (plan: any) => {
    const isSelected = selectedPlanId === plan.id;
    const startDateObj = new Date(plan.startDate);
    const endDateObj = new Date(plan.endDate);
    const startDate = `${startDateObj.getDate()} ${t(`common.months.${startDateObj.getMonth()}`, MONTHS[startDateObj.getMonth()])}`;
    const endDate = `${endDateObj.getDate()} ${t(`common.months.${endDateObj.getMonth()}`, MONTHS[endDateObj.getMonth()])}`;

    return (
      <TouchableOpacity
        key={plan.id}
        style={[
          styles.planOption,
          { borderColor: colors.cardBorder },
          isSelected && { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise }
        ]}
        onPress={() => setSelectedPlanId(plan.id)}
      >
        <View style={styles.planOptionContent}>
          <Text style={[
            styles.planOptionTitle,
            { color: isSelected ? '#FFFFFF' : colors.text }
          ]}>
            {plan.planType === 'weekly' ? t('shoppingComponents.generateFromMealPlan.weeklyPlan') : t('shoppingComponents.generateFromMealPlan.monthlyPlan')}
          </Text>
          <Text style={[
            styles.planOptionDate,
            { color: isSelected ? 'rgba(255,255,255,0.8)' : colors.textSecondary }
          ]}>
            {startDate} - {endDate}
          </Text>
          <Text style={[
            styles.planOptionInfo,
            { color: isSelected ? 'rgba(255,255,255,0.8)' : colors.textSecondary }
          ]}>
            {plan.meals.length} {t('shoppingComponents.generateFromMealPlan.meals')} • ${plan.totalBudget.toFixed(2)}
          </Text>
        </View>
        {isSelected && (
          <Text style={styles.checkmark}>✓</Text>
        )}
      </TouchableOpacity>
    );
  };

  const renderPreviewItem = (item: any, index: number) => {
    return (
      <View
        key={index}
        style={[styles.previewItem, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
      >
        <View style={styles.previewItemContent}>
          <Text style={[styles.previewItemName, { color: colors.text }]}>
            {getTranslatedName(item.name)}
          </Text>
          <Text style={[styles.previewItemCategory, { color: colors.textSecondary }]}>
            {item.category}
          </Text>
        </View>
        <Text style={[styles.previewItemQuantity, { color: colors.textSecondary }]}>
          {`× ${normalizeToShoppingPieces(item.quantity, item.unit)}`}
        </Text>
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContent, { backgroundColor: colors.background }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {t('shoppingComponents.generateFromMealPlan.title')}
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={[styles.closeButtonText, { color: colors.textSecondary }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
            {/* Select Meal Plan */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                {t('shoppingComponents.generateFromMealPlan.selectMealPlan')}
              </Text>
              {mealPlans.length === 0 ? (
                <View style={[styles.emptyState, { backgroundColor: colors.card }]}>
                  <Text style={[styles.emptyStateText, { color: colors.textSecondary }]}>
                    {t('shoppingComponents.generateFromMealPlan.noMealPlans')}
                  </Text>
                </View>
              ) : (
                <View style={styles.planOptions}>
                  {mealPlans.map(renderPlanOption)}
                </View>
              )}
            </View>

            {/* Preview Items */}
            {selectedPlanId && (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  {t('shoppingComponents.generateFromMealPlan.previewTitle', { count: previewItems.length })}
                </Text>
                {isLoadingPreview ? (
                  <View style={styles.loadingContainer}>
                    <ActivityIndicator color={colors.deepTurquoise} />
                  </View>
                ) : (
                  <View style={styles.previewList}>
                    {previewItems.map(renderPreviewItem)}
                  </View>
                )}
              </View>
            )}
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={[styles.cancelButton, { borderColor: colors.cardBorder }]}
              onPress={onClose}
              disabled={isGenerating}
            >
              <Text style={[styles.cancelButtonText, { color: colors.text }]}>{t('common.cancel')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.generateButton,
                { backgroundColor: colors.deepTurquoise },
                (!selectedPlanId || previewItems.length === 0) && styles.buttonDisabled
              ]}
              onPress={handleGenerate}
              disabled={isGenerating || !selectedPlanId || previewItems.length === 0}
            >
              {isGenerating ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.generateButtonText}>
                  {t('shoppingComponents.generateFromMealPlan.addToShoppingList')}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    paddingBottom: 16,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: '700',
  },
  closeButton: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: 28,
    fontWeight: '300',
  },
  modalBody: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
  },
  planOptions: {
    gap: 12,
  },
  planOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  planOptionContent: {
    flex: 1,
  },
  planOptionTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  planOptionDate: {
    fontSize: 14,
    marginBottom: 2,
  },
  planOptionInfo: {
    fontSize: 14,
  },
  checkmark: {
    fontSize: 24,
    color: '#FFFFFF',
    marginLeft: 12,
  },
  emptyState: {
    padding: 24,
    borderRadius: 12,
    alignItems: 'center',
  },
  emptyStateText: {
    fontSize: 16,
    textAlign: 'center',
  },
  loadingContainer: {
    padding: 24,
    alignItems: 'center',
  },
  previewList: {
    gap: 8,
  },
  previewItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  previewItemContent: {
    flex: 1,
  },
  previewItemName: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 2,
  },
  previewItemCategory: {
    fontSize: 14,
  },
  previewItemQuantity: {
    fontSize: 14,
    marginLeft: 12,
  },
  modalFooter: {
    flexDirection: 'row',
    padding: 20,
    paddingTop: 16,
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  generateButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  generateButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
});

