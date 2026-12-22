/**
 * Category Items Screen
 * Shows all items in a specific category displayed in shelves
 */

import { takeFreeUse } from '@/features/films/freeDailyUses';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  StatusBar,
  ActivityIndicator,
  Dimensions,
  Pressable,
  Animated,
  FlatList,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useShallow } from 'zustand/react/shallow';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';

const HEADER_TITLE_MAX_WIDTH = Dimensions.get('window').width - 148;
import { ScrollView as GHScrollView, TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';

// Use gesture handler components on Android for better touch handling in horizontal scroll
const HScrollView = Platform.OS === 'android' ? GHScrollView : ScrollView;
const HTouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : TouchableOpacity;
import { SafeAreaView, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Card } from '@/components/ui/Card';
import { Shelf } from '@/components/ui/Shelf';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useInventoryStore, normalizeProductName, getProductMergeKey, normalizeUnit, withEnrichedNutrition } from '@/store/useInventoryStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useJustAddedStore, isItemJustAdded } from '@/store/useJustAddedStore';
import { useSelectedItemsStore } from '@/store/useSelectedItemsStore';
import { useDeleteItemsStore } from '@/store/useDeleteItemsStore';
import { useRecipeStore, normalizeRecipe } from '@/store/useRecipeStore';
import { searchRecipeLibrary } from '@/services/recipeLibraryApi';
import { enrichForRecipeSearch, getProductCategory } from '@/utils/productDetection';
import { recipeUsesAllSelectedProducts } from '@/utils/requiredProducts';
import { resolveSectionKey } from '@/utils/sectionPlacement';
import { isSharedProductId } from '@/utils/productPermissions';
import { reportActionError } from '@/utils/asyncSafety';
import { useLanguageStore } from '@/store/useLanguageStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SelectedItemsBar } from '@/components/ui/SelectedItemsBar';
import { spacing, layout, textStyles } from '@/theme';
import { INVENTORY_CATEGORIES, INVENTORY_LOCATIONS } from '@/config/constants';
import type { InventoryItem } from '@/store/useInventoryStore';
import { getProductIcon } from '@/utils/productIcons';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { wrapProductName } from '@/utils/wrapProductName';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { ProductShelfCard, productShelfCardStyles } from '@/components/ui/ProductShelfCard';
import { MemberBadge } from '@/components/family/MemberBadge';
import { ServingsModal } from '@/components/ui/ServingsModal';
import { LogMealConfirmModal } from '@/components/ui/LogMealConfirmModal';
import { AmountTextInput } from '@/components/ui/AmountTextInput';
import { trackRecipeCooked } from '@/services/insightEventTracker';
import { computeUsedItemsNutrition, scalePortion, usedItemsPortionNutrition, type PortionNutrition } from '@/utils/mealNutrition';
import { amountInItemUnit } from '@/utils/unitSize';
import { normalizeQuantityInput } from '@/utils/usedIngredientsEdit';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { EmojiPicker } from '@/components/EmojiPicker/EmojiPicker';
import type { EmojiEntry } from '@/lib/emoji/emojiManifest';
import { Button } from '@/components/ui/Button';
import type { RecipeFilters, FavoriteCategoryConfig } from '@/components/ui/SelectedItemsBar';
import { useAuthStore } from '@/store/useAuthStore';
import { generateHoloRecipeFromIngredients, HoloRecipeNotPossibleError } from '@/services/holoRecipeGenerator';
import { useUserStore } from '@/store/useUserStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useHoloStore } from '@/store/useHoloStore';
import type { Recipe } from '@/store/useRecipeStore';
import { useGiftOpens } from '@/features/subscription/useEntitlement';

type StorageKey = 'fridge' | 'pantry' | 'freezer' | 'longTerm';

interface CategoryConfig {
  key: string;
  icon: string;
  nameKey?: string;
  label?: string;
}

const FRIDGE_CATEGORIES: CategoryConfig[] = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, icon: '🥬', nameKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, icon: '🥛', nameKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, icon: '🍱', nameKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, icon: '🍞', nameKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, icon: '🫒', nameKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, icon: '🍣', nameKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, icon: '🍫', nameKey: 'home.categories.sweetsSnacks' },
  { key: INVENTORY_CATEGORIES.JUST_USED, icon: '🔄', nameKey: 'home.categories.justUsed' },
];

const PANTRY_CATEGORIES: CategoryConfig[] = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, icon: '🍌', nameKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, icon: '🍚', nameKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, icon: '🫘', nameKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, icon: '🧂', nameKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, icon: '🍰', nameKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, icon: '🥫', nameKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, icon: '☕️', nameKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, icon: '🫙', nameKey: 'home.pantryCategories.oilsVinegarSauces' },
];

const FREEZER_CATEGORIES: CategoryConfig[] = [
  { key: 'frozen_protein', icon: '🐟', nameKey: 'home.freezerCategories.frozenProtein' },
  { key: 'frozen_veg', icon: '🥦', nameKey: 'home.freezerCategories.frozenVeg' },
  { key: 'frozen_meals', icon: '🍮', nameKey: 'home.freezerCategories.frozenMeals' },
  { key: 'desserts', icon: '🍨', nameKey: 'home.freezerCategories.desserts' },
  { key: 'ice', icon: '🧊', nameKey: 'home.freezerCategories.ice' },
];

const LONG_TERM_CATEGORIES: CategoryConfig[] = [
  { key: 'bulk_storage', icon: '📦', nameKey: 'home.longTermCategories.bulkStorage' },
  { key: 'ferments', icon: '🥒', nameKey: 'home.longTermCategories.ferments' },
  { key: 'preserves', icon: '🍯', nameKey: 'home.longTermCategories.preserves' },
  { key: 'emergency', icon: '🧺', nameKey: 'home.longTermCategories.emergency' },
];

const STORAGE_CATEGORY_MAP: Record<StorageKey, CategoryConfig[]> = {
  fridge: FRIDGE_CATEGORIES,
  pantry: PANTRY_CATEGORIES,
  freezer: FREEZER_CATEGORIES,
  longTerm: LONG_TERM_CATEGORIES,
};

const METRIC_UNITS = ['pcs', 'g', 'kg', 'ml', 'L'];
const IMPERIAL_UNITS = ['pcs', 'oz', 'lb', 'fl oz'];

const EDIT_LOCATION_OPTIONS = [
  { key: 'fridge', labelKey: 'home.storage.fridge', icon: '🧊' },
  { key: 'freezer', labelKey: 'home.storage.freezer', icon: '❄️' },
  { key: 'pantry', labelKey: 'home.storage.pantry', icon: '🥫' },
  { key: 'longTerm', labelKey: 'home.storage.longTerm', icon: '📦' },
] as const;

const EDIT_FRIDGE_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, labelKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, labelKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, labelKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, labelKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, labelKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, labelKey: 'home.categories.sweetsSnacks' },
];

const EDIT_PANTRY_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, labelKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, labelKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, labelKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, labelKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, labelKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, labelKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, labelKey: 'home.pantryCategories.oilsVinegarSauces' },
];

const ALL_CATEGORY_CONFIGS: { key: string; icon: string; nameKey: string }[] = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, icon: '🥬', nameKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, icon: '🥛', nameKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, icon: '🍱', nameKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, icon: '🍞', nameKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, icon: '🫒', nameKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, icon: '🍣', nameKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, icon: '🍫', nameKey: 'home.categories.sweetsSnacks' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, icon: '🍚', nameKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, icon: '🫘', nameKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, icon: '🧂', nameKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, icon: '🍰', nameKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, icon: '🥫', nameKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, icon: '☕️', nameKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, icon: '🫙', nameKey: 'home.pantryCategories.oilsVinegarSauces' },
  { key: 'other', icon: '📦', nameKey: 'home.categories.other' },
];

export const CategoryItemsScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const insets = useSafeAreaInsets();
  // Field-by-field selectors: subscribing to a whole store re-renders this
  // screen, and every shelf on it, whenever any unrelated field of that store
  // changes — a loading flag flipping included.
  const items = useInventoryStore((s) => s.items);
  const deleteBatch = useInventoryStore((s) => s.deleteBatch);
  const updateItem = useInventoryStore((s) => s.updateItem);
  const markAsUsed = useInventoryStore((s) => s.markAsUsed);
  const fetchItems = useInventoryStore((s) => s.fetchItems);
  const storeDeleteItem = useInventoryStore((s) => s.deleteItem);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const showFamilyItems = useFamilyStore((s) => s.showFamilyItems);
  const ensureCanDeleteProducts = useFamilyStore((s) => s.ensureCanDeleteProducts);
  // Subscribe to "just added" stamps so freshly-added products show a label.
  const justAddedItemStamps = useJustAddedStore((s) => s.itemStamps);
  // Memoized: a fresh object here would invalidate every memoized shelf row on
  // each render of this screen.
  const justAddedStoreView = useMemo(
    () => ({ itemStamps: justAddedItemStamps }) as any,
    [justAddedItemStamps],
  );
  const selectedItems = useSelectedItemsStore((s) => s.selectedItems);
  const toggleItem = useSelectedItemsStore((s) => s.toggleItem);
  const addItem = useSelectedItemsStore((s) => s.addItem);
  const removeItem = useSelectedItemsStore((s) => s.removeItem);
  const clearSelection = useSelectedItemsStore((s) => s.clearSelection);
  const { formatWithUnit, isImperial, translateUnit } = useMeasurementSystem();
  const user = useAuthStore((s) => s.user);
  
  const [isGeneratingRecipe, setIsGeneratingRecipe] = useState(false);
  const [isGeneratingHoloRecipe, setIsGeneratingHoloRecipe] = useState(false);
  const isPremium = useUserStore((s) => s.isPremium);
  const planId = useSubscriptionStore((s) => s.planId);
  const isPaidUser = planId !== 'free';
  // Family members are entitled to recipe generation just like Premium. Rely on
  // the resolved plan id (source of truth used across the app) in addition to the
  // legacy isPremium flag, which can lag for family members whose own settings
  // differ from their plan.
  const canGenerateRecipes = isPremium || planId === 'premium';
  // Matching against the curated recipe base is sold on Standard too
  // (`recipes.base_match_from_products`); only AI generation is Premium-only.
  const canMatchRecipes = canGenerateRecipes || planId === 'standard';
  const holoChefGift = useGiftOpens('recipes.ai_generate_from_products');
  const personality = useHoloStore((s) => s.personality);

  // Favorites state (shared with Home via AsyncStorage)
  const [favoriteCategories, setFavoriteCategories] = useState<string[]>([]);
  const [showFavorites, setShowFavorites] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('@holo_fridge:favorite_categories').then(stored => {
      if (stored) {
        try { setFavoriteCategories(JSON.parse(stored)); } catch {}
      }
    });
  }, []);

  const favoriteCategoryConfigs = useMemo(() => {
    const configs: FavoriteCategoryConfig[] = [];
    for (const [sk, cats] of Object.entries(STORAGE_CATEGORY_MAP)) {
      for (const cat of cats) {
        if (favoriteCategories.includes(cat.key)) {
          configs.push({ key: cat.key, icon: cat.icon, nameKey: cat.nameKey, label: cat.label, storageKey: sk });
        }
      }
    }
    return configs;
  }, [favoriteCategories]);

  const handleFavoritePress = useCallback((categoryKey: string) => {
    setShowFavorites(false);
    let targetStorage: string | null = null;
    for (const [sk, cats] of Object.entries(STORAGE_CATEGORY_MAP)) {
      if (cats.some(c => c.key === categoryKey)) { targetStorage = sk; break; }
    }
    if (categoryKey === route.params?.category && targetStorage === route.params?.location) return;
    navigation.goBack();
    if (targetStorage && targetStorage !== route.params?.location) {
      setTimeout(() => {
        (navigation as any).navigate('CategoryItems', { category: categoryKey, location: targetStorage });
      }, 150);
    } else {
      setTimeout(() => {
        (navigation as any).navigate('CategoryItems', { category: categoryKey, location: targetStorage || route.params?.location });
      }, 150);
    }
  }, [navigation, route.params?.category, route.params?.location]);

  // Make My Recipe modal state
  const [showMakeMyRecipeModal, setShowMakeMyRecipeModal] = useState(false);
  const [makeMyRecipeSelectedItems, setMakeMyRecipeSelectedItems] = useState<Set<string>>(new Set());
  const [isMarkingAsUsed, setIsMarkingAsUsed] = useState(false);
  const [showMakeMyRecipeLoading, setShowMakeMyRecipeLoading] = useState(false);
  const [showMakeMyRecipeServings, setShowMakeMyRecipeServings] = useState(false);
  const [makeMyRecipeServingsValue, setMakeMyRecipeServingsValue] = useState<number | null>(null);
  const [showMakeMyRecipeLogConfirm, setShowMakeMyRecipeLogConfirm] = useState(false);
  const isDark = colors.scheme === 'dark';
  const isLight = colors.scheme === 'light';

  // "Per 100 g" info tooltip in the Make My Recipe expanded panel — same
  // pattern as the nutrition block on the Item Details screen. Only one row
  // can be expanded at a time, so a single icon ref is enough.
  const [makeMyRecipeNutritionInfoVisible, setMakeMyRecipeNutritionInfoVisible] = useState(false);
  const [makeMyRecipeNutritionInfoAnchor, setMakeMyRecipeNutritionInfoAnchor] = useState<{ offset: number; showAbove: boolean } | null>(null);
  const makeMyRecipeNutritionInfoOpacity = useRef(new Animated.Value(0)).current;
  const makeMyRecipeNutritionInfoIconRef = useRef<View>(null);

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  const openMakeMyRecipeNutritionInfo = useCallback(() => {
    const show = (offset: number, showAbove: boolean) => {
      setMakeMyRecipeNutritionInfoAnchor({ offset, showAbove });
      setMakeMyRecipeNutritionInfoVisible(true);
      makeMyRecipeNutritionInfoOpacity.setValue(0);
      Animated.timing(makeMyRecipeNutritionInfoOpacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    };
    const windowHeight = Dimensions.get('window').height;
    if (makeMyRecipeNutritionInfoIconRef.current?.measureInWindow) {
      makeMyRecipeNutritionInfoIconRef.current.measureInWindow((_x, y, _w, h) => {
        const showAbove = y > windowHeight * 0.5;
        show(showAbove ? windowHeight - y + 8 : y + h + 8, showAbove);
      });
    } else {
      show(windowHeight * 0.4, false);
    }
  }, [makeMyRecipeNutritionInfoOpacity]);

  const closeMakeMyRecipeNutritionInfo = useCallback(() => {
    Animated.timing(makeMyRecipeNutritionInfoOpacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => {
      setMakeMyRecipeNutritionInfoVisible(false);
    });
  }, [makeMyRecipeNutritionInfoOpacity]);
  
  // Preview-local item copies (isolated from real inventory)
  const [previewItems, setPreviewItems] = useState<Array<{
    id: string;
    ingredientName: string;
    inventoryItem: InventoryItem;
  }>>([]);
  const [previewExpandedItemId, setPreviewExpandedItemId] = useState<string | null>(null);
  
  // Product picker state (for preview modal)
  const [showPreviewProductPicker, setShowPreviewProductPicker] = useState(false);
  const [previewProductPickerSearch, setPreviewProductPickerSearch] = useState('');
  const [previewEditingMatchIndex, setPreviewEditingMatchIndex] = useState<number | null>(null);
  const [previewProductPickerMode, setPreviewProductPickerMode] = useState<'replace' | 'add'>('replace');
  
  // Inline editor state (for preview modal)
  const [showPreviewInlineEditor, setShowPreviewInlineEditor] = useState(false);
  const [previewEditingItemId, setPreviewEditingItemId] = useState<string | null>(null);
  const [previewEditName, setPreviewEditName] = useState('');
  const [previewEditEmoji, setPreviewEditEmoji] = useState<string | null>(null);
  const [previewEditQuantity, setPreviewEditQuantity] = useState('1');
  const [previewEditUnit, setPreviewEditUnit] = useState('pcs');
  const [previewEditLocation, setPreviewEditLocation] = useState<string>('fridge');
  const [previewEditCategory, setPreviewEditCategory] = useState('');
  const [showPreviewEditEmojiPicker, setShowPreviewEditEmojiPicker] = useState(false);
  
  // Quick edit popup state (for preview modal)
  const [previewQuickEditField, setPreviewQuickEditField] = useState<'quantity' | 'category' | 'location' | 'emoji' | null>(null);
  const [previewQuickEditIdx, setPreviewQuickEditIdx] = useState<number | null>(null);
  
  // Delete mode state from global store (persists across screens)
  const { 
    itemsToDelete, 
    isDeleteMode: deleteMode, 
    lastDeletedItems,
    toggleItem: toggleDeleteItem,
    clearSelection: clearDeleteSelection,
    setLastDeletedItems,
    clearLastDeletedItems,
  } = useDeleteItemsStore(useShallow((s) => ({
    itemsToDelete: s.itemsToDelete,
    isDeleteMode: s.isDeleteMode,
    lastDeletedItems: s.lastDeletedItems,
    toggleItem: s.toggleItem,
    clearSelection: s.clearSelection,
    setLastDeletedItems: s.setLastDeletedItems,
    clearLastDeletedItems: s.clearLastDeletedItems,
  })));

  const { category, location, selectionMode } = route.params || {};
  const { getTranslatedName } = useProductTranslation([]);
  
  // Get category config
  const categoryConfig = React.useMemo(() => {
    if (!category || !location) return null;
    const categories = STORAGE_CATEGORY_MAP[location as StorageKey];
    return categories?.find((cat) => cat.key === category);
  }, [category, location]);

  const categoryTitle = React.useMemo(() => {
    if (!categoryConfig) return category || t('inventory.category');
    return categoryConfig.nameKey
      ? t(categoryConfig.nameKey)
      : categoryConfig.label || category;
  }, [categoryConfig, category, t]);

  // Width of the widest wrapped title line, so the title box hugs its text
  // (keeps the emoji next to the centered title instead of leaving a gap).
  const [headerTitleWidth, setHeaderTitleWidth] = useState<number | undefined>(undefined);
  useEffect(() => {
    setHeaderTitleWidth(undefined);
  }, [categoryTitle]);

  // Re-classify items whose stored category doesn't match the detection engine,
  // mirroring the Home screen so category counts and category contents stay in sync.
  // This matters for family members' items, which never get their stored category
  // auto-corrected on this device, so without this they'd be counted on Home but
  // filtered out of the category screen.
  const reclassifyCategory = useCallback((item: InventoryItem): InventoryItem => {
    if (item.category === 'just_used') return item;
    const DEFAULT_CAT = INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;
    const detected = getProductCategory(item.name);
    if (detected.category !== DEFAULT_CAT && detected.category !== item.category) {
      return { ...item, category: detected.category };
    }
    return item;
  }, []);

  const allItems = useMemo(() => {
    const ownItems = items.map(reclassifyCategory);
    if (!showFamilyItems || familyItems.length === 0) return ownItems;
    const mappedFamilyItems: InventoryItem[] = familyItems.map((fi) => reclassifyCategory({
      id: `family_${fi.id}`,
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
      // Keep owner attribution so each product card can show whose it is.
      family_member_name: fi.member_name,
      family_member_avatar: fi.member_avatar,
      family_group_id: fi.family_group_id,
    } as InventoryItem & { family_member_name?: string; family_member_avatar?: string | null; family_group_id?: string }));
    return [...ownItems, ...mappedFamilyItems];
  }, [items, showFamilyItems, familyItems, reclassifyCategory]);

  const categoryItems = React.useMemo(() => {
    if (!category || !location) return [];
    // Match by the tab's section key so Freezer / Long-Term sections (whose keys
    // differ from the item's stored category) list their items, mirroring Home.
    const filtered = allItems.filter(
      (item) =>
        item.location === location &&
        resolveSectionKey(item.category, location as any) === category
    );

    const merged = new Map<string, InventoryItem & { _mergedIds?: string[] }>();
    for (const item of filtered) {
      // Key the merge by owner as well as product, so a family member's product
      // is never folded into the current user's same-named product (which would
      // hide the member's item and only bump the displayed amount). Each person's
      // products stay as separate cards, matching the Home screen count.
      const key = `${item.user_id || 'self'}__${getProductMergeKey(item.name)}`;
      const existing = merged.get(key);
      if (existing) {
        const ids = existing._mergedIds || [existing.id];
        ids.push(item.id);
        const sameUnit = normalizeUnit(item.unit) === normalizeUnit(existing.unit);
        const newQty = sameUnit ? existing.quantity + item.quantity : existing.quantity;
        merged.set(key, { ...existing, quantity: newQty, _mergedIds: ids });
      } else {
        merged.set(key, { ...item });
      }
    }
    return Array.from(merged.values());
  }, [allItems, category, location]);

  // Name translation, emoji resolution and expiry date maths for every card,
  // resolved once per item instead of once per card per render of the shelf it
  // sits on.
  const cardDisplayById = React.useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expirationColor = (item: InventoryItem) => {
      if (!item.expiration_date) return colors.textSecondary;
      const daysDiff = Math.ceil(
        (new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (daysDiff < 0) return colors.critical;
      if (daysDiff <= 3) return colors.warning;
      return colors.fresh;
    };

    const display = new Map<string, { displayName: string; productIcon: string; statusColor: string }>();
    for (const item of categoryItems) {
      display.set(item.id, {
        displayName: wrapProductName(getTranslatedName(item.name)),
        productIcon: resolveProductEmoji(item.name, item.category, item.emoji),
        statusColor: expirationColor(item),
      });
    }
    return display;
  }, [
    categoryItems,
    getTranslatedName,
    colors.textSecondary,
    colors.critical,
    colors.warning,
    colors.fresh,
  ]);

  const handleItemPress = useCallback((item: InventoryItem & { _mergedIds?: string[] }) => {
    if (selectionMode) {
      toggleItem(item);
    } else {
      (navigation as any).navigate('ItemDetail', {
        itemId: item.id,
        mergedItemIds: item._mergedIds,
      });
    }
  }, [selectionMode, toggleItem, navigation]);

  const handleUseForRecipe = useCallback((item: InventoryItem) => {
    addItem(item);
  }, [addItem]);

  // Set lookups instead of `.some()` per card: with a full shelf list the array
  // scan was quadratic and ran again on every selection change.
  const selectedItemIds = useMemo(
    () => new Set(selectedItems.map((i) => i.id)),
    [selectedItems],
  );
  const itemIdsToDelete = useMemo(
    () => new Set(itemsToDelete.map((i: InventoryItem) => i.id)),
    [itemsToDelete],
  );

  // Read through refs so the card's press handler keeps one identity for the
  // life of the screen. Rebuilding it whenever the selection changes would
  // re-render every card and undo their memoization.
  const cardPressStateRef = useRef({ deleteMode, selectedItemIds });
  cardPressStateRef.current = { deleteMode, selectedItemIds };

  const handleCardPress = useCallback((item: InventoryItem) => {
    const { deleteMode: inDeleteMode, selectedItemIds: selectedIds } = cardPressStateRef.current;
    if (inDeleteMode) {
      // In delete mode, tap toggles selection
      toggleDeleteItem(item);
    } else if (selectedIds.has(item.id)) {
      // Tapping an already-selected card unselects it
      removeItem(item.id);
    } else {
      // Not selected: open its information as before
      handleItemPress(item);
    }
  }, [toggleDeleteItem, removeItem, handleItemPress]);

  // Delete mode handlers
  const handleLongPress = useCallback((item: InventoryItem) => {
    if (selectionMode) return; // Don't enable delete mode when in recipe selection mode
    
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    toggleDeleteItem(item);
  }, [selectionMode, toggleDeleteItem]);

  const toggleItemToDelete = useCallback((item: InventoryItem) => {
    toggleDeleteItem(item);
  }, [toggleDeleteItem]);

  const handleDeleteSelected = useCallback(async () => {
    if (itemsToDelete.length === 0) return;

    // Block the whole action if any selected shared (family) product may not be
    // deleted by the current user. The backend enforces this too; this gives a
    // clear message before anything is removed.
    const { permission } = await ensureCanDeleteProducts(itemsToDelete as any);
    if (!permission.allowed) {
      holoAlert(
        t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
        t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
      );
      return;
    }

    const hasFamily = itemsToDelete.some((it) => isSharedProductId(it.id));
    const itemCount = itemsToDelete.length;
    const itemsText = hasFamily
      ? t('profile.family.deleteOthersConfirmMessage', 'The owner of each shared product will be notified that you deleted it.')
      : itemCount === 1 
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
            setLastDeletedItems(itemsToDelete.filter((it) => !isSharedProductId(it.id)));

            try {
              const idsToDelete = itemsToDelete.map(item => item.id);
              const res = await deleteBatch(idsToDelete);
              if (res?.error) reportActionError(res.error, t('inventory.deleteError'));
            } catch (error) {
              reportActionError(error, t('inventory.deleteError'));
            } finally {
              // Always leave delete mode so the bar can't strand the UI.
              clearDeleteSelection();
            }
          },
        },
      ]
    );
  }, [itemsToDelete, deleteBatch, t, setLastDeletedItems, clearDeleteSelection, ensureCanDeleteProducts]);

  const handleUndo = useCallback(async () => {
    // Re-add last deleted items
    const { addItem: addInventoryItem } = useInventoryStore.getState();
    for (const item of lastDeletedItems) {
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
    clearLastDeletedItems();
  }, [lastDeletedItems, clearLastDeletedItems]);

  // Preview editing computed values
  const previewEditAvailableCategories = previewEditLocation === 'pantry' || previewEditLocation === 'longTerm'
    ? EDIT_PANTRY_CATEGORIES
    : EDIT_FRIDGE_CATEGORIES;

  const PREVIEW_EDIT_UNITS = isImperial ? IMPERIAL_UNITS : METRIC_UNITS;

  const getPreviewEditUnitLabel = useCallback((unit: string) => {
    if (translateUnit) return translateUnit(unit);
    return t(`inventory.units.${unit}`, { defaultValue: unit });
  }, [translateUnit, t]);

  const previewGroupedPickerItems = useMemo(() => {
    const filtered = items
      .filter((invItem) => !previewItems.some((m) => m.id === invItem.id))
      .filter((invItem) => {
        if (!previewProductPickerSearch.trim()) return true;
        const query = previewProductPickerSearch.toLowerCase().trim();
        const translated = getTranslatedName(invItem.name).toLowerCase();
        const original = invItem.name.toLowerCase();
        return translated.includes(query) || original.includes(query);
      });

    const groups: Array<{
      categoryKey: string;
      categoryLabel: string;
      categoryIcon: string;
      items: typeof filtered;
    }> = [];

    for (const catCfg of ALL_CATEGORY_CONFIGS) {
      const catItems = filtered.filter((item) => (item.category || 'other') === catCfg.key);
      if (catItems.length === 0) continue;
      groups.push({
        categoryKey: catCfg.key,
        categoryLabel: t(catCfg.nameKey),
        categoryIcon: catCfg.icon,
        items: catItems,
      });
    }

    const knownKeys = new Set(ALL_CATEGORY_CONFIGS.map((c) => c.key));
    const uncategorized = filtered.filter((item) => !knownKeys.has(item.category || 'other'));
    if (uncategorized.length > 0) {
      groups.push({
        categoryKey: '_other',
        categoryLabel: t('home.categories.other', 'Other'),
        categoryIcon: '📦',
        items: uncategorized,
      });
    }

    return groups;
  }, [items, previewItems, previewProductPickerSearch, getTranslatedName, t]);

  // Make My Recipe modal handlers
  const handleOpenMakeMyRecipeModal = useCallback(() => {
    if (selectedItems.length === 0) return;
    // The preview copy's quantity is the amount used for the recipe — it
    // always starts at 1 (never the full amount the user has in stock).
    const matched = selectedItems.map(item => ({
      id: item.id,
      ingredientName: getTranslatedName(item.name),
      inventoryItem: { ...item, quantity: Math.min(1, item.quantity) },
    }));
    setPreviewItems(matched);
    setMakeMyRecipeSelectedItems(new Set(selectedItems.map(item => item.id)));
    setShowMakeMyRecipeModal(true);

    // Ingredients with no nutrition are looked up by the server while the user
    // reviews the list, so per-serving kcal is ready by the "Log this meal?"
    // card; the server stores what it finds, labelled with its source.
    useInventoryStore.getState().enrichNutrition(matched.map((m) => m.id))
      .then((enriched) => {
        if (enriched.length === 0) return;
        setPreviewItems((prev) => withEnrichedNutrition(prev, enriched));
      })
      .catch(() => {});
  }, [selectedItems, getTranslatedName]);

  const handleHoloRecipe = useCallback(async () => {
    if (isGeneratingHoloRecipe || selectedItems.length === 0) return;

    if (!canGenerateRecipes && !holoChefGift) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'recipes.ai_generate_from_products',
        requiredPlan: 'premium',
        returnRoute: 'CategoryItems',
        returnParams: { category: route.params?.category, location: route.params?.location },
      });
      return;
    }

    setIsGeneratingHoloRecipe(true);
    try {
      const ingredientNames = selectedItems.map(i => getTranslatedName(i.name));
      const { recipe, unusedProducts } = await generateHoloRecipeFromIngredients(ingredientNames);

      // Remember which products this Holo recipe was generated from so the
      // "Another recipe" button can regenerate from the same ingredients.
      useRecipeStore.getState().setHoloRecipeIngredients(ingredientNames);
      useRecipeStore.getState().setHoloRecipeUnusedProducts(unusedProducts);
      useRecipeStore.getState().setCurrentRecipe(recipe);
      (navigation as any).navigate('RecipeDetail', { recipeId: recipe.id, source: 'holoHome' });
    } catch (error: any) {
      // Nothing in the selection is cookable. That is an answer, not a failure:
      // say it calmly and stay put. Logged quietly rather than as an error,
      // which in dev would red-box an outcome that is working as intended.
      if (error instanceof HoloRecipeNotPossibleError) {
        console.log('[HoloRecipe] No recipe possible from the selected products');
        holoAlert(
          t('holo.alerts.noRecipeFromSelectionTitle'),
          error.message || t('holo.alerts.noRecipeFromSelection')
        );
        return;
      }
      console.error('[HoloRecipe] Generation error:', error);
      holoAlert(
        t('holo.alerts.errorTitle') || 'Error',
        error.message || 'Failed to generate recipe. Please try again.'
      );
    } finally {
      setIsGeneratingHoloRecipe(false);
    }
  }, [selectedItems, isGeneratingHoloRecipe, canGenerateRecipes, holoChefGift, personality, navigation, getTranslatedName, t]);

  const handleToggleMakeMyRecipeItem = useCallback((itemId: string) => {
    setMakeMyRecipeSelectedItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(itemId)) {
        newSet.delete(itemId);
      } else {
        newSet.add(itemId);
      }
      return newSet;
    });
  }, []);

  const handleSelectAllMakeMyRecipe = useCallback(() => {
    if (makeMyRecipeSelectedItems.size === previewItems.length) {
      setMakeMyRecipeSelectedItems(new Set());
    } else {
      setMakeMyRecipeSelectedItems(new Set(previewItems.map(item => item.id)));
    }
  }, [makeMyRecipeSelectedItems.size, previewItems]);

  const handlePreviewToggleExpand = useCallback((itemId: string) => {
    setPreviewExpandedItemId((prev) => (prev === itemId ? null : itemId));
  }, []);

  const handlePreviewOpenProductPicker = useCallback((matchIndex: number) => {
    setPreviewEditingMatchIndex(matchIndex);
    setPreviewProductPickerMode('replace');
    setShowPreviewProductPicker(true);
  }, []);

  const handlePreviewOpenAddProductPicker = useCallback(() => {
    setPreviewEditingMatchIndex(null);
    setPreviewProductPickerMode('add');
    setShowPreviewProductPicker(true);
  }, []);

  const handlePreviewReplaceProduct = useCallback((newInventoryItem: InventoryItem) => {
    if (previewEditingMatchIndex === null) return;

    setPreviewItems((prev) => {
      const newItems = [...prev];
      const oldItem = newItems[previewEditingMatchIndex];

      setMakeMyRecipeSelectedItems((prevSelected) => {
        const newSelected = new Set(prevSelected);
        newSelected.delete(oldItem.id);
        newSelected.add(newInventoryItem.id);
        return newSelected;
      });

      newItems[previewEditingMatchIndex] = {
        ...oldItem,
        id: newInventoryItem.id,
        inventoryItem: { ...newInventoryItem, quantity: Math.min(1, newInventoryItem.quantity) },
      };
      return newItems;
    });

    setShowPreviewProductPicker(false);
    setPreviewProductPickerSearch('');
    setPreviewEditingMatchIndex(null);
  }, [previewEditingMatchIndex]);

  const handlePreviewAddProduct = useCallback((newInventoryItem: InventoryItem) => {
    setPreviewItems((prev) => [
      ...prev,
      {
        id: newInventoryItem.id,
        ingredientName: getTranslatedName(newInventoryItem.name),
        inventoryItem: { ...newInventoryItem, quantity: Math.min(1, newInventoryItem.quantity) },
      },
    ]);
    setMakeMyRecipeSelectedItems((prevSelected) => {
      const newSelected = new Set(prevSelected);
      newSelected.add(newInventoryItem.id);
      return newSelected;
    });
    setShowPreviewProductPicker(false);
    setPreviewProductPickerSearch('');
  }, [getTranslatedName]);

  const handlePreviewOpenInlineEditor = useCallback((matched: typeof previewItems[0]) => {
    const item = matched.inventoryItem;
    setPreviewEditingItemId(matched.id);
    setPreviewEditName(getTranslatedName(item.name));
    setPreviewEditEmoji(item.emoji || null);
    setPreviewEditQuantity(String(item.quantity));
    setPreviewEditUnit(item.unit || 'pcs');
    setPreviewEditLocation(item.location || 'fridge');
    setPreviewEditCategory(item.category || '');
    setShowPreviewInlineEditor(true);
  }, [getTranslatedName]);

  const handlePreviewSaveInlineEdit = useCallback(() => {
    if (!previewEditingItemId) return;
    setPreviewItems((prev) =>
      prev.map((m) => {
        if (m.id !== previewEditingItemId) return m;
        return {
          ...m,
          inventoryItem: {
            ...m.inventoryItem,
            name: previewEditName,
            emoji: previewEditEmoji,
            quantity: normalizeQuantityInput(previewEditQuantity) ?? 1,
            unit: previewEditUnit,
            location: previewEditLocation as InventoryItem['location'],
            category: previewEditCategory,
          },
        };
      })
    );
    setShowPreviewInlineEditor(false);
    setPreviewEditingItemId(null);
  }, [previewEditingItemId, previewEditName, previewEditEmoji, previewEditQuantity, previewEditUnit, previewEditLocation, previewEditCategory]);

  const handlePreviewQuickEdit = useCallback((idx: number, field: 'quantity' | 'category' | 'location' | 'emoji') => {
    const item = previewItems[idx]?.inventoryItem;
    if (!item) return;
    setPreviewQuickEditIdx(idx);
    setPreviewQuickEditField(field);
    setPreviewEditQuantity(String(item.quantity));
    setPreviewEditUnit(item.unit || 'pcs');
    setPreviewEditCategory(item.category || '');
    setPreviewEditLocation(item.location || 'fridge');
    setPreviewEditEmoji(item.emoji || null);
    setPreviewEditName(getTranslatedName(item.name));
  }, [previewItems, getTranslatedName]);

  const applyPreviewQuickEdit = useCallback((field: string, value: any) => {
    if (previewQuickEditIdx === null) return;
    setPreviewItems((prev) =>
      prev.map((m, i) => {
        if (i !== previewQuickEditIdx) return m;
        return {
          ...m,
          inventoryItem: { ...m.inventoryItem, [field]: value },
        };
      })
    );
  }, [previewQuickEditIdx]);

  const closePreviewQuickEdit = useCallback(() => {
    setPreviewQuickEditField(null);
    setPreviewQuickEditIdx(null);
  }, []);

  const executeMakeMyRecipeDeduction = useCallback(async (
    // How many portions of the cooked dish were eaten; null when the user chose
    // not to log the meal at all.
    portionsEaten: number | null = null,
    // What the confirmation card's fields said, when the user corrected them.
    // Applies to this log entry only; the fridge and the product rules are
    // deducted and read exactly as before.
    loggedPortion: PortionNutrition | null = null,
  ) => {
    setIsMarkingAsUsed(true);
    setShowMakeMyRecipeLoading(true);
    try {
      const { deleteItem, consumeQuantity } = useInventoryStore.getState();
      const selectedForDeduction = previewItems.filter(item => makeMyRecipeSelectedItems.has(item.id));

      // Deducting can fully remove a product, so it goes through the same
      // shared delete rule. Products the user may not remove are left alone.
      const { denied } = await ensureCanDeleteProducts(
        selectedForDeduction.map((m) => ({
          id: m.id,
          user_id: (m.inventoryItem as any)?.user_id,
          family_group_id: (m.inventoryItem as any)?.family_group_id,
        })),
      );
      const deniedIds = new Set(denied.map((d) => d.id));
      const itemsToProcess = selectedForDeduction.filter(item => !deniedIds.has(item.id));

      // Total nutrition of the used ingredients (per-100g values); ingredients
      // without nutrition data are skipped and flag the log as an estimate.
      const nutritionTotals = computeUsedItemsNutrition(
        itemsToProcess.map((matched) => ({
          quantity: matched.inventoryItem.quantity,
          unit: matched.inventoryItem.unit,
          name: matched.inventoryItem.name,
          calories_per_100g: matched.inventoryItem.calories_per_100g,
          protein_per_100g: matched.inventoryItem.protein_per_100g,
          fat_per_100g: matched.inventoryItem.fat_per_100g,
          carbs_per_100g: matched.inventoryItem.carbs_per_100g,
        })),
      );

      for (const matched of itemsToProcess) {
        const realItem = items.find((inv) => inv.id === matched.id);
        // The row's amount is editable and can be in a different unit than the
        // product is stored in — 1 g of something the fridge holds as 1 pcs.
        // Comparing the two raw numbers read that as "all of it" and removed the
        // whole product, so the amount is brought into the product's own unit.
        const usedQuantity = realItem
          ? amountInItemUnit(matched.inventoryItem.quantity, matched.inventoryItem.unit, realItem)
            ?? matched.inventoryItem.quantity
          : matched.inventoryItem.quantity;

        if (realItem && usedQuantity < realItem.quantity) {
          // Only the opened/touched unit's remainder goes to "Just Used". The
          // unit/package size is resolved from the item (stored unit_size ->
          // defaults table -> bulk fallback).
          await consumeQuantity(matched.id, usedQuantity, undefined, { usedForRecipe: true });
        } else {
          // A family member's product left the fridge because it was cooked
          // with, so that is what the owner is told, not "deleted".
          await deleteItem(matched.id, { usedForRecipe: true });
        }
      }

      // The logged meal entry for this flow is the `recipe_cooked` event; it
      // stores how many portions were eaten plus the nutrition of exactly that
      // much dish — one PORTION_GRAMS plate of the ingredients, times the
      // portions. Skipped when the user chose not to log the meal.
      if (portionsEaten != null) {
        try {
          const onePortion = usedItemsPortionNutrition(nutritionTotals);
          const portion = loggedPortion ?? (onePortion
            ? scalePortion(onePortion, portionsEaten)
            : null);
          trackRecipeCooked({
            recipeId: 'make-my-recipe',
            recipeName: t('selectedItems.makeMyRecipe', 'Make My Recipe'),
            servings: portionsEaten,
            totalKcal: portion ? portion.kcal : undefined,
            macrosLogged: portion
              ? { protein: portion.protein, fat: portion.fat, carbs: portion.carbs }
              : undefined,
            isEstimate: nutritionTotals.skippedAny || !nutritionTotals.hasAny,
            fromFridge: true,
          });
        } catch {}
      }

      if (user?.id) {
        await fetchItems(user.id);
      }
      
      await new Promise(resolve => setTimeout(resolve, 2000));

      clearSelection();
      setShowMakeMyRecipeLoading(false);
      setMakeMyRecipeSelectedItems(new Set());
      setPreviewItems([]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      setTimeout(() => {
        setShowMakeMyRecipeModal(false);
      }, 100);

      // Tell the user which shared products were left untouched.
      if (deniedIds.size > 0) {
        holoAlert(
          t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
          t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
        );
      }
    } catch (error) {
      holoAlert(
        t('common.error', 'Error'),
        t('inventory.markAsUsedError', 'Failed to mark items as used. Please try again.'),
        [{ text: t('common.ok', 'OK') }]
      );
    } finally {
      // Both flags gate a blocking overlay, so clear them on every path.
      setShowMakeMyRecipeLoading(false);
      setIsMarkingAsUsed(false);
    }
  }, [makeMyRecipeSelectedItems, previewItems, items, t, user, fetchItems, clearSelection, ensureCanDeleteProducts]);

  const handleConfirmMakeMyRecipe = useCallback(() => {
    if (makeMyRecipeSelectedItems.size === 0) return;

    // Step 1 of the logging flow: ask for servings right away. A root-level
    // holoAlert cannot present above this full-screen modal on iOS (it only
    // became visible after the modal closed), so the in-tree servings modal
    // opens directly instead.
    setShowMakeMyRecipeServings(true);
  }, [makeMyRecipeSelectedItems]);

  // Nutrition shown on the confirmation card — same calculation the log step
  // uses: one PORTION_GRAMS plate of the ingredients, times the portions eaten.
  // Null when no selected ingredient has per-100g data: the kcal lines are
  // hidden rather than showing a zero.
  const makeMyRecipePortion = React.useMemo(() => {
    if (makeMyRecipeServingsValue == null) return null;
    const itemsToProcess = previewItems.filter(item => makeMyRecipeSelectedItems.has(item.id));
    const totals = computeUsedItemsNutrition(
      itemsToProcess.map((matched) => ({
        quantity: matched.inventoryItem.quantity,
        unit: matched.inventoryItem.unit,
        name: matched.inventoryItem.name,
        calories_per_100g: matched.inventoryItem.calories_per_100g,
        protein_per_100g: matched.inventoryItem.protein_per_100g,
        fat_per_100g: matched.inventoryItem.fat_per_100g,
        carbs_per_100g: matched.inventoryItem.carbs_per_100g,
      })),
    );
    const onePortion = usedItemsPortionNutrition(totals);
    return onePortion ? scalePortion(onePortion, makeMyRecipeServingsValue) : null;
  }, [makeMyRecipeServingsValue, previewItems, makeMyRecipeSelectedItems]);

  // Group items into shelves (up to 4 items per shelf)
  const itemShelves = React.useMemo(() => {
    const shelves: InventoryItem[][] = [];
    for (let i = 0; i < categoryItems.length; i += 4) {
      shelves.push(categoryItems.slice(i, i + 4));
    }
    return shelves;
  }, [categoryItems]);

  const shelfKeyExtractor = useCallback(
    (shelfItems: InventoryItem[], shelfIndex: number) =>
      shelfItems.map((item) => item.id).join('|') || `shelf-${shelfIndex}`,
    [],
  );

  const renderShelf = useCallback(({ item: shelfItems, index: shelfIndex }: { item: InventoryItem[]; index: number }) => (
    <Shelf height={120} showEdge={true}>
      <View style={styles.shelfItemsContainer}>
        {shelfItems.map((item, itemIndex) => {
          const ownerName = (item as any).family_member_name as string | undefined;
          const isSelected = selectedItemIds.has(item.id) && !deleteMode;
          const display = cardDisplayById.get(item.id);
          return (
            <ProductShelfCard
              key={item.id}
              item={item}
              cardIndex={shelfIndex * 4 + itemIndex}
              tourAnchorId={
                shelfIndex === 0 && itemIndex === 0 ? 'categoryItems.firstProduct' : undefined
              }
              isSelected={isSelected}
              isSelectedForDelete={itemIdsToDelete.has(item.id)}
              showJustAdded={isItemJustAdded(justAddedStoreView, item.id)}
              showUseForRecipe={!selectionMode && !isSelected && !deleteMode}
              displayName={display?.displayName ?? wrapProductName(getTranslatedName(item.name))}
              ownerLabel={ownerName === 'Family Member' ? t('home.familyMember', 'Family Member') : ownerName}
              quantityLabel={category === 'just_used' ? formatWithUnit(item.quantity, item.unit) : null}
              productIcon={display?.productIcon ?? resolveProductEmoji(item.name, item.category, item.emoji)}
              emojiFallbackName={item.emoji ? undefined : item.name}
              statusColor={display?.statusColor ?? colors.textSecondary}
              justAddedLabel={t('justAdded.badge', 'Just added')}
              colors={colors}
              onPress={handleCardPress}
              onLongPress={handleLongPress}
              onUseForRecipe={handleUseForRecipe}
            />
          );
        })}
        {/* Fill remaining slots to maintain consistent sizing */}
        {Array.from({ length: 4 - shelfItems.length }).map((_, fillIndex) => (
          <View key={`fill-${fillIndex}`} style={productShelfCardStyles.itemButton} />
        ))}
      </View>
    </Shelf>
  ), [
    selectedItemIds,
    itemIdsToDelete,
    deleteMode,
    selectionMode,
    justAddedStoreView,
    category,
    colors,
    t,
    cardDisplayById,
    getTranslatedName,
    formatWithUnit,
    handleCardPress,
    handleLongPress,
    handleUseForRecipe,
  ]);

  const shelvesFooter = React.useMemo(
    () => (itemShelves.length > 0 ? <View style={styles.shelvesFooterSpacer} /> : null),
    [itemShelves.length],
  );

  return (
    <AnimatedTabScreen>
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <View style={styles.headerTitleContainer} pointerEvents="none">
              {categoryConfig && (
                <HoloEmoji emoji={categoryConfig.icon} size={38} style={{ marginRight: 6 }} />
              )}
              <Text
                style={[
                  styles.headerTitle,
                  { color: colors.text },
                  headerTitleWidth ? { width: headerTitleWidth } : null,
                ]}
                numberOfLines={2}
                onTextLayout={(e) => {
                  const lines = e.nativeEvent.lines;
                  if (!lines || lines.length === 0) return;
                  const widest = Math.ceil(Math.max(...lines.map((l) => l.width)) + 1);
                  if (widest && widest !== headerTitleWidth) {
                    setHeaderTitleWidth(widest);
                  }
                }}
              >
                {categoryTitle}
              </Text>
            </View>
            <View style={styles.placeholder} />
          </View>

          <FlatList
            ref={scrollRef as any}
            style={styles.scrollView}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            bounces={true}
            scrollEnabled={true}
            nestedScrollEnabled={true}
            {...scrollProps}
            data={itemShelves}
            keyExtractor={shelfKeyExtractor}
            renderItem={renderShelf}
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            // Android only: iOS has long-standing clipping and touch artefacts
            // with this, and gains nothing from it.
            removeClippedSubviews={Platform.OS === 'android'}
            ListFooterComponent={shelvesFooter}
            ListHeaderComponent={
              categoryItems.length === 0 ? (
              <Card style={styles.emptyCard} padding={spacing.lg}>
                <HoloEmoji emoji="📦" size={60} />
                <Text style={[styles.emptyText, { color: colors.text }]}>
                  {t('inventory.noItemsInCategory')}
                </Text>
                <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
                  {t('inventory.addItemsToStart')}
                </Text>
              </Card>
            ) : (
              <View>
                {/* Delete mode bar - shows selected items for deletion like recipe selection */}
                {deleteMode && itemsToDelete.length > 0 && (
                  <View style={styles.deleteBarContainer}>
                    {/* Header */}
                    <View style={[styles.deleteHeader, { backgroundColor: colors.critical + '15' }]}>
                      <View style={styles.deleteHeaderLeft}>
                        <Ionicons name="trash-outline" size={18} color={colors.critical} />
                        <Text style={[styles.deleteHeaderText, { color: colors.critical }]}>
                          {itemsToDelete.length === 1
                            ? t('selectedItems.selectedToDelete', { count: 1, defaultValue: '1 selected' })
                            : t('selectedItems.selectedToDeleteMultiple', { count: itemsToDelete.length, defaultValue: `${itemsToDelete.length} selected` })}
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
                    
                    {/* Horizontal scrollable selected items - shows ALL selected items from any category */}
                    <HScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.deleteItemsScrollContainer}
                      style={styles.deleteItemsScroll}
                    >
                      {itemsToDelete.map((item) => {
                        const productIcon = resolveProductEmoji(item.name, item.category, item.emoji);
                        return (
                          <HTouchableOpacity 
                            key={item.id} 
                            style={[
                              styles.deleteItemChip,
                              { borderColor: colors.critical },
                            ]}
                            onPress={() => toggleItemToDelete(item)}
                            activeOpacity={0.7}
                          >
                            <View style={styles.deleteItemIconWrapper}>
                              <HoloEmoji emoji={productIcon} name={item.emoji ? undefined : item.name} size={48} />
                              <View style={[styles.deleteCheckBadge, { backgroundColor: colors.critical }]}>
                                <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                              </View>
                            </View>
                            <Text style={[styles.deleteItemName, { color: colors.text }]} numberOfLines={1}>
                              {getTranslatedName(item.name)}
                            </Text>
                          </HTouchableOpacity>
                        );
                      })}
                    </HScrollView>
                    
                    {/* Delete button */}
                    <TouchableOpacity
                      style={[styles.deleteButton, { backgroundColor: colors.critical }]}
                      onPress={handleDeleteSelected}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
                      <Text style={styles.deleteButtonText}>
                        {t('selectedItems.deleteSelected', { count: itemsToDelete.length, defaultValue: `Remove (${itemsToDelete.length})` })}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
                
                {/* Undo bar - shows after deletion */}
                {lastDeletedItems.length > 0 && !deleteMode && (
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

                {/* Selected Items Bar - shown inside shelves (for recipe selection) */}
                {selectedItems.length > 0 && !deleteMode && (
                  <View style={styles.selectedItemsWrapper}>
                    <SelectedItemsBar
                      compact={true}
                      onMakeRecipe={async (filters?: RecipeFilters) => {
                        if (!canMatchRecipes && !takeFreeUse('recipes.base_match_from_products')) {
                          (navigation as any).navigate('Pricing', {
                            source: 'locked_feature',
                            sourceFeature: 'recipes.base_match_from_products',
                            requiredPlan: 'standard',
                            returnRoute: 'CategoryItems',
                            returnParams: { category: route.params?.category, location: route.params?.location },
                          });
                          return;
                        }
                        setIsGeneratingRecipe(true);
                        try {
                          const ingredientNames = selectedItems.map(i => i.name);

                          // Try ingredient-based search first (enforces chosen products in recipe)
                          const { findRecipeByIngredients } = useRecipeStore.getState();
                          let foundRecipe: any = null;
                          const searchOnce = async (ignoreProfileDiet: boolean) => {
                            const recipes = await findRecipeByIngredients(ingredientNames, {
                              mealType: filters?.mealType || undefined,
                              dietType: filters?.diet || undefined,
                              time: filters?.time ? parseInt(filters.time, 10) : undefined,
                              servings: filters?.servings || undefined,
                              budgetLevel: filters?.budgetLevel || undefined,
                              excludeIngredients: filters?.excludeIngredients || undefined,
                              ignoreProfileDiet,
                            });
                            if (recipes && recipes.length > 0) {
                              return recipes.find(r => recipeUsesAllSelectedProducts(r, ingredientNames)) || null;
                            }
                            return null;
                          };
                          try {
                            foundRecipe = await searchOnce(false);
                          } catch (_e) { /* fall through to library search */ }

                          // The base has no recipes for this diet at all, so no
                          // choice of products will ever produce one. Say that,
                          // and let the member decide to search without it —
                          // one deliberate tap, never silently on their behalf.
                          const dietWithoutRecipes = useRecipeStore.getState().lastSearchDietUnavailable;
                          if (!foundRecipe && dietWithoutRecipes) {
                            setIsGeneratingRecipe(false);
                            holoAlert(
                              t('recipesErrors.dietHasNoRecipesTitle'),
                              t('recipesErrors.dietHasNoRecipes'),
                              [
                                { text: t('common.cancel', 'Cancel'), style: 'cancel' },
                                {
                                  text: t('recipesErrors.searchWithoutDiet'),
                                  onPress: async () => {
                                    setIsGeneratingRecipe(true);
                                    try {
                                      const retried = await searchOnce(true);
                                      if (retried) {
                                        useRecipeStore.getState().setCurrentRecipe(retried);
                                        clearSelection();
                                        (navigation as any).navigate('RecipeDetail', { recipeId: retried.id });
                                      } else {
                                        holoAlert(
                                          t('recipesScreen.noResultsTitle'),
                                          t('recipesErrors.noRecipesForIngredients'),
                                          [{ text: t('common.ok', 'OK') }]
                                        );
                                      }
                                    } catch (retryError: any) {
                                      holoAlert(
                                        t('recipesScreen.searchFailed'),
                                        retryError?.message || t('recipesErrors.noRecipesForIngredients'),
                                        [{ text: t('common.ok', 'OK') }]
                                      );
                                    } finally {
                                      setIsGeneratingRecipe(false);
                                    }
                                  },
                                },
                              ]
                            );
                            return;
                          }

                          // Fallback: library search if ingredient-based search found nothing
                          if (!foundRecipe) {
                            const lang = useLanguageStore.getState().language;
                            const token = useAuthStore.getState().session?.access_token;
                            const searchParams: any = { limit: 10, lang, tier: 'all' };
                            searchParams.ingredients = enrichForRecipeSearch(ingredientNames);
                            if (filters) {
                              if (filters.cuisine) searchParams.cuisine = filters.cuisine.replace(/_/g, ' ');
                              if (filters.mealType) searchParams.meal_type = filters.mealType;
                              if (filters.diet) searchParams.diet_type = filters.diet.replace(/_/g, '-');
                              if (filters.time) searchParams.max_time = parseInt(filters.time, 10);
                            }
                            // Keep the selected ingredients enforced — do NOT
                            // strip them and search again, otherwise an unrelated
                            // recipe would be returned instead of one that uses
                            // the exact products the user selected.
                            const result = await searchRecipeLibrary(searchParams, token);
                            // The library ranks by relevance, not by whether the
                            // picked products are actually in the recipe, so take
                            // the first candidate that uses all of them.
                            const usableRecipe = result.recipes
                              .map(normalizeRecipe)
                              .find(r => recipeUsesAllSelectedProducts(r, ingredientNames));
                            if (usableRecipe) {
                              foundRecipe = usableRecipe;
                              const enrichedIngredients = searchParams.ingredients || enrichForRecipeSearch(ingredientNames);
                              useRecipeStore.setState({
                                lastSearchContext: {
                                  ingredients: enrichedIngredients,
                                  // The products themselves, not their enriched
                                  // spellings: "Another recipe" has to require the
                                  // same products, and every spelling of one could
                                  // never all be present.
                                  requiredIngredients: ingredientNames,
                                  filters: {
                                    mealType: filters?.mealType || undefined,
                                    dietType: filters?.diet || undefined,
                                    time: filters?.time ? parseInt(filters.time, 10) : undefined,
                                  },
                                  shownRecipeIds: [foundRecipe.id],
                                  sourceRecipeId: foundRecipe.id,
                                },
                              });
                            }
                          }

                          if (foundRecipe) {
                            useRecipeStore.getState().setCurrentRecipe(foundRecipe);
                            clearSelection();
                            (navigation as any).navigate('RecipeDetail', { recipeId: foundRecipe.id });
                          } else {
                            holoAlert(
                              t('recipesScreen.noResultsTitle'),
                              t('recipesErrors.noRecipesForIngredients'),
                              [{ text: t('common.ok', 'OK') }]
                            );
                          }
                        } catch (error: any) {
                          holoAlert(
                            t('recipesScreen.searchFailed'),
                            error?.message || t('recipesErrors.noRecipesForIngredients'),
                            [{ text: t('common.ok', 'OK') }]
                          );
                        } finally {
                          setIsGeneratingRecipe(false);
                        }
                      }}
                      onMakeMyRecipe={handleOpenMakeMyRecipeModal}
                      onHoloRecipe={handleHoloRecipe}
                      favoriteConfigs={favoriteCategoryConfigs}
                      showFavorites={showFavorites}
                      onToggleFavorites={() => setShowFavorites(prev => !prev)}
                      onFavoritePress={handleFavoritePress}
                      currentStorageType={route.params?.location}
                      registerTourAnchors
                    />
                  </View>
                )}

              </View>
            )
            }
          />

          <ScrollArrows {...arrowProps} />
        </SafeAreaView>
      </ScreenBackground>
      
      {/* Holo Loading Overlay - shown when generating recipe */}
      <HoloScanLoadingOverlay
        visible={isGeneratingRecipe}
        context="recipe"
        cuisine={useRecipeStore.getState().generatingCuisine ?? undefined}
        mainText={t('recipesScreen.loading.filtering', 'Holo finding recipes for you')}
        hintText={t('recipesScreen.loading.filteringHint', 'Searching through thousands of recipes...')}
      />

      {/* Holo Recipe Loading Overlay */}
      <HoloScanLoadingOverlay
        visible={isGeneratingHoloRecipe}
        context="recipe"
        mainText={t('home.generatingRecipe', 'Holo is creating a recipe for you')}
      />
      
      {/* Make My Recipe Modal - Full Screen like Recipe Preview */}
      <Modal
        visible={showMakeMyRecipeModal}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setShowMakeMyRecipeModal(false)}
      >
        <SafeAreaProvider>
        <View style={styles.makeMyRecipeFullContainer}>
          <LinearGradient
            colors={
              isDark
                ? ['#0A0A0A', '#0F0F0F', '#121212']
                : ['#F8FCFF', '#ECF5F7', '#F5F7FA']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.makeMyRecipeGlow, styles.makeMyRecipeGlowTop, isDark ? styles.makeMyRecipeGlowDark : styles.makeMyRecipeGlowLight]} />
          <View style={[styles.makeMyRecipeGlow, styles.makeMyRecipeGlowBottom, isDark ? styles.makeMyRecipeGlowDarkSoft : styles.makeMyRecipeGlowLightSoft]} />

          <SafeAreaView style={styles.makeMyRecipeSafeArea} edges={['top', 'left', 'right', 'bottom']}>
            <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

            {/* Header */}
            <View style={styles.makeMyRecipeHeader}>
              <TouchableOpacity
                onPress={() => setShowMakeMyRecipeModal(false)}
                style={styles.makeMyRecipeCloseBtn}
              >
                <Ionicons name="close" size={28} color={colors.text} />
              </TouchableOpacity>
              <Text style={[styles.makeMyRecipeTitle, { color: colors.text }]}>
                {t('selectedItems.makeMyRecipe', 'Make My Recipe')}
              </Text>
              <TouchableOpacity
                onPress={handlePreviewOpenAddProductPicker}
                style={styles.makeMyRecipeCloseBtn}
              >
                <Ionicons name="add-circle" size={28} color={colors.deepTurquoise} />
              </TouchableOpacity>
            </View>

            {/* Select All */}
            <TouchableOpacity
              onPress={handleSelectAllMakeMyRecipe}
              style={styles.makeMyRecipeSelectAllBtn}
            >
              <Ionicons
                name={makeMyRecipeSelectedItems.size === previewItems.length ? 'checkbox' : 'checkbox-outline'}
                size={20}
                color={colors.deepTurquoise}
              />
              <Text style={[styles.makeMyRecipeSelectAllText, { color: colors.deepTurquoise }]}>
                {makeMyRecipeSelectedItems.size === previewItems.length
                  ? t('recipeDetailScreen.deselectAll', 'Deselect All')
                  : t('recipeDetailScreen.selectAll', 'Select All')}{' '}
                ({makeMyRecipeSelectedItems.size}/{previewItems.length})
              </Text>
            </TouchableOpacity>

            {/* Items List */}
            <ScrollView
              style={styles.makeMyRecipeScrollView}
              contentContainerStyle={styles.makeMyRecipeScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <Card style={styles.makeMyRecipeFormCard} padding={spacing.lg}>
                {previewItems.map((matched, idx) => {
                  const isSelected = makeMyRecipeSelectedItems.has(matched.id);
                  const item = matched.inventoryItem;
                  const productEmoji = resolveProductEmoji(item.name, item.category, item.emoji);
                  const isExpanded = previewExpandedItemId === matched.id;

                  const formatCategory = (cat: string | undefined): string => {
                    if (!cat) return t('multiScan.general', 'General');
                    const categoryKeyMap: Record<string, string> = {
                      [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 'home.categories.vegetablesFruits',
                      [INVENTORY_CATEGORIES.DAIRY_EGGS]: 'home.categories.dairyEggs',
                      [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 'home.categories.meatFishProtein',
                      [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 'home.categories.grainsBakery',
                      [INVENTORY_CATEGORIES.FATS_OILS]: 'home.categories.fatsOils',
                      [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 'home.categories.readyMealsLeftovers',
                      [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 'home.categories.sweetsSnacks',
                      [INVENTORY_CATEGORIES.GRAINS_PASTA]: 'home.pantryCategories.grainsPasta',
                      [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 'home.pantryCategories.legumesBeans',
                      [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 'home.pantryCategories.spicesSeasonings',
                      [INVENTORY_CATEGORIES.BAKING]: 'home.pantryCategories.baking',
                      [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 'home.pantryCategories.cannedGoodsJars',
                      [INVENTORY_CATEGORIES.DRINKS]: 'home.pantryCategories.drinks',
                      [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 'home.pantryCategories.oilsVinegarSauces',
                    };
                    const translationKey = categoryKeyMap[cat];
                    return translationKey ? t(translationKey) : t('home.categories.other');
                  };

                  const formatLocation = (loc: string | undefined): string => {
                    const l = loc || 'fridge';
                    const locationKey = `inventory.locations.${l}` as any;
                    return t(locationKey, l);
                  };

                  const getLocationEmoji = (loc: string | undefined): string => {
                    switch (loc) {
                      case 'freezer': return '❄️';
                      case 'pantry': return '🗄️';
                      case 'longTerm': return '📦';
                      default: return '🧊';
                    }
                  };

                  const formatExpiryDate = (dateString: string | null | undefined): string | null => {
                    if (!dateString) return null;
                    const date = new Date(dateString);
                    const day = date.getDate();
                    const month = date.getMonth();
                    const monthKey = `common.months.${month}` as any;
                    const monthName = t(monthKey, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month]);
                    return `${day} ${monthName}`;
                  };

                  const isExpiringSoon = item.expiration_date
                    ? new Date(item.expiration_date).getTime() - Date.now() < 3 * 24 * 60 * 60 * 1000
                    : false;

                  // X/Y next to the edit icon: X = pcs used for the recipe
                  // (the editable preview quantity), Y = pcs currently in stock.
                  const stockQuantity = items.find((inv) => inv.id === matched.id)?.quantity ?? item.quantity;

                  return (
                    <View key={`${matched.id}-${idx}`}>
                      <View
                        style={[
                          styles.makeMyRecipeItemRow,
                          idx < previewItems.length - 1 && !isExpanded && {
                            borderBottomWidth: 1,
                            borderBottomColor: colors.divider,
                          },
                        ]}
                      >
                        {/* Checkbox */}
                        <TouchableOpacity
                          onPress={() => handleToggleMakeMyRecipeItem(matched.id)}
                          style={[
                            styles.makeMyRecipeCheckbox,
                            {
                              backgroundColor: isSelected ? colors.deepTurquoise : 'transparent',
                              borderColor: isSelected ? colors.deepTurquoise : colors.divider,
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          {isSelected && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                        </TouchableOpacity>

                        {/* Emoji - tappable to change */}
                        <TouchableOpacity onPress={() => handlePreviewQuickEdit(idx, 'emoji')} activeOpacity={0.7}>
                          <HoloEmoji emoji={productEmoji} name={item.name} size={38} />
                        </TouchableOpacity>

                        {/* Content */}
                        <View style={styles.makeMyRecipeItemContent}>
                          <TouchableOpacity onPress={() => handleToggleMakeMyRecipeItem(matched.id)} activeOpacity={0.7}>
                            <Text style={[styles.makeMyRecipeItemName, { color: colors.text }]} numberOfLines={1}>
                              {getTranslatedName(item.name)}
                            </Text>
                          </TouchableOpacity>

                          {/* Tags - each tappable for quick edit */}
                          <View style={styles.makeMyRecipeTagsRow}>
                            <TouchableOpacity onPress={() => handlePreviewQuickEdit(idx, 'quantity')} activeOpacity={0.7}>
                              <View style={styles.makeMyRecipeQtyRow}>
                                <View
                                  style={[
                                    styles.makeMyRecipeQtyPill,
                                    item.quantity > stockQuantity && { backgroundColor: 'rgba(255, 107, 107, 0.15)' },
                                  ]}
                                >
                                  <Text style={[styles.makeMyRecipeQtyPillText, { color: item.quantity > stockQuantity ? '#FF6B6B' : colors.deepTurquoise }]}>
                                    {formatWithUnit(item.quantity, item.unit)}
                                  </Text>
                                </View>
                                {stockQuantity > 1 && (
                                  <Text style={[styles.makeMyRecipeQtyStockText, { color: isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)' }]}>
                                    {'/ '}{stockQuantity}
                                  </Text>
                                )}
                              </View>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={() => handlePreviewQuickEdit(idx, 'category')} activeOpacity={0.7}>
                              <View style={[styles.makeMyRecipeTag, { backgroundColor: isDark ? 'rgba(255, 215, 0, 0.12)' : 'rgba(255, 215, 0, 0.15)' }]}>
                                <Text style={[styles.makeMyRecipeTagText, { color: colors.goldDark || '#B8860B' }]}>
                                  {formatCategory(item.category)}
                                </Text>
                              </View>
                            </TouchableOpacity>

                            <TouchableOpacity onPress={() => handlePreviewQuickEdit(idx, 'location')} activeOpacity={0.7}>
                              <View style={[styles.makeMyRecipeTag, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)' }]}>
                                <HoloEmoji emoji={getLocationEmoji(item.location)} size={18} />
                                <Text style={[styles.makeMyRecipeTagText, { color: colors.textSecondary }]}>
                                  {formatLocation(item.location)}
                                </Text>
                              </View>
                            </TouchableOpacity>

                            {item.expiration_date && (
                              <View style={[styles.makeMyRecipeTag, { backgroundColor: isExpiringSoon ? 'rgba(255, 107, 107, 0.15)' : 'rgba(50, 192, 181, 0.12)' }]}>
                                <Ionicons name="calendar-outline" size={10} color={isExpiringSoon ? '#FF6B6B' : colors.deepTurquoise} />
                                <Text style={[styles.makeMyRecipeTagText, { color: isExpiringSoon ? '#FF6B6B' : colors.deepTurquoise }]}>
                                  {formatExpiryDate(item.expiration_date)}
                                </Text>
                              </View>
                            )}
                          </View>
                        </View>

                        {/* Expand/Collapse button */}
                        <TouchableOpacity
                          onPress={() => handlePreviewToggleExpand(matched.id)}
                          style={styles.makeMyRecipeEditButton}
                        >
                          <Ionicons
                            name={isExpanded ? 'chevron-up' : 'chevron-down'}
                            size={22}
                            color={colors.deepTurquoise}
                          />
                        </TouchableOpacity>

                        {/* Edit button - open inline editor */}
                        <TouchableOpacity
                          onPress={() => handlePreviewOpenInlineEditor(matched)}
                          style={styles.makeMyRecipeEditButton}
                        >
                          <Ionicons name="create-outline" size={20} color={colors.deepTurquoise} />
                        </TouchableOpacity>
                      </View>

                      {/* Expanded Info */}
                      {isExpanded && (
                        <View style={styles.makeMyRecipeExpandedInfo}>
                          {/* Nutrition per 100 g (hidden entirely when the product has no nutrition data) */}
                          {item.calories_per_100g != null &&
                            item.protein_per_100g != null &&
                            item.fat_per_100g != null &&
                            item.carbs_per_100g != null && (
                            <View style={[styles.makeMyRecipeNutritionBlock, { borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)' }]}>
                              <View style={styles.nutritionHeader}>
                                <View style={styles.nutritionLabelRow}>
                                  <Text style={[styles.makeMyRecipeNutritionTitle, { color: isDark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.7)' }]}>
                                    {t('inventory.nutritionPer100g').split('·')[0].trim()}
                                  </Text>
                                  <Pressable
                                    ref={makeMyRecipeNutritionInfoIconRef}
                                    onPress={openMakeMyRecipeNutritionInfo}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('inventory.nutritionPer100gInfo', 'Nutrition values are shown per 100 g.')}
                                  >
                                    <View
                                      style={[
                                        styles.nutritionInfoIcon,
                                        { opacity: 0.6, borderColor: isLight ? 'rgba(50,192,181,0.5)' : 'rgba(50,192,181,0.45)' },
                                      ]}
                                    >
                                      <Text style={[styles.nutritionInfoIconText, { color: colors.deepTurquoise }]}>i</Text>
                                    </View>
                                  </Pressable>
                                </View>
                                <Text>
                                  <Text style={[styles.makeMyRecipeKcalValue, { color: isDark ? 'rgba(255,255,255,0.95)' : 'rgba(0,0,0,0.95)' }]}>
                                    {Math.round(Number(item.calories_per_100g))}
                                  </Text>
                                  <Text style={[styles.makeMyRecipeKcalUnit, { color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.5)' }]}>
                                    {' kcal'}
                                  </Text>
                                </Text>
                              </View>
                              <View style={styles.makeMyRecipeMacroRow}>
                                {[
                                  { label: t('scan.nutrition.protein', 'Protein'), value: item.protein_per_100g },
                                  { label: t('scan.nutrition.carbs', 'Carbs'), value: item.carbs_per_100g },
                                  { label: t('scan.nutrition.fat', 'Fat'), value: item.fat_per_100g },
                                ].map((macro) => (
                                  <View key={macro.label} style={styles.macroCol}>
                                    <Text style={styles.makeMyRecipeMacroValue}>
                                      <Text style={{ color: isDark ? 'rgba(255,255,255,0.95)' : 'rgba(0,0,0,0.95)' }}>
                                        {Math.round(Number(macro.value))}
                                      </Text>
                                      <Text style={{ color: isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)' }}>
                                        {' g'}
                                      </Text>
                                    </Text>
                                    <Text style={[styles.makeMyRecipeMacroLabel, { color: isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)' }]}>
                                      {macro.label}
                                    </Text>
                                  </View>
                                ))}
                              </View>
                            </View>
                          )}

                          <TouchableOpacity
                            style={[
                              styles.makeMyRecipeReplaceButton,
                              {
                                borderColor: colors.deepTurquoise,
                                backgroundColor: isDark ? 'rgba(0, 206, 201, 0.1)' : 'rgba(0, 206, 201, 0.08)',
                              }
                            ]}
                            onPress={() => handlePreviewOpenProductPicker(idx)}
                          >
                            <Ionicons name="swap-horizontal" size={18} color={colors.deepTurquoise} />
                            <Text style={[styles.makeMyRecipeReplaceButtonText, { color: colors.deepTurquoise }]}>
                              {t('recipeDetailScreen.replaceProduct', 'Replace with different product')}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}

                      {/* Divider after expanded */}
                      {isExpanded && idx < previewItems.length - 1 && (
                        <View style={{ borderBottomWidth: 1, borderBottomColor: colors.divider }} />
                      )}
                    </View>
                  );
                })}
              </Card>

              {/* Confirm Button */}
              <View style={styles.makeMyRecipeSaveButtonContainer}>
                <Button
                  title={t('recipeDetailScreen.removeFromFridge', 'Remove {{count}} from Fridge', {
                    count: makeMyRecipeSelectedItems.size,
                  })}
                  onPress={handleConfirmMakeMyRecipe}
                  variant="primary"
                  size="medium"
                  disabled={makeMyRecipeSelectedItems.size === 0 || isMarkingAsUsed}
                  loading={isMarkingAsUsed}
                  style={styles.makeMyRecipeSaveButton}
                />
              </View>
            </ScrollView>
          </SafeAreaView>

          {/* Quick Edit Popup */}
          <Modal
            visible={previewQuickEditField !== null && previewQuickEditField !== 'emoji'}
            transparent={true}
            animationType="slide"
            onRequestClose={closePreviewQuickEdit}
          >
            <KeyboardAvoidingView
              style={styles.previewQuickEditKeyboardAvoid}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
              <TouchableOpacity
                style={styles.previewPickerOverlay}
                activeOpacity={1}
                onPress={closePreviewQuickEdit}
              >
                <View
                  style={[styles.previewQuickEditContainer, { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' }]}
                  onStartShouldSetResponder={() => true}
                >
                {previewQuickEditField === 'quantity' && (
                  <View style={styles.previewQuickEditContent}>
                    <Text style={[styles.previewQuickEditTitle, { color: colors.text }]}>
                      {t('inventory.quantity', 'Quantity')} & {t('inventory.unit', 'Unit')}
                    </Text>
                    <View style={styles.previewQuickEditQuantityRow}>
                      <AmountTextInput
                        style={[styles.previewQuickEditInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)' }]}
                        value={previewEditQuantity}
                        onChangeText={setPreviewEditQuantity}
                        keyboardType="decimal-pad"
                        autoFocus
                      />
                      <View style={styles.previewQuickEditUnitRow}>
                        {PREVIEW_EDIT_UNITS.map((u) => (
                          <TouchableOpacity
                            key={u}
                            onPress={() => setPreviewEditUnit(u)}
                            style={[styles.previewQuickEditUnitChip, { backgroundColor: previewEditUnit === u ? colors.deepTurquoise : 'transparent', borderColor: previewEditUnit === u ? colors.deepTurquoise : colors.divider }]}
                          >
                            <Text style={[styles.previewQuickEditUnitText, { color: previewEditUnit === u ? '#FFFFFF' : colors.text }]}>
                              {getPreviewEditUnitLabel(u)}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                    <TouchableOpacity
                      style={[styles.previewQuickEditDoneBtn, { backgroundColor: colors.deepTurquoise }]}
                      onPress={() => {
                        if (previewQuickEditIdx !== null) {
                          setPreviewItems((prev) =>
                            prev.map((m, i) => i !== previewQuickEditIdx ? m : {
                              ...m,
                              inventoryItem: { ...m.inventoryItem, quantity: normalizeQuantityInput(previewEditQuantity) ?? m.inventoryItem.quantity, unit: previewEditUnit },
                            })
                          );
                        }
                        closePreviewQuickEdit();
                      }}
                    >
                      <Text style={styles.previewQuickEditDoneText}>{t('common.done', 'Done')}</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {previewQuickEditField === 'category' && (
                  <View style={styles.previewQuickEditContent}>
                    <Text style={[styles.previewQuickEditTitle, { color: colors.text }]}>
                      {t('inventory.category', 'Category')}
                    </Text>
                    <View style={styles.previewQuickEditChipsGrid}>
                      {(previewEditLocation === 'pantry' || previewEditLocation === 'longTerm' ? EDIT_PANTRY_CATEGORIES : EDIT_FRIDGE_CATEGORIES).map((cat) => {
                        const active = previewEditCategory === cat.key;
                        return (
                          <TouchableOpacity
                            key={cat.key}
                            onPress={() => {
                              setPreviewEditCategory(cat.key);
                              applyPreviewQuickEdit('category', cat.key);
                              closePreviewQuickEdit();
                            }}
                            style={[styles.previewQuickEditCategoryChip, { backgroundColor: active ? colors.deepTurquoise : isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)', borderColor: active ? colors.deepTurquoise : colors.divider }]}
                          >
                            <Text style={[styles.previewQuickEditCategoryText, { color: active ? '#FFFFFF' : colors.text }]}>
                              {t(cat.labelKey)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                {previewQuickEditField === 'location' && (
                  <View style={styles.previewQuickEditContent}>
                    <Text style={[styles.previewQuickEditTitle, { color: colors.text }]}>
                      {t('inventory.location', 'Location')}
                    </Text>
                    <View style={styles.previewQuickEditLocationRow}>
                      {EDIT_LOCATION_OPTIONS.map((opt) => {
                        const active = previewEditLocation === opt.key;
                        return (
                          <TouchableOpacity
                            key={opt.key}
                            onPress={() => {
                              setPreviewEditLocation(opt.key);
                              applyPreviewQuickEdit('location', opt.key);
                              closePreviewQuickEdit();
                            }}
                            style={[styles.previewQuickEditLocationBtn, active && { backgroundColor: colors.deepTurquoise }]}
                          >
                            <HoloEmoji emoji={opt.icon} size={26} />
                            <Text style={[styles.previewQuickEditLocationLabel, { color: active ? '#FFFFFF' : colors.text }]}>
                              {t(opt.labelKey).replace(/-\n/g, '').replace(/\n/g, ' ')}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
                </View>
              </TouchableOpacity>
            </KeyboardAvoidingView>
          </Modal>

          {/* Quick Edit Emoji Picker */}
          <Modal
            visible={previewQuickEditField === 'emoji'}
            transparent={true}
            animationType="slide"
            onRequestClose={closePreviewQuickEdit}
          >
            <View style={styles.previewEmojiOverlay}>
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                activeOpacity={1}
                onPress={closePreviewQuickEdit}
              />
              <View style={[styles.previewEmojiContainer, { backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}>
                <View style={styles.previewEmojiHeader}>
                  <TouchableOpacity onPress={closePreviewQuickEdit}>
                    <Text style={[styles.previewEmojiHeaderText, { color: colors.textSecondary }]}>
                      {t('common.cancel', 'Cancel')}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.previewEmojiTitle, { color: colors.text }]}>
                    {t('inventory.selectIcon', 'Select Icon')}
                  </Text>
                  <View style={{ width: 60 }} />
                </View>
                <EmojiPicker
                  maxHeight={400}
                  showSearch={true}
                  showCategories={true}
                  onSelect={(entry: EmojiEntry) => {
                    applyPreviewQuickEdit('emoji', entry.id);
                    closePreviewQuickEdit();
                  }}
                />
              </View>
            </View>
          </Modal>

          {/* NUTRITION PER 100 G INFO TOOLTIP */}
          <Modal
            visible={makeMyRecipeNutritionInfoVisible}
            transparent={true}
            animationType="none"
            onRequestClose={closeMakeMyRecipeNutritionInfo}
          >
            <Pressable style={styles.nutritionInfoOverlay} onPress={closeMakeMyRecipeNutritionInfo}>
              <Animated.View
                style={[
                  styles.nutritionInfoTooltip,
                  makeMyRecipeNutritionInfoAnchor?.showAbove
                    ? { bottom: makeMyRecipeNutritionInfoAnchor.offset }
                    : { top: makeMyRecipeNutritionInfoAnchor?.offset ?? 0 },
                  { opacity: makeMyRecipeNutritionInfoOpacity },
                ]}
              >
                <View style={styles.nutritionInfoClip}>
                  {Platform.OS === 'ios' ? (
                    <BlurView intensity={50} tint={isLight ? 'light' : 'dark'}>
                      <View style={[styles.nutritionInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(18,18,18,0.55)' }]}>
                        <Text style={[styles.nutritionInfoText, { color: colors.textSecondary }]}>
                          {t('inventory.nutritionPer100gInfo', 'Nutrition values are shown per 100 g.')}
                        </Text>
                      </View>
                    </BlurView>
                  ) : (
                    <View style={[styles.nutritionInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(24,26,28,0.97)' }]}>
                      <Text style={[styles.nutritionInfoText, { color: colors.textSecondary }]}>
                        {t('inventory.nutritionPer100gInfo', 'Nutrition values are shown per 100 g.')}
                      </Text>
                    </View>
                  )}
                </View>
              </Animated.View>
            </Pressable>
          </Modal>

          {/* Product Picker Modal */}
          <Modal
            visible={showPreviewProductPicker}
            transparent={true}
            animationType="slide"
            onRequestClose={() => { setShowPreviewProductPicker(false); setPreviewProductPickerSearch(''); }}
          >
            <KeyboardAvoidingView
              style={styles.previewQuickEditKeyboardAvoid}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
            <TouchableOpacity
              style={styles.previewPickerOverlay}
              activeOpacity={1}
              onPress={() => { setShowPreviewProductPicker(false); setPreviewProductPickerSearch(''); }}
            >
              <View
                style={[
                  styles.previewProductPickerContainer,
                  { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' },
                ]}
                onStartShouldSetResponder={() => true}
              >
                <View style={styles.previewProductPickerHeader}>
                  <TouchableOpacity
                    onPress={() => { setShowPreviewProductPicker(false); setPreviewProductPickerSearch(''); }}
                    style={styles.previewProductPickerCancelButton}
                  >
                    <Text style={[styles.previewProductPickerButtonText, { color: colors.textSecondary }]}>
                      {t('common.cancel', 'Cancel')}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.previewProductPickerTitle, { color: colors.text }]}>
                    {t('recipeDetailScreen.selectProduct', 'Select Product')}
                  </Text>
                  <View style={{ width: 60 }} />
                </View>

                <View style={[styles.previewProductPickerSearchContainer, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
                  <Ionicons name="search" size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
                  <TextInput
                    style={[styles.previewProductPickerSearchInput, { color: colors.text }]}
                    placeholder={t('recipeDetailScreen.searchProducts', 'Search products...')}
                    placeholderTextColor={colors.textSecondary}
                    value={previewProductPickerSearch}
                    onChangeText={setPreviewProductPickerSearch}
                    autoCorrect={false}
                  />
                  {previewProductPickerSearch.length > 0 && (
                    <TouchableOpacity onPress={() => setPreviewProductPickerSearch('')}>
                      <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                    </TouchableOpacity>
                  )}
                </View>

                <ScrollView
                  style={styles.previewProductPickerScrollView}
                  contentContainerStyle={styles.previewProductPickerList}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {previewGroupedPickerItems.map((group) => (
                    <View key={group.categoryKey}>
                      <View style={styles.previewPickerCategoryHeader}>
                        <HoloEmoji emoji={group.categoryIcon} size={20} />
                        <Text style={[styles.previewPickerCategoryTitle, { color: colors.textSecondary }]}>
                          {group.categoryLabel}
                        </Text>
                      </View>
                      {group.items.map((invItem) => {
                        const emoji = getProductIcon(invItem.name, invItem.category);
                        return (
                          <TouchableOpacity
                            key={invItem.id}
                            style={styles.previewProductPickerItem}
                            onPress={() => previewProductPickerMode === 'add' ? handlePreviewAddProduct(invItem) : handlePreviewReplaceProduct(invItem)}
                          >
                            <HoloEmoji emoji={emoji} name={invItem.name} size={48} />
                            <View style={styles.previewProductPickerItemContent}>
                              <Text style={[styles.previewProductPickerItemName, { color: colors.text }]}>
                                {getTranslatedName(invItem.name)}
                              </Text>
                              <Text style={[styles.previewProductPickerItemInfo, { color: colors.textSecondary }]}>
                                {formatWithUnit(invItem.quantity, invItem.unit)}
                              </Text>
                            </View>
                            <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ))}
                </ScrollView>
              </View>
            </TouchableOpacity>
            </KeyboardAvoidingView>
          </Modal>

          {/* Inline Item Editor Modal */}
          <Modal
            visible={showPreviewInlineEditor}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={() => { setShowPreviewInlineEditor(false); setPreviewEditingItemId(null); }}
          >
            <ScreenBackground>
              <SafeAreaView style={styles.previewInlineEditorSafeArea}>
                <View style={{ flex: 1 }}>
                  <View style={styles.previewInlineEditorHeader}>
                    <TouchableOpacity
                      onPress={() => { setShowPreviewInlineEditor(false); setPreviewEditingItemId(null); }}
                      style={styles.previewInlineEditorCloseBtn}
                    >
                      <Ionicons name="close" size={24} color={colors.text} />
                    </TouchableOpacity>
                    <Text style={[styles.previewInlineEditorTitle, { color: colors.text }]}>
                      {t('manualAdd.editItem', 'Edit Item')}
                    </Text>
                    <TouchableOpacity onPress={handlePreviewSaveInlineEdit} style={styles.previewInlineEditorSaveBtn}>
                      <Text style={[styles.previewInlineEditorSaveText, { color: colors.deepTurquoise }]}>
                        {t('common.save', 'Save')}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <KeyboardAwareScrollView
                    style={{ flex: 1 }}
                    contentContainerStyle={styles.previewInlineEditorContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                  >
                    <Card style={styles.previewInlineEditorCard} padding={spacing.lg}>
                      {/* Name + Emoji */}
                      <View style={styles.previewInlineEditorField}>
                        <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                          {t('inventory.name', 'Name')}
                        </Text>
                        <View style={styles.previewInlineEditorNameRow}>
                          <TouchableOpacity
                            onPress={() => setShowPreviewEditEmojiPicker(true)}
                            style={[styles.previewInlineEditorEmojiBtn, { borderColor: colors.divider, backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}
                          >
                            <HoloEmoji emoji={previewEditEmoji || getProductIcon(previewEditName, previewEditCategory)} name={previewEditName} size={44} />
                          </TouchableOpacity>
                          <TextInput
                            style={[styles.previewInlineEditorInput, styles.previewInlineEditorNameInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}
                            value={previewEditName}
                            onChangeText={setPreviewEditName}
                            autoCapitalize="words"
                          />
                        </View>
                      </View>

                      {/* Quantity + Unit */}
                      <View style={styles.previewInlineEditorRow}>
                        <View style={[styles.previewInlineEditorField, { flex: 1, marginRight: spacing.md }]}>
                          <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                            {t('inventory.quantity', 'Quantity')}
                          </Text>
                          <AmountTextInput
                            style={[styles.previewInlineEditorInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}
                            value={previewEditQuantity}
                            onChangeText={setPreviewEditQuantity}
                            keyboardType="decimal-pad"
                            placeholder="1"
                            placeholderTextColor={colors.textSecondary}
                          />
                        </View>
                        <View style={[styles.previewInlineEditorField, { flex: 1 }]}>
                          <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                            {t('inventory.unit', 'Unit')}
                          </Text>
                          <View style={styles.previewInlineEditorUnitPicker}>
                            {PREVIEW_EDIT_UNITS.map((u) => (
                              <TouchableOpacity
                                key={u}
                                onPress={() => setPreviewEditUnit(u)}
                                style={[styles.previewInlineEditorUnitChip, { backgroundColor: previewEditUnit === u ? colors.deepTurquoise : 'transparent', borderColor: previewEditUnit === u ? colors.deepTurquoise : colors.divider }]}
                              >
                                <Text style={[styles.previewInlineEditorUnitText, { color: previewEditUnit === u ? '#FFFFFF' : colors.text }]}>
                                  {getPreviewEditUnitLabel(u)}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                      </View>

                      {/* Location */}
                      <View style={styles.previewInlineEditorField}>
                        <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                          {t('inventory.location', 'Location')}
                        </Text>
                        <View style={styles.previewInlineEditorSegmented}>
                          {EDIT_LOCATION_OPTIONS.map((opt) => {
                            const active = previewEditLocation === opt.key;
                            return (
                              <TouchableOpacity
                                key={opt.key}
                                onPress={() => { setPreviewEditLocation(opt.key); setPreviewEditCategory(''); }}
                                style={[styles.previewInlineEditorSegmentBtn, active && { backgroundColor: colors.deepTurquoise }]}
                              >
                                <HoloEmoji emoji={opt.icon} size={30} />
                                <Text style={[styles.previewInlineEditorSegmentLabel, { color: active ? '#FFFFFF' : colors.text }]}>
                                  {t(opt.labelKey).replace(/-\n/g, '').replace(/\n/g, ' ')}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>

                      {/* Category */}
                      <View style={styles.previewInlineEditorField}>
                        <Text style={[styles.previewInlineEditorLabel, { color: colors.text }]}>
                          {t('inventory.category', 'Category')}
                        </Text>
                        <View style={styles.previewInlineEditorCategoryGrid}>
                          {previewEditAvailableCategories.map((cat) => {
                            const active = previewEditCategory === cat.key;
                            return (
                              <TouchableOpacity
                                key={cat.key}
                                onPress={() => setPreviewEditCategory(cat.key)}
                                style={[styles.previewInlineEditorCategoryChip, { backgroundColor: active ? colors.deepTurquoise : isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.65)', borderColor: active ? colors.deepTurquoise : colors.divider }]}
                              >
                                <Text style={[styles.previewInlineEditorCategoryText, { color: active ? '#FFFFFF' : colors.text }]}>
                                  {t(cat.labelKey)}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>

                      <View style={{ marginTop: spacing.md }}>
                        <Button
                          title={t('common.save', 'Save')}
                          onPress={handlePreviewSaveInlineEdit}
                          variant="primary"
                          size="medium"
                          style={{ width: '100%' }}
                        />
                      </View>
                    </Card>
                  </KeyboardAwareScrollView>
                </View>

                {/* Emoji Picker for inline editor */}
                <Modal
                  visible={showPreviewEditEmojiPicker}
                  transparent={true}
                  animationType="slide"
                  onRequestClose={() => setShowPreviewEditEmojiPicker(false)}
                >
                  <View style={styles.previewEmojiOverlay}>
                    <TouchableOpacity
                      style={StyleSheet.absoluteFill}
                      activeOpacity={1}
                      onPress={() => setShowPreviewEditEmojiPicker(false)}
                    />
                    <View style={[styles.previewEmojiContainer, { backgroundColor: isDark ? colors.charcoal : '#FFFFFF' }]}>
                      <View style={styles.previewEmojiHeader}>
                        <TouchableOpacity onPress={() => setShowPreviewEditEmojiPicker(false)}>
                          <Text style={[styles.previewEmojiHeaderText, { color: colors.textSecondary }]}>
                            {t('common.cancel', 'Cancel')}
                          </Text>
                        </TouchableOpacity>
                        <Text style={[styles.previewEmojiTitle, { color: colors.text }]}>
                          {t('inventory.selectIcon', 'Select Icon')}
                        </Text>
                        <TouchableOpacity onPress={() => { setPreviewEditEmoji(null); setShowPreviewEditEmojiPicker(false); }}>
                          <Text style={[styles.previewEmojiHeaderText, { color: colors.deepTurquoise }]}>
                            {t('inventory.autoIcon', 'Auto')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      <EmojiPicker
                        maxHeight={300}
                        showSearch={true}
                        showCategories={true}
                        onSelect={(entry: EmojiEntry) => {
                          setPreviewEditEmoji(entry.id);
                          setShowPreviewEditEmojiPicker(false);
                        }}
                      />
                    </View>
                  </View>
                </Modal>
              </SafeAreaView>
            </ScreenBackground>
          </Modal>
        </View>

        <ServingsModal
          visible={showMakeMyRecipeServings}
          question={t('recipeDetailScreen.alerts.logMealPortionsQuestion', 'How many servings did you eat?')}
          confirmLabel={t('common.continue', 'Continue')}
          onClose={() => setShowMakeMyRecipeServings(false)}
          onConfirm={(portions) => {
            setShowMakeMyRecipeServings(false);
            setMakeMyRecipeServingsValue(portions);
            setShowMakeMyRecipeLogConfirm(true);
          }}
        />

        <LogMealConfirmModal
          visible={showMakeMyRecipeLogConfirm}
          portion={makeMyRecipePortion}
          onClose={() => {
            // Declining the log declines the log and nothing else: the removal
            // the user asked for goes ahead exactly as it does from "Log meal",
            // Holo's overlay and all, just without the meal entry.
            setShowMakeMyRecipeLogConfirm(false);
            setMakeMyRecipeServingsValue(null);
            executeMakeMyRecipeDeduction(null);
          }}
          onConfirm={(loggedPortion) => {
            const portionsEaten = makeMyRecipeServingsValue ?? 1;
            setShowMakeMyRecipeLogConfirm(false);
            setMakeMyRecipeServingsValue(null);
            executeMakeMyRecipeDeduction(portionsEaten, loggedPortion);
          }}
        />

        <HoloScanLoadingOverlay
          visible={showMakeMyRecipeLoading}
          context="makeRecipe"
        />
        </SafeAreaProvider>
      </Modal>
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
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleContainer: {
    position: 'absolute',
    left: 52,
    right: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerEmoji: {
    fontSize: 24,
    marginRight: spacing.sm,
  },
  headerTitle: {
    ...textStyles.h2,
    fontSize: 22,
    textAlign: 'center',
    maxWidth: HEADER_TITLE_MAX_WIDTH,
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
    paddingBottom: spacing['4xl'] + 50, // Extra padding to ensure full scroll
  },
  shelvesContainer: {
    marginBottom: spacing.xl,
  },
  // Reproduces the shelf container's bottom margin now that the shelves are
  // virtualized cells rather than children of a single wrapper.
  shelvesFooterSpacer: {
    height: spacing.xl,
  },
  selectedItemsWrapper: {
    marginBottom: spacing.md,
  },
  deleteBarContainer: {
    marginBottom: spacing.md,
  },
  deleteItemsScroll: {
    marginBottom: spacing.sm,
  },
  deleteItemsScrollContainer: {
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  deleteItemChip: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 87, 87, 0.1)',
    borderRadius: 16,
    padding: spacing.sm,
    minWidth: 70,
    maxWidth: 90,
    borderWidth: 2,
  },
  deleteItemIconWrapper: {
    position: 'relative',
    marginBottom: spacing.xs,
  },
  deleteItemIcon: {
    fontSize: 32,
    lineHeight: 32,
  },
  deleteItemName: {
    ...textStyles.caption,
    fontSize: 11,
    textAlign: 'center',
    flex: 1,
  },
  deleteCheckBadge: {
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
  },
  deleteButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  shelfItemsContainer: {
    flexDirection: 'row',
    width: '100%',
    alignItems: 'stretch',
    gap: spacing.sm,
  },
  itemButtonSpacing: {
    marginLeft: spacing.sm,
  },
  itemIcon: {
    fontSize: 36,
    lineHeight: 40,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    height: 40,
  },
  justUsedExpiry: {
    ...textStyles.caption,
    fontSize: 8,
    fontWeight: '500',
    textAlign: 'center',
  },
  itemAmount: {
    ...textStyles.caption,
    fontSize: 10,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 2,
    width: '100%',
    overflow: 'hidden',
  },
  ownerBadge: {
    position: 'absolute',
    top: -4,
    left: -4,
  },
  itemMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  badge: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    ...textStyles.caption,
    fontSize: 9,
    fontWeight: '600',
  },
  emptyCard: {
    alignItems: 'center',
    borderRadius: 24,
    marginTop: spacing.xl,
  },
  emptyEmoji: {
    fontSize: 32,
    marginBottom: spacing.md,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 16,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  emptySubtext: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },
  // Make My Recipe Modal styles (matching HomeScreen/RecipeDetailScreen)
  makeMyRecipeFullContainer: {
    flex: 1,
    position: 'relative',
  },
  makeMyRecipeSafeArea: {
    flex: 1,
  },
  makeMyRecipeGlow: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
    opacity: 0.55,
  },
  makeMyRecipeGlowTop: {
    top: -40,
    right: -80,
  },
  makeMyRecipeGlowBottom: {
    bottom: -120,
    left: -60,
  },
  makeMyRecipeGlowLight: {
    backgroundColor: 'rgba(166, 245, 232, 0.55)',
  },
  makeMyRecipeGlowLightSoft: {
    backgroundColor: 'rgba(126, 183, 191, 0.35)',
  },
  makeMyRecipeGlowDark: {
    backgroundColor: 'rgba(255, 215, 0, 0.15)',
  },
  makeMyRecipeGlowDarkSoft: {
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
  },
  makeMyRecipeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  makeMyRecipeCloseBtn: {
    padding: spacing.xs,
  },
  makeMyRecipeTitle: {
    ...textStyles.h2,
    fontSize: 20,
    flex: 1,
    textAlign: 'center',
  },
  makeMyRecipeSelectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  makeMyRecipeSelectAllText: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 15,
  },
  makeMyRecipeScrollView: {
    flex: 1,
  },
  makeMyRecipeScrollContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing['4xl'],
  },
  makeMyRecipeFormCard: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  makeMyRecipeItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    minHeight: 68,
  },
  makeMyRecipeCheckbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    marginTop: 2,
  },
  makeMyRecipeItemContent: {
    flex: 1,
    minWidth: 0,
  },
  makeMyRecipeItemName: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    marginBottom: spacing.xs,
  },
  makeMyRecipeTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  makeMyRecipeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
    gap: 4,
  },
  makeMyRecipeTagText: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  makeMyRecipeEditButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  makeMyRecipeQtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  makeMyRecipeQtyPill: {
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 11,
    backgroundColor: 'rgba(50, 192, 181, 0.12)',
  },
  makeMyRecipeQtyPillText: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 1,
  },
  makeMyRecipeQtyStockText: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  // Nutrition block in the expanded panel — minimal monochrome styling,
  // separated from surrounding content by hairline dividers only.
  makeMyRecipeNutritionBlock: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingVertical: 20,
  },
  makeMyRecipeNutritionTitle: {
    fontSize: 15,
    fontWeight: '500',
  },
  makeMyRecipeKcalValue: {
    fontSize: 17,
    fontWeight: '600',
  },
  makeMyRecipeKcalUnit: {
    fontSize: 13,
    fontWeight: '400',
  },
  makeMyRecipeMacroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
  },
  makeMyRecipeMacroValue: {
    fontSize: 17,
    fontWeight: '600',
  },
  makeMyRecipeMacroLabel: {
    fontSize: 11,
    fontWeight: '400',
    letterSpacing: 1.2,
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
  macroCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  makeMyRecipeExpandedInfo: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginLeft: 50,
    marginRight: spacing.xs,
    marginBottom: spacing.sm,
  },
  makeMyRecipeInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  makeMyRecipeInfoLabel: {
    ...textStyles.caption,
    fontSize: 13,
  },
  makeMyRecipeInfoValue: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
  },
  makeMyRecipeReplaceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    borderWidth: 1.5,
    borderRadius: 14,
    gap: spacing.xs,
  },
  makeMyRecipeReplaceButtonText: {
    ...textStyles.body,
    fontSize: 13,
    fontWeight: '600',
  },
  makeMyRecipeSaveButtonContainer: {
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.xs,
  },
  makeMyRecipeSaveButton: {
    width: '100%',
  },
  // Quick Edit Popup styles (for preview)
  previewPickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  previewQuickEditKeyboardAvoid: {
    flex: 1,
  },
  previewQuickEditContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    paddingTop: spacing.lg,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  previewQuickEditContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  previewQuickEditTitle: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  previewQuickEditQuantityRow: {
    gap: spacing.md,
  },
  previewQuickEditInput: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 14,
    padding: spacing.md,
    fontSize: 18,
    fontWeight: '600',
    minHeight: 52,
  },
  previewQuickEditUnitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  previewQuickEditUnitChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  previewQuickEditUnitText: {
    ...textStyles.caption,
    fontSize: 14,
    fontWeight: '500',
  },
  previewQuickEditDoneBtn: {
    marginTop: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  previewQuickEditDoneText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  previewQuickEditChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  previewQuickEditCategoryChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  previewQuickEditCategoryText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
  },
  previewQuickEditLocationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  previewQuickEditLocationBtn: {
    flex: 1,
    minWidth: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: 14,
    minHeight: 44,
    gap: 4,
  },
  previewQuickEditLocationLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  // Emoji Picker styles (for preview)
  previewEmojiOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  previewEmojiContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: spacing.xl,
    maxHeight: '60%',
  },
  previewEmojiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.1)',
  },
  previewEmojiTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  previewEmojiHeaderText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
  },
  // Product Picker styles (for preview)
  previewProductPickerContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: spacing.xl + 34,
    maxHeight: '65%',
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  previewProductPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  previewProductPickerSearchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.base,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 10,
  },
  previewProductPickerSearchInput: {
    flex: 1,
    fontSize: 15,
    padding: 0,
    margin: 0,
    height: 36,
    includeFontPadding: false,
  },
  previewProductPickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 17,
    flex: 1,
    textAlign: 'center',
  },
  previewProductPickerCancelButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    minWidth: 70,
  },
  previewProductPickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
  },
  previewProductPickerScrollView: {
    maxHeight: 350,
  },
  previewProductPickerList: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    paddingBottom: spacing['2xl'],
  },
  previewProductPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: 16,
    backgroundColor: 'rgba(50, 192, 181, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.1)',
    minHeight: 64,
  },
  previewProductPickerItemContent: {
    flex: 1,
    minWidth: 0,
  },
  previewProductPickerItemName: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
  },
  previewProductPickerItemInfo: {
    ...textStyles.caption,
    fontSize: 13,
    marginTop: 3,
  },
  previewPickerCategoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    marginTop: spacing.sm,
  },
  previewPickerCategoryTitle: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  // Inline Editor styles (for preview)
  previewInlineEditorSafeArea: {
    flex: 1,
  },
  previewInlineEditorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  previewInlineEditorCloseBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewInlineEditorTitle: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '600',
  },
  previewInlineEditorSaveBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  previewInlineEditorSaveText: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
  },
  previewInlineEditorContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing['2xl'],
  },
  previewInlineEditorCard: {
    borderRadius: 24,
  },
  previewInlineEditorField: {
    marginBottom: spacing.lg,
  },
  previewInlineEditorLabel: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  previewInlineEditorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  previewInlineEditorEmojiBtn: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewInlineEditorInput: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 14,
    padding: spacing.md,
    fontSize: 15,
    minHeight: 52,
  },
  previewInlineEditorNameInput: {
    flex: 1,
  },
  previewInlineEditorRow: {
    flexDirection: 'row',
  },
  previewInlineEditorUnitPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  previewInlineEditorUnitChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  previewInlineEditorUnitText: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
  },
  previewInlineEditorSegmented: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  previewInlineEditorSegmentBtn: {
    flex: 1,
    minWidth: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Platform.OS === 'android' ? 12 : spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: 'transparent',
    minHeight: Platform.OS === 'android' ? 44 : 40,
  },
  previewInlineEditorSegmentLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  previewInlineEditorCategoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  previewInlineEditorCategoryChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 14,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    flexShrink: 1,
  },
  previewInlineEditorCategoryText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
});