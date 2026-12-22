/**
 * Shopping List Screen
 * Overview of shopping lists
 */

import { filmPass } from '@/features/films/filmBonus';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Platform,
  Animated,
  Dimensions,
  ActivityIndicator,
  AppState,
  type LayoutRectangle,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { BlurView } from 'expo-blur';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { SafeAreaView, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect, useRoute, useScrollToTop, useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { holoAlert } from '@/store/useHoloPromptStore';
import { HoloPrompt } from '@/components/ui/HoloPrompt';
import { Card } from '@/components/ui/Card';
import { GuideCard } from '@/components/holo/GuideCard';
import { BudgetReviewSheet, ReadyForWeekBlock, type WeekRow } from '@/components/shopping/ReadyForWeekBlock';
import { ShoppingFilters } from '@/components/shopping/ShoppingFilters';
import { SourceBadge } from '@/components/shopping/SourceBadge';
import { ShoppingWeekCard } from '@/components/shopping/ShoppingWeekCard';
import { ChallengeCard } from '@/components/shopping/ChallengeCard';
import { ShoppingItemRow, type RowReason } from '@/components/shopping/ShoppingItemRow';
import { hasBuyLessHint, useAnalyticsPrefs } from '@/analytics/useAnalyticsPrefs';
import { currencyFor } from '@/analytics/useAnalyticsFormat';
import { ShoppingAisleCard } from '@/components/shopping/ShoppingAisleCard';
import { ShoppingRecipeCard } from '@/components/shopping/ShoppingRecipeCard';
import { DishPlanner } from '@/components/shopping/DishPlanner';
import { ShoppingMoreMenu, type MoreMenuItem } from '@/components/shopping/ShoppingMoreMenu';
import { START_SHOPPING_HEIGHT, StartShoppingBar } from '@/components/shopping/StartShoppingBar';
import { ShoppingDailyBubble, ShoppingHoloBubbles, type BubbleView } from '@/components/shopping/ShoppingHoloBubbles';
import { BuyAgainBanner, BuyAgainLearningCard, BuyAgainRow, BuyAgainSectionCard, LastShopCard } from '@/components/shopping/BuyAgainCards';
import { BuyAgainItemSheet } from '@/components/shopping/BuyAgainItemSheet';
import { BuyAgainToast } from '@/components/shopping/BuyAgainToast';
import { TripSummaryCard } from '@/components/shopping/TripSummaryCard';
import { tripSummary, type TripSummary } from '@/shopping/trip';
import { useShoppingChallenges } from '@/shopping/useShoppingChallenges';
import { buyLessLine, useBuyLessStore } from '@/shopping/buyLess';
import { trackFeature } from '@/services/insightEventTracker';
import { IN_STORE_ACTIONS_HEIGHT, InStoreActions, InStoreAisle, InStoreHeader, InStoreProgressCard, type InStoreSuggest } from '@/components/shopping/InStoreMode';
import { nextAisle, pickAisle, skipAisle } from '@/shopping/inStore';
import {
  LEARN_SHOPS,
  activeNotUsual,
  addDays,
  boughtInLast,
  cadenceLabel,
  dayToDate,
  deriveUsuals,
  shopDays,
  splitSections,
  timeline,
  tripDay,
  useNotUsualStore,
  whenLabel,
  type BuyAgainSectionKey,
  type Usual,
  type UsualSize,
} from '@/shopping/buyAgain';
import { useBuyAgainPrices } from '@/shopping/useBuyAgainPrices';
import { FOCUS_REFRESH_MAX_AGE_MS, shouldRefreshOnFocus } from '@/utils/focusRefresh';
import { EMPTY_HABITS, applyShoppingFilter, badgeFor, favouriteToRestock, fetchHabits, mergeKeys, nameKey, useShoppingMarksStore, type ShoppingFilterKey, type ShoppingHabits } from '@/shopping/essentials';
import { fetchBudgetPreview, overBy, swapQuantity, type BudgetPreview, type BudgetSwap } from '@/shopping/budget';
import { notFoundOptions, replacementQuantity } from '@/shopping/notFoundSwaps';
import { fetchSwapRules, type SwapRule } from '@/recipes/swapApi';
import { canStepQuantity, dishEmoji, familyAdders, groupByRecipe, hasUnseen, localDay, markAutoShown, markDismissed, markSeen, pickDailyBubble, reasonKind, recipesCovered, tappedBubbles, type HoloBubble } from '@/shopping/redesign';
import { useHoloBubbleState } from '@/shopping/useHoloBubbleState';
import { useMealPlanStore } from '@/store/useMealPlanStore';
import { useRecipesWidgetData } from '@/widgets/data/recipes';
import { isFeatureEnabled } from '@/services/featureFlags';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { TrainerBubbleHost } from '@/components/trainer/bubble/TrainerBubbleHost';
import { Button } from '@/components/ui/Button';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';
import { useTheme } from '@/hooks/useTheme';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useTabRetap } from '@/hooks/useTabRetap';
import { useAuthStore } from '@/store/useAuthStore';
import { useShoppingListStore, ShoppingListItem, normalizeToShoppingPieces } from '@/store/useShoppingListStore';
import { useInventoryStore, InventoryItem } from '@/store/useInventoryStore';
import { useJustAddedStore, type JustAddedItem } from '@/store/useJustAddedStore';
import { useInventoryLimitGate } from '@/features/subscription/useInventoryLimitGate';
import { isInventoryLimitError } from '@/features/subscription/inventoryLimit';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { isShoppingLimitError } from '@/features/subscription/shoppingLimit';
import { canUseFeature } from '@/features/subscription/entitlements';
import { holoToast } from '@/store/useHoloToastStore';
import { requestFeedback } from '@/store/useFeedbackStore';
import { spacing, layout, textStyles, borderRadius } from '@/theme';
import { SHOPPING_LIST_CATEGORIES, INVENTORY_CATEGORIES, ESSENTIALS_CATEGORY } from '@/config/constants';
import { getCategoryIcon, getProductIcon } from '@/utils/productIcons';
import { estimateExpiryDate } from '@/utils/productDetection';
import { classifyStorage } from '@/utils/storageClassifier';
import { shoppingAisleForProduct } from '@/utils/shoppingCategory';
import { markExpiryRemoved, unmarkExpiryRemoved, shouldSkipExpiryEstimate } from '@/utils/previewExpiry';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { ReviewItemRow } from '@/components/ui/ReviewItemRow';
import { AddToFridgeItemEditorModal } from './AddToFridgeItemEditorModal';
import type { FridgeItem } from './AddToFridgeFromShoppingScreen';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useFamilyStore, FamilyShoppingItem, FamilyInventoryItem } from '@/store/useFamilyStore';
import { useUserStore } from '@/store/useUserStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { TourAnchor, TourScrollHost } from '@/features/tour';
import { useTourRecheck } from '@/features/tour/useTourRecheck';
import { estimateTotalPriceUSDForCountry } from '@/utils/averageProductPrices';
import { convertPrice, formatPrice, getCurrencyInfo } from '@/utils/currencyConversion';
import { formatMoney, fromMinor, toMinor, type Money } from '@/utils/money';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '@/services/api';
import { parseLimitError } from '@/services/limitErrorToast';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { getReverseProductMap, getCanonicalKey, matchesAcrossLanguages } from '@/hooks/useProductTranslation';
import { checkInventoryDuplicate } from '@/shopping/atHome';
import { useRecipeNameTranslation } from '@/hooks/useRecipeNameTranslation';
import { useRecipeStore, normalizeRecipe, type Recipe } from '@/store/useRecipeStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { cachedProductName, useProductNameCache } from '@/utils/productNameCache';
import { getRecipeLibraryById, getRecipesByIds } from '@/services/recipeLibraryApi';
import { supabase } from '@/services/supabase';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { ShoppingChatPanel, type ShoppingChatListItem, type ShoppingProposalItem } from '@/features/holoShoppingChat';

// Recipes that live in the library are the ones with a database id, and only
// those have a title the backend can hand back in another language.
const LIBRARY_RECIPE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Picker constants for day/month expiry date picker (no year)
const PICKER_ITEM_HEIGHT = 44;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

// Interface for items being added to inventory with editable fields
interface EditableInventoryItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  expiration_date: string | null;
  emoji: string;
  /**
   * Household essentials (nappies, pet food, ...) are not food, so they get no
   * fridge card and no shelf. They still ride along in this batch: the user
   * bought them, so confirming clears them off the shopping list and nothing
   * else.
   */
  isEssential?: boolean;
  /** The user changed the location in the editor, so it is saved as their choice. */
  locationEdited?: boolean;
}

// 'recipe' is the redesign's By recipe tab (shopping_v2 only).
type ViewMode = 'list' | 'store' | 'buyAgain' | 'recipe';

/** Lines whose stored category maps to no aisle; the redesign shows them in an "Other" card. */
const OTHER_AISLE = '__other';
/** Height of the floating tab bar (LiquidGlassTabBar), for the sticky Start shopping button. */
const TAB_BAR_HEIGHT = 68;
// Redesign layout, measured on references 01/07 (393 pt wide).
const V3_GUTTER = 18;
const V3_HEADER_GAP = 16;
const V3_DAILY_OVERLAP = 38;
const BUY_AGAIN_TOAST_MS = 5000;
/** Trip chips shown before "+N more". */
const TRIP_CHIPS = 6;
/** Header sliders button (09/10): 40 pt glass circle, its top 15 pt under the header's top edge. */
const V3_MENU_SIZE = 40;
const V3_MENU_TOP = 15;
/** In-store: pause after an aisle's last tick before the next aisle slides in. */
const STORE_AISLE_ADVANCE_MS = 700;

// Shared empty list, so a list with no items yet does not hand a fresh array to
// the memos below on every render and invalidate all of them.
const NO_SHOPPING_ITEMS: ShoppingListItem[] = [];

/** The matrix key the budget UI on this screen already gates on. */
const BUDGET_PRICE_FEATURE = 'shopping.budget_price_counting' as const;
const SHOPPING_LIMIT_RETURN = { returnRoute: 'Main', returnParams: { screen: 'ShoppingList' } };

interface EstimateValue {
  totalMinor: number;
  currency: string;
  missingPriceCount: number;
  /** S18: per-line prices when the server answered (Budget filter sorts by them). */
  lines?: { name: string; lineTotalMinor: number }[];
}

/**
 * The last estimate the server gave us, keyed by the content of the request that
 * produced it.
 *
 * Opening this tab refetches the lists, and the store rebuilds those arrays with
 * fresh identities even when not a single field changed — so keying on the
 * payload instead of on array identity is what stops merely revisiting the tab
 * from spending another of the 80 monthly estimates. Held at module scope so
 * leaving and re-entering the tab reuses it; per-session by design, since prices
 * should not be cached across launches.
 */
let lastServerEstimate: { signature: string; value: EstimateValue } | null = null;

// Helper function to capitalize first letter of product names

const capitalizeProductName = (name: string): string => {
  if (!name) return name;
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
};

// Helper function to format category names using translations
const formatCategoryName = (categoryKey: string, t: any): string => {
  // Map category keys to translation keys - only use valid categories from home page
  const categoryTranslationMap: Record<string, string> = {
    // Fridge categories
    [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 'home.categories.vegetablesFruits',
    [INVENTORY_CATEGORIES.DAIRY_EGGS]: 'home.categories.dairyEggs',
    [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 'home.categories.meatFishProtein',
    [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 'home.categories.grainsBakery',
    [INVENTORY_CATEGORIES.FATS_OILS]: 'home.categories.fatsOils',
    [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 'home.categories.readyMealsLeftovers',
    [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 'home.categories.sweetsSnacks',
    // Pantry categories
    [INVENTORY_CATEGORIES.GRAINS_PASTA]: 'home.pantryCategories.grainsPasta',
    [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 'home.pantryCategories.legumesBeans',
    [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 'home.pantryCategories.spicesSeasonings',
    [INVENTORY_CATEGORIES.BAKING]: 'home.pantryCategories.baking',
    [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 'home.pantryCategories.cannedGoodsJars',
    [INVENTORY_CATEGORIES.DRINKS]: 'home.pantryCategories.drinks',
    [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 'home.pantryCategories.oilsVinegarSauces',
    // Household essentials (non-food) - shopping list only
    [ESSENTIALS_CATEGORY]: 'manualAdd.sections.essentials',
  };
  
  const translationKey = categoryTranslationMap[categoryKey];
  if (translationKey) {
    return t(translationKey);
  }
  
  // If category is not found, return a default valid category name
  // This should never happen if categories are properly validated
  return t('home.categories.vegetablesFruits'); // Safe fallback
};

// Default suggestion keys for new users (using translation keys)
const DEFAULT_SUGGESTION_KEYS = ['tomatoes', 'bananas'];

/**
 * Product type keywords that can be extracted from brand names
 * Maps keywords to their translation keys in products namespace
 * Includes multilingual keywords for better brand name recognition
 */
const PRODUCT_TYPE_KEYWORDS: Record<string, string> = {
  // Beverages (English + multilingual)
  'water': 'water',
  'mineral': 'water',
  'sparkling': 'sparklingwater',
  'вода': 'water', // Ukrainian/Russian
  'wasser': 'water', // German
  'eau': 'water', // French
  'agua': 'water', // Spanish
  'acqua': 'water', // Italian
  'juice': 'juice',
  'сок': 'juice', // Russian
  'сік': 'juice', // Ukrainian
  'soda': 'soda',
  'cola': 'soda',
  'coffee': 'coffee',
  'кава': 'coffee', // Ukrainian
  'кофе': 'coffee', // Russian
  'tea': 'tea',
  'чай': 'tea', // Ukrainian/Russian
  'milk': 'milk',
  'молоко': 'milk', // Ukrainian/Russian
  'milch': 'milk', // German
  'lait': 'milk', // French
  'kefir': 'kefir',
  'кефір': 'kefir', // Ukrainian
  'кефир': 'kefir', // Russian
  // Dairy
  'yogurt': 'yogurt',
  'yoghurt': 'yogurt',
  'йогурт': 'yogurt', // Ukrainian/Russian
  'cheese': 'cheese',
  'сир': 'cheese', // Ukrainian
  'сыр': 'cheese', // Russian
  'butter': 'butter',
  'масло': 'butter', // Ukrainian/Russian
  'cream': 'cream',
  'вершки': 'cream', // Ukrainian
  'сливки': 'cream', // Russian
  'сметана': 'sourcream', // Ukrainian/Russian
  'eggs': 'eggs',
  'egg': 'eggs',
  'яйця': 'eggs', // Ukrainian
  'яйца': 'eggs', // Russian
  // Protein
  'chicken': 'chicken',
  'курка': 'chicken', // Ukrainian
  'курица': 'chicken', // Russian
  'beef': 'beef',
  'яловичина': 'beef', // Ukrainian
  'говядина': 'beef', // Russian
  'pork': 'pork',
  'свинина': 'pork', // Ukrainian/Russian
  'fish': 'fish',
  'риба': 'fish', // Ukrainian
  'рыба': 'fish', // Russian
  'salmon': 'salmon',
  'лосось': 'salmon', // Ukrainian/Russian
  'tuna': 'tuna',
  'tofu': 'tofu',
  // Fruits
  'apple': 'apples',
  'яблуко': 'apples', // Ukrainian
  'яблоко': 'apples', // Russian
  'banana': 'bananas',
  'банан': 'bananas', // Ukrainian/Russian
  'orange': 'oranges',
  'апельсин': 'oranges', // Ukrainian/Russian
  'lemon': 'lemon',
  'лимон': 'lemon', // Ukrainian/Russian
  'tomato': 'tomatoes',
  'помідор': 'tomatoes', // Ukrainian
  'помидор': 'tomatoes', // Russian
  'avocado': 'avocado',
  // Vegetables
  'carrot': 'carrots',
  'морква': 'carrots', // Ukrainian
  'морковь': 'carrots', // Russian
  'potato': 'potatoes',
  'картопля': 'potatoes', // Ukrainian
  'картошка': 'potatoes', // Russian
  'onion': 'onions',
  'цибуля': 'onions', // Ukrainian
  'лук': 'onions', // Russian
  'garlic': 'garlic',
  'часник': 'garlic', // Ukrainian
  'чеснок': 'garlic', // Russian
  'broccoli': 'broccoli',
  'spinach': 'spinach',
  'шпинат': 'spinach', // Ukrainian/Russian
  'lettuce': 'lettuce',
  'салат': 'lettuce', // Ukrainian/Russian
  'cucumber': 'cucumber',
  'огірок': 'cucumber', // Ukrainian
  'огурец': 'cucumber', // Russian
  'pepper': 'peppers',
  'перець': 'peppers', // Ukrainian
  'перец': 'peppers', // Russian
  'cabbage': 'cabbage',
  'капуста': 'cabbage', // Ukrainian/Russian
  // Grains
  'bread': 'bread',
  'хліб': 'bread', // Ukrainian
  'хлеб': 'bread', // Russian
  'rice': 'rice',
  'рис': 'rice', // Ukrainian/Russian
  'pasta': 'pasta',
  'макарони': 'pasta', // Ukrainian
  'макароны': 'pasta', // Russian
  'oats': 'oats',
  'cereal': 'cereal',
  'flour': 'flour',
  'борошно': 'flour', // Ukrainian
  'мука': 'flour', // Russian
  // Other
  'oil': 'oil',
  'олія': 'oil', // Ukrainian
  'olive': 'oliveoil',
  'sugar': 'sugar',
  'цукор': 'sugar', // Ukrainian
  'сахар': 'sugar', // Russian
  'salt': 'salt',
  'сіль': 'salt', // Ukrainian
  'соль': 'salt', // Russian
  'honey': 'honey',
  'мед': 'honey', // Ukrainian/Russian
  'chocolate': 'chocolate',
  'шоколад': 'chocolate', // Ukrainian/Russian
  'chips': 'chips',
  'чіпси': 'chips', // Ukrainian
  'чипсы': 'chips', // Russian
  'nuts': 'nuts',
  'горіхи': 'nuts', // Ukrainian
  'орехи': 'nuts', // Russian
  // Sweets
  'sweets': 'sweets',
  'солодощі': 'sweets', // Ukrainian
  'сладости': 'sweets', // Russian
  'dulciuri': 'sweets', // Romanian
  'süßigkeiten': 'sweets', // German
  'sucreries': 'sweets', // French
  'dulces': 'sweets', // Spanish
  'dolci': 'sweets', // Italian
  'słodycze': 'sweets', // Polish
  'saldumynai': 'sweets', // Lithuanian
  // Lithuanian common products
  'druska': 'salt', // Lithuanian
  'cukrus': 'sugar', // Lithuanian
  'miltai': 'flour', // Lithuanian
  'sviestas': 'butter', // Lithuanian
  'actas': 'vinegar', // Lithuanian
  'garstyčios': 'mustard', // Lithuanian
  'svogūnas': 'onions', // Lithuanian
  'svogūnai': 'onions', // Lithuanian
  'česnakas': 'garlic', // Lithuanian
  'pienas': 'milk', // Lithuanian
  'sūris': 'cheese', // Lithuanian
  'jogurtas': 'yogurt', // Lithuanian
  'grietinėlė': 'cream', // Lithuanian
  'grietinė': 'sourcream', // Lithuanian
  'varškė': 'cottagecheese', // Lithuanian
  'kiaušinis': 'eggs', // Lithuanian
  'kiaušiniai': 'eggs', // Lithuanian
  'vištiena': 'chicken', // Lithuanian
  'jautiena': 'beef', // Lithuanian
  'kiauliena': 'pork', // Lithuanian
  'žuvis': 'fish', // Lithuanian
  'lašiša': 'salmon', // Lithuanian
  'obuolys': 'apples', // Lithuanian
  'obuoliai': 'apples', // Lithuanian
  'pomidoras': 'tomatoes', // Lithuanian
  'pomidorai': 'tomatoes', // Lithuanian
  'morka': 'carrots', // Lithuanian
  'morkos': 'carrots', // Lithuanian
  'agurkas': 'cucumber', // Lithuanian
  'agurkai': 'cucumber', // Lithuanian
  'bulvė': 'potatoes', // Lithuanian
  'bulvės': 'potatoes', // Lithuanian
  'kopūstas': 'cabbage', // Lithuanian
  'brokoliai': 'broccoli', // Lithuanian
  'špinatai': 'spinach', // Lithuanian
  'salotos': 'lettuce', // Lithuanian
  'grybai': 'mushrooms', // Lithuanian
  'žirniai': 'peas', // Lithuanian
  'duona': 'bread', // Lithuanian
  'ryžiai': 'rice', // Lithuanian
  'makaronai': 'pasta', // Lithuanian
  'avižos': 'oats', // Lithuanian
  'aliejus': 'oil', // Lithuanian
  'šokoladas': 'chocolate', // Lithuanian
  'saldainiai': 'candy', // Lithuanian
  'traškučiai': 'chips', // Lithuanian
  'riešutai': 'nuts', // Lithuanian
  'migdolai': 'almonds', // Lithuanian
  'medus': 'honey', // Lithuanian
  'kava': 'coffee', // Lithuanian
  'arbata': 'tea', // Lithuanian
  'sultys': 'juice', // Lithuanian
  'vanduo': 'water', // Lithuanian
  'kečupas': 'ketchup', // Lithuanian
  'majonezas': 'mayonnaise', // Lithuanian
  'padažas': 'sauce', // Lithuanian
  'dešra': 'sausage', // Lithuanian
  'kumpis': 'ham', // Lithuanian
  'šoninė': 'bacon', // Lithuanian
  'krevetės': 'shrimp', // Lithuanian
  'ledai': 'icecream', // Lithuanian
  'tortas': 'cake', // Lithuanian
  'sausainiai': 'cookies', // Lithuanian
  'uogienė': 'jam', // Lithuanian
  'prieskoniai': 'spices', // Lithuanian
  'bazilikas': 'basil', // Lithuanian
  'petražolės': 'parsley', // Lithuanian
  'krapai': 'dill', // Lithuanian
  'cinamonas': 'cinnamon', // Lithuanian
  'vanilė': 'vanilla', // Lithuanian
  'imbieras': 'ginger', // Lithuanian
  'citrina': 'lemon', // Lithuanian
  'avokadas': 'avocado', // Lithuanian
  'apelsinas': 'oranges', // Lithuanian
  'braškė': 'strawberries', // Lithuanian
  'braškės': 'strawberries', // Lithuanian
  'cukinija': 'zucchini', // Lithuanian
  'baklažanas': 'eggplant', // Lithuanian
  'pupelės': 'beans', // Lithuanian
  'lęšiai': 'lentils', // Lithuanian
  'avinžirniai': 'chickpeas', // Lithuanian
  'sriuba': 'soup', // Lithuanian
  'spagečiai': 'spaghetti', // Lithuanian
  'mėta': 'mint', // Lithuanian
  'kakava': 'cocoa', // Lithuanian
  'salierai': 'celery', // Lithuanian
  'salieras': 'celery', // Lithuanian
  'želatina': 'gelatine', // Lithuanian
  // Romanian common products
  'apă': 'water', // Romanian
  'lapte': 'milk', // Romanian
  'brânză': 'cheese', // Romanian
  'pâine': 'bread', // Romanian
  'ouă': 'eggs', // Romanian
  'pui': 'chicken', // Romanian
  'carne': 'beef', // Romanian
  'pește': 'fish', // Romanian
  'roșii': 'tomatoes', // Romanian
  'morcovi': 'carrots', // Romanian
  'cartofi': 'potatoes', // Romanian
  'ceapă': 'onions', // Romanian
  'usturoi': 'garlic', // Romanian
  'mere': 'apples', // Romanian
  'banane': 'bananas', // Romanian
  'portocale': 'oranges', // Romanian
  'orez': 'rice', // Romanian
  'paste': 'pasta', // Romanian
  'ulei': 'oil', // Romanian
  'zahăr': 'sugar', // Romanian
  'sare': 'salt', // Romanian
  'miere': 'honey', // Romanian
  'ciocolată': 'chocolate', // Romanian
  'nuci': 'nuts', // Romanian
  'cafea': 'coffee', // Romanian
  'ceai': 'tea', // Romanian
  'suc': 'juice', // Romanian
  'unt': 'butter', // Romanian
  'smântână': 'sourcream', // Romanian
  'iaurt': 'yogurt', // Romanian
  // Stems, so the Ukrainian/Russian/Lithuanian inflected forms all match.
  'сухофрукт': 'driedfruits', // Ukrainian / Russian
  'džiovint': 'driedfruits', // Lithuanian ("džiovinti vaisiai")
};

/**
 * Category to default product translation key mapping
 * Used when brand name doesn't contain recognizable product keywords
 * Uses existing translation keys from products namespace
 */
const CATEGORY_DEFAULT_PRODUCTS: Record<string, string> = {
  [INVENTORY_CATEGORIES.DRINKS]: 'water',
  [INVENTORY_CATEGORIES.DAIRY_EGGS]: 'milk',
  [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 'tomatoes', // Common vegetable
  [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 'chicken', // Common protein
  [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 'bread',
  [INVENTORY_CATEGORIES.GRAINS_PASTA]: 'pasta',
  [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 'beans',
  [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 'spices',
  [INVENTORY_CATEGORIES.BAKING]: 'flour',
  [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 'canned',
  [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 'oil',
  [INVENTORY_CATEGORIES.FATS_OILS]: 'oil',
  [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 'leftovers',
  [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 'sweets',
};

/**
 * Product name to category mapping for better category detection
 * Maps product keywords (multilingual) to their correct categories
 */
const PRODUCT_TO_CATEGORY_MAP: Record<string, string> = {
  // Drinks
  'water': INVENTORY_CATEGORIES.DRINKS,
  'вода': INVENTORY_CATEGORIES.DRINKS,
  'juice': INVENTORY_CATEGORIES.DRINKS,
  'сік': INVENTORY_CATEGORIES.DRINKS,
  'сок': INVENTORY_CATEGORIES.DRINKS,
  'tea': INVENTORY_CATEGORIES.DRINKS,
  'чай': INVENTORY_CATEGORIES.DRINKS,
  'coffee': INVENTORY_CATEGORIES.DRINKS,
  'кава': INVENTORY_CATEGORIES.DRINKS,
  'кофе': INVENTORY_CATEGORIES.DRINKS,
  'soda': INVENTORY_CATEGORIES.DRINKS,
  'cola': INVENTORY_CATEGORIES.DRINKS,
  'lemonade': INVENTORY_CATEGORIES.DRINKS,
  'лимонад': INVENTORY_CATEGORIES.DRINKS,
  // Dairy & Eggs
  'milk': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'молоко': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'cheese': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'сир': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'сыр': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'yogurt': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'йогурт': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'butter': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'масло': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'cream': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'вершки': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'сливки': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'сметана': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'kefir': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'кефір': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'кефир': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'eggs': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'egg': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'яйця': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'яйца': INVENTORY_CATEGORIES.DAIRY_EGGS,
  // Vegetables & Fruits
  'apple': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'яблуко': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'яблоко': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'banana': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'банан': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'orange': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'апельсин': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'tomato': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'помідор': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'помидор': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'carrot': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'морква': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'морковь': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'potato': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'картопля': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'картошка': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'onion': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'цибуля': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'лук': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'cucumber': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'огірок': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'огурец': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'cabbage': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'капуста': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'pepper': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'перець': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'перец': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'lemon': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'лимон': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'garlic': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'часник': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'чеснок': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'avocado': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'авокадо': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'broccoli': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'броколі': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'spinach': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'шпинат': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'lettuce': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'салат': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'grape': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'виноград': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'strawberry': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'полуниця': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'клубника': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'parsley': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'петрушка': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'dill': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'кріп': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'укроп': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'celery': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'селера': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'сельдерей': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'ginger': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'імбир': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'имбирь': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'mushroom': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'гриби': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'грибы': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'zucchini': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'кабачок': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'eggplant': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'баклажан': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'beet': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'буряк': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'свекла': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'pear': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'груша': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'peach': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'персик': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'cherry': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'вишня': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'черешня': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'watermelon': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'кавун': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'арбуз': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'melon': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'диня': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'дыня': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'pumpkin': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'гарбуз': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'тыква': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'corn': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'кукурудза': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'кукуруза': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  // Meat, Fish & Protein
  'chicken': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'курка': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'курица': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'beef': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'яловичина': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'говядина': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'pork': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'свинина': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'fish': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'риба': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'рыба': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'salmon': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'лосось': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'tuna': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'тунець': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'meat': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  "м'ясо": INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'мясо': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'tofu': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'тофу': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  // Grains & Bakery
  'bread': INVENTORY_CATEGORIES.GRAINS_BAKERY,
  'хліб': INVENTORY_CATEGORIES.GRAINS_BAKERY,
  'хлеб': INVENTORY_CATEGORIES.GRAINS_BAKERY,
  'croissant': INVENTORY_CATEGORIES.GRAINS_BAKERY,
  'круасан': INVENTORY_CATEGORIES.GRAINS_BAKERY,
  'bun': INVENTORY_CATEGORIES.GRAINS_BAKERY,
  'булка': INVENTORY_CATEGORIES.GRAINS_BAKERY,
  'булочка': INVENTORY_CATEGORIES.GRAINS_BAKERY,
  // Grains & Pasta
  'pasta': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'макарони': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'макароны': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'rice': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'рис': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'oats': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'вівсянка': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'овсянка': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'cereal': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'крупа': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'buckwheat': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'гречка': INVENTORY_CATEGORIES.GRAINS_PASTA,
  // Sweets & Snacks
  'chocolate': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'шоколад': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'candy': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'цукерки': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'конфеты': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'cookies': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'печиво': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'печенье': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'chips': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'чіпси': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'чипсы': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'sweets': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'солодощі': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'сладости': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'cake': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'торт': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'ice cream': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'морозиво': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'мороженое': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'nuts': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'горіхи': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'орехи': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  // Spices & Seasonings
  'salt': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'сіль': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'соль': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'pepper spice': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  // Longer than the bare 'pepper' above, which is the vegetable, so these win.
  'black pepper': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'ground pepper': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'peppercorn': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'чорний перець': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'мелений перець': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'чёрный перец': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'молотый перец': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'spice': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'спеції': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'специи': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'mustard': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'гірчиця': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'горчица': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'muștar': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'musztarda': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'senf': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'mostaza': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'senape': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'moutarde': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'cinnamon': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'кориця': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'корица': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'paprika': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'паприка': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'cumin': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'кмин': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'тмин': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'oregano': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'орегано': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'turmeric': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'куркума': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'curry': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'карі': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'thyme': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'чебрець': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'bay leaf': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'лавровий': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'sare': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  'druska': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  // Oils & Sauces
  'oil': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'олія': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'масло растительное': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'vinegar': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'оцет': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'уксус': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'sauce': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'соус': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'ketchup': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'кетчуп': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'mayonnaise': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'майонез': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'oțet': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'ocet': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'essig': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'vinagre': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'aceto': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'vinaigre': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'actas': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'soy sauce': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'соєвий соус': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'соевый соус': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  // Baking
  'flour': INVENTORY_CATEGORIES.BAKING,
  'борошно': INVENTORY_CATEGORIES.BAKING,
  'мука': INVENTORY_CATEGORIES.BAKING,
  'sugar': INVENTORY_CATEGORIES.BAKING,
  'цукор': INVENTORY_CATEGORIES.BAKING,
  'сахар': INVENTORY_CATEGORIES.BAKING,
  'yeast': INVENTORY_CATEGORIES.BAKING,
  'дріжджі': INVENTORY_CATEGORIES.BAKING,
  'дрожжи': INVENTORY_CATEGORIES.BAKING,
  'gelatin': INVENTORY_CATEGORIES.BAKING,
  'gelatine': INVENTORY_CATEGORIES.BAKING,
  'желатин': INVENTORY_CATEGORIES.BAKING,
  'gelatină': INVENTORY_CATEGORIES.BAKING,
  'żelatyna': INVENTORY_CATEGORIES.BAKING,
  'gélatine': INVENTORY_CATEGORIES.BAKING,
  'gelatina': INVENTORY_CATEGORIES.BAKING,
  'želatina': INVENTORY_CATEGORIES.BAKING,
  'starch': INVENTORY_CATEGORIES.BAKING,
  'крохмаль': INVENTORY_CATEGORIES.BAKING,
  'крахмал': INVENTORY_CATEGORIES.BAKING,
  'baking powder': INVENTORY_CATEGORIES.BAKING,
  'розпушувач': INVENTORY_CATEGORIES.BAKING,
  'разрыхлитель': INVENTORY_CATEGORIES.BAKING,
  'baking soda': INVENTORY_CATEGORIES.BAKING,
  'сода': INVENTORY_CATEGORIES.BAKING,
  'vanilla': INVENTORY_CATEGORIES.BAKING,
  'ваніль': INVENTORY_CATEGORIES.BAKING,
  'ванілін': INVENTORY_CATEGORIES.BAKING,
  'ванилин': INVENTORY_CATEGORIES.BAKING,
  'cocoa': INVENTORY_CATEGORIES.BAKING,
  'какао': INVENTORY_CATEGORIES.BAKING,
  'făină': INVENTORY_CATEGORIES.BAKING,
  'zahăr': INVENTORY_CATEGORIES.BAKING,
  'mąka': INVENTORY_CATEGORIES.BAKING,
  'cukier': INVENTORY_CATEGORIES.BAKING,
  'mehl': INVENTORY_CATEGORIES.BAKING,
  'zucker': INVENTORY_CATEGORIES.BAKING,
  'harina': INVENTORY_CATEGORIES.BAKING,
  'azúcar': INVENTORY_CATEGORIES.BAKING,
  'farina': INVENTORY_CATEGORIES.BAKING,
  'zucchero': INVENTORY_CATEGORIES.BAKING,
  'farine': INVENTORY_CATEGORIES.BAKING,
  'sucre': INVENTORY_CATEGORIES.BAKING,
  'miltai': INVENTORY_CATEGORIES.BAKING,
  'cukrus': INVENTORY_CATEGORIES.BAKING,
  // Canned Goods
  'canned': INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  'консерви': INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  'консервы': INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  // Legumes
  'beans': INVENTORY_CATEGORIES.LEGUMES_BEANS,
  'квасоля': INVENTORY_CATEGORIES.LEGUMES_BEANS,
  'фасоль': INVENTORY_CATEGORIES.LEGUMES_BEANS,
  'lentils': INVENTORY_CATEGORIES.LEGUMES_BEANS,
  'сочевиця': INVENTORY_CATEGORIES.LEGUMES_BEANS,
  'чечевица': INVENTORY_CATEGORIES.LEGUMES_BEANS,
  'peas': INVENTORY_CATEGORIES.LEGUMES_BEANS,
  'горох': INVENTORY_CATEGORIES.LEGUMES_BEANS,
  // Romanian products
  'apă': INVENTORY_CATEGORIES.DRINKS,
  'suc': INVENTORY_CATEGORIES.DRINKS,
  'cafea': INVENTORY_CATEGORIES.DRINKS,
  'ceai': INVENTORY_CATEGORIES.DRINKS,
  'lapte': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'brânză': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'iaurt': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'unt': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'smântână': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'ouă': INVENTORY_CATEGORIES.DAIRY_EGGS,
  'pui': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'carne': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'pește': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  'roșii': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'morcovi': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'cartofi': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'ceapă': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'usturoi': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'mere': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'banane': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'portocale': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  'pâine': INVENTORY_CATEGORIES.GRAINS_BAKERY,
  'orez': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'paste': INVENTORY_CATEGORIES.GRAINS_PASTA,
  'ulei': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  'miere': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'ciocolată': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'dulciuri': INVENTORY_CATEGORIES.SWEETS_SNACKS,
  'nuci': INVENTORY_CATEGORIES.SWEETS_SNACKS,
};

/**
 * Detect category from product name (multilingual)
 * Returns the best matching category based on product name keywords
 * Uses three-pass approach: exact match, substring match, then keyword-based fallback
 */
const detectCategoryFromName = (name: string): string | null => {
  if (!name) return null;
  
  const nameLower = name.toLowerCase().trim();
  if (!nameLower) return null;

  // The catalog knows products this map does not, including the ones whose own
  // category is not a shopping aisle. Asked first so a row already stored under
  // the wrong aisle still groups correctly, without rewriting the saved data.
  const byProduct = shoppingAisleForProduct(nameLower);
  if (byProduct) return byProduct;

  // Pass 1: exact match in map
  if (PRODUCT_TO_CATEGORY_MAP[nameLower]) {
    return PRODUCT_TO_CATEGORY_MAP[nameLower];
  }

  // Pass 2: the name contains a keyword. The longest match wins, because the map
  // is ordered by topic rather than by specificity — "cream" sits above "ice
  // cream", so taking the first match filed ice cream under dairy. Matching stays
  // on substrings, not whole words: the map holds nominative forms only, and
  // Ukrainian and Russian names arrive inflected ("йогуртом" must still find
  // "йогурт").
  let best: { keyword: string; category: string } | null = null;
  for (const [keyword, category] of Object.entries(PRODUCT_TO_CATEGORY_MAP)) {
    if (!nameLower.includes(keyword)) continue;
    if (!best || keyword.length > best.keyword.length) best = { keyword, category };
  }
  if (best) return best.category;
  
  // Pass 3: keyword-based fallback with direct includes checks
  // Spices & Seasonings
  if (nameLower.includes('salt') || nameLower.includes('сіль') || nameLower.includes('соль') ||
      nameLower.includes('spice') || nameLower.includes('спеції') || nameLower.includes('специи') ||
      nameLower.includes('mustard') || nameLower.includes('гірчиця') || nameLower.includes('горчица') ||
      nameLower.includes('cinnamon') || nameLower.includes('кориця') || nameLower.includes('корица') ||
      nameLower.includes('paprika') || nameLower.includes('паприка') ||
      nameLower.includes('cumin') || nameLower.includes('кмин') || nameLower.includes('тмин') ||
      nameLower.includes('oregano') || nameLower.includes('орегано') ||
      nameLower.includes('turmeric') || nameLower.includes('куркума') ||
      nameLower.includes('curry') || nameLower.includes('карі') ||
      nameLower.includes('thyme') || nameLower.includes('чебрець') ||
      nameLower.includes('bay leaf') || nameLower.includes('лавровий') ||
      nameLower.includes('seasoning') || nameLower.includes('приправ') ||
      nameLower.includes('senf') || nameLower.includes('moutarde') || nameLower.includes('mostaza') ||
      nameLower.includes('senape') || nameLower.includes('muștar') || nameLower.includes('musztarda') ||
      nameLower.includes('sare') || nameLower.includes('druska') || nameLower.includes('salz') ||
      nameLower === 'sel' || nameLower === 'sal') {
    return INVENTORY_CATEGORIES.SPICES_SEASONINGS;
  }
  
  // Baking
  if (nameLower.includes('flour') || nameLower.includes('борошно') || nameLower.includes('мука') ||
      nameLower.includes('sugar') || nameLower.includes('цукор') || nameLower.includes('сахар') ||
      nameLower.includes('yeast') || nameLower.includes('дріжджі') || nameLower.includes('дрожжи') ||
      nameLower.includes('gelatin') || nameLower.includes('желатин') || nameLower.includes('želatina') ||
      nameLower.includes('starch') || nameLower.includes('крохмаль') || nameLower.includes('крахмал') ||
      nameLower.includes('baking powder') || nameLower.includes('розпушувач') || nameLower.includes('разрыхлитель') ||
      nameLower.includes('baking soda') || nameLower.includes('сода') ||
      nameLower.includes('vanilla') || nameLower.includes('ваніл') || nameLower.includes('ванил') ||
      nameLower.includes('cocoa') || nameLower.includes('какао') ||
      nameLower.includes('mehl') || nameLower.includes('zucker') || nameLower.includes('hefe') ||
      nameLower.includes('farine') || nameLower.includes('sucre') || nameLower.includes('levure') ||
      nameLower.includes('harina') || nameLower.includes('azúcar') || nameLower.includes('levadura') ||
      nameLower.includes('farina') || nameLower.includes('zucchero') || nameLower.includes('lievito') ||
      nameLower.includes('făină') || nameLower.includes('zahăr') ||
      nameLower.includes('mąka') || nameLower.includes('cukier') ||
      nameLower.includes('miltai') || nameLower.includes('cukrus')) {
    return INVENTORY_CATEGORIES.BAKING;
  }
  
  // Oils, Vinegar & Sauces
  if (nameLower.includes('oil') || nameLower.includes('олія') ||
      nameLower.includes('vinegar') || nameLower.includes('оцет') || nameLower.includes('уксус') ||
      nameLower.includes('sauce') || nameLower.includes('соус') ||
      nameLower.includes('ketchup') || nameLower.includes('кетчуп') ||
      nameLower.includes('mayonnaise') || nameLower.includes('майонез') ||
      nameLower.includes('dressing') ||
      nameLower.includes('essig') || nameLower.includes('vinaigre') || nameLower.includes('vinagre') ||
      nameLower.includes('aceto') || nameLower.includes('oțet') || nameLower.includes('ocet') ||
      nameLower.includes('actas') || nameLower.includes('aliejus')) {
    return INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES;
  }
  
  // Vegetables & Fruits
  if (nameLower.includes('vegetable') || nameLower.includes('fruit') ||
      nameLower.includes('tomato') || nameLower.includes('помідор') || nameLower.includes('помидор') ||
      nameLower.includes('lettuce') || nameLower.includes('салат') ||
      nameLower.includes('carrot') || nameLower.includes('морква') || nameLower.includes('морковь') ||
      nameLower.includes('onion') || nameLower.includes('цибуля') || nameLower.includes('лук') ||
      nameLower.includes('garlic') || nameLower.includes('часник') || nameLower.includes('чеснок') ||
      nameLower.includes('pepper') || nameLower.includes('перець') || nameLower.includes('перец') ||
      nameLower.includes('cucumber') || nameLower.includes('огірок') || nameLower.includes('огурец') ||
      nameLower.includes('potato') || nameLower.includes('картопля') || nameLower.includes('картошка') ||
      nameLower.includes('cabbage') || nameLower.includes('капуста') ||
      nameLower.includes('apple') || nameLower.includes('яблуко') || nameLower.includes('яблоко') ||
      nameLower.includes('banana') || nameLower.includes('банан') ||
      nameLower.includes('orange') || nameLower.includes('апельсин') ||
      nameLower.includes('lemon') || nameLower.includes('лимон') ||
      nameLower.includes('avocado') || nameLower.includes('авокадо') ||
      nameLower.includes('broccoli') || nameLower.includes('броколі') ||
      nameLower.includes('spinach') || nameLower.includes('шпинат') ||
      nameLower.includes('grape') || nameLower.includes('виноград') ||
      nameLower.includes('strawberry') || nameLower.includes('полуниця') || nameLower.includes('клубника') ||
      nameLower.includes('parsley') || nameLower.includes('петрушка') ||
      nameLower.includes('dill') || nameLower.includes('кріп') || nameLower.includes('укроп') ||
      nameLower.includes('celery') || nameLower.includes('селера') || nameLower.includes('сельдерей') ||
      nameLower.includes('ginger') || nameLower.includes('імбир') || nameLower.includes('имбирь') ||
      nameLower.includes('mushroom') || nameLower.includes('гриби') || nameLower.includes('грибы') ||
      nameLower.includes('zucchini') || nameLower.includes('кабачок') ||
      nameLower.includes('eggplant') || nameLower.includes('баклажан') ||
      nameLower.includes('beet') || nameLower.includes('буряк') || nameLower.includes('свекла') ||
      nameLower.includes('pumpkin') || nameLower.includes('гарбуз') || nameLower.includes('тыква') ||
      nameLower.includes('corn') || nameLower.includes('кукурудза') || nameLower.includes('кукуруза') ||
      nameLower.includes('pear') || nameLower.includes('груша') ||
      nameLower.includes('peach') || nameLower.includes('персик') ||
      nameLower.includes('cherry') || nameLower.includes('вишня') || nameLower.includes('черешня') ||
      nameLower.includes('watermelon') || nameLower.includes('кавун') || nameLower.includes('арбуз') ||
      nameLower.includes('melon') || nameLower.includes('диня') || nameLower.includes('дыня') ||
      nameLower.includes('herb') || nameLower.includes('зелень') ||
      nameLower.includes('ceapă') || nameLower.includes('usturoi') || nameLower.includes('roșii') ||
      nameLower.includes('morcovi') || nameLower.includes('cartofi') || nameLower.includes('mere') ||
      nameLower.includes('banane') || nameLower.includes('portocale')) {
    return INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
  }
  
  // Dairy & Eggs
  if (nameLower.includes('milk') || nameLower.includes('молоко') ||
      nameLower.includes('cheese') || nameLower.includes('сир') || nameLower.includes('сыр') ||
      nameLower.includes('yogurt') || nameLower.includes('йогурт') ||
      nameLower.includes('butter') || nameLower.includes('масло') ||
      nameLower.includes('cream') || nameLower.includes('вершки') || nameLower.includes('сливки') ||
      nameLower.includes('сметана') ||
      nameLower.includes('kefir') || nameLower.includes('кефір') || nameLower.includes('кефир') ||
      nameLower.includes('egg') || nameLower.includes('яйц') || nameLower.includes('яйц') ||
      nameLower.includes('dairy') ||
      nameLower.includes('mozzarella') || nameLower.includes('parmesan') || nameLower.includes('cheddar') ||
      nameLower.includes('lapte') || nameLower.includes('brânză') || nameLower.includes('iaurt') ||
      nameLower.includes('unt') || nameLower.includes('smântână') || nameLower.includes('ouă') ||
      nameLower.includes('milch') || nameLower.includes('käse') || nameLower.includes('lait') ||
      nameLower.includes('fromage') || nameLower.includes('leche') || nameLower.includes('queso') ||
      nameLower.includes('latte') || nameLower.includes('formaggio') ||
      nameLower.includes('mleko') || nameLower.includes('ser') || nameLower.includes('jajka') ||
      nameLower.includes('pienas') || nameLower.includes('sūris') || nameLower.includes('kiaušin')) {
    return INVENTORY_CATEGORIES.DAIRY_EGGS;
  }
  
  // Meat, Fish & Protein
  if (nameLower.includes('meat') || nameLower.includes("м'ясо") || nameLower.includes('мясо') ||
      nameLower.includes('chicken') || nameLower.includes('курка') || nameLower.includes('курица') ||
      nameLower.includes('beef') || nameLower.includes('яловичина') || nameLower.includes('говядина') ||
      nameLower.includes('pork') || nameLower.includes('свинина') ||
      nameLower.includes('fish') || nameLower.includes('риба') || nameLower.includes('рыба') ||
      nameLower.includes('salmon') || nameLower.includes('лосось') ||
      nameLower.includes('tuna') || nameLower.includes('тунець') ||
      nameLower.includes('shrimp') || nameLower.includes('креветк') ||
      nameLower.includes('tofu') || nameLower.includes('тофу') ||
      nameLower.includes('pui') || nameLower.includes('carne') || nameLower.includes('pește') ||
      nameLower.includes('hähnchen') || nameLower.includes('fleisch') || nameLower.includes('poulet') ||
      nameLower.includes('viande') || nameLower.includes('pollo') || nameLower.includes('pesce')) {
    return INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN;
  }
  
  // Grains & Bakery
  if (nameLower.includes('bread') || nameLower.includes('хліб') || nameLower.includes('хлеб') ||
      nameLower.includes('croissant') || nameLower.includes('круасан') ||
      nameLower.includes('bun') || nameLower.includes('булка') || nameLower.includes('булочка') ||
      nameLower.includes('pâine') || nameLower.includes('brot') || nameLower.includes('pain') ||
      nameLower.includes('pan') || nameLower.includes('pane') || nameLower.includes('duona') ||
      nameLower.includes('chleb') || nameLower.includes('dough') || nameLower.includes('тісто')) {
    return INVENTORY_CATEGORIES.GRAINS_BAKERY;
  }
  
  // Grains & Pasta
  if (nameLower.includes('pasta') || nameLower.includes('макарони') || nameLower.includes('макароны') ||
      nameLower.includes('rice') || nameLower.includes('рис') ||
      nameLower.includes('oats') || nameLower.includes('вівсянка') || nameLower.includes('овсянка') ||
      nameLower.includes('cereal') || nameLower.includes('крупа') ||
      nameLower.includes('buckwheat') || nameLower.includes('гречка') ||
      nameLower.includes('noodle') || nameLower.includes('локшин') || nameLower.includes('лапша') ||
      nameLower.includes('orez') || nameLower.includes('paste') ||
      nameLower.includes('nudeln') || nameLower.includes('reis')) {
    return INVENTORY_CATEGORIES.GRAINS_PASTA;
  }
  
  // Sweets & Snacks
  if (nameLower.includes('chocolate') || nameLower.includes('шоколад') ||
      nameLower.includes('candy') || nameLower.includes('цукерки') || nameLower.includes('конфеты') ||
      nameLower.includes('cookie') || nameLower.includes('печиво') || nameLower.includes('печенье') ||
      nameLower.includes('chips') || nameLower.includes('чіпси') || nameLower.includes('чипсы') ||
      nameLower.includes('cake') || nameLower.includes('торт') ||
      nameLower.includes('ice cream') || nameLower.includes('морозиво') || nameLower.includes('мороженое') ||
      nameLower.includes('nuts') || nameLower.includes('горіхи') || nameLower.includes('орехи') ||
      nameLower.includes('sweet') || nameLower.includes('солодощі') || nameLower.includes('сладости') ||
      nameLower.includes('snack')) {
    return INVENTORY_CATEGORIES.SWEETS_SNACKS;
  }
  
  // Drinks
  if (nameLower.includes('water') || nameLower.includes('вода') ||
      nameLower.includes('juice') || nameLower.includes('сік') || nameLower.includes('сок') ||
      nameLower.includes('tea') || nameLower.includes('чай') ||
      nameLower.includes('coffee') || nameLower.includes('кава') || nameLower.includes('кофе') ||
      nameLower.includes('soda') || nameLower.includes('cola') ||
      nameLower.includes('lemonade') || nameLower.includes('лимонад') ||
      nameLower.includes('apă') || nameLower.includes('suc') ||
      nameLower.includes('wasser') || nameLower.includes('saft') || nameLower.includes('getränk') ||
      nameLower.includes('jus') || nameLower.includes('boisson') ||
      nameLower.includes('zumo') || nameLower.includes('bebida') ||
      nameLower.includes('succo') || nameLower.includes('bevanda') ||
      nameLower.includes('pienas') || nameLower.includes('arbata') || nameLower.includes('sultys')) {
    return INVENTORY_CATEGORIES.DRINKS;
  }
  
  // Legumes & Beans
  if (nameLower.includes('beans') || nameLower.includes('квасоля') || nameLower.includes('фасоль') ||
      nameLower.includes('lentils') || nameLower.includes('сочевиця') || nameLower.includes('чечевица') ||
      nameLower.includes('peas') || nameLower.includes('горох') ||
      nameLower.includes('chickpea') || nameLower.includes('нут')) {
    return INVENTORY_CATEGORIES.LEGUMES_BEANS;
  }
  
  // Canned Goods
  if (nameLower.includes('canned') || nameLower.includes('консерв')) {
    return INVENTORY_CATEGORIES.CANNED_GOODS_JARS;
  }
  
  // Fats & Oils (catch-all for oil/fat keywords not caught by Oils & Sauces)
  if (nameLower.includes('fat') || nameLower.includes('жир') ||
      nameLower.includes('margarin') || nameLower.includes('маргарин') ||
      nameLower.includes('lard') || nameLower.includes('сало') || nameLower.includes('смалець')) {
    return INVENTORY_CATEGORIES.FATS_OILS;
  }
  
  return null;
};

/**
 * Normalize a brand name to a generic product translation key
 * E.g., "Morshynska mineral water" -> "water"
 * E.g., "Ska.ua" with category "drinks" -> "water"
 */
const getGenericProductKey = (name: string, category: string): string | null => {
  if (!name) return null;
  
  const nameLower = name.toLowerCase().trim();
  
  // First, try to find a product keyword in the name
  for (const [keyword, translationKey] of Object.entries(PRODUCT_TYPE_KEYWORDS)) {
    if (nameLower.includes(keyword)) {
      return translationKey;
    }
  }
  
  // If no keyword found, use category-based default
  const categoryKey = CATEGORY_DEFAULT_PRODUCTS[category];
  if (categoryKey) {
    return categoryKey;
  }
  
  return null;
};

/**
 * Check if a name looks like a brand name (not a generic product name)
 * Brand names typically: start with capital, contain dots/special chars, are short single words
 */
const looksLikeBrandName = (name: string): boolean => {
  if (!name) return false;
  const trimmed = name.trim();
  
  // Contains domain-like patterns (e.g., "ska.ua")
  if (/\.[a-z]{2,}$/i.test(trimmed)) return true;
  
  // Single word that's not a common product name
  const words = trimmed.split(/\s+/);
  if (words.length === 1) {
    const lower = trimmed.toLowerCase();
    // Check if it's NOT a known product keyword
    const isKnownProduct = Object.keys(PRODUCT_TYPE_KEYWORDS).some(kw => lower.includes(kw));
    if (!isKnownProduct && trimmed.length > 3) {
      return true; // Likely a brand name
    }
  }
  
  return false;
};

// Map inventory categories to shopping list categories (using home page categories directly)
// This ensures only valid categories from home page are used - no "other" category
const mapCategoryToShoppingCategory = (category: string, location: string): string => {
  const categoryLower = category.toLowerCase();
  
  // Priority 1: Direct category mapping (use inventory categories directly)
  // Check for exact matches first - these are the valid categories from home page
  if (category === INVENTORY_CATEGORIES.VEGETABLES_FRUITS) {
    return INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
  }
  if (category === INVENTORY_CATEGORIES.DAIRY_EGGS) {
    return INVENTORY_CATEGORIES.DAIRY_EGGS;
  }
  if (category === INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN) {
    return INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN;
  }
  if (category === INVENTORY_CATEGORIES.GRAINS_BAKERY) {
    return INVENTORY_CATEGORIES.GRAINS_BAKERY;
  }
  if (category === INVENTORY_CATEGORIES.FATS_OILS) {
    return INVENTORY_CATEGORIES.FATS_OILS;
  }
  if (category === INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS) {
    return INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;
  }
  if (category === INVENTORY_CATEGORIES.SWEETS_SNACKS) {
    return INVENTORY_CATEGORIES.SWEETS_SNACKS;
  }
  if (category === INVENTORY_CATEGORIES.GRAINS_PASTA) {
    return INVENTORY_CATEGORIES.GRAINS_PASTA;
  }
  if (category === INVENTORY_CATEGORIES.LEGUMES_BEANS) {
    return INVENTORY_CATEGORIES.LEGUMES_BEANS;
  }
  if (category === INVENTORY_CATEGORIES.SPICES_SEASONINGS) {
    return INVENTORY_CATEGORIES.SPICES_SEASONINGS;
  }
  if (category === INVENTORY_CATEGORIES.BAKING) {
    return INVENTORY_CATEGORIES.BAKING;
  }
  if (category === INVENTORY_CATEGORIES.CANNED_GOODS_JARS) {
    return INVENTORY_CATEGORIES.CANNED_GOODS_JARS;
  }
  if (category === INVENTORY_CATEGORIES.DRINKS) {
    return INVENTORY_CATEGORIES.DRINKS;
  }
  if (category === INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES) {
    return INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES;
  }
  
  // Priority 2: Fallback mapping for items that might have partial matches
  // Map to valid categories from home page only
  if (categoryLower.includes('vegetable') || categoryLower.includes('fruit') || 
      categoryLower.includes('produce')) {
    return INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
  }
  if (categoryLower.includes('dairy') || categoryLower.includes('egg') || 
      categoryLower.includes('milk') || categoryLower.includes('cheese') ||
      categoryLower.includes('yogurt') || categoryLower.includes('butter')) {
    return INVENTORY_CATEGORIES.DAIRY_EGGS;
  }
  if (categoryLower.includes('meat') || categoryLower.includes('fish') || 
      categoryLower.includes('protein') || categoryLower.includes('chicken') ||
      categoryLower.includes('beef') || categoryLower.includes('pork')) {
    return INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN;
  }
  if (categoryLower.includes('grain') || categoryLower.includes('bakery') || 
      categoryLower.includes('bread') || categoryLower.includes('pasta') ||
      categoryLower.includes('rice') || categoryLower.includes('cereal')) {
    // Check if it's pantry pasta or fridge bakery
    if (location === 'pantry' || categoryLower.includes('pasta') || categoryLower.includes('rice')) {
      return INVENTORY_CATEGORIES.GRAINS_PASTA;
    }
    return INVENTORY_CATEGORIES.GRAINS_BAKERY;
  }
  if (categoryLower.includes('fat') || categoryLower.includes('oil') ||
      categoryLower.includes('butter') || categoryLower.includes('margarine')) {
    return INVENTORY_CATEGORIES.FATS_OILS;
  }
  if (categoryLower.includes('ready') || categoryLower.includes('leftover') || 
      categoryLower.includes('meal') || categoryLower.includes('frozen')) {
    return INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;
  }
  if (categoryLower.includes('sweet') || categoryLower.includes('snack') || 
      categoryLower.includes('dessert') || categoryLower.includes('chocolate') ||
      categoryLower.includes('candy')) {
    return INVENTORY_CATEGORIES.SWEETS_SNACKS;
  }
  if (categoryLower.includes('spice') || categoryLower.includes('seasoning') ||
      categoryLower.includes('herb')) {
    return INVENTORY_CATEGORIES.SPICES_SEASONINGS;
  }
  if (categoryLower.includes('can') || categoryLower.includes('jar') ||
      categoryLower.includes('preserve')) {
    return INVENTORY_CATEGORIES.CANNED_GOODS_JARS;
  }
  if (categoryLower.includes('tea') || categoryLower.includes('coffee') || categoryLower.includes('drink') || categoryLower.includes('beverage')) {
    return INVENTORY_CATEGORIES.DRINKS;
  }
  if (categoryLower.includes('vinegar') || categoryLower.includes('sauce') ||
      categoryLower.includes('condiment')) {
    return INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES;
  }
  
  // Default fallback: use a valid category from home page (Vegetables & Fruits as safe default)
  // Never return "other" - always use a valid category
  return INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
};

/**
 * Suggestion item with metadata for proper handling
 */
interface SuggestionItem {
  type: 'lowStock' | 'expiring' | 'default';
  productKey: string; // Translation key for the product
  originalName: string; // Original item name for matching
  category: string; // Item category
  daysUntilExpiry?: number;
  companionKey?: string; // Translation key for companion product
}

/**
 * Generate personalized suggestions from inventory items
 * Returns suggestion items with translation keys for proper i18n support
 */
const generateSuggestionItems = (inventoryItems: InventoryItem[]): SuggestionItem[] => {
  // Filter out invalid items (units, metadata, etc.)
  const invalidNames = ['liters', 'liter', 'l', 'expires', 'expire', 'expiry', 'price', 'cost', 'kg', 'g', 'ml', 'pcs', 'pieces', 'unit', 'units'];
  const validItems = inventoryItems.filter(item => {
    const itemName = item.name.toLowerCase().trim();
    // Check if the entire name matches an invalid term OR contains it as a standalone word
    return !invalidNames.some(invalid => 
      itemName === invalid || 
      itemName.includes(` ${invalid} `) ||
      itemName.startsWith(`${invalid} `) ||
      itemName.endsWith(` ${invalid}`)
    );
  });
  
  // If no valid inventory items, return default suggestions
  if (validItems.length === 0) {
    return DEFAULT_SUGGESTION_KEYS.map(key => ({
      type: 'default' as const,
      productKey: key,
      originalName: key,
      category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
    }));
  }

  const suggestions: SuggestionItem[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const usedProductKeys = new Set<string>(); // Avoid duplicate products
  
  // Find items with low quantity (less than 1 or very low)
  const lowStockItems = validItems.filter((item) => {
    return item.quantity < 1 || (item.quantity < 2 && item.unit === 'pieces');
  });
  
  // Sort low stock items by quantity (lowest first) to prioritize the most depleted items
  lowStockItems.sort((a, b) => a.quantity - b.quantity);
  
  // Find items expiring soon (within 3 days)
  const expiringItems = validItems.filter((item) => {
    if (!item.expiration_date) return false;
    const expiryDate = new Date(item.expiration_date);
    expiryDate.setHours(0, 0, 0, 0);
    const daysUntilExpiry = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return daysUntilExpiry >= 0 && daysUntilExpiry <= 3;
  });
  
  // Generate suggestions for low stock items (up to 2)
  for (const item of lowStockItems) {
    if (suggestions.length >= 2) break;
    
    // Get generic product key, normalizing brand names
    let productKey: string | null = null;
    
    if (looksLikeBrandName(item.name)) {
      // For brand names, use category-based generic name
      productKey = getGenericProductKey(item.name, item.category);
    } else {
      // Try to find product keyword in name first
      productKey = getGenericProductKey(item.name, item.category);
    }
    
    // Skip if we couldn't determine a product key or already have this product
    if (!productKey || usedProductKeys.has(productKey)) continue;
    
    usedProductKeys.add(productKey);
    suggestions.push({
      type: 'lowStock',
      productKey,
      originalName: item.name,
      category: item.category,
    });
  }
  
  // If we have less than 2 suggestions from low stock, add expiring items with companion products
  if (suggestions.length < 2 && expiringItems.length > 0) {
    for (const item of expiringItems) {
      if (suggestions.length >= 2) break;
      
      const expiryDate = new Date(item.expiration_date!);
      expiryDate.setHours(0, 0, 0, 0);
      const daysUntilExpiry = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      
      // Suggest companion products based on expiring item
      let companionKey: string | null = null;
      const itemNameLower = item.name.toLowerCase();
      const categoryLower = item.category.toLowerCase();
      
      if (itemNameLower.includes('tomato') || categoryLower.includes('tomato') || categoryLower.includes('vegetable')) {
        companionKey = 'pasta';
      } else if (itemNameLower.includes('bread') || categoryLower.includes('bread') || categoryLower.includes('bakery')) {
        companionKey = 'butter';
      } else if (itemNameLower.includes('chicken') || itemNameLower.includes('meat') || 
                 categoryLower.includes('chicken') || categoryLower.includes('meat') || categoryLower.includes('protein')) {
        companionKey = 'rice';
      } else if (itemNameLower.includes('milk') || categoryLower.includes('milk') || categoryLower.includes('dairy')) {
        companionKey = 'cereal';
      } else if (itemNameLower.includes('cheese') || categoryLower.includes('cheese')) {
        companionKey = 'crackers';
      }
      
      if (companionKey && !usedProductKeys.has(companionKey)) {
        const productKey = getGenericProductKey(item.name, item.category) || 'food';
        usedProductKeys.add(companionKey);
        suggestions.push({
          type: 'expiring',
          productKey,
          originalName: item.name,
          category: item.category,
          daysUntilExpiry,
          companionKey,
        });
      }
    }
  }
  
  // If we still don't have enough suggestions, fill with defaults
  if (suggestions.length < 2) {
    for (const key of DEFAULT_SUGGESTION_KEYS) {
      if (suggestions.length >= 2) break;
      if (!usedProductKeys.has(key)) {
        usedProductKeys.add(key);
        suggestions.push({
          type: 'default',
          productKey: key,
          originalName: key,
          category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
        });
      }
    }
  }
  
  return suggestions.slice(0, 5);
};

type SourceType = 'manual' | 'recipe' | 'suggestion' | 'buy_again' | 'family' | 'low_stock' | 'top_product';

interface EnhancedSuggestion {
  id: string;
  type: 'low_stock' | 'restock_pattern' | 'recipe_missing' | 'frequently_bought' | 'family_update' | 'buy_again' | 'expiring_companion';
  title: string;
  subtitle?: string;
  productKey?: string;
  category?: string;
  actionLabel: string;
  secondaryActionLabel?: string;
  icon: string;
  isPremium?: boolean;
}

const COMPANION_PRODUCTS: Record<string, string[]> = {
  pasta: ['tomatosauce', 'parmesan', 'garlic', 'oliveoil'],
  eggs: ['milk', 'bread', 'butter', 'cheese'],
  chicken: ['rice', 'garlic', 'onions', 'broccoli'],
  rice: ['chicken', 'soysauce', 'garlic', 'onions'],
  bread: ['butter', 'cheese', 'ham', 'milk'],
  milk: ['cereal', 'bread', 'eggs', 'butter'],
  cheese: ['bread', 'tomatoes', 'ham', 'crackers'],
  tomatoes: ['pasta', 'mozzarella', 'basil', 'oliveoil'],
  potatoes: ['butter', 'sourcream', 'cheese', 'onions'],
  salmon: ['lemon', 'dill', 'rice', 'butter'],
  yogurt: ['granola', 'honey', 'bananas', 'strawberries'],
  coffee: ['milk', 'sugar', 'cream'],
  tea: ['honey', 'lemon', 'sugar'],
  bananas: ['milk', 'yogurt', 'oats', 'honey'],
  garlic: ['onions', 'oliveoil', 'tomatoes', 'pasta'],
  onions: ['garlic', 'potatoes', 'carrots', 'oil'],
};

const getBudgetPresetsForCurrency = (currencyCode: string): number[] => {
  switch (currencyCode) {
    case 'UAH': return [500, 1000, 2000, 3000, 5000];
    case 'PLN': return [50, 100, 200, 300, 500];
    case 'RON': return [100, 200, 300, 500, 750];
    case 'RUB': return [1000, 2500, 5000, 7500, 10000];
    case 'GBP': return [20, 40, 60, 80, 120];
    case 'EUR': return [20, 40, 60, 80, 120];
    case 'USD':
    default: return [25, 50, 75, 100, 150];
  }
};

const AI_SHOPPING_GOALS = [
  { id: 'cheaper', icon: 'trending-down-outline', title: 'Budget-Friendly List', subtitle: 'Cheaper alternatives, same meals' },
  { id: 'balanced', icon: 'scale-outline', title: 'Balanced List', subtitle: 'Best value for quality and price' },
  { id: 'premium', icon: 'diamond-outline', title: 'Premium List', subtitle: 'Top quality ingredients, premium brands' },
  { id: 'weekly', icon: 'calendar-outline', title: 'Weekly Plan', subtitle: 'Full week shopping under your budget' },
  { id: 'essentials', icon: 'basket-outline', title: 'Essentials Only', subtitle: 'Must-have items, skip the extras' },
];

const getSourceIcon = (source?: string): string => {
  switch (source) {
    case 'recipe': return 'restaurant-outline';
    case 'suggestion': return 'sparkles-outline';
    case 'buy_again': return 'refresh-outline';
    case 'family': return 'people-outline';
    case 'low_stock': return 'alert-circle-outline';
    case 'top_product': return 'trending-up-outline';
    case 'scan_photo': return 'camera-outline';
    case 'barcode': return 'barcode-outline';
    case 'receipt': return 'receipt-outline';
    default: return 'person-outline';
  }
};

const getSourceText = (source?: string, familyMemberName?: string, t?: any): string => {
  switch (source) {
    case 'recipe': return t?.('shopping.source.fromRecipe') || 'From recipe';
    case 'suggestion': return t?.('shopping.source.suggested') || 'Suggested by Holo';
    case 'buy_again': return t?.('shopping.source.buyAgain') || 'Buy again';
    case 'family': return familyMemberName ? `${t?.('shopping.source.addedBy') || 'Added by'} ${familyMemberName}` : t?.('shopping.source.family') || 'Added by family';
    case 'low_stock': return t?.('shopping.source.lowStock') || 'Running low';
    case 'top_product': return t?.('shopping.source.topProduct') || 'Top product';
    case 'scan_photo': return t?.('shopping.source.scanned') || 'Scanned';
    case 'barcode': return t?.('shopping.source.scanned') || 'Scanned';
    case 'receipt': return t?.('shopping.source.fromReceipt') || 'From receipt';
    default: return t?.('shopping.source.addedByYou') || 'Added by you';
  }
};

/** Earliest expiry still ahead of `now`: a duplicate check made before it stays true until then. */
const nextExpiryAfter = (inventoryItems: InventoryItem[], now: number): number => {
  let next = Infinity;
  for (const inv of inventoryItems) {
    if (!inv.expiration_date) continue;
    const at = new Date(inv.expiration_date).getTime();
    if (at > now && at < next) next = at;
  }
  return next;
};

/** The aisle a line belongs to, shared by the Store view and the by-aisle list. */
const aisleKeyOf = (item: ShoppingListItem): string => {
  if (item.aisle_category === ESSENTIALS_CATEGORY) return ESSENTIALS_CATEGORY;
  const detected = detectCategoryFromName(item.name);
  if (detected && SHOPPING_LIST_CATEGORIES.includes(detected as any)) return detected;
  const category = item.aisle_category;
  if (category && SHOPPING_LIST_CATEGORIES.includes(category as any)) return category;
  if (category) {
    const mapped = mapCategoryToShoppingCategory(category, 'fridge');
    if (SHOPPING_LIST_CATEGORIES.includes(mapped as any)) return mapped;
  }
  return OTHER_AISLE;
};

/**
 * Returns true when the given family member already has this product in their
 * own fridge (home page) — i.e. they already bought it. Used to hide their
 * shopping list item from the shared family shopping view.
 */
const familyMemberAlreadyHasProduct = (
  itemName: string,
  ownerUserId: string,
  familyInventory: FamilyInventoryItem[]
): boolean => {
  if (!itemName || !ownerUserId || !familyInventory.length) return false;
  const normalizedName = itemName.toLowerCase().trim();
  return familyInventory.some((inv) => {
    if (inv.user_id !== ownerUserId) return false;
    if (inv.quantity <= 0) return false;
    if (inv.expiration_date) {
      const expDate = new Date(inv.expiration_date);
      if (expDate < new Date()) return false;
    }
    const invName = inv.name.toLowerCase().trim();
    return (
      invName === normalizedName ||
      invName.includes(normalizedName) ||
      normalizedName.includes(invName)
    );
  });
};

const MIN_ITEM_QUANTITY = 1;
const MAX_ITEM_QUANTITY = 999;

/** Keeps an edited quantity inside a sane range — never 0, never absurdly large. */
const clampItemQuantity = (value: number): number => {
  if (!Number.isFinite(value)) return MIN_ITEM_QUANTITY;
  return Math.min(MAX_ITEM_QUANTITY, Math.max(MIN_ITEM_QUANTITY, value));
};

/** How often an open family list refreshes. */
const FAMILY_LIVE_MS = 15_000;

export const ShoppingListScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const productNamesVersion = useProductNameCache((s) => s.version);


  const navigation = useNavigation();
  const route = useRoute();
  const isFromAddItem = route.name === 'ShoppingListFromAddItem';
  const fromAddItemParam = (route.params as any)?.fromAddItem === true;
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  const chipSurface = isLight ? 'rgba(255, 255, 255, 0.55)' : 'rgba(255, 255, 255, 0.18)';
  const accentSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';
  const segmentSurface = isLight ? 'rgba(255, 255, 255, 0.4)' : 'rgba(0, 0, 0, 0.35)';
  const dividerColor = isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.15)';
  const warningSurface = isLight ? 'rgba(255, 193, 7, 0.12)' : 'rgba(255, 193, 7, 0.18)';
  const warningBorder = isLight ? 'rgba(255, 193, 7, 0.3)' : 'rgba(255, 193, 7, 0.4)';
  const premiumSurface = isLight ? 'rgba(255, 215, 0, 0.08)' : 'rgba(255, 215, 0, 0.12)';
  const [viewMode, setViewMode] = React.useState<ViewMode>('list');
  const [checkedItems, setCheckedItems] = React.useState<Set<string>>(new Set());
  const [selectedForInventory, setSelectedForInventory] = React.useState<Set<string>>(new Set());
  const [collapsedAisles, setCollapsedAisles] = React.useState<Set<string>>(new Set());
  const [hideCompleted, setHideCompleted] = React.useState(false);
  const [inlineEditId, setInlineEditId] = React.useState<string | null>(null);
  const [inlineEditQty, setInlineEditQty] = React.useState('');
  // Quantity the row had before editing started, shown as the placeholder in the
  // keyboard bar the same way the row itself shows it.
  const [inlineEditPrevQty, setInlineEditPrevQty] = React.useState('');
  const [visibleDuplicateWarningId, setVisibleDuplicateWarningId] = React.useState<string | null>(null);
  const [budgetTarget, setBudgetTarget] = React.useState<number | null>(null);
  const [showBudgetModal, setShowBudgetModal] = React.useState(false);
  const [showAISuggestionsModal, setShowAISuggestionsModal] = React.useState(false);
  // Bumped on every open so the chat panel remounts on a fresh conversation.
  // The modal subtree stays mounted once used, so without this the panel would
  // reopen on the chat the user left; past ones belong in its history list.
  const [holoChatSession, setHoloChatSession] = React.useState(0);
  const openHoloShoppingChat = React.useCallback(() => {
    setHoloChatSession((n) => n + 1);
    setShowAISuggestionsModal(true);
  }, []);
  const [customBudgetAmount, setCustomBudgetAmount] = React.useState('');

  // AI Suggestions result state
  const [aiSuggestionsLoading, setAiSuggestionsLoading] = React.useState(false);
  const [showAIResultModal, setShowAIResultModal] = React.useState(false);
  const [aiResultData, setAiResultData] = React.useState<{
    mode: string;
    summary: string;
    items: Array<{
      name: string;
      quantity: number;
      unit: string;
      category: string;
      action: 'keep' | 'add' | 'remove' | 'replace';
      replaces?: string;
      reason?: string;
    }>;
    estimatedSavings?: string;
  } | null>(null);

  // Budget result state
  const [showBudgetResultModal, setShowBudgetResultModal] = React.useState(false);
  const [pendingBudgetValue, setPendingBudgetValue] = React.useState<number | null>(null);

  const [expandedHistoryId, setExpandedHistoryId] = React.useState<string | null>(null);
  const [showAddToInventoryModal, setShowAddToInventoryModal] = React.useState(false);
  const [editableItems, setEditableItems] = React.useState<EditableInventoryItem[]>([]);
  const [showDatePickerForItem, setShowDatePickerForItem] = React.useState<string | null>(null);
  // The review row whose full editor (name, emoji, quantity, unit, all four
  // storage locations, category, expiry) is open.
  const [editingInventoryItemId, setEditingInventoryItemId] = React.useState<string | null>(null);
  // Ids whose suggested expiry the user cleared on the review modal, so that one
  // product is saved with no expiry instead of being re-estimated on save.
  const [removedExpiryIds, setRemovedExpiryIds] = React.useState<Set<string>>(new Set());
  const [selectedDay, setSelectedDay] = React.useState(1);
  const [selectedMonth, setSelectedMonth] = React.useState(0);
  const dayScrollRef = React.useRef<ScrollView>(null);
  const monthScrollRef = React.useRef<ScrollView>(null);
  // Tap the active bottom-tab icon again to scroll back to top
  const scrollViewRef = React.useRef<ScrollView>(null);
  useScrollToTop(scrollViewRef);
  // …and to leave in-store / buy-again / by-recipe for the plain list, same as
  // the in-store header's exit.
  useTabRetap(() => {
    if (viewMode !== 'list') setViewMode('list');
  });
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();
  const [showNotifModal, setShowNotifModal] = React.useState(false);
  const [readSuggestionKeys, setReadSuggestionKeys] = React.useState<Set<string>>(new Set());
  const [dismissedSuggestionKeys, setDismissedSuggestionKeys] = React.useState<Set<string>>(new Set());
  // Selected field by field rather than as whole stores: this screen reads from
  // five of them, and subscribing to each one wholesale re-rendered all 6k lines
  // of it whenever any unrelated field moved, a loading flag included.
  const user = useAuthStore((s) => s.user);
  const session = useAuthStore((s) => s.session);
  const addShoppingItem = useShoppingListStore((s) => s.addItem);
  const createList = useShoppingListStore((s) => s.createList);
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const setCurrentList = useShoppingListStore((s) => s.setCurrentList);
  const lists = useShoppingListStore((s) => s.lists);
  const fetchListItems = useShoppingListStore((s) => s.fetchListItems);
  const fetchLists = useShoppingListStore((s) => s.fetchLists);
  const deleteItem = useShoppingListStore((s) => s.deleteItem);
  const clearListItems = useShoppingListStore((s) => s.clearListItems);
  const toggleStoreItem = useShoppingListStore((s) => s.toggleItem);
  const inventoryItems = useInventoryStore((s) => s.items);
  const fetchInventoryItems = useInventoryStore((s) => s.fetchItems);
  const addInventoryItem = useInventoryStore((s) => s.addItem);
  /** The list whose items the focus load last fetched; a different list always loads. */
  const lastFocusLoadListIdRef = React.useRef<string | null>(null);
  const handleInventoryLimit = useInventoryLimitGate();
  const handleShoppingLimit = useShoppingLimitGate();
  const { translateUnit, formatWithUnit } = useMeasurementSystem();
  const showFamilyShoppingItems = useFamilyStore((s) => s.showFamilyShoppingItems);
  const familyShoppingItems = useFamilyStore((s) => s.familyShoppingItems);
  const familyShoppingLoaded = useFamilyStore((s) => s.familyShoppingLoaded);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const fetchFamilyShoppingItems = useFamilyStore((s) => s.fetchFamilyShoppingItems);
  const fetchFamilyInventory = useFamilyStore((s) => s.fetchFamilyInventory);
  const deleteFamilyShoppingItem = useFamilyStore((s) => s.deleteFamilyShoppingItem);
  const updateFamilyShoppingItemQuantity = useFamilyStore((s) => s.updateFamilyShoppingItemQuantity);
  const fetchFamilyGroups = useFamilyStore((s) => s.fetchMyGroups);
  const toggleFamilyShoppingItems = useFamilyStore((s) => s.toggleFamilyShoppingItems);
  const myGroups = useFamilyStore((s) => s.myGroups);
  const canDeleteProduct = useFamilyStore((s) => s.canDeleteProduct);
  const ensureCanDeleteProducts = useFamilyStore((s) => s.ensureCanDeleteProducts);
  const deleteFamilyShoppingItems = useFamilyStore((s) => s.deleteFamilyShoppingItems);
  const settings = useUserStore((s) => s.settings);
  const isPremium = useUserStore((s) => s.isPremium);
  const planId = useSubscriptionStore((s) => s.planId);
  const isPaidUser = planId !== 'free';
  const storeRecipes = useRecipeStore((s) => s.recipes);
  const language = useLanguageStore((s) => s.language) || 'en';
  const showEstimatedPrices = settings.showEstimatedPrices ?? true;
  const userCurrencyCode = currencyFor(settings.currency?.code, settings.language || i18n.language, settings.country);
  const userCountryCode = settings.country || 'US';
  const budgetPresets = React.useMemo(() => getBudgetPresetsForCurrency(userCurrencyCode), [userCurrencyCode]);

  // Whether the estimate may go to the server at all. Free and standard are not
  // entitled, so for them the request could only come back 403 and fall through
  // to the local estimate — asking at all just burns a round trip and, now that
  // refusals are surfaced, shows a toast for something the user never asked for.
  const canPriceFromApi = React.useMemo(
    () => canUseFeature(planId, BUDGET_PRICE_FEATURE).allowed,
    [planId],
  );
  const canUseFamilyList = React.useMemo(
    () => canUseFeature(planId, 'family.shopping_list').allowed,
    [planId],
  );
  // Estimated price state (API-backed with offline fallback)
  const [estimateResult, setEstimateResult] = React.useState<EstimateValue | null>(null);
  const [isEstimating, setIsEstimating] = React.useState(false);
  // 8A: the Home shopping widget draws its budget bar from this, offline.
  const setLastEstimate = useShoppingListStore((s) => s.setLastEstimate);
  React.useEffect(() => {
    setLastEstimate(estimateResult ? { listId: currentListId, totalMinor: estimateResult.totalMinor, currency: estimateResult.currency } : null);
  }, [estimateResult, currentListId, setLastEstimate]);

  // Manual "actual amount paid" override (per list, persisted locally).
  // Lets the user replace the estimate with the real receipt total in their own currency.
  const [manualTotalMinor, setManualTotalMinor] = React.useState<number | null>(null);
  const [showActualPriceModal, setShowActualPriceModal] = React.useState(false);
  const [actualPriceInput, setActualPriceInput] = React.useState('');

  // Scope the manually-entered actual total to the current view so the family
  // total never leaks into the user-only view (and vice-versa).
  const actualTotalStorageKey = React.useCallback(
    (listId: string) => `shopping_actual_total_${listId}_${showFamilyShoppingItems ? 'family' : 'solo'}`,
    [showFamilyShoppingItems],
  );

  // Load any saved actual-total override for the active list.
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!currentListId) {
        setManualTotalMinor(null);
        return;
      }
      try {
        const stored = await AsyncStorage.getItem(actualTotalStorageKey(currentListId));
        if (cancelled) return;
        if (stored) {
          const parsed = JSON.parse(stored);
          // Only honor the override if it was saved in the user's current currency.
          if (parsed && parsed.currency === userCurrencyCode && typeof parsed.minor === 'number') {
            setManualTotalMinor(parsed.minor);
            return;
          }
        }
        setManualTotalMinor(null);
      } catch {
        if (!cancelled) setManualTotalMinor(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentListId, userCurrencyCode, actualTotalStorageKey]);

  const handleSetActualTotal = React.useCallback(
    async (value: number) => {
      if (!currentListId || !(value > 0)) return;
      const minor = toMinor(value, userCurrencyCode);
      setManualTotalMinor(minor);
      setShowActualPriceModal(false);
      setActualPriceInput('');
      try {
        await AsyncStorage.setItem(
          actualTotalStorageKey(currentListId),
          JSON.stringify({ minor, currency: userCurrencyCode }),
        );
      } catch {
        // Non-fatal: override still applies for this session.
      }

      // Ask how the pricing worked out (throttled inside the store).
      requestFeedback('pricing');
    },
    [currentListId, userCurrencyCode, actualTotalStorageKey],
  );

  const handleClearActualTotal = React.useCallback(async () => {
    setManualTotalMinor(null);
    setShowActualPriceModal(false);
    setActualPriceInput('');
    if (currentListId) {
      try {
        await AsyncStorage.removeItem(actualTotalStorageKey(currentListId));
      } catch {
        // Ignore storage errors.
      }
    }
  }, [currentListId, actualTotalStorageKey]);

  const openActualPriceModal = React.useCallback(() => {
    setActualPriceInput(
      manualTotalMinor != null ? String(fromMinor(manualTotalMinor, userCurrencyCode)) : '',
    );
    setShowActualPriceModal(true);
  }, [manualTotalMinor, userCurrencyCode]);

  const formattedActualTotal = React.useMemo(() => {
    if (manualTotalMinor == null) return '';
    return formatMoney({ amount: manualTotalMinor, currency: userCurrencyCode });
  }, [manualTotalMinor, userCurrencyCode]);

  // Load data when screen comes into focus. Deferred past the tab transition
  // and abandoned as soon as the screen is left, so quickly passing through the
  // tab does not fire — or keep firing — this chain of requests.
  useFocusEffect(
    React.useCallback(() => {
      let cancelled = false;

      const loadData = async () => {
        // Once per refresh window, or when the list being shown has changed:
        // every add / tick / delete already updates the store, so a return to
        // the tab inside the window has nothing new to load, and this chain of
        // six requests used to re-run (and re-render every tab) on each switch.
        const listChanged = currentListId !== lastFocusLoadListIdRef.current;
        if (!listChanged && !shouldRefreshOnFocus('shopping')) return;
        lastFocusLoadListIdRef.current = currentListId;

        // Refresh inventory items to update suggestions
        if (user) {
          // Independent of each other, so they go out together rather than in
          // three round trips. Family groups stay ahead of the two calls below,
          // which read the group names off them.
          await Promise.all([
            fetchInventoryItems(user.id, { maxAgeMs: FOCUS_REFRESH_MAX_AGE_MS }),
            fetchLists(user.id),
            fetchFamilyGroups(),
          ]);
          if (cancelled) return;
          fetchFamilyShoppingItems();
          // Also load family members' fridge so we can hide shopping items
          // they already bought (i.e. already added to their home page).
          fetchFamilyInventory();
        }
        // Refresh shopping list items when screen comes into focus
        // This is needed if items were added from other screens
        if (currentListId && !cancelled) {
          await fetchListItems(currentListId);
        }
      };

      const idleId = requestIdleCallback(() => {
        loadData();
      });

      return () => {
        cancelled = true;
        cancelIdleCallback(idleId);
      };
    }, [currentListId, user, fetchListItems, fetchInventoryItems, fetchLists])
  );
  
  // Generate suggestion items from inventory (with translation keys)
  const suggestionItems = React.useMemo(() => {
    return generateSuggestionItems(inventoryItems);
  }, [inventoryItems]);
  
  /**
   * Get translated product name from translation key
   */
  const getTranslatedProductName = React.useCallback((productKey: string): string => {
    // Try to get translation from products namespace
    const translated = t(`products.${productKey}`, { defaultValue: '' });
    if (translated && translated !== `products.${productKey}` && translated !== '') {
      return translated;
    }
    // Fallback to capitalized key
    return productKey.charAt(0).toUpperCase() + productKey.slice(1);
  }, [t]);
  
  /**
   * Translate a product name to the user's language
   * Handles both translation keys and actual product names stored in any language
   */
  const translateProductName = React.useCallback((name: string): string => {
    if (!name) return name;
    const stored = name;
    
    // Clean verbose ingredient names (e.g. "Cooked chicken, diced - 450g" → "Chicken")
    name = cleanIngredientName(name);

    
    // Normalize the name to create a translation key
    const normalizedKey = name.toLowerCase().trim().replace(/\s+/g, '');
    
    // Try direct translation key lookup
    const directTranslation = t(`products.${normalizedKey}`, { defaultValue: '' });
    if (directTranslation && directTranslation !== `products.${normalizedKey}` && directTranslation !== '') {
      return directTranslation;
    }
    
    // Try with spaces removed and common variations
    const variations = [
      normalizedKey,
      name.toLowerCase().trim().replace(/\s+/g, ''),
      name.toLowerCase().trim(),
    ];
    
    for (const variation of variations) {
      const translated = t(`products.${variation}`, { defaultValue: '' });
      if (translated && translated !== `products.${variation}` && translated !== '') {
        return translated;
      }
    }
    
    const nameLower = name.toLowerCase();
    const nameWords = nameLower.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

    // The whole name is resolved before any single word in it, because the
    // keyword pass below reports the product *type* and drops every qualifier.
    // "Грецький йогурт" contains "йогурт", so letting the keyword pass go first
    // renamed it to plain "Yogurt" — and a list holding both then showed the
    // same row twice, as if the same product had been added twice. Greek yogurt
    // is its own product with its own key, and the reverse map holds it in every
    // locale, so the exact name has to be tried while it is still intact.
    const reverseMap = getReverseProductMap();
    const trimmedLower = nameLower.trim();
    const reverseKey = reverseMap.get(trimmedLower);
    if (reverseKey) {
      const reverseTranslation = t(`products.${reverseKey}`, { defaultValue: '' });
      if (reverseTranslation && reverseTranslation !== `products.${reverseKey}` && reverseTranslation !== '') {
        return reverseTranslation;
      }
    }

    // Longest phrase first, for the same reason: "грецький йогурт" must be
    // preferred over the "йогурт" inside it.
    const lowerWords = trimmedLower.split(/\s+/);
    if (lowerWords.length > 1) {
      for (let len = Math.min(lowerWords.length, 3); len >= 1; len--) {
        for (let i = 0; i <= lowerWords.length - len; i++) {
          const phrase = lowerWords.slice(i, i + len).join(' ');
          const phraseKey = reverseMap.get(phrase);
          if (phraseKey) {
            const phraseTranslation = t(`products.${phraseKey}`, { defaultValue: '' });
            if (phraseTranslation && phraseTranslation !== `products.${phraseKey}` && phraseTranslation !== '') {
              return phraseTranslation;
            }
          }
        }
      }
    }

    // Only now fall back to naming the product type, for names the dictionary
    // does not hold as a whole ("Картопля органічна" -> "Potatoes").
    //
    // A keyword only counts when it starts a word. Testing it as a bare
    // substring lets a short keyword hide inside an unrelated word: "лук"
    // (onion) sits inside "яблука" (apples), which renamed organic apples to
    // onions. Longer keywords win so the most specific product is used.
    const keywordMatches = Object.entries(PRODUCT_TYPE_KEYWORDS)
      .filter(([keyword]) => nameLower === keyword || nameWords.some((word) => word.startsWith(keyword)))
      .sort(([a], [b]) => b.length - a.length);
    for (const [keyword, translationKey] of keywordMatches) {
      const keywordTranslation = t(`products.${translationKey}`, { defaultValue: '' });
      if (keywordTranslation && keywordTranslation !== `products.${translationKey}` && keywordTranslation !== '') {
        return keywordTranslation;
      }
    }
    
    // Final fallback: use the ProductDetectionEngine (covers all locale translations,
    // catalog synonyms, phrase/word/prefix matching). This catches family members'
    // items added in another language that the simpler lookups above miss.
    const canonicalKey = getCanonicalKey(name);
    if (canonicalKey) {
      const engineTranslation = t(`products.${canonicalKey}`, { defaultValue: '' });
      if (engineTranslation && engineTranslation !== `products.${canonicalKey}` && engineTranslation !== '') {
        return engineTranslation;
      }
    }
    
    // A family member's name the dictionary does not hold, as the server put it
    // in the UI language.
    const cached = cachedProductName(stored, i18n.language) ?? cachedProductName(name, i18n.language);
    if (cached) return cached;

    // Return original name with capitalization if no translation found
    return capitalizeProductName(name);
  }, [t, i18n.language, productNamesVersion]);

  /**
   * Opens the recipe a shopping item was added from.
   *
   * The recipe is placed in the store *before* navigating, because the recipe
   * screen resolves it during its first render and cannot recover afterwards: it
   * declares hooks below its "recipe not found" early return, so a recipe that
   * arrives late changes the hook count and tears the screen down.
   *
   * Fetching is the normal case rather than the exception. An item keeps its
   * recipe id for as long as the item sits on the list, which is far longer than
   * the recipe stays in memory, so a chip tapped after a fresh launch has
   * nothing local to find.
   */
  const openRecipeFromItem = React.useCallback(
    async (recipeId: string | null | undefined) => {
      if (!recipeId) return;

      const store = useRecipeStore.getState();
      const openWith = (recipe: Recipe) => {
        store.setCurrentRecipe(recipe);
        (navigation as any).navigate('RecipeDetail', { recipeId, source: 'shopping' });
      };

      const inMemory =
        store.recipes.find((r) => r.id === recipeId) ||
        store.searchResults.find((r) => r.id === recipeId) ||
        store.customRecipes.find((r) => r.id === recipeId);
      if (inMemory) {
        openWith(inMemory);
        return;
      }

      // A recipe Holo wrote for one hand-picked selection was never saved, so
      // once it leaves memory there is nothing left to open.
      if (recipeId.startsWith('holo_')) {
        holoToast.error(t('recipeDetailScreen.notFound'));
        return;
      }

      try {
        const fetched = await getRecipeLibraryById(
          recipeId,
          session?.access_token || undefined,
          useLanguageStore.getState().language,
        );
        // The library returns ingredients as `{ item, quantity, unit }` and steps
        // as `{ index, text }`. Every other path into the recipe screen passes
        // through here first, and without it the screen renders the raw objects.
        if (fetched) openWith(normalizeRecipe(fetched));
        else holoToast.error(t('recipeDetailScreen.notFound'));
      } catch {
        holoToast.error(t('recipeDetailScreen.notFound'));
      }
    },
    [navigation, session, t],
  );

  /**
   * Format suggestion text with proper translations
   */
  const formatSuggestionText = React.useCallback((item: SuggestionItem): string => {
    const productName = getTranslatedProductName(item.productKey);
    
    if (item.type === 'expiring' && item.companionKey && item.daysUntilExpiry !== undefined) {
      const companionName = getTranslatedProductName(item.companionKey);
      // Use i18next pluralization (expiringIn_one, expiringIn_other)
      return t('shopping.suggestions.expiringIn', {
        item: productName,
        count: item.daysUntilExpiry,
        companion: companionName,
        defaultValue: item.daysUntilExpiry === 1 
          ? `${productName} expiring in 1 day. Need ${companionName}?`
          : `${productName} expiring in ${item.daysUntilExpiry} days. Need ${companionName}?`
      });
    }
    
    return t('shopping.suggestions.lowOn', {
      item: productName,
      defaultValue: `You're low on ${productName}. Add it?`
    });
  }, [t, getTranslatedProductName]);
  
  // Format suggestions for display
  const suggestions = React.useMemo(() => {
    return suggestionItems.map(item => formatSuggestionText(item));
  }, [suggestionItems, formatSuggestionText]);

  const currentList = lists.find((l) => l.id === currentListId) || lists[0];
  const ownShoppingItems = currentList?.items || NO_SHOPPING_ITEMS;

  // Merge family shopping items when toggle is on.
  // Keep name clean for translation; store member attribution separately.
  const shoppingItems = React.useMemo(() => {
    if (!showFamilyShoppingItems || familyShoppingItems.length === 0) return ownShoppingItems;
    const mapped: (ShoppingListItem & {
      family_member_name?: string;
      family_member_avatar?: string | null;
      // Owner and group of the item, so the delete permission can be resolved.
      user_id?: string;
      family_group_id?: string;
    })[] = familyShoppingItems
      // Hide a member's item once they've already bought it: either they checked it
      // off in their own list, or they already added it to their fridge / home page.
      .filter((fi) => !fi.is_checked && !familyMemberAlreadyHasProduct(fi.name, fi.user_id, familyItems))
      .map((fi) => ({
        id: `family_${fi.id}`,
        shopping_list_id: fi.shopping_list_id,
        name: fi.name,
        quantity: fi.quantity,
        unit: fi.unit,
        aisle_category: fi.aisle_category || '',
        is_checked: fi.is_checked,
        created_at: fi.created_at,
        updated_at: fi.updated_at,
        source: (fi.source || null) as ShoppingListItem['source'],
        recipe_id: fi.recipe_id ?? null,
        recipe_name: fi.recipe_name ?? null,
        family_member_name: fi.member_name,
        family_member_avatar: fi.member_avatar,
        user_id: fi.user_id,
        family_group_id: fi.family_group_id,
      }));
    return [...ownShoppingItems, ...mapped];
  }, [ownShoppingItems, showFamilyShoppingItems, familyShoppingItems, familyItems]);
  // Family items arrive a moment after the own list; the header count waits for them instead of jumping.
  const awaitingFamilyItems = showFamilyShoppingItems && myGroups.length > 0 && !familyShoppingLoaded;

  // ── Holo upgrade S18 (shopping_v2): week block, one-list filters, origin badges ──
  // Everything below is inert with the flag off: `visibleShoppingItems` is then
  // `shoppingItems` itself and the v1 GuideCard renders.
  const shoppingV2 = isFeatureEnabled('shopping_v2');
  const [v2Filter, setV2Filter] = React.useState<ShoppingFilterKey | null>(null);
  const essentialKeys = useShoppingMarksStore((s) => s.essential);
  const favouriteKeys = useShoppingMarksStore((s) => s.favourite);
  const holoKeys = useShoppingMarksStore((s) => s.holo);
  const markHolo = useShoppingMarksStore((s) => s.markHolo);
  // Essentials / favourites / budget suggestion derived from what the user did (8 Oct); marks stay as override.
  const [habits, setHabits] = React.useState<ShoppingHabits>(EMPTY_HABITS);
  useFocusEffect(
    React.useCallback(() => {
      if (!shoppingV2) return;
      // Habits change on the server, not from a tab switch; same window as the list load.
      if (!shouldRefreshOnFocus(`shopping-habits:${userCurrencyCode}`)) return;
      let cancelled = false;
      fetchHabits(userCurrencyCode).then((next) => {
        if (!cancelled && next) setHabits(next);
      });
      return () => {
        cancelled = true;
      };
    }, [shoppingV2, userCurrencyCode]),
  );
  const serverEssentials = habits.essentials;
  const allFavouriteKeys = React.useMemo(() => mergeKeys(favouriteKeys, habits.favourites), [favouriteKeys, habits.favourites]);
  // "Not a usual" (Buy again) also keeps the product out of "you buy often" and Holo's restock ideas.
  const notUsualMarks = useNotUsualStore((s) => s.marks);
  const markNotUsual = useNotUsualStore((s) => s.mark);
  const unmarkNotUsual = useNotUsualStore((s) => s.unmark);
  const notUsualKeys = React.useMemo(() => activeNotUsual(notUsualMarks, lists), [notUsualMarks, lists]);
  const restockFavouriteKeys = React.useMemo(() => allFavouriteKeys.filter((k) => !notUsualKeys.has(nameKey(k))), [allFavouriteKeys, notUsualKeys]);
  const priceByKey = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const l of estimateResult?.lines ?? []) if (l.name) m.set(nameKey(l.name), l.lineTotalMinor);
    return m;
  }, [estimateResult]);
  const visibleShoppingItems = React.useMemo(
    () => (shoppingV2 ? applyShoppingFilter({ items: shoppingItems, filter: v2Filter, essentialKeys, favouriteKeys, serverEssentials, serverFavourites: habits.favourites, priceByKey }) : shoppingItems),
    [shoppingV2, shoppingItems, v2Filter, essentialKeys, favouriteKeys, serverEssentials, habits.favourites, priceByKey],
  );
  // Lines per aisle, in list order; worked out once per list change, not per aisle per render.
  const itemsByAisle = React.useMemo(() => {
    const byAisle = new Map<string, typeof visibleShoppingItems>();
    for (const item of visibleShoppingItems) {
      const key = aisleKeyOf(item);
      const lines = byAisle.get(key);
      if (lines) lines.push(item);
      else byAisle.set(key, [item]);
    }
    return byAisle;
  }, [visibleShoppingItems]);
  const v2BudgetSuggested = habits.currency === userCurrencyCode ? habits.weeklyBudgetSuggestion : null;
  const v2BudgetIsUsual = budgetTarget == null && settings.weeklyBudget == null && v2BudgetSuggested != null;
  const v2BudgetMajor = budgetTarget ?? settings.weeklyBudget ?? v2BudgetSuggested ?? null;
  const v2BudgetMinor = v2BudgetMajor != null ? toMinor(v2BudgetMajor, userCurrencyCode) : null;
  const v2OverMinor = overBy(estimateResult?.totalMinor, v2BudgetMinor);
  const v2OverText = v2OverMinor > 0 && estimateResult ? t(v2BudgetIsUsual ? 'shoppingV2.budget.over_usual' : 'shoppingV2.budget.over', { amount: formatMoney({ amount: fromMinor(v2OverMinor, estimateResult.currency), currency: estimateResult.currency }) }) : null;
  // Tonight's pick (the For-you hero row, 8 Oct): the first ingredient the fridge lacks that is not on the list yet.
  const tonightPick = useRecipesWidgetData(shoppingV2 && isPremium);
  const weekRows = React.useMemo<WeekRow[]>(() => {
    if (!shoppingV2) return [];
    const rows: WeekRow[] = [];
    const listNames = shoppingItems.map((i) => i.name);
    const fav = favouriteToRestock(restockFavouriteKeys, listNames, inventoryItems.map((i) => i.name));
    // Names shown in the user's language; the add handlers below keep the English keys (8 Oct).
    if (fav) rows.push({ key: 'favourite', emoji: getProductIcon(fav), action: 'add', text: t('shoppingV2.week.favourite', { item: translateProductName(fav) }) });
    if (tonightPick.status === 'data') {
      const onList = new Set(listNames.map(nameKey));
      const need = tonightPick.item.missing.find((name) => !onList.has(nameKey(name)));
      if (need) rows.push({ key: 'recipe', emoji: getProductIcon(need), action: 'add', text: t('shoppingV2.week.recipe', { item: translateProductName(need) }) });
    }
    if (v2OverText) rows.push({ key: 'budget', emoji: '€', action: 'review', text: t('shoppingV2.week.budget', { amount: v2OverText }) });
    return rows.slice(0, 3);
  }, [shoppingV2, shoppingItems, restockFavouriteKeys, inventoryItems, tonightPick, v2OverText, t, translateProductName]);
  const addHoloLine = React.useCallback(
    async (name: string, quantity = 1, unit = 'pieces') => {
      let listId = currentListId;
      if (!listId) {
        listId = await createList(t('alerts.myShoppingList', 'Shopping List'), user?.id);
        if (listId) setCurrentList(listId);
      }
      if (!listId) return;
      markHolo([name]);
      try {
        await addShoppingItem(listId, { name, quantity, unit, aisle_category: detectCategoryFromName(name) || INVENTORY_CATEGORIES.OTHER, is_checked: false, source: 'quick_add' });
      } catch (error) {
        if (handleShoppingLimit(error, SHOPPING_LIMIT_RETURN)) return;
        throw error;
      }
      await fetchListItems(listId);
    },
    [currentListId, createList, setCurrentList, user?.id, markHolo, addShoppingItem, fetchListItems, t, handleShoppingLimit],
  );
  const onWeekAdd = React.useCallback(
    (row: WeekRow) => {
      if (row.key === 'favourite') {
        const fav = favouriteToRestock(restockFavouriteKeys, shoppingItems.map((i) => i.name), inventoryItems.map((i) => i.name));
        if (fav) void addHoloLine(fav);
      } else if (row.key === 'recipe' && tonightPick.status === 'data') {
        const onList = new Set(shoppingItems.map((i) => nameKey(i.name)));
        const need = tonightPick.item.missing.find((name) => !onList.has(nameKey(name)));
        if (need) void addHoloLine(need);
      }
    },
    [restockFavouriteKeys, shoppingItems, inventoryItems, tonightPick, addHoloLine],
  );
  const previewBudget = React.useCallback(async () => {
    if (v2BudgetMajor == null) return { ok: false as const, reason: 'unavailable' as const };
    const own = shoppingItems.filter((i) => !i.id.startsWith('family_'));
    return fetchBudgetPreview(own.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, unit: i.unit })), userCountryCode, userCurrencyCode, v2BudgetMajor);
  }, [v2BudgetMajor, shoppingItems, userCountryCode, userCurrencyCode]);
  const applySwaps = React.useCallback(
    async (swaps: BudgetSwap[]) => {
      for (const s of swaps) {
        const line = shoppingItems.find((i) => i.id === s.item_id);
        if (!line || !currentListId) continue;
        await deleteItem(line.id);
        markHolo([s.to]);
        try {
          await addShoppingItem(currentListId, { name: s.to, quantity: swapQuantity(line.quantity, s.ratio), unit: line.unit, aisle_category: line.aisle_category, is_checked: false, source: 'quick_add' });
        } catch (error) {
          if (!handleShoppingLimit(error, SHOPPING_LIMIT_RETURN)) throw error;
          break;
        }
      }
      if (currentListId) await fetchListItems(currentListId);
    },
    [shoppingItems, currentListId, deleteItem, markHolo, addShoppingItem, fetchListItems, handleShoppingLimit],
  );

  // An item stores the recipe title as it read when the item was added, so the
  // chip has to be translated at display time to follow the app language.
  const recipeChipIds = React.useMemo(
    () => [
      ...new Set(
        shoppingItems
          .filter((item) => item.source === 'recipe' && item.recipe_id)
          .map((item) => item.recipe_id as string),
      ),
    ],
    [shoppingItems],
  );
  // Only recipes the library does not hold are translated by name: a stored name
  // was shortened when it was saved, and a shortened title is not something a
  // translator can do much with. Library recipes are read back by id below.
  const recipeChipFallbackNames = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const item of shoppingItems) {
      if (item.source !== 'recipe' || !item.recipe_id || map.has(item.recipe_id)) continue;
      if (LIBRARY_RECIPE_ID.test(item.recipe_id)) continue;
      if (item.recipe_name) map.set(item.recipe_id, item.recipe_name);
    }
    return map;
  }, [shoppingItems]);
  const { getTranslatedRecipeName } = useRecipeNameTranslation(recipeChipIds, recipeChipFallbackNames);

  // Titles for library recipes come from the backend in the current language,
  // the same place the recipe screen reads them, so a chip and the recipe it
  // opens always say the same thing. Going through the backend also means the
  // chips do not depend on the app being able to read the translation tables
  // itself, and they work the same for a signed-out user.
  const [libraryRecipeTitles, setLibraryRecipeTitles] = React.useState<{
    language: string;
    titles: Map<string, string>;
    /** Photos from the same response, for the By recipe cards. */
    images: Map<string, string>;
  }>({ language: '', titles: new Map(), images: new Map() });
  const libraryTitlesKeyRef = React.useRef('');

  React.useEffect(() => {
    // Capped because the batch call falls back to one request per recipe when
    // the backend cannot be reached, and a list can hold a lot of recipes.
    const libraryIds = recipeChipIds.filter((id) => LIBRARY_RECIPE_ID.test(id)).slice(0, 20);
    const key = `${language}:${[...libraryIds].sort().join(',')}`;
    if (libraryIds.length === 0 || key === libraryTitlesKeyRef.current) return;
    libraryTitlesKeyRef.current = key;

    let cancelled = false;
    // The photo is read straight from the public library table, like the
    // translated titles are, so the By recipe card keeps its photo when the
    // backend is slow or unreachable (Mariia, 9 Oct). The backend answer below
    // still wins when it arrives: it picks the better matched image.
    (async () => {
      try {
        const { data } = await supabase
          .from('recipes_core')
          .select('id, image_url')
          .in('id', libraryIds);
        if (cancelled || !data || data.length === 0) return;
        setLibraryRecipeTitles((prev) => {
          const images = new Map(prev.images);
          for (const row of data as { id: string; image_url: string | null }[]) {
            if (row.id && row.image_url && !images.has(row.id)) images.set(row.id, row.image_url);
          }
          return { ...prev, images };
        });
      } catch {
        // The card keeps the dish emoji.
      }
    })();
    (async () => {
      try {
        const fetched = await getRecipesByIds(libraryIds, session?.access_token || undefined, language);
        if (cancelled || fetched.length === 0) return;
        const titles = new Map<string, string>();
        const images = new Map<string, string>();
        for (const recipe of fetched) {
          if (recipe?.id && recipe.title) titles.set(recipe.id, recipe.title);
          if (recipe?.id && recipe.image_url) images.set(recipe.id, recipe.image_url);
        }
        setLibraryRecipeTitles((prev) => ({ language, titles, images: new Map([...prev.images, ...images]) }));
      } catch {
        // The chips keep whatever name they already show.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [recipeChipIds, language, session?.access_token]);

  // The full title (By recipe cards wrap it over two lines).
  const getRecipeFullName = React.useCallback((recipeId: string | null | undefined, fallbackName: string | null | undefined): string => {
    const localized = recipeId && libraryRecipeTitles.language === language
      ? libraryRecipeTitles.titles.get(recipeId)
      : undefined;
    const loaded = recipeId ? storeRecipes.find((r) => r.id === recipeId)?.title : undefined;
    return localized
      || (recipeId ? getTranslatedRecipeName(recipeId, loaded || fallbackName || '') : fallbackName || '');
  }, [storeRecipes, getTranslatedRecipeName, libraryRecipeTitles, language]);
  // Short form for chips and reason lines.
  const getRecipeDisplayName = React.useCallback((recipeId: string | null | undefined, fallbackName: string | null | undefined): string => {
    const title = getRecipeFullName(recipeId, fallbackName);
    if (!title) return '';
    return title.length > 22 ? title.slice(0, 20).trimEnd() + '…' : title;
  }, [getRecipeFullName]);

  // Identifies the request, not the array carrying it: the same items in the same
  // quantities, priced in the same place, cannot have a different answer. Sorted
  // so that reordering the list is not treated as a change, and scoped to the
  // account so a different user never reads someone else's total.
  const estimateSignature = React.useMemo(() => {
    if (!showEstimatedPrices || shoppingItems.length === 0) return null;
    const items = shoppingItems
      .map((i) => `${i.id}:${i.name}:${i.quantity}:${i.unit}`)
      .sort()
      .join('|');
    return `${user?.id ?? 'guest'}|${userCountryCode}|${userCurrencyCode}|${items}`;
  }, [shoppingItems, showEstimatedPrices, userCountryCode, userCurrencyCode, user?.id]);

  // Local average-price estimate. Costs nothing and needs no network, so it is
  // what everyone who cannot use the metered estimate gets.
  const computeOfflineEstimate = React.useCallback((): EstimateValue => {
    const totalUSD = estimateTotalPriceUSDForCountry(shoppingItems, userCountryCode);
    const converted = convertPrice(totalUSD, userCurrencyCode);
    const decimals = userCurrencyCode === 'RUB' ? 1 : 100;
    return {
      totalMinor: Math.round(converted * decimals),
      currency: userCurrencyCode,
      missingPriceCount: 0,
    };
  }, [shoppingItems, userCountryCode, userCurrencyCode]);

  // What the screen may show without asking anyone for anything: the cached
  // answer for this exact list, or the free local one. Entitled users get the
  // placeholder instead, because their estimate is metered and now only ever
  // leaves on a tap (runEstimate) — a total appearing on its own is what made
  // the limit toast feel like it came out of nowhere.
  React.useEffect(() => {
    if (!estimateSignature) {
      setEstimateResult(null);
      return;
    }

    // Already priced, and nothing about the request has changed since. Reusing
    // the answer is the whole point: the list is refetched on every visit, and
    // each of those used to cost a metered estimate.
    if (lastServerEstimate?.signature === estimateSignature) {
      setEstimateResult(lastServerEstimate.value);
      return;
    }

    if (!canPriceFromApi) {
      setEstimateResult(computeOfflineEstimate());
      return;
    }

    setEstimateResult(null);
  }, [estimateSignature, canPriceFromApi, computeOfflineEstimate]);

  // The one place the metered estimate is requested. Returns the value it
  // settled on so a caller can act on it without waiting for a re-render.
  const runEstimate = React.useCallback(async (): Promise<EstimateValue | null> => {
    if (!estimateSignature || isEstimating) return null;

    if (lastServerEstimate?.signature === estimateSignature) {
      setEstimateResult(lastServerEstimate.value);
      return lastServerEstimate.value;
    }

    if (!canPriceFromApi) {
      const offline = computeOfflineEstimate();
      setEstimateResult(offline);
      return offline;
    }

    setIsEstimating(true);
    try {
      const token = session?.access_token;
      const response = await apiClient.post<{
        totalMinor: number;
        currency: string;
        itemCount: number;
        missingPriceCount: number;
        lines: any[];
      }>('/api/shopping-list/estimate', {
        items: shoppingItems.map(i => ({
          name: i.name,
          quantity: i.quantity,
          unit: i.unit,
        })),
        country: userCountryCode,
        currency: userCurrencyCode,
      }, token || undefined, undefined, { userAction: true });

      if (response.success && response.data) {
        const value: EstimateValue = {
          totalMinor: response.data.totalMinor,
          currency: response.data.currency,
          missingPriceCount: response.data.missingPriceCount,
          lines: Array.isArray(response.data.lines)
            ? response.data.lines.map((l: any) => ({ name: String(l?.name ?? ''), lineTotalMinor: Number(l?.lineTotalMinor) || 0 }))
            : undefined,
        };
        // Only a real answer is cached. A refusal or a network failure must
        // stay retryable, so the fallback below is not remembered.
        lastServerEstimate = { signature: estimateSignature, value };
        setEstimateResult(value);
        return value;
      }

      // A refused request produced no estimate, so there is nothing to show. The
      // local fallback would put a total on screen right next to the toast that
      // just said the feature was unavailable, which reads as the limit not
      // being enforced. The tap-to-calculate row comes back instead.
      if (parseLimitError({ error: response.errorCode, code: response.code })) {
        setEstimateResult(null);
        return null;
      }

      const fallback = computeOfflineEstimate();
      setEstimateResult(fallback);
      return fallback;
    } catch {
      const fallback = computeOfflineEstimate();
      setEstimateResult(fallback);
      return fallback;
    } finally {
      setIsEstimating(false);
    }
  }, [estimateSignature, isEstimating, canPriceFromApi, computeOfflineEstimate, session?.access_token, shoppingItems, userCountryCode, userCurrencyCode]);

  const formattedEstimate = React.useMemo(() => {
    if (!estimateResult) return '';
    const m: Money = { amount: estimateResult.totalMinor, currency: estimateResult.currency };
    return formatMoney(m);
  }, [estimateResult]);

  // Savings vs. the estimated average, shown inside the (i) tooltip on the summary card.
  const actualTotalSavings = React.useMemo(() => {
    if (manualTotalMinor == null || !estimateResult) return null;
    const estimatedTotal = fromMinor(estimateResult.totalMinor, estimateResult.currency);
    const actualTotal = fromMinor(manualTotalMinor, userCurrencyCode);
    if (actualTotal >= estimatedTotal) return null;
    return (estimatedTotal - actualTotal).toFixed(2);
  }, [manualTotalMinor, estimateResult, userCurrencyCode]);

  const [actualTotalInfoVisible, setActualTotalInfoVisible] = React.useState(false);
  const [actualTotalInfoAnchor, setActualTotalInfoAnchor] = React.useState<{ offset: number; showAbove: boolean } | null>(null);
  const actualTotalInfoOpacity = React.useRef(new Animated.Value(0)).current;
  const actualTotalInfoIconRef = React.useRef<View>(null);

  const openActualTotalInfo = React.useCallback(() => {
    const show = (offset: number, showAbove: boolean) => {
      setActualTotalInfoAnchor({ offset, showAbove });
      setActualTotalInfoVisible(true);
      actualTotalInfoOpacity.setValue(0);
      Animated.timing(actualTotalInfoOpacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    };
    const windowHeight = Dimensions.get('window').height;
    if (actualTotalInfoIconRef.current?.measureInWindow) {
      actualTotalInfoIconRef.current.measureInWindow((_x, y, _w, h) => {
        const showAbove = y > windowHeight * 0.5;
        show(showAbove ? windowHeight - y + 8 : y + h + 8, showAbove);
      });
    } else {
      show(windowHeight * 0.4, false);
    }
  }, [actualTotalInfoOpacity]);

  const closeActualTotalInfo = React.useCallback(() => {
    Animated.timing(actualTotalInfoOpacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => {
      setActualTotalInfoVisible(false);
    });
  }, [actualTotalInfoOpacity]);

  const actualTotalInfoText = (
    <Text style={[styles.totalInfoText, { color: colors.textSecondary }]}>
      {t('shoppingList.totalInfoBase', 'Estimated total is based on average food prices in your country. If you bought cheaper — Holo is very proud of you!')}
      {actualTotalSavings != null && (() => {
        const amountLabel = `${actualTotalSavings}€`;
        const line = t('shoppingList.totalInfoSavings', { savings: actualTotalSavings });
        const idx = line.indexOf(amountLabel);
        if (idx === -1) return `\n${line}`;
        return (
          <>
            {'\n'}
            {line.slice(0, idx)}
            <Text style={{ color: colors.deepTurquoise }}>{amountLabel}</Text>
            {line.slice(idx + amountLabel.length)}
          </>
        );
      })()}
    </Text>
  );

  const completionProgress = React.useMemo(() => {
    if (shoppingItems.length === 0) return { total: 0, completed: 0, remaining: 0, percentage: 0 };
    const completed = shoppingItems.filter(i => i.is_checked || checkedItems.has(i.id) || selectedForInventory.has(i.id)).length;
    return {
      total: shoppingItems.length,
      completed,
      remaining: shoppingItems.length - completed,
      percentage: Math.round((completed / shoppingItems.length) * 100),
    };
  }, [shoppingItems, checkedItems, selectedForInventory]);

  const budgetStatus = React.useMemo(() => {
    if (!budgetTarget || !estimateResult) return null;
    const estimatedTotal = fromMinor(estimateResult.totalMinor, estimateResult.currency);
    const diff = budgetTarget - estimatedTotal;
    const diffFormatted = formatPrice(Math.abs(diff), userCurrencyCode);
    return {
      target: budgetTarget,
      estimated: estimatedTotal,
      diff,
      isOver: diff < 0,
      isUnder: diff >= 0,
      label: diff >= 0 
        ? `${t('shopping.budget.under')} ${diffFormatted}`
        : `${t('shopping.budget.over')} ${diffFormatted}`,
    };
  }, [budgetTarget, estimateResult, userCurrencyCode, t]);

  // Holo upgrade S9: hints the shopping guide card needs from this screen.
  const guideHints = React.useMemo(() => ({
    listTotal: estimateResult ? fromMinor(estimateResult.totalMinor, estimateResult.currency) : null,
    budget: budgetTarget,
  }), [estimateResult, budgetTarget]);

  const dynamicSubline = React.useMemo(() => {
    const parts: string[] = [];
    if (shoppingItems.length > 0) {
      parts.push(t('shoppingV3.week.items', { count: shoppingItems.length }));
    }
    if (formattedEstimate) {
      parts.push(isPremium ? `${t('shopping.hero.est') || 'est.'} ${formattedEstimate}` : `${t('shopping.hero.est') || 'est.'} ?`);
    }
    const lowStockSuggestions = suggestionItems.filter(s => s.type === 'lowStock').length;
    if (lowStockSuggestions > 0) {
      parts.push(isPremium ? `${lowStockSuggestions} ${t('shopping.hero.suggestions') || 'smart suggestions'}` : `? ${t('shopping.hero.suggestions') || 'smart suggestions'}`);
    }
    if (completionProgress.completed > 0 && completionProgress.remaining > 0) {
      parts.push(`${completionProgress.remaining} ${t('shopping.hero.remaining') || 'remaining'}`);
    }
    if (budgetStatus?.isUnder && isPremium) {
      parts.push(t('shopping.hero.underBudget') || 'Under budget');
    }
    return parts.length > 0 ? parts.join(' · ') : t('shopping.hero.readyToShop') || 'Ready to start shopping';
  }, [shoppingItems, formattedEstimate, suggestionItems, completionProgress, budgetStatus, isPremium, t]);

  const buyAgainItems = React.useMemo(() => {
    const allItems = lists.flatMap(l => l.items || []);
    const itemCounts = new Map<string, { name: string; count: number; category: string; lastDate: string }>();
    allItems.forEach(item => {
      const key = item.name.toLowerCase().trim();
      const existing = itemCounts.get(key);
      if (existing) {
        existing.count++;
        if (item.created_at > existing.lastDate) existing.lastDate = item.created_at;
      } else {
        itemCounts.set(key, { name: item.name, count: 1, category: item.aisle_category, lastDate: item.created_at });
      }
    });
    return Array.from(itemCounts.values())
      .filter(i => i.count >= 2)
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);
  }, [lists]);

  const lastCompletedList = React.useMemo(() => {
    const completedLists = lists
      .filter(l => l.items && l.items.length > 0 && l.items.every(i => i.is_checked))
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    return completedLists[0] || null;
  }, [lists]);

  const enhancedSuggestions = React.useMemo((): EnhancedSuggestion[] => {
    const suggestions: EnhancedSuggestion[] = [];
    let id = 0;
    suggestionItems.forEach(si => {
      if (si.type === 'lowStock') {
        suggestions.push({
          id: `sug_${id++}`,
          type: 'low_stock',
          title: t('shopping.suggestions.runningLow', { item: getTranslatedProductName(si.productKey) }) || `Running low on ${getTranslatedProductName(si.productKey)}`,
          actionLabel: t('shopping.addToList') || 'Add',
          icon: 'alert-circle-outline',
          productKey: si.productKey,
          category: si.category,
        });
      } else if (si.type === 'expiring' && si.companionKey) {
        suggestions.push({
          id: `sug_${id++}`,
          type: 'expiring_companion',
          title: `${getTranslatedProductName(si.productKey)} ${t('shopping.suggestions.expiringNeedCompanion') || 'expiring soon'}`,
          subtitle: `${t('shopping.suggestions.need') || 'Need'} ${getTranslatedProductName(si.companionKey)}?`,
          actionLabel: t('shopping.addToList') || 'Add',
          icon: 'time-outline',
          productKey: si.companionKey,
          category: si.category,
        });
      }
    });
    if (buyAgainItems.length > 0 && suggestions.length < 4) {
      const topBuyAgain = buyAgainItems[0];
      const currentItemNames = new Set(shoppingItems.map(i => i.name.toLowerCase().trim()));
      if (!currentItemNames.has(topBuyAgain.name.toLowerCase().trim())) {
        suggestions.push({
          id: `sug_${id++}`,
          type: 'buy_again',
          title: `${t('shopping.suggestions.buyAgainPrefix') || 'Buy again:'} ${translateProductName(topBuyAgain.name)}`,
          subtitle: `${t('shopping.suggestions.boughtTimes', { count: topBuyAgain.count }) || `Bought ${topBuyAgain.count} times`}`,
          actionLabel: t('shopping.addToList') || 'Add',
          icon: 'refresh-outline',
          productKey: topBuyAgain.name,
          category: topBuyAgain.category,
        });
      }
    }
    if (showFamilyShoppingItems && familyShoppingItems.length > 0 && suggestions.length < 4) {
      suggestions.push({
        id: `sug_${id++}`,
        type: 'family_update',
        title: t('shopping.suggestions.familyItems', { count: familyShoppingItems.length }) || `${familyShoppingItems.length} family items pending`,
        actionLabel: t('shopping.suggestions.review') || 'Review',
        icon: 'people-outline',
        isPremium: true,
      });
    }
    return suggestions
      .filter(s => !dismissedSuggestionKeys.has(`${s.type}:${s.productKey ?? ''}`))
      .slice(0, 4);
  }, [suggestionItems, buyAgainItems, shoppingItems, showFamilyShoppingItems, familyShoppingItems, t, getTranslatedProductName, translateProductName, dismissedSuggestionKeys]);

  const unreadSuggestionCount = React.useMemo(
    () => enhancedSuggestions.filter(s => !readSuggestionKeys.has(`${s.type}:${s.productKey ?? ''}`)).length,
    [enhancedSuggestions, readSuggestionKeys],
  );

  const markAllSuggestionsRead = React.useCallback(() => {
    setReadSuggestionKeys(prev => {
      const next = new Set(prev);
      enhancedSuggestions.forEach(s => next.add(`${s.type}:${s.productKey ?? ''}`));
      return next;
    });
  }, [enhancedSuggestions]);

  const clearAllSuggestions = React.useCallback(() => {
    setDismissedSuggestionKeys(prev => {
      const next = new Set(prev);
      enhancedSuggestions.forEach(s => next.add(`${s.type}:${s.productKey ?? ''}`));
      return next;
    });
  }, [enhancedSuggestions]);

  // Generate category groups dynamically from items
  const categoryGroups = React.useMemo(() => {
    // Get unique categories from items, only including valid categories from home page
    const itemCategories = new Set<string>();

    visibleShoppingItems.forEach((item) => {
      // Household essentials are an explicit, non-food category - never re-detect by name
      if (item.aisle_category === ESSENTIALS_CATEGORY) {
        itemCategories.add(ESSENTIALS_CATEGORY);
        return;
      }

      // First try to detect category from item name (more accurate)
      const detectedCategory = detectCategoryFromName(item.name);
      if (detectedCategory && SHOPPING_LIST_CATEGORIES.includes(detectedCategory as any)) {
        itemCategories.add(detectedCategory);
        return;
      }
      
      const category = item.aisle_category;
      // Only include valid categories from SHOPPING_LIST_CATEGORIES (which uses home page categories)
      // Filter out any invalid categories like "other" or old aisle categories
      if (category && SHOPPING_LIST_CATEGORIES.includes(category as any)) {
        itemCategories.add(category);
      } else if (category) {
        // If category is invalid, try to map it to a valid category
        const validCategory = mapCategoryToShoppingCategory(category, 'fridge');
        if (SHOPPING_LIST_CATEGORIES.includes(validCategory as any)) {
          itemCategories.add(validCategory);
        }
      }
    });
    
    // Create groups for all categories that have items, maintaining order from SHOPPING_LIST_CATEGORIES
    const groups = SHOPPING_LIST_CATEGORIES.filter((category) => itemCategories.has(category))
      .map((category) => ({
        key: category,
        label: formatCategoryName(category, t),
      }));
    
    return groups;
  }, [visibleShoppingItems, t]);

  // Auto-select first list if no current list is set. The lists, their items
  // and the inventory behind the suggestions are all loaded by the focus effect
  // above, which covers both mount and every return to the tab.
  React.useEffect(() => {
    if (!currentListId && lists.length > 0) {
      setCurrentList(lists[0].id);
    }
  }, [currentListId, lists, setCurrentList]);

  const toggleItem = (id: string) => {
    setCheckedItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Selection functions for adding to inventory
  // Both the user's own items and family members' items can be selected/bought.
  const toggleSelectForInventory = (id: string) => {
    setSelectedForInventory((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    // Essentials are part of the batch too — they are cleared off the list
    // rather than added to the fridge, but the user still ticks them off here.
    const selectableItems = shoppingItems;
    if (selectedForInventory.size === selectableItems.length) {
      // Deselect all
      setSelectedForInventory(new Set());
    } else {
      // Select all (including family members' items)
      setSelectedForInventory(new Set(selectableItems.map(item => item.id)));
    }
  };

  const handleOpenAddToInventory = () => {
    if (selectedForInventory.size === 0) return;

    // Expiry estimates stay a paid feature and honour the global setting, same as
    // the other add methods — so paid users already see the suggested date here.
    const suggestExpiry = isPaidUser && (settings?.expiryEstimatesEnabled ?? true);
    const expiryAdjustment = settings?.expiryEstimateAdjustment ?? 0;

    // Prepare editable items from selected shopping items. Essentials come along
    // so the user can see them in the preview; confirming only clears them off
    // the list (see confirmAddToInventory).
    const itemsToEdit = shoppingItems
      .filter(item => selectedForInventory.has(item.id))
      .map(item => {
        const isEssential = item.aisle_category === ESSENTIALS_CATEGORY;
        // Group the row the same way the list itself does. `aisle_category` is
        // whatever was stored when the row was created and can predate the
        // current classification, so reading it here sent protein powder to the
        // Fridge while the list showed it under a Pantry aisle — one product
        // split across two shelves depending on which flow added it.
        const detected = detectCategoryFromName(item.name);
        const category = isEssential
          ? ESSENTIALS_CATEGORY
          : detected && SHOPPING_LIST_CATEGORIES.includes(detected as any)
            ? detected
            : item.aisle_category || INVENTORY_CATEGORIES.VEGETABLES_FRUITS;

        const cleanName = capitalizeProductName(item.name);
        // The shared storage rules, the same as Add to fridge from the list.
        const location = classifyStorage({
          name: cleanName,
          category,
          quantity: item.quantity || 1,
          unit: item.unit || 'pcs',
        }).location;

        return {
          id: item.id,
          name: cleanName,
          quantity: item.quantity || 1,
          unit: item.unit || 'pcs',
          category: category,
          location: location,
          // An essential never reaches the fridge, so it has no shelf life to
          // suggest.
          expiration_date: suggestExpiry && !isEssential
            ? estimateExpiryDate(cleanName, category, location, expiryAdjustment)
            : null,
          isEssential,
          // Resolve through the one function the Home page uses to render the
          // fridge card, so the icon the user confirms here is the icon the
          // product keeps — and never falls back to a raw system glyph the
          // Home page would then re-resolve to something else.
          emoji: resolveProductEmoji(cleanName, item.aisle_category || category),
        };
      });
    

    setEditableItems(itemsToEdit);
    setRemovedExpiryIds(new Set());
    setShowAddToInventoryModal(true);
  };

  const updateEditableItem = (id: string, field: keyof EditableInventoryItem, value: any) => {
    setEditableItems(prev => 
      prev.map(item => 
        item.id === id ? { ...item, [field]: value } : item
      )
    );
  };

  const removeEditableItem = (id: string) => {
    setEditableItems(prev => prev.filter(item => item.id !== id));
    if (editableItems.length <= 1) {
      setShowAddToInventoryModal(false);
    }
  };

  /** The date the review row's badge shows, e.g. "29 Aug". */
  const formatExpiryBadgeDate = (date: string | null): string | null => {
    if (!date) return null;
    const parsed = new Date(date);
    const monthIndex = parsed.getMonth();
    return `${parsed.getDate()} ${t(`common.months.${monthIndex}`, MONTHS_SHORT[monthIndex])}`;
  };

  /** Open the day/month picker on the row's current date (or a week out). */
  const openExpiryPickerForItem = (item: EditableInventoryItem) => {
    const start = item.expiration_date ? new Date(item.expiration_date) : null;
    if (start) {
      setSelectedDay(start.getDate());
      setSelectedMonth(start.getMonth());
    } else {
      const defaultDate = new Date();
      defaultDate.setDate(defaultDate.getDate() + 7);
      setSelectedDay(defaultDate.getDate());
      setSelectedMonth(defaultDate.getMonth());
    }
    setShowDatePickerForItem(item.id);
    // Scroll to selected values after modal opens
    setTimeout(() => {
      const dayIndex = start ? start.getDate() - 1 : new Date().getDate() + 6;
      const monthIndex = start ? start.getMonth() : new Date().getMonth();
      dayScrollRef.current?.scrollTo({ y: dayIndex * PICKER_ITEM_HEIGHT, animated: false });
      monthScrollRef.current?.scrollTo({ y: monthIndex * PICKER_ITEM_HEIGHT, animated: false });
    }, 100);
  };

  /**
   * Drop the suggested expiry for this one product. Marking it removed is what
   * stops the save path from quietly estimating a new date for it.
   */
  const removeExpiryForEditableItem = (id: string) => {
    updateEditableItem(id, 'expiration_date', null);
    setRemovedExpiryIds(prev => markExpiryRemoved(prev, id));
  };

  /**
   * The row being edited, in the shape the shared editor takes. The editor is
   * the shopping flow's own `AddToFridgeItemEditorModal`, which is where the
   * quantity, unit, all four storage locations and the expiry now live.
   */
  const editingInventoryItem: FridgeItem | null = React.useMemo(() => {
    const item = editableItems.find((candidate) => candidate.id === editingInventoryItemId);
    if (!item) return null;
    return {
      id: item.id,
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      location: item.location,
      category: item.category,
      expirationDate: item.expiration_date,
      originalShoppingItemId: item.id,
      emoji: item.emoji,
    };
  }, [editableItems, editingInventoryItemId]);

  const saveEditedInventoryItem = (edited: FridgeItem) => {
    setEditableItems(prev => prev.map(item => (
      item.id === edited.id
        ? {
            ...item,
            name: edited.name,
            quantity: clampItemQuantity(edited.quantity),
            unit: edited.unit,
            location: edited.location,
            locationEdited: item.locationEdited || edited.location !== item.location,
            category: edited.category,
            expiration_date: edited.expirationDate,
            emoji: edited.emoji,
          }
        : item
    )));
    // Setting a date again through the editor un-removes the expiry.
    setRemovedExpiryIds(prev => (
      edited.expirationDate
        ? unmarkExpiryRemoved(prev, edited.id)
        : markExpiryRemoved(prev, edited.id)
    ));
    setEditingInventoryItemId(null);
  };

  const confirmAddToInventory = async () => {
    const itemsToAdd = [...editableItems];
    setShowAddToInventoryModal(false);
    const toastId = holoToast.loading(t('holoToast.inventory.adding', 'Holo is adding to your fridge'));

    // Process each item independently so one failure never blocks the rest, and
    // any item that lands in the fridge is always removed from the shopping list.
    let successCount = 0;
    let limitError: unknown = null;
    const added: JustAddedItem[] = [];
    // Family members' rows are removed together at the end so each member gets a
    // single notification for the whole basket instead of one per product.
    const familyIdsToRemove: string[] = [];
    for (const item of itemsToAdd) {
      // Essentials skip the fridge entirely and fall straight through to the
      // removal below, so buying nappies never puts a card on a shelf.
      if (!item.isEssential) {
        try {
          const result = await addInventoryItem({
            name: item.name,
            category: item.category,
            location: item.location,
            quantity: item.quantity,
            unit: item.unit,
            is_open: false,
            expiration_date: item.expiration_date,
            price_per_unit: null,
            emoji: item.emoji,
          }, {
            skipExpiryEstimate: shouldSkipExpiryEstimate(removedExpiryIds, item.id, item.expiration_date),
            locationSource: item.locationEdited ? 'user' : 'auto',
          });
          if (result?.justAdded) added.push(result.justAdded);
        } catch (error) {
          if (isInventoryLimitError(error)) {
            limitError = error;
            break; // Plan limit reached — stop and prompt to upgrade
          }
          console.error('Failed to add item to fridge:', item.name, error);
          continue; // Don't remove from shopping list if it wasn't added
        }
      }

      // Added to fridge -> remove from shopping list (own list or family member's list)
      if (item.id.startsWith('family_')) {
        familyIdsToRemove.push(item.id.replace('family_', ''));
      } else {
        try {
          await deleteItem(item.id);
        } catch (error) {
          console.error('Failed to remove item from shopping list:', item.name, error);
        }
      }
      successCount++;
    }

    if (familyIdsToRemove.length > 0) {
      const res = await deleteFamilyShoppingItems(familyIdsToRemove);
      if (res.failed || res.deniedIds.length > 0) {
        console.error('Failed to remove family items from shopping list:', res);
      }
    }

    setSelectedForInventory(new Set());
    setEditableItems([]);

    if (limitError) {
      handleInventoryLimit(limitError, { toastId });
      return;
    }

    if (added.length > 0) {
      // Dismiss the loading toast and let the premium confirmation card confirm
      // exactly where each product landed (with View / Undo, or a grouped Review).
      holoToast.hide(toastId);
      useJustAddedStore.getState().confirm(added);
    } else if (successCount > 0) {
      // Essentials only: nothing landed on a shelf, so there is no card to show
      // — just confirm the rows left the list.
      holoToast.success(
        t('shoppingList.essentialsCleared', {
          count: successCount,
          defaultValue: '{{count}} items removed from your list',
        }),
        { id: toastId, title: t('holoToast.title.success', 'All set!') },
      );
    } else {
      holoToast.error(
        t('holoToast.inventory.failed', "Holo couldn't add to your fridge"),
        { id: toastId, title: t('holoToast.title.error', 'Oops') },
      );
    }
  };

  const handleAddSuggestion = async (suggestionIndex: number) => {
    try {
      const suggestionItem = suggestionItems[suggestionIndex];
      if (!suggestionItem) {
        holoAlert(t('shopping.alerts.loginRequiredTitle'), t('shopping.alerts.invalidSuggestion'));
        return;
      }
      
      let listId = currentListId;
      if (!listId) {
        const userId = user?.id;
        listId = await createList(t('alerts.myShoppingList', 'Shopping List'), userId);
        if (listId) {
          setCurrentList(listId);
        }
      }

      if (!listId) {
        holoAlert(t('shopping.alerts.loginRequiredTitle'), t('shopping.alerts.createListFailed'));
        return;
      }

      // Determine what to add based on suggestion type
      let productKey: string;
      let shoppingCategory: string;
      
      if (suggestionItem.type === 'expiring' && suggestionItem.companionKey) {
        // For expiring items, add the companion product
        productKey = suggestionItem.companionKey;
        // Determine category for companion product
        const companionLower = productKey.toLowerCase();
        if (companionLower === 'pasta' || companionLower === 'rice') {
          shoppingCategory = INVENTORY_CATEGORIES.GRAINS_PASTA;
        } else if (companionLower === 'butter' || companionLower === 'milk' || companionLower === 'cheese' || companionLower === 'cereal') {
          shoppingCategory = INVENTORY_CATEGORIES.DAIRY_EGGS;
        } else if (companionLower === 'bread' || companionLower === 'crackers') {
          shoppingCategory = INVENTORY_CATEGORIES.GRAINS_BAKERY;
        } else {
          shoppingCategory = INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
        }
      } else {
        // For low stock items, add the product itself
        productKey = suggestionItem.productKey;
        // First try to detect category from productKey (more accurate than stored inventory category)
        const detectedCategory = PRODUCT_TO_CATEGORY_MAP[productKey.toLowerCase()];
        if (detectedCategory) {
          shoppingCategory = detectedCategory;
        } else {
          // Fallback to mapping from inventory category
          shoppingCategory = mapCategoryToShoppingCategory(suggestionItem.category, 'fridge');
        }
      }
      
      // Get translated product name
      const itemName = getTranslatedProductName(productKey);
      
      await addShoppingItem(listId, {
        name: itemName,
        quantity: 1,
        unit: 'pieces',
        aisle_category: shoppingCategory as any,
        is_checked: false,
      });

      // Refresh the list to show new item
      await fetchListItems(listId);

      holoAlert(
        t('shopping.alerts.addSuggestionSuccess', { item: itemName }) || `Added ${itemName} to your shopping list`
      );
    } catch (error) {
      if (handleShoppingLimit(error, SHOPPING_LIMIT_RETURN)) return;
      console.error('Error adding suggestion:', error);
      holoAlert(t('alerts.error', 'Error'), t('shopping.alerts.addSuggestionFailed') || 'Failed to add item to shopping list');
    }
  };

  const toggleAisleCollapse = (aisleKey: string) => {
    setCollapsedAisles(prev => {
      const next = new Set(prev);
      if (next.has(aisleKey)) next.delete(aisleKey);
      else next.add(aisleKey);
      return next;
    });
  };

  const handleInlineEditStart = (itemId: string, currentQty: number) => {
    setInlineEditId(itemId);
    // Start empty so the old amount clears automatically; it stays visible as a placeholder.
    setInlineEditQty('');
    setInlineEditPrevQty(String(currentQty));
  };

  // Writes one line's quantity. The typed edit and the redesign's +/− both land here.
  const applyItemQuantity = async (itemId: string, parsed: number) => {
    // Family members' items use synthetic `family_<uuid>` ids and live in the
    // family store, not in the user's own lists. Update them separately.
    if (itemId.startsWith('family_')) {
      const realId = itemId.replace('family_', '');
      const familyItem = familyShoppingItems.find(i => i.id === realId);
      if (familyItem && parsed !== familyItem.quantity) {
        try {
          await updateFamilyShoppingItemQuantity(realId, parsed);
        } catch (e) {
          console.error('Failed to update family item quantity:', e);
        }
      }
      return;
    }
    const list = lists.find(l => l.items?.some(i => i.id === itemId));
    if (list) {
      const item = list.items?.find(i => i.id === itemId);
      if (item && parsed !== item.quantity) {
        try {
          const { supabase: supa } = await import('@/services/supabase');
          await supa.from('shopping_list_items').update({ quantity: parsed }).eq('id', itemId);
          useShoppingListStore.setState(state => ({
            lists: state.lists.map(l => l.id === list.id
              ? { ...l, items: l.items?.map(i => i.id === itemId ? { ...i, quantity: parsed } : i) }
              : l
            ),
          }));
        } catch (e) {
          console.error('Failed to update quantity:', e);
        }
      }
    }
  };

  const handleInlineEditEnd = async (itemId: string) => {
    const rawQty = parseFloat(inlineEditQty);
    if (Number.isFinite(rawQty)) {
      await applyItemQuantity(itemId, clampItemQuantity(rawQty));
    }
    setInlineEditId(null);
    setInlineEditQty('');
  };

  const handleAddItem = () => {
    navigation.navigate('AddShoppingManualSelect' as never);
  };

  // The Suggestions, Budget and Family chips. Named so the redesign's week card
  // and "…" menu run exactly what the chips run.
  const openSuggestions = () => {
    if (isPremium) {
      setShowNotifModal(true);
    } else {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'shopping.notifications',
        requiredPlan: 'premium',
        returnRoute: 'Main',
        returnParams: { screen: 'ShoppingList' },
      });
    }
  };

  const openBudget = () => {
    if (!isPremium) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'shopping.budget_price_counting',
        requiredPlan: 'premium',
        returnRoute: 'Main',
        returnParams: { screen: 'ShoppingList' },
      });
      return;
    }
    setCustomBudgetAmount(budgetTarget ? String(budgetTarget) : '');
    setShowBudgetModal(true);
  };

  const openVoiceAdd = () => {
    if (!isPremium) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'voice.add_items',
        requiredPlan: 'premium',
        returnRoute: 'Main',
        returnParams: { screen: 'ShoppingList' },
      });
      return;
    }
    (navigation as any).navigate('HoloVoice', { mode: 'shopping' });
  };

  const toggleFamilyList = () => {
    toggleFamilyShoppingItems();
    if (!showFamilyShoppingItems) {
      fetchFamilyShoppingItems();
      fetchFamilyInventory();
    }
  };

  const handleAddBuyAgainItem = async (name: string, category: string) => {
    try {
      let listId = currentListId;
      if (!listId) {
        listId = await createList(t('alerts.myShoppingList', 'Shopping List'), user?.id);
        if (listId) setCurrentList(listId);
      }
      if (!listId) return;
      await addShoppingItem(listId, {
        name,
        quantity: 1,
        unit: 'pieces',
        aisle_category: category,
        is_checked: false,
        source: 'quick_add' as any,
      });
      await fetchListItems(listId);
    } catch (e) {
      if (handleShoppingLimit(e, SHOPPING_LIMIT_RETURN)) return;
      console.error('Failed to add buy again item:', e);
    }
  };

  const handleClearList = () => {
    if (!currentListId) return;
    
    holoAlert(
      t('shoppingList.clearListTitle'),
      t('shoppingList.clearListMessage'),
      [
        { text: t('shoppingList.cancel'), style: 'cancel' },
        {
          text: t('shoppingList.clear'),
          style: 'destructive',
          onPress: async () => {
            try {
              await clearListItems(currentListId);
            } catch (error) {
              console.error('Error clearing list:', error);
              holoAlert(t('alerts.error', 'Error'), t('shoppingList.clearListFailed'));
            }
          },
        },
      ]
    );
  };

  const handleDeleteItem = async (itemId: string, itemName: string) => {
    // A family member's item lives on their list under a synthetic `family_` id,
    // so it is removed through the family store and only when the group's
    // shared-delete permission allows it — the same rule as shared products.
    const isFamilyItem = itemId.startsWith('family_');
    if (isFamilyItem) {
      const familyItem = familyShoppingItems.find((i) => i.id === itemId.replace('family_', ''));
      const { permission } = await ensureCanDeleteProducts([
        { id: itemId, user_id: familyItem?.user_id, family_group_id: familyItem?.family_group_id },
      ]);
      if (!permission.allowed) {
        holoAlert(
          t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
          t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
        );
        return;
      }
    }

    holoAlert(
      t('shoppingList.deleteItemTitle'),
      // Name the product the way the row does, so a member's item added in
      // their language is not quoted back at the user in that language.
      t('shoppingList.deleteItemMessage', { name: translateProductName(itemName) }),
      [
        { text: t('shoppingList.cancel'), style: 'cancel' },
        {
          text: t('shoppingList.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              if (isFamilyItem) {
                await deleteFamilyShoppingItem(itemId.replace('family_', ''));
              } else {
                await deleteItem(itemId);
              }
            } catch (error) {
              console.error('Error deleting item:', error);
              holoAlert(
                t('alerts.error', 'Error'),
                (error as Error)?.message === 'FAMILY_DELETE_FORBIDDEN'
                  ? t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this.")
                  : t('shoppingList.deleteItemFailed'),
              );
            }
          },
        },
      ]
    );
  };

  const handleDeleteSelected = async () => {
    if (selectedForInventory.size === 0) return;

    // Stop before anything is removed when the selection contains a family
    // member's item the group doesn't let this user delete.
    const selectedFamilyItems = [...selectedForInventory]
      .filter((id) => id.startsWith('family_'))
      .map((id) => {
        const familyItem = familyShoppingItems.find((i) => i.id === id.replace('family_', ''));
        return { id, user_id: familyItem?.user_id, family_group_id: familyItem?.family_group_id };
      });
    if (selectedFamilyItems.length > 0) {
      const { permission } = await ensureCanDeleteProducts(selectedFamilyItems);
      if (!permission.allowed) {
        holoAlert(
          t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
          t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
        );
        return;
      }
    }

    holoAlert(
      t('shoppingList.deleteSelected'),
      t('shoppingList.deleteSelectedConfirm', { count: selectedForInventory.size }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              // The family rows go in one request, so each member is told once
              // about everything of theirs that was removed.
              const familyIds = [...selectedForInventory]
                .filter((id) => id.startsWith('family_'))
                .map((id) => id.replace('family_', ''));
              if (familyIds.length > 0) {
                const res = await deleteFamilyShoppingItems(familyIds);
                if (res.failed || res.deniedIds.length > 0) {
                  console.error('Failed to delete selected family items:', res);
                }
              }

              for (const itemId of selectedForInventory) {
                if (itemId.startsWith('family_')) continue;
                try {
                  await deleteItem(itemId);
                } catch (err) {
                  console.error('Failed to delete selected item:', itemId, err);
                }
              }
              setSelectedForInventory(new Set());
            } catch (error) {
              console.error('Error deleting items:', error);
              holoAlert(t('alerts.error', 'Error'), t('shoppingList.deleteItemFailed'));
            }
          },
        },
      ]
    );
  };

  const handleAISuggestionMode = React.useCallback(async (modeId: string) => {
    setShowAISuggestionsModal(false);
    setAiSuggestionsLoading(true);

    try {
      const token = session?.access_token;
      const response = await apiClient.post<{
        mode: string;
        summary: string;
        items: Array<{
          name: string;
          quantity: number;
          unit: string;
          category: string;
          action: 'keep' | 'add' | 'remove' | 'replace';
          replaces?: string;
          reason?: string;
        }>;
        estimatedSavings?: string;
        modelUsed: string;
        processingTimeMs: number;
      }>('/api/shopping-list/ai-suggestions', {
        mode: modeId,
        currentItems: shoppingItems.map(i => ({
          name: i.name,
          quantity: i.quantity,
          unit: i.unit,
          category: i.aisle_category,
        })),
        budget: budgetTarget,
        currency: userCurrencyCode,
        language: i18n.language || 'en',
      }, token || undefined, 45000);

      if (response.success && response.data) {
        setAiResultData({
          mode: response.data.mode,
          summary: response.data.summary,
          items: response.data.items,
          estimatedSavings: response.data.estimatedSavings,
        });
        setShowAIResultModal(true);
      } else {
        holoAlert(
          t('alerts.error', 'Error'),
          response.message || t('shopping.aiSuggestions.errorGeneric', 'Failed to generate suggestions. Please try again.')
        );
      }
    } catch (error) {
      console.error('[ShoppingList] AI Suggestions error:', error);
      holoAlert(
        t('alerts.error', 'Error'),
        t('shopping.aiSuggestions.errorGeneric', 'Failed to generate suggestions. Please try again.')
      );
    } finally {
      setAiSuggestionsLoading(false);
    }
  }, [shoppingItems, budgetTarget, userCurrencyCode, i18n.language, session, t]);

  const handleApplyAIResult = React.useCallback(async (mode: 'replace' | 'merge') => {
    if (!aiResultData || !currentListId) return;

    const itemsToApply = aiResultData.items.filter(i => i.action !== 'remove');

    // Delete an existing shopping item regardless of whether it belongs to the
    // user's own list or to a family member's list (family items are shown with
    // a `family_`-prefixed synthetic id). Without this branch, deleteItem() would
    // throw "List not found" for family items and abort the whole apply.
    const deleteExistingItem = async (item: ShoppingListItem) => {
      if (item.id.startsWith('family_')) {
        try {
          await deleteFamilyShoppingItem(item.id.replace('family_', ''));
        } catch (err) {
          // A member the group doesn't let delete other people's items must
          // still get the rest of the proposal applied.
          if ((err as Error)?.message !== 'FAMILY_DELETE_FORBIDDEN') throw err;
          console.warn('[ShoppingList] Kept family item — no delete permission:', item.name);
        }
      } else {
        await deleteItem(item.id);
      }
    };

    try {
      if (mode === 'replace') {
        // When family items are being shown they are part of the list the AI
        // optimized, so replacing must also remove them from the family members'
        // lists to avoid leftover duplicates after the own list is rebuilt.
        // One request for all of them, so each member gets a single notification.
        const familyIdsToClear = shoppingItems
          .filter(si => si.id.startsWith('family_'))
          .map(si => si.id.replace('family_', ''));
        if (familyIdsToClear.length > 0) {
          const res = await deleteFamilyShoppingItems(familyIdsToClear);
          if (res.failed || res.deniedIds.length > 0) {
            console.error('[ShoppingList] Failed to clear family items during replace:', res);
          }
        }

        await clearListItems(currentListId);
        for (const item of itemsToApply) {
          if (shoppingV2) markHolo([item.name]);
          await addShoppingItem(currentListId, {
            name: item.name,
            quantity: item.quantity,
            unit: item.unit,
            aisle_category: item.category,
            is_checked: false,
            source: 'quick_add',
          });
        }
      } else {
        for (const item of aiResultData.items) {
          if (item.action === 'add') {
            await addShoppingItem(currentListId, {
              name: item.name,
              quantity: item.quantity,
              unit: item.unit,
              aisle_category: item.category,
              is_checked: false,
              source: 'quick_add',
            });
          } else if (item.action === 'replace' && item.replaces) {
            const existingItem = shoppingItems.find(
              si => si.name.toLowerCase().trim() === item.replaces!.toLowerCase().trim()
            );
            if (existingItem) {
              await deleteExistingItem(existingItem);
            }
            await addShoppingItem(currentListId, {
              name: item.name,
              quantity: item.quantity,
              unit: item.unit,
              aisle_category: item.category,
              is_checked: false,
              source: 'quick_add',
            });
          } else if (item.action === 'remove') {
            const existingItem = shoppingItems.find(
              si => si.name.toLowerCase().trim() === item.name.toLowerCase().trim()
            );
            if (existingItem) {
              await deleteExistingItem(existingItem);
            }
          }
        }
      }

      setShowAIResultModal(false);
      setAiResultData(null);

      if (currentListId) {
        await fetchListItems(currentListId);
      }
      // Keep the family view in sync after mutations so removed/replaced family
      // items don't linger in the merged list.
      if (showFamilyShoppingItems) {
        try {
          await fetchFamilyShoppingItems();
        } catch (err) {
          console.error('[ShoppingList] Failed to refresh family items after apply:', err);
        }
      }
    } catch (error) {
      if (isShoppingLimitError(error)) {
        setShowAIResultModal(false);
        handleShoppingLimit(error, SHOPPING_LIMIT_RETURN);
        return;
      }
      console.error('[ShoppingList] Apply AI result error:', error);
      holoAlert(
        t('alerts.error', 'Error'),
        t('shopping.aiSuggestions.applyError', 'Failed to apply changes. Please try again.')
      );
    }
  }, [aiResultData, currentListId, shoppingItems, clearListItems, addShoppingItem, deleteItem, deleteFamilyShoppingItem, deleteFamilyShoppingItems, fetchListItems, showFamilyShoppingItems, fetchFamilyShoppingItems, t, shoppingV2, markHolo, handleShoppingLimit]);

  const handleBudgetSet = React.useCallback(async (value: number) => {
    setPendingBudgetValue(value);
    setBudgetTarget(value);
    setShowBudgetModal(false);

    // Setting a budget is itself a request for the comparison, so it may spend
    // the estimate the comparison needs.
    const result = estimateResult ?? await runEstimate();
    if (!result) return;

    const estimatedTotal = fromMinor(result.totalMinor, result.currency);
    if (estimatedTotal > value) {
      setTimeout(() => setShowBudgetResultModal(true), 300);
    }
  }, [estimateResult, runEstimate]);

  const getAIModeLabel = React.useCallback((modeId: string): string => {
    const goal = AI_SHOPPING_GOALS.find(g => g.id === modeId);
    if (!goal) return modeId;
    return t(`shopping.aiSuggestions.goals.${goal.id}.title`) || goal.title;
  }, [t]);

  // Current shopping list snapshot for the Holo shopping chat attachment.
  const chatShoppingItems = React.useMemo<ShoppingChatListItem[]>(() => {
    return shoppingItems.map(i => ({
      name: i.name,
      displayName: translateProductName(i.name),
      quantity: i.quantity,
      unit: i.unit,
      quantityText: i.unit && i.unit !== 'pieces' && i.unit !== 'pcs'
        ? `${i.quantity} ${translateUnit ? translateUnit(i.unit) : i.unit}`
        : `× ${i.quantity}`,
      category: i.aisle_category,
    }));
  }, [shoppingItems, translateProductName, translateUnit]);

  // Applies a proposal the user confirmed in the Holo shopping chat ("Apply to
  // my list"). Merge semantics: adds new items, swaps replacements, removes
  // removals, keeps the rest. The card the user confirmed is the contract, so
  // the list ends up holding exactly one row per product it showed.
  const handleApplyChatProposal = React.useCallback(async (proposalItems: ShoppingProposalItem[]) => {
    let listId = currentListId;
    if (!listId) {
      listId = await createList(t('alerts.myShoppingList', 'Shopping List'), user?.id);
    }
    if (!listId) throw new Error('No shopping list');

    // `shoppingItems` is the snapshot the proposal was built from and only
    // refreshes once the whole proposal is applied, so a row two proposal items
    // both point at would be deleted twice and abort the rest of the apply.
    const deletedIds = new Set<string>();

    // Family items are shown with a `family_`-prefixed synthetic id and must be
    // deleted through the family store (same branch as handleApplyAIResult).
    const deleteExistingItem = async (item: ShoppingListItem) => {
      if (deletedIds.has(item.id)) return;
      deletedIds.add(item.id);
      if (item.id.startsWith('family_')) {
        try {
          await deleteFamilyShoppingItem(item.id.replace('family_', ''));
        } catch (err) {
          // Same as handleApplyAIResult: a denied family delete skips that row
          // instead of aborting the proposal.
          if ((err as Error)?.message !== 'FAMILY_DELETE_FORBIDDEN') throw err;
          console.warn('[ShoppingList] Kept family item — no delete permission:', item.name);
        }
      } else {
        await deleteItem(item.id);
      }
    };

    // Holo writes item names in the user's language while the list keeps the
    // spelling each row was saved with, so comparing the two strings literally
    // left removals unapplied and put a second row next to the item that was
    // meant to be swapped. Match the product itself, the way the list already
    // does everywhere else it has to recognize a name across languages.
    const findExistingItem = (name: string): ShoppingListItem | undefined =>
      shoppingItems.find(si => !deletedIds.has(si.id) && matchesAcrossLanguages(si.name, name));

    // `shoppingItems` is the snapshot the proposal was built from, so a row this
    // same run has already added is invisible to `findExistingItem` — a proposal
    // that names one product twice (Holo does emit those) added it twice. The
    // names added here are remembered so the second mention is recognised as the
    // product already being on the list.
    const addedNames: string[] = [];
    const alreadyAddedInThisRun = (name: string): boolean =>
      addedNames.some(added => matchesAcrossLanguages(added, name));


    for (const item of proposalItems) {
      if (item.action === 'add' || item.action === 'replace') {

        // A proposal is the list the user confirmed, so the item being replaced
        // — and any row already holding that product — gives way to it instead
        // of surviving alongside it with the old quantity. Done before the
        // duplicate check below, so a repeated entry still retires its own row.
        const replaced = item.replaces ? findExistingItem(item.replaces) : undefined;
        if (replaced) {
          await deleteExistingItem(replaced);
        }

        // The same product named twice in one proposal is one product, not two.
        if (alreadyAddedInThisRun(item.name)) continue;

        const sameProduct = findExistingItem(item.name);
        if (sameProduct) {
          await deleteExistingItem(sameProduct);
        }
        addedNames.push(item.name);
        if (shoppingV2) markHolo([item.name]);
        try {
          await addShoppingItem(listId, {
            name: item.name,
            quantity: item.quantity,
            unit: item.unit,
            aisle_category: item.category,
            is_checked: false,
            source: 'quick_add',
          });
        } catch (error) {
          if (!isShoppingLimitError(error)) throw error;
          setShowAISuggestionsModal(false);
          handleShoppingLimit(error, SHOPPING_LIMIT_RETURN);
          return;
        }
      } else if (item.action === 'remove') {
        const existingItem = findExistingItem(item.name);
        if (existingItem) {
          await deleteExistingItem(existingItem);
        }
      }
    }

    // A proposal that marks anything "keep" is describing the whole resulting
    // list rather than a set of edits: restating an item the user already has
    // only makes sense when the list is being replaced wholesale. The items the
    // model left out are removals it expressed by omission, so they go too —
    // without this an "optimize down to the essentials" answer applied nothing,
    // because every surviving item came back as "keep" and the dropped one was
    // simply absent. With no "keep" anywhere the proposal is a plain diff and
    // nothing outside it is touched, which is what keeps "add milk" — a single
    // "add" item — from clearing the rest of the list.
    const isCompleteList = proposalItems.some(item => item.action === 'keep');
    if (isCompleteList) {
      const survivingNames = proposalItems
        .filter(item => item.action !== 'remove')
        .map(item => item.name);
      for (const existing of shoppingItems) {
        // A family row belongs to somebody else's list. An explicit "remove" or
        // "replace" above still applies to it, but an omission must not.
        if (existing.id.startsWith('family_')) continue;
        if (survivingNames.some(name => matchesAcrossLanguages(existing.name, name))) continue;
        await deleteExistingItem(existing);
      }
    }

    await fetchListItems(listId);


    // Keep the family view in sync after mutations so removed/replaced family
    // items don't linger in the merged list.
    if (showFamilyShoppingItems) {
      try {
        await fetchFamilyShoppingItems();
      } catch (err) {
        console.error('[ShoppingList] Failed to refresh family items after chat apply:', err);
      }
    }
  }, [currentListId, createList, user?.id, shoppingItems, addShoppingItem, deleteItem, deleteFamilyShoppingItem, fetchListItems, showFamilyShoppingItems, fetchFamilyShoppingItems, t, shoppingV2, markHolo, handleShoppingLimit]);

  // ── Shopping List redesign (shopping_v2; references docs/screens/redesign/shopping/01, 02, 07, 08) ──
  // Layout only: every control below calls a handler defined above. The
  // "from Add item" route keeps the v1 layout.
  const redesign = shoppingV2 && !isFromAddItem;
  const isFocused = useIsFocused();
  const [editMode, setEditMode] = React.useState(false);

  // Live family list (14 Dec 2026, Mariia): while the list is on screen and the
  // app is in front, a family's list refreshes every 15 s, so "we're out of
  // milk" reaches whoever is in the shop. Polling, not a realtime channel: no
  // schema change. Paused while editing, so a row never resets under a finger.
  const inFamily = myGroups.length > 0;
  React.useEffect(() => {
    if (!isFocused || !inFamily || !user || editMode) return;
    let active = AppState.currentState === 'active';
    const tick = () => {
      if (!active) return;
      void fetchFamilyShoppingItems().catch(() => undefined);
      if (currentListId) void fetchListItems(currentListId).catch(() => undefined);
    };
    const sub = AppState.addEventListener('change', (state) => {
      active = state === 'active';
      if (active) tick();
    });
    const id = setInterval(tick, FAMILY_LIVE_MS);
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [isFocused, inFamily, user, editMode, currentListId, fetchFamilyShoppingItems, fetchListItems]);
  const [plainList, setPlainList] = React.useState(false);
  const [showListFilters, setShowListFilters] = React.useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = React.useState(false);
  const [bubblesOpen, setBubblesOpen] = React.useState(false);
  const showStartBlock = redesign && (viewMode === 'list' || viewMode === 'recipe') && shoppingItems.length > 0 && !editMode;
  useTourRecheck('shopping', `${viewMode}|${showStartBlock}|${showStartBlock && selectedForInventory.size > 0}`);
  const [bubbleAnchor, setBubbleAnchor] = React.useState<LayoutRectangle | null>(null);
  const [dailyBubbleId, setDailyBubbleId] = React.useState<string | null>(null);
  const [budgetSheet, setBudgetSheet] = React.useState<
    { status: 'loading' } | { status: 'ready'; preview: BudgetPreview } | { status: 'error'; reason: string } | null
  >(null);
  const [headerHeight, setHeaderHeight] = React.useState(0);
  const [scrolled, setScrolled] = React.useState(false);
  const holoButtonRef = React.useRef<View>(null);
  const { state: bubbleState, loaded: bubbleStateLoaded, update: updateBubbleState } = useHoloBubbleState(user?.id ?? null);
  const currentMealPlan = useMealPlanStore((s) => s.currentPlan);

  // ── Buy again (references shopping/buyagain-03/04/05, 00-new-buyagain) ──
  const buyAgainOn = redesign && viewMode === 'buyAgain';
  const [buyAgainSheetKey, setBuyAgainSheetKey] = React.useState<string | null>(null);
  const [tripExpanded, setTripExpanded] = React.useState(true);
  const [tripChoosing, setTripChoosing] = React.useState(false);
  const [tripSelected, setTripSelected] = React.useState<string[]>([]);
  const [tripShowAll, setTripShowAll] = React.useState(false);
  const [showEarlierShops, setShowEarlierShops] = React.useState(false);
  const [buyAgainToast, setBuyAgainToast] = React.useState<{ id: number; text: string; undo: () => void } | null>(null);

  // Tab screens never unmount: nothing floats over another tab.
  React.useEffect(() => {
    if (!isFocused) {
      setBubblesOpen(false);
      setMoreMenuOpen(false);
      setDailyBubbleId(null);
      setBuyAgainSheetKey(null);
      setBuyAgainToast(null);
    }
  }, [isFocused]);

  React.useEffect(() => {
    if (!buyAgainOn) {
      setBuyAgainSheetKey(null);
      setBuyAgainToast(null);
      setTripChoosing(false);
      setTripSelected([]);
    }
  }, [buyAgainOn]);

  React.useEffect(() => {
    if (!buyAgainToast || !isFocused) return;
    const timer = setTimeout(() => setBuyAgainToast(null), BUY_AGAIN_TOAST_MS);
    return () => clearTimeout(timer);
  }, [buyAgainToast, isFocused]);

  // ── In-store mode (reference shopping/03-in-store) ──
  const inStoreOn = redesign && viewMode === 'store';
  const scrollYAnim = React.useRef(new Animated.Value(0)).current;
  const [storeAisleKey, setStoreAisleKey] = React.useState<string | null>(null);
  const [storeSkipped, setStoreSkipped] = React.useState<string[]>([]);
  const [storeNotFound, setStoreNotFound] = React.useState<string[]>([]);
  const [storePicking, setStorePicking] = React.useState(false);
  // Every aisle on one screen (default) or one aisle at a time (03); kept between shops.
  const [storeLayout, setStoreLayout] = React.useState<'one' | 'all'>('all');
  // The line whose Not found card (06b) is open, and the table rules it draws from.
  const [storeSuggestId, setStoreSuggestId] = React.useState<string | null>(null);
  const [storeSwapRules, setStoreSwapRules] = React.useState<SwapRule[]>([]);
  const [lastTrip, setLastTrip] = React.useState<TripSummary | null>(null);
  const challengeState = useShoppingChallenges((s) => s.state);
  // Buy less (14 Dec 2026): what each usual was thrown away, and the smaller amounts the user chose.
  const buyLessSizes = useBuyLessStore((s) => s.sizes);
  const buyLessDismissed = useBuyLessStore((s) => s.dismissed);
  React.useEffect(() => {
    if (isFocused && viewMode === 'buyAgain') void useShoppingChallenges.getState().load();
  }, [isFocused, viewMode]);

  React.useEffect(() => {
    if (!inStoreOn) {
      setStoreAisleKey(null);
      setStoreSkipped([]);
      setStoreNotFound([]);
      setStorePicking(false);
      setStoreSuggestId(null);
      return;
    }
    // Store mode shares the list's scroll view; start it from the first aisle, not where the list was left.
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    let alive = true;
    fetchSwapRules()
      .then((rules) => {
        if (alive) setStoreSwapRules(rules);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [inStoreOn]);

  // 03 is full screen: the tab bar steps aside while shopping.
  React.useEffect(() => {
    navigation.setOptions({ tabBarStyle: inStoreOn ? { display: 'none' } : undefined } as any);
  }, [navigation, inStoreOn]);

  const inCart = (item: ShoppingListItem) => item.is_checked || checkedItems.has(item.id) || selectedForInventory.has(item.id);

  const storeAisles = React.useMemo(() => {
    if (!inStoreOn) return [];
    return categoryGroups
      .map((group) => ({ ...group, items: itemsByAisle.get(group.key) ?? NO_SHOPPING_ITEMS }))
      .filter((group) => group.items.length > 0);
  }, [inStoreOn, categoryGroups, itemsByAisle]);

  const storeAisleStates = React.useMemo(
    () => storeAisles.map((a) => ({
      key: a.key,
      remaining: a.items.filter((i) => !(i.is_checked || checkedItems.has(i.id) || selectedForInventory.has(i.id)) && !storeNotFound.includes(i.id)).length,
    })),
    [storeAisles, checkedItems, selectedForInventory, storeNotFound],
  );
  const pinnedAisle = storeAisleKey && storeAisles.some((a) => a.key === storeAisleKey) ? storeAisleKey : null;
  const currentAisleKey = pinnedAisle ?? pickAisle(storeAisleStates, storeSkipped) ?? storeAisles[storeAisles.length - 1]?.key ?? null;
  const currentAisleIndex = storeAisles.findIndex((a) => a.key === currentAisleKey);
  const currentAisle = currentAisleIndex >= 0 ? storeAisles[currentAisleIndex] : null;
  const followingAisleKey = currentAisleKey ? nextAisle(storeAisleStates, storeSkipped, currentAisleKey) : null;
  const followingAisle = storeAisles.find((a) => a.key === followingAisleKey) ?? null;
  const currentRemaining = storeAisleStates.find((a) => a.key === currentAisleKey)?.remaining ?? 0;

  // Pin the aisle on screen so ticking its last line does not yank it away mid-tap.
  React.useEffect(() => {
    if (inStoreOn && !pinnedAisle && currentAisleKey) setStoreAisleKey(currentAisleKey);
  }, [inStoreOn, pinnedAisle, currentAisleKey]);

  // Aisle done: move on after a beat, so the last tick is still visible.
  React.useEffect(() => {
    if (!inStoreOn || !isFocused || storeLayout !== 'one' || storePicking || storeSuggestId || currentRemaining > 0 || !followingAisleKey) return;
    const timer = setTimeout(() => setStoreAisleKey(followingAisleKey), STORE_AISLE_ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [inStoreOn, isFocused, storeLayout, storePicking, storeSuggestId, currentRemaining, followingAisleKey]);

  const onSkipAisle = () => {
    if (!currentAisleKey || !followingAisleKey) return;
    setStoreSkipped((prev) => skipAisle(prev, currentAisleKey));
    setStoreAisleKey(followingAisleKey);
  };

  // Tapping a row while picking marks it Not found and opens Holo's replacements
  // under it; tapping an already marked row takes the mark off again.
  const onStorePick = (id: string) => {
    const wasMarked = storeNotFound.includes(id);
    setStoreNotFound((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setSelectedForInventory((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setStorePicking(false);
    // Family lines are not this user's to swap; they only get the mark.
    setStoreSuggestId(wasMarked || id.startsWith('family_') ? null : id);
  };

  const storeSuggestItem = storeSuggestId ? shoppingItems.find((i) => i.id === storeSuggestId) ?? null : null;
  const storeSuggestOptions = React.useMemo(
    () => (storeSuggestItem ? notFoundOptions(storeSuggestItem.name, storeSwapRules, inventoryItems) : []),
    [storeSuggestItem, storeSwapRules, inventoryItems],
  );

  /** Use: a store option replaces the line (same unit and aisle, quantity × ratio); a fridge option drops it, it is already home. */
  const onStoreUseSwap = async (key: string) => {
    const line = storeSuggestItem;
    const opt = storeSuggestOptions.find((o) => o.key === key);
    if (!line || !opt || !currentListId) return;
    setStoreSuggestId(null);
    setStoreNotFound((prev) => prev.filter((x) => x !== line.id));
    try {
      await deleteItem(line.id);
      if (opt.source === 'store') {
        markHolo([opt.name]);
        await addShoppingItem(currentListId, { name: opt.name, quantity: replacementQuantity(line.quantity, line.unit, opt.ratio), unit: line.unit, aisle_category: line.aisle_category, is_checked: false, source: 'quick_add' });
      }
      await fetchListItems(currentListId);
    } catch (error) {
      if (handleShoppingLimit(error, SHOPPING_LIMIT_RETURN)) return;
      holoToast.error(t('shoppingV3.store.swapFailed'));
    }
  };

  const onStoreDone = () => {
    // S4: keep what this trip came to for the summary card back on the list.
    const bought = shoppingItems.filter(inCart);
    setLastTrip(
      tripSummary({
        total: shoppingItems.length,
        bought: bought.length,
        notFound: storeNotFound.length,
        spentMinor: isPremium && showEstimatedPrices ? bought.reduce((sum, i) => sum + storeLineMinor(i), 0) : null,
      }),
    );
    if (selectedForInventory.size > 0) handleOpenAddToInventory();
    else setViewMode('list');
  };

  const storeLineMinor = (item: ShoppingListItem): number => {
    const server = estimateResult?.currency === userCurrencyCode ? estimateResult.lines?.find((l) => l.name === item.name) : undefined;
    if (server) return server.lineTotalMinor;
    const converted = convertPrice(estimateTotalPriceUSDForCountry([item], userCountryCode), userCurrencyCode);
    return Math.round(converted * (userCurrencyCode === 'RUB' ? 1 : 100));
  };

  const storeQuantityLabel = (item: ShoppingListItem): string =>
    item.original_quantity != null && item.original_unit
      ? formatWithUnit(item.original_quantity, item.original_unit)
      : formatWithUnit(normalizeToShoppingPieces(item.quantity, item.unit), 'pcs');

  const renderInStoreV3 = () => {
    if (shoppingItems.length === 0 || !currentAisle) {
      return (
        <Card style={styles.listCard} padding={spacing.lg}>
          <View style={styles.emptyListContainer}>
            <View style={[styles.emptyIconCircle, { backgroundColor: accentSurface }]}>
              <Ionicons name="storefront-outline" size={32} color={colors.deepTurquoise} />
            </View>
            <Text style={[styles.emptyListTitle, { color: colors.text }]}>{t('shopping.empty.storeTitle') || 'No items for store mode'}</Text>
            <Text style={[styles.emptyListText, { color: colors.textSecondary }]}>{t('shopping.empty.storeSubtitle') || 'Add items to your list first'}</Text>
          </View>
        </Card>
      );
    }
    const done = shoppingItems.filter(inCart).length;
    const total = shoppingItems.length;
    // Every locale writes this as "{{done}} of {{total}}"; `count` only drives plural selection.
    let title = t('shoppingV3.store.inCartTitle', { count: done, done, total });
    let subline: string | null = null;
    if (isPremium && showEstimatedPrices) {
      const estimateMinor =
        estimateResult && estimateResult.currency === userCurrencyCode ? estimateResult.totalMinor : shoppingItems.reduce((sum, i) => sum + storeLineMinor(i), 0);
      const soFarMinor = Math.min(estimateMinor, shoppingItems.filter(inCart).reduce((sum, i) => sum + storeLineMinor(i), 0));
      title = t('shoppingV3.store.soFar', { amount: fmtMinor(soFarMinor) });
      subline = t('shoppingV3.store.left', { left: fmtMinor(estimateMinor - soFarMinor), estimate: fmtMinor(estimateMinor) });
    }
    const withPrices = isPremium && showEstimatedPrices;
    // Replacement price from the same local resolver the list falls back to; fridge options cost nothing.
    const optionPrice = (line: ShoppingListItem, name: string, ratio: number): number => {
      const converted = convertPrice(estimateTotalPriceUSDForCountry([{ name, quantity: replacementQuantity(line.quantity, line.unit, ratio), unit: line.unit }], userCountryCode), userCurrencyCode);
      return Math.round(converted * (userCurrencyCode === 'RUB' ? 1 : 100));
    };
    const suggestFor = (item: ShoppingListItem): InStoreSuggest | null => {
      if (item.id !== storeSuggestId) return null;
      const options = storeSuggestOptions.map((o) => {
        const qty = replacementQuantity(item.quantity, item.unit, o.ratio);
        return {
          key: o.key,
          name: translateProductName(o.name),
          emoji: getProductIcon(o.name, item.aisle_category || ''),
          detail:
            o.source === 'fridge'
              ? t('shoppingV3.store.swapFridge', { qty: o.fridge ? formatWithUnit(o.fridge.quantity, o.fridge.unit) : '' }).trim()
              : qty !== item.quantity
                ? t('shoppingV3.store.swapStoreRatio', { qty: formatWithUnit(qty, item.unit) })
                : t('shoppingV3.store.swapStore'),
          price: withPrices ? fmtMinor(o.source === 'fridge' ? 0 : optionPrice(item, o.name, o.ratio)) : null,
        };
      });
      return {
        holo: <HoloHologram size={28} intensity={0.8} interactive={false} animationState="idle" imageSource={require('@/assets/holo/holo_shopping.png')} />,
        line: options.length ? t('shoppingV3.store.swapLine') : t('shoppingV3.store.swapNone'),
        options,
        useLabel: t('shoppingV3.store.swapUse'),
        keepLabel: t('shoppingV3.store.keepOnList'),
        onUse: onStoreUseSwap,
        onKeep: () => setStoreSuggestId(null),
      };
    };
    const renderAisle = (aisle: (typeof storeAisles)[number], index: number, withNext: boolean) => (
      <InStoreAisle
        key={aisle.key}
        title={aisle.label}
        positionLabel={t('shoppingV3.store.aisleOf', { n: index + 1, total: storeAisles.length })}
        rows={aisle.items.map((item) => ({
          id: item.id,
          name: translateProductName(item.name),
          emoji: getProductIcon(item.name, item.aisle_category || ''),
          quantityLabel: storeQuantityLabel(item),
          inCart: inCart(item),
          notFound: storeNotFound.includes(item.id),
          // S2: Holo already sees it in the fridge.
          note: (() => {
            const home = checkInventoryDuplicate(item.name, inventoryItems);
            return home.hasDuplicate && home.existingQty != null ? t('shoppingV3.store.atHome', { qty: formatWithUnit(home.existingQty, home.existingUnit ?? 'pcs') }) : null;
          })(),
          suggest: suggestFor(item),
        }))}
        onToggle={(id) => {
          setStoreNotFound((prev) => prev.filter((x) => x !== id));
          if (id === storeSuggestId) setStoreSuggestId(null);
          toggleSelectForInventory(id);
        }}
        picking={storePicking}
        pickHint={t('shoppingV3.store.pickHint')}
        onPick={onStorePick}
        notFoundLabel={t('shoppingV3.store.notFoundMark')}
        next={
          withNext && followingAisle
            ? {
                label: t('shoppingV3.store.next', {
                  aisle: followingAisle.label,
                  items: t('shoppingV3.store.items', {
                    count: storeAisleStates.find((a) => a.key === followingAisle.key)?.remaining ?? followingAisle.items.length,
                  }),
                }),
                skipLabel: t('shoppingV3.store.skip'),
                onSkip: onSkipAisle,
              }
            : null
        }
      />
    );
    return (
      <>
        <InStoreProgressCard done={done} total={total} inCartLabel={t('shoppingV3.store.inCart')} title={title} subline={subline} />
        <View style={[styles.v3SegmentedControl, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)' }]} testID="instore-layout">
          {([
            { key: 'all' as const, label: t('shoppingV3.store.allAisles') },
            { key: 'one' as const, label: t('shoppingV3.store.oneAisle') },
          ]).map(({ key, label }) => {
            const active = storeLayout === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => setStoreLayout(key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.v3Segment, active && { backgroundColor: colors.deepTurquoise }]}
                testID={`instore-layout-${key}`}
              >
                <Text style={[styles.v3SegmentText, { color: active ? colors.luxuryBlack : colors.textSecondary }]} numberOfLines={1}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {storeLayout === 'all'
          ? storeAisles.map((aisle, index) => <View key={aisle.key} style={index > 0 ? styles.v3StoreAisleGap : undefined}>{renderAisle(aisle, index, false)}</View>)
          : renderAisle(currentAisle, currentAisleIndex, true)}
      </>
    );
  };

  const buyAgainToday = localDay(new Date());
  const buyAgainPrices = useBuyAgainPrices(lists, userCountryCode, userCurrencyCode, viewMode);
  const usuals = React.useMemo(
    () => (buyAgainOn ? deriveUsuals(lists, buyAgainToday).filter((u) => !notUsualKeys.has(u.key)) : []),
    [buyAgainOn, lists, buyAgainToday, notUsualKeys],
  );
  const usualSections = React.useMemo(() => splitSections(usuals, buyAgainToday), [usuals, buyAgainToday]);
  // "1 of 2 shops" counts every shop, not only the 90 days the usuals look at.
  const shopsSoFar = React.useMemo(() => (buyAgainOn ? shopDays(lists, buyAgainToday, null).length : 0), [buyAgainOn, lists, buyAgainToday]);
  const listNameKeys = React.useMemo(() => new Set(shoppingItems.map((i) => nameKey(i.name))), [shoppingItems]);
  const dateLocale = language === 'ua' ? 'uk' : language === 'en' ? 'en-GB' : language;
  const showBuyAgainPrices = showEstimatedPrices;
  const fmtMinor = (minor: number) => formatMoney({ amount: minor, currency: userCurrencyCode });

  const sizeLabel = (size: UsualSize | null): string | null => {
    if (!size) return null;
    const u = size.unit.toLowerCase().trim();
    const pieces = !u || u === 'pieces' || u === 'piece' || u === 'pcs' || u === 'pc';
    if (pieces) return size.quantity > 1 ? String(size.quantity) : null;
    return formatWithUnit(size.quantity, size.unit);
  };
  /** The usual's amount, or the smaller one the user chose with "Buy less". */
  const usualSize = (u: Usual): UsualSize | null => buyLessSizes[u.key] ?? u.size;
  const usualTitle = (u: Usual) => {
    const size = sizeLabel(usualSize(u));
    return size ? `${translateProductName(u.name)} · ${size}` : translateProductName(u.name);
  };
  const cadenceText = (cadence: number) => {
    const c = cadenceLabel(cadence);
    return 'count' in c ? t(`shoppingV3.buyAgain.cadence.${c.key}`, { count: c.count }) : t(`shoppingV3.buyAgain.cadence.${c.key}`);
  };
  const whenText = (u: Usual, section: BuyAgainSectionKey) => {
    const w = whenLabel(u, section);
    if (w.key === 'on') return t('shoppingV3.buyAgain.when.on', { day: dayToDate(w.day).toLocaleDateString(dateLocale, { weekday: 'short' }) });
    if (w.key === 'inDays') return t('shoppingV3.buyAgain.when.inDays', { count: w.count });
    return t(`shoppingV3.buyAgain.when.${w.key}`);
  };
  const usualPrice = (u: Usual) => buyAgainPrices.priceOf(u.name, usualSize(u));

  type BuyAgainEntry = { name: string; category: string; quantity: number; unit: string; priceMinor: number };
  const usualEntry = (u: Usual): BuyAgainEntry => {
    const size = usualSize(u);
    return { name: u.name, category: u.category, quantity: size?.quantity ?? 1, unit: size?.unit ?? 'pieces', priceMinor: usualPrice(u) };
  };
  // One quiet line on the page at a time (14 Dec 2026, calm pass): the usual thrown away most.
  const buyLessTopKey = React.useMemo(() => {
    let best: { key: string; n: number } | null = null;
    for (const u of usuals) {
      const n = challengeState?.wasteCounts?.[u.key] ?? 0;
      if (!buyLessLine(n, u.size, buyLessSizes[u.key] ?? null, buyLessDismissed[u.key])) continue;
      if (!best || n > best.n) best = { key: u.key, n };
    }
    return best?.key ?? null;
  }, [usuals, challengeState, buyLessSizes, buyLessDismissed]);
  const buyLessTip = (u: Usual) => {
    if (u.key !== buyLessTopKey) return null;
    const thrown = challengeState?.wasteCounts?.[u.key] ?? 0;
    const less = buyLessLine(thrown, u.size, buyLessSizes[u.key] ?? null, buyLessDismissed[u.key]);
    if (!less) return null;
    const amount = sizeLabel(less) ?? formatWithUnit(less.quantity, less.unit);
    return {
      text: t('shoppingV3.buyAgain.less.thrown', { count: thrown }),
      actionLabel: t('shoppingV3.buyAgain.less.action', { amount }),
      onAction: () => {
        useBuyLessStore.getState().setSize(u.key, less);
        trackFeature('buy_less', 'set', { thrown });
        holoToast.success(t('shoppingV3.buyAgain.less.done', { item: translateProductName(u.name), amount }));
      },
      dismissLabel: t('shoppingV3.buyAgain.less.keep'),
      onDismiss: () => {
        useBuyLessStore.getState().dismiss(u.key, thrown);
        trackFeature('buy_less', 'keep', { thrown });
      },
    };
  };

  /** Adds lines the user tapped, then offers Undo for exactly those lines. */
  const addBuyAgainEntries = async (entries: BuyAgainEntry[]) => {
    if (entries.length === 0) return;
    try {
      let listId = currentListId;
      if (!listId) {
        listId = await createList(t('alerts.myShoppingList', 'Shopping List'), user?.id);
        if (listId) setCurrentList(listId);
      }
      if (!listId) return;
      const targetId = listId;
      const idsNow = () => (useShoppingListStore.getState().lists.find((l) => l.id === targetId)?.items ?? []).map((i) => i.id);
      const before = new Set(idsNow());
      for (const e of entries) {
        await addShoppingItem(targetId, { name: e.name, quantity: e.quantity, unit: e.unit, aisle_category: e.category, is_checked: false, source: 'quick_add' as any });
      }
      await fetchListItems(targetId);
      const added = idsNow().filter((id) => !before.has(id));
      const total = entries.reduce((s, e) => s + e.priceMinor, 0);
      const text =
        showBuyAgainPrices && total > 0
          ? t('shoppingV3.buyAgain.toast.addedPrice', { count: entries.length, price: fmtMinor(total) })
          : t('shoppingV3.buyAgain.toast.added', { count: entries.length });
      setBuyAgainToast({
        id: Date.now(),
        text,
        undo: () => {
          setBuyAgainToast(null);
          void (async () => {
            for (const id of added) {
              try {
                await deleteItem(id);
              } catch (e) {
                console.error('Failed to undo buy again item:', e);
              }
            }
            await fetchListItems(targetId);
          })();
        },
      });
    } catch (e) {
      if (handleShoppingLimit(e, SHOPPING_LIMIT_RETURN)) return;
      console.error('Failed to add buy again items:', e);
    }
  };

  const onNotUsual = (u: Usual) => {
    setBuyAgainSheetKey(null);
    markNotUsual(u.name);
    setBuyAgainToast({
      id: Date.now(),
      text: t('shoppingV3.buyAgain.toast.notUsual', { item: translateProductName(u.name) }),
      undo: () => {
        setBuyAgainToast(null);
        unmarkNotUsual(u.name);
      },
    });
  };

  const handleAddWholeTrip = async () => {
    if (!lastCompletedList?.items) return;
    let listId = currentListId;
    if (!listId) {
      listId = await createList(t('alerts.myShoppingList', 'Shopping List'), user?.id);
      if (listId) setCurrentList(listId);
    }
    if (!listId) return;
    try {
      for (const item of lastCompletedList.items) {
        await addShoppingItem(listId, {
          name: item.name,
          quantity: item.original_quantity ?? item.quantity,
          unit: item.original_unit ?? item.unit,
          aisle_category: item.aisle_category,
          is_checked: false,
          source: 'quick_add' as any,
        });
      }
    } catch (error) {
      if (handleShoppingLimit(error, SHOPPING_LIMIT_RETURN)) return;
      throw error;
    }
    await fetchListItems(listId);
    setViewMode('list');
  };

  const tripLines = React.useMemo(() => {
    const seen = new Set<string>();
    return (lastCompletedList?.items ?? []).filter((i) => {
      const k = nameKey(i.name);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [lastCompletedList]);
  const tripEntry = (i: ShoppingListItem): BuyAgainEntry => {
    const size = i.original_unit && Number(i.original_quantity) > 0 ? { quantity: Number(i.original_quantity), unit: i.original_unit } : { quantity: i.quantity || 1, unit: i.unit || 'pieces' };
    return { name: i.name, category: i.aisle_category, quantity: size.quantity, unit: size.unit, priceMinor: buyAgainPrices.priceOf(i.name, size) };
  };

  const onRedesignScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollProps.onScroll(e);
    scrollYAnim.setValue(e.nativeEvent.contentOffset.y);
    const next = e.nativeEvent.contentOffset.y > 4;
    if (next !== scrolled) setScrolled(next);
  };

  // The glass tab bar tints whatever scrolls under it, and a teal bar under it
  // turned the whole bar teal on By recipe. The Start shopping block therefore
  // fades in only as it clears the tab bar: hidden with its top under the bar,
  // fully shown once its bottom is above it.
  const [startBarY, setStartBarY] = React.useState<number | null>(null);
  const [scrollViewportH, setScrollViewportH] = React.useState(0);
  const tabBarTopFromBottom = (Platform.OS === 'android' ? Math.max(insets.bottom, 24) : insets.bottom) + TAB_BAR_HEIGHT - 7;
  const startBarOpacity = React.useMemo(() => {
    if (startBarY == null || scrollViewportH === 0) return 1;
    const hiddenAt = startBarY - (scrollViewportH - tabBarTopFromBottom);
    const shownAt = hiddenAt + START_SHOPPING_HEIGHT;
    return scrollYAnim.interpolate({ inputRange: [hiddenAt, shownAt], outputRange: [0, 1], extrapolate: 'clamp' });
  }, [startBarY, scrollViewportH, tabBarTopFromBottom, scrollYAnim]);

  const askHolo = () => {
    if (isPremium) {
      openHoloShoppingChat();
      return;
    }
    (navigation as any).navigate('Pricing', {
      source: 'locked_feature',
      sourceFeature: 'shopping.ai_suggestions',
      requiredPlan: 'premium',
      returnRoute: 'Main',
      returnParams: { screen: 'ShoppingList' },
    });
  };

  // Reason line inputs.
  const lowStockKeys = React.useMemo(
    () => suggestionItems.filter((s) => s.type === 'lowStock').map((s) => s.productKey),
    [suggestionItems],
  );
  const isRunningLow = React.useCallback(
    (name: string) => lowStockKeys.some((k) => matchesAcrossLanguages(k, name) || matchesAcrossLanguages(getTranslatedProductName(k), name)),
    [lowStockKeys, getTranslatedProductName],
  );
  const oftenKeys = React.useMemo(() => new Set(mergeKeys(essentialKeys, serverEssentials).filter((k) => !notUsualKeys.has(k))), [essentialKeys, serverEssentials, notUsualKeys]);
  const isBoughtOften = React.useCallback((name: string) => oftenKeys.has(nameKey(name)), [oftenKeys]);

  const memberName = (name: string | null | undefined) => (name === 'Family Member' ? t('profile.family.member') : name || '');

  const recipeMeal = (recipeId: string) => {
    const today = localDay(new Date());
    return (currentMealPlan?.meals ?? [])
      .filter((m) => m.recipeId === recipeId && m.date && m.date.slice(0, 10) >= today)
      .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
  };
  const isTonight = (recipeId: string) => {
    const meal = recipeMeal(recipeId);
    return !!meal && meal.date.slice(0, 10) === localDay(new Date()) && meal.mealType === 'dinner';
  };

  const buyLessHints = useAnalyticsPrefs((s) => s.buyLess);
  const rowReason = (item: ShoppingListItem & { family_member_name?: string }): RowReason | null => {
    const isFamily = item.id.startsWith('family_');
    const kind = reasonKind(item, { isFamily, isRunningLow, isBoughtOften, holoKeys });
    // Set from Analytics (12 Oct): this product often went to waste. Who added it and for which recipe still win.
    if (kind !== 'family' && kind !== 'recipe' && hasBuyLessHint(buyLessHints, item.name)) {
      return { text: t('analytics.buyLess.row'), icon: 'trending-down-outline', tone: 'warning' };
    }
    switch (kind) {
      case 'family':
        return { text: t('shoppingV3.reason.addedBy', { name: memberName(item.family_member_name) }), icon: 'person', tone: 'family' };
      case 'recipe': {
        const recipe = getRecipeDisplayName(item.recipe_id, item.recipe_name);
        return {
          text: item.recipe_id && isTonight(item.recipe_id) ? t('shoppingV3.reason.tonight', { recipe }) : recipe,
          icon: 'restaurant',
          tone: 'recipe',
          onPress: () => openRecipeFromItem(item.recipe_id),
        };
      }
      case 'runningLow':
        return { text: t('shoppingV3.reason.runningLow'), icon: 'hourglass-outline', tone: 'warning' };
      case 'often':
        return { text: t('shoppingV3.reason.often'), icon: 'repeat', tone: 'recipe' };
      case 'holo':
        return { text: t('shoppingV3.reason.holo'), icon: 'sparkles', tone: 'recipe' };
      default:
        return { text: getSourceText(item.source ?? undefined, undefined, t), icon: null, tone: 'muted' };
    }
  };

  // Every row asks "is this already in the fridge?" on every render, and each
  // answer scans the whole fridge. Answers are kept per name until the fridge
  // changes or one of its items reaches its expiry date.
  const duplicateCacheRef = React.useRef<{
    items: InventoryItem[];
    validUntil: number;
    byName: Map<string, ReturnType<typeof checkInventoryDuplicate>>;
  } | null>(null);
  const findInventoryDuplicate = (itemName: string) => {
    const now = Date.now();
    let cache = duplicateCacheRef.current;
    if (!cache || cache.items !== inventoryItems || now >= cache.validUntil) {
      cache = { items: inventoryItems, validUntil: nextExpiryAfter(inventoryItems, now), byName: new Map() };
      duplicateCacheRef.current = cache;
    }
    let result = cache.byName.get(itemName);
    if (!result) {
      result = checkInventoryDuplicate(itemName, inventoryItems);
      cache.byName.set(itemName, result);
    }
    return result;
  };

  const fridgeReason = (item: ShoppingListItem): RowReason => {
    const dup = findInventoryDuplicate(item.name);
    if (!dup.hasDuplicate) return { text: t('shoppingV3.recipe.notInFridge'), icon: 'hourglass-outline', tone: 'warning' };
    const unit = translateUnit ? translateUnit(dup.existingUnit || 'pieces') : dup.existingUnit || '';
    return { text: t('shoppingV3.recipe.inFridge', { qty: `${dup.existingQty ?? ''} ${unit}`.trim() }), icon: 'hourglass-outline', tone: 'warning' };
  };

  const renderRedesignRow = (item: ShoppingListItem & { family_member_name?: string }, index: number, count: number, reason: RowReason | null, tourAnchorId?: string) => {
    const checked = item.is_checked || checkedItems.has(item.id) || selectedForInventory.has(item.id);
    const isFamilyItem = item.id.startsWith('family_');
    const canDelete = !isFamilyItem || canDeleteProduct(item as any).allowed;
    const displayQty = normalizeToShoppingPieces(item.quantity, item.unit);
    const dup = findInventoryDuplicate(item.name);
    const canStep = canStepQuantity(item.unit, normalizeToShoppingPieces);
    return (
      <ShoppingItemRow
        key={item.id}
        id={item.id}
        name={translateProductName(item.name)}
        emoji={getProductIcon(item.name, item.aisle_category || '')}
        checked={checked}
        reason={reason}
        quantityLabel={canStep ? String(displayQty) : `× ${displayQty}`}
        canStep={canStep}
        canDecrement={displayQty > MIN_ITEM_QUANTITY}
        onDecrement={() => { void applyItemQuantity(item.id, clampItemQuantity(displayQty - 1)); }}
        onIncrement={() => { void applyItemQuantity(item.id, clampItemQuantity(displayQty + 1)); }}
        onQuantityPress={() => handleInlineEditStart(item.id, displayQty)}
        quantityEditor={inlineEditId === item.id ? (
          <TextInput
            style={[styles.inlineQtyInput, { color: colors.text, borderColor: colors.deepTurquoise }]}
            value={inlineEditQty}
            onChangeText={setInlineEditQty}
            keyboardType="numeric"
            maxLength={5}
            autoFocus
            selectTextOnFocus
            placeholder={String(displayQty)}
            placeholderTextColor={colors.textTertiary}
            onBlur={() => handleInlineEditEnd(item.id)}
            onSubmitEditing={() => handleInlineEditEnd(item.id)}
          />
        ) : undefined}
        duplicate={dup.hasDuplicate && !checked ? {
          open: visibleDuplicateWarningId === item.id,
          text: t('shopping.duplicateWarning', {
            qty: dup.existingQty,
            unit: translateUnit ? translateUnit(dup.existingUnit || 'pieces') : t(`inventory.units.${dup.existingUnit}`, { defaultValue: dup.existingUnit }),
            location: dup.existingLocation,
          }),
          onToggle: () => setVisibleDuplicateWarningId(visibleDuplicateWarningId === item.id ? null : item.id),
        } : null}
        onPress={() => toggleSelectForInventory(item.id)}
        onLongPress={() => {
          setEditMode(true);
          toggleSelectForInventory(item.id);
        }}
        editMode={editMode}
        canDelete={canDelete}
        onRemove={() => { void handleDeleteItem(item.id, item.name); }}
        showDivider={index < count - 1}
        tourAnchorId={tourAnchorId}
      />
    );
  };

  // By aisle: the same grouping the Store view uses, plus an "Other" card so a
  // line whose category maps to no aisle is never hidden.
  const redesignAisles = React.useMemo(() => {
    if (!redesign) return [];
    const groups: { key: string; label: string; items: typeof visibleShoppingItems }[] = categoryGroups
      .map((g) => ({ key: g.key as string, label: g.label, items: itemsByAisle.get(g.key) ?? NO_SHOPPING_ITEMS }))
      .filter((g) => g.items.length > 0);
    const other = itemsByAisle.get(OTHER_AISLE) ?? NO_SHOPPING_ITEMS;
    if (other.length > 0) groups.push({ key: OTHER_AISLE, label: t('shoppingV3.aisle.other'), items: other });
    return groups;
  }, [redesign, categoryGroups, itemsByAisle, t]);

  // By recipe.
  const recipeGroups = redesign ? groupByRecipe(visibleShoppingItems) : [];
  const recipeImage = (recipeId: string) =>
    storeRecipes.find((r) => r.id === recipeId)?.image_url || libraryRecipeTitles.images.get(recipeId) || null;
  const recipeDay = (recipeId: string): string | null => {
    const today = localDay(new Date());
    const meal = recipeMeal(recipeId);
    if (!meal) return null;
    const day = meal.date.slice(0, 10);
    if (day === today) return meal.mealType === 'dinner' ? t('shoppingV3.recipe.tonight') : t('shoppingV3.recipe.today');
    const [y, m, d] = day.split('-').map(Number);
    try {
      const name = new Date(y, m - 1, d).toLocaleDateString(language === 'ua' ? 'uk' : language, { weekday: 'long' });
      return name.charAt(0).toUpperCase() + name.slice(1);
    } catch {
      return null;
    }
  };
  const toggleGroupSelection = (ids: string[], allSelected: boolean) => {
    setSelectedForInventory((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  // Week card.
  // Lines other members added (the user's own are not "family added").
  const pendingFamilyItems = React.useMemo(
    () => familyShoppingItems.filter((fi) => fi.user_id !== user?.id && !fi.is_checked && !familyMemberAlreadyHasProduct(fi.name, fi.user_id, familyItems)),
    [familyShoppingItems, familyItems, user?.id],
  );
  const weekFamily = (() => {
    if (myGroups.length === 0) return null;
    const adders = familyAdders(pendingFamilyItems);
    if (adders.total === 0) return null;
    const text = adders.name
      ? t('shoppingV3.week.familyAdded', { name: memberName(adders.name), count: adders.total })
      : t('shoppingV3.week.familyAddedMany', { count: adders.total });
    return { text, active: showFamilyShoppingItems, locked: !canUseFamilyList, onPress: toggleFamilyList, anchor: <TourAnchor id="shopping.familyToggle" /> };
  })();
  const estimateSameCurrency = estimateResult && estimateResult.currency === userCurrencyCode ? estimateResult : null;
  const spentMinor = manualTotalMinor ?? estimateSameCurrency?.totalMinor ?? null;
  const ringBudgetMinor = v2BudgetMinor;
  const progressShare = completionProgress.total > 0 ? completionProgress.completed / completionProgress.total : 0;
  const week = (() => {
    const pricing = showEstimatedPrices && shoppingItems.length > 0;
    const picked = { label: `${completionProgress.completed}/${completionProgress.total}`, sublabel: t('shoppingV3.week.picked'), share: progressShare, over: false };
    if (!pricing) return { ...picked, caption: null };
    // Until there is an amount the ring counts what is picked; a currency with a dash ("₴ —") never shows.
    if (!isPremium || !estimateResult) return { ...picked, caption: isPremium ? t('shoppingV3.week.calculate') : null };
    const label = manualTotalMinor != null ? formattedActualTotal : `~${formattedEstimate}`;
    if (ringBudgetMinor != null && ringBudgetMinor > 0 && spentMinor != null) {
      return {
        label,
        sublabel: t('shoppingV3.week.ofBudget', { amount: formatMoney({ amount: ringBudgetMinor, currency: userCurrencyCode }) }),
        share: spentMinor / ringBudgetMinor,
        over: spentMinor > ringBudgetMinor,
        caption: null,
      };
    }
    return { label, sublabel: null, share: progressShare, over: false, caption: null };
  })();
  const weekSubline = (() => {
    const parts: string[] = [];
    const meals = recipesCovered(shoppingItems);
    if (meals > 0) parts.push(t('shoppingV3.week.coversMeals', { count: meals }));
    if (isPremium && spentMinor != null && ringBudgetMinor != null && ringBudgetMinor > 0) {
      const diff = ringBudgetMinor - spentMinor;
      const amount = formatMoney({ amount: Math.abs(diff), currency: userCurrencyCode });
      parts.push(diff >= 0 ? t('shoppingV3.week.underBudget', { amount }) : t('shoppingV3.week.overBudget', { amount }));
    }
    if (completionProgress.completed > 0) parts.push(t('shoppingV3.week.progress', { done: completionProgress.completed, total: completionProgress.total }));
    return parts.length > 0 ? parts.join(' · ') : null;
  })();
  // The card in the references has no price line, so "what you actually paid" and the
  // estimate note live in the "…" menu (same modal, same tooltip).
  const priceMenuItems: MoreMenuItem[] =
    redesign && showEstimatedPrices && shoppingItems.length > 0 && isPremium && estimateResult
      ? [{ key: 'actual', label: t('shoppingV3.menu.paid'), icon: 'receipt-outline', onPress: openActualPriceModal }]
      : [];
  const onRingPress = () => {
    if (showEstimatedPrices && shoppingItems.length > 0 && isPremium && !estimateResult) {
      void runEstimate();
      return;
    }
    openBudget();
  };

  // Holo suggestion bubbles: the old week rows plus running-low items (Premium,
  // as the Suggestions list was), each with the action it already had.
  const weekBubbleId = (row: WeekRow) => (row.key === 'budget' ? `budget:${currentListId ?? ''}` : `${row.key}:${row.text}`);
  const essentialsBubbles = React.useMemo(() => {
    if (!redesign || !isPremium) return [] as { bubble: HoloBubble; index: number }[];
    const out: { bubble: HoloBubble; index: number }[] = [];
    suggestionItems.forEach((s, index) => {
      if (s.type !== 'lowStock' || out.length > 0) return;
      const label = getTranslatedProductName(s.productKey);
      if (notUsualKeys.has(nameKey(s.productKey)) || notUsualKeys.has(nameKey(label))) return;
      if (shoppingItems.some((i) => matchesAcrossLanguages(i.name, s.productKey) || matchesAcrossLanguages(i.name, label))) return;
      out.push({ index, bubble: { id: `essentials:${s.productKey}`, kind: 'essentials', text: t('shoppingV3.bubbles.runningLow', { item: label }), emoji: getProductIcon(s.productKey, s.category), action: 'add' } });
    });
    return out;
  }, [redesign, isPremium, suggestionItems, shoppingItems, getTranslatedProductName, t, notUsualKeys]);
  const allBubbles: HoloBubble[] = [
    ...essentialsBubbles.map((e) => e.bubble),
    ...weekRows.map((row): HoloBubble => ({
      id: weekBubbleId(row),
      kind: row.key === 'favourite' ? 'favourites' : row.key,
      text: row.text,
      emoji: row.key === 'budget' ? null : row.emoji,
      action: row.action,
    })),
  ];
  const allBubblesKey = allBubbles.map((b) => b.id).join('|');
  const shownBubbles = tappedBubbles(allBubbles);
  const holoHasNew = redesign && bubbleStateLoaded && hasUnseen(shownBubbles, bubbleState, Date.now());
  const toBubbleView = (b: HoloBubble): BubbleView => ({
    ...b,
    label: t(`shoppingV3.bubbles.label.${b.kind}`),
    actionLabel: b.action === 'add' ? t('shoppingV2.week.add') : t('shoppingV3.bubbles.swap'),
  });

  const openBudgetReview = async () => {
    setBudgetSheet({ status: 'loading' });
    const r = await previewBudget();
    if (r.ok) {
      setBudgetSheet({ status: 'ready', preview: r.preview });
      return;
    }
    if (r.reason === 'locked') {
      setBudgetSheet(null);
      (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'shopping.budget_price_counting', requiredPlan: 'standard', returnRoute: 'Main', returnParams: { screen: 'ShoppingList' } });
      return;
    }
    setBudgetSheet({ status: 'error', reason: r.reason });
  };

  /** Runs a bubble's action. Returns true when the bubbles should close first. */
  const onBubbleAction = (b: BubbleView): boolean => {
    if (b.kind === 'essentials') {
      const hit = essentialsBubbles.find((e) => e.bubble.id === b.id);
      // Closes first: the confirmation it shows cannot appear above a modal on iOS.
      if (hit) setTimeout(() => { void handleAddSuggestion(hit.index); }, 0);
      return true;
    }
    const row = weekRows.find((r) => weekBubbleId(r) === b.id);
    if (!row) return false;
    if (row.action === 'review') {
      setTimeout(() => { void openBudgetReview(); }, 0);
      return true;
    }
    onWeekAdd(row);
    return false;
  };

  // Reference 08: a tap on Holo always opens the bubbles, seen or not, and with
  // no suggestions it is the "Ask Holo about the list" pill alone; the red dot
  // only marks new ones. Only v1 goes straight to the chat (Mariia, 9 Oct).
  const onHeaderHoloPress = () => {
    if (redesign) {
      const open = (anchor: LayoutRectangle | null) => {
        setBubbleAnchor(anchor);
        setDailyBubbleId(null);
        setBubblesOpen(true);
        updateBubbleState((s) => markSeen(s, shownBubbles.map((b) => b.id), Date.now()));
      };
      const node = holoButtonRef.current;
      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow((x, y, width, height) => open({ x, y, width, height }));
      } else {
        open(null);
      }
      return;
    }
    askHolo();
  };

  // The daily bubble: at most once a day, only when a suggestion exists, never opens the chat.
  React.useEffect(() => {
    if (!redesign || !isFocused || !bubbleStateLoaded || bubblesOpen || dailyBubbleId) return;
    const pick = pickDailyBubble(allBubbles, bubbleState, new Date());
    if (!pick) return;
    const timer = setTimeout(() => {
      setDailyBubbleId(pick.id);
      updateBubbleState((s) => markSeen(markAutoShown(s, new Date()), [pick.id], Date.now()));
    }, 900);
    return () => clearTimeout(timer);
    // allBubblesKey stands in for allBubbles, which is a new array every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redesign, isFocused, bubbleStateLoaded, bubblesOpen, dailyBubbleId, allBubblesKey, bubbleState.lastAutoDay, bubbleState.dismissed]);
  React.useEffect(() => {
    if (!dailyBubbleId || !isFocused) return;
    const timer = setTimeout(() => setDailyBubbleId(null), 8000);
    return () => clearTimeout(timer);
  }, [dailyBubbleId, isFocused]);
  const dailyBubble = dailyBubbleId ? allBubbles.find((b) => b.id === dailyBubbleId) ?? null : null;
  const dailyMore = dailyBubble ? shownBubbles.filter((b) => b.id !== dailyBubble.id).length : 0;

  // Header sliders menu (09/10): Select / Filter / Budget / What you paid / — / Clear list.
  const moreMenuItems: MoreMenuItem[] = [
    { key: 'edit', label: editMode ? t('shoppingV3.edit.done') : t('shoppingV3.menu.select'), icon: 'checkbox-outline', onPress: () => setEditMode((v) => !v), active: editMode },
    {
      key: 'filters',
      label: t('shoppingV3.menu.filter'),
      icon: 'funnel-outline',
      onPress: () => {
        if (showListFilters) setV2Filter(null);
        setShowListFilters((v) => !v);
      },
      active: showListFilters,
    },
    { key: 'budget', label: t('shopping.quickActions.budget') || 'Budget', icon: budgetTarget ? 'wallet' : 'wallet-outline', onPress: openBudget, locked: !isPremium },
    ...priceMenuItems,
    ...(currentListId && shoppingItems.length > 0
      ? [{ key: 'clear', label: t('shoppingList.clearList') || 'Clear list', icon: 'trash-outline' as const, onPress: handleClearList, destructive: true, separator: true }]
      : []),
  ];

  // The old Shopping history card: v1 shows it in place, Buy again (v3) under "Earlier shops".
  const renderShoppingHistory = () => (
    <Card style={styles.buyAgainCard} padding={spacing.md}>
      <View style={styles.buyAgainCardHeader}>
        <Ionicons name="receipt-outline" size={18} color={colors.deepTurquoise} />
        <Text style={[styles.buyAgainCardTitle, { color: colors.text }]}>
          {t('shopping.buyAgainSection.history') || 'Shopping history'}
        </Text>
      </View>
      {lists.slice(0, 5).map((list, index) => {
        const itemCount = list.items?.length || 0;
        const completedCount = list.items?.filter(i => i.is_checked).length || 0;
        const isExpanded = expandedHistoryId === list.id;
        return (
          <View key={list.id}>
            <TouchableOpacity
              style={[
                styles.historyRow,
                !isExpanded && index < Math.min(lists.length, 5) - 1 && [styles.rowDivider, { borderColor: dividerColor }],
              ]}
              onPress={() => setExpandedHistoryId(isExpanded ? null : list.id)}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.historyName, { color: colors.text }]} numberOfLines={1}>
                  {(() => {
                    const n = list.name;
                    if (!n || n === 'Shopping List' || n === 'My Shopping List') return t('shoppingList.title');
                    if (n === 'Weekly Shopping') return t('shoppingList.weeklyShopping', 'Weekly Shopping');
                    return n;
                  })()}
                </Text>
                <Text style={[styles.historyMeta, { color: colors.textSecondary }]}>
                  {itemCount} {t('shopping.hero.items') || 'items'} · {new Date(list.created_at).toLocaleDateString()}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {completedCount === itemCount && itemCount > 0 && (
                  <Ionicons name="checkmark-circle" size={16} color={colors.deepTurquoise} style={{ marginRight: 6 }} />
                )}
                <Ionicons name={isExpanded ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.textTertiary} />
              </View>
            </TouchableOpacity>
            {isExpanded && list.items && list.items.length > 0 && (
              <View style={[styles.historyPreview, { backgroundColor: isLight ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.03)' }]}>
                {list.items.map((item) => {
                  const icon = getProductIcon(item.name, item.aisle_category || '');
                  const qty = normalizeToShoppingPieces(item.quantity, item.unit);
                  return (
                    <View key={item.id} style={styles.historyPreviewItem}>
                      <HoloEmoji emoji={icon} name={item.name} size={20} />
                      <Text style={[styles.historyPreviewName, { color: colors.text }]} numberOfLines={1}>
                        {translateProductName(item.name)}
                      </Text>
                      <Text style={[styles.historyPreviewQty, { color: colors.textSecondary }]}>
                        ×{qty}
                      </Text>
                    </View>
                  );
                })}
                <TouchableOpacity
                  style={[styles.historyPreviewBtn, { backgroundColor: colors.deepTurquoise }]}
                  onPress={async () => {
                    let listId = currentListId;
                    if (!listId) {
                      listId = await createList(t('alerts.myShoppingList', 'Shopping List'), user?.id);
                      if (listId) setCurrentList(listId);
                    }
                    if (!listId || !list.items) return;
                    try {
                      for (const item of list.items) {
                        await addShoppingItem(listId, {
                          name: item.name,
                          quantity: item.quantity,
                          unit: item.unit,
                          aisle_category: item.aisle_category,
                          is_checked: false,
                          source: 'quick_add' as any,
                        });
                      }
                    } catch (error) {
                      if (handleShoppingLimit(error, SHOPPING_LIMIT_RETURN)) return;
                      throw error;
                    }
                    await fetchListItems(listId);
                    setExpandedHistoryId(null);
                    setViewMode('list');
                  }}
                >
                  <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.historyPreviewBtnText}>
                    {t('shopping.addToList') || 'Add to list'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            {isExpanded && index < Math.min(lists.length, 5) - 1 && (
              <View style={[styles.rowDivider, { borderColor: dividerColor }]} />
            )}
          </View>
        );
      })}
    </Card>
  );

  const sheetUsual = buyAgainSheetKey ? usuals.find((u) => u.key === buyAgainSheetKey) ?? null : null;

  const renderUsualSection = (key: BuyAgainSectionKey, items: Usual[]) => {
    if (items.length === 0) return null;
    const isDue = key === 'due';
    const missing = items.filter((u) => !listNameKeys.has(u.key));
    const total = items.reduce((s, u) => s + usualPrice(u), 0);
    const countText = t('shoppingV3.buyAgain.items', { count: items.length });
    return (
      <BuyAgainSectionCard
        key={key}
        title={t(`shoppingV3.buyAgain.section.${key}`)}
        subline={isDue ? (showBuyAgainPrices && total > 0 ? `${fmtMinor(total)} · ${countText}` : countText) : null}
        action={isDue && missing.length > 0 ? { label: t('shoppingV3.buyAgain.addN', { count: missing.length }), onPress: () => void addBuyAgainEntries(missing.map(usualEntry)) } : null}
        note={isDue ? (missing.length === 0 ? t('shoppingV3.buyAgain.allInList') : null) : countText}
        testID={`buyagain-section-${key}`}
      >
        {items.map((u, idx) => {
          const inList = listNameKeys.has(u.key);
          const cadence = cadenceText(u.cadence);
          const when = whenText(u, key);
          return (
            <BuyAgainRow
              key={u.key}
              id={u.key}
              title={usualTitle(u)}
              emoji={getProductIcon(u.name, u.category || '')}
              urgent={!inList && isDue ? when : null}
              detail={inList ? `${t('shoppingV3.buyAgain.when.inList')} · ${cadence}` : isDue ? cadence : `${when} · ${cadence}`}
              priceLabel={showBuyAgainPrices ? fmtMinor(usualPrice(u)) : null}
              inList={inList}
              onAdd={() => void addBuyAgainEntries([usualEntry(u)])}
              onPress={() => setBuyAgainSheetKey(u.key)}
              showDivider={idx < items.length - 1}
              addLabel={t('shopping.addToList') || 'Add to list'}
              tip={buyLessTip(u)}
            />
          );
        })}
      </BuyAgainSectionCard>
    );
  };

  const renderLastShop = () => {
    if (!lastCompletedList) return null;
    const visible = tripChoosing ? tripLines : tripLines.filter((i) => !listNameKeys.has(nameKey(i.name)));
    const shown = tripShowAll || tripChoosing ? visible : visible.slice(0, TRIP_CHIPS);
    const hidden = visible.length - shown.length;
    const paid = buyAgainPrices.paidByList[lastCompletedList.id];
    const total = paid ?? (showBuyAgainPrices ? buyAgainPrices.listTotal(lastCompletedList) : 0);
    const byKey = new Map(tripLines.map((i) => [nameKey(i.name), i] as const));
    return (
      <>
        <Text style={[styles.kicker, styles.v3Kicker, styles.v3BuyAgainKicker, { color: colors.mintTeal }]}>{t('shoppingV3.buyAgain.trip.kicker')}</Text>
        <LastShopCard
          dateLabel={(() => {
            const d = dayToDate(tripDay(lastCompletedList));
            const otherYear = d.getFullYear() !== new Date().getFullYear();
            return otherYear
              ? `${d.toLocaleDateString(dateLocale, { weekday: 'short' })}, ${d.toLocaleDateString(dateLocale, { day: 'numeric', month: 'short', year: 'numeric' })}`
              : `${d.toLocaleDateString(dateLocale, { weekday: 'long' })}, ${d.toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' })}`;
          })()}
          metaLabel={t('shoppingV3.buyAgain.items', { count: lastCompletedList.items?.length ?? 0 })}
          totalLabel={total > 0 ? fmtMinor(total) : null}
          expanded={tripExpanded}
          onToggle={() => setTripExpanded((v) => !v)}
          chips={shown.map((i) => ({ key: nameKey(i.name), label: translateProductName(i.name), selected: tripChoosing && tripSelected.includes(nameKey(i.name)) }))}
          choosing={tripChoosing}
          onChipPress={(key) => {
            if (tripChoosing) {
              setTripSelected((sel) => (sel.includes(key) ? sel.filter((k) => k !== key) : [...sel, key]));
              return;
            }
            const line = byKey.get(key);
            if (line) void addBuyAgainEntries([tripEntry(line)]);
          }}
          moreLabel={hidden > 0 ? t('shoppingV3.buyAgain.trip.more', { count: hidden }) : null}
          onMore={() => setTripShowAll(true)}
          primaryLabel={tripChoosing ? t('shoppingV3.buyAgain.addN', { count: tripSelected.length }) : t('shoppingV3.buyAgain.trip.addWhole')}
          primaryDisabled={tripChoosing && tripSelected.length === 0}
          onPrimary={() => {
            if (!tripChoosing) {
              void handleAddWholeTrip();
              return;
            }
            const entries = tripSelected.map((k) => byKey.get(k)).filter((i): i is ShoppingListItem => !!i).map(tripEntry);
            setTripChoosing(false);
            setTripSelected([]);
            void addBuyAgainEntries(entries);
          }}
          secondaryLabel={tripChoosing ? t('shoppingV3.buyAgain.trip.cancel') : t('shoppingV3.buyAgain.trip.choose')}
          onSecondary={() => {
            setTripSelected([]);
            setTripChoosing((v) => !v);
          }}
          chipAddLabel={t('shopping.addToList') || 'Add to list'}
        />
      </>
    );
  };

  const renderBuyAgainV3 = () => {
    const dueMissing = usualSections.due.filter((u) => !listNameKeys.has(u.key));
    return (
      <View testID="buyagain-v3">
        {usuals.length === 0 ? (
          <BuyAgainLearningCard
            title={t('shoppingV3.buyAgain.learning.title')}
            body={shopsSoFar < LEARN_SHOPS ? t('shoppingV3.buyAgain.learning.body') : t('shoppingV3.buyAgain.learning.almost')}
            progress={
              shopsSoFar < LEARN_SHOPS
                ? { done: shopsSoFar, total: LEARN_SHOPS, label: t('shoppingV3.buyAgain.learning.progress', { done: shopsSoFar, count: LEARN_SHOPS }) }
                : null
            }
          />
        ) : (
          <>
            {usualSections.due.length > 0 ? (
              <BuyAgainBanner
                text={t('shoppingV3.buyAgain.banner', { count: usualSections.due.length })}
                actionLabel={dueMissing.length > 0 ? t('shoppingV3.buyAgain.addAll') : null}
                onAction={() => void addBuyAgainEntries(dueMissing.map(usualEntry))}
              />
            ) : null}
            {renderUsualSection('due', usualSections.due)}
            {renderUsualSection('weekOrTwo', usualSections.weekOrTwo)}
            {renderUsualSection('nowAndThen', usualSections.nowAndThen)}
          </>
        )}
        {renderLastShop()}
        {lists.length > 0 ? (
          <TouchableOpacity
            onPress={() => setShowEarlierShops((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showEarlierShops }}
            style={styles.v3EarlierShops}
            testID="buyagain-earlier"
          >
            <Text style={[styles.v3EarlierShopsText, { color: colors.textSecondary }]}>{t('shoppingV3.buyAgain.trip.earlier')}</Text>
            <Ionicons name={showEarlierShops ? 'chevron-down' : 'chevron-forward'} size={14} color={colors.textTertiary} />
          </TouchableOpacity>
        ) : null}
        {showEarlierShops && lists.length > 0 ? renderShoppingHistory() : null}
      </View>
    );
  };

  const renderBuyAgainSheet = () => {
    const u = sheetUsual;
    if (!u) return null;
    const inList = listNameKeys.has(u.key);
    const price = fmtMinor(usualPrice(u));
    const runsOut =
      u.daysLeft <= 0
        ? t('shoppingV3.buyAgain.sheet.dueNow')
        : u.daysLeft === 1
        ? t('shoppingV3.buyAgain.sheet.tomorrow')
        : u.daysLeft <= 6
        ? t('shoppingV3.buyAgain.sheet.on', { day: dayToDate(u.runOutDay).toLocaleDateString(dateLocale, { weekday: 'long' }) })
        : t('shoppingV3.buyAgain.sheet.inDays', { count: u.daysLeft });
    const size = u.size ? sizeLabel(u.size) ?? formatWithUnit(u.size.quantity, u.size.unit) : null;
    return (
      <BuyAgainItemSheet
        visible
        title={usualTitle(u)}
        emoji={getProductIcon(u.name, u.category || '')}
        runsOut={runsOut}
        priceLabel={showBuyAgainPrices ? price : null}
        timelineTitle={t('shoppingV3.buyAgain.sheet.last30', { count: boughtInLast(u.days, buyAgainToday) })}
        cadenceText={t('shoppingV3.buyAgain.sheet.every', { count: u.cadence })}
        slots={timeline(u.days, buyAgainToday)}
        startLabel={dayToDate(addDays(buyAgainToday, -29)).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' })}
        endLabel={t('shoppingV3.buyAgain.sheet.today')}
        tiles={[
          ...(showBuyAgainPrices ? [{ value: price, label: t('shoppingV3.buyAgain.sheet.estPrice') }] : []),
          { value: dayToDate(u.lastDay).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' }), label: t('shoppingV3.buyAgain.sheet.lastBought') },
          ...(size ? [{ value: size, label: t('shoppingV3.buyAgain.sheet.usualSize') }] : []),
        ]}
        addLabel={inList ? t('shoppingV3.buyAgain.sheet.inList') : t('shoppingV3.buyAgain.sheet.add')}
        inList={inList}
        onAdd={() => {
          setBuyAgainSheetKey(null);
          void addBuyAgainEntries([usualEntry(u)]);
        }}
        notUsualLabel={t('shoppingV3.buyAgain.sheet.notUsual')}
        onNotUsual={() => onNotUsual(u)}
        footer={t('shoppingV3.buyAgain.sheet.footer')}
        closeLabel={t('common.close')}
        onClose={() => setBuyAgainSheetKey(null)}
      />
    );
  };

  // The tab bar floats at (bottom inset − 7) with TAB_BAR_HEIGHT; the bar sits spacing.md above it.
  // Header Holo: the bare hologram, no disc or ring, like `HoloTrigger` on every other
  // page (Mariia, 9 Oct: "hologram style should be the same how in all app"). The teal
  // disc with the turquoise ring is drawn only while the bubbles are open (references
  // 07/08), the same way `SuggestionBubbles` does it.
  const v3HoloDiscBg = isLight ? 'rgba(50, 192, 181, 0.30)' : 'rgba(50, 192, 181, 0.38)';
  const headerHolo = (
    <TouchableOpacity
      style={[styles.heroHoloButton, { marginTop: 0 }]}
      onPress={onHeaderHoloPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={holoHasNew ? t('shoppingV3.bubbles.a11yUnseen') : t('shoppingV3.bubbles.ask')}
      testID="shopping-header-holo"
    >
      {isPremium ? <TourAnchor id="shopping.holoChat" /> : null}
      <View ref={holoButtonRef} collapsable={false}>
        <HoloHologram size={42} intensity={0.7} interactive={false} animationState="idle" imageSource={require('@/assets/holo/holo_shopping.png')} />
      </View>
      {holoHasNew ? <View style={[styles.v3HoloDot, { backgroundColor: colors.critical, borderColor: colors.background }]} testID="shopping-header-holo-dot" /> : null}
    </TouchableOpacity>
  );
  const inStoreActionsBottom = Math.max(insets.bottom, spacing.base) + spacing.sm;
  const startShoppingBottom =
    (Platform.OS === 'android' ? Math.max(insets.bottom, 24) : insets.bottom) + TAB_BAR_HEIGHT - 7 + spacing.md;

  const Wrapper = isFromAddItem ? React.Fragment : AnimatedTabScreen;

  return (
    <Wrapper>
      <ScreenBackground>
        {/* Top inset is carried by the scroll content (same pixels), so the header Holo's glow
            has the status-bar height of room instead of being cut by the scroll view's top edge (8 Oct). */}
        <SafeAreaView style={styles.safeArea} edges={['bottom']}>
          {/* Lets the guided tour auto-scroll off-screen targets into view. */}
          <TourScrollHost pageId="shopping" scrollRef={scrollViewRef} />
          <KeyboardAwareScrollView
            ref={(node) => {
              (scrollViewRef as any).current = node;
              (scrollRef as any).current = node;
            }}
            style={styles.scrollView}
            contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md }, redesign && [styles.v3Content, { paddingBottom: inStoreOn ? inStoreActionsBottom + IN_STORE_ACTIONS_HEIGHT + spacing.lg : startShoppingBottom }]]}
            showsVerticalScrollIndicator={false}
            bounces={true}
            scrollEnabled={true}
            nestedScrollEnabled={true}
            alwaysBounceVertical={false}
            keyboardShouldPersistTaps="handled"
            {...scrollProps}
            onScroll={redesign ? onRedesignScroll : scrollProps.onScroll}
            onLayout={(e) => {
              scrollProps.onLayout?.(e);
              setScrollViewportH(e.nativeEvent.layout.height);
            }}
          >
            {shoppingV2 ? null : <GuideCard page="shopping" hints={guideHints} />}
            {isFromAddItem ? (
              <View style={styles.fromAddItemHeader}>
                <TouchableOpacity
                  style={styles.fromAddItemBackBtn}
                  onPress={() => (navigation as any).navigate('AddItem')}
                  activeOpacity={0.7}
                >
                  <Ionicons name="arrow-back" size={24} color={colors.text} />
                </TouchableOpacity>
                <FitText style={[styles.fromAddItemTitle, { color: colors.text }]} numberOfLines={1}>
                  {t('shoppingList.title') || 'Shopping'}
                </FitText>
                <TouchableOpacity
                  style={styles.fromAddItemAddBtn}
                  onPress={() => {
                    (navigation as any).popTo('Main', { screen: 'ShoppingList', params: { fromAddItem: true } });
                  }}
                  activeOpacity={0.7}
                >
                  <Ionicons name="add" size={26} color={colors.deepTurquoise} />
                </TouchableOpacity>
              </View>
            ) : redesign ? (
            <>
              {inStoreOn ? (
                <InStoreHeader
                  kicker={t('shoppingV3.store.eyebrow')}
                  title={(() => {
                    // The server's default list names are English; show them in the user's language like the history rows do.
                    const n = currentList?.name;
                    if (!n || n === 'Shopping List' || n === 'My Shopping List') return t('shoppingList.title') || 'Shopping';
                    if (n === 'Weekly Shopping') return t('shoppingList.weeklyShopping', 'Weekly Shopping');
                    return n;
                  })()}
                  exitA11y={t('shoppingV3.store.exit')}
                  onExit={() => setViewMode('list')}
                  holo={headerHolo}
                  onLayout={setHeaderHeight}
                />
              ) : (
              <View style={styles.v3HeaderSection} onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
                <View style={styles.heroTopRow}>
                  <View style={styles.heroTextBlock}>
                    <Text style={[styles.kicker, styles.v3Kicker, { color: colors.mintTeal }]}>{t('shoppingV3.header.eyebrow')}</Text>
                    <FitText style={[styles.v3Title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
                      {t('shoppingList.title') || 'Shopping'}
                    </FitText>
                  </View>
                  {fromAddItemParam ? (
                    <TouchableOpacity
                      style={[styles.notifBell, { backgroundColor: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.10)' }]}
                      onPress={() => {
                        (navigation as any).setParams({ fromAddItem: undefined });
                        (navigation as any).navigate('ShoppingListFromAddItem');
                      }}
                      activeOpacity={0.7}
                    >
                      <Ionicons name="close" size={22} color={colors.text} />
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.v3HeaderActions}>
                      <TouchableOpacity
                        style={[
                          styles.v3MenuButton,
                          { backgroundColor: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.10)', borderColor: moreMenuOpen ? colors.deepTurquoise : 'transparent', shadowColor: colors.deepTurquoise },
                          moreMenuOpen && styles.v3MenuButtonOpen,
                        ]}
                        onPress={() => setMoreMenuOpen(true)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={t('shoppingV3.menu.more')}
                        testID="shopping-more-button"
                      >
                        <TourAnchor id="shopping.moreMenu" />
                        <Ionicons name="options-outline" size={20} color={colors.text} />
                      </TouchableOpacity>
                      {headerHolo}
                    </View>
                  )}
                </View>
              </View>
              )}

              {/* N1 (7 Dec 2026): "What do you want to cook?" — library match, fridge split, add the rest. */}
              {viewMode !== 'store' ? <DishPlanner /> : null}
              {viewMode !== 'store' ? (
                <ShoppingWeekCard
                  ringLabel={week.label}
                  ringSublabel={week.sublabel}
                  ringShare={week.share}
                  ringOver={week.over}
                  ringLoading={isEstimating}
                  ringA11y={[week.label, week.sublabel, week.caption].filter(Boolean).join(', ')}
                  onRingPress={onRingPress}
                  ringAnchor={<TourAnchor id="shopping.budget" />}
                  ringCaption={week.caption}
                  title={awaitingFamilyItems ? '—' : t('shoppingV3.week.items', { count: shoppingItems.length })}
                  subline={weekSubline}
                  family={weekFamily}
                />
              ) : null}
              {/* Board S1 (18 Nov 2026): this week's challenge and one tip, from the user's own history. */}
              {viewMode !== 'store' && lastTrip ? (
                <TripSummaryCard
                  trip={lastTrip}
                  spent={lastTrip.spentMinor != null ? fmtMinor(lastTrip.spentMinor) : null}
                  challengeLine={(() => {
                    const c = challengeState?.challenges[0];
                    return c ? t('shoppingV3.trip.challenge', { current: c.current, target: c.target }) : null;
                  })()}
                  onClose={() => setLastTrip(null)}
                />
              ) : null}
              {viewMode !== 'store' ? <ChallengeCard /> : null}

              {viewMode === 'store' ? null : (
                <>
                  <View style={[styles.v3SegmentedControl, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)' }]}>
                    <TourAnchor id="shopping.viewTabs" />
                    {([
                      { key: 'list' as ViewMode, label: t('shoppingV3.tabs.byAisle') },
                      { key: 'recipe' as ViewMode, label: t('shoppingV3.tabs.byRecipe') },
                      { key: 'buyAgain' as ViewMode, label: t('shoppingV3.tabs.buyAgain') },
                    ]).map(({ key, label }) => {
                      const active = viewMode === key;
                      return (
                        <TouchableOpacity
                          key={key}
                          onPress={() => {
                            if (key === 'buyAgain' && !isPaidUser && !filmPass('shopping.buy_again')) {
                              (navigation as any).navigate('Pricing', {
                                source: 'locked_feature',
                                sourceFeature: 'shopping.buy_again',
                                requiredPlan: 'standard',
                                returnRoute: 'Main',
                                returnParams: { screen: 'ShoppingList' },
                              });
                              return;
                            }
                            setViewMode(key);
                          }}
                          accessibilityRole="tab"
                          accessibilityState={{ selected: active }}
                          style={[styles.v3Segment, active && { backgroundColor: colors.deepTurquoise }]}
                          testID={`shopping-tab-${key}`}
                        >
                          {key === 'list' && <TourAnchor id="shopping.storeTab" />}
                          {key === 'buyAgain' && <TourAnchor id="shopping.historyTab" />}
                          <Text style={[styles.v3SegmentText, { color: active ? colors.luxuryBlack : colors.textSecondary }]} numberOfLines={1}>
                            {label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {viewMode === 'list' || viewMode === 'recipe' ? (
                    <View style={styles.v3AddRow}>
                      <TouchableOpacity
                        style={[styles.v3AddPill, { backgroundColor: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.06)', borderColor: colors.cardBorder }]}
                        onPress={handleAddItem}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        testID="shopping-add-item"
                      >
                        <TourAnchor id="shopping.addButton" />
                        <Ionicons name="add" size={18} color={colors.textTertiary} />
                        <FitText style={[styles.v3AddText, { color: colors.textTertiary }]} numberOfLines={1}>
                          {t('shoppingV3.addRow.placeholder')}
                        </FitText>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.v3RoundButton, { backgroundColor: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.06)', borderColor: colors.cardBorder }]}
                        onPress={openVoiceAdd}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={t('shoppingV3.addRow.voice')}
                        testID="shopping-voice-add"
                      >
                        <Ionicons name="mic-outline" size={20} color={colors.textSecondary} />
                        {isPremium ? <TourAnchor id="shopping.voice" /> : null}
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  {viewMode === 'recipe' && shoppingItems.length > 0 ? (
                    <Text style={[styles.v3RecipeHint, { color: colors.textSecondary }]}>{t('shoppingV3.recipe.hint')}</Text>
                  ) : null}

                  {showListFilters && viewMode !== 'buyAgain' ? (
                    <>
                      <ShoppingFilters
                        active={v2Filter}
                        onChange={setV2Filter}
                        lineNames={shoppingItems.map((i) => i.name)}
                        totalMinor={estimateResult?.totalMinor ?? null}
                        budgetMinor={v2BudgetMinor}
                        budgetIsUsual={v2BudgetIsUsual}
                        overText={v2OverText}
                      />
                      {v2Filter && visibleShoppingItems.length === 0 && shoppingItems.length > 0 ? (
                        <Text style={[styles.v2FilterEmpty, { color: colors.textSecondary }]} testID="shopping-v2-filter-empty">
                          {t(`shoppingV2.empty.${v2Filter}`)}
                        </Text>
                      ) : null}
                    </>
                  ) : null}

                  {editMode && viewMode !== 'buyAgain' && shoppingItems.length > 0 ? (
                    <View style={[styles.v3EditBar, { borderColor: dividerColor }]} testID="shopping-edit-bar">
                      <TouchableOpacity
                        onPress={selectedForInventory.size > 0 ? handleDeleteSelected : undefined}
                        disabled={selectedForInventory.size === 0}
                        style={[styles.selectAllTrashButton, { opacity: selectedForInventory.size > 0 ? 1 : 0.3 }]}
                        accessibilityRole="button"
                        accessibilityLabel={t('shoppingList.deleteSelected')}
                        testID="shopping-edit-delete"
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.textSecondary} />
                      </TouchableOpacity>
                      <View style={{ flex: 1 }} />
                      <TouchableOpacity style={styles.selectAllTouchable} onPress={handleSelectAll} testID="shopping-edit-select-all">
                        <Text style={[styles.selectAllText, { color: colors.textSecondary }]}>
                          {selectedForInventory.size === shoppingItems.length
                            ? t('shoppingList.deselectAll') || 'Deselect All'
                            : t('shoppingList.selectAll') || 'Select All'}
                        </Text>
                        {selectedForInventory.size > 0 && (
                          <Text style={[styles.selectedCount, { color: colors.mintTeal }]}>
                            ({selectedForInventory.size})
                          </Text>
                        )}
                        <View
                          style={[
                            styles.selectAllCheckbox,
                            {
                              borderColor: selectedForInventory.size === shoppingItems.length ? colors.deepTurquoise : colors.divider,
                              backgroundColor: selectedForInventory.size === shoppingItems.length ? colors.deepTurquoise : 'transparent',
                            },
                          ]}
                        >
                          {selectedForInventory.size === shoppingItems.length && (
                            <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                          )}
                        </View>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => setEditMode(false)} style={styles.v3EditDone} accessibilityRole="button" testID="shopping-edit-done">
                        <Text style={[styles.selectAllText, { color: colors.deepTurquoise }]}>{t('shoppingV3.edit.done')}</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </>
              )}
            </>
            ) : (
            <>
            {/* HERO SECTION */}
            <View style={styles.heroSection}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroTextBlock}>
                  <Text style={[styles.kicker, { color: colors.mintTeal }]}>{t('shopping.kicker') || 'HOLO SHOPPING'}</Text>
                  <Text style={[styles.heroTitle, { color: colors.text }]}>
                    {t('shoppingList.title') || 'Shopping'}
                  </Text>
                </View>
                {fromAddItemParam ? (
                  <TouchableOpacity
                    style={[styles.notifBell, { backgroundColor: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.10)' }]}
                    onPress={() => {
                      (navigation as any).setParams({ fromAddItem: undefined });
                      (navigation as any).navigate('ShoppingListFromAddItem');
                    }}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="close" size={22} color={colors.text} />
                  </TouchableOpacity>
                ) : isPremium ? (
                  <TouchableOpacity
                    style={[styles.heroHoloButton, { backgroundColor: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.10)' }]}
                    onPress={openHoloShoppingChat}
                    activeOpacity={0.7}
                  >
                    <TourAnchor id="shopping.holoChat" />
                    <HoloHologram size={42} intensity={0.7} interactive={false} animationState="idle" imageSource={require('@/assets/holo/holo_shopping.png')} />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.heroHoloButton, { backgroundColor: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.10)' }]}
                    onPress={() => (navigation as any).navigate('Pricing', {
                      source: 'locked_feature',
                      sourceFeature: 'shopping.ai_suggestions',
                      requiredPlan: 'premium',
                      returnRoute: 'Main',
                      returnParams: { screen: 'ShoppingList' },
                    })}
                    activeOpacity={0.7}
                  >
                    <HoloHologram size={42} intensity={0.7} interactive={false} animationState="idle" imageSource={require('@/assets/holo/holo_shopping.png')} />
                  </TouchableOpacity>
                )}
              </View>
              {shoppingV2 ? null : (
                <Text style={[styles.heroSubline, { color: colors.textSecondary }]}>
                  {dynamicSubline}
                </Text>
              )}
            </View>

            {/* S18 (`shopping_v2`): "Ready for your week" block + one-list filters, under the
                header as in `shopping-ready-for-week.jpg`. */}
            {shoppingV2 ? (
              <>
                <ReadyForWeekBlock
                  rows={weekRows}
                  onAdd={onWeekAdd}
                  onPreview={previewBudget}
                  onApply={applySwaps}
                  onLocked={() => (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'shopping.budget_price_counting', requiredPlan: 'standard', returnRoute: 'Main', returnParams: { screen: 'ShoppingList' } })}
                />
                <ShoppingFilters
                  active={v2Filter}
                  onChange={setV2Filter}
                  lineNames={shoppingItems.map((i) => i.name)}
                  totalMinor={estimateResult?.totalMinor ?? null}
                  budgetMinor={v2BudgetMinor}
                  budgetIsUsual={v2BudgetIsUsual}
                  overText={v2OverText}
                />
                {v2Filter && visibleShoppingItems.length === 0 && shoppingItems.length > 0 ? (
                  <Text style={[styles.v2FilterEmpty, { color: colors.textSecondary }]} testID="shopping-v2-filter-empty">
                    {t(`shoppingV2.empty.${v2Filter}`)}
                  </Text>
                ) : null}
              </>
            ) : null}

            {/* QUICK ACTION ROW */}
            <ScrollView 
              horizontal 
              showsHorizontalScrollIndicator={false} 
              style={styles.quickActionsScroll}
              contentContainerStyle={styles.quickActionsContent}
            >
              <TouchableOpacity
                style={[styles.quickActionChip, { backgroundColor: chipSurface }]}
                onPress={openSuggestions}
              >
                <TourAnchor id="shopping.recommendations" />
                <Ionicons name="notifications-outline" size={18} color={colors.deepTurquoise} />
                <Text style={[styles.quickActionLabel, { color: colors.text }]}>
                  {Platform.OS === 'android'
                    ? (t('shopping.quickActions.aiSuggestions') || 'Suggestions').replace(/ /g, '\u00A0')
                    : (t('shopping.quickActions.aiSuggestions') || 'Suggestions')}
                </Text>
                {!isPremium && (
                  <View style={[styles.premiumDot, { backgroundColor: '#FFD700' }]} />
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.quickActionChip,
                  {
                    backgroundColor: budgetTarget ? accentSurface : chipSurface,
                    borderWidth: budgetTarget ? 1 : 0,
                    borderColor: budgetTarget ? colors.deepTurquoise + '40' : 'transparent',
                  }
                ]}
                onPress={openBudget}
              >
                <TourAnchor id="shopping.budget" />
                <Ionicons name={budgetTarget ? 'wallet' : 'wallet-outline'} size={16} color={colors.deepTurquoise} />
                <Text style={[styles.quickActionLabel, { color: colors.text }]}>
                  {t('shopping.quickActions.budget') || 'Budget'}
                </Text>
              </TouchableOpacity>
              {myGroups.length > 0 && (
                <TouchableOpacity
                  style={[
                    styles.quickActionChip,
                    { 
                      backgroundColor: showFamilyShoppingItems ? accentSurface : chipSurface,
                      borderWidth: showFamilyShoppingItems ? 1 : 0,
                      borderColor: showFamilyShoppingItems ? colors.deepTurquoise + '40' : 'transparent',
                    }
                  ]}
                  onPress={toggleFamilyList}
                >
                  <TourAnchor id="shopping.familyToggle" />
                  <Ionicons name={showFamilyShoppingItems ? 'people' : 'people-outline'} size={16} color={canUseFamilyList ? colors.deepTurquoise : colors.textSecondary} />
                  <Text style={[styles.quickActionLabel, { color: canUseFamilyList ? colors.text : colors.textSecondary }]}>
                    {t('shopping.quickActions.family') || 'Family'}
                  </Text>
                  {!canUseFamilyList && (
                    <View style={[styles.premiumDot, { backgroundColor: '#FFD700' }]} />
                  )}
                </TouchableOpacity>
              )}
            </ScrollView>

          {/* VIEW MODE TABS */}
          <View style={[styles.segmentedControl, { backgroundColor: segmentSurface }]}>
            <TourAnchor id="shopping.viewTabs" />
            {([
              { key: 'list' as ViewMode, label: t('shoppingList.listView') || 'List', icon: 'list-outline' as const },
              { key: 'store' as ViewMode, label: t('shoppingList.storeView') || 'Store', icon: 'storefront-outline' as const },
              { key: 'buyAgain' as ViewMode, label: t('shopping.buyAgain') || 'Buy Again', icon: 'refresh-outline' as const },
            ]).map(({ key, label, icon }) => {
              const active = viewMode === key;
              return (
                <TouchableOpacity
                  key={key}
                  onPress={() => {
                    if (key === 'buyAgain' && !isPaidUser && !filmPass('shopping.buy_again')) {
                      (navigation as any).navigate('Pricing', {
                        source: 'locked_feature',
                        sourceFeature: 'shopping.buy_again',
                        requiredPlan: 'standard',
                        returnRoute: 'Main',
                        returnParams: { screen: 'ShoppingList' },
                      });
                      return;
                    }
                    setViewMode(key);
                  }}
                  style={[styles.segmentButton, active && { backgroundColor: colors.deepTurquoise }]}
                >
                  {key === 'store' && <TourAnchor id="shopping.storeTab" />}
                  {key === 'buyAgain' && <TourAnchor id="shopping.historyTab" />}
                  <View style={styles.segmentInner}>
                    <Ionicons name={icon as any} size={13} color={active ? '#FFFFFF' : colors.textSecondary} style={{ marginRight: 3 }} />
                    <Text style={[styles.segmentText, { color: active ? '#FFFFFF' : colors.text }]} numberOfLines={1}>
                      {label}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* ADD ITEM BUTTON + VOICE - List & Store modes */}
          {viewMode !== 'buyAgain' && (
            <View style={styles.addItemRowContainer}>
              <TouchableOpacity
                style={[styles.addItemRow, { backgroundColor: accentSurface, borderColor: colors.deepTurquoise + '30', flex: 1 }]}
                onPress={handleAddItem}
                activeOpacity={0.7}
              >
                <TourAnchor id="shopping.addButton" />
                <View style={[styles.addItemIconCircle, { backgroundColor: colors.deepTurquoise }]}>
                  <Ionicons name="add" size={20} color="#FFFFFF" />
                </View>
                <Text style={[styles.addItemRowText, { color: colors.text }]}>
                  {t('shoppingList.addItem') || 'Add item'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.voiceAddButton, { backgroundColor: accentSurface, borderColor: colors.deepTurquoise + '30' }]}
                onPress={openVoiceAdd}
                activeOpacity={0.7}
              >
                <Ionicons name="mic-outline" size={22} color={colors.deepTurquoise} />
              </TouchableOpacity>
            </View>
          )}
            </>
            )}

            {redesign && (viewMode === 'list' || viewMode === 'recipe') ? (
              <View testID={`shopping-v3-${viewMode}`}>
                {shoppingItems.length === 0 ? (
                  <ShoppingAisleCard>
                    <View style={styles.emptyListContainer}>
                      <View style={[styles.emptyIconCircle, { backgroundColor: accentSurface }]}>
                        <Ionicons name="cart-outline" size={32} color={colors.deepTurquoise} />
                      </View>
                      <Text style={[styles.emptyListTitle, { color: colors.text }]}>
                        {t('shopping.empty.title') || 'Your list is empty'}
                      </Text>
                      <Text style={[styles.emptyListText, { color: colors.textSecondary }]}>
                        {t('shopping.empty.subtitle') || 'Add items to start building your shopping list'}
                      </Text>
                    </View>
                  </ShoppingAisleCard>
                ) : viewMode === 'recipe' ? (
                  recipeGroups.map((group) => {
                    const ids = group.items.map((i) => i.id);
                    if (!group.key) {
                      return (
                        <ShoppingAisleCard
                          key="__no_recipe"
                          title={t('shoppingV3.recipe.other')}
                          emoji="🛒"
                          countLabel={t('shoppingV3.aisle.count', { count: group.items.length })}
                        >
                          {group.items.map((item, i) => renderRedesignRow(item, i, group.items.length, rowReason(item)))}
                        </ShoppingAisleCard>
                      );
                    }
                    const allSelected = ids.length > 0 && ids.every((id) => selectedForInventory.has(id));
                    const missing = group.items.filter((i) => !findInventoryDuplicate(i.name).hasDuplicate).length;
                    const recipeId = group.recipeId;
                    const day = recipeId ? recipeDay(recipeId) : null;
                    const subline = [day, t('shoppingV3.recipe.missing', { count: missing })].filter(Boolean).join(' · ');
                    const fullTitle = getRecipeFullName(recipeId, group.recipeName);
                    return (
                      <ShoppingRecipeCard
                        key={group.key}
                        title={fullTitle}
                        subline={subline}
                        imageUrl={recipeId ? recipeImage(recipeId) : null}
                        emoji={dishEmoji(fullTitle)}
                        onTitlePress={recipeId ? () => openRecipeFromItem(recipeId) : undefined}
                        selectLabel={allSelected ? t('shoppingV3.recipe.allSelected') : t('shoppingV3.recipe.selectAll')}
                        allSelected={allSelected}
                        onSelectAll={() => toggleGroupSelection(ids, allSelected)}
                        testID={`shopping-recipe-${group.key}`}
                      >
                        {group.items.map((item, i) => renderRedesignRow(item, i, group.items.length, fridgeReason(item)))}
                      </ShoppingRecipeCard>
                    );
                  })
                ) : plainList ? (
                  <ShoppingAisleCard>
                    {visibleShoppingItems.map((item, i) => renderRedesignRow(item, i, visibleShoppingItems.length, rowReason(item), i === 0 ? 'shopping.firstItem' : undefined))}
                  </ShoppingAisleCard>
                ) : (
                  redesignAisles.map((group, groupIndex) => (
                    <ShoppingAisleCard
                      key={group.key}
                      title={group.label}
                      emoji={group.key === OTHER_AISLE ? '🛒' : getCategoryIcon(group.key)}
                      countLabel={t('shoppingV3.aisle.count', { count: group.items.length })}
                    >
                      {group.items.map((item, i) => renderRedesignRow(item, i, group.items.length, rowReason(item), groupIndex === 0 && i === 0 ? 'shopping.firstItem' : undefined))}
                    </ShoppingAisleCard>
                  ))
                )}
                {shoppingItems.length > 0 && !editMode ? (
                  <Animated.View style={{ opacity: startBarOpacity }} onLayout={(e) => setStartBarY(e.nativeEvent.layout.y)} testID="shopping-start-block">
                    {selectedForInventory.size > 0 ? (
                      <TouchableOpacity onPress={handleOpenAddToInventory} style={styles.v3TickedLine} accessibilityRole="button" testID="shopping-ticked-line">
                        <Text style={[styles.v3TickedText, { color: colors.textSecondary }]} numberOfLines={1}>
                          {t('shoppingV3.ticked', { count: selectedForInventory.size })}
                          {' · '}
                          <Text style={[styles.v3TickedLink, { color: colors.deepTurquoise }]}>{`${t('shoppingV3.addToFridgeLink')} ›`}</Text>
                        </Text>
                        <TourAnchor id="shopping.addToFridge" />
                      </TouchableOpacity>
                    ) : null}
                    <StartShoppingBar
                      label={t('shoppingV3.startShopping')}
                      countLabel={t('shoppingV3.startShoppingCount', { count: shoppingItems.length })}
                      onPress={() => setViewMode('store')}
                      anchor={<TourAnchor id="shopping.startShopping" />}
                    />
                  </Animated.View>
                ) : null}
              </View>
            ) : (!isFromAddItem ? viewMode === 'list' : true) ? (
              <Card style={styles.listCard} padding={spacing.md}>
                {/* Select All Header */}
                {shoppingItems.length > 0 && (
                  <View style={[styles.selectAllHeader, { borderColor: dividerColor }]}>
                    <TouchableOpacity
                      onPress={selectedForInventory.size > 0 ? handleDeleteSelected : undefined}
                      disabled={selectedForInventory.size === 0}
                      style={[styles.selectAllTrashButton, { opacity: selectedForInventory.size > 0 ? 1 : 0.3 }]}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.textSecondary} />
                    </TouchableOpacity>
                    <View style={{ flex: 1 }} />
                    <TouchableOpacity style={styles.selectAllTouchable} onPress={handleSelectAll}>
                      <Text style={[styles.selectAllText, { color: colors.textSecondary }]}>
                        {selectedForInventory.size === shoppingItems.length
                          ? t('shoppingList.deselectAll') || 'Deselect All'
                          : t('shoppingList.selectAll') || 'Select All'}
                      </Text>
                      {selectedForInventory.size > 0 && (
                        <Text style={[styles.selectedCount, { color: colors.mintTeal }]}>
                          ({selectedForInventory.size})
                        </Text>
                      )}
                      <View
                        style={[
                          styles.selectAllCheckbox,
                          {
                            borderColor: selectedForInventory.size === shoppingItems.length ? colors.deepTurquoise : colors.divider,
                            backgroundColor: selectedForInventory.size === shoppingItems.length ? colors.deepTurquoise : 'transparent',
                          },
                        ]}
                      >
                        {selectedForInventory.size === shoppingItems.length && (
                          <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                        )}
                      </View>
                    </TouchableOpacity>
                  </View>
                )}
                {shoppingItems.length === 0 ? (
                  <View style={styles.emptyListContainer}>
                    <View style={[styles.emptyIconCircle, { backgroundColor: accentSurface }]}>
                      <Ionicons name="cart-outline" size={32} color={colors.deepTurquoise} />
                    </View>
                    <Text style={[styles.emptyListTitle, { color: colors.text }]}>
                      {t('shopping.empty.title') || 'Your list is empty'}
                    </Text>
                    <Text style={[styles.emptyListText, { color: colors.textSecondary }]}>
                      {t('shopping.empty.subtitle') || 'Add items to start building your shopping list'}
                    </Text>
                  </View>
                ) : (
                  visibleShoppingItems.map((item, index) => {
                    const checked = item.is_checked || checkedItems.has(item.id);
                    const isSelected = selectedForInventory.has(item.id);
                    const isFamilyItem = item.id.startsWith('family_');
                    // A family member's item only offers Delete when the group's
                    // shared-delete permission covers this user.
                    const canDelete = !isFamilyItem || canDeleteProduct(item as any).allowed;
                    const familyName = (item as any).family_member_name;
                    const productIcon = getProductIcon(item.name, item.aisle_category || '');
                    const duplicateCheck = findInventoryDuplicate(item.name);
                    const detectedCategory = item.aisle_category === ESSENTIALS_CATEGORY
                      ? ESSENTIALS_CATEGORY
                      : detectCategoryFromName(item.name);
                    const displayCategory = detectedCategory || item.aisle_category;
                    const displayQty = normalizeToShoppingPieces(item.quantity, item.unit);
                    const sourceLabel = getSourceText(
                      isFamilyItem ? 'family' : item.source,
                      familyName === 'Family Member' ? t('profile.family.member') : familyName,
                      t
                    );

                    return (
                      <View key={item.id}>
                        <TouchableOpacity
                          style={[
                            styles.listRow,
                            index < visibleShoppingItems.length - 1 && [styles.rowDivider, { borderColor: dividerColor }],
                          ]}
                          onPress={() => { if (item.id) toggleSelectForInventory(item.id); }}
                          onLongPress={() => { if (item.id) toggleSelectForInventory(item.id); }}
                          activeOpacity={0.7}
                        >
                          {/* Checkbox */}
                          <View
                            style={[
                              styles.checkbox,
                              {
                                borderColor: isSelected || checked ? colors.deepTurquoise : colors.divider,
                                backgroundColor: isSelected || checked ? colors.deepTurquoise : 'transparent',
                              },
                            ]}
                          >
                            {(checked || isSelected) && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                          </View>

                          {/* Product Emoji */}
                          <View style={[styles.itemEmojiContainer, { backgroundColor: isLight ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.05)' }]}>
                            <HoloEmoji emoji={productIcon} name={item.name} size={28} />
                          </View>

                          {/* Item Info */}
                          <View style={styles.listInfo}>
                            <View style={styles.itemNameRow}>
                              <Text
                                style={[
                                  styles.itemName,
                                  {
                                    color: colors.text,
                                    textDecorationLine: (checked || isSelected) ? 'line-through' : 'none',
                                    opacity: (checked || isSelected) ? 0.5 : 1,
                                    flexShrink: 1,
                                  },
                                ]}
                                numberOfLines={1}
                              >
                                {translateProductName(item.name)}
                              </Text>
                              {shoppingV2 ? <SourceBadge kind={badgeFor(item, holoKeys, !!(item.source === 'recipe' && item.recipe_id && item.recipe_name))} testID={`badge-${item.id}`} /> : null}
                              {duplicateCheck.hasDuplicate && !checked && (
                                <TouchableOpacity
                                  onPress={() => setVisibleDuplicateWarningId(
                                    visibleDuplicateWarningId === item.id ? null : item.id
                                  )}
                                  style={styles.duplicateIconButton}
                                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                  activeOpacity={0.7}
                                >
                                  <View style={styles.duplicateIconCircle}>
                                    <Text style={styles.duplicateIconBang}>!</Text>
                                  </View>
                                </TouchableOpacity>
                              )}
                            </View>
                            {visibleDuplicateWarningId === item.id && duplicateCheck.hasDuplicate && !checked && (
                              <TouchableOpacity
                                activeOpacity={0.9}
                                onPress={() => setVisibleDuplicateWarningId(null)}
                                style={[styles.duplicateTooltip, { backgroundColor: warningSurface, borderColor: warningBorder }]}
                              >
                                <FitText style={[styles.duplicateTooltipText, { color: colors.text }]} numberOfLines={2}>
                                  {t('shopping.duplicateWarning', {
                                    qty: duplicateCheck.existingQty,
                                    unit: translateUnit ? translateUnit(duplicateCheck.existingUnit || 'pieces') : t(`inventory.units.${duplicateCheck.existingUnit}`, { defaultValue: duplicateCheck.existingUnit }),
                                    location: duplicateCheck.existingLocation,
                                  }) || `You already have ${duplicateCheck.existingQty} ${duplicateCheck.existingUnit} in your ${duplicateCheck.existingLocation}`}
                                </FitText>
                              </TouchableOpacity>
                            )}
                            <View style={styles.itemMetaRow}>
                              {/* Inline Quantity Edit */}
                              {inlineEditId === item.id ? (
                                <TextInput
                                  style={[styles.inlineQtyInput, { color: colors.text, borderColor: colors.deepTurquoise }]}
                                  value={inlineEditQty}
                                  onChangeText={setInlineEditQty}
                                  keyboardType="numeric"
                                  maxLength={5}
                                  autoFocus
                                  selectTextOnFocus
                                  placeholder={String(displayQty)}
                                  placeholderTextColor={colors.textTertiary}
                                  onBlur={() => handleInlineEditEnd(item.id)}
                                  onSubmitEditing={() => handleInlineEditEnd(item.id)}
                                />
                              ) : (
                                <TouchableOpacity
                                  onPress={() => handleInlineEditStart(item.id, displayQty)}
                                  style={[styles.qtyBadge, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.08)' }]}
                                >
                                  <Text style={[styles.qtyBadgeText, { color: colors.textSecondary }]}>
                                    × {displayQty}
                                  </Text>
                                </TouchableOpacity>
                              )}
                              {displayCategory && (
                                <Text style={[styles.categoryBadge, { color: colors.mintTeal }]} numberOfLines={1}>
                                  {formatCategoryName(displayCategory, t)}
                                </Text>
                              )}
                              {item.source === 'recipe' && item.recipe_id && item.recipe_name ? (
                                <TouchableOpacity
                                  style={[styles.recipeChip, { 
                                    backgroundColor: !isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.10)',
                                    borderColor: !isLight ? 'rgba(50, 192, 181, 0.25)' : 'rgba(50, 192, 181, 0.30)',
                                  }]}
                                  onPress={() => {
                                    openRecipeFromItem(item.recipe_id);
                                  }}
                                  activeOpacity={0.7}
                                  hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                                >
                                  <Ionicons name="restaurant-outline" size={9} color={colors.deepTurquoise} />
                                  <Text style={[styles.recipeChipText, { color: colors.deepTurquoise }]} numberOfLines={1}>
                                    {getRecipeDisplayName(item.recipe_id, item.recipe_name)}
                                  </Text>
                                  <Ionicons name="chevron-forward" size={9} color={colors.deepTurquoise} style={{ opacity: 0.6 }} />
                                </TouchableOpacity>
                              ) : (
                                <View style={styles.sourceLabelRow}>
                                  {!isFamilyItem && (
                                    <Ionicons
                                      name={getSourceIcon(item.source) as any}
                                      size={10}
                                      color={colors.textTertiary}
                                    />
                                  )}
                                  <Text
                                    style={[
                                      styles.sourceLabel,
                                      { color: isFamilyItem ? colors.deepTurquoise : colors.textTertiary },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {sourceLabel}
                                  </Text>
                                </View>
                              )}
                            </View>
                          </View>

                          {/* Delete */}
                          {canDelete && (
                            <TouchableOpacity
                              onPress={() => { if (item.id) handleDeleteItem(item.id, item.name); }}
                              style={styles.deleteButton}
                              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            >
                              <Ionicons name="close-circle-outline" size={20} color={colors.textTertiary} />
                            </TouchableOpacity>
                          )}
                        </TouchableOpacity>

                        
                      </View>
                    );
                  })
                )}
                {/* Estimated Total in List View */}
                {showEstimatedPrices && shoppingItems.length > 0 && isPremium && !estimateResult && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={runEstimate}
                    disabled={isEstimating}
                    accessibilityRole="button"
                    style={[styles.estimatedPriceRow, { borderColor: dividerColor }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.estimatedPriceLabel, { color: colors.textSecondary }]}>
                        {t('shoppingList.estimatedTotal') || 'Estimated total'}
                      </Text>
                      <Text style={[styles.missingPriceHint, { color: colors.textTertiary }]}>
                        {t('shoppingList.tapToEstimate', 'Tap to calculate')}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {isEstimating ? <ActivityIndicator size="small" color={colors.deepTurquoise} /> : null}
                    </View>
                  </TouchableOpacity>
                )}
                {showEstimatedPrices && shoppingItems.length > 0 && estimateResult && (
                  !isPremium ? (
                    <TouchableOpacity activeOpacity={0.8} onPress={() => (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'shopping.budget_price_counting', requiredPlan: 'premium', returnRoute: 'Main', returnParams: { screen: 'ShoppingList' } })} style={[styles.estimatedPriceRow, { borderColor: dividerColor, alignItems: 'center' }]}>
                      <Text style={[styles.estimatedPriceLabel, { color: colors.textSecondary }]}>{t('shoppingList.estimatedTotal') || 'Estimated total'}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <HoloHologram size={28} intensity={0.7} interactive={false} animationState="idle" />
                        <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 13 }}>{t('pricing.upgradePlan', 'Upgrade my Plan!')}</Text>
                      </View>
                    </TouchableOpacity>
                  ) : (
                  <TouchableOpacity activeOpacity={0.7} onPress={openActualPriceModal} style={[styles.estimatedPriceRow, { borderColor: dividerColor }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.estimatedPriceLabel, { color: colors.textSecondary }]}>
                        {manualTotalMinor != null
                          ? t('shoppingList.actualTotal', 'Actual total')
                          : (t('shoppingList.estimatedTotal') || 'Estimated total')}
                      </Text>
                      {manualTotalMinor != null ? (
                        <Text style={[styles.missingPriceHint, { color: colors.textTertiary }]}>
                          {t('shoppingList.estimatedLabel', 'Estimated')} ~{formattedEstimate}
                        </Text>
                      ) : estimateResult.missingPriceCount > 0 ? (
                        <Text style={[styles.missingPriceHint, { color: colors.textTertiary }]}>
                          {t('shoppingList.missingPrices', { count: estimateResult.missingPriceCount })}
                        </Text>
                      ) : (
                        <Text style={[styles.missingPriceHint, { color: colors.textTertiary }]}>
                          {t('shoppingList.tapToSetActual', 'Tap to enter what you actually paid')}
                        </Text>
                      )}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[styles.estimatedPriceValue, { color: colors.deepTurquoise }]}>
                        {manualTotalMinor != null ? formattedActualTotal : `~${formattedEstimate}`}
                      </Text>
                      <Ionicons name="create-outline" size={16} color={colors.textTertiary} />
                    </View>
                  </TouchableOpacity>
                  )
                )}
              </Card>
            ) : viewMode === 'store' && redesign ? (
              renderInStoreV3()
            ) : viewMode === 'store' ? (
              <View style={styles.storeViewContainer}>
                {shoppingItems.length === 0 ? (
                  <Card style={styles.listCard} padding={spacing.lg}>
                    <View style={styles.emptyListContainer}>
                      <View style={[styles.emptyIconCircle, { backgroundColor: accentSurface }]}>
                        <Ionicons name="storefront-outline" size={32} color={colors.deepTurquoise} />
                      </View>
                      <Text style={[styles.emptyListTitle, { color: colors.text }]}>
                        {t('shopping.empty.storeTitle') || 'No items for store mode'}
                      </Text>
                      <Text style={[styles.emptyListText, { color: colors.textSecondary }]}>
                        {t('shopping.empty.storeSubtitle') || 'Add items to your list first'}
                      </Text>
                    </View>
                  </Card>
                ) : (
                  <>
                    {/* Store Progress Bar */}
                    <View style={styles.storeProgressSection}>
                      <View style={styles.storeProgressHeader}>
                        <Text style={[styles.storeProgressText, { color: colors.text }]}>
                          {completionProgress.completed}/{completionProgress.total} {t('shopping.store.items') || 'items'}
                        </Text>
                        <Text style={[styles.storeProgressPercent, { color: colors.deepTurquoise }]}>
                          {completionProgress.percentage}%
                        </Text>
                      </View>
                      <View style={[styles.progressBarBg, { backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)' }]}>
                        <View
                          style={[
                            styles.progressBarFill,
                            {
                              backgroundColor: colors.deepTurquoise,
                              width: `${completionProgress.percentage}%`,
                            },
                          ]}
                        />
                      </View>
                      <View style={styles.storeProgressActions}>
                        <TouchableOpacity
                          style={[styles.hideCompletedToggle, hideCompleted && { backgroundColor: accentSurface }]}
                          onPress={() => setHideCompleted(!hideCompleted)}
                        >
                          <Ionicons 
                            name={hideCompleted ? 'eye-off' : 'eye-outline'} 
                            size={14} 
                            color={hideCompleted ? colors.deepTurquoise : colors.textSecondary} 
                          />
                          <Text style={[styles.hideCompletedText, { color: hideCompleted ? colors.deepTurquoise : colors.textSecondary }]}>
                            {hideCompleted ? t('shopping.store.showCompleted') || 'Show completed' : t('shopping.store.hideCompleted') || 'Hide completed'}
                          </Text>
                        </TouchableOpacity>
                        {showEstimatedPrices && estimateResult && isPremium && (
                          <Text style={[styles.storeRemainingTotal, { color: colors.deepTurquoise }]}>
                            {manualTotalMinor != null ? formattedActualTotal : `~${formattedEstimate}`}
                          </Text>
                        )}
                      </View>
                    </View>

                    {/* Aisle Cards */}
                    {categoryGroups.map((group) => {
                      const groupItems = itemsByAisle.get(group.key) ?? NO_SHOPPING_ITEMS;
                      if (groupItems.length === 0) return null;

                      const filteredGroupItems = hideCompleted
                        ? groupItems.filter(i => !i.is_checked && !checkedItems.has(i.id) && !selectedForInventory.has(i.id))
                        : groupItems;
                      if (filteredGroupItems.length === 0 && hideCompleted) return null;

                      const isCollapsed = collapsedAisles.has(group.key);
                      const completedInGroup = groupItems.filter(i => i.is_checked || checkedItems.has(i.id) || selectedForInventory.has(i.id)).length;

                      return (
                        <Card key={group.key} style={styles.storeAisleCard} padding={0}>
                          {/* Collapsible Aisle Header */}
                          <TouchableOpacity
                            style={styles.storeAisleHeader}
                            onPress={() => toggleAisleCollapse(group.key)}
                            activeOpacity={0.7}
                          >
                            <Ionicons
                              name={isCollapsed ? 'chevron-forward' : 'chevron-down'}
                              size={18}
                              color={colors.textSecondary}
                            />
                            <Text style={[styles.storeAisleTitle, { color: colors.text }]}>
                              {group.label}
                            </Text>
                            <View style={{ flex: 1 }} />
                            <Text style={[styles.storeAisleCount, { color: colors.mintTeal }]}>
                              {completedInGroup}/{groupItems.length}
                            </Text>
                          </TouchableOpacity>

                          {/* Aisle Items */}
                          {!isCollapsed && filteredGroupItems.map((item, index) => {
                            const checked = item.is_checked || checkedItems.has(item.id);
                            const isSelected = selectedForInventory.has(item.id);
                            const productIcon = getProductIcon(item.name, item.aisle_category || '');
                            return (
                              <TouchableOpacity
                                key={item.id}
                                style={[
                                  styles.storeItemRow,
                                  index < filteredGroupItems.length - 1 && [styles.rowDivider, { borderColor: dividerColor }],
                                ]}
                                onPress={() => { if (item.id) toggleSelectForInventory(item.id); }}
                                onLongPress={() => { if (item.id) toggleSelectForInventory(item.id); }}
                                activeOpacity={0.6}
                              >
                                <View
                                  style={[
                                    styles.storeCheckbox,
                                    {
                                      borderColor: isSelected || checked ? colors.deepTurquoise : colors.divider,
                                      backgroundColor: isSelected || checked ? colors.deepTurquoise : 'transparent',
                                    },
                                  ]}
                                >
                                  {(checked || isSelected) && <Ionicons name="checkmark" size={18} color="#FFFFFF" />}
                                </View>
                                <HoloEmoji emoji={productIcon} name={item.name} size={24} />
                                <View style={styles.storeItemInfo}>
                                  <Text
                                    style={[
                                      styles.storeItemName,
                                      {
                                        color: colors.text,
                                        textDecorationLine: (checked || isSelected) ? 'line-through' : 'none',
                                        opacity: (checked || isSelected) ? 0.5 : 1,
                                      },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {translateProductName(item.name)}
                                  </Text>
                                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    {shoppingV2 ? <SourceBadge kind={badgeFor(item, holoKeys, !!(item.source === 'recipe' && item.recipe_id && item.recipe_name))} testID={`badge-store-${item.id}`} /> : null}
                                    <Text style={[styles.storeItemQty, { color: colors.textSecondary }]}>
                                      × {normalizeToShoppingPieces(item.quantity, item.unit)}
                                    </Text>
                                    {item.source === 'recipe' && item.recipe_id && item.recipe_name && (
                                      <TouchableOpacity
                                        style={[styles.recipeChipSmall, { 
                                          backgroundColor: !isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.10)',
                                          borderColor: !isLight ? 'rgba(50, 192, 181, 0.25)' : 'rgba(50, 192, 181, 0.30)',
                                        }]}
                                        onPress={() => {
                                          openRecipeFromItem(item.recipe_id);
                                        }}
                                        activeOpacity={0.7}
                                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                                      >
                                        <Ionicons name="restaurant-outline" size={8} color={colors.deepTurquoise} />
                                        <Text style={[styles.recipeChipTextSmall, { color: colors.deepTurquoise }]} numberOfLines={1}>
                                          {getRecipeDisplayName(item.recipe_id, item.recipe_name)}
                                        </Text>
                                      </TouchableOpacity>
                                    )}
                                  </View>
                                </View>
                              </TouchableOpacity>
                            );
                          })}
                        </Card>
                      );
                    })}
                  </>
                )}
              </View>
            ) : redesign ? (
              renderBuyAgainV3()
            ) : (
              /* BUY AGAIN VIEW */
              <View style={styles.buyAgainContainer}>
                {/* Last Completed List */}
                {lastCompletedList && (
                  <Card style={styles.buyAgainCard} padding={spacing.md}>
                    <View style={styles.buyAgainCardHeader}>
                      <Ionicons name="time-outline" size={18} color={colors.deepTurquoise} />
                      <Text style={[styles.buyAgainCardTitle, { color: colors.text }]}>
                        {t('shopping.buyAgainSection.lastList') || 'Last completed list'}
                      </Text>
                    </View>
                    <Text style={[styles.buyAgainCardSubtitle, { color: colors.textSecondary }]}>
                      {lastCompletedList.items?.length || 0} {t('shopping.hero.items') || 'items'} · {new Date(lastCompletedList.updated_at).toLocaleDateString()}
                    </Text>
                    <View style={styles.buyAgainItemsPreview}>
                      {(lastCompletedList.items || []).slice(0, 5).map((item, idx) => (
                        <View key={item.id} style={[styles.buyAgainPreviewChip, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)' }]}>
                          <Text style={[styles.buyAgainPreviewText, { color: colors.text }]} numberOfLines={1}>
                            {translateProductName(item.name)}
                          </Text>
                        </View>
                      ))}
                      {(lastCompletedList.items?.length || 0) > 5 && (
                        <Text style={[styles.buyAgainMoreText, { color: colors.textSecondary }]}>
                          +{(lastCompletedList.items?.length || 0) - 5} {t('shopping.buyAgainSection.more') || 'more'}
                        </Text>
                      )}
                    </View>
                    <TouchableOpacity
                      style={[styles.buyAgainActionBtn, { backgroundColor: colors.deepTurquoise }]}
                      onPress={async () => {
                        if (!lastCompletedList.items) return;
                        let listId = currentListId;
                        if (!listId) {
                          listId = await createList(t('alerts.myShoppingList', 'Shopping List'), user?.id);
                          if (listId) setCurrentList(listId);
                        }
                        if (!listId) return;
                        try {
                          for (const item of lastCompletedList.items) {
                            await addShoppingItem(listId, {
                              name: item.name,
                              quantity: item.quantity,
                              unit: item.unit,
                              aisle_category: item.aisle_category,
                              is_checked: false,
                              source: 'quick_add' as any,
                            });
                          }
                        } catch (error) {
                          if (handleShoppingLimit(error, SHOPPING_LIMIT_RETURN)) return;
                          throw error;
                        }
                        await fetchListItems(listId);
                        setViewMode('list');
                      }}
                    >
                      <Text style={styles.buyAgainActionText}>{t('shopping.buyAgainSection.useAgain') || 'Use again'}</Text>
                    </TouchableOpacity>
                  </Card>
                )}

                {/* Most Bought Items */}
                {buyAgainItems.length > 0 && (
                  <Card style={styles.buyAgainCard} padding={spacing.md}>
                    <View style={styles.buyAgainCardHeader}>
                      <Ionicons name="trending-up-outline" size={18} color={colors.deepTurquoise} />
                      <Text style={[styles.buyAgainCardTitle, { color: colors.text }]}>
                        {t('shopping.buyAgainSection.mostBought') || 'Most bought'}
                      </Text>
                    </View>
                    {buyAgainItems.slice(0, 10).map((item, index) => {
                      const productIcon = getProductIcon(item.name, item.category || '');
                      const currentItemNames = new Set(shoppingItems.map(i => i.name.toLowerCase().trim()));
                      const alreadyInList = currentItemNames.has(item.name.toLowerCase().trim());
                      return (
                        <View
                          key={index}
                          style={[
                            styles.buyAgainItemRow,
                            index < Math.min(buyAgainItems.length, 10) - 1 && [styles.rowDivider, { borderColor: dividerColor }],
                          ]}
                        >
                          <HoloEmoji emoji={productIcon} name={item.name} size={24} />
                          <View style={styles.buyAgainItemInfo}>
                            <Text style={[styles.buyAgainItemName, { color: colors.text }]} numberOfLines={1}>
                              {translateProductName(item.name)}
                            </Text>
                            <Text style={[styles.buyAgainItemCount, { color: colors.textSecondary }]}>
                              {t('shopping.buyAgainSection.boughtTimes', { count: item.count }) || `Bought ${item.count} times`}
                            </Text>
                          </View>
                          {alreadyInList ? (
                            <View style={[styles.buyAgainInListBadge, { backgroundColor: accentSurface }]}>
                              <Ionicons name="checkmark" size={14} color={colors.deepTurquoise} />
                              <Text style={[styles.buyAgainInListText, { color: colors.deepTurquoise }]}>
                                {t('shopping.buyAgainSection.inList') || 'In list'}
                              </Text>
                            </View>
                          ) : (
                            <TouchableOpacity
                              style={[styles.buyAgainAddBtn, { borderColor: colors.deepTurquoise }]}
                              onPress={() => handleAddBuyAgainItem(item.name, item.category)}
                            >
                              <Ionicons name="add" size={16} color={colors.deepTurquoise} />
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })}
                  </Card>
                )}

                {/* Shopping History */}
                {lists.length > 0 && renderShoppingHistory()}

                {/* Empty Buy Again */}
                {buyAgainItems.length === 0 && !lastCompletedList && lists.length === 0 && (
                  <View style={styles.emptyListContainer}>
                    <View style={[styles.emptyIconCircle, { backgroundColor: accentSurface }]}>
                      <Ionicons name="refresh-outline" size={32} color={colors.deepTurquoise} />
                    </View>
                    <Text style={[styles.emptyListTitle, { color: colors.text }]}>
                      {t('shopping.buyAgainSection.emptyTitle') || 'No shopping history yet'}
                    </Text>
                    <Text style={[styles.emptyListText, { color: colors.textSecondary }]}>
                      {t('shopping.buyAgainSection.emptySubtitle') || 'Complete your first shopping list to see buy again suggestions'}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* Add to Fridge button - appears after products card when items are selected */}
            {selectedForInventory.size > 0 && viewMode !== 'buyAgain' && !redesign && (
              <View style={styles.addToFridgeContainer}>
                <TouchableOpacity
                  style={[
                    styles.addToFridgeButton,
                    {
                      backgroundColor: isLight 
                        ? 'rgba(166, 227, 220, 0.35)' 
                        : 'rgba(50, 192, 181, 0.2)',
                      borderWidth: 1.5,
                      borderColor: isLight 
                        ? 'rgba(50, 192, 181, 0.4)' 
                        : 'rgba(50, 192, 181, 0.5)',
                    }
                  ]}
                  onPress={handleOpenAddToInventory}
                >
                  <Text style={[styles.addToFridgeButtonText, { color: colors.deepTurquoise }]}>
                    {t('shoppingList.addToFridge', { count: selectedForInventory.size }) || `Add ${selectedForInventory.size} to Fridge`}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* BOTTOM SUMMARY BLOCK */}
            {!redesign && shoppingItems.length > 0 && viewMode !== 'buyAgain' && (
              !isPremium ? (
              <TouchableOpacity activeOpacity={0.8} onPress={() => (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'shopping.budget_price_counting', requiredPlan: 'premium', returnRoute: 'Main', returnParams: { screen: 'ShoppingList' } })}>
                <Card style={styles.summaryCard} padding={spacing.lg}>
                  <Text style={[styles.summaryLabel, { color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.sm }]}>{t('shopping.summary.progress') || 'Progress'} · {t('shoppingList.estimatedTotal') || 'Estimated total'}</Text>
                  <View style={{ alignItems: 'center' }}>
                    <HoloHologram size={56} intensity={0.7} interactive={false} animationState="idle" />
                    <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 15, marginTop: spacing.sm }}>{t('pricing.upgradePlan', 'Upgrade my Plan!')}</Text>
                  </View>
                </Card>
              </TouchableOpacity>
              ) : (
              <Card style={styles.summaryCard} padding={spacing.md}>
                {/* Progress Row */}
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                    {t('shopping.summary.progress') || 'Progress'}
                  </Text>
                  <Text style={[styles.summaryValue, { color: colors.text }]}>
                    {completionProgress.completed}/{completionProgress.total} ({completionProgress.percentage}%)
                  </Text>
                </View>
                {/* Estimated / Actual Total Row */}
                {showEstimatedPrices && !estimateResult && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={runEstimate}
                    disabled={isEstimating}
                    accessibilityRole="button"
                    style={[styles.summaryRow, { borderTopWidth: 1, borderTopColor: dividerColor }]}
                  >
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                      {t('shoppingList.estimatedTotal') || 'Estimated total'}
                    </Text>
                    {isEstimating ? (
                      <ActivityIndicator size="small" color={colors.deepTurquoise} />
                    ) : (
                      <FitText
                        style={[styles.summaryValueAction, { color: colors.deepTurquoise }]}
                        numberOfLines={2}
                      >
                        {t('shoppingList.tapToEstimate', 'Tap to calculate')}
                      </FitText>
                    )}
                  </TouchableOpacity>
                )}
                {showEstimatedPrices && estimateResult && (
                  <TouchableOpacity activeOpacity={0.7} onPress={openActualPriceModal} style={[styles.summaryRow, { borderTopWidth: 1, borderTopColor: dividerColor }]}>
                    <View>
                      <View style={styles.summaryLabelRow}>
                        <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                          {manualTotalMinor != null
                            ? t('shoppingList.actualTotal', 'Actual total')
                            : (t('shoppingList.estimatedTotal') || 'Estimated total')}
                        </Text>
                        <Pressable
                          ref={actualTotalInfoIconRef}
                          onPress={openActualTotalInfo}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityRole="button"
                          accessibilityLabel={t('shoppingList.totalInfoBase', 'Estimated total is based on average food prices in your country. If you bought cheaper — Holo is very proud of you!')}
                        >
                          <View
                            style={[
                              styles.totalInfoIcon,
                              { borderColor: isLight ? 'rgba(50,192,181,0.5)' : 'rgba(50,192,181,0.45)' },
                            ]}
                          >
                            <Text style={[styles.totalInfoIconText, { color: colors.deepTurquoise }]}>i</Text>
                          </View>
                        </Pressable>
                      </View>
                      {manualTotalMinor != null && (
                        <Text style={[styles.missingPriceHint, { color: colors.textTertiary }]}>
                          {t('shoppingList.estimatedLabel', 'Estimated')} ~{formattedEstimate}
                        </Text>
                      )}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[styles.summaryValueHighlight, { color: colors.deepTurquoise }]}>
                        {manualTotalMinor != null ? formattedActualTotal : `~${formattedEstimate}`}
                      </Text>
                      <Ionicons name="create-outline" size={15} color={colors.textTertiary} />
                    </View>
                  </TouchableOpacity>
                )}
                {/* Budget Row */}
                {budgetStatus && (
                  <View style={[styles.summaryRow, { borderTopWidth: 1, borderTopColor: dividerColor }]}>
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                      {t('shopping.summary.budget') || 'Budget'}
                    </Text>
                    <Text style={[styles.summaryValue, { color: budgetStatus.isOver ? '#FF6B6B' : colors.deepTurquoise }]}>
                      {budgetStatus.label}
                    </Text>
                  </View>
                )}
                {/* Remaining Row */}
                {completionProgress.remaining > 0 && (
                  <View style={[styles.summaryRow, { borderTopWidth: 1, borderTopColor: dividerColor }]}>
                    <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                      {t('shopping.summary.remaining') || 'Remaining'}
                    </Text>
                    <Text style={[styles.summaryValue, { color: colors.text }]}>
                      {completionProgress.remaining} {t('shopping.hero.items') || 'items'}
                    </Text>
                  </View>
                )}
                {/* Clear List Action */}
                {currentListId && shoppingItems.length > 0 && (
                  <TouchableOpacity
                    style={[styles.clearListButton, { borderTopWidth: 1, borderTopColor: dividerColor }]}
                    onPress={handleClearList}
                  >
                    <Ionicons name="trash-outline" size={14} color="#FF6B6B" />
                    <Text style={[styles.clearListText, { color: '#FF6B6B' }]}>
                      {t('shoppingList.clearList') || 'Clear list'}
                    </Text>
                  </TouchableOpacity>
                )}
              </Card>
              )
            )}

            {/* ACTUAL TOTAL INFO TOOLTIP */}
            <Modal
              visible={actualTotalInfoVisible}
              transparent={true}
              animationType="none"
              onRequestClose={closeActualTotalInfo}
            >
              <Pressable style={styles.totalInfoOverlay} onPress={closeActualTotalInfo}>
                <Animated.View
                  style={[
                    styles.totalInfoTooltip,
                    actualTotalInfoAnchor?.showAbove
                      ? { bottom: actualTotalInfoAnchor.offset }
                      : { top: actualTotalInfoAnchor?.offset ?? 0 },
                    { opacity: actualTotalInfoOpacity },
                  ]}
                >
                  <View style={styles.totalInfoClip}>
                    {Platform.OS === 'ios' ? (
                      <BlurView intensity={50} tint={isLight ? 'light' : 'dark'}>
                        <View style={[styles.totalInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(18,18,18,0.55)' }]}>
                          {actualTotalInfoText}
                        </View>
                      </BlurView>
                    ) : (
                      <View style={[styles.totalInfoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(24,26,28,0.97)' }]}>
                        {actualTotalInfoText}
                      </View>
                    )}
                  </View>
                </Animated.View>
              </Pressable>
            </Modal>

            {/* BUDGET MODAL */}
            <Modal
              visible={showBudgetModal}
              transparent={true}
              animationType="slide"
              onRequestClose={() => setShowBudgetModal(false)}
            >
              <KeyboardAvoidingView
                style={styles.keyboardAvoid}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              >
              <Pressable style={styles.budgetModalOverlay} onPress={() => setShowBudgetModal(false)}>
                <Pressable style={[styles.budgetModalContent, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]} onPress={(e) => e.stopPropagation()}>
                  <Text style={[styles.budgetModalTitle, { color: colors.text }]}>
                    {t('shopping.budget.title') || 'Set budget target'}
                  </Text>
                  <Text style={[styles.budgetModalSubtitle, { color: colors.textSecondary }]}>
                    {t('shopping.budget.subtitle') || 'Track spending against your target'}
                  </Text>
                  <View style={styles.budgetPresetsRow}>
                    {budgetPresets.map(preset => (
                      <TouchableOpacity
                        key={preset}
                        style={[
                          styles.budgetPresetChip,
                          {
                            backgroundColor: budgetTarget === preset ? colors.deepTurquoise : (isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)'),
                            borderColor: budgetTarget === preset ? colors.deepTurquoise : colors.divider,
                          },
                        ]}
                        onPress={() => {
                          if (budgetTarget === preset) {
                            setBudgetTarget(null);
                            setCustomBudgetAmount('');
                            setShowBudgetModal(false);
                          } else {
                            setCustomBudgetAmount('');
                            handleBudgetSet(preset);
                          }
                        }}
                      >
                        <Text style={[styles.budgetPresetText, { color: budgetTarget === preset ? '#FFFFFF' : colors.text }]}>
                          {formatPrice(preset, userCurrencyCode)}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.budgetCustomRow}>
                    <Text style={[styles.budgetCustomLabel, { color: colors.textSecondary }]}>
                      {t('shopping.budget.customAmount') || 'Custom amount'}
                    </Text>
                    <View style={[styles.budgetCustomInputContainer, { borderColor: colors.divider, backgroundColor: isLight ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.06)' }]}>
                      <Text style={[styles.budgetCustomCurrency, { color: colors.textSecondary }]}>
                        {getCurrencyInfo(userCurrencyCode).symbol}
                      </Text>
                      <TextInput
                        style={[styles.budgetCustomInput, { color: colors.text }]}
                        placeholder="0"
                        placeholderTextColor={colors.textSecondary}
                        keyboardType="numeric"
                        value={customBudgetAmount}
                        onChangeText={setCustomBudgetAmount}
                        onSubmitEditing={() => {
                          const val = parseFloat(customBudgetAmount);
                          if (val > 0) {
                            handleBudgetSet(val);
                          }
                        }}
                      />
                      {customBudgetAmount.length > 0 && (
                        <TouchableOpacity
                          style={[styles.budgetCustomSetBtn, { backgroundColor: colors.deepTurquoise }]}
                          onPress={() => {
                            const val = parseFloat(customBudgetAmount);
                            if (val > 0) {
                              handleBudgetSet(val);
                            }
                          }}
                        >
                          <Text style={styles.budgetCustomSetText}>
                            {t('shopping.budget.set') || 'Set'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  {budgetTarget != null && (
                    <TouchableOpacity
                      style={styles.budgetClearBtn}
                      onPress={() => { setBudgetTarget(null); setCustomBudgetAmount(''); setShowBudgetModal(false); }}
                    >
                      <Text style={[styles.budgetClearText, { color: colors.textSecondary }]}>
                        {t('shopping.budget.clear') || 'Remove budget'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </Pressable>
              </Pressable>
              </KeyboardAvoidingView>
            </Modal>

            {/* ACTUAL PRICE MODAL — manually set the real receipt total */}
            <Modal
              visible={showActualPriceModal}
              transparent={true}
              animationType="slide"
              onRequestClose={() => setShowActualPriceModal(false)}
            >
              <KeyboardAvoidingView
                style={styles.keyboardAvoid}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              >
              <Pressable style={styles.budgetModalOverlay} onPress={() => setShowActualPriceModal(false)}>
                <Pressable style={[styles.budgetModalContent, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]} onPress={(e) => e.stopPropagation()}>
                  <Text style={[styles.budgetModalTitle, { color: colors.text }]}>
                    {t('shoppingList.actualPriceTitle', 'Actual amount paid')}
                  </Text>
                  <Text style={[styles.budgetModalSubtitle, { color: colors.textSecondary }]}>
                    {t('shoppingList.actualPriceSubtitle', 'Enter the real total from your receipt')}
                  </Text>
                  {!!formattedEstimate && (
                    <Text style={[styles.budgetModalSubtitle, { color: colors.textTertiary, marginTop: -spacing.xs }]}>
                      {t('shoppingList.estimatedLabel', 'Estimated')} ~{formattedEstimate}
                    </Text>
                  )}
                  <View style={styles.budgetCustomRow}>
                    <Text style={[styles.budgetCustomLabel, { color: colors.textSecondary }]}>
                      {t('shoppingList.actualAmount', 'Amount')} ({userCurrencyCode})
                    </Text>
                    <View style={[styles.budgetCustomInputContainer, { borderColor: colors.divider, backgroundColor: isLight ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.06)' }]}>
                      <Text style={[styles.budgetCustomCurrency, { color: colors.textSecondary }]}>
                        {getCurrencyInfo(userCurrencyCode).symbol}
                      </Text>
                      <TextInput
                        style={[styles.budgetCustomInput, { color: colors.text }]}
                        placeholder="0"
                        placeholderTextColor={colors.textSecondary}
                        keyboardType="decimal-pad"
                        value={actualPriceInput}
                        onChangeText={setActualPriceInput}
                        autoFocus
                        selectTextOnFocus
                        onSubmitEditing={() => {
                          const val = parseFloat(actualPriceInput.replace(',', '.'));
                          if (val > 0) handleSetActualTotal(val);
                        }}
                      />
                      {actualPriceInput.length > 0 && (
                        <TouchableOpacity
                          style={[styles.budgetCustomSetBtn, { backgroundColor: colors.deepTurquoise }]}
                          onPress={() => {
                            const val = parseFloat(actualPriceInput.replace(',', '.'));
                            if (val > 0) handleSetActualTotal(val);
                          }}
                        >
                          <Text style={styles.budgetCustomSetText}>
                            {t('shoppingList.save', 'Save')}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  {manualTotalMinor != null && (
                    <TouchableOpacity
                      style={styles.budgetClearBtn}
                      onPress={handleClearActualTotal}
                    >
                      <Text style={[styles.budgetClearText, { color: colors.textSecondary }]}>
                        {t('shoppingList.useEstimate', 'Use estimate instead')}
                      </Text>
                    </TouchableOpacity>
                  )}
                </Pressable>
              </Pressable>
              </KeyboardAvoidingView>
            </Modal>

            {/* HOLO SUGGESTIONS — full Holo chat scoped to the shopping list
                (replaces the old bottom sheet; same layout as the recipe
                Holo Assistant, presented as a full-screen modal). */}
            <Modal
              visible={showAISuggestionsModal}
              animationType="slide"
              presentationStyle="fullScreen"
              onRequestClose={() => setShowAISuggestionsModal(false)}
            >
              {/* SafeAreaProvider is required inside the Modal — without it the
                  panel's SafeAreaView gets no insets and the header renders
                  under the status bar / Dynamic Island. */}
              <SafeAreaProvider>
                <ShoppingChatPanel
                  key={holoChatSession}
                  items={chatShoppingItems}
                  listId={currentList?.id ?? null}
                  estimatedTotalText={formattedEstimate}
                  estimatedTotalMinor={estimateResult?.totalMinor ?? null}
                  countryCode={userCountryCode}
                  budget={budgetTarget}
                  currencyCode={userCurrencyCode}
                  translateProductName={translateProductName}
                  onApplyProposal={handleApplyChatProposal}
                  onClose={() => setShowAISuggestionsModal(false)}
                />
                {/* Holo prompt host — on iOS the root host cannot present a
                    dialog above this fullScreen modal, so the delete
                    confirmation the trash icon fires never appeared here and
                    instead surfaced over the shopping list once this modal
                    closed. `enabled` hands prompts back to the root host as
                    soon as the modal starts closing. */}
                <HoloPrompt nested enabled={showAISuggestionsModal} />
              </SafeAreaProvider>
            </Modal>

            {/* AI SUGGESTIONS LOADING OVERLAY */}
            <HoloScanLoadingOverlay
              visible={aiSuggestionsLoading}
              mainText={t('shopping.aiSuggestions.generating', 'Holo optimizing your list')}
              hintText={t('shopping.aiSuggestions.generatingSubtext', 'Holo is analyzing your shopping list')}
            />

            {/* AI SUGGESTIONS RESULT MODAL */}
            <Modal
              visible={showAIResultModal}
              transparent={false}
              animationType="slide"
              onRequestClose={() => { setShowAIResultModal(false); setAiResultData(null); }}
              presentationStyle="fullScreen"
            >
              <ScreenBackground>
                <View style={[styles.modalFullContainer, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
                  <View style={styles.modalHeader}>
                    <TouchableOpacity onPress={() => { setShowAIResultModal(false); setAiResultData(null); }} style={styles.modalBackButton}>
                      <Ionicons name="arrow-back" size={24} color={colors.text} />
                    </TouchableOpacity>
                    <FitText style={[styles.modalTitle, { color: colors.text }]} numberOfLines={1}>
                      {aiResultData ? getAIModeLabel(aiResultData.mode) : t('shopping.aiSuggestions.title') || 'Holo Suggestions'}
                    </FitText>
                    <View style={styles.modalPlaceholder} />
                  </View>

                  {aiResultData && (
                    <>
                      <View style={styles.aiResultSummaryContainer}>
                        <View style={[styles.aiResultSummaryCard, { backgroundColor: accentSurface, borderColor: colors.deepTurquoise + '30' }]}>
                          <Ionicons name="sparkles" size={18} color={colors.deepTurquoise} />
                          <Text style={[styles.aiResultSummaryText, { color: colors.text }]}>
                            {aiResultData.summary}
                          </Text>
                        </View>
                        {aiResultData.estimatedSavings && (
                          <Text style={[styles.aiResultSavings, { color: colors.deepTurquoise }]}>
                            {aiResultData.estimatedSavings}
                          </Text>
                        )}
                      </View>

                      <ScrollView style={styles.modalScrollView} showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalScrollViewContent}>
                        <Card style={styles.modalListCard} padding={spacing.md}>
                          {aiResultData.items.map((item, index) => {
                            const actionColor = item.action === 'add' ? '#4CAF50'
                              : item.action === 'remove' ? '#FF6B6B'
                              : item.action === 'replace' ? '#FF9800'
                              : colors.deepTurquoise;
                            const actionLabel = item.action === 'add' ? t('shopping.aiSuggestions.actionAdd', 'New')
                              : item.action === 'remove' ? t('shopping.aiSuggestions.actionRemove', 'Remove')
                              : item.action === 'replace' ? t('shopping.aiSuggestions.actionReplace', 'Replace')
                              : t('shopping.aiSuggestions.actionKeep', 'Keep');
                            const productIcon = getProductIcon(item.name, item.category || '');
                            const isRemoved = item.action === 'remove';

                            return (
                              <View
                                key={`ai_${index}_${item.name}`}
                                style={[
                                  styles.listRow,
                                  index < aiResultData.items.length - 1 && [styles.rowDivider, { borderColor: dividerColor }],
                                ]}
                              >
                                <View style={[styles.itemEmojiContainer, { backgroundColor: isLight ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.05)', opacity: isRemoved ? 0.4 : 1 }]}>
                                  <HoloEmoji emoji={productIcon} name={item.name} size={28} />
                                </View>
                                <View style={styles.listInfo}>
                                  <Text
                                    style={[
                                      styles.itemName,
                                      {
                                        color: colors.text,
                                        textDecorationLine: isRemoved ? 'line-through' : 'none',
                                        opacity: isRemoved ? 0.5 : 1,
                                      },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {translateProductName(item.name)}
                                  </Text>
                                  <View style={styles.itemMetaRow}>
                                    <View style={[styles.qtyBadge, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.08)' }]}>
                                      <Text style={[styles.qtyBadgeText, { color: colors.textSecondary }]}>
                                        {item.unit && item.unit !== 'pieces' && item.unit !== 'pcs'
                                          ? `${item.quantity} ${translateUnit ? translateUnit(item.unit) : item.unit}`
                                          : `× ${item.quantity}`}
                                      </Text>
                                    </View>
                                    {item.category && (
                                      <Text style={[styles.categoryBadge, { color: colors.mintTeal }]} numberOfLines={1}>
                                        {formatCategoryName(item.category, t)}
                                      </Text>
                                    )}
                                    <View style={[styles.aiActionBadge, { backgroundColor: actionColor + '18' }]}>
                                      <Text style={[styles.aiActionBadgeText, { color: actionColor }]}>
                                        {actionLabel}
                                      </Text>
                                    </View>
                                  </View>
                                  {item.reason && (
                                    <Text style={[styles.aiResultItemReason, { color: colors.textSecondary }]} numberOfLines={2}>
                                      {item.reason}
                                    </Text>
                                  )}
                                </View>
                              </View>
                            );
                          })}
                        </Card>
                      </ScrollView>

                      <View style={styles.aiResultActions}>
                        <TouchableOpacity
                          style={[styles.aiResultActionBtn, { backgroundColor: colors.deepTurquoise }]}
                          onPress={() => handleApplyAIResult('replace')}
                        >
                          <Ionicons name="swap-horizontal" size={18} color="#FFFFFF" />
                          <Text style={styles.aiResultActionBtnText}>
                            {t('shopping.aiSuggestions.replaceList', 'Replace List')}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.aiResultActionBtn, { backgroundColor: isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.25)', borderWidth: 1, borderColor: colors.deepTurquoise + '40' }]}
                          onPress={() => handleApplyAIResult('merge')}
                        >
                          <Ionicons name="git-merge-outline" size={18} color={colors.deepTurquoise} />
                          <Text style={[styles.aiResultActionBtnTextAlt, { color: colors.deepTurquoise }]}>
                            {t('shopping.aiSuggestions.mergeList', 'Merge Changes')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  )}
                </View>
              </ScreenBackground>
            </Modal>

            {/* BUDGET RESULT MODAL */}
            <Modal
              visible={showBudgetResultModal}
              transparent={true}
              animationType="slide"
              onRequestClose={() => setShowBudgetResultModal(false)}
            >
              <Pressable style={styles.budgetModalOverlay} onPress={() => setShowBudgetResultModal(false)}>
                <Pressable style={[styles.budgetModalContent, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]} onPress={(e) => e.stopPropagation()}>
                  {(() => {
                    const budgetVal = pendingBudgetValue || budgetTarget;
                    const estimatedTotal = estimateResult ? fromMinor(estimateResult.totalMinor, estimateResult.currency) : 0;
                    const isOver = budgetVal != null && estimatedTotal > budgetVal;
                    const diff = budgetVal != null ? Math.abs(estimatedTotal - budgetVal) : 0;
                    const diffFormatted = formatPrice(diff, userCurrencyCode);

                    return (
                      <>
                        <View style={styles.aiModalHeader}>
                          <Ionicons
                            name={isOver ? 'alert-circle' : 'checkmark-circle'}
                            size={22}
                            color={isOver ? '#FF6B6B' : '#4CAF50'}
                          />
                          <Text style={[styles.aiModalTitle, { color: colors.text }]}>
                            {isOver
                              ? t('shopping.budget.overBudgetTitle', 'Over Budget')
                              : t('shopping.budget.withinBudgetTitle', 'Within Budget')}
                          </Text>
                        </View>

                        <View style={styles.budgetResultSummary}>
                          <View style={styles.budgetResultRow}>
                            <Text style={[styles.budgetResultLabel, { color: colors.textSecondary }]}>
                              {t('shopping.budget.yourBudget', 'Your budget')}
                            </Text>
                            <Text style={[styles.budgetResultValue, { color: colors.text }]}>
                              {formatPrice(budgetVal || 0, userCurrencyCode)}
                            </Text>
                          </View>
                          <View style={styles.budgetResultRow}>
                            <Text style={[styles.budgetResultLabel, { color: colors.textSecondary }]}>
                              {t('shopping.budget.estimatedTotal', 'Estimated total')}
                            </Text>
                            <Text style={[styles.budgetResultValue, { color: colors.text }]}>
                              {formattedEstimate || formatPrice(estimatedTotal, userCurrencyCode)}
                            </Text>
                          </View>
                          <View style={[styles.budgetResultRow, { borderTopWidth: 1, borderTopColor: dividerColor, paddingTop: 10, marginTop: 4 }]}>
                            <Text style={[styles.budgetResultLabel, { color: isOver ? '#FF6B6B' : '#4CAF50', fontWeight: '600' }]}>
                              {isOver
                                ? t('shopping.budget.overBy', 'Over by')
                                : t('shopping.budget.underBy', 'Under by')}
                            </Text>
                            <Text style={[styles.budgetResultValue, { color: isOver ? '#FF6B6B' : '#4CAF50', fontWeight: '700' }]}>
                              {diffFormatted}
                            </Text>
                          </View>
                        </View>

                        {isOver ? (
                          <View style={styles.budgetResultActions}>
                            <Text style={[styles.budgetResultHint, { color: colors.textSecondary }]}>
                              {t('shopping.budget.overHint', 'Try optimizing your list to fit your budget:')}
                            </Text>
                            <TouchableOpacity
                              style={[styles.budgetResultActionBtn, { backgroundColor: accentSurface, borderColor: colors.deepTurquoise + '30' }]}
                              onPress={() => {
                                setShowBudgetResultModal(false);
                                if (shoppingItems.length > 0) {
                                  setTimeout(() => handleAISuggestionMode('essentials'), 300);
                                }
                              }}
                            >
                              <Ionicons name="basket-outline" size={18} color={colors.deepTurquoise} />
                              <Text style={[styles.budgetResultActionBtnText, { color: colors.deepTurquoise }]}>
                                {t('shopping.aiSuggestions.goals.essentials.title') || 'Essentials Only'}
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.budgetResultActionBtn, { backgroundColor: accentSurface, borderColor: colors.deepTurquoise + '30' }]}
                              onPress={() => {
                                setShowBudgetResultModal(false);
                                if (shoppingItems.length > 0) {
                                  setTimeout(() => handleAISuggestionMode('cheaper'), 300);
                                }
                              }}
                            >
                              <Ionicons name="trending-down-outline" size={18} color={colors.deepTurquoise} />
                              <Text style={[styles.budgetResultActionBtnText, { color: colors.deepTurquoise }]}>
                                {t('shopping.aiSuggestions.goals.cheaper.title') || 'Budget-Friendly List'}
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.budgetResultActionBtn, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)', borderColor: colors.divider }]}
                              onPress={() => setShowBudgetResultModal(false)}
                            >
                              <Text style={[styles.budgetResultActionBtnText, { color: colors.textSecondary }]}>
                                {t('shopping.budget.keepCurrent', 'Keep current list')}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <View style={styles.budgetResultActions}>
                            <View style={[styles.budgetResultSuccessNote, { backgroundColor: 'rgba(76, 175, 80, 0.08)', borderColor: 'rgba(76, 175, 80, 0.2)' }]}>
                              <Ionicons name="checkmark-circle" size={16} color="#4CAF50" />
                              <Text style={[styles.budgetResultSuccessText, { color: '#4CAF50' }]}>
                                {t('shopping.budget.fitsMessage', 'Your shopping list fits within your budget.')}
                              </Text>
                            </View>
                            <TouchableOpacity
                              style={[styles.budgetResultActionBtn, { backgroundColor: colors.deepTurquoise }]}
                              onPress={() => setShowBudgetResultModal(false)}
                            >
                              <Text style={[styles.budgetResultActionBtnText, { color: '#FFFFFF' }]}>
                                {t('common.done') || 'Done'}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </>
                    );
                  })()}
                </Pressable>
              </Pressable>
            </Modal>

            {redesign && dailyBubble && !bubblesOpen && viewMode === 'list' ? (
              <ShoppingDailyBubble
                bubble={toBubbleView(dailyBubble)}
                moreLabel={dailyMore > 0 ? t('shoppingV3.bubbles.more', { count: dailyMore }) : null}
                dismissA11y={t('shoppingV3.bubbles.dismiss')}
                onAction={(b) => {
                  if (onBubbleAction(b)) setDailyBubbleId(null);
                }}
                onDismiss={() => {
                  const id = dailyBubble.id;
                  setDailyBubbleId(null);
                  updateBubbleState((s) => markDismissed(s, id, Date.now()));
                }}
                style={[styles.v3DailyBubble, { top: insets.top + spacing.md + headerHeight + V3_HEADER_GAP + V3_DAILY_OVERLAP }]}
              />
            ) : null}
          </KeyboardAwareScrollView>

          {redesign ? null : <ScrollArrows {...arrowProps} />}

          {redesign ? (
            <>
              {scrolled ? (
                Platform.OS === 'ios' ? (
                  <BlurView
                    intensity={40}
                    tint={isLight ? 'light' : 'dark'}
                    pointerEvents="none"
                    style={[styles.v3StatusStrip, { height: insets.top }]}
                    testID="shopping-status-strip"
                  />
                ) : (
                  <View
                    pointerEvents="none"
                    style={[styles.v3StatusStrip, { height: insets.top, backgroundColor: colors.background + 'E6' }]}
                    testID="shopping-status-strip"
                  />
                )
              ) : null}

              {inStoreOn && shoppingItems.length > 0 ? (
                <InStoreActions
                  bottom={inStoreActionsBottom}
                  notFoundLabel={t('shoppingV3.store.notFound')}
                  doneLabel={t('shoppingV3.store.done')}
                  picking={storePicking}
                  cancelLabel={t('shoppingV3.store.cancelPick')}
                  onNotFound={() => setStorePicking((p) => !p)}
                  onDone={onStoreDone}
                />
              ) : null}
              {buyAgainOn && buyAgainToast ? (
                <BuyAgainToast key={buyAgainToast.id} text={buyAgainToast.text} undoLabel={t('shoppingV3.buyAgain.toast.undo')} onUndo={buyAgainToast.undo} bottom={startShoppingBottom} />
              ) : null}
              {buyAgainOn ? renderBuyAgainSheet() : null}

              <ShoppingHoloBubbles
                visible={bubblesOpen}
                anchor={bubbleAnchor}
                bubbles={shownBubbles.map(toBubbleView)}
                askLabel={t('shoppingV3.bubbles.ask')}
                closeHint={t('shoppingV3.bubbles.closeHint')}
                closeA11y={t('shoppingV3.bubbles.close')}
                holo={
                  <View style={[styles.heroHoloButton, styles.v3HoloOverlay, { marginTop: 0, backgroundColor: v3HoloDiscBg, borderColor: colors.deepTurquoise, shadowColor: colors.deepTurquoise }]}>
                    <HoloHologram size={42} intensity={0.7} interactive={false} animationState="idle" imageSource={require('@/assets/holo/holo_shopping.png')} />
                  </View>
                }
                onAsk={askHolo}
                onAction={onBubbleAction}
                onClose={() => setBubblesOpen(false)}
              />

              <ShoppingMoreMenu visible={moreMenuOpen} items={moreMenuItems} onClose={() => setMoreMenuOpen(false)} anchor={{ top: insets.top + spacing.md + spacing.xs + V3_MENU_TOP + V3_MENU_SIZE + spacing.sm, right: V3_GUTTER }} />

              <BudgetReviewSheet state={budgetSheet} onClose={() => setBudgetSheet(null)} onApply={applySwaps} />
            </>
          ) : null}

          {/* Add to Inventory Preview Modal - matching AddShoppingManualReviewScreen UI */}
          <Modal
            visible={showAddToInventoryModal}
            transparent={false}
            animationType="slide"
            onRequestClose={() => setShowAddToInventoryModal(false)}
            presentationStyle="fullScreen"
          >
            <ScreenBackground>
              <KeyboardAvoidingView
                style={styles.keyboardAvoid}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              >
              <View style={[styles.modalFullContainer, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
                {/* Header */}
                <View style={styles.modalHeader}>
                  <TouchableOpacity onPress={() => setShowAddToInventoryModal(false)} style={styles.modalBackButton}>
                    <Ionicons name="arrow-back" size={24} color={colors.text} />
                  </TouchableOpacity>
                  <Text style={[styles.modalTitle, { color: colors.text }]}>
                    {t('shoppingList.reviewItems') || 'Review Items'}
                  </Text>
                  <View style={styles.modalPlaceholder} />
                </View>
                
                {/* Item count */}
                <View style={styles.modalCountContainer}>
                  <Text style={[styles.modalCountText, { color: colors.textSecondary }]}>
                    {t('manualAdd.itemCount', '{{count}} items', { count: editableItems.length })}
                  </Text>
                </View>
                
                <ScrollView 
                  style={styles.modalScrollView} 
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.modalScrollViewContent}
                  keyboardShouldPersistTaps="handled"
                >
                  <Card style={styles.modalListCard} padding={spacing.md}>
                    {editableItems.map((item, index) => (
                      <ReviewItemRow
                        key={item.id}
                        // Exactly how the Home page resolves the icon for the
                        // card this product is about to become, so the preview
                        // can never show one emoji and the fridge another.
                        emoji={resolveProductEmoji(item.name, item.category, item.emoji)}
                        name={translateProductName(item.name)}
                        quantityLabel={formatWithUnit(item.quantity, item.unit)}
                        location={item.location}
                        expiryLabel={formatExpiryBadgeDate(item.expiration_date)}
                        canSetExpiry={!removedExpiryIds.has(item.id)}
                        setExpiryLabel={t('manualAdd.setExpiry', 'Set expiry')}
                        removeExpiryAccessibilityLabel={t('common.removeExpiryDate', 'Remove expiry date')}
                        showDivider={index < editableItems.length - 1}
                        onPress={() => setEditingInventoryItemId(item.id)}
                        onRemove={() => removeEditableItem(item.id)}
                        onPressExpiry={() => openExpiryPickerForItem(item)}
                        onRemoveExpiry={() => removeExpiryForEditableItem(item.id)}
                      />
                    ))}
                  </Card>
                </ScrollView>
                
                {/* Bottom button. It used to end up floating mid-screen on top
                    of the ✓ keyboard bar: the rows carried an inline quantity
                    field, and the KeyboardAvoidingView above lifted this button
                    along with the field it was making room for. The rows are
                    read-only now and the quantity is typed in the editor, so
                    nothing on this screen raises a keyboard any more.
                    TODO: should an inline field ever return here, hide this
                    button with the keyboard the way AddShoppingManualReviewScreen
                    does — and extract that pair into a shared
                    `useKeyboardHiddenDock` hook next to `useKeyboardVisible`
                    rather than growing a third copy. */}
                <View style={styles.modalActions}>
                  <TouchableOpacity
                    onPress={confirmAddToInventory}
                    disabled={editableItems.length === 0}
                    style={[
                      styles.modalSaveButton,
                      { backgroundColor: colors.deepTurquoise },
                      editableItems.length === 0 && styles.modalSaveButtonDisabled,
                    ]}
                  >
                    <Text style={[
                      styles.modalSaveButtonText,
                      editableItems.length === 0 && styles.modalSaveButtonTextDisabled,
                    ]}>
                      {editableItems.length > 0
                        ? t('shoppingList.addToFridge', { count: editableItems.length })
                        : t('shopping.addToFridge.button', 'Add to Fridge')
                      }
                    </Text>
                  </TouchableOpacity>
                </View>
                
                {/* Per-item editor — the compact row's chevron opens this, and
                    everything the row used to spell out inline lives in it. */}
                <AddToFridgeItemEditorModal
                  visible={editingInventoryItem !== null}
                  item={editingInventoryItem}
                  onSave={saveEditedInventoryItem}
                  onClose={() => setEditingInventoryItemId(null)}
                />

                {/* Day/Month Expiry Date Picker Modal - INSIDE the Add to Inventory modal */}
                <Modal
                  visible={showDatePickerForItem !== null}
                  transparent={true}
                  animationType="slide"
                  onRequestClose={() => setShowDatePickerForItem(null)}
                >
                  <TouchableOpacity
                    style={styles.datePickerModal}
                    activeOpacity={1}
                    onPress={() => setShowDatePickerForItem(null)}
                  >
                    <TouchableOpacity
                      activeOpacity={1}
                      onPress={(e) => e.stopPropagation()}
                      style={[styles.datePickerContainer, { backgroundColor: isLight ? '#FFFFFF' : colors.charcoal }]}
                    >
                      {/* Header */}
                      <View style={[styles.datePickerHeader, { borderBottomColor: colors.divider }]}>
                        <TouchableOpacity
                          onPress={() => {
                            if (showDatePickerForItem) {
                              updateEditableItem(showDatePickerForItem, 'expiration_date', null);
                              setRemovedExpiryIds(prev => markExpiryRemoved(prev, showDatePickerForItem));
                            }
                            setShowDatePickerForItem(null);
                          }}
                          style={styles.datePickerCancelButton}
                        >
                          <Text style={[styles.datePickerButtonText, { color: colors.textSecondary }]}>{t('inventory.datePicker.clear', 'Clear')}</Text>
                        </TouchableOpacity>
                        <Text style={[styles.datePickerTitle, { color: colors.text }]}>{t('manualAdd.expiryDate', 'Expiry Date')}</Text>
                        <TouchableOpacity
                          onPress={() => {
                            if (showDatePickerForItem) {
                              // Auto-determine year: use current year, or next year if the date has already passed
                              const now = new Date();
                              let year = now.getFullYear();
                              const candidateDate = new Date(year, selectedMonth, selectedDay);
                              if (candidateDate < now) {
                                year = year + 1;
                              }
                              const expiryDate = new Date(year, selectedMonth, selectedDay);
                              updateEditableItem(showDatePickerForItem, 'expiration_date', expiryDate.toISOString().split('T')[0]);
                              setRemovedExpiryIds(prev => unmarkExpiryRemoved(prev, showDatePickerForItem));
                            }
                            setShowDatePickerForItem(null);
                          }}
                          style={styles.datePickerClearButton}
                        >
                          <Text style={[styles.datePickerButtonText, { color: colors.deepTurquoise }]}>{t('inventory.datePicker.done', 'Done')}</Text>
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
                          <ScrollView
                            ref={dayScrollRef}
                            showsVerticalScrollIndicator={false}
                            snapToInterval={PICKER_ITEM_HEIGHT}
                            decelerationRate="fast"
                            onMomentumScrollEnd={(event) => {
                              const y = event.nativeEvent.contentOffset.y;
                              const index = Math.round(y / PICKER_ITEM_HEIGHT);
                              const day = Math.max(1, Math.min(31, index + 1));
                              setSelectedDay(day);
                            }}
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
                          </ScrollView>
                        </View>

                        {/* Month Picker */}
                        <View style={styles.pickerColumn}>
                          <ScrollView
                            ref={monthScrollRef}
                            showsVerticalScrollIndicator={false}
                            snapToInterval={PICKER_ITEM_HEIGHT}
                            decelerationRate="fast"
                            onMomentumScrollEnd={(event) => {
                              const y = event.nativeEvent.contentOffset.y;
                              const index = Math.round(y / PICKER_ITEM_HEIGHT);
                              const month = Math.max(0, Math.min(11, index));
                              setSelectedMonth(month);
                            }}
                            contentContainerStyle={styles.pickerScrollContent}
                            nestedScrollEnabled={true}
                          >
                            {MONTHS_SHORT.map((month, index) => (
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
                          </ScrollView>
                        </View>
                      </View>
                    </TouchableOpacity>
                  </TouchableOpacity>
                </Modal>
              </View>
              </KeyboardAvoidingView>
            </ScreenBackground>
          </Modal>
        </SafeAreaView>

        {/* SHOPPING NOTIFICATIONS MODAL */}
        <Modal
          visible={showNotifModal}
          animationType="slide"
          presentationStyle="fullScreen"
          onRequestClose={() => setShowNotifModal(false)}
        >
          {/* SafeAreaProvider is required inside the Modal — without it the
              top inset is 0 and the header slides under the status bar */}
          <SafeAreaProvider>
          <ScreenBackground>
            <SafeAreaView style={styles.notifSafeArea} edges={['top']}>
              <View style={styles.notifHeader}>
                <TouchableOpacity onPress={() => setShowNotifModal(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <Ionicons name="chevron-back" size={26} color={colors.text} />
                </TouchableOpacity>
                <Text style={[styles.notifHeaderTitle, { color: colors.text }]}>
                  {t('shopping.notifications.title') || 'Notifications'}
                </Text>
                <View style={styles.notifHeaderActions}>
                  {unreadSuggestionCount > 0 && (
                    <TouchableOpacity onPress={markAllSuggestionsRead} style={styles.notifHeaderBtn}>
                      <Ionicons name="checkmark-done-outline" size={22} color={colors.deepTurquoise} />
                    </TouchableOpacity>
                  )}
                  {enhancedSuggestions.length > 0 && (
                    <TouchableOpacity onPress={clearAllSuggestions} style={styles.notifHeaderBtn}>
                      <Text style={[styles.notifClearText, { color: colors.deepTurquoise }]}>
                        {t('notifications.clearAll', 'Clear All')}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {enhancedSuggestions.length === 0 ? (
                <View style={styles.notifEmpty}>
                  <Ionicons name="notifications-off-outline" size={48} color={colors.textSecondary} style={{ opacity: 0.5 }} />
                  <Text style={[styles.notifEmptyTitle, { color: colors.text }]}>
                    {t('shopping.notifications.empty') || 'No notifications'}
                  </Text>
                  <Text style={[styles.notifEmptySubtext, { color: colors.textSecondary }]}>
                    {t('shopping.notifications.emptySubtext') || "We'll notify you about low stock items and suggestions."}
                  </Text>
                </View>
              ) : (
                <ScrollView
                  contentContainerStyle={styles.notifList}
                  showsVerticalScrollIndicator={false}
                >
                  <Text style={[styles.notifSectionLabel, { color: colors.textSecondary }]}>
                    {t('shopping.notifications.suggestions') || 'SUGGESTIONS'}
                  </Text>
                  {enhancedSuggestions.map((suggestion) => {
                    const iconColor = suggestion.type === 'low_stock'
                      ? '#F5C156'
                      : suggestion.type === 'buy_again'
                        ? '#32C0B5'
                        : suggestion.type === 'family_update'
                          ? '#7B61FF'
                          : '#7EB7BF';
                    return (
                      <View
                        key={suggestion.id}
                        style={[
                          styles.notifCard,
                          {
                            backgroundColor: isLight ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.08)',
                            borderColor: isLight ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.1)',
                          },
                        ]}
                      >
                        <View style={[styles.notifIconCircle, { backgroundColor: iconColor + '18' }]}>
                          <Ionicons name={suggestion.icon as any} size={20} color={iconColor} />
                        </View>
                        <View style={styles.notifCardBody}>
                          <View style={styles.notifCardTitleRow}>
                            <FitText style={[styles.notifCardTitle, { color: colors.text }]} numberOfLines={2}>
                              {suggestion.title}
                            </FitText>
                            {!readSuggestionKeys.has(`${suggestion.type}:${suggestion.productKey ?? ''}`) && (
                              <View style={[styles.notifUnreadDot, { backgroundColor: isLight ? '#32C0B5' : '#FFD700' }]} />
                            )}
                          </View>
                          {suggestion.subtitle && (
                            <Text style={[styles.notifCardSubtitle, { color: colors.textSecondary }]} numberOfLines={1}>
                              {suggestion.subtitle}
                            </Text>
                          )}
                        </View>
                        <TouchableOpacity
                          style={[styles.notifAddBtn, { backgroundColor: colors.deepTurquoise }]}
                          onPress={() => {
                            const idx = suggestionItems.findIndex(si =>
                              si.productKey === suggestion.productKey ||
                              (suggestion.type === 'buy_again' && si.productKey === suggestion.productKey)
                            );
                            if (idx >= 0) {
                              handleAddSuggestion(idx);
                            } else if (suggestion.productKey) {
                              handleAddBuyAgainItem(suggestion.productKey, suggestion.category || INVENTORY_CATEGORIES.VEGETABLES_FRUITS);
                            }
                            setShowNotifModal(false);
                          }}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.notifAddBtnText}>
                            {t('shopping.addToList') || 'Add to list'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </ScrollView>
              )}
            </SafeAreaView>
          </ScreenBackground>
          </SafeAreaProvider>
        </Modal>
        <TrainerBubbleHost page={{ place: 'shopping' }} />
      </ScreenBackground>
    </Wrapper>
  );
};

const styles = StyleSheet.create({
  // S18 (shopping_v2): empty line under the filters. New element, no existing style changed.
  v2FilterEmpty: { ...textStyles.caption, marginBottom: spacing.md },
  // Redesign (shopping_v2) — sizes measured on screens 01/02/07/08 (393 pt wide).
  v3Content: { paddingHorizontal: V3_GUTTER },
  v3HeaderSection: { marginBottom: V3_HEADER_GAP, paddingTop: spacing.xs },
  // Eyebrow + title at the Recipes / Profile header scale (9 Oct, one style across tabs):
  // caption 13 · letterSpacing 2.5 · 600, then h2 at 22/600. Line heights unchanged, so the
  // action row below still centres on the title.
  v3Kicker: { fontSize: 13, letterSpacing: 2.5, fontWeight: '600', marginBottom: 2 },
  v3Title: { ...textStyles.h2, fontSize: 22, fontWeight: '600', letterSpacing: -0.2 },
  // Sliders + Holo, both centred on the title line: kicker (16 + 2) + half of the 34 pt title = 35 → 50 pt row at 10.
  v3HeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: V3_MENU_TOP - 5 },
  v3MenuButton: { width: V3_MENU_SIZE, height: V3_MENU_SIZE, borderRadius: V3_MENU_SIZE / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  v3MenuButtonOpen: { shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.7, shadowRadius: 12, elevation: 6 },
  v3HoloDot: { position: 'absolute', top: 2, right: 2, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  v3HoloOverlay: { borderWidth: 2, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.55, shadowRadius: 12 },
  v3SegmentedControl: { flexDirection: 'row', padding: 4, borderRadius: borderRadius.round, marginBottom: spacing.md },
  // Same segment height and label as ui/SegmentedTabs (Profile: Progress · Plan · Settings).
  v3Segment: { flex: 1, height: 40, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  v3SegmentText: { ...textStyles.action },
  v3StoreAisleGap: { marginTop: spacing.lg },
  v3RecipeHint: { fontSize: 13, lineHeight: 18, marginBottom: spacing.md },
  v3BuyAgainKicker: { marginTop: spacing.sm, marginBottom: spacing.sm, marginLeft: 4 },
  v3EarlierShops: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingVertical: spacing.xs, paddingHorizontal: 4, marginBottom: spacing.md },
  v3EarlierShopsText: { fontSize: 13, fontWeight: '500' },
  v3AddRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  // "{n} ticked · Add to fridge ›": a quiet line above Start shopping (its own 14 pt top margin follows).
  v3TickedLine: { alignItems: 'center', paddingVertical: spacing.xs, marginTop: spacing.xs },
  // Mirrors StartShoppingBar typography: "{n} ticked" = its count (15/400), "Add to fridge ›" = its label (16/700).
  v3TickedText: { fontSize: 15, lineHeight: 21 },
  v3TickedLink: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  v3AddPill: {
    flex: 1,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  v3AddText: { fontSize: 16, flex: 1 }, // Recipes search input is 16
  v3RoundButton: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  v3EditBar: { flexDirection: 'row', alignItems: 'center', paddingBottom: spacing.sm, marginBottom: spacing.md, borderBottomWidth: 1 },
  v3EditDone: { marginLeft: spacing.md, paddingVertical: spacing.xs },
  v3DailyBubble: { position: 'absolute', left: V3_GUTTER + 28, right: V3_GUTTER, zIndex: 20, elevation: 20 },
  v3StatusStrip: { position: 'absolute', top: 0, left: 0, right: 0 },
  safeArea: {
    flex: 1,
  },
  keyboardAvoid: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    // SafeAreaView already handles the device inset, so only small breathing room is needed.
    paddingTop: spacing.md,
    paddingBottom: spacing['3xl'] + 120,
  },
  scrollView: {
    flex: 1,
    width: '100%',
  },

  fromAddItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -spacing.md,
    marginBottom: spacing.lg,
  },
  fromAddItemBackBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fromAddItemTitle: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
  },
  fromAddItemAddBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // HERO SECTION
  heroSection: {
    marginBottom: spacing.lg,
    paddingTop: spacing.xs,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  heroTextBlock: {
    flex: 1,
  },
  kicker: {
    ...textStyles.caption,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 2,
    marginBottom: 4,
  },
  heroTitle: {
    ...textStyles.h2,
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  heroSubline: {
    ...textStyles.body,
    fontSize: 13,
    marginTop: 6,
    lineHeight: 18,
    opacity: 0.7,
  },
  notifBell: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  heroHoloButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    overflow: 'visible',
  },
  notifBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  notifBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },

  // NOTIFICATION MODAL PAGE
  notifSafeArea: {
    flex: 1,
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  notifHeaderTitle: {
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  notifHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notifHeaderBtn: {
    padding: 4,
  },
  notifClearText: {
    fontSize: 14,
    fontWeight: '600',
  },
  notifCardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  notifUnreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  notifList: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  notifSectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: 8,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  notifCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
    gap: 12,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  notifIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifCardBody: {
    flex: 1,
  },
  notifCardTitle: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    flex: 1,
  },
  notifCardSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  notifAddBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
  },
  notifAddBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  notifEmpty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
    gap: 12,
  },
  notifEmptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 8,
  },
  notifEmptySubtext: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    opacity: 0.7,
  },

  // QUICK ACTIONS
  quickActionsScroll: {
    marginBottom: spacing.base,
    marginHorizontal: -layout.screenPaddingLarge,
    // A ScrollView grows by default, so this row would swallow the leftover
    // vertical space of the page and stretch the chips with it.
    flexGrow: 0,
    flexShrink: 0,
  },
  quickActionsContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    gap: 8,
    alignItems: 'center',
  } as any,
  quickActionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    gap: 5,
  } as any,
  quickActionLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  premiumDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginLeft: 2,
  },

  // SUGGESTIONS
  suggestionsContainer: {
    marginBottom: spacing.lg,
    gap: 10,
  } as any,
  suggestionCard: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  suggestionIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  suggestionContent: {
    flex: 1,
    marginRight: spacing.sm,
  },
  suggestionTitle: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 18,
  },
  suggestionSubtitle: {
    ...textStyles.caption,
    fontSize: 12,
    marginTop: 2,
  },
  suggestionActionButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 14,
  },
  suggestionActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },

  // SEGMENTED CONTROL
  segmentedControl: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 14,
    marginBottom: spacing.base,
  },
  segmentButton: {
    flex: 1,
    borderRadius: 11,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.1,
  },

  // ADD ITEM ROW
  addItemRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: spacing.base,
  },
  addItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1,
  },
  voiceAddButton: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addItemIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  addItemRowText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },

  // LIST VIEW
  listCard: {
    borderRadius: 18,
    minHeight: 120,
  },
  selectAllHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingBottom: spacing.sm,
    marginBottom: spacing.xs,
  },
  selectAllTrashButton: {
    padding: spacing.xs,
  },
  selectAllTouchable: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectAllText: {
    fontSize: 13,
    fontWeight: '500',
  },
  selectedCount: {
    ...textStyles.caption,
    marginLeft: spacing.xs,
  },
  selectAllCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.sm,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    position: 'relative',
  },
  rowDivider: {
    borderBottomWidth: 1,
  },
  selectedRow: {
    borderRadius: 12,
    marginHorizontal: -spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  itemEmojiContainer: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  listInfo: {
    flex: 1,
  },
  itemName: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  itemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    flexWrap: 'wrap',
    gap: 6,
  } as any,
  qtyBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  qtyBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  inlineQtyInput: {
    width: 42,
    height: 22,
    borderWidth: 1.5,
    borderRadius: 6,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: 0,
    paddingHorizontal: 4,
  },
  categoryBadge: {
    fontSize: 11,
    fontWeight: '500',
  },
  sourceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  } as any,
  sourceLabel: {
    fontSize: 10,
    fontWeight: '500',
  },
  recipeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 0.5,
    maxWidth: 140,
  } as any,
  recipeChipText: {
    fontSize: 10,
    fontWeight: '600',
    flexShrink: 1,
    letterSpacing: 0.1,
  },
  recipeChipSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderWidth: 0.5,
    maxWidth: 110,
  } as any,
  recipeChipTextSmall: {
    fontSize: 9,
    fontWeight: '600',
    flexShrink: 1,
    letterSpacing: 0.1,
  },
  deleteButton: {
    padding: 6,
    marginLeft: 4,
  },

  // DUPLICATE WARNING — inline icon + tooltip
  itemNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  duplicateIconButton: {
    marginLeft: 5,
    flexShrink: 0,
  },
  duplicateIconCircle: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFC107',
    alignItems: 'center',
    justifyContent: 'center',
  },
  duplicateIconBang: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
  duplicateTooltip: {
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  duplicateTooltipText: {
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 15,
  },

  // EMPTY STATE
  emptyListContainer: {
    padding: spacing['2xl'],
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 200,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyListTitle: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  emptyListText: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },

  // ESTIMATED PRICE
  estimatedPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.md,
    marginTop: spacing.sm,
    borderTopWidth: 1,
  },
  estimatedPriceLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  estimatedPriceValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  missingPriceHint: {
    fontSize: 11,
    marginTop: 2,
  },

  // STORE VIEW
  storeViewContainer: {
    gap: spacing.md,
  } as any,
  storeProgressSection: {
    marginBottom: spacing.xs,
  },
  storeProgressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  storeProgressText: {
    fontSize: 13,
    fontWeight: '600',
  },
  storeProgressPercent: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressBarBg: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  storeProgressActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  hideCompletedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    gap: 4,
  } as any,
  hideCompletedText: {
    fontSize: 12,
    fontWeight: '500',
  },
  storeRemainingTotal: {
    fontSize: 14,
    fontWeight: '700',
  },
  storeAisleCard: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  storeAisleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    gap: spacing.xs,
  } as any,
  storeAisleTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  storeAisleCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  storeItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    gap: spacing.sm,
    minHeight: 56,
  } as any,
  storeCheckbox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeItemInfo: {
    flex: 1,
  },
  storeItemName: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  storeItemQty: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },

  // BUY AGAIN VIEW
  buyAgainContainer: {
    gap: spacing.base,
  } as any,
  buyAgainCard: {
    borderRadius: 18,
  },
  buyAgainCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  } as any,
  buyAgainCardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  buyAgainCardSubtitle: {
    fontSize: 13,
    marginBottom: spacing.sm,
  },
  buyAgainItemsPreview: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.md,
  } as any,
  buyAgainPreviewChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  buyAgainPreviewText: {
    fontSize: 12,
    fontWeight: '500',
  },
  buyAgainMoreText: {
    fontSize: 12,
    fontWeight: '500',
    alignSelf: 'center',
    marginLeft: 4,
  },
  buyAgainActionBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 14,
  },
  buyAgainActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  buyAgainItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: spacing.sm,
  } as any,
  buyAgainItemInfo: {
    flex: 1,
  },
  buyAgainItemName: {
    fontSize: 14,
    fontWeight: '600',
  },
  buyAgainItemCount: {
    fontSize: 11,
    marginTop: 1,
  },
  buyAgainInListBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 3,
  } as any,
  buyAgainInListText: {
    fontSize: 11,
    fontWeight: '600',
  },
  buyAgainAddBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  historyName: {
    fontSize: 14,
    fontWeight: '600',
  },
  historyMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  historyPreview: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    gap: 6,
  } as any,
  historyPreviewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3,
  } as any,
  historyPreviewName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  historyPreviewQty: {
    fontSize: 12,
    fontWeight: '600',
  },
  historyPreviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 12,
    marginTop: 6,
    gap: 5,
  } as any,
  historyPreviewBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // SUMMARY
  summaryCard: {
    borderRadius: 18,
    marginTop: spacing.lg,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  summaryLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  totalInfoOverlay: {
    flex: 1,
  },
  totalInfoIcon: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalInfoIconText: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '600',
    fontStyle: 'italic',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  totalInfoTooltip: {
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
  totalInfoClip: {
    borderRadius: 15,
    overflow: 'hidden',
  },
  totalInfoInner: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  totalInfoText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  summaryValueHighlight: {
    fontSize: 16,
    fontWeight: '700',
  },
  // The prompt that stands in for the total until it is calculated. It shares the
  // row with the label but not the total's 16pt: a total is a short number, this
  // is a sentence, and at that size it ran past its half of the row and sat on
  // top of the label. Sized to the row's other text and allowed to give way, it
  // wraps to a second line instead of overrunning — which is what the long
  // locales need, German and Finnish being the longest.
  summaryValueAction: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
    marginLeft: 12,
  },
  clearListButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 14,
    marginTop: 6,
    gap: 5,
  } as any,
  clearListText: {
    fontSize: 13,
    fontWeight: '600',
  },

  // BUDGET MODAL
  budgetModalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  budgetModalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: spacing.xl,
    paddingBottom: spacing['3xl'],
  },
  budgetModalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  budgetModalSubtitle: {
    fontSize: 14,
    marginBottom: spacing.lg,
  },
  budgetPresetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  } as any,
  budgetPresetChip: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  budgetPresetText: {
    fontSize: 14,
    fontWeight: '600',
  },
  budgetClearBtn: {
    alignSelf: 'center',
    marginTop: spacing.lg,
    padding: spacing.sm,
  },
  budgetClearText: {
    fontSize: 13,
    fontWeight: '500',
  },
  budgetCustomRow: {
    marginTop: spacing.lg,
  },
  budgetCustomLabel: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: spacing.xs,
  },
  budgetCustomInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
  },
  budgetCustomCurrency: {
    fontSize: 16,
    fontWeight: '600',
    marginRight: 8,
  },
  budgetCustomInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
    padding: 0,
  },
  budgetCustomSetBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  budgetCustomSetText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  aiModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  aiModalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginLeft: 8,
  },
  aiGoalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
  },
  aiGoalIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  aiGoalContent: {
    flex: 1,
    marginRight: 8,
  },
  aiGoalTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  aiGoalSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  addToFridgeContainer: {
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
  },
  addToFridgeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    paddingVertical: 16,
    paddingHorizontal: spacing['2xl'],
    borderRadius: 16,
  },
  addToFridgeButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  modalContainer: {
    flex: 1,
  },
  modalFullContainer: {
    flex: 1,
  },
  modalContent: {
    flex: 1,
    paddingTop: spacing.lg,
    paddingBottom: spacing['3xl'],
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  modalBackButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '600',
  },
  modalPlaceholder: {
    width: 40,
  },
  modalCountContainer: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing.md,
  },
  modalCountText: {
    ...textStyles.caption,
    fontSize: 13,
  },
  modalScrollView: {
    flex: 1,
    paddingHorizontal: layout.screenPaddingLarge,
  },
  modalScrollViewContent: {
    paddingBottom: spacing.xl,
  },
  modalListCard: {
    borderRadius: 20,
  },
  // The review row (icon tile, name, chips, chevron, remove "×") and the four
  // storage-location chips now live in ReviewItemRow and the item editor, so
  // their styles left with them.
  modalActions: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    alignItems: 'center',
  },
  modalSaveButton: {
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 14,
    minWidth: 200,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveButtonDisabled: {
    opacity: 0.4,
  },
  modalSaveButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  modalSaveButtonTextDisabled: {
    opacity: 0.6,
  },
  // (select all styles moved above)
  // Modal subtitle
  modalSubtitle: {
    ...textStyles.caption,
    paddingHorizontal: layout.screenPaddingLarge,
    marginBottom: spacing.lg,
  },
  // Editable item styles
  editableItem: {
    paddingVertical: spacing.lg,
  },
  editableRow: {
    marginBottom: spacing.base,
  },
  editableRowDouble: {
    flexDirection: 'row',
    gap: spacing.base,
    marginBottom: spacing.base,
  } as any,
  editableHalf: {
    flex: 1,
  },
  editableLabel: {
    ...textStyles.caption,
    marginBottom: spacing.xs,
  },
  editableInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    fontSize: 15,
  },
  editableInputSmall: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    fontSize: 15,
  },
  locationSelector: {
    flexDirection: 'row',
    gap: spacing.sm,
  } as any,
  locationOption: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  locationOptionText: {
    ...textStyles.caption,
    fontWeight: '500',
  },
  categoryDisplay: {
    ...textStyles.body,
    fontSize: 14,
  },
  removeItemButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
  },
  removeItemText: {
    ...textStyles.caption,
    marginLeft: spacing.xs,
  },
  // Date picker styles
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
  // Day/Month Picker styles
  expiryPickerContent: {
    flexDirection: 'row',
    height: PICKER_ITEM_HEIGHT * 5,
    paddingHorizontal: spacing.xl,
  },
  pickerSelectionBg: {
    position: 'absolute',
    left: spacing.xl,
    right: spacing.xl,
    top: PICKER_ITEM_HEIGHT * 2,
    height: PICKER_ITEM_HEIGHT,
    borderRadius: 10,
  },
  pickerColumn: {
    flex: 1,
    height: PICKER_ITEM_HEIGHT * 5,
    overflow: 'hidden',
  },
  pickerScrollContent: {
    paddingVertical: PICKER_ITEM_HEIGHT * 2,
  },
  pickerItem: {
    height: PICKER_ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerItemText: {
    ...textStyles.body,
    fontSize: 18,
  },
  pickerItemTextSelected: {
    fontWeight: '600',
  },
  aiResultSummaryContainer: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing.md,
  },
  aiResultSummaryCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  } as any,
  aiResultSummaryText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  aiResultSavings: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 8,
    paddingLeft: 4,
  },
  aiResultItemReason: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 3,
    fontStyle: 'italic',
  },
  aiActionBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  aiActionBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  aiResultActions: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    gap: 10,
  } as any,
  aiResultActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 14,
    gap: 8,
  } as any,
  aiResultActionBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  aiResultActionBtnTextAlt: {
    fontSize: 15,
    fontWeight: '600',
  },
  budgetResultSummary: {
    paddingHorizontal: 4,
    paddingVertical: 12,
    gap: 8,
  } as any,
  budgetResultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  budgetResultLabel: {
    fontSize: 14,
  },
  budgetResultValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  budgetResultActions: {
    marginTop: 12,
    gap: 8,
  } as any,
  budgetResultHint: {
    fontSize: 13,
    marginBottom: 4,
  },
  budgetResultActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  } as any,
  budgetResultActionBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  budgetResultSuccessNote: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    marginBottom: 4,
  } as any,
  budgetResultSuccessText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
});
