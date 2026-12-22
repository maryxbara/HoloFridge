/**
 * Shopping Recipe Preview Screen
 * Shows user's recipes with photos, main info, search – each tappable to open RecipeDetail
 */

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Dimensions,
  FlatList,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { TextInput } from '@/components/ui/TextInput';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { spacing, layout, textStyles } from '@/theme';
import { useRecipeStore, type Recipe } from '@/store/useRecipeStore';
import { useUserStore } from '@/store/useUserStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { canUseFeature, getRequiredPlan } from '@/features/subscription/entitlements';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { getHoloChefImage, getHoloChefContentPosition } from '@/utils/holoChefImages';
import { recipeKcalPer100g } from '@/utils/mealNutrition';
import { recipeTitle } from '@/utils/recipeTitle';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export const ShoppingRecipePreviewScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const shadowStyles = theme.shadows;

  const recipes = useRecipeStore((s) => s.recipes ?? []);
  const favoriteRecipeIds = useRecipeStore((s) => s.favoriteRecipeIds);
  const setCurrentRecipe = useRecipeStore((s) => s.setCurrentRecipe);
  const toggleFavorite = useRecipeStore((s) => s.toggleFavorite);
  const isPremium = useUserStore((s) => s.isPremium);
  const planId = useSubscriptionStore((s) => s.planId);
  const isPaidUser = planId !== 'free';
  const canFavorite = canUseFeature(planId, 'recipes.favorite').allowed;

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const searchInputRef = useRef<TextInput>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<FlatList<Recipe>>();

  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => setDebouncedQuery(searchQuery), 200);
    return () => { if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current); };
  }, [searchQuery]);

  const allRecipes = useMemo(() => {
    if (!recipes || recipes.length === 0) return [];
    const favIds = favoriteRecipeIds instanceof Set ? favoriteRecipeIds : new Set<string>();
    const favs = recipes.filter(r => favIds.has(r.id));
    const nonFavs = recipes.filter(r => !favIds.has(r.id));
    return [...favs, ...nonFavs].filter(r => r.title && r.ingredients && r.ingredients.length > 0);
  }, [recipes, favoriteRecipeIds]);

  const filteredRecipes = useMemo(() => {
    if (!debouncedQuery.trim()) return allRecipes;
    const q = debouncedQuery.toLowerCase().trim();
    return allRecipes.filter(r =>
      r.title.toLowerCase().includes(q) ||
      r.description?.toLowerCase().includes(q) ||
      r.ingredients.some(ing => ing.name.toLowerCase().includes(q))
    );
  }, [allRecipes, debouncedQuery]);

  const handleOpenRecipe = useCallback((recipe: Recipe) => {
    setCurrentRecipe(recipe);
    navigation.navigate('RecipeDetail', { recipeId: recipe.id });
  }, [navigation, setCurrentRecipe]);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    setDebouncedQuery('');
    searchInputRef.current?.focus();
  }, []);

  const renderRecipeCard = useCallback(({ item: recipe, index }: { item: Recipe; index: number }) => {
    const isFav = favoriteRecipeIds instanceof Set && favoriteRecipeIds.has(recipe.id);
    // Cooking time only, matching the recipe card and detail screen.
    const totalTime = recipe.cook_time || recipe.cookTime || 0;
    // Calories per 100 g of finished dish, the basis the recipe screens quote,
    // so a dish does not read one way here and another once opened. Falls back
    // to the per-serving figure with the matching label when the batch weight is
    // unknown, so the number and its unit never disagree.
    const per100g = recipeKcalPer100g(recipe);
    const kcalLabel =
      per100g != null
        ? `${per100g} ${t('recipeDetailScreen.units.kcalPer100g')}`
        : recipe.calories
          ? `${Math.round(recipe.calories)} ${t('recipeDetailScreen.units.kcal')}`
          : null;

    return (
      <View style={styles.cardWrapper}>
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => handleOpenRecipe(recipe)}
        >
          <Card style={[styles.card, shadowStyles.level2]} padding={0}>
            <View style={styles.imageContainer}>
              {recipe.image_url ? (
                <Image
                  source={{ uri: recipe.image_url }}
                  style={styles.image}
                  contentFit="cover"
                  cachePolicy="disk"
                  recyclingKey={recipe.id}
                  transition={50}
                  priority={index < 3 ? 'high' : 'normal'}
                />
              ) : (
                <Image
                  source={getHoloChefImage(recipe.id)}
                  style={styles.image}
                  contentFit="cover"
                  contentPosition={getHoloChefContentPosition(recipe.id, SCREEN_WIDTH / 180)}
                  cachePolicy="memory-disk"
                  transition={50}
                />
              )}
              <TouchableOpacity
                style={styles.favButton}
                onPress={async (e) => {
                  e.stopPropagation();
                  if (!canFavorite) {
                    navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.favorite', requiredPlan: getRequiredPlan('recipes.favorite') });
                    return;
                  }
                  await toggleFavorite(recipe.id);
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={isFav ? 'heart' : 'heart-outline'}
                  size={22}
                  color={isFav ? '#FF6B6B' : '#FFFFFF'}
                />
              </TouchableOpacity>
            </View>

            <View style={styles.content}>
              <FitText style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                {recipeTitle(recipe.title)}
              </FitText>
              {recipe.description ? (
                <Text style={[styles.description, { color: colors.textSecondary }]} numberOfLines={2}>
                  {recipe.description}
                </Text>
              ) : null}

              <View style={styles.metaRow}>
                {totalTime > 0 && (
                  <View style={[styles.metaBadge, {
                    borderColor: isLight ? 'rgba(62,207,178,0.25)' : 'rgba(62,207,178,0.3)',
                  }]}>
                    <Ionicons name="time-outline" size={13} color={colors.deepTurquoise} />
                    <Text style={[styles.metaText, { color: colors.deepTurquoise }]}>
                      {totalTime} {t('recipeDetailScreen.units.min')}
                    </Text>
                  </View>
                )}
                <View style={[styles.metaBadge, {
                  borderColor: isLight ? 'rgba(62,207,178,0.25)' : 'rgba(62,207,178,0.3)',
                }]}>
                  <Ionicons name="leaf-outline" size={13} color={colors.deepTurquoise} />
                  <Text style={[styles.metaText, { color: colors.deepTurquoise }]}>
                    {recipe.ingredients.length} {t('shopping.recipeSuggestions.ingredients')}
                  </Text>
                </View>
                {kcalLabel && isPaidUser && (
                  <View style={[styles.metaBadge, {
                    borderColor: isLight ? 'rgba(255,170,51,0.25)' : 'rgba(255,170,51,0.3)',
                  }]}>
                    <Ionicons name="flame-outline" size={13} color={colors.warning} />
                    <Text style={[styles.metaText, { color: colors.warning }]}>
                      {kcalLabel}
                    </Text>
                  </View>
                )}
                {kcalLabel && !isPaidUser && (
                  <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.nutrition', requiredPlan: 'standard' })} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.deepTurquoise + '10', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: colors.deepTurquoise + '30' }}>
                    <HoloHologram size={18} intensity={0.7} interactive={false} animationState="idle" />
                    <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 11 }}>{t('pricing.upgradePlan', 'Покращити план!')}</Text>
                  </TouchableOpacity>
                )}
                {recipe.servings > 0 && (
                  <View style={[styles.metaBadge, {
                    borderColor: isLight ? 'rgba(62,207,178,0.25)' : 'rgba(62,207,178,0.3)',
                  }]}>
                    <Ionicons name="restaurant-outline" size={13} color={colors.deepTurquoise} />
                    <Text style={[styles.metaText, { color: colors.deepTurquoise }]}>
                      {Platform.OS === 'android'
                        ? `${recipe.servings} ${t('recipeDetailScreen.servings', 'servings')}`
                        : t('recipesScreen.servingsCount', { count: recipe.servings })}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          </Card>
        </TouchableOpacity>
      </View>
    );
  }, [favoriteRecipeIds, toggleFavorite, handleOpenRecipe, colors, isLight, shadowStyles, t]);

  return (
    <ScreenBackground>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={handleBack} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {t('shopping.recipeSuggestions.title')}
          </Text>
          <View style={styles.backButton} />
        </View>

        {/* Search */}
        <View style={styles.searchContainer}>
          <View style={[styles.searchInputContainer, {
            backgroundColor: isLight ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.06)',
            borderColor: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.08)',
            shadowColor: isLight ? '#000' : '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: isLight ? 0.06 : 0.25,
            shadowRadius: 12,
            elevation: 3,
          }]}>
            <Ionicons name="search-outline" size={18} color={colors.textSecondary} style={styles.searchIcon} />
            <TextInput
              ref={searchInputRef}
              style={[styles.searchInput, { color: colors.text }]}
              placeholder={t('recipes.searchPlaceholder')}
              placeholderTextColor={colors.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={handleClearSearch} style={styles.clearButton}>
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {filteredRecipes.length > 0 ? (
          <>
          <FlatList
            ref={scrollRef}
            data={filteredRecipes}
            keyExtractor={(item) => item.id}
            renderItem={renderRecipeCard}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            windowSize={5}
            removeClippedSubviews={Platform.OS !== 'web'}
            {...scrollProps}
          />
          <ScrollArrows {...arrowProps} />
          </>
        ) : (
          <View style={styles.emptyContainer}>
            <Ionicons name="book-outline" size={64} color={colors.textTertiary} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {debouncedQuery.trim()
                ? t('manualAdd.noResults')
                : t('recipesScreen.noRecipesYet')}
            </Text>
          </View>
        )}
      </SafeAreaView>
      </KeyboardAvoidingView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '600',
  },
  searchContainer: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  searchIcon: {
    marginRight: spacing.sm,
    opacity: 0.6,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: spacing.sm,
    letterSpacing: -0.2,
  },
  clearButton: {
    padding: spacing.xs,
  },
  list: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing['4xl'],
  },
  cardWrapper: {
    marginBottom: spacing.lg,
  },
  card: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  imageContainer: {
    position: 'relative',
  },
  image: {
    height: 180,
    width: '100%',
  },
  imagePlaceholder: {
    height: 180,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  favButton: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: spacing.lg,
  },
  title: {
    ...textStyles.h3,
    fontSize: 17,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  description: {
    ...textStyles.body,
    fontSize: 13,
    marginBottom: spacing.base,
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    gap: 4,
  },
  metaText: {
    ...textStyles.caption,
    fontWeight: '500',
    fontSize: 11,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: layout.screenPaddingLarge,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 16,
    marginTop: spacing.lg,
  },
});
