/**
 * Add Shopping Manual Review Screen
 * Step 2 of the multi-select manual add flow for shopping list
 * Simplified preview showing product name, emoji, and editable amount
 */

import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Keyboard,
} from 'react-native';
import type { ScrollView } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import { holoAlert } from '@/store/useHoloPromptStore';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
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
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { holoToast } from '@/store/useHoloToastStore';
import { getProductIcon } from '@/utils/productIcons';
import { productDisplayName } from '@/services/productSearchService';
import type { SelectedShoppingProduct } from './AddShoppingManualSelectScreen';
import { HoloEmoji } from '@/components/ui/HoloEmoji';

// Bottom dock height constant — tall enough to fully fit the primary button.
const DOCK_CONTENT_HEIGHT = Platform.OS === 'android' ? 92 : 84;

// Fallback for the keyboard animation length when the platform does not report
// one (Android never does).
const KEYBOARD_FALLBACK_DURATION = 250;

// Show whole numbers plainly and trim trailing zeros from decimals (e.g. 1.50 -> 1.5).
const formatQuantity = (qty: number): string => {
  if (!Number.isFinite(qty)) return '0';
  if (qty % 1 === 0) return String(qty);
  return qty.toFixed(2).replace(/\.?0+$/, '');
};

// Unit translation keys
const UNIT_TRANSLATION_KEYS: Record<string, string> = {
  'pcs': 'inventory.units.pcs',
  'kg': 'inventory.units.kg',
  'g': 'inventory.units.g',
  'ml': 'inventory.units.ml',
  'L': 'inventory.units.L',
  'lb': 'inventory.units.lb',
  'oz': 'inventory.units.oz',
  'fl oz': 'inventory.units.floz',
};

type RouteParams = {
  AddShoppingManualReview: {
    selectedProducts: SelectedShoppingProduct[];
  };
};

export const AddShoppingManualReviewScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, 'AddShoppingManualReview'>>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  
  // On Android ensure bottom padding so the button is easy to tap (above nav/gesture area)
  const bottomInset = Platform.OS === 'android'
    ? Math.max(insets.bottom, 24)
    : insets.bottom;
  const dockHeight = DOCK_CONTENT_HEIGHT + bottomInset;
  
  // Get unit options based on user's measurement system (country setting)
  const { unitOptions } = useMeasurementSystem();

  const { addItems: addShoppingItems, createList, currentListId, setCurrentList, fetchListItems } = useShoppingListStore();
  const { user } = useAuthStore();
  const handleShoppingLimit = useShoppingLimitGate();

  // Initialize items from route params.
  // Default to 'pcs' (vnt.) so a unit is pre-selected; users can still change it.
  const [items, setItems] = useState<SelectedShoppingProduct[]>(
    (route.params?.selectedProducts || []).map((product) => ({
      ...product,
      unit: product.unit || 'pcs',
    }))
  );
  const [isSaving, setIsSaving] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>('');
  // Quantity the row had before editing started, shown as the placeholder in the
  // keyboard bar the same way the row itself shows it.
  const [editingPlaceholder, setEditingPlaceholder] = useState<string>('');
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  /**
   * A quantity field raises the number pad, and the number pad brings the ✓ bar
   * that closes it. The dock is anchored to the bottom of a window Android
   * resizes around the keyboard, so left alone the "Add to List" button rides up
   * and parks on top of that bar — two confirm controls stacked mid-screen. It
   * slides out of the way instead, and the ✓ is the only confirm on screen while
   * the keyboard is up.
   *
   * TODO: the same listener-plus-slide pair belongs in a shared
   * `useKeyboardHiddenDock` hook alongside `useKeyboardVisible`, so this screen,
   * the tab bar and any future dock stop each carrying their own copy.
   */
  const [isKeyboardVisible, setKeyboardVisible] = useState(false);
  const dockTranslateY = useSharedValue(0);

  useEffect(() => {
    // iOS reports the coming keyboard before it moves, so the dock can travel
    // with it; Android only reports it once it has arrived.
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const slide = (hidden: boolean, duration?: number) => {
      setKeyboardVisible(hidden);
      dockTranslateY.value = withTiming(hidden ? dockHeight + DOCK_CONTENT_HEIGHT : 0, {
        // The keyboard's own duration on iOS, so the two move as one.
        duration: duration || KEYBOARD_FALLBACK_DURATION,
        easing: Easing.inOut(Easing.ease),
      });
    };

    const show = Keyboard.addListener(showEvent, (event) => slide(true, event?.duration));
    const hide = Keyboard.addListener(hideEvent, (event) => slide(false, event?.duration));

    return () => {
      show.remove();
      hide.remove();
    };
  }, [dockHeight, dockTranslateY]);

  const dockAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dockTranslateY.value }],
  }));

  const translateUnit = useCallback((unit: string): string => {
    const translationKey = UNIT_TRANSLATION_KEYS[unit];
    if (translationKey) {
      return t(translationKey, { defaultValue: unit });
    }
    return unit;
  }, [t]);

  const handleRemoveItem = useCallback((itemId: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setItems(prev => prev.filter(item => item.id !== itemId));
  }, []);

  const handleUpdateQuantity = useCallback((itemId: string, newQuantity: string) => {
    // Allow typing decimal numbers with both . and , as separators
    // Only update if it's a valid number pattern (allows intermediate states like "5." or "5,")
    setEditingText(newQuantity);
  }, []);

  const handleFinishEditing = useCallback((itemId: string) => {
    // Parse the final value, supporting both . and , as decimal separators
    const normalizedValue = editingText.replace(',', '.');
    const qty = parseFloat(normalizedValue);
    
    // Only update if user entered a valid number > 0, otherwise keep the previous value
    if (!isNaN(qty) && qty > 0) {
      setItems(prev => prev.map(item => 
        item.id === itemId ? { ...item, quantity: qty } : item
      ));
    }
    setEditingItemId(null);
    setEditingText('');
  }, [editingText]);

  const handleStartEditing = useCallback((itemId: string, currentQuantity: number) => {
    setEditingItemId(itemId);
    // Start with empty field so user can type fresh
    setEditingText('');
    setEditingPlaceholder(formatQuantity(currentQuantity));
  }, []);

  const handleUpdateUnit = useCallback((itemId: string, newUnit: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setItems(prev => prev.map(item => 
      item.id === itemId ? { ...item, unit: newUnit } : item
    ));
  }, []);

  const handleIncrementQuantity = useCallback((itemId: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setItems(prev => prev.map(item => 
      item.id === itemId ? { ...item, quantity: item.quantity + 1 } : item
    ));
  }, []);

  const handleDecrementQuantity = useCallback((itemId: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setItems(prev => prev.map(item => 
      item.id === itemId && item.quantity > 1 
        ? { ...item, quantity: item.quantity - 1 } 
        : item
    ));
  }, []);

  const handleAddMore = useCallback(() => {
    // Go back to select screen, preserving current selections
    navigation.navigate('AddShoppingManualSelect', {
      existingSelections: items,
    });
  }, [navigation, items]);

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
    const toastId = holoToast.loading(t('holoToast.shopping.adding', 'Holo is adding to your shopping list'));

    try {
      // Ensure we have a list to add to
      let listId = currentListId;
      if (!listId) {
        const userId = user?.id;
        listId = await createList('Shopping List', userId);
        if (listId) {
          setCurrentList(listId);
        }
      }

      if (!listId) {
        holoToast.error(t('shopping.alerts.createListFailed'), { id: toastId, title: t('holoToast.title.error', 'Oops') });
        setIsSaving(false);
        return;
      }

      // Add all items in a single batch (one insert + one store update) so a long
      // list saves fast without per-item network calls or re-renders.
      await addShoppingItems(
        listId as string,
        items.map((item) => ({
          name: item.customName || item.defaultName,
          quantity: item.quantity,
          unit: item.unit,
          aisle_category: item.aisle_category,
          is_checked: false,
        })),
      );

      // Show Holo success toast (non-blocking) and head to the list immediately.
      holoToast.success(
        t('holoToast.shopping.added', { count: items.length, defaultValue: '{{count}} items added to your shopping list' }),
        { id: toastId, title: t('holoToast.title.success', 'All set!') },
      );
      navigation.popTo('Main', { screen: 'ShoppingList' });

      // Refresh the list in the background; the list screen also refetches on focus.
      fetchListItems(listId).catch(() => {});
    } catch (error) {
      if (handleShoppingLimit(error, {
        toastId,
        returnRoute: 'AddShoppingManualReview',
        returnParams: { selectedProducts: items },
      })) return;
      console.error('Error saving items:', error);
      holoToast.error(
        t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"),
        { id: toastId, title: t('holoToast.title.error', 'Oops') },
      );
    } finally {
      setIsSaving(false);
    }
  }, [items, addShoppingItems, createList, currentListId, setCurrentList, fetchListItems, navigation, t, user, handleShoppingLimit]);

  const renderItem = useCallback((item: SelectedShoppingProduct, index: number) => {
    const productIcon = item.customEmoji || getProductIcon(item.customName || item.defaultName, item.defaultCategory);
    const displayName = item.customName || productDisplayName(item, t);
    const isEditing = editingItemId === item.id;

    return (
      <View
        key={item.id}
        style={[
          styles.itemRow,
          index < items.length - 1 && {
            borderBottomWidth: 1,
            borderBottomColor: colors.divider,
          },
        ]}
      >
        {/* Main content */}
        <View style={styles.itemContent}>
          {/* Top row: Emoji + Name + Remove button */}
          <View style={styles.itemTopRow}>
            <View
              style={[
                styles.itemIconContainer,
                {
                  backgroundColor: isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.08)',
                  borderColor: colors.divider,
                },
              ]}
            >
              <HoloEmoji emoji={productIcon} name={item.customName || item.defaultName} size={36} />
            </View>
            <FitText style={[styles.itemName, { color: colors.text }]} numberOfLines={2}>
              {displayName}
            </FitText>
            <TouchableOpacity
              style={styles.removeButton}
              onPress={() => handleRemoveItem(item.id)}
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Bottom row: Quantity controls + Unit selector */}
          <View style={styles.itemBottomRow}>
            {/* Quantity controls */}
            <View style={styles.quantityControls}>
              <TouchableOpacity
                style={[styles.quantityButton, { backgroundColor: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.1)' }]}
                onPress={() => handleDecrementQuantity(item.id)}
                disabled={item.quantity <= 1}
              >
                <Ionicons name="remove" size={14} color={item.quantity <= 1 ? colors.divider : colors.text} />
              </TouchableOpacity>
              
              <TouchableOpacity
                onPress={() => handleStartEditing(item.id, item.quantity)}
                style={styles.quantityDisplay}
              >
                {isEditing ? (
                  <TextInput
                    style={[styles.quantityInput, { color: colors.text }]}
                    value={editingText}
                    onChangeText={(text) => handleUpdateQuantity(item.id, text)}
                    keyboardType="decimal-pad"
                    autoFocus
                    selectTextOnFocus
                    onBlur={() => handleFinishEditing(item.id)}
                    placeholder={formatQuantity(item.quantity)}
                    placeholderTextColor={colors.textTertiary}
                  />
                ) : (
                  <Text style={[styles.quantityText, { color: colors.text }]} numberOfLines={1}>
                    {formatQuantity(item.quantity)}
                  </Text>
                )}
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.quantityButton, { backgroundColor: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.1)' }]}
                onPress={() => handleIncrementQuantity(item.id)}
              >
                <Ionicons name="add" size={14} color={colors.text} />
              </TouchableOpacity>
            </View>

            {/* Unit selector */}
            <View style={styles.unitSelector}>
              {unitOptions.map((unit) => (
                <TouchableOpacity
                  key={unit}
                  style={[
                    styles.unitChip,
                    {
                      backgroundColor: item.unit === unit ? colors.deepTurquoise : 'transparent',
                      borderColor: item.unit === unit ? colors.deepTurquoise : colors.divider,
                    },
                  ]}
                  onPress={() => handleUpdateUnit(item.id, unit)}
                >
                  <Text
                    style={[
                      styles.unitChipText,
                      { color: item.unit === unit ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    {translateUnit(unit)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </View>
    );
  }, [items, colors, isLight, t, editingItemId, editingText, handleRemoveItem, handleUpdateQuantity, handleUpdateUnit, handleIncrementQuantity, handleDecrementQuantity, translateUnit, handleStartEditing, handleFinishEditing, unitOptions]);

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.keyboardAvoid}>
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={handleBack} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              {t('shoppingList.reviewItems', 'Review Items')}
            </Text>
            <TouchableOpacity onPress={handleAddMore} style={styles.addMoreButton}>
              <Ionicons name="add" size={24} color={colors.deepTurquoise} />
            </TouchableOpacity>
          </View>

          {/* Item count */}
          <View style={styles.countContainer}>
            <Text style={[styles.countText, { color: colors.textSecondary }]}>
              {t('manualAdd.itemCount', '{{count}} items', { count: items.length })}
            </Text>
          </View>

          {/* Items List */}
          <KeyboardAwareScrollView
            ref={scrollRef}
            style={styles.scrollView}
            contentContainerStyle={[styles.listContainer, { paddingBottom: getDockScrollPadding(dockHeight) }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            {...scrollProps}
          >
            {items.length > 0 ? (
              <Card style={styles.listCard} padding={spacing.md}>
                {items.map((item, index) => renderItem(item, index))}
              </Card>
            ) : (
              <View style={styles.emptyState}>
                <Ionicons name="cart-outline" size={48} color={colors.textSecondary} />
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  {t('manualAdd.emptyTitle', 'No items selected')}
                </Text>
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  {t('manualAdd.emptyText', 'Go back to add some items')}
                </Text>
              </View>
            )}
          </KeyboardAwareScrollView>

          {/* Bottom action dock — transparent, button anchored to the bottom.
              Android resizes the whole window around the keyboard, so the dock
              leaves the tree outright there rather than sliding within a viewport
              that has already moved; iOS rides the keyboard's own curve out. */}
          {!(Platform.OS === 'android' && isKeyboardVisible) && (
          <BottomActionDock height={dockHeight} pointerEvents="box-none" style={dockAnimatedStyle}>
            {/* Button container — SafeAreaView already insets the bottom, so keep a small gap only */}
            <View style={[styles.dockContent, { paddingBottom: spacing.sm }]}>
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
                    ? `${t('shoppingList.addToList', 'Add to List')} (${items.length})`
                    : t('shoppingList.addToList', 'Add to List')
                  }
                </Text>
              </TouchableOpacity>
            </View>
          </BottomActionDock>
          )}

          <ScrollArrows {...arrowProps} />
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardAvoid: {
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
  addMoreButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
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
  itemRow: {
    paddingVertical: spacing.md,
  },
  itemContent: {
    flex: 1,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  itemBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 52, // Align with text (44px icon + 8px margin)
    gap: spacing.md,
  },
  itemIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  itemEmoji: {
    fontSize: 22,
  },
  itemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
    marginRight: spacing.sm,
  },
  quantityControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  quantityButton: {
    width: 24,
    height: 20,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quantityDisplay: {
    minWidth: 46,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 6,
    paddingHorizontal: 4,
  },
  quantityText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  quantityInput: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    minWidth: 46,
    paddingHorizontal: 4,
    paddingVertical: 0,
  },
  unitSelector: {
    flexDirection: 'row',
    gap: 2,
  },
  unitChip: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  unitChipText: {
    ...textStyles.caption,
    fontSize: 10,
    fontWeight: '500',
  },
  removeButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  },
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
    justifyContent: 'flex-end',
    paddingTop: spacing.sm,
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
});
