/**
 * Custom Recipe Generator Screen
 * Advanced form interface for generating custom recipes with all preference options
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  Platform,
} from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useRecipeStore } from '@/store/useRecipeStore';
import { spacing, layout, textStyles } from '@/theme';
import type { RecipePreferences } from '@/navigation/types';
import Slider from '@react-native-community/slider';

// `value` is what the generator receives, so it stays English; only the chip
// label is translated.
const MEAL_TYPES = [
  { value: 'Breakfast', labelKey: 'recipes.filters.mealTypeOptions.breakfast' },
  { value: 'Lunch', labelKey: 'recipes.filters.mealTypeOptions.lunch' },
  { value: 'Dinner', labelKey: 'recipes.filters.mealTypeOptions.dinner' },
  { value: 'Snack', labelKey: 'recipes.filters.mealTypeOptions.snack' },
] as const;
const DIET_TYPES = [
  { value: 'Vegetarian', labelKey: 'recipes.filters.dietTypeOptions.vegetarian' },
  { value: 'Vegan', labelKey: 'recipes.filters.dietTypeOptions.vegan' },
  { value: 'Gluten-free', labelKey: 'recipes.filters.dietTypeOptions.gluten_free' },
  { value: 'Keto', labelKey: 'recipes.filters.dietTypeOptions.keto' },
  { value: 'Paleo', labelKey: 'recipes.filters.dietTypeOptions.paleo' },
  { value: 'Low-carb', labelKey: 'recipes.filters.dietTypeOptions.low_carb' },
] as const;
const BUDGET_LEVELS = [
  { value: 'low', labelKey: 'recipes.filters.budgetOptions.low', icon: 'cash-outline' },
  { value: 'medium', labelKey: 'recipes.filters.budgetOptions.medium', icon: 'wallet-outline' },
  { value: 'premium', labelKey: 'recipes.filters.budgetOptions.premium', icon: 'diamond-outline' },
] as const;

export const CustomRecipeGeneratorScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const shadowStyles = theme.shadows;
  
  const generateCustomRecipe = useRecipeStore((s) => s.generateCustomRecipe);
  const isGenerating = useRecipeStore((s) => s.isGenerating);

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();
  
  // Get initial values from route params
  const initialQuery = route.params?.initialQuery || '';
  const initialPreferences = route.params?.initialPreferences || {};
  
  // Form state
  const [query, setQuery] = useState(initialQuery);
  const [time, setTime] = useState<number>(initialPreferences.time || 30);
  const [servings, setServings] = useState<number>(initialPreferences.servings || 4);
  const [budget, setBudget] = useState<'low' | 'medium' | 'premium'>(initialPreferences.budget || 'medium');
  const [mealType, setMealType] = useState<string | null>(initialPreferences.mealType || null);
  const [dietType, setDietType] = useState<string | null>(initialPreferences.dietType || null);
  const [includeIngredients, setIncludeIngredients] = useState<string>(
    initialPreferences.includeIngredients?.join(', ') || ''
  );
  const [excludeIngredients, setExcludeIngredients] = useState<string>(
    initialPreferences.excludeIngredients?.join(', ') || ''
  );
  
  // Animation
  const fadeAnim = React.useRef(new Animated.Value(0)).current;
  
  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 400,
      useNativeDriver: true,
    }).start();
  }, []);

  const handleGenerate = async () => {
    if (!query.trim()) {
      holoAlert(t('alerts.missingInformation', 'Missing Information'), t('alerts.pleaseDescribeRecipe', 'Please describe what recipe you want to generate.'));
      return;
    }

    try {
      const preferences: RecipePreferences = {
        time,
        servings,
        budget,
        mealType: mealType || undefined,
        dietType: dietType || undefined,
        includeIngredients: includeIngredients
          ? includeIngredients.split(',').map(i => i.trim()).filter(Boolean)
          : undefined,
        excludeIngredients: excludeIngredients
          ? excludeIngredients.split(',').map(i => i.trim()).filter(Boolean)
          : undefined,
      };

      const recipe = await generateCustomRecipe(query.trim(), preferences);
      
      // Navigate to recipe detail
      navigation.navigate('RecipeDetail' as never, { recipeId: recipe.id } as never);
    } catch (error: any) {
      holoAlert(
        t('alerts.generationFailed', 'Generation Failed'),
        error.message || t('alerts.generationFailedMessage', 'Failed to generate recipe. Please try again.'),
        [{ text: t('alerts.ok', 'OK') }]
      );
    }
  };

  const glassSurface = isLight 
    ? 'rgba(255, 255, 255, 0.75)' 
    : 'rgba(255, 255, 255, 0.1)';
  const chipSurface = isLight 
    ? 'rgba(255, 255, 255, 0.5)' 
    : 'rgba(255, 255, 255, 0.15)';

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>{t('recipesGenerator.customRecipe', 'Custom Recipe')}</Text>
          <View style={styles.placeholder} />
        </View>

        <Animated.View style={[styles.scrollView, { opacity: fadeAnim }]}>
        <KeyboardAwareScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          bounces={Platform.OS === 'ios'}
          overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          nestedScrollEnabled={true}
          {...scrollProps}
        >
          {/* Recipe Description */}
          <Card style={[styles.card, shadowStyles.level2]} padding={spacing['2xl']}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t('recipesGenerator.whatToCook')}
            </Text>
            <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
              {t('recipesGenerator.describeHint')}
            </Text>
            <TextInput
              style={[
                styles.textArea,
                {
                  backgroundColor: glassSurface,
                  color: colors.text,
                  borderColor: colors.cardBorder,
                },
              ]}
              placeholder={t('recipesGenerator.placeholders.recipeDescription')}
              placeholderTextColor={colors.textSecondary}
              value={query}
              onChangeText={setQuery}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          </Card>

          {/* Time Constraint */}
          <Card style={[styles.card, shadowStyles.level1]} padding={spacing['2xl']}>
            <View style={styles.sliderHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                {t('recipesGenerator.timeLimit')}
              </Text>
              <Text style={[styles.valueLabel, { color: colors.deepTurquoise }]}>
                {t('recipesScreen.minutesShort', { count: time })}
              </Text>
            </View>
            <Slider
              style={styles.slider}
              minimumValue={15}
              maximumValue={120}
              step={5}
              value={time}
              onValueChange={setTime}
              minimumTrackTintColor={colors.deepTurquoise}
              maximumTrackTintColor={colors.cardBorder}
              thumbTintColor={colors.deepTurquoise}
            />
            <View style={styles.sliderLabels}>
              <Text style={[styles.sliderLabel, { color: colors.textSecondary }]}>{t('recipesScreen.minutesShort', { count: 15 })}</Text>
              <Text style={[styles.sliderLabel, { color: colors.textSecondary }]}>{t('recipesScreen.minutesShort', { count: 120 })}</Text>
            </View>
          </Card>

          {/* Servings */}
          <Card style={[styles.card, shadowStyles.level1]} padding={spacing['2xl']}>
            <View style={styles.sliderHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                {t('recipesGenerator.numberOfServings')}
              </Text>
              <Text style={[styles.valueLabel, { color: colors.deepTurquoise }]}>
                {Platform.OS === 'android'
                  ? `${servings} ${t('recipeDetailScreen.servings', 'servings')}`
                  : t('recipesScreen.servingsCount', { count: servings })}
              </Text>
            </View>
            <Slider
              style={styles.slider}
              minimumValue={1}
              maximumValue={10}
              step={1}
              value={servings}
              onValueChange={setServings}
              minimumTrackTintColor={colors.deepTurquoise}
              maximumTrackTintColor={colors.cardBorder}
              thumbTintColor={colors.deepTurquoise}
            />
            <View style={styles.sliderLabels}>
              <Text style={[styles.sliderLabel, { color: colors.textSecondary }]}>1</Text>
              <Text style={[styles.sliderLabel, { color: colors.textSecondary }]}>10</Text>
            </View>
          </Card>

          {/* Budget Level */}
          <Card style={[styles.card, shadowStyles.level1]} padding={spacing['2xl']}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t('recipesGenerator.budgetLevel')}
            </Text>
            <View style={styles.budgetContainer}>
              {BUDGET_LEVELS.map((level) => {
                const isSelected = budget === level.value;
                return (
                  <TouchableOpacity
                    key={level.value}
                    onPress={() => setBudget(level.value as any)}
                    style={[
                      styles.budgetButton,
                      {
                        backgroundColor: isSelected ? colors.deepTurquoise : chipSurface,
                        borderColor: isSelected ? colors.deepTurquoise : colors.cardBorder,
                        ...(isSelected ? shadowStyles.glowTurquoise : {}),
                      },
                    ]}
                    activeOpacity={0.7}
                  >
                    <Ionicons
                      name={level.icon as any}
                      size={24}
                      color={isSelected ? '#FFFFFF' : colors.text}
                    />
                    <Text
                      style={[
                        styles.budgetLabel,
                        { color: isSelected ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {t(level.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>

          {/* Meal Type */}
          <Card style={[styles.card, shadowStyles.level1]} padding={spacing['2xl']}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t('recipes.filters.mealType')}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipScroll}
            >
              {MEAL_TYPES.map((type) => {
                const isSelected = mealType === type.value;
                return (
                  <TouchableOpacity
                    key={type.value}
                    onPress={() => setMealType(isSelected ? null : type.value)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: isSelected ? colors.deepTurquoise : chipSurface,
                        borderColor: isSelected ? colors.deepTurquoise : colors.cardBorder,
                        ...(isSelected ? shadowStyles.glowTurquoise : {}),
                      },
                    ]}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: isSelected ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {t(type.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Card>

          {/* Diet Type */}
          <Card style={[styles.card, shadowStyles.level1]} padding={spacing['2xl']}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t('recipes.filters.dietType')}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipScroll}
            >
              {DIET_TYPES.map((type) => {
                const isSelected = dietType === type.value;
                return (
                  <TouchableOpacity
                    key={type.value}
                    onPress={() => setDietType(isSelected ? null : type.value)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: isSelected ? colors.deepTurquoise : chipSurface,
                        borderColor: isSelected ? colors.deepTurquoise : colors.cardBorder,
                        ...(isSelected ? shadowStyles.glowTurquoise : {}),
                      },
                    ]}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: isSelected ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {t(type.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Card>

          {/* Include Ingredients */}
          <Card style={[styles.card, shadowStyles.level1]} padding={spacing['2xl']}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t('recipesGenerator.mustInclude')}
            </Text>
            <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
              {t('recipesGenerator.commaSeparated')}
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: glassSurface,
                  color: colors.text,
                  borderColor: colors.cardBorder,
                },
              ]}
              placeholder={t('recipesGenerator.placeholders.ingredients')}
              placeholderTextColor={colors.textSecondary}
              value={includeIngredients}
              onChangeText={setIncludeIngredients}
            />
          </Card>

          {/* Exclude Ingredients */}
          <Card style={[styles.card, shadowStyles.level1]} padding={spacing['2xl']}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t('recipesGenerator.mustExclude')}
            </Text>
            <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
              {t('recipesGenerator.commaSeparatedAvoid')}
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: glassSurface,
                  color: colors.text,
                  borderColor: colors.cardBorder,
                },
              ]}
              placeholder={t('recipesGenerator.placeholders.excludeIngredients')}
              placeholderTextColor={colors.textSecondary}
              value={excludeIngredients}
              onChangeText={setExcludeIngredients}
            />
          </Card>

          {/* Generate Button */}
          <TouchableOpacity
            style={[
              styles.generateButton,
              {
                backgroundColor: colors.deepTurquoise,
                ...shadowStyles.glowTurquoise,
              },
            ]}
            onPress={handleGenerate}
            disabled={isGenerating || !query.trim()}
            activeOpacity={0.8}
          >
            {isGenerating ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="sparkles" size={24} color="#FFFFFF" />
                <Text style={styles.generateButtonText}>{t('recipesScreen.generateRecipes')}</Text>
              </>
            )}
          </TouchableOpacity>
        </KeyboardAwareScrollView>
        </Animated.View>
        <ScrollArrows {...arrowProps} />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...textStyles.h2,
    fontSize: 22,
  },
  placeholder: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing['4xl'],
  },
  card: {
    borderRadius: 24,
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  sectionSubtitle: {
    ...textStyles.caption,
    fontSize: 13,
    marginBottom: spacing.base,
  },
  textArea: {
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.base,
    fontSize: 16,
    minHeight: 100,
  },
  input: {
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.base,
    fontSize: 16,
    height: 50,
  },
  sliderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.base,
  },
  valueLabel: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
  },
  slider: {
    width: '100%',
    height: 40,
  },
  sliderLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -spacing.xs,
  },
  sliderLabel: {
    ...textStyles.caption,
    fontSize: 12,
  },
  budgetContainer: {
    flexDirection: 'row',
    gap: spacing.base,
    marginTop: spacing.base,
  },
  budgetButton: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
    borderRadius: 16,
    borderWidth: 1.5,
    gap: spacing.xs,
  },
  budgetLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  chipScroll: {
    paddingTop: spacing.base,
    gap: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    borderWidth: 1.5,
    marginRight: spacing.sm,
  },
  chipText: {
    ...textStyles.caption,
    fontSize: 14,
    fontWeight: '600',
  },
  generateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing['2xl'],
    borderRadius: 20,
    gap: spacing.base,
    marginTop: spacing.lg,
  },
  generateButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 18,
  },
});

