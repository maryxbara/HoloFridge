/**
 * Add Item Screen
 * Form to add new inventory items with automatic product detection
 */

import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Platform,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect, useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { PermissionDenied } from '@/components/ui/PermissionDenied';
import { ReceiptItemsModal } from '@/components/ui/ReceiptItemsModal';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { RoundButton } from '@/components/lux/kit';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { ProductSuggestionChips } from '@/components/food/ProductSuggestionChips';
import { inventoryCategoryForOff } from '@/services/productBaseSearchService';
import { ALL_PICKER_EMOJI_IDS } from '@/components/EmojiPicker/EmojiPicker';
import { EmojiGrid } from '@/components/ui/EmojiGrid';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useSystemPermission } from '@/hooks/useSystemPermission';
import { useTheme } from '@/hooks/useTheme';
import { useInventoryStore, type NutritionSource } from '@/store/useInventoryStore';
import { useJustAddedStore, type JustAddedItem } from '@/store/useJustAddedStore';
import { useInventoryLimitGate } from '@/features/subscription/useInventoryLimitGate';
import { isInventoryLimitError } from '@/features/subscription/inventoryLimit';
import { canUseFeature, getRequiredPlan } from '@/features/subscription/entitlements';
import { useAuthStore } from '@/store/useAuthStore';
import { useUserStore } from '@/store/useUserStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';

import { INVENTORY_LOCATIONS, INVENTORY_CATEGORIES } from '@/config/constants';
import { spacing, layout, textStyles } from '@/theme';
import { productDetectionService, type ReceiptItem } from '@/services/productDetectionService';
import { getProductNameForEmoji } from '@/data/manualAddSuggestions';
import { isCountUnit } from '@/utils/amountSystem';
import { getDefaultUnitSize, detectUnitSizeFromText } from '@/utils/unitSize';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { getHoloIdFromKeyword } from '@/lib/emoji/holoEmojiMap';
import { getProductIcon } from '@/utils/productIcons';
import { getProductCategory, estimateExpiryDate } from '@/utils/productDetection';
import { classifyStorage, type StorageLocation } from '@/utils/storageClassifier';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { TourAnchor, TourScrollHost } from '@/features/tour';
import type { SelectedProduct } from './AddManualSelectScreen';

/** Guided-tour anchors for the add-method cards (see features/tour/steps.ts). */
const METHOD_TOUR_ANCHORS: Record<string, string> = {
  shoppingList: 'addItem.shoppingListMethod',
  manual: 'addItem.manualMethod',
  barcode: 'addItem.barcodeMethod',
  multi: 'addItem.multiMethod',
  voice: 'addItem.voiceMethod',
  receipt: 'addItem.receiptMethod',
};

const UNITS = ['pcs', 'kg', 'ml', 'L', 'pieces', 'cups', 'tbsp', 'tsp'];

// Month names for date display
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The scan overlay is a native modal. iOS refuses to present another modal
 * while one is still being dismissed, so the receipt list waits it out.
 */
const SCAN_OVERLAY_DISMISS_MS = 400;

type RouteParams = {
  AddManualCreateCustom: {
    directToManual?: boolean;
    // When launched from the multi-select manual add flow (the "+" button),
    // the created product is fed back into the selection instead of being
    // saved straight to inventory.
    returnRoute?: string;
    existingSelections?: SelectedProduct[];
  } | undefined;
  AddItem: {
    mode?: 'voice' | 'barcode' | 'photo' | 'receipt' | 'multi' | 'manual';
  } | undefined;
};

const LOCATION_OPTIONS = [
  { key: INVENTORY_LOCATIONS.FRIDGE, labelKey: 'inventory.locations.fridge', icon: '❄️' },
  { key: INVENTORY_LOCATIONS.FREEZER, labelKey: 'inventory.locations.freezer', icon: '🧊' },
  { key: INVENTORY_LOCATIONS.PANTRY, labelKey: 'inventory.locations.pantry', icon: '🥫' },
  { key: INVENTORY_LOCATIONS.LONG_TERM, labelKey: 'inventory.locations.longTerm', icon: '📦' },
];

const FRIDGE_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, labelKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, labelKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, labelKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, labelKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, labelKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, labelKey: 'home.categories.sweetsSnacks' },
];

const PANTRY_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, labelKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, labelKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, labelKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, labelKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, labelKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, labelKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, labelKey: 'home.pantryCategories.oilsVinegarSauces' },
];

export const AddItemScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'AddManualCreateCustom'>>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const { translateUnit } = useMeasurementSystem();
  const { getTranslatedName } = useProductTranslation([]);
  const { addItem } = useInventoryStore();
  const handleInventoryLimit = useInventoryLimitGate();
  const { user } = useAuthStore();
  const { isPremium } = useUserStore();
  const planId = useSubscriptionStore((s) => s.planId);
  // Standard / Premium / Family all count as paid plans.
  const isPaidUser = planId !== 'free';

  const [permission, requestPermission] = useCameraPermissions();
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();
  // The method list is taller than a short screen, so the guide needs to be
  // able to scroll the lower methods into view instead of passing them over.
  const methodsScrollRef = useRef<ScrollView>(null);
  const successScaleAnim = useRef(new Animated.Value(0)).current;
  const lastScanTimeRef = useRef<number>(0);
  // Track fields the user has manually edited so auto-suggestion never
  // overwrites an explicit choice.
  const categoryTouchedRef = useRef(false);
  const locationTouchedRef = useRef(false);
  const expirationTouchedRef = useRef(false);
  const emojiTouchedRef = useRef(false);
  const quantityTouchedRef = useRef(false);
  const unitSizeTouchedRef = useRef(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('');
  const [location, setLocation] = useState<'fridge' | 'freezer' | 'pantry' | 'longTerm'>(INVENTORY_LOCATIONS.FRIDGE);
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('pcs');
  // Optional "package size" (size of one unit, in the item's own unit). Empty =
  // bulk fallback. Prefilled from the defaults table for weight/volume products.
  const [unitSize, setUnitSize] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [expirationDate, setExpirationDate] = useState<Date | null>(null);
  const [price, setPrice] = useState('');
  
  // Nutrition facts
  const [caloriesPer100g, setCaloriesPer100g] = useState('');
  const [proteinPer100g, setProteinPer100g] = useState('');
  const [fatPer100g, setFatPer100g] = useState('');
  const [carbsPer100g, setCarbsPer100g] = useState('');
  const [nutritionSource, setNutritionSource] = useState<NutritionSource | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  
  // Scan states
  const [isScanning, setIsScanning] = useState({
    photo: false,
    barcode: false,
    receipt: false,
  });
  const [showBarcodeCamera, setShowBarcodeCamera] = useState(false);
  // Gated on the viewfinder being open, so the prompt arrives when the user
  // reaches for the barcode scanner and not when this screen merely loads.
  const cameraGate = useSystemPermission(permission, requestPermission, {
    enabled: showBarcodeCamera && Platform.OS !== 'web',
  });
  const [showHoloLoading, setShowHoloLoading] = useState(false);
  const [receiptItems, setReceiptItems] = useState<ReceiptItem[]>([]);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  // Initialize selectedMethod based on route params to avoid showing selection screen first
  const getInitialMethod = (): 'select' | 'manual' | 'photo' | 'barcode' | 'receipt' | 'voice' | 'multi' | 'redirecting' => {
    const params = route.params as { mode?: 'voice' | 'barcode' | 'photo' | 'receipt' | 'multi' | 'manual'; directToManual?: boolean } | undefined;
    // If mode is specified, we'll redirect immediately, so show nothing
    if (params?.mode) return 'redirecting';
    if (params?.directToManual) return 'manual';
    return 'select';
  };
  const [selectedMethod, setSelectedMethod] = useState<'select' | 'manual' | 'photo' | 'barcode' | 'receipt' | 'voice' | 'multi' | 'redirecting'>(getInitialMethod);
  const [showFilters, setShowFilters] = useState(false);
  const filterAnimation = useRef(new Animated.Value(0)).current;
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [tempDate, setTempDate] = useState<Date>(new Date());
  
  // Emoji state
  const [selectedEmoji, setSelectedEmoji] = useState('📦');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  // Track if we've already handled the mode redirect to prevent loops
  const modeHandledRef = useRef(false);

  // Handle direct mode navigation - redirect immediately to specific screens
  React.useEffect(() => {
    // Get mode from route params (for AddItem route)
    const params = route.params as { mode?: 'voice' | 'barcode' | 'photo' | 'receipt' | 'multi' | 'manual'; directToManual?: boolean } | undefined;
    const mode = params?.mode;
    
    // Skip if no mode specified or already handled
    if (!mode || modeHandledRef.current) return;
    
    // Mark as handled to prevent loops
    modeHandledRef.current = true;
    
    // Use navigate to keep AddItem in stack for back navigation
    const nav = navigation as any;
    
    // Navigate to the appropriate screen based on mode
    switch (mode) {
      case 'voice':
        // Navigate to HoloVoice screen
        nav.navigate('HoloVoice');
        break;
      case 'manual':
        // Navigate to AddManualSelect screen
        nav.navigate('AddManualSelect');
        break;
      case 'barcode':
        // Runs here, like the Barcode tile: the live scanner reads digits and
        // the form saves the product. The Scan screen's barcode mode is a photo
        // scan, which is Premium.
        setSelectedMethod('select');
        handleMethodSelect('barcode');
        break;
      case 'photo':
        // Navigate to Scan screen with product mode
        nav.navigate('Scan', { mode: 'product' });
        break;
      case 'receipt':
        // Runs here, over the method list: the review list and Add to fridge
        // live on this screen, and the Scan screen's receipt mode has neither.
        setSelectedMethod('select');
        handleMethodSelect('receipt');
        break;
      case 'multi':
        // Navigate to Scan screen with multi mode
        nav.navigate('Scan', { mode: 'multi' });
        break;
    }
  }, [route.params, navigation]);

  // Reset screen to initial state on focus
  useFocusEffect(
    React.useCallback(() => {
      const params = route.params as { mode?: 'voice' | 'barcode' | 'photo' | 'receipt' | 'multi' | 'manual'; directToManual?: boolean } | undefined;
      
      // If mode is specified, don't reset anything - we're about to redirect
      if (params?.mode) {
        // Reset mode handled flag only if we need to handle a new mode
        if (!modeHandledRef.current) {
          // Don't reset - let the useEffect handle the redirect
          return;
        }
        return;
      }
      
      // Reset mode handled flag when screen gains focus without mode
      modeHandledRef.current = false;
      
      // Reset all form fields
      setName('');
      setCategory('');
      setLocation(INVENTORY_LOCATIONS.FRIDGE);
      setQuantity('');
      setUnit('pcs');
      setUnitSize('');
      setIsOpen(false);
      setExpirationDate(null);
      setPrice('');
      setIsSaving(false);

      // Re-enable auto-suggestion for the next product.
      categoryTouchedRef.current = false;
      locationTouchedRef.current = false;
      expirationTouchedRef.current = false;
      emojiTouchedRef.current = false;
      quantityTouchedRef.current = false;
      unitSizeTouchedRef.current = false;

      // Reset scan states
      setIsScanning({ photo: false, barcode: false, receipt: false });
      setShowBarcodeCamera(false);
      setReceiptItems([]);
      setShowReceiptModal(false);
      
      // Check if directToManual is true - go directly to manual form
      if (params?.directToManual) {
        setSelectedMethod('manual');
      } else {
        setSelectedMethod('select');
      }
      
      setShowFilters(false);
      setShowDatePicker(false);
      setTempDate(new Date());
      
      // Reset emoji state
      setSelectedEmoji('📦');
      setShowEmojiPicker(false);
      
      // Reset animations
      successScaleAnim.setValue(0);
      filterAnimation.setValue(0);
    }, [successScaleAnim, filterAnimation, route.params])
  );

  const availableCategories = location === INVENTORY_LOCATIONS.PANTRY || location === INVENTORY_LOCATIONS.LONG_TERM
    ? PANTRY_CATEGORIES
    : FRIDGE_CATEGORIES;

  const toggleFiltersVisibility = () => {
    const newValue = !showFilters;
    setShowFilters(newValue);
    Animated.spring(filterAnimation, {
      toValue: newValue ? 1 : 0,
      useNativeDriver: false,
      tension: 50,
      friction: 7,
    }).start();
  };

  const hasActiveFilters = location !== INVENTORY_LOCATIONS.FRIDGE || category !== '' || quantity !== '';

  // Handle name change with auto emoji detection
  const handleNameChange = (newName: string) => {
    setName(newName);
    if (!newName.trim()) return;

    // Auto-detect emoji from name, but never override an emoji the user has
    // explicitly picked.
    if (!emojiTouchedRef.current) {
      const detectedEmoji = resolveProductEmoji(newName, category);
      setSelectedEmoji(detectedEmoji);
    }

    // Auto-suggest the section (category + storage location) and a sensible
    // "1 pcs" quantity for every plan, matching the multi-select add flow so a
    // freshly created product is ready to save. Fields the user has manually
    // edited are left untouched.
    const detected = getProductCategory(newName);
    const resolvedLocation = classifyStorage({
      name: newName,
      category: detected.category,
      productLocation: detected.location as StorageLocation,
    }).location;

    if (!categoryTouchedRef.current) {
      setCategory(detected.category);
    }
    if (!locationTouchedRef.current) {
      setLocation(resolvedLocation);
    }
    if (!quantityTouchedRef.current) {
      setQuantity('1');
    }
    // Prefill the optional package size from the defaults table (weight/volume
    // only), unless the user has already typed one.
    if (!unitSizeTouchedRef.current) {
      const def = getDefaultUnitSize(newName, unit);
      setUnitSize(def != null && def > 0 ? String(def) : '');
    }

    // Expiry estimate stays a paid feature (same as the other add methods).
    if (!isPaidUser) return;
    if (!expirationTouchedRef.current) {
      const estimated = estimateExpiryDate(newName, detected.category, resolvedLocation);
      if (estimated) setExpirationDate(new Date(estimated));
    }
  };

  // Changing the unit re-prefills the package size from the defaults table
  // (unless the user already typed one). Countable units have no package size.
  const handleUnitChange = (newUnit: string) => {
    setUnit(newUnit);
    if (!unitSizeTouchedRef.current) {
      const def = getDefaultUnitSize(name, newUnit);
      setUnitSize(def != null && def > 0 ? String(def) : '');
    }
  };

  // Handle emoji selection with optional name suggestion
  const handleEmojiSelect = (emoji: string) => {
    setSelectedEmoji(emoji);
    emojiTouchedRef.current = true;
    setShowEmojiPicker(false);
    
    // If name is empty, suggest a name based on emoji
    if (!name.trim()) {
      const suggestedName = getProductNameForEmoji(emoji);
      if (suggestedName) {
        setName(suggestedName);
      }
    }
    
    // Haptic feedback
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      holoAlert(t('inventory.validation.title'), t('inventory.validation.nameRequired'));
      return;
    }
    if (!category) {
      holoAlert(t('inventory.validation.title'), t('inventory.validation.categoryRequired'));
      return;
    }
    if (!quantity || parseFloat(quantity) <= 0) {
      holoAlert(t('inventory.validation.title'), t('inventory.validation.quantityRequired'));
      return;
    }

    // When opened from the multi-select manual add flow (the "+" button), don't
    // save straight to inventory. Feed the custom product back into the current
    // selection and return to the list so the user can continue selecting and
    // then move on to the preview to add everything to the fridge.
    const flowParams = route.params as
      | { returnRoute?: string; existingSelections?: SelectedProduct[] }
      | undefined;
    if (flowParams?.returnRoute) {
      const trimmedName = name.trim();
      const customProduct: SelectedProduct = {
        id: `custom-${Date.now()}`,
        emoji: selectedEmoji || '📦',
        nameKey: trimmedName,
        defaultName: trimmedName,
        defaultUnit: (unit as SelectedProduct['defaultUnit']) || 'pcs',
        defaultLocation: location,
        defaultCategory: category,
        popularityRank: 0,
        quantity: parseFloat(quantity) || 1,
        unit,
        location,
        category,
        expirationDate: expirationDate ? expirationDate.toISOString().split('T')[0] : null,
        customEmoji: selectedEmoji || undefined,
        customName: trimmedName,
      };
      const existing = flowParams.existingSelections ?? [];
      (navigation as any).navigate(flowParams.returnRoute, {
        existingSelections: [...existing, customProduct],
      });
      return;
    }

    // Optional package size. If the user actively edited the field, honor it
    // (empty = bulk/null). Otherwise leave it `undefined` so the store applies
    // the defaults table automatically (same behavior for scanned products).
    let resolvedUnitSize: number | null | undefined;
    if (isCountUnit(unit)) {
      resolvedUnitSize = undefined;
    } else if (unitSizeTouchedRef.current) {
      const parsed = parseFloat(unitSize);
      resolvedUnitSize = unitSize.trim() && !isNaN(parsed) && parsed > 0 ? parsed : null;
    } else {
      resolvedUnitSize = undefined;
    }

    try {
      setIsSaving(true);
      const result = await addItem({
        name: name.trim(),
        category,
        location,
        quantity: parseFloat(quantity),
        unit,
        unit_size: resolvedUnitSize,
        is_open: isOpen,
        expiration_date: expirationDate ? expirationDate.toISOString().split('T')[0] : null,
        price_per_unit: price ? parseFloat(price) : null,
        // Persist through the single resolver so Home shows the same icon.
        emoji: resolveProductEmoji(name.trim(), category, selectedEmoji),
        calories_per_100g: caloriesPer100g ? parseFloat(caloriesPer100g) : null,
        protein_per_100g: proteinPer100g ? parseFloat(proteinPer100g) : null,
        fat_per_100g: fatPer100g ? parseFloat(fatPer100g) : null,
        carbs_per_100g: carbsPer100g ? parseFloat(carbsPer100g) : null,
        nutrition_source: nutritionSource,
      }, { locationSource: locationTouchedRef.current ? 'user' : 'auto' });

      // Return the user to where they were; the premium confirmation card
      // (with View / Undo) confirms exactly where the product landed.
      if (result?.justAdded) useJustAddedStore.getState().confirm([result.justAdded]);
      navigation.goBack();
    } catch (error) {
      if (isInventoryLimitError(error)) {
        setIsSaving(false);
        handleInventoryLimit(error);
        return;
      }
      console.error('Error adding item:', error);
      holoAlert(t('inventory.validation.title'), t('inventory.alerts.addItemsFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * Auto-fill form fields from detected product
   */
  const autoFillProduct = (product: {
    name: string;
    category: string;
    location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
    quantity: number;
    unit: string;
    expiration_date?: string | null;
    is_open?: boolean;
    price_per_unit?: number | null;
    calories_per_100g?: number | null;
    protein_per_100g?: number | null;
    fat_per_100g?: number | null;
    carbs_per_100g?: number | null;
    nutrition_source?: 'barcode' | 'ocr_label' | 'manual' | null;
  }) => {
    const translatedName = getTranslatedName(product.name);
    setName(translatedName);
    setCategory(product.category);
    setLocation(product.location);
    // Scanned values are authoritative; keep them from being re-derived if the
    // user later tweaks the name.
    categoryTouchedRef.current = true;
    locationTouchedRef.current = true;
    quantityTouchedRef.current = true;
    setQuantity(product.quantity.toString());
    setUnit(product.unit || 'pcs');
    setIsOpen(product.is_open || false);
    if (product.expiration_date) {
      setExpirationDate(new Date(product.expiration_date));
      expirationTouchedRef.current = true;
    }
    if (product.price_per_unit) {
      setPrice(product.price_per_unit.toString());
    }
    
    // A scanned name carries the brand and the packaging ("Bonaqua Mineral",
    // "Roshen Caramel Toffee 1kg"), so it frequently matches no product at all
    // and falls through to the category icon — water got a glass of juice,
    // caramel got a salt shaker. The dictionary reads the product out of that
    // string, so when nothing matches the scanned name, resolve from the name we
    // display rather than guessing from the category. A scanned name that does
    // match keeps its own icon: it is usually the more specific of the two
    // ("Cheddar" is a cheddar wedge, the localized "Чеддер" only generic cheese).
    if (product.name?.trim()) {
      const scanned = product.name;
      const scannedMatchesAProduct =
        getHoloIdFromKeyword(scanned) !== null || getProductIcon(scanned) !== '📦';
      setSelectedEmoji(
        resolveProductEmoji(
          scannedMatchesAProduct ? scanned : translatedName,
          (product as any).category,
        ),
      );
    }
    
    // Auto-fill nutrition facts if available
    if (product.calories_per_100g) {
      setCaloriesPer100g(product.calories_per_100g.toString());
    }
    if (product.protein_per_100g) {
      setProteinPer100g(product.protein_per_100g.toString());
    }
    if (product.fat_per_100g) {
      setFatPer100g(product.fat_per_100g.toString());
    }
    if (product.carbs_per_100g) {
      setCarbsPer100g(product.carbs_per_100g.toString());
    }
    if (product.nutrition_source) {
      setNutritionSource(product.nutrition_source);
    }
    
    // Show success animation
    Animated.sequence([
      Animated.spring(successScaleAnim, {
        toValue: 1,
        tension: 100,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.delay(1000),
      Animated.spring(successScaleAnim, {
        toValue: 0,
        tension: 100,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();
  };

  /**
   * Map a scanned item (vision response) to the Add Item form shape
   */
  const inferCategoryFromName = (name: string) => {
    return getProductCategory(name).category;
  };

  const parseQty = (qtyStr?: string) => {
    if (!qtyStr) return { qty: 1, unit: 'pcs' as string };
    const qtyMatch = qtyStr.match(/([\d,.]+)/);
    const unitMatch = qtyStr.match(/\b(kg|g|ml|l|pcs?|pieces?)\b/i);
    const qty = qtyMatch ? parseFloat(qtyMatch[1].replace(',', '.')) : 1;
    const unitRaw = unitMatch ? unitMatch[1].toLowerCase() : 'pcs';
    const unit = unitRaw === 'piece' || unitRaw === 'pieces' ? 'pcs' : unitRaw;
    return { qty: Number.isNaN(qty) ? 1 : qty, unit };
  };

  const parsePrice = (priceStr?: string | null) => {
    if (!priceStr) return null;
    const num = parseFloat(priceStr.replace(/[^0-9.]/g, ''));
    return Number.isNaN(num) ? null : num;
  };

  const mapScannedItemToProduct = (item: {
    name: string;
    quantity?: string;
    estimated_price?: string;
  }) => {
    const lower = item.name?.toLowerCase?.() || '';

    const { qty, unit } = parseQty(item.quantity);
    return {
      name: item.name || t('home.scannedItem'),
      category: inferCategoryFromName(lower),
      location: INVENTORY_LOCATIONS.PANTRY,
      quantity: qty,
      unit,
      price_per_unit: parsePrice(item.estimated_price),
    };
  };

  const mapReceiptItemToProduct = (item: ReceiptItem) => {
    const lower = item.name?.toLowerCase?.() || '';
    const { qty, unit } = parseQty(String(item.quantity) + ' ' + (item.unit || ''));
    // Detect a package size like "2 × 1L" from the receipt line; leave null when
    // nothing reliable is found (bulk fallback).
    const detectedUnitSize =
      item.unit_size ??
      detectUnitSizeFromText(`${item.name} ${item.quantity} ${item.unit ?? ''}`, unit);
    return {
      ...item,
      quantity: qty,
      unit,
      unit_size: detectedUnitSize ?? null,
      category: item.category || inferCategoryFromName(lower),
      location: item.location || INVENTORY_LOCATIONS.PANTRY,
      price_per_unit: item.price_per_unit ?? null,
    };
  };

  /**
   * Handle method selection
   */
  const handleMethodSelect = (method: 'manual' | 'photo' | 'barcode' | 'receipt' | 'voice' | 'multi' | 'shoppingList') => {
    const premiumMethods = ['voice', 'multi', 'receipt'] as const;
    const featureMap: Record<string, string> = {
      voice: 'voice.add_items',
      barcode: 'scan.barcode',
      multi: 'scan.multi_scan',
      receipt: 'scan.receipt',
      shoppingList: 'shopping.add_to_fridge',
    };
    if (method === 'barcode') {
      const barcodeCheck = canUseFeature(planId, 'scan.barcode');
      if (!barcodeCheck.allowed) {
        (navigation as any).navigate('Pricing', {
          source: 'locked_feature',
          sourceFeature: featureMap.barcode,
          requiredPlan: barcodeCheck.requiredPlan ?? getRequiredPlan('scan.barcode'),
          returnRoute: 'AddItem',
        });
        return;
      }
    }
    if ((premiumMethods as readonly string[]).includes(method) && !isPremium) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: featureMap[method],
        requiredPlan: 'premium',
        returnRoute: 'AddItem',
      });
      return;
    }
    if (method === 'shoppingList' && !canUseFeature(planId, 'shopping.add_to_fridge').allowed) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: featureMap.shoppingList,
        requiredPlan: getRequiredPlan('shopping.add_to_fridge'),
        returnRoute: 'AddItem',
      });
      return;
    }
    if (method === 'manual') {
      (navigation as any).navigate('AddManualSelect');
    } else if (method === 'voice') {
      handleVoiceInput();
    } else if (method === 'photo') {
      handleScanPhoto();
    } else if (method === 'barcode') {
      handleScanBarcode();
    } else if (method === 'receipt') {
      handleScanReceipt();
    } else if (method === 'multi') {
      handleMultiScan();
    } else if (method === 'shoppingList') {
      handleShoppingList();
    }
  };

  const handleShoppingList = () => {
    (navigation as any).navigate('ShoppingListFromAddItem');
  };

  /**
   * Handle voice input - navigates to HoloVoice screen for voice-based item adding
   */
  const handleVoiceInput = () => {
    // Navigate to HoloVoice screen (keep AddItem in stack for back navigation)
    (navigation as any).navigate('HoloVoice');
  };

  /**
   * Handle multi-scan - navigates to scan screen with multi mode
   */
  const handleMultiScan = async () => {
    if (Platform.OS === 'web') {
      holoAlert(t('inventory.camera.notAvailableTitle', 'Not Available'), t('inventory.camera.photoOnlyMobile', 'Multi-scanning is only available on mobile devices'));
      setSelectedMethod('select');
      return;
    }

    // Request camera permissions
    const { status: cameraStatus } = await ImagePicker.requestCameraPermissionsAsync();
    if (cameraStatus !== 'granted') {
      holoAlert(t('inventory.camera.permissionTitle', 'Permission Required'), t('inventory.camera.photoPermission', 'Please grant camera access to scan photos'));
      setSelectedMethod('select');
      return;
    }

    // Navigate to Scan screen with multi mode (keep AddItem in stack)
    (navigation as any).navigate('Scan', { mode: 'multi' });
  };

  /**
   * Handle photo scan - opens camera and shows preview like multi-scan
   */
  const handleScanPhoto = async () => {
    if (Platform.OS === 'web') {
      holoAlert(t('inventory.camera.notAvailableTitle'), t('inventory.camera.photoOnlyMobile'));
      setSelectedMethod('select');
      return;
    }

    // Request camera permissions
    const { status: cameraStatus } = await ImagePicker.requestCameraPermissionsAsync();
    if (cameraStatus !== 'granted') {
      holoAlert(t('inventory.camera.permissionTitle'), t('inventory.camera.photoPermission'));
      setSelectedMethod('select');
      return;
    }

    try {
      // Open camera directly
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

      if (result.canceled || !result.assets[0]) {
        setSelectedMethod('select');
        return;
      }

      setIsScanning((prev) => ({ ...prev, photo: true }));
      setShowHoloLoading(true); // Show Holo loading overlay during detection
      
      const detected = await productDetectionService.scanPhoto(result.assets[0].uri);
      
      setShowHoloLoading(false); // Hide Holo loading overlay
      setSelectedMethod('manual'); // Switch to form view
      
      if (detected) {
        autoFillProduct(detected);
        holoAlert(t('inventory.alerts.successTitle'), t('inventory.alerts.productDetected'));
      } else {
        holoAlert(t('inventory.validation.title'), t('inventory.alerts.productNotDetected'));
        setSelectedMethod('select');
      }
    } catch (error) {
      console.error('Error scanning photo:', error);
      setShowHoloLoading(false); // Hide Holo loading overlay on error
      holoAlert(t('inventory.validation.title'), t('inventory.alerts.scanPhotoFailed'));
      setSelectedMethod('select');
    } finally {
      setIsScanning((prev) => ({ ...prev, photo: false }));
    }
  };


  /**
   * Handle barcode scan
   */
  const handleScanBarcode = async () => {
    if (Platform.OS === 'web') {
      holoAlert(t('inventory.camera.notAvailableTitle'), t('inventory.camera.barcodeOnlyMobile'));
      setSelectedMethod('select');
      return;
    }

    // Opening the viewfinder is what asks for the camera — see `cameraGate`.
    // Nothing is shown, and nothing is asked of the user, in between.
    setShowBarcodeCamera(true);
  };

  /** Leaves the barcode camera for the method list. */
  const closeBarcodeCamera = () => {
    setShowBarcodeCamera(false);
    setSelectedMethod('select');
  };

  // A decline the OS will ask about again needs no screen of its own: hand the
  // method list back, and the next tap on Barcode prompts afresh.
  React.useEffect(() => {
    if (cameraGate === 'denied') closeBarcodeCamera();
  }, [cameraGate]);

  /**
   * Handle barcode scanned from camera
   * With debouncing (1 second) and haptic feedback
   */
  const handleBarcodeScanned = async (result: { type: string; data: string }) => {
    // Debounce: Ignore scans within 1 second of the last scan
    const now = Date.now();
    if (now - lastScanTimeRef.current < 1000) {
      console.log('Barcode scan debounced');
      return;
    }
    lastScanTimeRef.current = now;
    
    // Haptic feedback on scan
    if (Platform.OS !== 'web') {
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics might not be available on all devices
        console.log('Haptics not available');
      }
    }
    
    setShowBarcodeCamera(false);
    setShowHoloLoading(true);
    
    try {
      setIsScanning((prev) => ({ ...prev, barcode: true }));
      
      // Send barcode to backend for lookup (Open Food Facts + caching)
      const detected = await productDetectionService.scanBarcode(result.data);
      
      setShowHoloLoading(false); // Hide Holo loading overlay
      setSelectedMethod('manual'); // Switch to form view
      
      if (detected) {
        autoFillProduct(detected);
        holoAlert(t('inventory.alerts.successTitle'), t('inventory.alerts.productDetected'));
      } else {
        holoAlert(t('inventory.validation.title'), t('inventory.alerts.productInfoNotFound'));
      }
    } catch (error) {
      console.error('Error scanning barcode:', error);
      setShowHoloLoading(false); // Hide Holo loading overlay on error
      holoAlert(t('inventory.validation.title'), t('inventory.alerts.scanBarcodeFailed'));
      setSelectedMethod('select');
    } finally {
      setIsScanning((prev) => ({ ...prev, barcode: false }));
    }
  };

  /**
   * Handle receipt scan - opens camera
   */
  const handleScanReceipt = async () => {
    if (Platform.OS === 'web') {
      holoAlert(t('inventory.camera.notAvailableTitle'), t('inventory.camera.receiptOnlyMobile'));
      setSelectedMethod('select');
      return;
    }

    // Request camera permissions
    const { status: cameraStatus } = await ImagePicker.requestCameraPermissionsAsync();
    if (cameraStatus !== 'granted') {
      holoAlert(t('inventory.camera.permissionTitle'), t('inventory.camera.receiptPermission'));
      setSelectedMethod('select');
      return;
    }

    try {
      // Open camera directly
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

      if (result.canceled || !result.assets[0]) {
        setSelectedMethod('select');
        return;
      }

      setIsScanning((prev) => ({ ...prev, receipt: true }));
      setShowHoloLoading(true); // Show Holo loading overlay during detection
      
      const items = await productDetectionService.scanReceipt(result.assets[0].uri);
      
      setShowHoloLoading(false); // Hide Holo loading overlay
      
      if (items.length > 0) {
        const enriched = items.map(mapReceiptItemToProduct);
        setReceiptItems(enriched);
        setTimeout(() => setShowReceiptModal(true), Platform.OS === 'ios' ? SCAN_OVERLAY_DISMISS_MS : 0);
      } else {
        holoAlert(t('inventory.validation.title'), t('inventory.alerts.receiptItemsNotDetected'));
        setSelectedMethod('select');
      }
    } catch (error) {
      console.error('Error scanning receipt:', error);
      setShowHoloLoading(false); // Hide Holo loading overlay on error
      holoAlert(t('inventory.validation.title'), t('inventory.alerts.scanReceiptFailed'));
      setSelectedMethod('select');
    } finally {
      setIsScanning((prev) => ({ ...prev, receipt: false }));
    }
  };

  /**
   * Handle adding selected receipt items
   */
  const handleAddReceiptItems = async (items: ReceiptItem[]) => {
    try {
      setIsSaving(true);
      
      const added: JustAddedItem[] = [];
      for (const item of items) {
        const result = await addItem({
          name: item.name,
          category: item.category,
          location: item.location,
          quantity: item.quantity,
          unit: item.unit,
          // Detected package size from the receipt line, or undefined to let the
          // store apply the defaults table automatically.
          unit_size: item.unit_size ?? undefined,
          is_open: item.is_open || false,
          expiration_date: item.expiration_date || null,
          price_per_unit: item.price_per_unit || null,
        }, { locationSource: 'auto' });
        if (result?.justAdded) added.push(result.justAdded);
      }

      // Show success animation
      Animated.sequence([
        Animated.spring(successScaleAnim, {
          toValue: 1,
          tension: 100,
          friction: 8,
          useNativeDriver: true,
        }),
        Animated.delay(1000),
        Animated.spring(successScaleAnim, {
          toValue: 0,
          tension: 100,
          friction: 8,
          useNativeDriver: true,
        }),
      ]).start();

      useJustAddedStore.getState().confirm(added);
      navigation.goBack();
    } catch (error) {
      if (isInventoryLimitError(error)) {
        setIsSaving(false);
        handleInventoryLimit(error);
        return;
      }
      console.error('Error adding receipt items:', error);
      holoAlert(t('inventory.validation.title'), t('inventory.alerts.addItemsFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * Handle adding all receipt items
   */
  const handleAddAllReceiptItems = async () => {
    await handleAddReceiptItems(receiptItems);
  };

  // Mounted in the method list as well as the form: Scan Receipt runs straight
  // from the list, which returns before the form's JSX.
  const receiptItemsModal = (
    <ReceiptItemsModal
      visible={showReceiptModal}
      items={receiptItems}
      onClose={() => {
        setShowReceiptModal(false);
        setSelectedMethod('select');
      }}
      onAddSelected={handleAddReceiptItems}
      onAddAll={handleAddAllReceiptItems}
    />
  );

  // Redirecting state - show nothing while navigating to target screen
  if (selectedMethod === 'redirecting') {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea} />
      </ScreenBackground>
    );
  }

  // Barcode camera view — checked before method selection so the camera
  // renders even when selectedMethod is still 'select'.
  if (showBarcodeCamera) {
    if (Platform.OS === 'web') {
      return (
        <ScreenBackground>
          <SafeAreaView style={styles.safeArea}>
            <View style={styles.cameraContainer}>
              <Card style={styles.webCameraFallback} padding={spacing['2xl']}>
                <Ionicons name="camera-outline" size={64} color={colors.deepTurquoise} />
                <Text style={[styles.webCameraText, { color: colors.text }]}>
                  {t('inventory.camera.barcodeOnlyMobile')}
                </Text>
                <Button
                  title={t('common.close')}
                  onPress={() => {
                    setShowBarcodeCamera(false);
                    setSelectedMethod('select');
                  }}
                  variant="primary"
                  size="medium"
                  style={{ marginTop: spacing.lg }}
                />
              </Card>
            </View>
          </SafeAreaView>
        </ScreenBackground>
      );
    }

    // While the OS is being asked there is nothing to say, so this is the
    // viewfinder's loading state and not a card about permissions. The only
    // card is for a camera that can no longer be asked for at all.
    if (cameraGate !== 'granted') {
      return (
        <ScreenBackground>
          <SafeAreaView style={styles.safeArea}>
            <View style={styles.cameraGate}>
              {cameraGate === 'blocked' ? (
                <PermissionDenied kind="camera" onClose={closeBarcodeCamera} />
              ) : (
                <ActivityIndicator size="large" color={colors.deepTurquoise} />
              )}
            </View>
          </SafeAreaView>
        </ScreenBackground>
      );
    }

    return (
      <View style={styles.cameraContainer}>
        <CameraView
          style={styles.camera}
          barcodeScannerSettings={{
            barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'qr'],
          }}
          onBarcodeScanned={handleBarcodeScanned}
        />
        <View style={styles.cameraOverlay}>
          <TouchableOpacity
            style={styles.cameraCloseButton}
            onPress={() => {
              setShowBarcodeCamera(false);
              setSelectedMethod('select');
            }}
          >
            <Ionicons name="close" size={32} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.scanArea}>
            <View style={styles.scanFrame} />
            <Text style={styles.scanHint}>{t('inventory.camera.positionBarcode')}</Text>
          </View>
        </View>
      </View>
    );
  }

  // Method Selection Screen
  if (selectedMethod === 'select') {
    const methods = [
      {
        id: 'shoppingList' as const,
        icon: 'cart-outline',
        title: t('inventory.methodSelection.shoppingListTitle'),
        description: t('inventory.methodSelection.shoppingListDescription'),
        color: colors.deepTurquoise,
      },
      {
        id: 'manual' as const,
        icon: 'create-outline',
        title: t('inventory.methodSelection.manualTitle'),
        description: t('inventory.methodSelection.manualDescription'),
        color: colors.deepTurquoise,
      },
      {
        id: 'voice' as const,
        icon: 'mic-outline',
        title: t('inventory.methodSelection.voiceTitle'),
        description: t('inventory.methodSelection.voiceDescription'),
        color: colors.glowTurquoise,
      },
      {
        id: 'barcode' as const,
        icon: 'barcode-outline',
        title: t('inventory.methodSelection.barcodeTitle'),
        description: t('inventory.methodSelection.barcodeDescription'),
        color: colors.mintTeal,
      },
      {
        id: 'multi' as const,
        icon: 'grid-outline',
        title: t('inventory.methodSelection.multiTitle'),
        description: t('inventory.methodSelection.multiDescription'),
        color: colors.glowTurquoise,
      },
      {
        id: 'receipt' as const,
        icon: 'receipt-outline',
        title: t('inventory.methodSelection.receiptTitle'),
        description: t('inventory.methodSelection.receiptDescription'),
        color: colors.mintTeal,
      },
    ];

    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => (navigation as any).popTo('Main', { screen: 'Home' })} style={styles.closeButton}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>{t('inventory.methodSelection.title')}</Text>
            <View style={styles.placeholder} />
          </View>

          {/* Lets the guided tour auto-scroll off-screen targets into view. */}
          <TourScrollHost pageId="addItem" scrollRef={methodsScrollRef} />
          <ScrollView
            ref={methodsScrollRef}
            style={styles.scrollView}
            contentContainerStyle={styles.selectionContent}
            showsVerticalScrollIndicator={true}
            bounces={true}
            scrollEnabled={true}
            nestedScrollEnabled={true}
          >
            <View style={styles.methodsContainer}>
              {methods.map((method) => (
                <TouchableOpacity
                  key={method.id}
                  activeOpacity={0.8}
                  onPress={() => handleMethodSelect(method.id)}
                  style={styles.methodCardWrapper}
                >
                  <Card style={styles.methodCard} padding={spacing.lg}>
                    {METHOD_TOUR_ANCHORS[method.id] && (
                      <TourAnchor id={METHOD_TOUR_ANCHORS[method.id]} />
                    )}
                    <View style={styles.methodCardContent}>
                      <View
                        style={[
                          styles.methodIconContainer,
                          { backgroundColor: method.color + '20' },
                        ]}
                      >
                        <Ionicons name={method.icon as any} size={24} color={method.color} />
                      </View>
                      <View style={styles.methodTextContainer}>
                        <Text style={[styles.methodTitle, { color: colors.text }]}>
                          {method.title}
                        </Text>
                        <Text style={[styles.methodDescription, { color: colors.textSecondary }]}>
                          {method.description}
                        </Text>
                      </View>
                      <View style={styles.methodArrow}>
                        <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                      </View>
                    </View>
                  </Card>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </SafeAreaView>

        {/* Holo Loading Overlay — must be in select branch so it renders during barcode/photo/receipt scans */}
        <HoloScanLoadingOverlay
          visible={showHoloLoading}
          mainText={t('scan.loading.analyzing', 'Holo analyzing your products')}
          hintText={t('scan.loading.hint', 'This may take a few seconds')}
        />

        {receiptItemsModal}
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.keyboardAvoid}>
          {/* Lux header (17 Nov 2026): glass close, eyebrow and title. */}
          <View style={styles.header}>
            <RoundButton icon="close" label={t('common.close')} onPress={() => navigation.goBack()} testID="add-item-close" />
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={[styles.luxEyebrow, { color: colors.deepTurquoise }]}>{t('fridgeV2.title').toUpperCase()}</Text>
              <Text style={[styles.headerTitle, { color: colors.text }]}>{t('inventory.addItem')}</Text>
            </View>
            <View style={{ width: 44 }} />
          </View>

          {/* Success Animation */}
          <Animated.View
            style={[
              styles.successOverlay,
              {
                opacity: successScaleAnim,
                transform: [
                  {
                    scale: successScaleAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.8, 1],
                    }),
                  },
                ],
              },
            ]}
            pointerEvents="none"
          >
            <View style={styles.successBadge}>
              <Ionicons name="checkmark-circle" size={48} color={colors.deepTurquoise} />
              <Text style={[styles.successText, { color: colors.deepTurquoise }]}>
                {t('inventory.form.autoFilled')}
              </Text>
            </View>
          </Animated.View>

          {/* Back to selection button - only show when NOT coming from directToManual */}
          {!route.params?.directToManual && (
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => setSelectedMethod('select')}
            >
              <Ionicons name="arrow-back" size={20} color={colors.deepTurquoise} />
              <Text style={[styles.backButtonText, { color: colors.deepTurquoise }]}>
                {t('inventory.changeMethod')}
              </Text>
            </TouchableOpacity>
          )}

          <KeyboardAwareScrollView
            ref={scrollRef}
            style={styles.scrollView}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={true}
            keyboardShouldPersistTaps="handled"
            bounces={true}
            scrollEnabled={true}
            nestedScrollEnabled={true}
            {...scrollProps}
          >
          <Card style={styles.formCard} padding={spacing.xl}>
            {/* Name with Emoji */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{t('inventory.name')}</Text>
              <View style={styles.nameRow}>
                {/* Emoji Button */}
                <TouchableOpacity
                  style={[
                    styles.emojiButton,
                    {
                      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 255, 255, 0.1)',
                      borderColor: colors.divider,
                    },
                  ]}
                  onPress={() => setShowEmojiPicker(true)}
                  activeOpacity={0.8}
                >
                  <HoloEmoji emoji={selectedEmoji} name={emojiTouchedRef.current ? undefined : name} size={32} />
                </TouchableOpacity>
                
                <TextInput
                  style={[
                    styles.input,
                    styles.nameInputWithEmoji,
                    {
                      color: colors.text,
                      borderColor: colors.divider,
                      backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                    },
                  ]}
                  placeholder={t('inventory.form.namePlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                  value={name}
                  onChangeText={handleNameChange}
                  autoCapitalize="words"
                />
                
                {/* Filter Button */}
                <TouchableOpacity
                  style={[
                    styles.filterButton,
                    {
                      backgroundColor: hasActiveFilters ? colors.deepTurquoise : (isLight ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 255, 255, 0.1)'),
                      borderColor: hasActiveFilters ? colors.deepTurquoise : colors.divider,
                    },
                  ]}
                  onPress={toggleFiltersVisibility}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="options"
                    size={22}
                    color={hasActiveFilters ? '#FFFFFF' : colors.deepTurquoise}
                  />
                  {hasActiveFilters && (
                    <View style={styles.filterBadge}>
                      <Text style={styles.filterBadgeText}>
                        {(location !== INVENTORY_LOCATIONS.FRIDGE ? 1 : 0) + (category ? 1 : 0) + (quantity ? 1 : 0)}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
              {/* Holo's product base while typing: a tap fills name, emoji, nutrition and, when untouched, the section. */}
              <ProductSuggestionChips
                testID="add-item-suggestions"
                query={name}
                onPick={(product) => {
                  setName(product.name);
                  if (product.emoji) {
                    emojiTouchedRef.current = true;
                    setSelectedEmoji(product.emoji);
                  }
                  const offCategory = inventoryCategoryForOff(product.categories);
                  if (!categoryTouchedRef.current && offCategory !== INVENTORY_CATEGORIES.OTHER) {
                    setCategory(offCategory);
                    if (!locationTouchedRef.current) {
                      setLocation(classifyStorage({ name: product.name, category: offCategory, productLocation: location }).location);
                    }
                  }
                  if (product.kcal_per_100g != null) {
                    setCaloriesPer100g(String(Math.round(product.kcal_per_100g)));
                    setProteinPer100g(product.protein_per_100g != null ? String(product.protein_per_100g) : '');
                    setFatPer100g(product.fat_per_100g != null ? String(product.fat_per_100g) : '');
                    setCarbsPer100g(product.carbs_per_100g != null ? String(product.carbs_per_100g) : '');
                    setNutritionSource('database');
                  }
                }}
              />
            </View>

            {/* Filters Panel - Animated */}
            <Animated.View
              style={[
                styles.filtersContainer,
                {
                  maxHeight: filterAnimation.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, 2000],
                  }),
                  opacity: filterAnimation,
                  marginTop: filterAnimation.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, spacing.md],
                  }),
                  marginBottom: filterAnimation.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, spacing.md],
                  }),
                },
              ]}
            >
              {showFilters && (
                <>
                  {/* Location */}
                  <View style={styles.field}>
                    <Text style={[styles.label, { color: colors.textSecondary }]}>{t('inventory.form.location')}</Text>
                    <View style={styles.segmentedControl}>
                      {LOCATION_OPTIONS.map((option) => {
                        const active = location === option.key;
                        return (
                          <TouchableOpacity
                            key={option.key}
                            onPress={() => {
                              locationTouchedRef.current = true;
                              // Manual location change means manual control of
                              // the section, so stop auto-deriving the category.
                              categoryTouchedRef.current = true;
                              setLocation(option.key);
                              setCategory(''); // Reset category when location changes
                            }}
                            style={[
                              styles.segmentButton,
                              active && { backgroundColor: colors.deepTurquoise },
                            ]}
                          >
                            <Text style={styles.segmentEmoji}>{option.icon}</Text>
                            <Text
                              style={[
                                styles.segmentLabel,
                                { color: active ? '#FFFFFF' : colors.text },
                              ]}
                            >
                              {t(option.labelKey)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {/* Category */}
                  <View style={styles.field}>
                    <Text style={[styles.label, { color: colors.textSecondary }]}>{t('inventory.form.category')}</Text>
                    <View style={styles.categoryGrid}>
                      {availableCategories.map((cat) => {
                        const active = category === cat.key;
                        return (
                          <TouchableOpacity
                            key={cat.key}
                            onPress={() => {
                              categoryTouchedRef.current = true;
                              setCategory(cat.key);
                            }}
                            style={[
                              styles.categoryChip,
                              {
                                backgroundColor: active
                                  ? colors.deepTurquoise
                                  : isLight
                                  ? 'rgba(255, 255, 255, 0.65)'
                                  : 'rgba(255, 255, 255, 0.08)',
                                borderColor: active ? colors.deepTurquoise : colors.divider,
                              },
                            ]}
                          >
                              <Text
                              style={[
                                styles.categoryText,
                                { color: active ? '#FFFFFF' : colors.text },
                              ]}
                            >
                              {t(cat.labelKey)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {/* Quantity & Unit */}
                  <View style={styles.row}>
                    <View style={[styles.field, { flex: 1, marginRight: spacing.md }]}>
                      <Text style={[styles.label, { color: colors.textSecondary }]}>{t('inventory.form.quantity')}</Text>
                      <TextInput
                        style={[
                          styles.input,
                          {
                            color: colors.text,
                            borderColor: colors.divider,
                            backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                          },
                        ]}
                        placeholder="0"
                        placeholderTextColor={colors.textSecondary}
                        value={quantity}
                        onChangeText={(val) => {
                          quantityTouchedRef.current = true;
                          setQuantity(val);
                        }}
                        keyboardType="decimal-pad"
                        selectTextOnFocus
                      />
                    </View>
                    <View style={[styles.field, { flex: 1 }]}>
                      <Text style={[styles.label, { color: colors.textSecondary }]}>{t('inventory.form.unit')}</Text>
                      <View style={styles.unitPicker}>
                        {UNITS.slice(0, 4).map((u) => (
                          <TouchableOpacity
                            key={u}
                            onPress={() => handleUnitChange(u)}
                            style={[
                              styles.unitChip,
                              {
                                backgroundColor: unit === u ? colors.deepTurquoise : 'transparent',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.unitText,
                                { color: unit === u ? '#FFFFFF' : colors.text },
                              ]}
                            >
                              {translateUnit(u)}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>

                  {/* Optional package size (per unit) for weight/volume products.
                      Lets the Just Used formula tell sealed units from the open
                      one, e.g. milk "1000 ml" per bottle. */}
                  {!isCountUnit(unit) && (
                    <View style={styles.field}>
                      <Text style={[styles.label, { color: colors.textSecondary }]}>
                        {t('inventory.form.packageSizeLabel', 'Package size (per unit)')}
                      </Text>
                      <View style={styles.packageSizeRow}>
                        <TextInput
                          style={[
                            styles.input,
                            {
                              flex: 1,
                              color: colors.text,
                              borderColor: colors.divider,
                              backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                            },
                          ]}
                          placeholder={t('inventory.form.packageSizePlaceholder', 'e.g. 1000')}
                          placeholderTextColor={colors.textSecondary}
                          value={unitSize}
                          onChangeText={(val) => {
                            unitSizeTouchedRef.current = true;
                            setUnitSize(val);
                          }}
                          keyboardType="decimal-pad"
                          selectTextOnFocus
                        />
                        <Text style={[styles.packageSizeUnit, { color: colors.textSecondary }]}>
                          {translateUnit(unit)}
                        </Text>
                      </View>
                      <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
                        {t('inventory.form.packageSizeHelp', 'Size of one package. Leave empty for bulk items.')}
                      </Text>
                    </View>
                  )}
                </>
              )}
            </Animated.View>

            {/* Is Open */}
            <View style={styles.field}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>{t('inventory.form.isOpen')}</Text>
                  <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
                    {t('inventory.form.isOpenHelp')}
                  </Text>
                </View>
                <Switch
                  value={isOpen}
                  onValueChange={setIsOpen}
                  thumbColor={isOpen ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                  trackColor={{
                    false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                    true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
                  }}
                />
              </View>
            </View>

            {/* Expiration Date */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{t('inventory.form.expirationDate')}</Text>
              <TouchableOpacity
                onPress={() => {
                  if (expirationDate) {
                    setTempDate(expirationDate);
                  } else {
                    setTempDate(new Date());
                  }
                  setShowDatePicker(true);
                }}
                style={[
                  styles.dateButton,
                  {
                    borderColor: colors.divider,
                    backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                  },
                ]}
              >
                <Ionicons name="calendar-outline" size={20} color={colors.deepTurquoise} />
                <Text style={[styles.dateText, { color: expirationDate ? colors.text : colors.textSecondary }]}>
                  {expirationDate
                    ? `${expirationDate.getDate()} ${t(`common.months.${expirationDate.getMonth()}`, MONTHS[expirationDate.getMonth()])}`
                    : t('inventory.form.expirationPlaceholder')}
                </Text>
                {expirationDate && (
                  <TouchableOpacity
                    onPress={(e) => {
                      e.stopPropagation();
                      expirationTouchedRef.current = true;
                      setExpirationDate(null);
                    }}
                    style={{ marginLeft: 'auto' }}
                  >
                    <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            </View>

            {/* Price */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{t('inventory.form.pricePerUnit')}</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    color: colors.text,
                    borderColor: colors.divider,
                    backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                  },
                ]}
                placeholder="0.00"
                placeholderTextColor={colors.textSecondary}
                value={price}
                onChangeText={setPrice}
                keyboardType="decimal-pad"
              />
            </View>

            {/* Nutrition Facts (optional, collapsible) */}
            {(caloriesPer100g || proteinPer100g || fatPer100g || carbsPer100g || nutritionSource) && (
              <View style={styles.field}>
                <View style={styles.nutritionHeader}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>{t('scan.nutrition.title')} ({t('scan.nutrition.per100g')})</Text>
                </View>
                <View style={styles.nutritionGrid}>
                  {caloriesPer100g && (
                    <View style={styles.nutritionItem}>
                      <Text style={[styles.nutritionLabel, { color: colors.textSecondary }]}>{t('scan.nutrition.calories')}</Text>
                      <Text style={[styles.nutritionValue, { color: colors.text }]}>{caloriesPer100g} kcal</Text>
                    </View>
                  )}
                  {proteinPer100g && (
                    <View style={styles.nutritionItem}>
                      <Text style={[styles.nutritionLabel, { color: colors.textSecondary }]}>{t('scan.nutrition.protein')}</Text>
                      <Text style={[styles.nutritionValue, { color: colors.text }]}>{proteinPer100g}g</Text>
                    </View>
                  )}
                  {fatPer100g && (
                    <View style={styles.nutritionItem}>
                      <Text style={[styles.nutritionLabel, { color: colors.textSecondary }]}>{t('scan.nutrition.fat')}</Text>
                      <Text style={[styles.nutritionValue, { color: colors.text }]}>{fatPer100g}g</Text>
                    </View>
                  )}
                  {carbsPer100g && (
                    <View style={styles.nutritionItem}>
                      <Text style={[styles.nutritionLabel, { color: colors.textSecondary }]}>{t('scan.nutrition.carbs')}</Text>
                      <Text style={[styles.nutritionValue, { color: colors.text }]}>{carbsPer100g}g</Text>
                    </View>
                  )}
                </View>
              </View>
            )}

            {/* Save Item Button */}
            <View style={styles.saveButtonContainer}>
              <TourAnchor id="bridge.addItem.save" />
              <Button
                title={t('inventory.saveItem')}
                onPress={handleSave}
                variant="primary"
                size="medium"
                loading={isSaving}
                disabled={isSaving}
                style={styles.saveButton}
              />
            </View>
          </Card>
        </KeyboardAwareScrollView>

        <ScrollArrows {...arrowProps} />
        </View>
      </SafeAreaView>

      {/* Receipt Items Modal */}
      {receiptItemsModal}

      {/* Holo Loading Overlay */}
      <HoloScanLoadingOverlay
        visible={showHoloLoading}
        mainText={t('scan.loading.analyzing', 'Holo analyzing your products')}
        hintText={t('scan.loading.hint', 'This may take a few seconds')}
      />

      {/* Emoji Picker Modal */}
      <Modal
        visible={showEmojiPicker}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowEmojiPicker(false)}
      >
        <View style={styles.emojiPickerModal}>
          <TouchableOpacity
            style={styles.emojiPickerBackdrop}
            activeOpacity={1}
            onPress={() => setShowEmojiPicker(false)}
          />
          <View style={[styles.emojiPickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}>
            <View style={styles.emojiPickerHeader}>
              <Text style={[styles.emojiPickerTitle, { color: colors.text }]}>{t('inventory.selectIcon')}</Text>
              <TouchableOpacity
                onPress={() => setShowEmojiPicker(false)}
                style={styles.emojiPickerCloseButton}
              >
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <View style={styles.emojiPickerContent}>
              <EmojiGrid
                emojis={ALL_PICKER_EMOJI_IDS}
                selectedEmoji={selectedEmoji}
                onSelect={handleEmojiSelect}
                emojiSize={32}
                cellSize={48}
                showsVerticalScrollIndicator
                style={styles.emojiPickerContent}
                itemBaseStyle={{
                  borderRadius: 12,
                  borderWidth: 1.5,
                  borderColor: 'transparent',
                  backgroundColor: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.08)',
                }}
                selectedItemStyle={{
                  backgroundColor: colors.deepTurquoise + '30',
                  borderColor: colors.deepTurquoise,
                }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Date Picker Modal */}
      {Platform.OS === 'ios' ? (
        <Modal
          visible={showDatePicker}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowDatePicker(false)}
        >
          <TouchableOpacity
            style={styles.datePickerModal}
            activeOpacity={1}
            onPress={() => setShowDatePicker(false)}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPress={(e) => e.stopPropagation()}
              style={[styles.datePickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}
            >
              <View style={styles.datePickerHeader}>
                <TouchableOpacity
                  onPress={() => setShowDatePicker(false)}
                  style={styles.datePickerCancelButton}
                >
                  <Text style={[styles.datePickerButtonText, { color: colors.textSecondary }]}>{t('inventory.datePicker.cancel')}</Text>
                </TouchableOpacity>
                <Text style={[styles.datePickerTitle, { color: colors.text }]}>{t('inventory.datePicker.selectDate')}</Text>
                <TouchableOpacity
                  onPress={() => {
                    expirationTouchedRef.current = true;
                    setExpirationDate(null);
                    setShowDatePicker(false);
                  }}
                  style={styles.datePickerClearButton}
                >
                  <Text style={[styles.datePickerButtonText, { color: colors.deepTurquoise }]}>{t('inventory.datePicker.clear')}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.datePickerWrapper}>
                <DateTimePicker
                  value={tempDate}
                  mode="date"
                  display="spinner"
                  onChange={(event, selectedDate) => {
                    // On iOS, onChange fires continuously as user scrolls
                    // Always update tempDate with the selected date
                    if (selectedDate) {
                      setTempDate(selectedDate);
                    }
                  }}
                  minimumDate={new Date()}
                  textColor={isLight ? '#000000' : colors.text}
                  style={styles.datePicker}
                />
              </View>
              <View style={styles.datePickerFooter}>
                <Button
                  title={t('inventory.datePicker.done')}
                  onPress={() => {
                    expirationTouchedRef.current = true;
                    setExpirationDate(tempDate);
                    setShowDatePicker(false);
                  }}
                  variant="primary"
                  size="medium"
                  style={styles.datePickerDoneButton}
                />
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      ) : showDatePicker ? (
        <Modal
          visible={showDatePicker}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowDatePicker(false)}
        >
          <TouchableOpacity
            style={styles.datePickerModal}
            activeOpacity={1}
            onPress={() => setShowDatePicker(false)}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPress={(e) => e.stopPropagation()}
              style={[styles.datePickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}
            >
              <View style={styles.datePickerHeader}>
                <TouchableOpacity
                  onPress={() => setShowDatePicker(false)}
                  style={styles.datePickerCancelButton}
                >
                  <Text style={[styles.datePickerButtonText, { color: colors.textSecondary }]}>{t('inventory.datePicker.cancel')}</Text>
                </TouchableOpacity>
                <Text style={[styles.datePickerTitle, { color: colors.text }]}>{t('inventory.datePicker.selectDate')}</Text>
                <TouchableOpacity
                  onPress={() => {
                    expirationTouchedRef.current = true;
                    setExpirationDate(null);
                    setShowDatePicker(false);
                  }}
                  style={styles.datePickerClearButton}
                >
                  <Text style={[styles.datePickerButtonText, { color: colors.deepTurquoise }]}>{t('inventory.datePicker.clear')}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.datePickerWrapper}>
                <DateTimePicker
                  value={tempDate}
                  mode="date"
                  display={Platform.OS === 'web' ? 'spinner' : 'default'}
                  onChange={(event, selectedDate) => {
                    if (Platform.OS === 'android') {
                      setShowDatePicker(false);
                      if (event.type === 'set' && selectedDate) {
                        expirationTouchedRef.current = true;
                        setExpirationDate(selectedDate);
                      }
                    } else if (Platform.OS === 'web') {
                      if (selectedDate) {
                        setTempDate(selectedDate);
                      }
                    }
                  }}
                  minimumDate={new Date()}
                  textColor={isLight ? '#000000' : colors.text}
                  style={styles.datePicker}
                />
              </View>
              {Platform.OS === 'web' && (
                <View style={styles.datePickerFooter}>
                  <Button
                    title={t('inventory.datePicker.done')}
                    onPress={() => {
                      expirationTouchedRef.current = true;
                      setExpirationDate(tempDate);
                      setShowDatePicker(false);
                    }}
                    variant="primary"
                    size="medium"
                    style={styles.datePickerDoneButton}
                  />
                </View>
              )}
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      ) : null}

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
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    zIndex: 10,
  },
  closeButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '600', marginTop: 4 },
  luxEyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2.5 },
  placeholder: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing['2xl'],
  },
  selectionContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: 200,
  },
  selectionHeader: {
    alignItems: 'center',
    marginTop: spacing['2xl'],
    marginBottom: spacing['2xl'],
  },
  selectionTitle: {
    ...textStyles.h2,
    fontSize: 20,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  selectionSubtitle: {
    ...textStyles.body,
    textAlign: 'center',
    fontSize: 14,
  },
  methodsContainer: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  methodCardWrapper: {
    marginBottom: 0,
  },
  methodCard: {
    position: 'relative',
    minHeight: 88,
  },
  methodCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  methodIconContainer: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  methodTextContainer: {
    flex: 1,
    gap: spacing.xs,
  },
  methodTitle: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 0,
  },
  methodDescription: {
    ...textStyles.caption,
    fontSize: 12,
    marginTop: 0,
  },
  methodArrow: {
    flexShrink: 0,
    marginLeft: spacing.xs,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  backButtonText: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 15,
  },
  successOverlay: {
    position: 'absolute',
    top: 100,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 1000,
    pointerEvents: 'none',
  },
  successBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 24,
    padding: spacing.lg,
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  successText: {
    ...textStyles.body,
    fontWeight: '600',
    marginTop: spacing.xs,
  },
  cameraContainer: {
    flex: 1,
  },
  cameraGate: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
  },
  camera: {
    flex: 1,
  },
  cameraOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    pointerEvents: 'box-none', // Allow touches to pass through to camera
  },
  cameraCloseButton: {
    position: 'absolute',
    top: 50,
    right: 20,
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  scanArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanFrame: {
    width: 250,
    height: 150,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderRadius: 12,
  },
  scanHint: {
    color: '#FFFFFF',
    marginTop: spacing.lg,
    fontSize: 16,
    fontWeight: '600',
  },
  captureButton: {
    position: 'absolute',
    bottom: 50,
    alignSelf: 'center',
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureButtonInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
  },
  webCameraFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 300,
  },
  webCameraText: {
    ...textStyles.body,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  formCard: { borderRadius: 28, marginTop: spacing.md },
  field: {
    marginBottom: spacing['2xl'],
  },
  label: { fontSize: 11, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', marginBottom: 10 },
  subLabel: {
    ...textStyles.caption,
    marginTop: spacing.xs,
  },
  input: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14, fontSize: 15, minHeight: 52 },
  row: {
    flexDirection: 'row',
  },
  segmentedControl: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  segmentButton: {
    flex: 1,
    minWidth: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.base,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segmentEmoji: {
    fontSize: 20,
    marginRight: spacing.xs,
  },
  segmentLabel: {
    ...textStyles.caption,
    fontWeight: '600',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  categoryChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: 16,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    flexShrink: 1,
  },
  categoryText: {
    ...textStyles.caption,
    fontWeight: '500',
    flexShrink: 1,
  },
  unitPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  packageSizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  packageSizeUnit: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  unitChip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.base,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  unitText: {
    ...textStyles.caption,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.base,
  },
  dateText: {
    ...textStyles.body,
    fontSize: 15,
    flex: 1,
  },
  saveButtonContainer: {
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
  saveButton: {
    width: '100%',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
  },
  nameInput: {
    flex: 1,
  },
  filterButton: {
    width: 56,
    height: 56,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    position: 'relative',
  },
  filterBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterBadgeText: {
    color: '#32C0B5',
    fontSize: 10,
    fontWeight: '700',
  },
  filtersContainer: {
    overflow: 'hidden',
  },
  datePickerModal: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  datePickerContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: spacing.xl,
    maxHeight: '80%',
  },
  datePickerWrapper: {
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  datePicker: {
    width: '100%',
    height: 200,
  },
  datePickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.1)',
  },
  datePickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  datePickerCancelButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.base,
  },
  datePickerClearButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.base,
  },
  datePickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
  },
  datePickerFooter: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  datePickerDoneButton: {
    width: '100%',
  },
  nutritionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  nutritionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    backgroundColor: 'rgba(50, 192, 181, 0.05)',
    padding: spacing.base,
    borderRadius: 12,
  },
  nutritionItem: {
    flex: 1,
    minWidth: '45%',
    paddingVertical: spacing.xs,
  },
  nutritionLabel: {
    ...textStyles.caption,
    fontSize: 11,
    marginBottom: 2,
  },
  nutritionValue: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  // Emoji button styles
  emojiButton: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  emojiButtonText: {
    fontSize: 28,
  },
  nameInputWithEmoji: {
    flex: 1,
  },
  // Emoji picker modal styles
  emojiPickerModal: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  emojiPickerBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  emojiPickerContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: spacing.xl,
    height: 400,
  },
  emojiPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.1)',
  },
  emojiPickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  emojiPickerCloseButton: {
    padding: spacing.xs,
  },
  emojiPickerContent: {
    flex: 1,
  },
  emojiPickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: spacing.md,
    gap: spacing.sm,
    justifyContent: 'center',
    paddingBottom: spacing.xl,
  },
  emojiPickerItem: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  emojiPickerItemText: {
    fontSize: 28,
  },
});
