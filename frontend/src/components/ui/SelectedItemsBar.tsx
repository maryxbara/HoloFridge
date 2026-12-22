/**
 * Selected Items Bar Component
 * Shows selected items for recipe creation with delete option
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView as RNScrollView,
  TouchableOpacity as RNTouchableOpacity,
  Platform,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { TextInput } from '@/components/ui/TextInput';
import { ScrollView as GHScrollView, TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';

// Use gesture handler components on Android for better touch handling
const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { useSelectedItemsStore } from '@/store/useSelectedItemsStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { spacing, textStyles, layout } from '@/theme';
import { getProductIcon } from '@/utils/productIcons';
import { Card } from '@/components/ui/Card';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { isSharedProductId } from '@/utils/productPermissions';
import { reportActionError } from '@/utils/asyncSafety';
import { TourAnchor } from '@/features/tour';

type FilterGroup = 'time' | 'budget' | 'mealType' | 'diet' | 'cuisine' | 'calories';

const FILTER_KEYS: Record<Exclude<FilterGroup, 'budget'>, string[]> = {
  time: ['15', '30', '60'],
  mealType: ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'],
  diet: ['vegetarian', 'vegan', 'gluten_free', 'sugar_free', 'paleo', 'keto', 'pescatarian'],
  cuisine: [
    'international', 'american', 'italian', 'mexican', 'mediterranean',
    'indian', 'thai', 'french', 'chinese', 'japanese', 'korean',
    'german', 'british', 'greek', 'vietnamese', 'spanish',
    'ukrainian', 'lithuanian', 'turkish', 'moroccan', 'portuguese',
    'lebanese', 'swedish', 'polish', 'romanian', 'ethiopian',
    'georgian', 'peruvian',
  ],
  calories: ['100', '200', '300', '300+'],
};

const BUDGET_LEVEL_KEYS = ['low', 'medium', 'premium'] as const;

const HOLO_BUTTON_SIZE = 54;

// Keeps "Make a Recipe" and "Make My Recipe" visually identical in size.
const RECIPE_BUTTON_MIN_HEIGHT = 51;

export interface RecipeFilters {
  time: string | null;
  mealType: string | null;
  diet: string | null;
  cuisine: string | null;
  calories: string | null;
  budgetLevel: 'low' | 'medium' | 'premium' | null;
  servings: number | null;
  excludeIngredients: string;
}

export interface FavoriteCategoryConfig {
  key: string;
  icon: string;
  nameKey?: string;
  label?: string;
  storageKey: string;
}

interface SelectedItemsBarProps {
  onMakeRecipe: (filters?: RecipeFilters) => void;
  onMakeMyRecipe?: () => void;
  onHoloRecipe?: () => void;
  onMarkAsUsed?: () => void;
  onDeleteSelected?: () => void;
  showDeleteOption?: boolean;
  compact?: boolean;
  favoriteConfigs?: FavoriteCategoryConfig[];
  showFavorites?: boolean;
  onToggleFavorites?: () => void;
  onFavoritePress?: (categoryKey: string) => void;
  currentStorageType?: string;
  /**
   * Register the guided-tour anchors for the three recipe buttons. Only one
   * screen may do this at a time — anchor ids are global, and this bar is
   * rendered by both Home and the category screen.
   */
  registerTourAnchors?: boolean;
}

export const SelectedItemsBar: React.FC<SelectedItemsBarProps> = ({ onMakeRecipe, onMakeMyRecipe, onHoloRecipe, onMarkAsUsed, onDeleteSelected, showDeleteOption = false, compact = false, favoriteConfigs, showFavorites, onToggleFavorites, onFavoritePress, currentStorageType, registerTourAnchors = false }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const colors = theme.colors;
  const shadowStyles = theme.shadows;
  const isLight = colors.scheme === 'light';
  const { selectedItems, removeItem, clearSelection } = useSelectedItemsStore();
  const planId = useSubscriptionStore((s) => s.planId);
  const filtersLocked = planId !== 'premium';

  const handleOpenFilters = useCallback(() => {
    if (filtersLocked) {
      navigation.navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'recipes.filters',
        requiredPlan: 'premium',
      });
      return;
    }
    setShowFilters(true);
  }, [filtersLocked, navigation]);
  
  // Multi-select delete state
  const [itemsToDelete, setItemsToDelete] = useState<Set<string>>(new Set());
  const [lastDeletedItems, setLastDeletedItems] = useState<InventoryItem[]>([]);
  
  // Filter modal state
  const [showFilters, setShowFilters] = useState(false);
  const [selectedFilters, setSelectedFilters] = useState<Record<Exclude<FilterGroup, 'budget'>, string | null>>({
    time: null,
    mealType: null,
    diet: null,
    cuisine: null,
    calories: null,
  });
  const [budgetLevel, setBudgetLevel] = useState<'low' | 'medium' | 'premium' | null>(null);
  const [servings, setServings] = useState<number | null>(null);
  const [excludeIngredients, setExcludeIngredients] = useState<string>('');
  
  const hasActiveFilters = selectedFilters.time !== null || 
    selectedFilters.mealType !== null || 
    selectedFilters.diet !== null ||
    selectedFilters.cuisine !== null ||
    selectedFilters.calories !== null ||
    budgetLevel !== null ||
    servings !== null ||
    excludeIngredients.trim() !== '';
  
  const activeFilterCount = [
    selectedFilters.time,
    selectedFilters.mealType,
    selectedFilters.diet,
    selectedFilters.cuisine,
    selectedFilters.calories,
    budgetLevel,
    servings,
    excludeIngredients.trim() || null,
  ].filter(Boolean).length;
  
  const toggleFilter = useCallback((group: Exclude<FilterGroup, 'budget'>, value: string) => {
    setSelectedFilters(prev => ({
      ...prev,
      [group]: prev[group] === value ? null : value,
    }));
  }, []);
  
  const clearFilters = useCallback(() => {
    setSelectedFilters({
      time: null,
      mealType: null,
      diet: null,
      cuisine: null,
      calories: null,
    });
    setBudgetLevel(null);
    setServings(null);
    setExcludeIngredients('');
  }, []);
  
  const handleMakeRecipe = useCallback(() => {
    const filters: RecipeFilters = {
      time: selectedFilters.time,
      mealType: selectedFilters.mealType,
      diet: selectedFilters.diet,
      cuisine: selectedFilters.cuisine,
      calories: selectedFilters.calories,
      budgetLevel,
      servings,
      excludeIngredients,
    };
    onMakeRecipe(hasActiveFilters ? filters : undefined);
  }, [selectedFilters, budgetLevel, servings, excludeIngredients, hasActiveFilters, onMakeRecipe, selectedItems.length]);
  
  const chipSurface = isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.08)';

  // Product translation
  const productNames = selectedItems.map(item => item.name);
  const { getTranslatedName } = useProductTranslation(productNames);

  // Multi-select delete handlers
  const toggleItemToDelete = useCallback((itemId: string) => {
    setItemsToDelete(prev => {
      const newSet = new Set(prev);
      if (newSet.has(itemId)) {
        newSet.delete(itemId);
      } else {
        newSet.add(itemId);
      }
      return newSet;
    });
  }, []);

  const clearDeleteSelection = useCallback(() => {
    setItemsToDelete(new Set());
  }, []);

  const handleDeleteSelected = useCallback(async () => {
    if (itemsToDelete.size === 0) return;

    const selectedForDelete = selectedItems.filter(item => itemsToDelete.has(item.id));

    // Same shared rule as every other delete entry point.
    const { permission } = await useFamilyStore.getState().ensureCanDeleteProducts(
      selectedForDelete as any,
    );
    if (!permission.allowed) {
      holoAlert(
        t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
        t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
      );
      return;
    }

    const itemCount = itemsToDelete.size;
    const itemsText = itemCount === 1 
      ? t('selectedItems.deleteConfirmSingle', 'Remove 1 item?')
      : t('selectedItems.deleteConfirmMultiple', { count: itemCount, defaultValue: `Remove ${itemCount} items?` });
    
    holoAlert(
      t('selectedItems.deleteTitle', 'Remove Items'),
      itemsText,
      [
        {
          text: t('common.cancel', 'Cancel'),
          style: 'cancel',
        },
        {
          text: t('common.delete', 'Remove'),
          style: 'destructive',
          onPress: async () => {
            // Save items for undo (own items only — a family member's product
            // cannot be restored into the current user's fridge).
            setLastDeletedItems(selectedForDelete.filter(item => !isSharedProductId(item.id)));

            try {
              const idsToDelete = Array.from(itemsToDelete);
              const res = await useInventoryStore.getState().deleteBatch(idsToDelete);
              if (res?.error) reportActionError(res.error, t('inventory.deleteError'));

              itemsToDelete.forEach(itemId => {
                removeItem(itemId);
              });
            } catch (error) {
              reportActionError(error, t('inventory.deleteError'));
            } finally {
              // Always clear the selection so the bar returns to normal.
              setItemsToDelete(new Set());
            }
          },
        },
      ]
    );
  }, [itemsToDelete, selectedItems, removeItem, t]);

  const handleUndo = useCallback(async () => {
    // Re-add last deleted items to both selection and inventory
    const { addItem } = useSelectedItemsStore.getState();
    const { addItem: addInventoryItem } = useInventoryStore.getState();
    for (const item of lastDeletedItems) {
      addItem(item);
      await addInventoryItem({
        name: item.name,
        category: item.category,
        location: item.location,
        quantity: item.quantity,
        unit: item.unit,
        expiration_date: item.expiration_date,
        is_open: item.is_open,
        price_per_unit: item.price_per_unit,
      }, { bypassLimit: true });
    }
    setLastDeletedItems([]);
  }, [lastDeletedItems]);

  const isDeleteMode = itemsToDelete.size > 0;
  const isFavNavVisible = !!(showFavorites && onFavoritePress && favoriteConfigs && favoriteConfigs.length > 0);

  if (selectedItems.length === 0) {
    return null;
  }

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      <View style={styles.content}>
        {/* Delete mode header - shows when items are selected for deletion */}
        {isDeleteMode && (
          <View style={[styles.deleteHeader, { backgroundColor: colors.critical + '15' }]}>
            <View style={styles.deleteHeaderLeft}>
              <Ionicons name="trash-outline" size={18} color={colors.critical} />
              <Text style={[styles.deleteHeaderText, { color: colors.critical }]}>
                {itemsToDelete.size === 1
                  ? t('selectedItems.selectedToDelete', { count: 1, defaultValue: '1 selected' })
                  : t('selectedItems.selectedToDeleteMultiple', { count: itemsToDelete.size, defaultValue: `${itemsToDelete.size} selected` })}
              </Text>
            </View>
            <TouchableOpacity
              onPress={clearDeleteSelection}
              style={styles.undoButton}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="arrow-undo-outline" size={16} color={colors.deepTurquoise} />
              <Text style={[styles.undoText, { color: colors.deepTurquoise }]}>
                {t('common.undo', 'Undo')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
        
        {/* Undo bar - shows after deletion */}
        {lastDeletedItems.length > 0 && !isDeleteMode && (
          <View style={[styles.undoBar, { backgroundColor: colors.deepTurquoise + '15' }]}>
            <Text style={[styles.undoBarText, { color: colors.text }]}>
              {lastDeletedItems.length === 1
                ? t('selectedItems.itemRemoved', { count: 1, defaultValue: '1 item removed' })
                : t('selectedItems.itemsRemoved', { count: lastDeletedItems.length, defaultValue: `${lastDeletedItems.length} items removed` })}
            </Text>
            <TouchableOpacity
              onPress={handleUndo}
              style={styles.undoButton}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="arrow-undo-outline" size={16} color={colors.deepTurquoise} />
              <Text style={[styles.undoText, { color: colors.deepTurquoise }]}>
                {t('common.undo', 'Undo')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
        
        {/* Normal header */}
        {!isDeleteMode && (
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Ionicons name="restaurant" size={18} color={colors.deepTurquoise} />
              <Text style={[styles.title, { color: colors.text }]}>
                {selectedItems.length === 1 
                  ? t('selectedItems.itemSelected', { count: selectedItems.length })
                  : t('selectedItems.itemsSelected', { count: selectedItems.length })}
              </Text>
            </View>
            <View style={styles.headerRight}>
              <TouchableOpacity
                onPress={handleOpenFilters}
                style={[
                  styles.filterButton,
                  hasActiveFilters && { backgroundColor: colors.deepTurquoise + '15' },
                ]}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={[styles.filterText, { color: colors.deepTurquoise }]}>
                  {t('selectedItems.filter')}{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </Text>
                {filtersLocked && (
                  <Ionicons name="lock-closed" size={11} color={colors.deepTurquoise} style={styles.filterLockIcon} />
                )}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={clearSelection}
                style={styles.clearButton}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={[styles.clearText, { color: colors.textSecondary }]}>{t('selectedItems.clear')}</Text>
              </TouchableOpacity>
              {onToggleFavorites && (
                <View style={styles.favAnchor}>
                  <RNTouchableOpacity
                    onPress={onToggleFavorites}
                    style={styles.favHeartButton}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons
                      name="heart-outline"
                      size={18}
                      color={colors.textSecondary}
                    />
                  </RNTouchableOpacity>
                  {showFavorites && onFavoritePress && favoriteConfigs && favoriteConfigs.length > 0 && (
                    <View style={styles.favVerticalNav}>
                      {favoriteConfigs.slice(0, 5).map((cat) => {
                        const isActive = cat.storageKey === currentStorageType;
                        return (
                          <RNTouchableOpacity
                            key={cat.key}
                            onPress={() => onFavoritePress(cat.key)}
                            style={[
                              styles.favVerticalItem,
                              {
                                backgroundColor: isLight
                                  ? (isActive ? 'rgba(50,192,181,0.10)' : 'rgba(255,255,255,0.9)')
                                  : (isActive ? 'rgba(50,192,181,0.15)' : 'rgba(255,255,255,0.07)'),
                                borderColor: isActive
                                  ? colors.deepTurquoise + '50'
                                  : (isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)'),
                              },
                            ]}
                            activeOpacity={0.7}
                          >
                            <HoloEmoji emoji={cat.icon} size={22} />
                          </RNTouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>
        )}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.itemsContainer}
          style={isFavNavVisible ? { marginRight: 52 } : undefined}
        >
          {selectedItems.map((item) => {
            const productIcon = item.emoji || getProductIcon(item.name, item.category);
            const isSelectedForDelete = itemsToDelete.has(item.id);
            return (
              <TouchableOpacity 
                key={item.id} 
                style={[
                  styles.itemChip,
                  isSelectedForDelete && styles.itemChipSelected,
                  isSelectedForDelete && { borderColor: colors.critical },
                ]}
                onLongPress={() => toggleItemToDelete(item.id)}
                onPress={() => {
                  // If already in delete mode, tap toggles selection
                  if (isDeleteMode) {
                    toggleItemToDelete(item.id);
                  }
                }}
                delayLongPress={400}
                activeOpacity={0.7}
              >
                <View style={styles.itemIconWrapper}>
                  <HoloEmoji emoji={productIcon} name={item.emoji ? undefined : item.name} size={48} />
                  {isSelectedForDelete ? (
                    <View style={[styles.checkBadge, { backgroundColor: colors.critical }]}>
                      <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                    </View>
                  ) : (
                    <RNTouchableOpacity
                      onPress={() => removeItem(item.id)}
                      style={[styles.removeButton, { backgroundColor: colors.card }]}
                      hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                    >
                      <Ionicons name="close-circle" size={16} color={colors.text} />
                    </RNTouchableOpacity>
                  )}
                </View>
                <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
                  {getTranslatedName(item.name)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Delete button - shows when items are selected for deletion */}
        {isDeleteMode && (
          <TouchableOpacity
            style={[styles.deleteButton, { backgroundColor: colors.critical }]}
            onPress={handleDeleteSelected}
            activeOpacity={0.8}
          >
            <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
            <Text style={styles.deleteButtonText}>
              {t('selectedItems.deleteSelected', { count: itemsToDelete.size, defaultValue: `Remove (${itemsToDelete.size})` })}
            </Text>
          </TouchableOpacity>
        )}

        {/* Normal buttons - hide when in delete mode */}
        {!isDeleteMode && (
        <View style={styles.buttonsColumn}>
          <View style={[styles.recipeButtonsStack, !compact && styles.recipeButtonsStackPadded]}>
            <TouchableOpacity
              style={[
                styles.recipeButton,
                onHoloRecipe && styles.recipeButtonWithHolo,
                { backgroundColor: colors.deepTurquoise },
              ]}
              onPress={handleMakeRecipe}
              activeOpacity={0.8}
            >
              <Ionicons name="restaurant-outline" size={20} color="#FFFFFF" />
              <FitText
                style={styles.recipeButtonText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t('selectedItems.makeRecipe')}
              </FitText>
              {registerTourAnchors && <TourAnchor id="categoryItems.makeRecipe" />}
            </TouchableOpacity>

            {onMakeMyRecipe && (
              <TouchableOpacity
                style={[
                  styles.makeMyRecipeButton, 
                  onHoloRecipe && styles.makeMyRecipeButtonWithHolo,
                  { 
                    backgroundColor: isLight 
                      ? 'rgba(255, 255, 255, 0.7)' 
                      : 'rgba(255, 255, 255, 0.08)',
                    borderColor: isLight 
                      ? 'rgba(50, 192, 181, 0.3)' 
                      : 'rgba(50, 192, 181, 0.25)',
                    shadowColor: isLight ? 'rgba(0, 0, 0, 0.08)' : 'transparent',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: Platform.OS === 'android' ? 0 : 1,
                    shadowRadius: 8,
                    elevation: Platform.OS === 'android' ? 0 : 2,
                  }
                ]}
                onPress={onMakeMyRecipe}
                activeOpacity={0.7}
              >
                <View style={[
                  styles.makeMyRecipeIconWrapper,
                  { backgroundColor: colors.deepTurquoise + '20' }
                ]}>
                  <Ionicons 
                    name="create-outline" 
                    size={14} 
                    color={colors.deepTurquoise} 
                  />
                </View>
                <FitText
                  style={[
                    styles.makeMyRecipeButtonText,
                    { color: isLight ? colors.text : 'rgba(255, 255, 255, 0.9)' }
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {t('selectedItems.makeMyRecipe')}
                </FitText>
                {registerTourAnchors && <TourAnchor id="categoryItems.makeMyRecipe" />}
              </TouchableOpacity>
            )}

            {onHoloRecipe && (
              <View style={styles.holoRecipeAnchor} pointerEvents="box-none">
                <TouchableOpacity
                  style={[
                    styles.holoRecipeButton,
                    { borderColor: colors.deepTurquoise },
                  ]}
                  onPress={onHoloRecipe}
                  activeOpacity={0.7}
                >
                  <HoloHologram
                    size={44}
                    intensity={0.9}
                    interactive={false}
                    animationState="idle"
                    imageSource={require('@/assets/holo/holo_chef.png')}
                  />
                  {registerTourAnchors && <TourAnchor id="categoryItems.holoRecipe" />}
                </TouchableOpacity>
              </View>
            )}
          </View>
          
          {onMarkAsUsed && (
            <TouchableOpacity
              style={[
                styles.markUsedButton, 
                { 
                  backgroundColor: isLight 
                    ? 'rgba(255, 255, 255, 0.7)' 
                    : 'rgba(255, 255, 255, 0.08)',
                  borderColor: isLight 
                    ? 'rgba(50, 192, 181, 0.3)' 
                    : 'rgba(50, 192, 181, 0.25)',
                  shadowColor: isLight ? 'rgba(0, 0, 0, 0.08)' : 'transparent',
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: Platform.OS === 'android' ? 0 : 1,
                  shadowRadius: 8,
                  elevation: Platform.OS === 'android' ? 0 : 2,
                }
              ]}
              onPress={onMarkAsUsed}
              activeOpacity={0.7}
            >
              <View style={[
                styles.markUsedIconWrapper,
                { backgroundColor: colors.deepTurquoise + '20' }
              ]}>
                <Ionicons 
                  name="checkmark" 
                  size={14} 
                  color={colors.deepTurquoise} 
                />
              </View>
              <Text style={[
                styles.markUsedButtonText, 
                { color: isLight ? colors.text : 'rgba(255, 255, 255, 0.9)' }
              ]}>
                {t('inventory.markAsUsed')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        )}
      </View>
      
      {/* Filter Modal - Use RN components inside modal for Android compatibility */}
      <Modal
        visible={showFilters && !filtersLocked}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowFilters(false)}
      >
        <KeyboardAvoidingView
          style={styles.keyboardAvoid}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.background }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>{t('selectedItems.filters')}</Text>
              <RNTouchableOpacity
                onPress={() => setShowFilters(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={24} color={colors.text} />
              </RNTouchableOpacity>
            </View>
            
            <RNScrollView 
              style={styles.modalScroll}
              showsVerticalScrollIndicator={false}
            >
              <Card style={[styles.filtersCard, shadowStyles.level1]} padding={spacing.lg}>
                {hasActiveFilters && (
                  <View style={styles.filtersHeader}>
                    <View />
                    <RNTouchableOpacity
                      onPress={clearFilters}
                      style={styles.clearFiltersButton}
                    >
                      <Text style={[styles.clearFiltersText, { color: colors.deepTurquoise }]}>
                        {t('selectedItems.clearAll')}
                      </Text>
                    </RNTouchableOpacity>
                  </View>
                )}
                
                {/* Cuisine Filter */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.cuisine')}
                  </Text>
                  <RNScrollView 
                    horizontal 
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterScroll}
                  >
                    {FILTER_KEYS.cuisine.map((optionKey) => {
                      const isActive = selectedFilters.cuisine === optionKey;
                      return (
                        <RNTouchableOpacity
                          key={optionKey}
                          onPress={() => toggleFilter('cuisine', optionKey)}
                          style={[
                            styles.filterChip,
                            {
                              backgroundColor: isActive ? colors.deepTurquoise : chipSurface,
                              borderColor: isActive ? colors.deepTurquoise : colors.cardBorder,
                              ...(isActive ? shadowStyles.glowTurquoise : {}),
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              { color: isActive ? '#FFFFFF' : colors.text },
                            ]}
                          >
                            {t(`recipes.filters.cuisineOptions.${optionKey}`)}
                          </Text>
                        </RNTouchableOpacity>
                      );
                    })}
                  </RNScrollView>
                </View>

                {/* Servings Filter - Number of Persons */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.servings') || 'Number of Persons'}
                  </Text>
                  <View style={styles.servingsContainer}>
                    {[1, 2, 3, 4, '5+'].map((num) => (
                      <RNTouchableOpacity
                        key={num}
                        onPress={() => setServings((num === '5+' ? servings === 5 : servings === num) ? null : (num === '5+' ? 5 : num as number))}
                        style={[
                          styles.servingsButton,
                          {
                            backgroundColor: (num === '5+' ? servings === 5 : servings === num) ? colors.deepTurquoise : chipSurface,
                            borderColor: (num === '5+' ? servings === 5 : servings === num) ? colors.deepTurquoise : colors.cardBorder,
                            ...((num === '5+' ? servings === 5 : servings === num) ? shadowStyles.glowTurquoise : {}),
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.servingsButtonText,
                            { color: (num === '5+' ? servings === 5 : servings === num) ? '#FFFFFF' : colors.text },
                          ]}
                        >
                          {num}
                        </Text>
                      </RNTouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Budget Level Filter */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('selectedItems.budgetLevel')}
                  </Text>
                  <View style={styles.budgetContainer}>
                    {BUDGET_LEVEL_KEYS.map((levelKey) => {
                      const isSelected = budgetLevel === levelKey;
                      const icons: Record<string, string> = { low: 'cash-outline', medium: 'wallet-outline', premium: 'diamond-outline' };
                      return (
                        <RNTouchableOpacity
                          key={levelKey}
                          onPress={() => setBudgetLevel(budgetLevel === levelKey ? null : levelKey)}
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
                            name={icons[levelKey] as any}
                            size={24}
                            color={isSelected ? '#FFFFFF' : colors.text}
                          />
                          <Text
                            style={[
                              styles.budgetLabel,
                              { color: isSelected ? '#FFFFFF' : colors.text },
                            ]}
                          >
                            {t(`recipes.filters.budgetOptions.${levelKey}`)}
                          </Text>
                        </RNTouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {(Object.keys(FILTER_KEYS) as Exclude<FilterGroup, 'budget'>[])
                  .filter((group) => group !== 'cuisine')
                  .map((group) => (
                  <View key={group} style={styles.filterGroup}>
                    <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                      {group === 'diet' ? t('recipes.filters.dietType') : t(`recipes.filters.${group}`)}
                    </Text>
                    <RNScrollView 
                      horizontal 
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.filterScroll}
                    >
                      {FILTER_KEYS[group].map((optionKey) => {
                        const isActive = selectedFilters[group] === optionKey;
                        const translationKey = group === 'time' 
                          ? `recipes.filters.timeOptions.${optionKey}`
                          : group === 'mealType'
                          ? `recipes.filters.mealTypeOptions.${optionKey}`
                          : group === 'calories'
                          ? `recipes.filters.caloriesOptions.${optionKey}`
                          : `recipes.filters.dietTypeOptions.${optionKey}`;
                        return (
                          <RNTouchableOpacity
                            key={optionKey}
                            onPress={() => toggleFilter(group, optionKey)}
                            style={[
                              styles.filterChip,
                              {
                                backgroundColor: isActive
                                  ? colors.deepTurquoise
                                  : chipSurface,
                                borderColor: isActive 
                                  ? colors.deepTurquoise 
                                  : colors.cardBorder,
                                ...(isActive ? shadowStyles.glowTurquoise : {}),
                              },
                            ]}
                            activeOpacity={0.7}
                          >
                            <Text
                              style={[
                                styles.filterChipText,
                                { color: isActive ? '#FFFFFF' : colors.text },
                              ]}
                            >
                              {t(translationKey)}
                            </Text>
                          </RNTouchableOpacity>
                        );
                      })}
                    </RNScrollView>
                  </View>
                ))}
                
                {/* Exclude Ingredients - optional text input */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.excludeIngredients') || 'Exclude Ingredients (optional)'}
                  </Text>
                  <TextInput
                    style={[
                      styles.excludeInput,
                      { 
                        color: colors.text,
                        backgroundColor: chipSurface,
                        borderColor: excludeIngredients.trim() ? colors.deepTurquoise : colors.cardBorder,
                      },
                    ]}
                    placeholder={t('recipes.filters.excludePlaceholder') || "e.g., nuts, shellfish, dairy"}
                    placeholderTextColor={colors.textSecondary}
                    value={excludeIngredients}
                    onChangeText={setExcludeIngredients}
                  />
                </View>
              </Card>
            </RNScrollView>
            
            <View style={styles.modalFooter}>
              <RNTouchableOpacity
                style={[styles.applyButton, { backgroundColor: colors.deepTurquoise }]}
                onPress={() => setShowFilters(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.applyButtonText}>{t('selectedItems.applyFilters')}</Text>
              </RNTouchableOpacity>
            </View>
          </View>
        </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  containerCompact: {
    paddingHorizontal: 0,
  },
  content: {
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
  },
  favAnchor: {
    alignItems: 'center',
    zIndex: 10,
  },
  favHeartButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favVerticalNav: {
    position: 'absolute',
    top: 30,
    alignItems: 'center',
    gap: 8,
    alignSelf: 'center',
  },
  favVerticalItem: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowColor: 'rgba(50, 192, 181, 0.9)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 4,
  },
  title: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  filterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: 8,
  },
  filterText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  filterLockIcon: {
    marginLeft: 3,
  },
  clearButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  clearText: {
    ...textStyles.caption,
    fontSize: 12,
  },
  itemsContainer: {
    gap: spacing.sm,
    marginBottom: spacing.md,
    paddingRight: spacing.sm,
  },
  itemChip: {
    alignItems: 'center',
    backgroundColor: 'rgba(50, 192, 181, 0.1)',
    borderRadius: 16,
    padding: spacing.sm,
    minWidth: 70,
    maxWidth: 90,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  itemChipSelected: {
    backgroundColor: 'rgba(255, 87, 87, 0.1)',
    borderWidth: 2,
  },
  itemIconWrapper: {
    position: 'relative',
    marginBottom: spacing.xs,
  },
  itemIcon: {
    fontSize: 32,
    lineHeight: 32,
  },
  itemName: {
    ...textStyles.caption,
    fontSize: 11,
    textAlign: 'center',
    flex: 1,
  },
  removeButton: {
    position: 'absolute',
    top: -4,
    right: -4,
    borderRadius: 10,
  },
  checkBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    marginBottom: spacing.sm,
  },
  deleteHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  deleteHeaderText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
  },
  undoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  undoText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  undoBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    marginBottom: spacing.sm,
  },
  undoBarText: {
    ...textStyles.body,
    fontSize: 14,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.base,
    borderRadius: 16,
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  deleteButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  buttonsColumn: {
    flexDirection: 'column',
    gap: spacing.sm,
  },
  recipeButtonsStack: {
    marginHorizontal: 48,
    position: 'relative',
  },
  // Outside the compact variant the bar already adds its own horizontal padding,
  // so the stack needs less of its own to leave room for longer translations.
  recipeButtonsStackPadded: {
    marginHorizontal: spacing.xl,
  },
  recipeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm + 4,
    paddingHorizontal: spacing.md,
    minHeight: RECIPE_BUTTON_MIN_HEIGHT,
    borderRadius: 16,
    gap: spacing.sm,
  },
  recipeButtonWithHolo: {
    marginRight: HOLO_BUTTON_SIZE + spacing.sm,
  },
  markUsedButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm + 4,
    paddingHorizontal: spacing.lg,
    borderRadius: 14,
    gap: spacing.sm,
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
  },
  markUsedIconWrapper: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holoRecipeAnchor: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  holoRecipeButton: {
    width: HOLO_BUTTON_SIZE,
    height: HOLO_BUTTON_SIZE,
    borderRadius: HOLO_BUTTON_SIZE / 2,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  makeMyRecipeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm + 4,
    minHeight: RECIPE_BUTTON_MIN_HEIGHT,
    paddingHorizontal: spacing.lg,
    borderRadius: 14,
    gap: spacing.sm,
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
    marginTop: spacing.sm - 2,
  },
  makeMyRecipeButtonWithHolo: {
    marginRight: HOLO_BUTTON_SIZE + spacing.sm,
  },
  makeMyRecipeIconWrapper: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  makeMyRecipeButtonText: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 14,
    letterSpacing: 0.2,
    flexShrink: 1,
    textAlign: 'center',
  },
  recipeButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
    flexShrink: 1,
    textAlign: 'center',
  },
  markUsedButtonText: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 14,
    letterSpacing: 0.2,
  },
  // Modal styles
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
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  modalTitle: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '600',
  },
  modalScroll: {
    paddingHorizontal: layout.screenPaddingLarge,
  },
  modalFooter: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingVertical: spacing.lg,
  },
  applyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.base,
    borderRadius: 16,
  },
  applyButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  // Filter styles (reused from RecipesScreen)
  filtersCard: {
    marginBottom: spacing.lg,
  },
  filtersHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  filtersTitle: {
    ...textStyles.h3,
    fontWeight: '600',
  },
  clearFiltersButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.base,
  },
  clearFiltersText: {
    ...textStyles.caption,
    fontWeight: '600',
  },
  filterGroup: {
    marginBottom: spacing['2xl'],
  },
  filterLabel: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  filterScroll: {
    paddingRight: layout.screenPaddingLarge,
  },
  filterChip: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    marginRight: spacing.sm,
  },
  filterChipText: {
    ...textStyles.caption,
    fontWeight: '600',
  },
  servingsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  servingsButton: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
    minWidth: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  servingsButtonText: {
    ...textStyles.caption,
    fontWeight: '600',
  },
  budgetContainer: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  budgetButton: {
    flex: 1,
    paddingVertical: spacing.base,
    borderRadius: 16,
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  budgetLabel: {
    ...textStyles.caption,
    fontWeight: '600',
    fontSize: 12,
  },
  excludeInput: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm + 2,
    borderRadius: 16,
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
    fontSize: 14,
    fontWeight: '400',
  },
});

