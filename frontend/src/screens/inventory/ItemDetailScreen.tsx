/**
 * Item Detail Screen
 * Shows detailed information about an inventory item with full edit capabilities
 */

import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Switch,
  Platform,
  Pressable,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  ScrollView as RNScrollView,
  TouchableOpacity as RNTouchableOpacity,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { AmountTextInput } from '@/components/ui/AmountTextInput';
import { ScrollView as GHScrollView, TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';

// Use gesture handler components on Android for better touch handling
const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

const PICKER_ITEM_HEIGHT = 44;

// Month names for picker
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Generate days array (1-31)
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { TrainerBubbleHost } from '@/components/trainer/bubble/TrainerBubbleHost';
import { Button } from '@/components/ui/Button';
import { TourAnchor, TourScrollHost } from '@/features/tour';
import { useTheme } from '@/hooks/useTheme';
import { useInventoryStore, normalizeUnit, type InventoryItem, type NutritionSource } from '@/store/useInventoryStore';
import { estimateGramsForUnit } from '@/utils/mealNutrition';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useSelectedItemsStore } from '@/store/useSelectedItemsStore';
import { spacing, layout, textStyles, borderRadius } from '@/theme';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { classifyStorage } from '@/utils/storageClassifier';
import { isSharedProductId } from '@/utils/productPermissions';
import { reportActionError } from '@/utils/asyncSafety';
import { normalizeUnit as canonicalizeUnit, isCountUnit } from '@/utils/amountSystem';
import { getDefaultUnitSize } from '@/utils/unitSize';
import { JUST_USED_EPSILON } from '@/utils/justUsedFormula';
import { normalizeQuantityInput } from '@/utils/usedIngredientsEdit';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { ProductSuggestionChips } from '@/components/food/ProductSuggestionChips';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { ALL_PICKER_EMOJI_IDS } from '@/components/EmojiPicker/EmojiPicker';
import { EmojiGrid } from '@/components/ui/EmojiGrid';
import { INVENTORY_CATEGORIES, INVENTORY_LOCATIONS } from '@/config/constants';
import { useProductTranslation, getCanonicalKey } from '@/hooks/useProductTranslation';
import { getProductSizeTarget } from '@/utils/productSizeInfo';
import { resolveNutritionPer100g } from '@/utils/productNutrition';
import { ProductSizeEditor } from '@/components/ui/ProductSizeEditor';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useUserStore } from '@/store/useUserStore';

// Metric units for selection
const METRIC_UNITS = ['pcs', 'g', 'kg', 'ml', 'L'] as const;
// Imperial units for selection
const IMPERIAL_UNITS = ['pcs', 'oz', 'lb', 'fl oz'] as const;
// All valid units (for validation)
const ALL_VALID_UNITS = ['pcs', 'g', 'kg', 'ml', 'L', 'oz', 'lb', 'fl oz'] as const;

// Prefill string for the optional "package size" field: the stored value when
// present, otherwise the defaults-table suggestion, otherwise empty.
function packageSizePrefill(name: string, unit: string, stored?: number | null): string {
  if (stored != null && stored > 0) return String(stored);
  const def = getDefaultUnitSize(name, canonicalizeUnit(unit));
  return def != null && def > 0 ? String(def) : '';
}

// Amounts keep at most 2 decimals, like every other quantity field, so partial
// usage never leaves floating-point crumbs in the stored quantity.
function roundAmount(value: number): number {
  return Math.round(value * 100) / 100;
}

// Nutrition inputs hold per-100 g values; an empty field means "unknown".
function nutritionPrefill(value?: number | null): string {
  if (value == null) return '';
  return String(Math.round(Number(value) * 10) / 10);
}

// Emoji picker options: the full app-wide emoji set (shared with every picker).
const EMOJI_OPTIONS = ALL_PICKER_EMOJI_IDS;

const LOCATION_OPTIONS = [
  { key: INVENTORY_LOCATIONS.FRIDGE, labelKey: 'inventory.locations.fridge', icon: '🧊' },
  { key: INVENTORY_LOCATIONS.FREEZER, labelKey: 'inventory.locations.freezer', icon: '❄️' },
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

// Helper function to get category translation key
const getCategoryTranslationKey = (category: string): string => {
  const categoryKeyMap: Record<string, string> = {
    [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 'home.categories.vegetablesFruits',
    [INVENTORY_CATEGORIES.DAIRY_EGGS]: 'home.categories.dairyEggs',
    [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 'home.categories.meatFishProtein',
    [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 'home.categories.grainsBakery',
    [INVENTORY_CATEGORIES.FATS_OILS]: 'home.categories.fatsOils',
    [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 'home.categories.readyMealsLeftovers',
    [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 'home.categories.sweetsSnacks',
    [INVENTORY_CATEGORIES.JUST_USED]: 'home.categories.justUsed',
    [INVENTORY_CATEGORIES.GRAINS_PASTA]: 'home.pantryCategories.grainsPasta',
    [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 'home.pantryCategories.legumesBeans',
    [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 'home.pantryCategories.spicesSeasonings',
    [INVENTORY_CATEGORIES.BAKING]: 'home.pantryCategories.baking',
    [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 'home.pantryCategories.cannedGoodsJars',
    [INVENTORY_CATEGORIES.DRINKS]: 'home.pantryCategories.drinks',
    [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 'home.pantryCategories.oilsVinegarSauces',
  };
  
  return categoryKeyMap[category] || '';
};

// Helper function to get location translation key  
const getLocationTranslationKey = (location: string): string => {
  const locationKeyMap: Record<string, string> = {
    'fridge': 'inventory.locations.fridge',
    'freezer': 'inventory.locations.freezer',
    'pantry': 'inventory.locations.pantry',
    'longTerm': 'inventory.locations.longTerm',
  };
  return locationKeyMap[location] || '';
};

// Get categories for a given location
const getCategoriesForLocation = (location: string) => {
  if (location === 'pantry' || location === 'longTerm') {
    return PANTRY_CATEGORIES;
  }
  return FRIDGE_CATEGORIES;
};

const VOLUME_UNITS = new Set(['ml', 'l', 'cl', 'dl', 'fl oz']);
/** Per 100 ml for products measured by volume, per 100 g for the rest. */
const isVolumeUnit = (unit?: string | null) => VOLUME_UNITS.has((unit || '').toLowerCase().trim());

/** A typed number; "2,5" is 2.5 (the decimal pad gives a comma in many locales), "12abc" is NaN. */
const parseDecimal = (raw: string): number => {
  const trimmed = raw.trim().replace(',', '.');
  return trimmed ? Number(trimmed) : NaN;
};

// Check if category is valid for location
const isCategoryValidForLocation = (category: string, location: string): boolean => {
  const validCategories = getCategoriesForLocation(location);
  return validCategories.some(c => c.key === category);
};

export const ItemDetailScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  // Field-by-field, so an inventory mutation made from another screen does not
  // re-render the detail screen and re-run the effects keyed on the item.
  const items = useInventoryStore((s) => s.items);
  const deleteItem = useInventoryStore((s) => s.deleteItem);
  const updateItem = useInventoryStore((s) => s.updateItem);
  const markItemAsUsed = useInventoryStore((s) => s.markAsUsed);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const canDeleteProduct = useFamilyStore((s) => s.canDeleteProduct);
  const ensureCanDeleteProducts = useFamilyStore((s) => s.ensureCanDeleteProducts);
  const addToSelectedItems = useSelectedItemsStore((s) => s.addItem);
  const { isImperial, translateUnit, formatWithUnit } = useMeasurementSystem();

  // Get units based on measurement system
  const VALID_UNITS = isImperial ? IMPERIAL_UNITS : METRIC_UNITS;
  
  // Get currency from user settings (default to Euro)
  const settings = useUserStore((s) => s.settings);
  const currency = settings.currency || { symbol: '€', code: 'EUR', name: 'Euro' };
  
  // Helper to safely translate unit with fallback
  const getUnitLabel = useCallback((unit: string) => {
    if (translateUnit) {
      return translateUnit(unit);
    }
    return t(`inventory.units.${unit}`, { defaultValue: unit });
  }, [translateUnit, t]);

  const { itemId, startInEditMode, returnToUsedIngredientsModal, recipeId, mergedItemIds } = route.params || {};
  const [item, setItem] = useState<InventoryItem | null>(null);
  
  // Product translation
  const { getTranslatedName } = useProductTranslation(item ? [item.name] : []);
  
  // Edit mode state
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  
  // Editable fields
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState<'fridge' | 'freezer' | 'pantry' | 'longTerm'>('fridge');
  const [editCategory, setEditCategory] = useState('');
  const [editQuantity, setEditQuantity] = useState('');
  const [editUnit, setEditUnit] = useState('pcs');
  const [editExpirationDate, setEditExpirationDate] = useState<Date | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editIsOpen, setEditIsOpen] = useState(false);
  // Nutrition per 100 g — every field is optional, empty clears the value.
  const [editCalories, setEditCalories] = useState('');
  const [editProtein, setEditProtein] = useState('');
  const [editCarbs, setEditCarbs] = useState('');
  const [editFat, setEditFat] = useState('');
  // Optional "package size" (size of one unit, in the item's own unit). Empty =
  // bulk fallback. Prefilled from the stored value or the defaults table.
  const [editUnitSize, setEditUnitSize] = useState('');
  // Per-product pack/piece size editor, opened from the size row in view mode.
  const [showSizeEditor, setShowSizeEditor] = useState(false);
  const [sizeEditCount, setSizeEditCount] = useState(0);
  // "Mark as Used" asks how much was used before consuming anything. The field
  // is prefilled with the full remaining amount, in the item's own unit, so
  // "I used everything" stays a single confirm tap.
  const [usedAmountVisible, setUsedAmountVisible] = useState(false);
  const [usedAmountInput, setUsedAmountInput] = useState('');
  const [editEmoji, setEditEmoji] = useState<string | null>(null);
  const userPickedEmoji = useRef(false);
  
  // Date picker
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedDay, setSelectedDay] = useState(1);
  const [selectedMonth, setSelectedMonth] = useState(0);
  
  // Refs for scroll pickers
  const dayScrollRef = useRef<RNScrollView>(null);
  const monthScrollRef = useRef<RNScrollView>(null);

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<RNScrollView>();
  // Edit mode and view mode render separate scroll containers, so each gets its
  // own controller rather than sharing stale metrics across the switch.
  const viewScroll = useScrollArrows<any>();
  
  // Emoji picker
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  
  // Currency picker
  const [showCurrencyPicker, setShowCurrencyPicker] = useState(false);
  const [editCurrency, setEditCurrency] = useState(currency);
  
  // Available currencies
  const AVAILABLE_CURRENCIES = useMemo(() => [
    { symbol: '€', code: 'EUR', name: 'Euro' },
    { symbol: '$', code: 'USD', name: 'US Dollar' },
    { symbol: '£', code: 'GBP', name: 'British Pound' },
    { symbol: '₴', code: 'UAH', name: 'Ukrainian Hryvnia' },
    { symbol: 'zł', code: 'PLN', name: 'Polish Zloty' },
    { symbol: 'lei', code: 'RON', name: 'Romanian Leu' },
    { symbol: '₽', code: 'RUB', name: 'Russian Ruble' },
  ], []);

  // Memoize available categories based on location
  const availableCategories = useMemo(() => {
    return getCategoriesForLocation(editLocation);
  }, [editLocation]);

  const isFamilyItem = isSharedProductId(itemId);

  useEffect(() => {
    if (itemId) {
      let foundItem: InventoryItem | undefined;

      if (isFamilyItem) {
        const originalId = itemId.replace('family_', '');
        const fi = familyItems.find((i) => i.id === originalId);
        if (fi) {
          foundItem = {
            id: itemId,
            user_id: fi.user_id,
            name: fi.name,
            category: fi.category,
            location: fi.location as InventoryItem['location'],
            quantity: fi.quantity,
            unit: fi.unit,
            is_open: fi.is_open,
            expiration_date: fi.expiration_date,
            price_per_unit: fi.price_per_unit,
            use_first_score: fi.use_first_score,
            created_at: fi.created_at,
            updated_at: fi.updated_at,
            unit_size: fi.unit_size ?? null,
            emoji: fi.emoji ?? null,
            calories_per_100g: fi.calories_per_100g ?? null,
            protein_per_100g: fi.protein_per_100g ?? null,
            fat_per_100g: fi.fat_per_100g ?? null,
            carbs_per_100g: fi.carbs_per_100g ?? null,
            nutrition_source: fi.nutrition_source ?? null,
            nutrition_ref: fi.nutrition_ref ?? null,
            nutrition_checked_at: fi.nutrition_checked_at ?? null,
            nutrition_flags: fi.nutrition_flags ?? null,
            location_source: fi.location_source ?? null,
            suggested_location: fi.suggested_location ?? null,
          };
        }
      } else {
        foundItem = items.find((i) => i.id === itemId);
        if (foundItem && mergedItemIds && mergedItemIds.length > 1) {
          const baseUnit = normalizeUnit(foundItem.unit);
          const mergedTotal = mergedItemIds.reduce((sum: number, id: string) => {
            const mi = items.find((i) => i.id === id);
            if (mi && normalizeUnit(mi.unit) === baseUnit) return sum + mi.quantity;
            return sum;
          }, 0);
          foundItem = { ...foundItem, quantity: mergedTotal };
        }
      }

      if (foundItem) {
        setItem(foundItem);
        if (!isEditing) {
          setEditName(getTranslatedName(foundItem.name));
          setEditLocation(foundItem.location);
          setEditCategory(foundItem.category);
          setEditQuantity(String(foundItem.quantity));
          setEditUnit(canonicalizeUnit(foundItem.unit));
          setEditExpirationDate(foundItem.expiration_date ? new Date(foundItem.expiration_date) : null);
          setEditPrice(foundItem.price_per_unit ? String(foundItem.price_per_unit) : '');
          setEditIsOpen(foundItem.is_open);
          setEditUnitSize(packageSizePrefill(foundItem.name, foundItem.unit, foundItem.unit_size));
          const foundNutrition = resolveNutritionPer100g(foundItem);
          setEditCalories(nutritionPrefill(foundNutrition.calories));
          setEditProtein(nutritionPrefill(foundNutrition.protein));
          setEditCarbs(nutritionPrefill(foundNutrition.carbs));
          setEditFat(nutritionPrefill(foundNutrition.fat));
          setEditEmoji(resolveProductEmoji(foundItem.name, foundItem.category, foundItem.emoji));
          userPickedEmoji.current = !!foundItem.emoji;
        }
        
        if (startInEditMode && !isFamilyItem) {
          setIsEditing(true);
        }
      } else {
        setItem(null);
      }
    } else {
      setItem(null);
    }
  }, [itemId, items, familyItems, getTranslatedName, startInEditMode, isFamilyItem, mergedItemIds]);

  // An item with no per-100 values is looked up by the server (databases
  // first, the model for Premium) and the store merges what it stored; the
  // store asks once per item per session, and never for a user who cleared
  // the values or a family member's item.
  const enrichNutrition = useInventoryStore((state) => state.enrichNutrition);
  useEffect(() => {
    if (!item || isFamilyItem) return;
    // Their product rule already answers this question.
    if (resolveNutritionPer100g(item).calories != null) return;
    void enrichNutrition([item.id]);
  }, [item, isFamilyItem, enrichNutrition]);

  // When location changes, validate category
  useEffect(() => {
    if (isEditing && editCategory && !isCategoryValidForLocation(editCategory, editLocation)) {
      setEditCategory('');
    }
  }, [editLocation, isEditing]);

  const startEditing = () => {
    if (item) {
      setEditName(getTranslatedName(item.name));
      setEditLocation(item.location);
      setEditCategory(item.category);
      setEditQuantity(String(item.quantity));
      setEditUnit(canonicalizeUnit(item.unit));
      setEditExpirationDate(item.expiration_date ? new Date(item.expiration_date) : null);
      setEditPrice(item.price_per_unit ? String(item.price_per_unit) : '');
      setEditIsOpen(item.is_open);
      setEditUnitSize(packageSizePrefill(item.name, item.unit, item.unit_size));
      setEditCalories(nutritionPrefill(nutrition?.calories));
      setEditProtein(nutritionPrefill(nutrition?.protein));
      setEditCarbs(nutritionPrefill(nutrition?.carbs));
      setEditFat(nutritionPrefill(nutrition?.fat));
      setEditEmoji(resolveProductEmoji(item.name, item.category, item.emoji));
      userPickedEmoji.current = !!item.emoji;
      setEditCurrency(currency);
      setIsEditing(true);
    }
  };

  const cancelEditing = () => {
    // If came from Used Ingredients modal, just go back - the modal will reopen via focus listener
    if (returnToUsedIngredientsModal) {
      navigation.goBack();
      return;
    }
    
    setIsEditing(false);
    if (item) {
      setEditName(getTranslatedName(item.name));
      setEditLocation(item.location);
      setEditCategory(item.category);
      setEditQuantity(String(item.quantity));
      setEditUnit(canonicalizeUnit(item.unit));
      setEditExpirationDate(item.expiration_date ? new Date(item.expiration_date) : null);
      setEditPrice(item.price_per_unit ? String(item.price_per_unit) : '');
      setEditIsOpen(item.is_open);
      setEditUnitSize(packageSizePrefill(item.name, item.unit, item.unit_size));
      setEditCalories(nutritionPrefill(nutrition?.calories));
      setEditProtein(nutritionPrefill(nutrition?.protein));
      setEditCarbs(nutritionPrefill(nutrition?.carbs));
      setEditFat(nutritionPrefill(nutrition?.fat));
      setEditEmoji(resolveProductEmoji(item.name, item.category, item.emoji));
      userPickedEmoji.current = !!item.emoji;
      setEditCurrency(currency);
    }
  };
  
  const getCurrentEmoji = () => {
    return editEmoji || resolveProductEmoji(editName, editCategory);
  };

  const validateAndSave = async () => {
    if (!editName.trim()) {
      holoAlert(t('inventory.validation.title'), t('inventory.validation.nameRequired'));
      return;
    }

    if (!editCategory) {
      holoAlert(t('inventory.validation.title'), t('inventory.validation.categoryRequired'));
      return;
    }

    if (!isCategoryValidForLocation(editCategory, editLocation)) {
      holoAlert(t('inventory.validation.title'), t('inventory.validation.categoryInvalidForLocation'));
      return;
    }

    const parsedQuantity = parseDecimal(editQuantity);
    if (isNaN(parsedQuantity) || parsedQuantity <= 0) {
      holoAlert(t('inventory.validation.title'), t('inventory.validation.quantityRequired'));
      return;
    }

    if (!ALL_VALID_UNITS.includes(editUnit as any)) {
      holoAlert(t('inventory.validation.title'), t('inventory.validation.invalidUnit'));
      return;
    }

    let parsedPrice: number | null = null;
    if (editPrice.trim()) {
      parsedPrice = parseDecimal(editPrice);
      if (isNaN(parsedPrice)) {
        holoAlert(t('inventory.validation.title'), t('inventory.validation.invalidPrice'));
        return;
      }
    }

    // Nutrition per 100 g: each field may stay empty, but a filled one has to
    // be a non-negative number.
    const parsedNutrition: Record<'calories' | 'protein' | 'carbs' | 'fat', number | null> = {
      calories: null,
      protein: null,
      carbs: null,
      fat: null,
    };
    for (const [key, raw] of [
      ['calories', editCalories],
      ['protein', editProtein],
      ['carbs', editCarbs],
      ['fat', editFat],
    ] as const) {
      if (!raw.trim()) continue;
      const value = parseDecimal(raw);
      if (isNaN(value) || value < 0) {
        holoAlert(
          t('inventory.validation.title'),
          t('inventory.validation.invalidNutrition', 'Please enter valid nutrition values'),
        );
        return;
      }
      parsedNutrition[key] = value;
    }

    // Only write nutrition when the user actually changed something. The
    // baseline is what the fields were prefilled with — the resolved values —
    // so saving an unrelated field never copies a product rule onto this item.
    // The inputs are prefilled rounded to one decimal, so anything within that
    // rounding counts as untouched.
    const sameNutrition = (input: number | null, stored?: number | null) => {
      if (input == null || stored == null) return input == null && stored == null;
      return Math.abs(input - Number(stored)) < 0.05;
    };
    const nutritionUpdates =
      sameNutrition(parsedNutrition.calories, nutrition?.calories) &&
      sameNutrition(parsedNutrition.protein, nutrition?.protein) &&
      sameNutrition(parsedNutrition.carbs, nutrition?.carbs) &&
      sameNutrition(parsedNutrition.fat, nutrition?.fat)
        ? {}
        : {
            calories_per_100g: parsedNutrition.calories,
            protein_per_100g: parsedNutrition.protein,
            carbs_per_100g: parsedNutrition.carbs,
            fat_per_100g: parsedNutrition.fat,
            nutrition_source: 'manual' as const,
            nutrition_ref: null,
            // Stamped so the lookup never refills values the user cleared.
            nutrition_checked_at: new Date().toISOString(),
          };

    // A location changed here is the user's choice: kept as is, with a safer
    // section suggested when this one is unsafe for the product.
    const locationUpdates =
      editLocation !== item!.location
        ? {
            location_source: 'user' as const,
            suggested_location: classifyStorage({
              name: editName.trim(),
              category: editCategory,
              userLocation: editLocation,
              isOpen: editIsOpen,
              quantity: parsedQuantity,
              unit: editUnit,
            }).suggestedLocation,
          }
        : {};

    let formattedExpirationDate: string | null = null;
    if (editExpirationDate) {
      const year = editExpirationDate.getFullYear();
      const month = String(editExpirationDate.getMonth() + 1).padStart(2, '0');
      const day = String(editExpirationDate.getDate()).padStart(2, '0');
      formattedExpirationDate = `${year}-${month}-${day}`;
    }

    // Optional package size: numeric only for weight/volume units, else null
    // (bulk fallback). Countable items always have a unit size of 1 piece.
    let parsedUnitSize: number | null = null;
    if (isCountUnit(editUnit)) {
      parsedUnitSize = 1;
    } else if (editUnitSize.trim()) {
      const size = parseDecimal(editUnitSize);
      parsedUnitSize = !isNaN(size) && size > 0 ? size : null;
    }

    setIsSaving(true);
    try {
      const savedEmoji = userPickedEmoji.current ? (editEmoji || null) : null;
      
      await updateItem(item!.id, {
        name: editName.trim(),
        location: editLocation,
        category: editCategory,
        quantity: parsedQuantity,
        unit: editUnit,
        unit_size: parsedUnitSize,
        expiration_date: formattedExpirationDate,
        price_per_unit: parsedPrice,
        is_open: editIsOpen,
        emoji: savedEmoji,
        ...nutritionUpdates,
        ...locationUpdates,
      });
      
      setItem({
        ...item!,
        name: editName.trim(),
        location: editLocation,
        category: editCategory,
        quantity: parsedQuantity,
        unit: editUnit,
        unit_size: parsedUnitSize,
        expiration_date: formattedExpirationDate,
        price_per_unit: parsedPrice,
        is_open: editIsOpen,
        emoji: savedEmoji,
        ...nutritionUpdates,
        ...locationUpdates,
      });
      
      setIsEditing(false);
    } catch (error) {
      holoAlert(t('errors.generic'), t('inventory.updateError'));
    } finally {
      setIsSaving(false);
    }
  };

  // Handle opening date picker
  const handleOpenDatePicker = useCallback(() => {
    // Set initial values based on existing expiry date or default to 7 days from now
    if (editExpirationDate) {
      setSelectedDay(editExpirationDate.getDate());
      setSelectedMonth(editExpirationDate.getMonth());
    } else {
      const defaultDate = new Date();
      defaultDate.setDate(defaultDate.getDate() + 7);
      setSelectedDay(defaultDate.getDate());
      setSelectedMonth(defaultDate.getMonth());
    }
    
    setShowDatePicker(true);
    
    // Scroll to selected values after modal opens
    setTimeout(() => {
      const dayIndex = editExpirationDate 
        ? editExpirationDate.getDate() - 1 
        : new Date().getDate() + 6;
      const monthIndex = editExpirationDate 
        ? editExpirationDate.getMonth() 
        : new Date().getMonth();
      
      dayScrollRef.current?.scrollTo({ y: dayIndex * PICKER_ITEM_HEIGHT, animated: false });
      monthScrollRef.current?.scrollTo({ y: monthIndex * PICKER_ITEM_HEIGHT, animated: false });
    }, 100);
  }, [editExpirationDate]);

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

  const confirmDate = useCallback(() => {
    // Auto-determine year: use current year, or next year if the date has already passed
    const now = new Date();
    let year = now.getFullYear();
    const candidateDate = new Date(year, selectedMonth, selectedDay);
    if (candidateDate < now) {
      year = year + 1;
    }
    const newDate = new Date(year, selectedMonth, selectedDay);
    setEditExpirationDate(newDate);
    setShowDatePicker(false);
  }, [selectedDay, selectedMonth]);

  const clearDate = useCallback(() => {
    setEditExpirationDate(null);
    setShowDatePicker(false);
  }, []);

  // "Nutrition · 100 g" splits into a plain title and the "100 g" scope, shown
  // as a pill next to it so no row has to repeat the unit.
  const [nutritionTitle, nutritionScope] = useMemo(() => {
    const [title, scope = ''] = t(isVolumeUnit(editUnit) ? 'inventory.nutritionPer100ml' : 'inventory.nutritionPer100g').split('·');
    return [title.trim(), scope.trim()];
  }, [t, editUnit]);

  // "Per 100 g" info tooltip (same pattern as the estimated-total info on the
  // shopping list screen)
  const [nutritionInfoVisible, setNutritionInfoVisible] = useState(false);
  const [nutritionInfoAnchor, setNutritionInfoAnchor] = useState<{ offset: number; showAbove: boolean } | null>(null);
  const nutritionInfoOpacity = useRef(new Animated.Value(0)).current;
  const nutritionInfoIconRef = useRef<View>(null);

  const openNutritionInfo = useCallback(() => {
    const show = (offset: number, showAbove: boolean) => {
      setNutritionInfoAnchor({ offset, showAbove });
      setNutritionInfoVisible(true);
      nutritionInfoOpacity.setValue(0);
      Animated.timing(nutritionInfoOpacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    };
    const windowHeight = Dimensions.get('window').height;
    if (nutritionInfoIconRef.current?.measureInWindow) {
      nutritionInfoIconRef.current.measureInWindow((_x, y, _w, h) => {
        const showAbove = y > windowHeight * 0.5;
        show(showAbove ? windowHeight - y + 8 : y + h + 8, showAbove);
      });
    } else {
      show(windowHeight * 0.4, false);
    }
  }, [nutritionInfoOpacity]);

  const closeNutritionInfo = useCallback(() => {
    Animated.timing(nutritionInfoOpacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => {
      setNutritionInfoVisible(false);
    });
  }, [nutritionInfoOpacity]);

  // How much one pack (or, for countable products, one piece) of this item is.
  // Tapping the row lets the user correct it for good — see ProductSizeEditor.
  // `sizeEditCount` re-resolves it after a save so the row updates in place.
  const sizeTarget = useMemo(
    () => (item ? getProductSizeTarget(getCanonicalKey(item.name), item.name) : null),
    [item?.name, sizeEditCount],
  );

  // The nutrition this product should show: the user's product rule wins over
  // whatever was stored with the item, unless they typed it on this item.
  const nutrition = useMemo(
    () => (item ? resolveNutritionPer100g(item) : null),
    [item, settings.productSizes, sizeEditCount],
  );
  const nutritionLookups = useInventoryStore((state) => state.nutritionLookups);
  const [nutritionBasis, setNutritionBasis] = useState<'per100' | 'total'>('per100');

  // Early return for item not found - AFTER all hooks
  if (!item) {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>{t('inventory.itemDetails')}</Text>
            <View style={styles.placeholder} />
          </View>
          <Card style={styles.emptyCard} padding={spacing['3xl']}>
            <Text style={styles.emptyEmoji}>📦</Text>
            <Text style={[styles.emptyText, { color: colors.text }]}>{t('inventory.itemNotFound')}</Text>
          </Card>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  const hasNutrition =
    nutrition != null &&
    [nutrition.calories, nutrition.protein, nutrition.carbs, nutrition.fat].some((v) => v != null);
  const lookingUpNutrition = !hasNutrition && nutritionLookups.includes(item.id);
  const nutritionNotFound = !hasNutrition && !lookingUpNutrition && item.nutrition_source === 'unavailable';
  const nutritionBasisLabel = `100 ${getUnitLabel(isVolumeUnit(item.unit) ? 'ml' : 'g')}`;
  const nutritionTotalGrams = estimateGramsForUnit(Number(item.quantity), item.unit, item.name);
  // No second option when the weight is unknown (pieces without a size) or is the 100 itself.
  const canShowNutritionTotal = nutritionTotalGrams > 0 && Math.abs(nutritionTotalGrams - 100) >= 1;
  const nutritionFactor = canShowNutritionTotal && nutritionBasis === 'total' ? nutritionTotalGrams / 100 : 1;
  // A product rule is the user's own numbers, whatever the item row says.
  const shownNutritionSource: NutritionSource | null = nutrition?.fromRule ? 'manual' : item.nutrition_source ?? null;
  const isEstimatedNutrition = shownNutritionSource === 'estimated';
  const nutritionText = (value: number | null | undefined, unit: string) =>
    value == null
      ? '—'
      : `${isEstimatedNutrition ? '≈ ' : ''}${Math.round(Number(value) * nutritionFactor)} ${unit}`;
  const kcalText = nutritionText(nutrition?.calories, t('profile.insights.kcalUnit', { defaultValue: 'kcal' }));
  const nutritionInfoText = isVolumeUnit(item.unit)
    ? t('inventory.nutritionPer100mlInfo')
    : t('inventory.nutritionPer100gInfo', 'Nutrition values are shown per 100 g.');
  const skeletonColor = isLight ? 'rgba(0, 0, 0, 0.07)' : 'rgba(255, 255, 255, 0.1)';

  // Only for a place the user picked that the rules call unsafe; never moved without this tap.
  const locationSuggestion =
    !isFamilyItem &&
    item.location_source === 'user' &&
    (item.location === 'pantry' || item.location === 'longTerm') &&
    (item.suggested_location === 'fridge' || item.suggested_location === 'freezer')
      ? { from: item.location as 'pantry' | 'longTerm', to: item.suggested_location }
      : null;

  const answerLocationSuggestion = async (move: boolean) => {
    if (!locationSuggestion) return;
    const updates: Partial<InventoryItem> = move
      ? { location: locationSuggestion.to, suggested_location: null }
      : { suggested_location: null };
    try {
      await updateItem(item.id, updates);
      setItem({ ...item, ...updates });
    } catch (error) {
      reportActionError(error, t('inventory.updateError'));
    }
  };

  const handleDelete = async () => {
    // Same shared rule as every other delete entry point.
    const { permission } = await ensureCanDeleteProducts([item as any]);
    if (!permission.allowed) {
      holoAlert(
        t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
        t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
      );
      return;
    }

    holoAlert(
      t('inventory.deleteConfirmTitle'),
      isFamilyItem
        ? t('profile.family.deleteOthersConfirmMessage', 'The owner of each shared product will be notified that you deleted it.')
        : t('inventory.deleteConfirmMessage', { name: getTranslatedName(item.name) }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteItem(item.id);
              navigation.goBack();
            } catch (error) {
              const message = (error as Error)?.message === 'FAMILY_DELETE_FORBIDDEN'
                ? t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this.")
                : t('inventory.deleteError');
              reportActionError(error, message);
            }
          },
        },
      ]
    );
  };

  const handleUseForRecipe = () => {
    // Add item to selected items store (same as cooking icon in CategoryItemsScreen)
    addToSelectedItems(item);
    // Navigate back so user can see the SelectedItemsBar
    navigation.goBack();
  };

  // The card can show a quantity merged from duplicate rows, so the used amount
  // has to be spent across exactly those rows rather than the base row alone.
  const getUsageRows = (): InventoryItem[] => {
    if (mergedItemIds && mergedItemIds.length > 1) {
      const baseUnit = normalizeUnit(item.unit);
      const rows = mergedItemIds
        .map((id: string) => items.find((i) => i.id === id))
        .filter((i?: InventoryItem): i is InventoryItem => !!i && normalizeUnit(i.unit) === baseUnit);
      if (rows.length > 0) return rows;
    }
    return [item];
  };

  // Fully consuming is the long-standing behavior: the row moves to the
  // "Just Used" shelf and the screen closes.
  const consumeWholeItem = async () => {
    try {
      for (const row of getUsageRows()) {
        await markItemAsUsed(row.id);
      }
      navigation.goBack();
    } catch (error) {
      holoAlert(t('errors.generic'), t('inventory.useError'));
    }
  };

  const handleMarkUsed = () => {
    // Degenerate quantities have nothing to split, so skip straight to the
    // full-consume path.
    if (!(item.quantity > 0)) {
      consumeWholeItem();
      return;
    }
    setUsedAmountInput(String(roundAmount(item.quantity)));
    setUsedAmountVisible(true);
  };

  const closeUsedAmountPrompt = () => {
    setUsedAmountVisible(false);
    setUsedAmountInput('');
  };

  const handleConfirmUsedAmount = async () => {
    const remaining = item.quantity;
    const parsed = normalizeQuantityInput(usedAmountInput);
    // Invalid (empty/0/negative) keeps the prompt open, like the other quantity
    // editors; anything above the remaining amount is capped at it.
    if (parsed == null) return;
    const used = Math.min(parsed, remaining);

    closeUsedAmountPrompt();

    if (remaining - used < JUST_USED_EPSILON) {
      await consumeWholeItem();
      return;
    }

    // Partial usage: a plain decrement, so the product keeps its place, status
    // and expiry. Applied locally first, then synced in the background.
    setItem({ ...item, quantity: roundAmount(remaining - used) });
    try {
      let rest = used;
      for (const row of getUsageRows()) {
        if (rest < JUST_USED_EPSILON) break;
        if (row.quantity - rest < JUST_USED_EPSILON) {
          rest -= row.quantity;
          await markItemAsUsed(row.id);
        } else {
          await updateItem(row.id, { quantity: roundAmount(row.quantity - rest) });
          rest = 0;
        }
      }
    } catch (error) {
      setItem({ ...item, quantity: remaining });
      holoAlert(t('errors.generic'), t('inventory.useError'));
    }
  };

  const getExpirationStatus = () => {
    if (!item.expiration_date) return { label: t('inventory.noExpirationDate'), color: colors.textSecondary };
    
    const expDate = new Date(item.expiration_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysDiff = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    
    if (daysDiff < 0) {
      return { label: t('inventory.expired', { days: Math.abs(daysDiff) }), color: colors.critical };
    } else if (daysDiff <= 3) {
      return { label: t('inventory.expiresIn', { days: daysDiff }), color: colors.warning };
    } else {
      return { label: t('inventory.expiresIn', { days: daysDiff }), color: colors.fresh };
    }
  };

  const status = getExpirationStatus();

  // Render Edit Mode
  if (isEditing) {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <View style={styles.keyboardAvoid}>
            {/* Header */}
            <View style={styles.header}>
              <TouchableOpacity onPress={cancelEditing} style={styles.backButton}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
              <Text style={[styles.headerTitle, { color: colors.text }]}>{t('common.edit')}</Text>
              <View style={styles.placeholder} />
            </View>

            <KeyboardAwareScrollView
              ref={scrollRef}
              style={styles.scrollView}
              contentContainerStyle={styles.editContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              bounces={Platform.OS === 'ios'}
              overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
              nestedScrollEnabled={true}
              {...scrollProps}
            >
              {/* Basics Section - Name & Emoji */}
              <Card style={styles.sectionCard} padding={spacing.xl}>
                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.text }]}>{t('inventory.name')}</Text>
                  <View style={styles.nameRow}>
                    <TouchableOpacity
                      onPress={() => setShowEmojiPicker(true)}
                      style={[
                        styles.emojiButton,
                        {
                          borderColor: colors.divider,
                          backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                        },
                      ]}
                    >
                      <HoloEmoji emoji={getCurrentEmoji()} name={userPickedEmoji.current ? undefined : editName} size={48} />
                    </TouchableOpacity>
                    <TextInput
                      style={[
                        styles.input,
                        styles.nameInput,
                        {
                          color: colors.text,
                          borderColor: colors.divider,
                          backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                        },
                      ]}
                      value={editName}
                      onChangeText={(text) => {
                        setEditName(text);
                        if (!userPickedEmoji.current) {
                          setEditEmoji(null);
                        }
                      }}
                      placeholder={t('inventory.form.namePlaceholder')}
                      placeholderTextColor={colors.textSecondary}
                    />
                  </View>
                  {/* Holo's product base while typing: a tap fills name, emoji and per-100 g nutrition. */}
                  <ProductSuggestionChips
                    testID="item-detail-suggestions"
                    query={editName}
                    onPick={(product) => {
                      setEditName(product.name);
                      if (product.emoji) {
                        userPickedEmoji.current = true;
                        setEditEmoji(product.emoji);
                      }
                      if (product.kcal_per_100g != null) {
                        setEditCalories(nutritionPrefill(product.kcal_per_100g));
                        setEditProtein(nutritionPrefill(product.protein_per_100g));
                        setEditCarbs(nutritionPrefill(product.carbs_per_100g));
                        setEditFat(nutritionPrefill(product.fat_per_100g));
                      }
                    }}
                  />
                </View>
              </Card>

              {/* Storage Section - Location & Category */}
              <Card style={styles.sectionCard} padding={spacing.xl}>
                {/* Location */}
                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.text }]}>{t('inventory.location')}</Text>
                  <View style={styles.segmentedControl}>
                    {LOCATION_OPTIONS.map((option) => {
                      const active = editLocation === option.key;
                      return (
                        <TouchableOpacity
                          key={option.key}
                          onPress={() => setEditLocation(option.key as any)}
                          style={[
                            styles.segmentButton,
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
                          <HoloEmoji emoji={option.icon} size={32} />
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
                <View style={[styles.field, { marginBottom: 0 }]}>
                  <Text style={[styles.label, { color: colors.text }]}>{t('inventory.category')}</Text>
                  <View style={styles.categoryGrid}>
                    {availableCategories.map((cat) => {
                      const active = editCategory === cat.key;
                      return (
                        <TouchableOpacity
                          key={cat.key}
                          onPress={() => setEditCategory(cat.key)}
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
              </Card>

              {/* Quantity Section */}
              <Card style={styles.sectionCard} padding={spacing.xl}>
                <View style={styles.row}>
                  <View style={[styles.field, { flex: 1, marginRight: spacing.md, marginBottom: 0 }]}>
                    <Text style={[styles.label, { color: colors.text }]}>{t('inventory.quantity')}</Text>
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
                      value={editQuantity}
                      onChangeText={setEditQuantity}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                    />
                  </View>
                  <View style={[styles.field, { flex: 1, marginBottom: 0 }]}>
                    <Text style={[styles.label, { color: colors.text }]}>{t('inventory.unit')}</Text>
                    <View style={styles.unitPicker}>
                      {VALID_UNITS.map((u) => (
                        <TouchableOpacity
                          key={u}
                          onPress={() => setEditUnit(u)}
                          style={[
                            styles.unitChip,
                            {
                              backgroundColor: editUnit === u ? colors.deepTurquoise : 'transparent',
                              borderColor: editUnit === u ? colors.deepTurquoise : colors.divider,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.unitText,
                              { color: editUnit === u ? '#FFFFFF' : colors.text },
                            ]}
                          >
                            {getUnitLabel(u)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>

                {/* Optional package size (per unit) for weight/volume products.
                    Lets the Just Used formula tell sealed units from the open
                    one, e.g. milk "1000 ml" per bottle. */}
                {!isCountUnit(editUnit) && (
                  <View style={[styles.field, { marginTop: spacing.lg, marginBottom: 0 }]}>
                    <Text style={[styles.label, { color: colors.text }]}>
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
                        value={editUnitSize}
                        onChangeText={setEditUnitSize}
                        keyboardType="decimal-pad"
                        selectTextOnFocus
                      />
                      <Text style={[styles.packageSizeUnit, { color: colors.textSecondary }]}>
                        {getUnitLabel(editUnit)}
                      </Text>
                    </View>
                    <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
                      {t('inventory.form.packageSizeHelp', 'Size of one package. Leave empty for bulk items.')}
                    </Text>
                  </View>
                )}
              </Card>

              {/* Status Section - Is Open */}
              <Card style={styles.sectionCard} padding={spacing.xl}>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: colors.text, marginBottom: spacing.xs }]}>{t('inventory.isOpen')}</Text>
                    <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
                      {t('inventory.form.isOpenHelp')}
                    </Text>
                  </View>
                  <Switch
                    value={editIsOpen}
                    onValueChange={setEditIsOpen}
                    thumbColor={editIsOpen ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                    trackColor={{
                      false: isLight ? '#D0D0D0' : 'rgba(255, 255, 255, 0.1)',
                      true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
                    }}
                    ios_backgroundColor={isLight ? '#D0D0D0' : undefined}
                    style={{ transform: [{ scale: 0.9 }] }}
                  />
                </View>
              </Card>

              {/* Dates Section - Expiration */}
              <Card style={styles.sectionCard} padding={spacing.xl}>
                <View style={[styles.field, { marginBottom: 0 }]}>
                  <Text style={[styles.label, { color: colors.text }]}>{t('inventory.expirationDate')}</Text>
                  <TouchableOpacity
                    onPress={handleOpenDatePicker}
                    style={[
                      styles.dateButton,
                      {
                        borderColor: colors.divider,
                        backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                      },
                    ]}
                  >
                    <Ionicons name="calendar-outline" size={20} color={colors.deepTurquoise} />
                    <Text style={[styles.dateText, { color: editExpirationDate ? colors.text : colors.textSecondary }]}>
                      {editExpirationDate
                        ? `${editExpirationDate.getDate()} ${t(`common.months.${editExpirationDate.getMonth()}`, MONTHS[editExpirationDate.getMonth()])}`
                        : t('inventory.form.expirationPlaceholder')}
                    </Text>
                    {editExpirationDate && (
                      <TouchableOpacity
                        onPress={() => setEditExpirationDate(null)}
                        style={{ marginLeft: 'auto' }}
                      >
                        <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                </View>
              </Card>

              {/* Price Section */}
              <Card style={styles.sectionCard} padding={spacing.xl}>
                <View style={[styles.field, { marginBottom: 0 }]}>
                  <Text style={[styles.label, { color: colors.text }]}>{t('inventory.pricePerUnit')}</Text>
                  <View style={styles.priceRow}>
                    <RNTouchableOpacity
                      onPress={() => setShowCurrencyPicker(true)}
                      activeOpacity={0.7}
                      style={[
                        styles.currencyBadge,
                        { backgroundColor: isLight ? 'rgba(50, 192, 181, 0.1)' : 'rgba(50, 192, 181, 0.2)' }
                      ]}
                    >
                      <Text style={[styles.currencyText, { color: colors.deepTurquoise }]}>{editCurrency.symbol}</Text>
                    </RNTouchableOpacity>
                    <TextInput
                      style={[
                        styles.input,
                        styles.priceInput,
                        {
                          color: colors.text,
                          borderColor: colors.divider,
                          backgroundColor: isLight ? '#FFFFFF' : colors.charcoal,
                        },
                      ]}
                      placeholder="0.00"
                      placeholderTextColor={colors.textSecondary}
                      value={editPrice}
                      onChangeText={setEditPrice}
                      keyboardType="decimal-pad"
                    />
                  </View>
                </View>
              </Card>

              {/* Nutrition Section - per 100 g */}
              <Card style={styles.sectionCard} padding={spacing.xl}>
                <View style={styles.nutritionEditHeader}>
                  <Text style={[styles.label, { color: colors.text, marginBottom: 0 }]}>
                    {nutritionTitle}
                  </Text>
                  {!!nutritionScope && (
                    <View
                      style={[
                        styles.nutritionScopePill,
                        {
                          backgroundColor: isLight
                            ? 'rgba(50, 192, 181, 0.1)'
                            : 'rgba(50, 192, 181, 0.16)',
                        },
                      ]}
                    >
                      <Text style={[styles.nutritionScopeText, { color: colors.deepTurquoise }]}>
                        {nutritionScope}
                      </Text>
                    </View>
                  )}
                </View>

                {([
                  {
                    key: 'calories',
                    label: t('scan.nutrition.calories', 'Calories'),
                    unit: t('profile.insights.kcalUnit', { defaultValue: 'kcal' }),
                    value: editCalories,
                    onChangeText: setEditCalories,
                  },
                  {
                    key: 'protein',
                    label: t('scan.nutrition.protein', 'Protein'),
                    unit: getUnitLabel('g'),
                    value: editProtein,
                    onChangeText: setEditProtein,
                  },
                  {
                    key: 'carbs',
                    label: t('scan.nutrition.carbs', 'Carbs'),
                    unit: getUnitLabel('g'),
                    value: editCarbs,
                    onChangeText: setEditCarbs,
                  },
                  {
                    key: 'fat',
                    label: t('scan.nutrition.fat', 'Fat'),
                    unit: getUnitLabel('g'),
                    value: editFat,
                    onChangeText: setEditFat,
                  },
                ] as const).map((macro) => (
                  <View key={macro.key} style={styles.nutritionEditRow}>
                    <Text
                      style={[styles.nutritionEditLabel, { color: colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      {macro.label}
                    </Text>
                    <TextInput
                      style={[styles.nutritionEditInput, { color: colors.text }]}
                      placeholder="—"
                      placeholderTextColor={colors.textTertiary}
                      value={macro.value}
                      onChangeText={macro.onChangeText}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      underlineColorAndroid="transparent"
                    />
                    <Text style={[styles.nutritionEditUnit, { color: colors.textTertiary }]}>
                      {macro.unit}
                    </Text>
                  </View>
                ))}
                {hasNutrition && shownNutritionSource && shownNutritionSource !== 'manual' && (
                  <Text style={[styles.nutritionNote, { color: colors.textSecondary }]}>
                    {t('inventory.nutritionState.editNote')}
                  </Text>
                )}
              </Card>

              {/* Save/Cancel Buttons - at bottom of scroll content */}
              <View style={styles.scrollButtons}>
                <Button
                  title={t('common.save')}
                  onPress={validateAndSave}
                  variant="primary"
                  size="medium"
                  style={styles.saveButton}
                  disabled={isSaving}
                />
                <Button
                  title={t('common.cancel')}
                  onPress={cancelEditing}
                  variant="ghost"
                  size="medium"
                  style={styles.cancelButton}
                  textStyle={{ color: colors.text }}
                  disabled={isSaving}
                />
              </View>

              {/* Bottom safe area spacing */}
              <View style={{ height: spacing['3xl'] }} />
            </KeyboardAwareScrollView>

            <ScrollArrows {...arrowProps} />
          </View>
        </SafeAreaView>

        {/* Date Picker Modal */}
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
              onPress={() => {}}
              style={[styles.datePickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}
            >
              <View style={styles.datePickerHeader}>
                <TouchableOpacity
                  onPress={clearDate}
                  style={styles.datePickerCancelButton}
                >
                  <Text style={[styles.datePickerButtonText, { color: colors.textSecondary }]}>{t('inventory.datePicker.clear')}</Text>
                </TouchableOpacity>
                <Text style={[styles.datePickerTitle, { color: colors.text }]}>{t('inventory.datePicker.selectDate')}</Text>
                <TouchableOpacity
                  onPress={confirmDate}
                  style={styles.datePickerClearButton}
                >
                  <Text style={[styles.datePickerButtonText, { color: colors.deepTurquoise }]}>{t('inventory.datePicker.done')}</Text>
                </TouchableOpacity>
              </View>

              {/* Picker Content */}
              <View style={styles.datePickerContent}>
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

        {/* Emoji Picker Modal */}
        <Modal
          visible={showEmojiPicker}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowEmojiPicker(false)}
        >
          <View style={styles.datePickerModal}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setShowEmojiPicker(false)}
            />
            <View
              style={[styles.emojiPickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}
            >
              <View style={styles.datePickerHeader}>
                <TouchableOpacity
                  onPress={() => setShowEmojiPicker(false)}
                  style={styles.datePickerCancelButton}
                >
                  <Text style={[styles.datePickerButtonText, { color: colors.textSecondary }]}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <Text style={[styles.datePickerTitle, { color: colors.text }]}>{t('inventory.selectIcon')}</Text>
                <TouchableOpacity
                  onPress={() => {
                    userPickedEmoji.current = false;
                    setEditEmoji(null);
                    setShowEmojiPicker(false);
                  }}
                  style={styles.datePickerClearButton}
                >
                  <Text style={[styles.datePickerButtonText, { color: colors.deepTurquoise }]}>{t('inventory.autoIcon')}</Text>
                </TouchableOpacity>
              </View>
              <EmojiGrid
                emojis={EMOJI_OPTIONS}
                selectedEmoji={editEmoji}
                onSelect={(emoji) => {
                  userPickedEmoji.current = true;
                  setEditEmoji(emoji);
                  setShowEmojiPicker(false);
                }}
                emojiSize={44}
                highlightColor={colors.deepTurquoise + '30'}
              />
            </View>
          </View>
        </Modal>

        {/* Currency Picker Modal */}
        <Modal
          visible={showCurrencyPicker}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowCurrencyPicker(false)}
        >
          <RNTouchableOpacity
            style={styles.datePickerModal}
            activeOpacity={1}
            onPress={() => setShowCurrencyPicker(false)}
          >
            <RNTouchableOpacity
              activeOpacity={1}
              onPress={() => {}}
              style={[styles.currencyPickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}
            >
              <View style={styles.datePickerHeader}>
                <RNTouchableOpacity
                  onPress={() => setShowCurrencyPicker(false)}
                  style={styles.datePickerCancelButton}
                >
                  <Text style={[styles.datePickerButtonText, { color: colors.textSecondary }]}>{t('common.cancel')}</Text>
                </RNTouchableOpacity>
                <Text style={[styles.datePickerTitle, { color: colors.text }]}>{t('inventory.selectCurrency', 'Select Currency')}</Text>
                <View style={styles.datePickerClearButton} />
              </View>
              <RNScrollView 
                style={styles.currencyScrollView}
                showsVerticalScrollIndicator={false}
              >
                {AVAILABLE_CURRENCIES.map((curr) => (
                  <RNTouchableOpacity
                    key={curr.code}
                    onPress={() => {
                      setEditCurrency(curr);
                      setShowCurrencyPicker(false);
                    }}
                    style={[
                      styles.currencyOption,
                      editCurrency.code === curr.code && { backgroundColor: colors.deepTurquoise + '20' },
                    ]}
                  >
                    <Text style={[styles.currencyOptionSymbol, { color: colors.deepTurquoise }]}>{curr.symbol}</Text>
                    <View style={styles.currencyOptionInfo}>
                      <Text style={[styles.currencyOptionCode, { color: colors.text }]}>{curr.code}</Text>
                      <Text style={[styles.currencyOptionName, { color: colors.textSecondary }]}>{curr.name}</Text>
                    </View>
                    {editCurrency.code === curr.code && (
                      <Ionicons name="checkmark" size={20} color={colors.deepTurquoise} />
                    )}
                  </RNTouchableOpacity>
                ))}
              </RNScrollView>
            </RNTouchableOpacity>
          </RNTouchableOpacity>
        </Modal>
      </ScreenBackground>
    );
  }

  // Render View Mode (existing design)
  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>{t('inventory.itemDetails')}</Text>
          {isFamilyItem ? (
            <View style={styles.placeholder} />
          ) : (
            <TouchableOpacity onPress={startEditing} style={styles.editButton}>
              <Ionicons name="pencil" size={20} color={colors.text} />
              <TourAnchor id="itemDetail.edit" />
            </TouchableOpacity>
          )}
        </View>

        <TourScrollHost pageId="itemDetail" scrollRef={viewScroll.scrollRef} />
        <ScrollView
          ref={viewScroll.scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          bounces={Platform.OS === 'ios'}
          overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled={true}
          {...viewScroll.scrollProps}
        >
          <Card style={styles.detailCard} padding={spacing['2xl']}>
            {/* Name and Icon */}
            <View style={styles.itemHeader}>
              <View style={styles.itemHeaderLeft}>
                <Text style={[styles.itemName, { color: colors.text }]}>{getTranslatedName(item.name)}</Text>
                <Text style={[styles.itemCategory, { color: colors.textSecondary }]}>
                  {getCategoryTranslationKey(item.category) ? t(getCategoryTranslationKey(item.category)) : item.category} · {getLocationTranslationKey(item.location) ? t(getLocationTranslationKey(item.location)) : item.location}
                </Text>
              </View>
              <HoloEmoji emoji={resolveProductEmoji(item.name, item.category, item.emoji)} size={64} />
            </View>

            {locationSuggestion && (
              <View
                style={[
                  styles.locationHint,
                  {
                    backgroundColor: isLight ? 'rgba(0, 0, 0, 0.03)' : 'rgba(255, 255, 255, 0.04)',
                    borderColor: colors.divider,
                  },
                ]}
              >
                <Text style={[styles.locationHintText, { color: colors.text }]}>
                  {t(`inventory.locationHint.${locationSuggestion.to}`)}
                </Text>
                <View style={styles.locationHintActions}>
                  <Button
                    title={t(`inventory.locationHint.moveTo.${locationSuggestion.to}`)}
                    onPress={() => answerLocationSuggestion(true)}
                    variant="primary"
                    size="small"
                    style={styles.locationHintButton}
                  />
                  <Button
                    title={t(`inventory.locationHint.keepIn.${locationSuggestion.from}`)}
                    onPress={() => answerLocationSuggestion(false)}
                    variant="secondary"
                    size="small"
                    style={styles.locationHintButton}
                  />
                </View>
              </View>
            )}

            {/* Quantity */}
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{t('inventory.quantity')}</Text>
              <Text style={[styles.detailValue, { color: colors.text }]}>
                {formatWithUnit(item.quantity, item.unit)}
              </Text>
            </View>

            {/* How much one pack/piece is. Tap to correct it for this product
                everywhere, not just this row. */}
            {sizeTarget && (sizeTarget.userAmount != null || sizeTarget.catalogAmount != null) && (
              <RNTouchableOpacity
                style={styles.detailRow}
                onPress={() => setShowSizeEditor(true)}
                activeOpacity={0.7}
              >
                <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                  {sizeTarget.kind === 'piece'
                    ? t('productSizes.onePiece', { defaultValue: 'One piece' })
                    : t('productSizes.onePack', { defaultValue: 'One pack' })}
                </Text>
                <View style={styles.sizeRowValue}>
                  <Text
                    style={[
                      styles.detailValue,
                      { color: sizeTarget.userAmount != null ? colors.deepTurquoise : colors.text },
                    ]}
                  >
                    {sizeTarget.userAmount != null
                      ? formatWithUnit(sizeTarget.userAmount, sizeTarget.unit)
                      : `≈ ${formatWithUnit(sizeTarget.catalogAmount as number, sizeTarget.unit)}`}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </View>
              </RNTouchableOpacity>
            )}

            {/* Status */}
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{t('inventory.status')}</Text>
              <View style={styles.statusRow}>
                {item.is_open && (
                  <View style={[styles.badge, { backgroundColor: colors.warning + '20' }]}>
                    <Text style={[styles.badgeText, { color: colors.warning }]}>{t('inventory.open')}</Text>
                  </View>
                )}
                {item.use_first_score > 20 && (
                  <View style={[styles.badge, { backgroundColor: colors.deepTurquoise + '20' }]}>
                    <Text style={[styles.badgeText, { color: colors.deepTurquoise }]}>{t('inventory.useFirst')}</Text>
                  </View>
                )}
              </View>
            </View>

            {/* Expiration */}
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{t('inventory.expiration')}</Text>
              <Text style={[styles.expirationValue, { color: status.color }]}>
                {status.label}
              </Text>
            </View>

            {/* Expiration Date (if exists) */}
            {item.expiration_date && (
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{t('inventory.expirationDate')}</Text>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  {(() => { const d = new Date(item.expiration_date); return `${d.getDate()} ${t(`common.months.${d.getMonth()}`, MONTHS[d.getMonth()])}`; })()}
                </Text>
              </View>
            )}

            {/* Nutrition per 100 g / 100 ml or for the whole quantity. Also shown while the
                server looks it up, and when it found nothing reliable. */}
            {(hasNutrition || lookingUpNutrition || nutritionNotFound) && (
              <View style={[styles.detailRow, styles.nutritionRow]}>
                <View style={styles.nutritionHeader}>
                  <View style={styles.nutritionLabelRow}>
                    <Text style={[styles.detailLabel, { color: colors.textSecondary, marginRight: 0 }]}>
                      {t('inventory.nutritionPer100g').split('·')[0].trim()}
                    </Text>
                    <Pressable
                      ref={nutritionInfoIconRef}
                      onPress={openNutritionInfo}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={nutritionInfoText}
                    >
                      <View
                        style={[
                          styles.nutritionInfoIcon,
                          { borderColor: isLight ? 'rgba(50,192,181,0.5)' : 'rgba(50,192,181,0.45)' },
                        ]}
                      >
                        <Text style={[styles.nutritionInfoIconText, { color: colors.deepTurquoise }]}>i</Text>
                      </View>
                    </Pressable>
                  </View>
                  {hasNutrition && canShowNutritionTotal ? (
                    <View
                      style={[
                        styles.nutritionBasisSwitch,
                        { backgroundColor: isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.06)' },
                      ]}
                    >
                      {(['per100', 'total'] as const).map((basis) => {
                        const selected = nutritionBasis === basis;
                        const amount = formatWithUnit(item.quantity, item.unit);
                        return (
                          <Pressable
                            key={basis}
                            onPress={() => setNutritionBasis(basis)}
                            hitSlop={{ top: 6, bottom: 6 }}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            accessibilityLabel={
                              basis === 'per100'
                                ? t('inventory.nutritionState.showPer100', { basis: nutritionBasisLabel })
                                : t('inventory.nutritionState.showTotal', { amount })
                            }
                            style={[
                              styles.nutritionBasisOption,
                              selected && {
                                backgroundColor: isLight ? 'rgba(50, 192, 181, 0.1)' : 'rgba(50, 192, 181, 0.16)',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.nutritionScopeText,
                                { color: selected ? colors.deepTurquoise : colors.textSecondary },
                              ]}
                            >
                              {basis === 'per100' ? nutritionBasisLabel : amount}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : hasNutrition ? (
                    <Text style={[styles.detailValue, { color: colors.text }]}>{kcalText}</Text>
                  ) : nutritionNotFound ? (
                    <Text style={[styles.detailValue, { color: colors.textTertiary }]}>—</Text>
                  ) : (
                    <View style={[styles.nutritionSkeleton, { backgroundColor: skeletonColor }]} />
                  )}
                </View>
                {hasNutrition && canShowNutritionTotal && (
                  <Text style={[styles.detailValue, styles.nutritionKcalLine, { color: colors.text }]}>{kcalText}</Text>
                )}
                {(hasNutrition || lookingUpNutrition) && (
                  <View style={styles.macroRow}>
                    {[
                      { label: t('scan.nutrition.protein', 'Protein'), value: nutrition?.protein },
                      { label: t('scan.nutrition.carbs', 'Carbs'), value: nutrition?.carbs },
                      { label: t('scan.nutrition.fat', 'Fat'), value: nutrition?.fat },
                    ].map((macro, index) => (
                      <React.Fragment key={macro.label}>
                        {index > 0 && <View style={styles.macroDivider} />}
                        <View style={styles.macroCol}>
                          {hasNutrition ? (
                            <Text style={[styles.macroValue, { color: colors.text }]}>
                              {nutritionText(macro.value, getUnitLabel('g'))}
                            </Text>
                          ) : (
                            <View style={[styles.nutritionSkeleton, { backgroundColor: skeletonColor }]} />
                          )}
                          <Text style={[styles.macroLabel, { color: colors.textSecondary }]}>
                            {macro.label}
                          </Text>
                        </View>
                      </React.Fragment>
                    ))}
                  </View>
                )}
                {hasNutrition && isEstimatedNutrition && (
                  <Text style={[styles.nutritionNote, { color: colors.textSecondary }]}>
                    {t('inventory.nutritionState.estimateNote')}
                  </Text>
                )}
                {lookingUpNutrition && (
                  <Text style={[styles.nutritionNote, { color: colors.textSecondary }]}>
                    {t('inventory.nutritionState.lookingUp', { basis: nutritionBasisLabel })}
                  </Text>
                )}
                {nutritionNotFound && (
                  <>
                    <Text style={[styles.nutritionNote, { color: colors.textSecondary }]}>
                      {t('inventory.nutritionState.notFound')}
                    </Text>
                    {!isFamilyItem && (
                      <Button
                        title={t('inventory.nutritionState.addFromPack')}
                        onPress={startEditing}
                        variant="secondary"
                        size="small"
                        style={styles.nutritionAddButton}
                      />
                    )}
                  </>
                )}
                <TourAnchor id="itemDetail.nutrition" />
              </View>
            )}

            {/* Price */}
            {item.price_per_unit && (
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{t('inventory.price')}</Text>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  {currency.symbol}{(item.price_per_unit * item.quantity).toFixed(2)}
                </Text>
              </View>
            )}
            <TourAnchor id="itemDetail.card" />
          </Card>

          {/* Actions — a shared product only offers Delete, and only when the
              family group's permission allows this user to remove it. */}
          {isFamilyItem ? (
            canDeleteProduct(item as any).allowed && (
              <View style={styles.actions}>
                <Button
                  title={t('inventory.deleteItem')}
                  onPress={handleDelete}
                  variant="ghost"
                  size="medium"
                  style={{
                    ...styles.actionButton,
                    borderWidth: 1,
                    borderColor: colors.scheme === 'dark'
                      ? 'rgba(255, 107, 107, 0.4)'
                      : 'rgba(255, 107, 107, 0.5)',
                  }}
                  textStyle={{ color: colors.critical }}
                />
              </View>
            )
          ) : (
          <View style={styles.actions}>
            <Button
              title={t('inventory.useForRecipe')}
              onPress={handleUseForRecipe}
              variant="primary"
              size="medium"
              style={styles.actionButton}
            />
            <Button
              title={t('inventory.markAsUsed')}
              onPress={handleMarkUsed}
              variant="primary"
              size="medium"
              tourAnchorId="itemDetail.markUsed"
              style={{
                ...styles.actionButton,
                  backgroundColor: colors.graphiteNight,
                        shadowColor: '#1E1E1E',
                        shadowOffset: { width: 0, height: 4 },
                shadowOpacity: colors.scheme === 'dark' ? 0.3 : 0.2,
                        shadowRadius: 12,
                        elevation: 4,
              }}
              textStyle={{
                color: colors.whiteGlacier,
              }}
            />
            <Button
              title={t('inventory.deleteItem')}
              onPress={handleDelete}
              variant="ghost"
              size="medium"
              style={{
                ...styles.actionButton,
                  borderWidth: 1,
                  borderColor: colors.scheme === 'dark'
                    ? 'rgba(255, 107, 107, 0.4)'
                    : 'rgba(255, 107, 107, 0.5)',
              }}
              textStyle={{
                color: colors.critical,
              }}
            />
          </View>
          )}
        </ScrollView>

        <ScrollArrows {...viewScroll.arrowProps} />

        {showSizeEditor && sizeTarget && (
          <ProductSizeEditor
            target={sizeTarget}
            onClose={() => setShowSizeEditor(false)}
            onSaved={() => setSizeEditCount((n) => n + 1)}
          />
        )}

        {/* "MARK AS USED" — HOW MUCH WAS USED */}
        <Modal
          visible={usedAmountVisible}
          transparent
          animationType="fade"
          onRequestClose={closeUsedAmountPrompt}
        >
          <KeyboardAvoidingView
            style={styles.usedAmountKeyboardAvoid}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <RNTouchableOpacity
              style={styles.usedAmountOverlay}
              activeOpacity={1}
              onPress={closeUsedAmountPrompt}
            >
              <RNTouchableOpacity activeOpacity={1} onPress={() => {}} style={styles.usedAmountCardWrapper}>
                <View
                  style={[
                    styles.usedAmountCard,
                    { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal },
                  ]}
                >
                  <Text style={[styles.usedAmountTitle, { color: colors.text }]}>
                    {t('inventory.usedAmountTitle')}
                  </Text>

                  <View style={styles.usedAmountRow}>
                    <AmountTextInput
                      style={[
                        styles.usedAmountInput,
                        { color: colors.text, borderColor: colors.divider },
                      ]}
                      value={usedAmountInput}
                      onChangeText={(text) => setUsedAmountInput(text.replace(/[^0-9.,]/g, ''))}
                      keyboardType="decimal-pad"
                      autoFocus
                    />
                    <Text style={[styles.usedAmountUnit, { color: colors.textSecondary }]}>
                      {getUnitLabel(canonicalizeUnit(item.unit))}
                    </Text>
                  </View>

                  <View style={styles.usedAmountActions}>
                    <RNTouchableOpacity
                      style={[
                        styles.usedAmountButton,
                        styles.usedAmountCancelButton,
                        { borderColor: colors.divider },
                      ]}
                      onPress={closeUsedAmountPrompt}
                    >
                      <Text style={[styles.usedAmountButtonText, { color: colors.textSecondary }]}>
                        {t('common.cancel')}
                      </Text>
                    </RNTouchableOpacity>

                    <RNTouchableOpacity
                      style={[styles.usedAmountButton, { backgroundColor: colors.deepTurquoise }]}
                      onPress={handleConfirmUsedAmount}
                    >
                      <Text style={[styles.usedAmountButtonText, { color: '#FFFFFF' }]}>
                        {t('inventory.markAsUsed')}
                      </Text>
                    </RNTouchableOpacity>
                  </View>
                </View>
              </RNTouchableOpacity>
            </RNTouchableOpacity>
          </KeyboardAvoidingView>
        </Modal>

        {/* NUTRITION PER 100 G INFO TOOLTIP */}
        <Modal
          visible={nutritionInfoVisible}
          transparent={true}
          animationType="none"
          onRequestClose={closeNutritionInfo}
        >
          <Pressable style={styles.nutritionInfoOverlay} onPress={closeNutritionInfo}>
            <Animated.View
              style={[
                styles.nutritionInfoTooltip,
                nutritionInfoAnchor?.showAbove
                  ? { bottom: nutritionInfoAnchor.offset }
                  : { top: nutritionInfoAnchor?.offset ?? 0 },
                { opacity: nutritionInfoOpacity },
              ]}
            >
              <View style={styles.nutritionInfoClip}>
                {Platform.OS === 'ios' ? (
                  <BlurView intensity={50} tint={isLight ? 'light' : 'dark'}>
                    <View style={[styles.nutritionInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(18,18,18,0.55)' }]}>
                      <Text style={[styles.nutritionInfoText, { color: colors.textSecondary }]}>
                        {nutritionInfoText}
                      </Text>
                    </View>
                  </BlurView>
                ) : (
                  <View style={[styles.nutritionInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(24,26,28,0.97)' }]}>
                    <Text style={[styles.nutritionInfoText, { color: colors.textSecondary }]}>
                      {nutritionInfoText}
                    </Text>
                  </View>
                )}
              </View>
            </Animated.View>
          </Pressable>
        </Modal>
      </SafeAreaView>
      <TrainerBubbleHost page={{ place: 'fridgeItem', itemName: item?.name }} />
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
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...textStyles.h1,
    fontSize: 24,
  },
  placeholder: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing['4xl'] + 50,
  },
  editContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
  },
  detailCard: {
    borderRadius: borderRadius.extraLarge,
    marginBottom: spacing['2xl'],
  },
  sectionCard: {
    borderRadius: borderRadius.extraLarge,
    marginBottom: spacing.base,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing['2xl'],
  },
  itemHeaderLeft: {
    flex: 1,
    marginRight: spacing.md,
  },
  itemName: {
    ...textStyles.h2,
    fontSize: 22,
    marginBottom: spacing.xs,
  },
  itemCategory: {
    ...textStyles.body,
    marginBottom: 0,
  },
  itemIcon: {
    fontSize: 44,
    lineHeight: 52,
    textAlign: 'right',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128, 128, 128, 0.1)',
  },
  detailLabel: {
    ...textStyles.body,
    flexShrink: 0,
    marginRight: spacing.md,
  },
  detailValue: {
    ...textStyles.bodyLarge,
    fontWeight: '600',
  },
  sizeRowValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  nutritionRow: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  nutritionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nutritionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: spacing.md,
  },
  nutritionInfoIcon: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nutritionInfoIconText: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '600',
    fontStyle: 'italic',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  usedAmountKeyboardAvoid: {
    flex: 1,
  },
  usedAmountOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  usedAmountCardWrapper: {
    width: '100%',
    maxWidth: 340,
  },
  usedAmountCard: {
    width: '100%',
    minWidth: 300,
    borderRadius: 20,
    padding: spacing.lg,
  },
  usedAmountTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  usedAmountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  usedAmountInput: {
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 26,
    width: 120,
    height: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 0,
  },
  usedAmountUnit: {
    ...textStyles.bodyLarge,
    fontWeight: '600',
  },
  usedAmountActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  usedAmountButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
  },
  usedAmountCancelButton: {
    borderWidth: 1,
  },
  usedAmountButtonText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  nutritionInfoOverlay: {
    flex: 1,
  },
  nutritionInfoTooltip: {
    position: 'absolute',
    left: spacing.lg,
    maxWidth: 320,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.35)',
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  nutritionInfoClip: {
    borderRadius: 15,
    overflow: 'hidden',
  },
  nutritionInfoInner: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  nutritionInfoText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
  },
  macroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  macroCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  macroDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    backgroundColor: 'rgba(128, 128, 128, 0.25)',
    marginVertical: 2,
  },
  macroValue: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  macroLabel: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  expirationValue: {
    ...textStyles.body,
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
    flexWrap: 'wrap',
  },
  statusRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
  },
  actions: {
    gap: spacing.md,
  },
  actionButton: {
    width: '100%',
  },
  emptyCard: {
    alignItems: 'center',
    borderRadius: borderRadius.extraLarge,
    margin: layout.screenPaddingLarge,
  },
  emptyEmoji: {
    fontSize: 64,
    marginBottom: spacing.lg,
  },
  emptyText: {
    ...textStyles.h2,
    textAlign: 'center',
  },
  // Edit mode styles - matching AddItemScreen
  field: {
    marginBottom: spacing['2xl'],
  },
  label: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  subLabel: {
    ...textStyles.caption,
    marginTop: spacing.xs,
  },
  input: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: borderRadius.medium,
    padding: spacing.lg,
    fontSize: 15,
    minHeight: 56,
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
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
  },
  nameInput: {
    flex: 1,
  },
  emojiButton: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.medium,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiDisplay: {
    fontSize: 32,
    lineHeight: 36,
    textAlign: 'center',
  },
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
    paddingVertical: Platform.OS === 'android' ? 12 : spacing.md,
    paddingHorizontal: spacing.base,
    borderRadius: borderRadius.medium,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: 'transparent',
    minHeight: Platform.OS === 'android' ? 44 : 40,
  },
  segmentEmoji: {
    fontSize: 20,
    marginRight: spacing.xs,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  segmentLabel: {
    ...textStyles.caption,
    fontWeight: '600',
    textAlign: 'center',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  categoryChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: borderRadius.medium,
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
  unitChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: borderRadius.small,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  unitText: {
    ...textStyles.caption,
    fontWeight: '500',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: borderRadius.medium,
    padding: spacing.lg,
    gap: spacing.base,
  },
  dateText: {
    ...textStyles.body,
    fontSize: 15,
    flex: 1,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  currencyBadge: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyText: {
    fontSize: 20,
    fontWeight: '600',
  },
  priceInput: {
    flex: 1,
  },
  nutritionEditHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  nutritionScopePill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: borderRadius.small,
  },
  nutritionScopeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  nutritionBasisSwitch: {
    flexDirection: 'row',
    borderRadius: borderRadius.round,
    padding: 2,
  },
  nutritionBasisOption: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: borderRadius.round,
  },
  nutritionKcalLine: {
    alignSelf: 'flex-end',
    marginTop: spacing.xs,
  },
  nutritionSkeleton: {
    width: 44,
    height: 12,
    borderRadius: 6,
  },
  nutritionNote: {
    ...textStyles.caption,
    marginTop: spacing.sm,
  },
  nutritionAddButton: {
    marginTop: spacing.md,
  },
  locationHint: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: borderRadius.medium,
    borderWidth: 1,
  },
  locationHintText: {
    ...textStyles.body,
  },
  locationHintActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  locationHintButton: {
    flex: 1,
  },
  nutritionEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128, 128, 128, 0.2)',
  },
  nutritionEditLabel: {
    ...textStyles.body,
    fontSize: 15,
    flex: 1,
    marginRight: spacing.md,
  },
  nutritionEditInput: {
    ...textStyles.bodyLarge,
    fontWeight: '600',
    // Flexes so the whole right half of the row is a tap target, not just the digits.
    flex: 1,
    minWidth: 64,
    paddingVertical: spacing.sm,
    paddingHorizontal: 0,
    textAlign: 'right',
  },
  nutritionEditUnit: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '500',
    width: 38,
    marginLeft: spacing.sm,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  // Scroll buttons (at bottom of scroll content)
  scrollButtons: {
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
  saveButton: {
    width: '100%',
  },
  cancelButton: {
    width: '100%',
  },
  // Date picker modal
  datePickerModal: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  datePickerContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
  },
  datePickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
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
    paddingHorizontal: spacing.sm,
  },
  datePickerClearButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  datePickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  datePickerContent: {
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
  // Emoji picker styles
  emojiPickerContainer: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    paddingBottom: spacing.xl,
    maxHeight: '60%',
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
    borderRadius: borderRadius.small,
  },
  emojiOptionText: {
    fontSize: 28,
  },
  // Currency picker styles
  currencyPickerContainer: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    paddingBottom: spacing.xl,
    maxHeight: '50%',
  },
  currencyScrollView: {
    maxHeight: 300,
  },
  currencyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  currencyOptionSymbol: {
    fontSize: 24,
    fontWeight: '600',
    width: 40,
    textAlign: 'center',
  },
  currencyOptionInfo: {
    flex: 1,
    marginLeft: spacing.md,
  },
  currencyOptionCode: {
    fontSize: 16,
    fontWeight: '600',
  },
  currencyOptionName: {
    fontSize: 13,
    marginTop: 2,
  },
});
