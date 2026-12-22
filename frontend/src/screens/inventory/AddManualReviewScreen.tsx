/**
 * Add Manual Review Screen
 * Step 2 of the multi-select manual add flow
 * Shows selected items in a scan-like preview list with edit capabilities
 */

import React, { useState, useCallback, useMemo, useRef } from 'react';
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
import { StaggeredItem } from '@/components/animations/StaggeredItem';
import { PressableScale } from '@/components/animations/PressableScale';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { useTheme } from '@/hooks/useTheme';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { spacing, layout, textStyles } from '@/theme';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useJustAddedStore, type JustAddedItem } from '@/store/useJustAddedStore';
import { useInventoryLimitGate } from '@/features/subscription/useInventoryLimitGate';
import { holoToast } from '@/store/useHoloToastStore';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { productDisplayName } from '@/services/productSearchService';
import {
  clearExpiryForItem,
  removeItemById,
  markExpiryRemoved,
  unmarkExpiryRemoved,
  shouldSkipExpiryEstimate,
} from '@/utils/previewExpiry';
import { getPackageEstimate } from '@/data/manualAddSuggestions';
import type { SelectedProduct } from './AddManualSelectScreen';
import { AddManualItemEditorModal } from './AddManualItemEditorModal';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { ExpiryRemovableBadge } from '@/components/ui/ExpiryRemovableBadge';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { TourAnchor } from '@/features/tour';

const PICKER_ITEM_HEIGHT = 44;

// Bottom dock height constant
const DOCK_CONTENT_HEIGHT = Platform.OS === 'android' ? 56 : 36;

// Use gesture handler ScrollView on Android for better touch handling
const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;

// Location translation keys
const LOCATION_TRANSLATION_KEYS: Record<string, string> = {
  'fridge': 'inventory.locations.fridge',
  'freezer': 'inventory.locations.freezer',
  'pantry': 'inventory.locations.pantry',
  'longTerm': 'inventory.locations.longTerm',
};

// Get location emoji
const getLocationEmoji = (location: string | undefined): string => {
  switch (location) {
    case 'freezer': return '❄️';
    case 'pantry': return '🗄️';
    case 'longTerm': return '📦';
    default: return '🧊';
  }
};

// Month names for picker
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Generate days array (1-31)
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

type RouteParams = {
  AddManualReview: {
    selectedProducts: SelectedProduct[];
  };
};

export const AddManualReviewScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, 'AddManualReview'>>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  
  // Get unit options based on user's measurement system (country setting)
  const { unitOptions, isImperial, formatWithUnit } = useMeasurementSystem();
  
  // Calculate dock height with safe area
  const dockHeight = DOCK_CONTENT_HEIGHT + insets.bottom;

  const addItem = useInventoryStore((state) => state.addItem);
  const handleInventoryLimit = useInventoryLimitGate();

  // Initialize items from route params
  const [items, setItems] = useState<SelectedProduct[]>(
    route.params?.selectedProducts || []
  );
  const [isSaving, setIsSaving] = useState(false);
  const [showHoloLoading, setShowHoloLoading] = useState(false);
  const [editingItem, setEditingItem] = useState<SelectedProduct | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  // Ids of products whose expiry the user explicitly removed on this screen.
  // Kept per-product and local so it never affects the global expiry setting.
  const [removedExpiryIds, setRemovedExpiryIds] = useState<Set<string>>(new Set());
  
  // Inline expiry date picker state
  const [showExpiryPicker, setShowExpiryPicker] = useState(false);
  const [expiryPickerItemId, setExpiryPickerItemId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState(1);
  const [selectedMonth, setSelectedMonth] = useState(0);
  
  // Refs for scroll pickers
  const dayScrollRef = useRef<RNScrollView>(null);
  const monthScrollRef = useRef<RNScrollView>(null);

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<any>();

  const formatQuantity = useCallback((quantity: number, unit: string): string => {
    return formatWithUnit(quantity, unit);
  }, [formatWithUnit]);

  const formatLocation = useCallback((location: string | undefined): string => {
    const loc = location || 'fridge';
    const translationKey = LOCATION_TRANSLATION_KEYS[loc];
    if (translationKey) {
      // Remove hyphen-newline patterns for cleaner display
      return t(translationKey, loc).replace(/-\n/g, '').replace(/\n/g, ' ');
    }
    return loc;
  }, [t]);

  // Format expiry date for display (day + month only)
  const formatExpiryDate = useCallback((dateString: string | null): string | null => {
    if (!dateString) return null;
    const date = new Date(dateString);
    const day = date.getDate();
    const month = date.getMonth();
    const monthKey = `common.months.${month}`;
    const monthName = t(monthKey, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month]);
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

  const handleEditItem = useCallback((item: SelectedProduct) => {
    setEditingItem(item);
    setShowEditor(true);
  }, []);

  const handleSaveItemEdit = useCallback((updatedItem: SelectedProduct) => {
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
  const handleOpenExpiryPicker = useCallback((item: SelectedProduct) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    
    // Set initial values based on existing expiry date or default to 7 days from now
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
    
    // Scroll to selected values after modal opens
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

  // Handle day scroll
  const handleDayScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    const index = Math.round(y / PICKER_ITEM_HEIGHT);
    const day = Math.max(1, Math.min(31, index + 1));
    setSelectedDay(day);
  }, []);

  // Handle month scroll
  const handleMonthScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    const index = Math.round(y / PICKER_ITEM_HEIGHT);
    const month = Math.max(0, Math.min(11, index));
    setSelectedMonth(month);
  }, []);

  // Handle confirming expiry date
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
      year = year + 1;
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

  // Handle clearing expiry date
  const handleClearExpiry = useCallback(() => {
    if (!expiryPickerItemId) return;
    
    setItems(prev => prev.map(item => 
      item.id === expiryPickerItemId 
        ? { ...item, expirationDate: null }
        : item
    ));
    
    setShowExpiryPicker(false);
    setExpiryPickerItemId(null);
  }, [expiryPickerItemId]);

  // Handle closing expiry picker
  const handleCloseExpiryPicker = useCallback(() => {
    setShowExpiryPicker(false);
    setExpiryPickerItemId(null);
  }, []);

  const handleAddMore = useCallback(() => {
    // Go back to select screen, preserving current selections
    navigation.navigate('AddManualSelect', {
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
    setShowHoloLoading(true);

    // Track when loading started for minimum display time
    const loadingStartTime = Date.now();
    const MINIMUM_LOADING_TIME = 2500; // 2.5 seconds minimum to show Holo animation

    try {
      // Add all items to inventory
      const added: JustAddedItem[] = [];
      for (const item of items) {
        const skipExpiryEstimate = shouldSkipExpiryEstimate(
          removedExpiryIds,
          item.id,
          item.expirationDate,
        );
        // Nutrition per 100g: database search results carry it directly;
        // curated quick-add products (no nutrition of their own) are looked
        // up by the store after the save, by the shared server rules.
        const nutrition = item.kcalPer100g != null
          ? { kcal: item.kcalPer100g, protein: item.proteinPer100g ?? null, fat: item.fatPer100g ?? null, carbs: item.carbsPer100g ?? null }
          : null;
        const result = await addItem({
          name: item.customName || item.defaultName,
          category: item.category,
          location: item.location,
          quantity: item.quantity,
          unit: item.unit,
          is_open: false,
          expiration_date: item.expirationDate,
          price_per_unit: null,
          // Persist the emoji through the single resolver so the Home page shows
          // the exact same icon as the select/review screens (never re-guesses).
          emoji: resolveProductEmoji(
            item.customName || item.defaultName,
            item.category,
            item.customEmoji || item.emoji,
          ),
          calories_per_100g: nutrition?.kcal ?? null,
          protein_per_100g: nutrition?.protein ?? null,
          fat_per_100g: nutrition?.fat ?? null,
          carbs_per_100g: nutrition?.carbs ?? null,
          nutrition_source: nutrition ? 'database' : null,
        }, { ...(skipExpiryEstimate ? { skipExpiryEstimate: true } : {}), locationSource: item.locationEdited ? 'user' : 'auto' });
        if (result?.justAdded) added.push(result.justAdded);
      }

      // Keep the Holo loading screen up for a minimum window so the "Holo is
      // adding to your fridge" animation is visible and the newly-inserted rows
      // have settled before we navigate away and Home reads them.
      const elapsedTime = Date.now() - loadingStartTime;
      const remainingTime = Math.max(0, MINIMUM_LOADING_TIME - elapsedTime);
      await new Promise((resolve) => setTimeout(resolve, remainingTime));

      // Hide loading, then head home where the premium confirmation card +
      // "+1" section highlights guide the user to what was just added.
      setShowHoloLoading(false);
      useJustAddedStore.getState().confirm(added);
      navigation.popTo('Main');
    } catch (error) {
      setShowHoloLoading(false);
      if (handleInventoryLimit(error)) return;
      console.error('Error saving items:', error);
      holoToast.error(
        t('holoToast.inventory.failed', "Holo couldn't add to your fridge"),
        { title: t('holoToast.title.error', 'Oops') },
      );
    } finally {
      setIsSaving(false);
    }
  }, [items, addItem, navigation, t, handleInventoryLimit, removedExpiryIds]);

  const renderItem = useCallback((item: SelectedProduct, index: number) => {
    // Resolve through the single source of truth (same as the selection grid
    // and Home) so the icon stays consistent across select → review → Home.
    const productIcon = resolveProductEmoji(
      item.customName || item.defaultName,
      item.category,
      item.customEmoji || item.emoji,
    );
    // Same resolution as the selection grid, so a catalog product that read
    // "Praz" when it was picked does not read "Leek" one screen later.
    const displayName = item.customName || productDisplayName(item, t);
    // For package-type products (sold by weight/volume) show roughly how much
    // is in one pack next to the "1 pcs" quantity.
    const packageEstimate = item.unit === 'pcs' ? getPackageEstimate(item) : null;

    return (
      <StaggeredItem
        key={item.id}
        index={index}
        style={[
          styles.itemRow,
          index < items.length - 1 && {
            borderBottomWidth: 1,
            borderBottomColor: colors.divider,
          },
        ]}
      >
        <PressableScale
          style={styles.itemContent}
          onPress={() => handleEditItem(item)}
        >
          {/* Emoji */}
          <View
            style={[
              styles.itemIconContainer,
              {
                backgroundColor: isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.08)',
                borderColor: colors.divider,
              },
            ]}
          >
            <HoloEmoji emoji={productIcon} name={item.defaultName} size={36} />
          </View>

          {/* Content */}
          <View style={styles.itemDetails}>
            <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
              {displayName}
            </Text>
            
            {/* Tags */}
            <View style={styles.tagsRow}>
              {/* Quantity */}
              <View style={[styles.tag, { backgroundColor: colors.deepTurquoise + '15' }]}>
                <Text style={[styles.tagText, { color: colors.deepTurquoise }]}>
                  {formatQuantity(item.quantity, item.unit)}
                </Text>
              </View>

              {/* Estimated amount per package (e.g. "≈ 500 g") */}
              {packageEstimate && (
                <View style={[styles.tag, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.08)' }]}>
                  <Text style={[styles.tagText, { color: colors.textSecondary }]}>
                    ≈ {formatQuantity(packageEstimate.amount, packageEstimate.unit)}
                  </Text>
                </View>
              )}

              {/* Location */}
              <View style={[styles.tag, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.08)' }]}>
                <HoloEmoji emoji={getLocationEmoji(item.location)} size={18} />
                <Text style={[styles.tagText, { color: colors.textSecondary }]}>
                  {formatLocation(item.location)}
                </Text>
              </View>

              {/* Expiry Date - Tappable to open inline picker, with a small
                  remove "×" attached to the badge that clears the expiry for
                  THIS product only. */}
              {item.expirationDate ? (
                <ExpiryRemovableBadge
                  label={formatExpiryDate(item.expirationDate) ?? ''}
                  onPress={() => handleOpenExpiryPicker(item)}
                  onRemove={() => handleRemoveExpiry(item.id)}
                  removeAccessibilityLabel={t('common.removeExpiryDate', 'Remove expiry date')}
                />
              ) : removedExpiryIds.has(item.id) ? null : (
                <TouchableOpacity 
                  onPress={(e) => {
                    e.stopPropagation();
                    handleOpenExpiryPicker(item);
                  }}
                  style={[styles.tag, styles.expiryTag, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.08)' }]}
                  activeOpacity={0.7}
                >
                  <Ionicons name="calendar-outline" size={10} color={colors.textSecondary} />
                  <Text style={[styles.tagText, { color: colors.textSecondary }]}>
                    {t('manualAdd.setExpiry', 'Set expiry')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Edit indicator */}
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </PressableScale>

        {/* Remove button */}
        <PressableScale
          style={styles.removeButton}
          onPress={() => handleRemoveItem(item.id)}
        >
          <Ionicons name="close" size={18} color={colors.textSecondary} />
        </PressableScale>
      </StaggeredItem>
    );
  }, [items, colors, isLight, t, formatQuantity, formatLocation, formatExpiryDate, handleEditItem, handleRemoveItem, handleRemoveExpiry, handleOpenExpiryPicker, removedExpiryIds]);

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={handleBack} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {t('manualAdd.reviewTitle', 'Review Items')}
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
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={[styles.listContainer, { paddingBottom: getDockScrollPadding(dockHeight, insets.bottom) }]}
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
        <BottomActionDock height={dockHeight} bottom={insets.bottom}>
          {/* Button container */}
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
              <TourAnchor id="bridge.addManual.save" />
              <Text style={[
                styles.saveButtonText,
                (items.length === 0 || isSaving) && styles.saveButtonTextDisabled,
              ]}>
                {items.length > 0 
                  ? `${t('manualAdd.addItems', 'Add {{count}} Items', { count: items.length })}`
                  : t('manualAdd.addItems', 'Add Items')
                }
              </Text>
            </TouchableOpacity>
          </View>
        </BottomActionDock>

        <ScrollArrows {...arrowProps} />

        {/* Item Editor Modal */}
        <AddManualItemEditorModal
          visible={showEditor}
          item={editingItem}
          onSave={handleSaveItemEdit}
          onClose={handleCloseEditor}
        />

        {/* Holo Loading Screen — "Holo is adding to your fridge" */}
        <HoloScanLoadingOverlay
          visible={showHoloLoading}
          mainText={t('holoToast.inventory.adding', 'Holo is adding to your fridge')}
          hintText={t('manualAdd.loading.hint', 'This may take a moment')}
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
              {/* Header */}
              <View style={[styles.expiryPickerHeader, { borderBottomColor: colors.divider }]}>
                <TouchableOpacity
                  onPress={handleClearExpiry}
                  style={styles.expiryPickerButton}
                >
                  <Text style={[styles.expiryPickerButtonText, { color: colors.textSecondary }]}>
                    {t('inventory.datePicker.clear', 'Clear')}
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.expiryPickerTitle, { color: colors.text }]}>
                  {t('manualAdd.expiryDate', 'Expiry Date')}
                </Text>
                <TouchableOpacity
                  onPress={handleConfirmExpiry}
                  style={styles.expiryPickerButton}
                >
                  <Text style={[styles.expiryPickerButtonText, { color: colors.deepTurquoise }]}>
                    {t('inventory.datePicker.done', 'Done')}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Picker Content */}
              <View style={styles.expiryPickerContent}>
                {/* Selection Indicator Background */}
                <View 
                  style={[
                    styles.pickerSelectionBg, 
                    { backgroundColor: colors.deepTurquoise + '12' }
                  ]} 
                  pointerEvents="none" 
                />

                {/* Day Picker */}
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
                        <Text
                          style={[
                            styles.pickerItemText,
                            { color: selectedDay === day ? colors.deepTurquoise : colors.textSecondary },
                            selectedDay === day && styles.pickerItemTextSelected,
                          ]}
                        >
                          {day}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </RNScrollView>
                </View>

                {/* Month Picker */}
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
                        <Text
                          style={[
                            styles.pickerItemText,
                            { color: selectedMonth === index ? colors.deepTurquoise : colors.textSecondary },
                            selectedMonth === index && styles.pickerItemTextSelected,
                          ]}
                        >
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
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  itemContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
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
  itemDetails: {
    flex: 1,
  },
  itemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 3,
  },
  tagText: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '500',
  },
  locationEmoji: {
    fontSize: 10,
  },
  removeButton: {
    width: 32,
    height: 32,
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
  // Expiry tag style (grey "Set expiry" chip; the red date badge with remove
  // "×" is the shared ExpiryRemovableBadge component).
  expiryTag: {
    borderWidth: 1,
    borderColor: 'transparent',
  },
  // Inline Expiry Picker Styles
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
