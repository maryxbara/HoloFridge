/**
 * Add Shopping Item Screen
 * Screen showing options to add items to shopping list
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';
import { useTheme } from '@/hooks/useTheme';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useAuthStore } from '@/store/useAuthStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useInventoryLimitGate } from '@/features/subscription/useInventoryLimitGate';
import { isInventoryLimitError } from '@/features/subscription/inventoryLimit';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { isShoppingLimitError } from '@/features/subscription/shoppingLimit';
import { holoToast } from '@/store/useHoloToastStore';
import { ESSENTIALS_CATEGORY } from '@/config/constants';
import { getProductCategory } from '@/utils/productDetection';
import { classifyStorage } from '@/utils/storageClassifier';
import { spacing, layout, textStyles } from '@/theme';

export const AddShoppingItemScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const { user } = useAuthStore();
  const { addItem: addShoppingItem, createList, currentListId, setCurrentList, fetchListItems } = useShoppingListStore();
  const { items: inventoryItems } = useInventoryStore();
  const handleInventoryLimit = useInventoryLimitGate();
  const handleShoppingLimit = useShoppingLimitGate();
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  const handleAddItem = () => {
    // Navigate to the new shopping manual select flow
    navigation.navigate('AddShoppingManualSelect');
  };

  const handleGenerateFromMissing = async () => {
    try {
      let listId = currentListId;
      if (!listId) {
        const userId = user?.id;
        listId = await createList('Shopping List', userId);
        if (listId) {
          setCurrentList(listId);
        }
      }
      
      if (!listId) {
        holoAlert(t('inventory.validation.title'), t('shopping.alerts.createListFailed'));
        return;
      }

      // Find items that are low or missing from inventory
      const lowStockItems = inventoryItems.filter((item) => {
        return item.quantity < 1 || (item.quantity < 2 && item.unit === 'pieces');
      });

      if (lowStockItems.length === 0) {
        holoAlert(t('common.info'), t('shopping.alerts.noLowStockItems'));
        return;
      }

      // Map category to shopping list category using home page categories
      // This ensures only valid categories from home page are used - no "other" category
      const mapCategoryToShoppingCategory = (category: string, location: string): string => {
        const categoryLower = category.toLowerCase();
        
        // Use exact category matches first (from INVENTORY_CATEGORIES)
        if (category === 'vegetables_fruits') return 'vegetables_fruits';
        if (category === 'dairy_eggs') return 'dairy_eggs';
        if (category === 'meat_fish_protein') return 'meat_fish_protein';
        if (category === 'grains_bakery') return 'grains_bakery';
        if (category === 'fats_oils') return 'fats_oils';
        if (category === 'ready_meals_leftovers') return 'ready_meals_leftovers';
        if (category === 'sweets_snacks') return 'sweets_snacks';
        if (category === 'grains_pasta') return 'grains_pasta';
        if (category === 'legumes_beans') return 'legumes_beans';
        if (category === 'spices_seasonings') return 'spices_seasonings';
        if (category === 'baking') return 'baking';
        if (category === 'canned_goods_jars') return 'canned_goods_jars';
        if (category === 'drinks') return 'drinks';
        if (category === 'oils_vinegar_sauces') return 'oils_vinegar_sauces';
        
        // Fallback mapping for partial matches
        if (categoryLower.includes('vegetable') || categoryLower.includes('fruit') || categoryLower.includes('produce')) {
          return 'vegetables_fruits';
        }
        if (categoryLower.includes('dairy') || categoryLower.includes('egg') || categoryLower.includes('milk') || categoryLower.includes('cheese')) {
          return 'dairy_eggs';
        }
        if (categoryLower.includes('meat') || categoryLower.includes('fish') || categoryLower.includes('protein') || categoryLower.includes('chicken')) {
          return 'meat_fish_protein';
        }
        if (categoryLower.includes('grain') || categoryLower.includes('bakery') || categoryLower.includes('bread')) {
          return location === 'pantry' ? 'grains_pasta' : 'grains_bakery';
        }
        if (categoryLower.includes('pasta') || categoryLower.includes('rice')) {
          return 'grains_pasta';
        }
        if (categoryLower.includes('fat') || categoryLower.includes('oil')) {
          return 'fats_oils';
        }
        if (categoryLower.includes('ready') || categoryLower.includes('leftover') || categoryLower.includes('meal') || location === 'freezer') {
          return 'ready_meals_leftovers';
        }
        if (categoryLower.includes('sweet') || categoryLower.includes('snack') || categoryLower.includes('dessert')) {
          return 'sweets_snacks';
        }
        if (categoryLower.includes('spice') || categoryLower.includes('seasoning')) {
          return 'spices_seasonings';
        }
        if (categoryLower.includes('can') || categoryLower.includes('jar')) {
          return 'canned_goods_jars';
        }
        if (categoryLower.includes('tea') || categoryLower.includes('coffee') || categoryLower.includes('juice') || categoryLower.includes('drink') || categoryLower.includes('soda') || categoryLower.includes('beverage')) {
          return 'drinks';
        }
        if (categoryLower.includes('vinegar') || categoryLower.includes('sauce')) {
          return 'oils_vinegar_sauces';
        }
        
        // Default fallback: use a valid category from home page (never "other")
        return 'vegetables_fruits';
      };

      let addedCount = 0;
      for (const item of lowStockItems) {
        try {
          await addShoppingItem(listId, {
            name: item.name,
            quantity: 1,
            unit: item.unit,
            aisle_category: mapCategoryToShoppingCategory(item.category, item.location),
            is_checked: false,
          });
          addedCount++;
        } catch (error) {
          if (isShoppingLimitError(error)) throw error;
          console.error(`Error adding ${item.name}:`, error);
        }
      }

      if (addedCount > 0) {
        // Refresh the list to show new items
        await fetchListItems(listId);

        holoToast.success(
          t('holoToast.shopping.added', { count: addedCount, defaultValue: '{{count}} items added to your shopping list' }),
          { title: t('holoToast.title.success', 'All set!') },
        );
        navigation.goBack();
      }
    } catch (error) {
      if (handleShoppingLimit(error)) return;
      console.error('Error generating list:', error);
      holoToast.error(t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"), { title: t('holoToast.title.error', 'Oops') });
    }
  };

  const handleAddBoughtItems = async () => {
    try {
      // Get items from the current list that are checked
      const { lists, currentListId: listId, fetchListItems } = useShoppingListStore.getState();
      const currentList = lists.find((l) => l.id === listId);
      const shoppingItems = currentList?.items || [];
      
      // Household essentials (non-food) are never added to the fridge / home page.
      const checkedItems = shoppingItems.filter(
        (item) => item.is_checked && item.aisle_category !== ESSENTIALS_CATEGORY
      );

      if (checkedItems.length === 0) {
        holoAlert(t('alerts.noItemsSelected', 'No Items Selected'), t('alerts.checkBoughtItemsFirst', 'Check items you\'ve bought first.'));
        return;
      }

      const { addItem: addInventoryItem } = useInventoryStore.getState();

      // Map shopping list categories (which are now home page categories) to inventory categories
      // Since shopping list now uses home page categories directly, this is mostly a pass-through
      const mapShoppingCategoryToInventoryCategory = (shoppingCategory: string, name: string): string => {
        // Shopping list categories are already the same as inventory categories
        // Just validate and return the category, or map to a valid one if needed
        const validCategories = [
          'vegetables_fruits', 'dairy_eggs', 'meat_fish_protein', 'grains_bakery',
          'fats_oils', 'ready_meals_leftovers', 'sweets_snacks',
          'grains_pasta', 'legumes_beans', 'spices_seasonings', 'baking',
          'canned_goods_jars', 'drinks', 'oils_vinegar_sauces'
        ];
        
        // If it's already a valid category, return it
        if (validCategories.includes(shoppingCategory)) {
          return shoppingCategory;
        }
        
        // Fallback mapping for old aisle categories (for backward compatibility)
        switch (shoppingCategory) {
          case 'produce':
            return 'vegetables_fruits';
          case 'dairy_eggs':
            return 'dairy_eggs';
          case 'meat_fish':
            return 'meat_fish_protein';
          case 'bakery':
            return 'grains_bakery';
          default:
            return getProductCategory(name).category;
        }
      };

      // Add each checked item to inventory
      let addedCount = 0;
      let limitError: unknown = null;
      for (const item of checkedItems) {
        try {
          const category = mapShoppingCategoryToInventoryCategory(item.aisle_category || '', item.name);
          const placement = classifyStorage({
            name: item.name,
            category,
            productLocation: item.aisle_category === 'frozen' ? 'freezer' : null,
            quantity: item.quantity,
            unit: item.unit,
          });
          await addInventoryItem({
            name: item.name,
            category,
            location: placement.location,
            quantity: item.quantity,
            unit: item.unit,
            is_open: false,
            expiration_date: null,
            price_per_unit: null,
          }, { locationSource: 'auto' });
          addedCount++;
        } catch (error) {
          if (isInventoryLimitError(error)) {
            limitError = error;
            break; // Plan limit reached — stop and prompt to upgrade
          }
          console.error(`Error adding ${item.name} to inventory:`, error);
        }
      }

      if (limitError) {
        if (listId) {
          await fetchListItems(listId);
        }
        handleInventoryLimit(limitError);
        return;
      }

      if (addedCount > 0) {
        if (listId) {
          await fetchListItems(listId);
        }
        holoToast.success(
          t('holoToast.inventory.added', { count: addedCount, defaultValue: '{{count}} items added to your fridge' }),
          { title: t('holoToast.title.success', 'All set!') },
        );
        navigation.goBack();
      } else {
        holoToast.error(t('holoToast.inventory.failed', "Holo couldn't add to your fridge"), { title: t('holoToast.title.error', 'Oops') });
      }
    } catch (error) {
      console.error('Error adding bought items:', error);
      holoToast.error(t('holoToast.inventory.failed', "Holo couldn't add to your fridge"), { title: t('holoToast.title.error', 'Oops') });
    }
  };

  return (
    <AnimatedTabScreen>
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>
              {t('shoppingList.title')}
            </Text>
            <View style={styles.placeholder} />
          </View>

          <ScrollView
            ref={scrollRef}
            style={styles.scrollView}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            bounces={Platform.OS === 'ios'}
            overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled={true}
            {...scrollProps}
          >
            <View style={styles.buttonsContainer}>
              <Button
                title={t('shoppingList.addItem')}
                onPress={handleAddItem}
                variant="primary"
                size="medium"
                style={styles.actionButton}
              />
            </View>
          </ScrollView>
          <ScrollArrows {...arrowProps} />
        </SafeAreaView>
      </ScreenBackground>
    </AnimatedTabScreen>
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
    padding: spacing.xs,
  },
  title: {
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
    paddingTop: spacing['3xl'],
    paddingBottom: spacing['3xl'],
  },
  buttonsContainer: {
    gap: spacing.lg,
  },
  actionButton: {
    width: '100%',
  },
});

