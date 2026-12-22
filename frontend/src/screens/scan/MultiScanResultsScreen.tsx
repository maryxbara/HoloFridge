/**
 * Multi-Scan Results Screen
 * Displays detected products from multi-product scanning with the same UI style as ReceiptItemsModal
 * Based on Multi-Product Scanning Backend Schema
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { StaggeredItem } from '@/components/animations/StaggeredItem';
import { PressableScale } from '@/components/animations/PressableScale';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { spacing, layout, textStyles } from '@/theme';
import { useScanStore, AddItemDraft } from '@/store/useScanStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useJustAddedStore, type JustAddedItem } from '@/store/useJustAddedStore';
import { useInventoryLimitGate } from '@/features/subscription/useInventoryLimitGate';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { holoToast } from '@/store/useHoloToastStore';
import { requestStoreReview } from '@/store/useFeedbackStore';
import { useAuthStore } from '@/store/useAuthStore';
import { getProductIcon } from '@/utils/productIcons';
import { ExpiryRemovableBadge } from '@/components/ui/ExpiryRemovableBadge';
import { markExpiryRemoved, unmarkExpiryRemoved } from '@/utils/previewExpiry';
import { productDetectionService } from '@/services/productDetectionService';
import { resolveDisplayCategory } from '@/utils/productDetection';
import { getSectionNameKey, resolveSectionKey } from '@/utils/sectionPlacement';
import { INVENTORY_CATEGORIES } from '@/config/constants';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { IconTile, Pill, RoundButton, useLux } from '@/components/lux/kit';
import { ALL_PICKER_EMOJI_IDS } from '@/components/EmojiPicker/EmojiPicker';
import { EmojiGrid } from '@/components/ui/EmojiGrid';
import { useOnboardingStore } from '@/onboarding/useOnboardingStore';
import { finishWowScan, isWowScan } from '@/onboarding/wow';

// Metric units for selection
const METRIC_UNITS = ['pcs', 'g', 'kg', 'ml', 'L'];
// Imperial units for selection
const IMPERIAL_UNITS = ['pcs', 'oz', 'lb', 'fl oz'];

// Location translation keys mapping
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

// Get status indicator color and icon
const getStatusIndicator = (status: AddItemDraft['status'], confidence: number) => {
  switch (status) {
    case 'recognized':
      return { color: '#4CAF50', icon: 'checkmark-circle' as const, label: 'Recognized' };
    case 'needs_review':
      return { color: '#FF9800', icon: 'alert-circle' as const, label: 'Needs Review' };
    case 'failed':
      return { color: '#F44336', icon: 'close-circle' as const, label: 'Failed' };
    default:
      return { color: '#9E9E9E', icon: 'help-circle' as const, label: 'Unknown' };
  }
};

// Emoji picker options: the full app-wide emoji set (shared with every picker).
const EMOJI_OPTIONS = ALL_PICKER_EMOJI_IDS;

// Category options for picker (with translation keys)
const CATEGORY_OPTIONS = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, translationKey: 'home.categories.vegetablesFruits', fallback: 'Vegetables & Fruits', emoji: '🥬' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, translationKey: 'home.categories.dairyEggs', fallback: 'Dairy & Eggs', emoji: '🥛' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, translationKey: 'home.categories.meatFishProtein', fallback: 'Meat & Fish', emoji: '🥩' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, translationKey: 'home.categories.grainsBakery', fallback: 'Bakery', emoji: '🍞' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, translationKey: 'home.categories.fatsOils', fallback: 'Oils', emoji: '🫒' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, translationKey: 'home.categories.readyMealsLeftovers', fallback: 'Ready Meals', emoji: '🍱' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, translationKey: 'home.categories.sweetsSnacks', fallback: 'Snacks', emoji: '🍫' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, translationKey: 'home.pantryCategories.grainsPasta', fallback: 'Pasta & Grains', emoji: '🍝' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, translationKey: 'home.pantryCategories.legumesBeans', fallback: 'Legumes', emoji: '🫘' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, translationKey: 'home.pantryCategories.spicesSeasonings', fallback: 'Spices', emoji: '🧂' },
  { key: INVENTORY_CATEGORIES.BAKING, translationKey: 'home.pantryCategories.baking', fallback: 'Baking', emoji: '🧁' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, translationKey: 'home.pantryCategories.cannedGoodsJars', fallback: 'Canned Goods', emoji: '🥫' },
  { key: INVENTORY_CATEGORIES.DRINKS, translationKey: 'home.pantryCategories.drinks', fallback: 'Drinks', emoji: '🧃' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, translationKey: 'home.pantryCategories.oilsVinegarSauces', fallback: 'Sauces', emoji: '🫙' },
];

/**
 * Default expiry days for common products (used for auto-detection)
 */
const DEFAULT_EXPIRY_DAYS: Record<string, number> = {
  // Dairy
  'milk': 7,
  'yogurt': 14,
  'cottage cheese': 10,
  'cheese': 21,
  'butter': 90,
  'eggs': 28,
  'cream': 10,
  'sour cream': 14,
  
  // Meat & Fish
  'chicken': 2,
  'beef': 3,
  'pork': 3,
  'fish': 2,
  'salmon': 2,
  'ground beef': 2,
  'minced beef': 2,
  'bacon': 7,
  'sausage': 7,
  'ham': 5,
  
  // Produce
  'spinach': 7,
  'lettuce': 10,
  'broccoli': 7,
  'carrots': 30,
  'tomatoes': 10,
  'berries': 7,
  'bananas': 7,
  'apples': 30,
  'oranges': 21,
  'lemons': 30,
  'avocado': 5,
  'cucumber': 7,
  'peppers': 10,
  'onions': 30,
  'potatoes': 30,
  'mushrooms': 7,
  
  // Bread & Bakery
  'bread': 7,
  'bagels': 5,
  'croissant': 3,
  'muffins': 5,
  
  // Beverages
  'juice': 10,
  'orange juice': 10,
  
  // Default fallback
  'default': 7,
};

/**
 * Get default expiry days for a product name
 */
const getDefaultExpiryDays = (productName: string): number => {
  const lowerName = productName.toLowerCase();
  
  // Check exact matches first
  for (const [key, days] of Object.entries(DEFAULT_EXPIRY_DAYS)) {
    if (lowerName === key || lowerName.includes(key)) {
      return days;
    }
  }
  
  // Category-based fallbacks
  if (lowerName.includes('milk') || lowerName.includes('dairy') || lowerName.includes('yogurt')) {
    return 10;
  }
  if (lowerName.includes('meat') || lowerName.includes('chicken') || lowerName.includes('beef') || lowerName.includes('pork')) {
    return 3;
  }
  if (lowerName.includes('fish') || lowerName.includes('seafood')) {
    return 2;
  }
  if (lowerName.includes('vegetable') || lowerName.includes('fruit')) {
    return 7;
  }
  
  return DEFAULT_EXPIRY_DAYS['default'];
};

/**
 * Calculate expiry date from today + days (returns ISO date string)
 */
const calculateExpiryDateString = (days: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().split('T')[0];
};

export const MultiScanResultsScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const { isImperial, formatWithUnit, translateUnit } = useMeasurementSystem();

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  // Get units based on measurement system
  const UNITS = isImperial ? IMPERIAL_UNITS : METRIC_UNITS;

  const multiScanResult = useScanStore((state) => state.multiScanResult);
  const multiScanConfirmed = useScanStore((state) => state.multiScanConfirmed);
  const targetMode = useScanStore((state) => state.targetMode);
  const captureSource = useScanStore((state) => state.captureSource);
  const updateDraftSelection = useScanStore((state) => state.updateDraftSelection);
  const updateDraftField = useScanStore((state) => state.updateDraftField);
  /** Drafts whose location the user picked; the rest are placed by the shared storage rules on save. */
  const locationTouched = useRef(new Set<string>());
  const selectAllDrafts = useScanStore((state) => state.selectAllDrafts);
  const mergeMultiScanResult = useScanStore((state) => state.mergeMultiScanResult);
  const markMultiScanConfirmed = useScanStore((state) => state.markMultiScanConfirmed);
  const clear = useScanStore((state) => state.clear);
  const addItem = useInventoryStore((state) => state.addItem);
  const handleInventoryLimit = useInventoryLimitGate();
  const handleShoppingLimit = useShoppingLimitGate();
  const { addItem: addShoppingItem, createList, currentListId, setCurrentList, fetchListItems } = useShoppingListStore();
  const { user } = useAuthStore();
  const isShoppingMode = targetMode === 'shopping';

  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const wowMakingRecipe = useOnboardingStore((s) => s.wowStage === 'recipe');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [customEmojis, setCustomEmojis] = useState<Record<string, string>>({});
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  // Ids of drafts whose expiry the user explicitly removed on this screen.
  // Kept per-product and local so it never affects the global expiry setting.
  const [removedExpiryIds, setRemovedExpiryIds] = useState<Set<string>>(new Set());

  const drafts = multiScanResult?.drafts || [];
  const actions = multiScanResult?.actions || [];

  // Track if we've already auto-populated expiry dates
  const hasAutoPopulatedExpiry = useRef(false);

  // Auto-populate expiry dates for items that don't have one
  useEffect(() => {
    // A shopping list has no expiry dates: only products going into the fridge get one.
    if (isShoppingMode) return;
    if (drafts.length > 0 && !hasAutoPopulatedExpiry.current) {
      hasAutoPopulatedExpiry.current = true;
      drafts.forEach((draft) => {
        if (!draft.expiration_date && draft.name) {
          const defaultDays = getDefaultExpiryDays(draft.name);
          const expiryDate = calculateExpiryDateString(defaultDays);
          updateDraftField(draft.id, 'expiration_date', expiryDate);
        }
      });
    }
  }, [drafts, updateDraftField, isShoppingMode]);

  // Product translation for localized product names
  const productNames = drafts.map(draft => draft.name);
  const { getTranslatedName } = useProductTranslation(productNames);

  // Format category for display with translation
  const formatCategory = useCallback((category: string | undefined): string => {
    if (!category) return t('multiScan.general', 'General');
    const translationKey = getSectionNameKey(category);
    if (translationKey) {
      return t(translationKey, category.replace(/_/g, ' '));
    }
    return category.replace(/_/g, ' ');
  }, [t]);

  /**
   * The shelf this product will actually land on, which is not the category the
   * parser guessed: Home files products under the detected category and each
   * storage tab has its own set of shelves. Naming the parser's guess here
   * promised "Sweets & Snacks" for a protein powder that went to Canned Goods,
   * and printed raw keys like "bulk storage" whenever the guess was not a shelf.
   */
  const formatShelf = useCallback((draft: AddItemDraft): string => {
    const displayCategory = resolveDisplayCategory(draft.name, draft.category);
    return formatCategory(resolveSectionKey(displayCategory, draft.location));
  }, [formatCategory]);


  // Format location for display with translation
  const formatLocation = useCallback((location: string | undefined): string => {
    const loc = location || 'fridge';
    const translationKey = LOCATION_TRANSLATION_KEYS[loc];
    if (translationKey) {
      // Remove hyphen-newline patterns for cleaner display
      return t(translationKey, loc).replace(/-\n/g, '').replace(/\n/g, ' ');
    }
    return loc;
  }, [t]);

  const formatQuantity = useCallback((quantity: number, unit: string): string => {
    return formatWithUnit(quantity, unit);
  }, [formatWithUnit]);

  const selectedCount = useMemo(() => 
    drafts.filter((d) => d.selected).length,
    [drafts]
  );

  const allSelected = selectedCount === drafts.length && drafts.length > 0;

  const recognizedCount = useMemo(() =>
    drafts.filter((d) => d.status === 'recognized').length,
    [drafts]
  );

  const needsReviewCount = useMemo(() =>
    drafts.filter((d) => d.status === 'needs_review').length,
    [drafts]
  );

  const failedCount = useMemo(() =>
    drafts.filter((d) => d.status === 'failed').length,
    [drafts]
  );

  const handleClose = useCallback(() => {
    clear();

    // These results sit on top of the dictation screen, which the user is done
    // with — stepping back one screen only re-opens the microphone and makes
    // closing a two-step affair. Skip past it so closing lands back where
    // dictation was started from. Retry still goes back one step on purpose.
    const nav = navigation as any;
    const routes = nav.getState?.()?.routes ?? [];
    const previous = routes[routes.length - 2];

    if (previous?.name === 'HoloVoice' && routes.length > 2 && typeof nav.pop === 'function') {
      nav.pop(2);
      return;
    }

    navigation.goBack();
  }, [clear, navigation]);

  const handleToggleItem = useCallback((id: string) => {
    const draft = drafts.find((d) => d.id === id);
    if (draft) {
      updateDraftSelection(id, !draft.selected);
    }
  }, [drafts, updateDraftSelection]);

  const handleSelectAll = useCallback(() => {
    selectAllDrafts(!allSelected);
  }, [allSelected, selectAllDrafts]);

  const handleAddSelected = useCallback(async () => {
    const selectedDrafts = drafts.filter((d) => d.selected);
    if (selectedDrafts.length === 0) {
      holoAlert(
        t('multiScan.alerts.noItemsSelectedTitle', 'No Items Selected'),
        t('multiScan.alerts.noItemsSelectedMessage', 'Please select at least one item to add.')
      );
      return;
    }

    setIsSaving(true);
    const toastId = holoToast.loading(
      isShoppingMode
        ? t('holoToast.shopping.adding', 'Holo is adding to your shopping list')
        : t('holoToast.inventory.adding', 'Holo is adding to your fridge'),
    );

    try {
      if (isShoppingMode) {
        let listId = currentListId;
        if (!listId) {
          const userId = user?.id;
          listId = await createList('Shopping List', userId);
          if (listId) setCurrentList(listId);
        }
        if (!listId) {
          setIsSaving(false);
          holoToast.error(t('shopping.alerts.createListFailed'), { id: toastId, title: t('holoToast.title.error', 'Oops') });
          return;
        }
        for (const draft of selectedDrafts) {
          await addShoppingItem(listId, {
            name: draft.name,
            quantity: draft.quantity_value,
            unit: draft.unit,
            aisle_category: draft.category,
            is_checked: false,
          });
        }
        await fetchListItems(listId);
      }
      const added: JustAddedItem[] = [];
      if (!isShoppingMode) {
        for (const draft of selectedDrafts) {
          // Respect an explicit per-product expiry removal: keep it empty and
          // tell the store to skip the auto-estimate (no expiry, no alerts).
          const expiryRemoved = removedExpiryIds.has(draft.id);
          let expiryDate = draft.expiration_date;
          if (!expiryDate && !expiryRemoved && draft.name) {
            const defaultDays = getDefaultExpiryDays(draft.name);
            expiryDate = calculateExpiryDateString(defaultDays);
          }
          const result = await addItem({
            name: draft.name,
            category: draft.category,
            location: draft.location,
            quantity: draft.quantity_value,
            unit: draft.unit,
            expiration_date: expiryDate || null,
            is_open: false,
            price_per_unit: draft.price_per_unit || null,
            emoji: customEmojis[draft.id] || null,
          }, {
            ...(expiryRemoved ? { skipExpiryEstimate: true } : {}),
            locationSource: locationTouched.current.has(draft.id) ? 'user' : 'auto',
          });
          if (result?.justAdded) added.push(result.justAdded);
        }
      }

      markMultiScanConfirmed();
      setIsSaving(false);

      // A good moment for the App Store / Google Play rating (throttled inside the store).
      requestStoreReview();

      clear();
      if (isShoppingMode) {
        holoToast.success(
          t('holoToast.shopping.added', { count: selectedDrafts.length, defaultValue: '{{count}} items added to your shopping list' }),
          { id: toastId, title: t('holoToast.title.success', 'All set!') },
        );
        navigation.popTo('Main' as never, { screen: 'ShoppingList' } as never);
      } else {
        // Dismiss the loading toast; the premium grouped confirmation card
        // (e.g. "7 products added · Fridge: 4 · Freezer: 1") takes over on Home.
        holoToast.hide(toastId);
        useJustAddedStore.getState().confirm(added);
        // "Scan your fridge" first run: the recipe from these products comes next.
        if (isWowScan()) void finishWowScan(navigation as any, selectedDrafts.map((d) => d.name));
        else navigation.popTo('Main' as never);
      }
    } catch (error) {
      setIsSaving(false);
      if (handleInventoryLimit(error, { toastId })) return;
      if (handleShoppingLimit(error, { toastId })) return;
      holoToast.error(
        isShoppingMode
          ? t('holoToast.shopping.failed', "Holo couldn't add to your shopping list")
          : t('holoToast.inventory.failed', "Holo couldn't add to your fridge"),
        { id: toastId, title: t('holoToast.title.error', 'Oops') },
      );
    }
  }, [drafts, addItem, addShoppingItem, createList, currentListId, setCurrentList, fetchListItems, clear, navigation, t, markMultiScanConfirmed, isShoppingMode, user, customEmojis, handleInventoryLimit, handleShoppingLimit, removedExpiryIds]);

  const handleRetry = useCallback(() => {
    clear();
    navigation.goBack();
  }, [clear, navigation]);

  const handleOpenEmojiPicker = useCallback((itemId: string) => {
    setEditingItemId(itemId);
    setShowEmojiPicker(true);
  }, []);

  const handleSelectEmoji = useCallback((emoji: string) => {
    if (editingItemId) {
      setCustomEmojis(prev => ({ ...prev, [editingItemId]: emoji }));
    }
    setShowEmojiPicker(false);
    setEditingItemId(null);
  }, [editingItemId]);

  const handleClearEmoji = useCallback(() => {
    if (editingItemId) {
      setCustomEmojis(prev => {
        const newEmojis = { ...prev };
        delete newEmojis[editingItemId];
        return newEmojis;
      });
    }
    setShowEmojiPicker(false);
    setEditingItemId(null);
  }, [editingItemId]);

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedItemId(prev => prev === id ? null : id);
  }, []);

  const handleOpenCategoryPicker = useCallback((itemId: string) => {
    setEditingItemId(itemId);
    setShowCategoryPicker(true);
  }, []);

  const handleSelectCategory = useCallback((category: string) => {
    if (editingItemId) {
      updateDraftField(editingItemId, 'category', category);
    }
    setShowCategoryPicker(false);
    setEditingItemId(null);
  }, [editingItemId, updateDraftField]);

  const handleOpenDatePicker = useCallback((itemId: string) => {
    setEditingItemId(itemId);
    setShowDatePicker(true);
  }, []);

  const handleDateChange = useCallback((event: any, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }
    if (selectedDate && editingItemId) {
      const dateString = selectedDate.toISOString().split('T')[0];
      updateDraftField(editingItemId, 'expiration_date', dateString);
      // Setting a date again un-removes the expiry.
      setRemovedExpiryIds(prev => unmarkExpiryRemoved(prev, editingItemId));
    }
  }, [editingItemId, updateDraftField]);

  // Remove the expiry date for THIS product only (per-product, one-time). The
  // badge disappears and the product is saved with no expiry (no auto-estimate,
  // no expiring-soon alerts). Re-adding a date via the editor clears the mark.
  const handleRemoveExpiry = useCallback((itemId: string) => {
    updateDraftField(itemId, 'expiration_date', null);
    setRemovedExpiryIds(prev => markExpiryRemoved(prev, itemId));
  }, [updateDraftField]);

  const handleClearDate = useCallback(() => {
    if (editingItemId) {
      updateDraftField(editingItemId, 'expiration_date', null);
    }
    setShowDatePicker(false);
    setEditingItemId(null);
  }, [editingItemId, updateDraftField]);

  const handleCloseDatePicker = useCallback(() => {
    setShowDatePicker(false);
    setEditingItemId(null);
  }, []);

  // Get current date for the date picker
  const getDatePickerValue = useCallback((draft: AddItemDraft) => {
    if (draft.expiration_date) {
      return new Date(draft.expiration_date);
    }
    // Default to 7 days from now
    const defaultDate = new Date();
    defaultDate.setDate(defaultDate.getDate() + 7);
    return defaultDate;
  }, []);

  // Format date for display using app's language with translated months (day + month only)
  const formatExpirationDate = useCallback((dateString: string | null | undefined) => {
    if (!dateString) return null;
    const date = new Date(dateString);
    const day = date.getDate();
    const month = date.getMonth(); // 0-11
    
    // Get translated month name
    const monthKey = `common.months.${month}`;
    const monthName = t(monthKey, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month]);
    
    return `${day} ${monthName}`;
  }, [t]);

  /**
   * Handle "Scan More" - opens camera for another multi-scan
   * If items are NOT saved/confirmed, merges with existing results
   * If items ARE saved/confirmed, starts fresh
   */
  /**
   * Voice counterpart of "Scan More": reopens dictation instead of the camera.
   * Unconfirmed drafts stay in the store, so the new items merge into this list.
   */
  const handleSayMore = useCallback(() => {
    (navigation as any).navigate('HoloVoice', targetMode === 'shopping' ? { mode: 'shopping' } : undefined);
  }, [navigation, targetMode]);

  const handleScanMore = useCallback(async () => {
    if (Platform.OS === 'web') {
      holoAlert(
        t('inventory.camera.notAvailableTitle', 'Not Available'),
        t('inventory.camera.multiOnlyMobile', 'Multi-scan is only available on mobile devices')
      );
      return;
    }

    // Request camera permissions
    const { status: cameraStatus } = await ImagePicker.requestCameraPermissionsAsync();
    if (cameraStatus !== 'granted') {
      holoAlert(
        t('inventory.camera.permissionTitle', 'Permission Required'),
        t('inventory.camera.photoPermission', 'Please grant camera access to scan photos')
      );
      return;
    }

    try {
      // Open camera
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.8,
      });

      if (result.canceled || !result.assets[0]) {
        return;
      }

      setIsScanning(true);

      // Use the multi-product scanning service
      const scanResult = await productDetectionService.scanMultipleProducts(result.assets[0].uri);

      if (scanResult.drafts.length > 0) {
        // Merge with existing results (if not confirmed) or start fresh (if confirmed)
        mergeMultiScanResult(scanResult);
      } else {
        holoAlert(
          t('scan.noData', 'No Data'),
          t('scan.noDataMessage', 'Could not extract information. Please try again.')
        );
      }
    } catch (error) {
      console.error('Error with scan more:', error);
      holoAlert(
        t('scan.error', 'Scan Error'),
        t('scan.processingError', 'Failed to process image. Please try again.')
      );
    } finally {
      setIsScanning(false);
    }
  }, [t, mergeMultiScanResult]);

  const accentColor = colors.deepTurquoise;
  const lux = useLux();

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.keyboardAvoid}>
        <StatusBar barStyle={isLight ? 'dark-content' : 'light-content'} />
        
        {/* Board S-ScanResults (17 Nov 2026): "ONE SHELF · Holo found N",
            the estimate note, then quiet rows with a teal check and "Edit". */}
        <View style={styles.header}>
          <RoundButton icon="back" label={t('common.back')} onPress={handleClose} testID="multi-scan-close" />
          <View style={styles.headerCenter}>
            <Text style={[styles.headerEyebrow, { color: lux.tealSoft }]}>{(captureSource === 'voice' ? t('scanV2.said') : isShoppingMode ? t('scanV2.for_list') : t('scanV2.one_shelf')).toUpperCase()}</Text>
            <Text style={[styles.headerTitle, { color: lux.ink }]} testID="multi-scan-title">
              {t('scanV2.found', { count: drafts.length })}
            </Text>
          </View>
          <View style={styles.placeholder} />
        </View>

        {drafts.length > 0 ? (
          <View style={[styles.noteCard, { backgroundColor: lux.card, borderColor: lux.cardBorder }]} testID="multi-scan-note">
            <IconTile icon="info" />
            <Text style={[styles.noteText, { color: lux.soft }]}>
              {isShoppingMode ? t('scanV2.list_note') : needsReviewCount > 0 ? t('scanV2.estimate_review', { count: needsReviewCount }) : t('scanV2.estimate')}
            </Text>
          </View>
        ) : null}

        {drafts.length > 1 ? (
          <TouchableOpacity onPress={handleSelectAll} style={styles.selectAllButton} accessibilityRole="button" testID="multi-scan-select-all">
            <Text style={[styles.selectAllText, { color: lux.muted }]}>
              {allSelected ? t('multiScan.deselectAll', 'Deselect All') : t('multiScan.selectAll', 'Select All')} · {selectedCount}/{drafts.length}
            </Text>
          </TouchableOpacity>
        ) : null}

        {/* Items List */}
        <KeyboardAwareScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          {...scrollProps}
        >
          <View style={[styles.formCard, { backgroundColor: lux.card, borderColor: lux.cardBorder }]}>
            {drafts.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="camera-outline" size={48} color={colors.textSecondary} />
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  {t('multiScan.noProductsFound', 'No Products Found')}
                </Text>
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  {t('multiScan.noProductsHint', 'Try scanning again with better lighting or positioning')}
                </Text>
                <Button
                  title={t('multiScan.tryAgain', 'Try Again')}
                  onPress={handleRetry}
                  style={{ marginTop: spacing.lg }}
                />
              </View>
            ) : (
              drafts.map((draft, index) => {
                const isSelected = draft.selected;
                const statusIndicator = getStatusIndicator(draft.status, draft.confidence);
                // ENHANCED: Use emoji from draft (set by productDetectionService) or fall back to getProductIcon
                // Treat 📦 (generic box) as "no match" so the multilingual getProductIcon can resolve it
                const productIcon = (draft.emoji && draft.emoji !== '📦') ? draft.emoji : getProductIcon(draft.name, draft.category);
                const isExpanded = expandedItemId === draft.id;

                return (
                  <StaggeredItem
                    key={draft.id}
                    index={index}
                  >
                    <PressableScale
                      style={styles.itemRow}
                      onPress={() => handleToggleItem(draft.id)}
                    >
                      {/* Checkbox */}
                      <View style={[
                        styles.checkbox,
                        {
                          backgroundColor: isSelected ? lux.teal : 'transparent',
                          borderColor: isSelected ? lux.teal : lux.ring,
                        }
                      ]}>
                        {isSelected && (
                          <Ionicons name="checkmark" size={14} color="#062523" />
                        )}
                      </View>

                      {/* Emoji - tappable to change with edit indicator */}
                      <PressableScale
                        onPress={() => handleOpenEmojiPicker(draft.id)}
                        style={[
                          styles.emojiButtonWithIndicator,
                          {
                            borderColor: lux.cardBorder,
                            backgroundColor: isLight ? '#F3F0E9' : 'rgba(255,255,255,0.04)',
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={t('multiScan.selectIcon', 'Select Icon')}
                      >
                        <HoloEmoji emoji={customEmojis[draft.id] || productIcon} name={draft.name} size={30} />
                      </PressableScale>

                      {/* Content */}
                      <View style={styles.itemContent}>
                        {/* Name with brand */}
                        <View style={styles.nameRow}>
                          <Text style={[styles.itemName, { color: lux.ink }]} numberOfLines={1}>
                            {getTranslatedName(draft.name)}
                          </Text>
                          {draft.brand && draft.brand !== 'null' && (
                            <Text style={[styles.brandText, { color: colors.textSecondary }]} numberOfLines={1}>
                              {draft.brand}
                            </Text>
                          )}
                        </View>

                        {/* Tags */}
                        <View style={styles.tagsRow}>
                          {/* A low-confidence line says so, in gold; the rest stay quiet. */}
                          {draft.status !== 'recognized' ? (
                            <View style={[styles.tag, { borderColor: 'rgba(217,192,138,0.4)' }]}>
                              <Text style={[styles.tagText, { color: lux.gold }]}>{t('scanV2.check')}</Text>
                            </View>
                          ) : null}

                          {/* Quantity */}
                          <View style={styles.tag}>
                            <Text style={[styles.tagText, { color: lux.soft }]}>
                              {formatQuantity(draft.quantity_value, draft.unit)}
                            </Text>
                          </View>

                          {/* Shelf and location only matter for the fridge, not for a shopping list */}
                          {!isShoppingMode && (
                            <View style={styles.tag}>
                              <Text style={[styles.tagText, { color: lux.muted }]}>
                                {formatShelf(draft)}
                              </Text>
                            </View>
                          )}

                          {!isShoppingMode && (
                            <View style={styles.tag}>
                              <Text style={[styles.tagText, { color: lux.muted }]}>
                                {formatLocation(draft.location)}
                              </Text>
                            </View>
                          )}

                          {/* Expiry Date - with a small remove "×" attached to
                              the badge that clears the expiry for THIS product
                              only (saved with no expiry, no expiring-soon alerts). */}
                          {!isShoppingMode && draft.expiration_date && (
                            <ExpiryRemovableBadge
                              label={formatExpirationDate(draft.expiration_date) ?? ''}
                              onRemove={() => handleRemoveExpiry(draft.id)}
                              removeAccessibilityLabel={t('common.removeExpiryDate', 'Remove expiry date')}
                            />
                          )}
                        </View>

                        {/* Price */}
                        {draft.price_per_unit != null && draft.price_per_unit > 0 && (
                          <Text style={[styles.priceText, { color: colors.fresh }]}>
                            ${draft.price_per_unit.toFixed(2)}
                          </Text>
                        )}
                      </View>

                      {/* Edit button */}
                      <PressableScale
                        onPress={() => handleToggleExpand(draft.id)}
                        style={styles.editButton}
                      >
                        {isExpanded ? (
                          <Ionicons name="chevron-up" size={16} color={lux.muted} />
                        ) : (
                          <Text style={[styles.editWord, { color: lux.muted }]}>{t('scanV2.edit')}</Text>
                        )}
                      </PressableScale>
                    </PressableScale>

                    {/* Expanded Edit Form */}
                    {isExpanded && (
                      <View style={[styles.editForm, { backgroundColor: isLight ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.03)' }]}>
                        {/* Name Input */}
                        <View style={styles.editField}>
                          <Text style={[styles.editLabel, { color: colors.textSecondary }]}>
                            {t('multiScan.edit.name', 'Name')}
                          </Text>
                          <TextInput
                            style={[
                              styles.editInput,
                              { 
                                color: colors.text, 
                                borderColor: colors.divider,
                                backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.05)',
                              }
                            ]}
                            value={getTranslatedName(draft.name)}
                            onChangeText={(text) => updateDraftField(draft.id, 'name', text)}
                            placeholder={t('multiScan.edit.namePlaceholder', 'Product name')}
                            placeholderTextColor={colors.textSecondary}
                          />
                        </View>

                        {/* Quantity Row */}
                        <View style={styles.editRow}>
                          <View style={[styles.editField, { flex: 1, marginRight: spacing.sm }]}>
                            <Text style={[styles.editLabel, { color: colors.textSecondary }]}>
                              {t('multiScan.edit.quantity', 'Quantity')}
                            </Text>
                            <TextInput
                              style={[
                                styles.editInput,
                                { 
                                  color: colors.text, 
                                  borderColor: colors.divider,
                                  backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.05)',
                                }
                              ]}
                              value={String(draft.quantity_value)}
                              onChangeText={(text) => {
                                const num = parseFloat(text) || 0;
                                updateDraftField(draft.id, 'quantity_value', num);
                              }}
                              keyboardType="decimal-pad"
                              placeholder="1"
                              placeholderTextColor={colors.textSecondary}
                              selectTextOnFocus
                            />
                          </View>
                          <View style={[styles.editField, { flex: 1 }]}>
                            <Text style={[styles.editLabel, { color: colors.textSecondary }]}>
                              {t('multiScan.edit.unit', 'Unit')}
                            </Text>
                            <View style={styles.unitPicker}>
                              {UNITS.map((u) => (
                                <TouchableOpacity
                                  key={u}
                                  onPress={() => updateDraftField(draft.id, 'unit', u)}
                                  style={[
                                    styles.unitChip,
                                    {
                                      backgroundColor: draft.unit === u ? accentColor : 'transparent',
                                      borderColor: draft.unit === u ? accentColor : colors.divider,
                                    }
                                  ]}
                                >
                                  <Text style={[
                                    styles.unitChipText,
                                    { color: draft.unit === u ? '#FFFFFF' : colors.text }
                                  ]}>
                                    {translateUnit(u)}
                                  </Text>
                                </TouchableOpacity>
                              ))}
                            </View>
                          </View>
                        </View>

                        {/* Location (fridge only) */}
                        {!isShoppingMode && (
                        <View style={styles.editField}>
                          <Text style={[styles.editLabel, { color: colors.textSecondary }]}>
                            {t('multiScan.edit.location', 'Location')}
                          </Text>
                          <View style={styles.locationPicker}>
                            {(['fridge', 'freezer', 'pantry', 'longTerm'] as const).map((loc) => (
                              <TouchableOpacity
                                key={loc}
                                onPress={() => {
                                  locationTouched.current.add(draft.id);
                                  updateDraftField(draft.id, 'location', loc);
                                }}
                                style={[
                                  styles.locationChip,
                                  {
                                    backgroundColor: draft.location === loc ? accentColor : 'transparent',
                                    borderColor: draft.location === loc ? accentColor : colors.divider,
                                  }
                                ]}
                              >
                                <HoloEmoji emoji={getLocationEmoji(loc)} size={20} />
                                <Text style={[
                                  styles.locationChipText,
                                  { color: draft.location === loc ? '#FFFFFF' : colors.text }
                                ]}>
                                  {formatLocation(loc)}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                        )}

                        {/* Category */}
                        <View style={styles.editField}>
                          <Text style={[styles.editLabel, { color: colors.textSecondary }]}>
                            {t('multiScan.edit.category', 'Category')}
                          </Text>
                          <TouchableOpacity
                            onPress={() => handleOpenCategoryPicker(draft.id)}
                            style={[
                              styles.categoryButton,
                              {
                                borderColor: colors.divider,
                                backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.05)',
                              }
                            ]}
                          >
                            <HoloEmoji emoji={CATEGORY_OPTIONS.find(c => c.key === draft.category)?.emoji || '📦'} size={30} />
                            <Text style={[styles.categoryButtonText, { color: colors.text }]}>
                              {formatCategory(draft.category)}
                            </Text>
                            <Ionicons name="chevron-down" size={16} color={colors.textSecondary} />
                          </TouchableOpacity>
                        </View>

                        {/* Expiration Date (fridge only) */}
                        {!isShoppingMode && (
                        <View style={styles.editField}>
                          <Text style={[styles.editLabel, { color: colors.textSecondary }]}>
                            {t('multiScan.edit.expirationDate', 'Expiration Date')}
                          </Text>
                          <View style={styles.dateRow}>
                            <TouchableOpacity
                              onPress={() => handleOpenDatePicker(draft.id)}
                              style={[
                                styles.dateButton,
                                {
                                  borderColor: colors.divider,
                                  backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.05)',
                                }
                              ]}
                            >
                              <Ionicons name="calendar-outline" size={18} color={accentColor} />
                              <Text style={[
                                styles.dateButtonText,
                                { color: draft.expiration_date ? colors.text : colors.textSecondary }
                              ]}>
                                {draft.expiration_date 
                                  ? formatExpirationDate(draft.expiration_date)
                                  : t('multiScan.edit.selectDate', 'Select date')}
                              </Text>
                            </TouchableOpacity>
                            {draft.expiration_date && (
                              <TouchableOpacity
                                onPress={() => updateDraftField(draft.id, 'expiration_date', null)}
                                style={styles.clearDateButton}
                              >
                                <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                        )}
                      </View>
                    )}
                  </StaggeredItem>
                );
              })
            )}
          </View>

          {/* Action messages from backend - REMOVED: these were showing as empty grey buttons */}

          {/* Add Items Button */}
          {drafts.length > 0 && (
            <View style={styles.saveButtonContainer}>
              <Pill
                label={isShoppingMode ? t('scanV2.add_list', { count: selectedCount }) : t('scanV2.add', { count: selectedCount })}
                onPress={handleAddSelected}
                disabled={selectedCount === 0}
                testID="multi-scan-add"
              />
              <TouchableOpacity
                onPress={captureSource === 'voice' ? handleSayMore : handleScanMore}
                disabled={isScanning}
                accessibilityRole="button"
                style={styles.moreButton}
                testID="multi-scan-more"
              >
                <Text style={[styles.moreText, { color: lux.muted }]}>
                  {isScanning ? t('common.scanning', 'Scanning...') : captureSource === 'voice' ? t('multiScan.sayMore', 'Say More') : isShoppingMode ? t('scanV2.another_list') : t('scanV2.another')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </KeyboardAwareScrollView>
        <ScrollArrows {...arrowProps} />
        </View>
      </SafeAreaView>

      {/* Holo analyzing loading overlay (scan analysis only; saving uses the Holo toast) */}
      <HoloScanLoadingOverlay visible={isScanning} />

      {/* "Scan your fridge" first run: the welcome recipe is being made */}
      <HoloScanLoadingOverlay
        visible={wowMakingRecipe}
        context="recipe"
        mainText={t('home.generatingRecipe', 'Holo is creating a recipe for you')}
      />

      {/* Emoji Picker Modal */}
      <Modal
        visible={showEmojiPicker}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowEmojiPicker(false)}
      >
        <View style={styles.emojiPickerOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setShowEmojiPicker(false)}
          />
          <View
            style={[styles.emojiPickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal || '#1E1E1E' }]}
          >
            <View style={styles.emojiPickerHeader}>
              <TouchableOpacity
                onPress={() => setShowEmojiPicker(false)}
                style={styles.emojiPickerCancelButton}
              >
                <Text style={[styles.emojiPickerButtonText, { color: colors.textSecondary }]}>
                  {t('common.cancel', 'Cancel')}
                </Text>
              </TouchableOpacity>
              <Text style={[styles.emojiPickerTitle, { color: colors.text }]}>
                {t('multiScan.selectIcon', 'Select Icon')}
              </Text>
              <TouchableOpacity
                onPress={handleClearEmoji}
                style={styles.emojiPickerClearButton}
              >
                <Text style={[styles.emojiPickerButtonText, { color: accentColor }]}>
                  {t('multiScan.auto', 'Auto')}
                </Text>
              </TouchableOpacity>
            </View>
            <EmojiGrid
              emojis={EMOJI_OPTIONS}
              selectedEmoji={editingItemId ? customEmojis[editingItemId] : null}
              onSelect={handleSelectEmoji}
              emojiSize={44}
              highlightColor={accentColor + '30'}
            />
          </View>
        </View>
      </Modal>

      {/* Category Picker Modal */}
      <Modal
        visible={showCategoryPicker}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowCategoryPicker(false)}
      >
        <TouchableOpacity
          style={styles.emojiPickerOverlay}
          activeOpacity={1}
          onPress={() => setShowCategoryPicker(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            style={[styles.emojiPickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal || '#1E1E1E' }]}
          >
            <View style={styles.emojiPickerHeader}>
              <TouchableOpacity
                onPress={() => setShowCategoryPicker(false)}
                style={styles.emojiPickerCancelButton}
              >
                <Text style={[styles.emojiPickerButtonText, { color: colors.textSecondary }]}>
                  {t('common.cancel', 'Cancel')}
                </Text>
              </TouchableOpacity>
              <Text style={[styles.emojiPickerTitle, { color: colors.text }]}>
                {t('multiScan.edit.selectCategory', 'Select Category')}
              </Text>
              <View style={{ width: 60 }} />
            </View>
            <ScrollView 
              style={styles.categoryScrollView}
              contentContainerStyle={styles.categoryList}
              showsVerticalScrollIndicator={false}
            >
              {CATEGORY_OPTIONS.map((cat) => {
                const currentDraft = editingItemId ? drafts.find(d => d.id === editingItemId) : null;
                const isSelected = currentDraft?.category === cat.key;
                return (
                  <TouchableOpacity
                    key={cat.key}
                    onPress={() => handleSelectCategory(cat.key)}
                    style={[
                      styles.categoryOption,
                      isSelected && { backgroundColor: accentColor + '20' },
                    ]}
                  >
                    <HoloEmoji emoji={cat.emoji} size={38} />
                    <Text style={[
                      styles.categoryOptionText,
                      { color: isSelected ? accentColor : colors.text }
                    ]}>
                      {t(cat.translationKey, cat.fallback)}
                    </Text>
                    {isSelected && (
                      <Ionicons name="checkmark" size={20} color={accentColor} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Date Picker */}
      {showDatePicker && editingItemId && (
        Platform.OS === 'ios' ? (
          <Modal
            visible={showDatePicker}
            transparent={true}
            animationType="slide"
            onRequestClose={handleCloseDatePicker}
          >
            <TouchableOpacity
              style={styles.emojiPickerOverlay}
              activeOpacity={1}
              onPress={handleCloseDatePicker}
            >
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => {}}
                style={[styles.datePickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal || '#1E1E1E' }]}
              >
                <View style={styles.emojiPickerHeader}>
                  <TouchableOpacity
                    onPress={handleClearDate}
                    style={styles.emojiPickerCancelButton}
                  >
                    <Text style={[styles.emojiPickerButtonText, { color: '#FF6B6B' }]}>
                      {t('common.clear', 'Clear')}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.emojiPickerTitle, { color: colors.text }]}>
                    {t('multiScan.edit.expirationDate', 'Expiration Date')}
                  </Text>
                  <TouchableOpacity
                    onPress={handleCloseDatePicker}
                    style={styles.emojiPickerClearButton}
                  >
                    <Text style={[styles.emojiPickerButtonText, { color: accentColor }]}>
                      {t('common.done', 'Done')}
                    </Text>
                  </TouchableOpacity>
                </View>
                <DateTimePicker
                  value={getDatePickerValue(drafts.find(d => d.id === editingItemId)!)}
                  mode="date"
                  display="spinner"
                  onChange={handleDateChange}
                  minimumDate={new Date()}
                  style={styles.datePicker}
                  textColor={colors.text}
                />
              </TouchableOpacity>
            </TouchableOpacity>
          </Modal>
        ) : (
          <DateTimePicker
            value={getDatePickerValue(drafts.find(d => d.id === editingItemId)!)}
            mode="date"
            display="default"
            onChange={handleDateChange}
            minimumDate={new Date()}
          />
        )
      )}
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

  // Header
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14 },
  closeButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 19, fontWeight: '600', letterSpacing: -0.2, marginTop: 4, textAlign: 'center' },
  placeholder: { width: 44 },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerEyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  noteCard: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, padding: 14, borderRadius: 22, borderWidth: 1 },
  noteText: { flex: 1, fontSize: 13, lineHeight: 19 },
  editWord: { fontSize: 12, fontWeight: '500' },
  moreButton: { alignItems: 'center', paddingVertical: 16 },
  moreText: { fontSize: 14, fontWeight: '500' },

  // Status Summary
  statusSummary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing.sm,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 12,
    gap: 4,
  },
  statusBadgeText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },

  // Select All
  selectAllButton: { alignSelf: 'flex-end', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 6 },
  selectAllText: { fontSize: 12, fontWeight: '500', letterSpacing: 0.2 },

  // Scroll
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing['2xl'],
  },

  // Card
  formCard: { borderRadius: 24, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 4 },

  // Item row
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  checkbox: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  emojiButton: {
    marginRight: spacing.sm,
  },
  emojiButtonWithIndicator: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  emojiEditBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 24,
    lineHeight: 28,
  },
  itemContent: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  itemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  brandText: {
    ...textStyles.caption,
    fontSize: 12,
    fontStyle: 'italic',
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  tag: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', gap: 2 },
  tagText: { fontSize: 11, fontWeight: '500' },
  locationEmoji: {
    fontSize: 10,
  },
  priceText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  editButton: { minWidth: 40, height: 36, alignItems: 'flex-end', justifyContent: 'center', marginLeft: 6 },
  editForm: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginLeft: 54,
    marginBottom: spacing.sm,
    borderRadius: 12,
  },
  editField: {
    marginBottom: spacing.sm,
  },
  editLabel: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: spacing.xs,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  editInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 14,
    minHeight: 40,
  },
  editRow: {
    flexDirection: 'row',
  },
  unitPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  unitChip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
  },
  unitChipText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '500',
  },
  locationPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  locationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
  },
  locationChipEmoji: {
    fontSize: 12,
  },
  locationChipText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '500',
  },

  // Category button
  categoryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 40,
    gap: spacing.sm,
  },
  categoryButtonEmoji: {
    fontSize: 18,
  },
  categoryButtonText: {
    ...textStyles.body,
    fontSize: 14,
    flex: 1,
  },

  // Date picker
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 40,
    gap: spacing.sm,
    flex: 1,
  },
  dateButtonText: {
    ...textStyles.body,
    fontSize: 14,
  },
  clearDateButton: {
    padding: spacing.xs,
  },

  // Category picker modal
  categoryScrollView: {
    maxHeight: 400,
  },
  categoryList: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  categoryOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    gap: spacing.md,
  },
  categoryOptionEmoji: {
    fontSize: 24,
  },
  categoryOptionText: {
    ...textStyles.body,
    fontSize: 16,
    flex: 1,
  },

  // Date picker container
  datePickerContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: spacing.xl,
  },
  datePicker: {
    height: 200,
  },

  // Empty
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['2xl'],
  },
  emptyTitle: {
    ...textStyles.h3,
    fontSize: 20,
    fontWeight: '600',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },

  // Button
  saveButtonContainer: { marginTop: 28, marginBottom: 12 },
  saveButton: {
    width: '100%',
  },
  // Emoji picker styles
  emojiPickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  emojiPickerContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: spacing.xl,
    maxHeight: '60%',
  },
  emojiPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  emojiPickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  emojiPickerCancelButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.base,
  },
  emojiPickerClearButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.base,
  },
  emojiPickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
  },
  emojiScrollView: {
    maxHeight: 300,
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  emojiOption: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  emojiOptionText: {
    fontSize: 28,
  },
});

