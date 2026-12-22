/**
 * UNREACHABLE ROUTE — registered in RootNavigator but never navigated to.
 * Nothing calls navigate('AddToFridgeFromShopping'); the only reference to that
 * route name outside the navigator is this file reading its own params.
 *
 * Do NOT edit this as the live shopping -> fridge review screen. That screen is
 * the add-to-inventory preview modal inside
 * `frontend/src/screens/shopping/ShoppingListScreen.tsx`, keyed on the
 * `shoppingList.reviewItems` header and the `addToList` CTA.
 *
 * The `FridgeItem` type lives here temporarily and is imported by live code
 * (`ShoppingListScreen`, `AddToFridgeItemEditorModal`). Follow-up: move it to a
 * types module, then delete this screen and its route registration.
 *
 * Add To Fridge From Shopping Screen
 * Preview screen for moving selected shopping list items to fridge inventory
 * Matches the AddManualReviewScreen style exactly
 */

import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Modal,
  ScrollView as RNScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { BottomActionDock, getDockScrollPadding } from '@/components/ui/BottomActionDock';
import { Card } from '@/components/ui/Card';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { spacing, layout, textStyles } from '@/theme';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useInventoryLimitGate } from '@/features/subscription/useInventoryLimitGate';
import { useShoppingListStore, ShoppingListItem } from '@/store/useShoppingListStore';
import { holoToast } from '@/store/useHoloToastStore';
import { getProductIcon } from '@/utils/productIcons';
import {
  clearExpiryForItem,
  removeItemById,
  markExpiryRemoved,
  unmarkExpiryRemoved,
  shouldSkipExpiryEstimate,
} from '@/utils/previewExpiry';
import { resolveHoloId } from '@/lib/emoji/holoEmojiMap';
import { INVENTORY_CATEGORIES, ESSENTIALS_CATEGORY } from '@/config/constants';
import { getProductCategory } from '@/utils/productDetection';
import { classifyStorage, type StorageLocation } from '@/utils/storageClassifier';
import { ReviewItemRow } from '@/components/ui/ReviewItemRow';
import { AddToFridgeItemEditorModal } from './AddToFridgeItemEditorModal';
import { useProductTranslation } from '@/hooks/useProductTranslation';

const PICKER_ITEM_HEIGHT = 44;

// Bottom dock height constant
const DOCK_CONTENT_HEIGHT = Platform.OS === 'android' ? 56 : 36;

// Use gesture handler ScrollView on Android for better touch handling
const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;

// Month names for picker
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Generate days array (1-31)
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

// Default expiry days for common products
const DEFAULT_EXPIRY_DAYS: Record<string, number> = {
  'milk': 7, 'yogurt': 14, 'cottage cheese': 10, 'cheese': 21, 'butter': 90, 'eggs': 28,
  'cream': 10, 'sour cream': 14, 'chicken': 2, 'beef': 3, 'pork': 3, 'fish': 2, 'salmon': 2,
  'bacon': 7, 'sausage': 7, 'ham': 5, 'spinach': 7, 'lettuce': 10, 'broccoli': 7, 'carrots': 30,
  'tomatoes': 10, 'berries': 7, 'bananas': 7, 'apples': 30, 'oranges': 21, 'lemons': 30,
  'avocado': 5, 'cucumber': 7, 'peppers': 10, 'onions': 30, 'potatoes': 30, 'mushrooms': 7,
  'bread': 7, 'bagels': 5, 'croissant': 3, 'muffins': 5, 'juice': 10, 'default': 7,
};

const getDefaultExpiryDays = (productName: string): number => {
  const lowerName = productName.toLowerCase();
  for (const [key, days] of Object.entries(DEFAULT_EXPIRY_DAYS)) {
    if (lowerName === key || lowerName.includes(key)) return days;
  }
  if (lowerName.includes('milk') || lowerName.includes('dairy') || lowerName.includes('yogurt')) return 10;
  if (lowerName.includes('meat') || lowerName.includes('chicken') || lowerName.includes('beef') || lowerName.includes('pork')) return 3;
  if (lowerName.includes('fish') || lowerName.includes('seafood')) return 2;
  if (lowerName.includes('vegetable') || lowerName.includes('fruit')) return 7;
  return DEFAULT_EXPIRY_DAYS['default'];
};

const calculateExpiryDateString = (days: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().split('T')[0];
};

// Map shopping category to inventory category; infer from product name when unrecognized
const mapShoppingCategoryToInventoryCategory = (aisleCategory: string, productName?: string): string => {
  if (Object.values(INVENTORY_CATEGORIES).includes(aisleCategory as any)) {
    return aisleCategory;
  }
  if (productName) {
    return getProductCategory(productName).category;
  }
  return INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;
};

/** The shared storage rules, so the Shopping list and this screen place a product alike. */
const defaultShoppingLocation = (name: string, category: string, quantity?: number, unit?: string): StorageLocation =>
  classifyStorage({ name, category, quantity, unit }).location;

// Resolve the exact Holo emoji the shopping UI shows for a product, so the
// fridge/home page displays the identical icon instead of re-guessing it from a
// different (inventory) category and drifting to a different image.
const resolveShoppingEmoji = (name: string, aisleCategory: string | undefined): string => {
  const unicode = getProductIcon(name, aisleCategory || '');
  return resolveHoloId(unicode, name) ?? unicode;
};

// Extended item type with inventory fields
export interface FridgeItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  category: string;
  expirationDate: string | null;
  originalShoppingItemId: string;
  emoji: string;
  /** The user changed the location in the editor, so it is saved as their choice. */
  locationEdited?: boolean;
}

type RouteParams = {
  AddToFridgeFromShopping: {
    selectedItems: ShoppingListItem[];
  };
};

export const AddToFridgeFromShoppingScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, 'AddToFridgeFromShopping'>>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  
  // Get unit options based on user's measurement system (country setting)
  const { unitOptions, isImperial, formatWithUnit } = useMeasurementSystem();
  const { getTranslatedName } = useProductTranslation([]);
  
  const dockHeight = DOCK_CONTENT_HEIGHT + insets.bottom;

  const addItem = useInventoryStore((state) => state.addItem);
  const handleInventoryLimit = useInventoryLimitGate();
  const { deleteItem: deleteShoppingItem } = useShoppingListStore();

  // Initialize items from route params with inventory fields
  const [items, setItems] = useState<FridgeItem[]>(() => {
    // Household essentials (non-food) are never added to the fridge / home page.
    const selectedItems = (route.params?.selectedItems || []).filter(
      item => item.aisle_category !== ESSENTIALS_CATEGORY
    );
    return selectedItems.map(item => {
      const category = mapShoppingCategoryToInventoryCategory(item.aisle_category || '', item.name);
      const location = defaultShoppingLocation(item.name, category, item.quantity, item.unit || 'pcs');
      const defaultDays = getDefaultExpiryDays(item.name);
      return {
        id: `fridge_${item.id}`,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit || 'pcs',
        location,
        category,
        expirationDate: calculateExpiryDateString(defaultDays),
        originalShoppingItemId: item.id,
        // Lock in the icon shown on the shopping list (resolved from the shopping
        // aisle category) so it doesn't change once the item lands in the fridge.
        emoji: resolveShoppingEmoji(item.name, item.aisle_category),
      };
    });
  });
  
  const [isSaving, setIsSaving] = useState(false);
  const [editingItem, setEditingItem] = useState<FridgeItem | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  // Ids of products whose expiry the user explicitly removed on this screen.
  // Kept per-product and local so it never affects the global expiry setting.
  const [removedExpiryIds, setRemovedExpiryIds] = useState<Set<string>>(new Set());
  
  // Inline expiry date picker state
  const [showExpiryPicker, setShowExpiryPicker] = useState(false);
  const [expiryPickerItemId, setExpiryPickerItemId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState(1);
  const [selectedMonth, setSelectedMonth] = useState(0);
  
  const dayScrollRef = useRef<RNScrollView>(null);
  const monthScrollRef = useRef<RNScrollView>(null);
  // `ScrollView` here is a runtime alias (GH on Android), so the ref is untyped.
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<any>();

  const formatQuantity = useCallback((quantity: number, unit: string): string => {
    return formatWithUnit(quantity, unit);
  }, [formatWithUnit]);

  const formatExpiryDate = useCallback((dateString: string | null): string | null => {
    if (!dateString) return null;
    const date = new Date(dateString);
    const day = date.getDate();
    const month = date.getMonth();
    const monthKey = `common.months.${month}`;
    const monthName = t(monthKey, MONTHS[month]);
    return `${day} ${monthName}`;
  }, [t]);

  const handleRemoveItem = useCallback((itemId: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setItems(prev => removeItemById(prev, itemId));
  }, []);

  // Remove the expiry date for THIS product only (per-product, one-time). The
  // badge disappears and the product is saved with no expiry (no auto-estimate,
  // no expiring-soon alerts). Re-adding a date via the editor clears the mark.
  const handleRemoveExpiry = useCallback((itemId: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setItems(prev => clearExpiryForItem(prev, itemId));
    setRemovedExpiryIds(prev => markExpiryRemoved(prev, itemId));
  }, []);

  const handleEditItem = useCallback((item: FridgeItem) => {
    setEditingItem(item);
    setShowEditor(true);
  }, []);

  const handleSaveItemEdit = useCallback((updatedItem: FridgeItem) => {
    setItems(prev => prev.map(item => 
      item.id === updatedItem.id
        ? { ...updatedItem, locationEdited: item.locationEdited || updatedItem.location !== item.location }
        : item
    ));
    // Setting a date again through the editor un-removes the expiry.
    if (updatedItem.expirationDate) {
      setRemovedExpiryIds(prev => unmarkExpiryRemoved(prev, updatedItem.id));
    }
    setShowEditor(false);
    setEditingItem(null);
  }, []);

  const handleCloseEditor = useCallback(() => {
    setShowEditor(false);
    setEditingItem(null);
  }, []);

  // Handle opening inline expiry picker
  const handleOpenExpiryPicker = useCallback((item: FridgeItem) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    
    if (item.expirationDate) {
      const date = new Date(item.expirationDate);
      setSelectedDay(date.getDate());
      setSelectedMonth(date.getMonth());
    } else {
      const defaultDate = new Date();
      defaultDate.setDate(defaultDate.getDate() + 7);
      setSelectedDay(defaultDate.getDate());
      setSelectedMonth(defaultDate.getMonth());
    }
    
    setExpiryPickerItemId(item.id);
    setShowExpiryPicker(true);
    
    setTimeout(() => {
      const dayIndex = item.expirationDate 
        ? new Date(item.expirationDate).getDate() - 1 
        : new Date().getDate() + 6;
      const monthIndex = item.expirationDate 
        ? new Date(item.expirationDate).getMonth() 
        : new Date().getMonth();
      
      dayScrollRef.current?.scrollTo({ y: dayIndex * PICKER_ITEM_HEIGHT, animated: false });
      monthScrollRef.current?.scrollTo({ y: monthIndex * PICKER_ITEM_HEIGHT, animated: false });
    }, 100);
  }, []);

  const handleDayScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    const index = Math.round(y / PICKER_ITEM_HEIGHT);
    setSelectedDay(Math.max(1, Math.min(31, index + 1)));
  }, []);

  const handleMonthScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    const index = Math.round(y / PICKER_ITEM_HEIGHT);
    setSelectedMonth(Math.max(0, Math.min(11, index)));
  }, []);

  const handleConfirmExpiry = useCallback(() => {
    if (!expiryPickerItemId) return;
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    // Auto-determine year: use current year, or next year if the date has already passed
    const now = new Date();
    let year = now.getFullYear();
    const candidateDate = new Date(year, selectedMonth, selectedDay);
    if (candidateDate < now) {
      year = year + 1; // Use next year if the date has passed this year
    }
    const expiryDate = new Date(year, selectedMonth, selectedDay);
    setItems(prev => prev.map(item => 
      item.id === expiryPickerItemId 
        ? { ...item, expirationDate: expiryDate.toISOString().split('T')[0] }
        : item
    ));
    setRemovedExpiryIds(prev => unmarkExpiryRemoved(prev, expiryPickerItemId));
    setShowExpiryPicker(false);
    setExpiryPickerItemId(null);
  }, [expiryPickerItemId, selectedDay, selectedMonth]);

  const handleClearExpiry = useCallback(() => {
    if (!expiryPickerItemId) return;
    setItems(prev => prev.map(item => 
      item.id === expiryPickerItemId ? { ...item, expirationDate: null } : item
    ));
    setShowExpiryPicker(false);
    setExpiryPickerItemId(null);
  }, [expiryPickerItemId]);

  const handleCloseExpiryPicker = useCallback(() => {
    setShowExpiryPicker(false);
    setExpiryPickerItemId(null);
  }, []);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleSaveAll = useCallback(async () => {
    if (items.length === 0) {
      holoAlert(
        t('manualAdd.alerts.noItemsTitle', 'No Items'),
        t('manualAdd.alerts.noItemsMessage', 'Please add at least one item.')
      );
      return;
    }

    setIsSaving(true);
    const toastId = holoToast.loading(t('holoToast.inventory.adding', 'Holo is adding to your fridge'));

    try {
      // Add all items to inventory
      for (const item of items) {
        const skipExpiryEstimate = shouldSkipExpiryEstimate(
          removedExpiryIds,
          item.id,
          item.expirationDate,
        );
        await addItem({
          name: item.name,
          category: item.category,
          location: item.location,
          quantity: item.quantity,
          unit: item.unit,
          is_open: false,
          expiration_date: item.expirationDate,
          price_per_unit: null,
          emoji: item.emoji,
        }, {
          ...(skipExpiryEstimate ? { skipExpiryEstimate: true } : {}),
          source: 'shopping_list',
          locationSource: item.locationEdited ? 'user' : 'auto',
        });
        
        // Delete from shopping list
        await deleteShoppingItem(item.originalShoppingItemId);
      }

      holoToast.success(
        t('holoToast.inventory.added', { count: items.length, defaultValue: '{{count}} items added to your fridge' }),
        { id: toastId, title: t('holoToast.title.success', 'All set!') },
      );
      navigation.popTo('Main', { screen: 'Home' });
    } catch (error) {
      if (handleInventoryLimit(error, { toastId })) return;
      console.error('Error saving items:', error);
      holoToast.error(
        t('holoToast.inventory.failed', "Holo couldn't add to your fridge"),
        { id: toastId, title: t('holoToast.title.error', 'Oops') },
      );
    } finally {
      setIsSaving(false);
    }
  }, [items, addItem, deleteShoppingItem, navigation, t, handleInventoryLimit, removedExpiryIds]);

  const renderItem = useCallback((item: FridgeItem, index: number) => (
    <ReviewItemRow
      key={item.id}
      emoji={item.emoji || getProductIcon(item.name, item.category)}
      name={getTranslatedName(item.name)}
      emojiName={item.emoji ? undefined : item.name}
      quantityLabel={formatQuantity(item.quantity, item.unit)}
      location={item.location}
      expiryLabel={formatExpiryDate(item.expirationDate)}
      canSetExpiry={!removedExpiryIds.has(item.id)}
      setExpiryLabel={t('manualAdd.setExpiry', 'Set expiry')}
      removeExpiryAccessibilityLabel={t('common.removeExpiryDate', 'Remove expiry date')}
      showDivider={index < items.length - 1}
      onPress={() => handleEditItem(item)}
      onRemove={() => handleRemoveItem(item.id)}
      onPressExpiry={() => handleOpenExpiryPicker(item)}
      onRemoveExpiry={() => handleRemoveExpiry(item.id)}
    />
  ), [items, t, getTranslatedName, formatQuantity, formatExpiryDate, handleEditItem, handleRemoveItem, handleRemoveExpiry, handleOpenExpiryPicker, removedExpiryIds]);

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={handleBack} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {t('shopping.addToFridge.title', 'Add to Fridge')}
          </Text>
          <View style={styles.placeholder} />
        </View>

        {/* Item count */}
        <View style={styles.countContainer}>
          <Text style={[styles.countText, { color: colors.textSecondary }]}>
            {t('manualAdd.itemCount', '{{count}} items', { count: items.length })}
          </Text>
        </View>

        {/* Items List */}
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={[styles.listContainer, { paddingBottom: getDockScrollPadding(dockHeight) }]}
          showsVerticalScrollIndicator={false}
          {...scrollProps}
        >
          {items.length > 0 ? (
            <Card style={styles.listCard} padding={spacing.md}>
              {items.map((item, index) => renderItem(item, index))}
            </Card>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="basket-outline" size={48} color={colors.textSecondary} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {t('manualAdd.emptyTitle', 'No items selected')}
              </Text>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                {t('manualAdd.emptyText', 'Go back to add some items')}
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Bottom action dock */}
        <BottomActionDock height={dockHeight}>
          <View style={[styles.dockContent, { paddingBottom: insets.bottom }]}>
            <TouchableOpacity
              onPress={handleSaveAll}
              disabled={items.length === 0 || isSaving}
              activeOpacity={0.7}
              style={[
                styles.saveButton,
                { backgroundColor: colors.deepTurquoise },
                (items.length === 0 || isSaving) && styles.saveButtonDisabled,
              ]}
            >
              <Text style={[
                styles.saveButtonText,
                (items.length === 0 || isSaving) && styles.saveButtonTextDisabled,
              ]}>
                {items.length > 0 
                  ? t('manualAdd.addItems', 'Add {{count}} Items', { count: items.length })
                  : t('shopping.addToFridge.button', 'Add to Fridge')
                }
              </Text>
            </TouchableOpacity>
          </View>
        </BottomActionDock>

        <ScrollArrows {...arrowProps} />

        {/* Item Editor Modal */}
        <AddToFridgeItemEditorModal
          visible={showEditor}
          item={editingItem}
          onSave={handleSaveItemEdit}
          onClose={handleCloseEditor}
        />

        {/* Inline Expiry Date Picker Modal */}
        <Modal
          visible={showExpiryPicker}
          transparent={true}
          animationType="slide"
          onRequestClose={handleCloseExpiryPicker}
        >
          <TouchableOpacity
            style={styles.expiryPickerOverlay}
            activeOpacity={1}
            onPress={handleCloseExpiryPicker}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPress={() => {}}
              style={[styles.expiryPickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}
            >
              <View style={[styles.expiryPickerHeader, { borderBottomColor: colors.divider }]}>
                <TouchableOpacity onPress={handleClearExpiry} style={styles.expiryPickerButton}>
                  <Text style={[styles.expiryPickerButtonText, { color: colors.textSecondary }]}>
                    {t('inventory.datePicker.clear', 'Clear')}
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.expiryPickerTitle, { color: colors.text }]}>
                  {t('manualAdd.expiryDate', 'Expiry Date')}
                </Text>
                <TouchableOpacity onPress={handleConfirmExpiry} style={styles.expiryPickerButton}>
                  <Text style={[styles.expiryPickerButtonText, { color: colors.deepTurquoise }]}>
                    {t('inventory.datePicker.done', 'Done')}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.expiryPickerContent}>
                <View style={[styles.pickerSelectionBg, { backgroundColor: colors.deepTurquoise + '12' }]} pointerEvents="none" />

                <View style={styles.pickerColumn}>
                  <RNScrollView
                    ref={dayScrollRef}
                    showsVerticalScrollIndicator={false}
                    snapToInterval={PICKER_ITEM_HEIGHT}
                    decelerationRate="fast"
                    onMomentumScrollEnd={handleDayScroll}
                    onScrollEndDrag={handleDayScroll}
                    contentContainerStyle={styles.pickerScrollContent}
                    nestedScrollEnabled={true}
                  >
                    {DAYS.map((day) => (
                      <TouchableOpacity 
                        key={`day-${day}`} 
                        style={styles.pickerItem}
                        onPress={() => {
                          setSelectedDay(day);
                          dayScrollRef.current?.scrollTo({ y: (day - 1) * PICKER_ITEM_HEIGHT, animated: true });
                        }}
                        activeOpacity={0.7}
                      >
                        <Text style={[
                          styles.pickerItemText,
                          { color: selectedDay === day ? colors.deepTurquoise : colors.textSecondary },
                          selectedDay === day && styles.pickerItemTextSelected,
                        ]}>
                          {day}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </RNScrollView>
                </View>

                <View style={styles.pickerColumn}>
                  <RNScrollView
                    ref={monthScrollRef}
                    showsVerticalScrollIndicator={false}
                    snapToInterval={PICKER_ITEM_HEIGHT}
                    decelerationRate="fast"
                    onMomentumScrollEnd={handleMonthScroll}
                    onScrollEndDrag={handleMonthScroll}
                    contentContainerStyle={styles.pickerScrollContent}
                    nestedScrollEnabled={true}
                  >
                    {MONTHS.map((month, index) => (
                      <TouchableOpacity 
                        key={`month-${index}`} 
                        style={styles.pickerItem}
                        onPress={() => {
                          setSelectedMonth(index);
                          monthScrollRef.current?.scrollTo({ y: index * PICKER_ITEM_HEIGHT, animated: true });
                        }}
                        activeOpacity={0.7}
                      >
                        <Text style={[
                          styles.pickerItemText,
                          { color: selectedMonth === index ? colors.deepTurquoise : colors.textSecondary },
                          selectedMonth === index && styles.pickerItemTextSelected,
                        ]}>
                          {t(`common.months.${index}`, month)}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </RNScrollView>
                </View>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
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
  placeholder: {
    width: 40,
  },
  countContainer: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing.md,
  },
  countText: {
    ...textStyles.caption,
    fontSize: 13,
  },
  scrollView: {
    flex: 1,
  },
  listContainer: {
    paddingHorizontal: layout.screenPaddingLarge,
  },
  listCard: {
    borderRadius: 20,
  },
  // The row itself (icon tile, name, chips, chevron, remove "×") now lives in
  // the shared ReviewItemRow component, styles included.
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['2xl'] * 2,
  },
  emptyTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },
  // Bottom action dock styles (the container itself lives in BottomActionDock)
  dockContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 14,
    paddingHorizontal: 20,
  },
  saveButton: {
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 14,
    minWidth: 110,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#3ECFB2',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: Platform.OS === 'android' ? 0 : 0.35,
    shadowRadius: 10,
    elevation: Platform.OS === 'android' ? 0 : 6,
  },
  saveButtonDisabled: {
    opacity: 0.4,
    shadowOpacity: 0,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.2,
    ...(Platform.OS === 'android' ? { textDecorationLine: 'none' as const } : {}),
  },
  saveButtonTextDisabled: {
    opacity: 0.6,
  },
  expiryPickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  expiryPickerContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
  },
  expiryPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  expiryPickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  expiryPickerButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  expiryPickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  expiryPickerContent: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    height: PICKER_ITEM_HEIGHT * 3,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    position: 'relative',
  },
  pickerSelectionBg: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: PICKER_ITEM_HEIGHT,
    height: PICKER_ITEM_HEIGHT,
    borderRadius: 10,
  },
  pickerColumn: {
    flex: 1,
    height: PICKER_ITEM_HEIGHT * 3,
    overflow: 'hidden',
  },
  pickerScrollContent: {
    paddingVertical: PICKER_ITEM_HEIGHT,
  },
  pickerItem: {
    height: PICKER_ITEM_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerItemText: {
    fontSize: 16,
    fontWeight: '400',
    opacity: 0.5,
  },
  pickerItemTextSelected: {
    fontWeight: '600',
    fontSize: 18,
    opacity: 1,
  },
});
