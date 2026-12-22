/**
 * Meal Plan Generator Modal
 * Form for creating AI-powered meal plans
 * Premium feature
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity as RNTouchableOpacity,
  ScrollView as RNScrollView,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { TextInput } from '@/components/ui/TextInput';
import { ScrollView as GHScrollView, TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';

// Use gesture handler components on Android for better touch handling
const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { useMealPlanStore } from '@/store/useMealPlanStore';
import { useUserStore } from '@/store/useUserStore';

interface MealPlanGeneratorModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function MealPlanGeneratorModal({ visible, onClose, onSuccess }: MealPlanGeneratorModalProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const { generateMealPlan, isLoading } = useMealPlanStore();
  const { settings } = useUserStore();

  const [planType, setPlanType] = useState<'weekly' | 'monthly'>('weekly');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [budget, setBudget] = useState('');
  const [servings, setServings] = useState('2');

  const handleGenerate = async () => {
    try {
      const preferences = {
        planType,
        startDate,
        budget: budget ? parseFloat(budget) : undefined,
        servings: parseInt(servings, 10) || 2,
        dietType: settings?.dietType,
        allergies: settings?.allergies || [],
        dislikedIngredients: settings?.dislikedIngredients || [],
        favoriteFoods: settings?.favoriteFoods || [],
      };

      await generateMealPlan(preferences);
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Failed to generate meal plan:', error);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContent, { backgroundColor: colors.background }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {t('mealPlan.generator.title')}
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={[styles.closeButtonText, { color: colors.textSecondary }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
            {/* Plan Type */}
            <View style={styles.section}>
              <Text style={[styles.label, { color: colors.text }]}>{t('mealPlan.generator.planType')}</Text>
              <View style={styles.buttonGroup}>
                <TouchableOpacity
                  style={[
                    styles.optionButton,
                    { borderColor: colors.cardBorder },
                    planType === 'weekly' && { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise }
                  ]}
                  onPress={() => setPlanType('weekly')}
                >
                  <Text style={[
                    styles.optionButtonText,
                    { color: planType === 'weekly' ? '#FFFFFF' : colors.text }
                  ]}>
                    {t('mealPlan.generator.weekly')} (7)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.optionButton,
                    { borderColor: colors.cardBorder },
                    planType === 'monthly' && { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise }
                  ]}
                  onPress={() => setPlanType('monthly')}
                >
                  <Text style={[
                    styles.optionButtonText,
                    { color: planType === 'monthly' ? '#FFFFFF' : colors.text }
                  ]}>
                    {t('mealPlan.generator.monthly')} (30)
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Start Date */}
            <View style={styles.section}>
              <Text style={[styles.label, { color: colors.text }]}>{t('mealPlan.generator.startDate')}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.cardBorder }]}
                value={startDate}
                onChangeText={setStartDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textSecondary}
              />
            </View>

            {/* Budget */}
            <View style={styles.section}>
              <Text style={[styles.label, { color: colors.text }]}>
                {t('mealPlan.generator.budget')}
              </Text>
              <View style={styles.inputWithPrefix}>
                <Text style={[styles.inputPrefix, { color: colors.textSecondary }]}>$</Text>
                <TextInput
                  style={[styles.input, styles.inputWithPrefixInput, { backgroundColor: colors.card, color: colors.text, borderColor: colors.cardBorder }]}
                  value={budget}
                  onChangeText={setBudget}
                  placeholder={t('mealPlan.generator.budgetPlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            {/* Servings */}
            <View style={styles.section}>
              <Text style={[styles.label, { color: colors.text }]}>{t('mealPlan.generator.servings')}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.cardBorder }]}
                value={servings}
                onChangeText={setServings}
                placeholder="2"
                placeholderTextColor={colors.textSecondary}
                keyboardType="number-pad"
              />
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                {t('mealPlan.generator.servingsHint')}
              </Text>
            </View>

            {/* Preferences Info */}
            <View style={[styles.infoBox, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              <Text style={[styles.infoTitle, { color: colors.text }]}>{t('mealPlan.generator.yourPreferences')}</Text>
              <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                {settings?.dietType ? `${t('mealPlan.generator.diet')}: ${settings.dietType}\n` : ''}
                {settings?.allergies && settings.allergies.length > 0 ? `${t('mealPlan.generator.allergies')}: ${settings.allergies.join(', ')}\n` : ''}
                {settings?.dislikedIngredients && settings.dislikedIngredients.length > 0 ? `${t('mealPlan.generator.avoiding')}: ${settings.dislikedIngredients.join(', ')}\n` : ''}
                {settings?.favoriteFoods && settings.favoriteFoods.length > 0 ? `${t('mealPlan.generator.favorites')}: ${settings.favoriteFoods.join(', ')}` : ''}
              </Text>
              {(!settings?.dietType && !settings?.allergies?.length) && (
                <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                  {t('mealPlan.generator.noPreferences')}
                </Text>
              )}
            </View>
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={[styles.cancelButton, { borderColor: colors.cardBorder }]}
              onPress={onClose}
              disabled={isLoading}
            >
              <Text style={[styles.cancelButtonText, { color: colors.text }]}>{t('common.cancel')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.generateButton, { backgroundColor: colors.deepTurquoise }]}
              onPress={handleGenerate}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.generateButtonText}>{t('mealPlan.generator.generate')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  keyboardAvoid: {
    flex: 1,
  },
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
  label: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  buttonGroup: {
    flexDirection: 'row',
    gap: 12,
  },
  optionButton: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  optionButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  input: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    fontSize: 16,
    borderWidth: 1,
  },
  inputWithPrefix: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputPrefix: {
    position: 'absolute',
    left: 16,
    fontSize: 16,
    fontWeight: '600',
    zIndex: 1,
  },
  inputWithPrefixInput: {
    paddingLeft: 32,
  },
  hint: {
    fontSize: 14,
    marginTop: 6,
  },
  infoBox: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  infoText: {
    fontSize: 14,
    lineHeight: 20,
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
});

