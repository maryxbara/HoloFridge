/**
 * Recipe Detail Screen
 * Full recipe view with ingredients, steps, and actions
 */

import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  BackHandler,
  Share,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { HERO_IMAGE_WIDTH } from './heroImage';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { HoloPrompt } from '@/components/ui/HoloPrompt';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { TextInput } from '@/components/ui/TextInput';
import { Image } from 'expo-image';
import { SafeAreaView, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, useFocusEffect, useIsFocused, CommonActions } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Linking as RNLinking } from 'react-native';
import { LeftoversBlock } from '@/components/recipes/LeftoversBlock';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { TrainerBubbleHost } from '@/components/trainer/bubble/TrainerBubbleHost';
import { Button } from '@/components/ui/Button';
import { getProductIcon } from '@/utils/productIcons';
import { useTheme } from '@/hooks/useTheme';
import { useRecipeStore, normalizeRecipe } from '@/store/useRecipeStore';
import { useInventoryStore, findExistingProduct } from '@/store/useInventoryStore';
import {
  mergeFamilyAwareInventory,
  filterInventoryCandidates,
  type FamilyAwareInventoryItem,
} from '@/utils/familyAwareInventory';
import { useFamilyStore } from '@/store/useFamilyStore';
import { assertShoppingRoomFor, useShoppingListStore } from '@/store/useShoppingListStore';
import { holoToast } from '@/store/useHoloToastStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useCookingPlanStore } from '@/store/useCookingPlanStore';
import { useServingsOverrideStore } from '@/store/useServingsOverrideStore';
import { AddToPlanModal } from '@/components/meal-planning/AddToPlanModal';
import { spacing, layout, textStyles } from '@/theme';
import { INVENTORY_CATEGORIES } from '@/config/constants';
import type { Recipe } from '@/store/useRecipeStore';
import { inventoryDeductionService } from '@/services/inventoryDeductionService';
import { generateHoloRecipeFromIngredients, HoloRecipeNotPossibleError } from '@/services/holoRecipeGenerator';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useProductTranslation, getCanonicalKey } from '@/hooks/useProductTranslation';
import { getInventoryItemSection } from '@/data/manualAddSuggestions';
import { useUserStore } from '@/store/useUserStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { canUseFeature, getRequiredPlan } from '@/features/subscription/entitlements';
import { TourAnchor, TourScrollHost } from '@/features/tour';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { buildRecipeChatAttachment, canUseHoloRecipeChat, type RecipeChatAttachment } from '@/features/holoRecipeChat';
import { RecipeChatPanel } from '@/features/holoRecipeChat/RecipeChatPanel';
import { convertAndFormat, CURRENCIES, CURRENCY_CODES_ORDERED, getCurrencyInfo, convertPrice, formatPrice } from '@/utils/currencyConversion';
import { trackRecipeCooked, trackRecipeOpened } from '@/services/insightEventTracker';
import { usePlannedDish } from '@/recipes/plannedDish';
import { noteRecipeOpened } from '@/firstweek/progress';
import { computeUsedItemsNutrition, perPortionNutrition, PORTION_GRAMS, recipeDisplayCost, recipeKcalPer100g, recipeNutritionPer100g, recipePerServingNutrition, recipePortionNutrition, scalePortion, type PortionNutrition, type UsedNutritionEntry } from '@/utils/mealNutrition';
import { ServingsModal } from '@/components/ui/ServingsModal';
import { isStreakRecipe, ServingsStepper, servingsText, StreakAllergensCard, StreakNutritionCard, StreakTimesCard } from '@/components/recipes/StreakRecipeSections';
import { AdjustServingsSheet } from '@/components/ui/AdjustServingsSheet';
import { LogMealConfirmModal } from '@/components/ui/LogMealConfirmModal';
import { requestStoreReview } from '@/store/useFeedbackStore';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { applyRecipePatch, computeIngredientDiff, emptyDiff, type RecipeDiff, type RecipeIngredient as PatchIngredient } from '@/utils/recipePatch';
import { useLanguageStore } from '@/store/useLanguageStore';
import { HoloProudOverlay } from '@/components/holo/HoloProudOverlay';
import { GlowBubble, glowBubbleText } from '@/components/holo/GlowBubble';
import { adaptRecipe, buildAdaptedRecipe, englishProductName, fetchSwapRules, fetchSwaps, localFridgeSwaps, namesMatch, splitCompoundIngredient, type Swap, type SwapFailReason, type SwapOption, type SwapRule, type SwapsResult } from '@/recipes/swapApi';
import { replacementQuantity, similarProducts } from '@/shopping/notFoundSwaps';
import { makeIdempotencyKey } from '@/kcal/mealsApi';
import { swapBubbleText } from '@/recipes/swapBubble';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { NoPhoto } from '@/components/recipes/NoPhoto';
import { getApiBaseUrl, getFullImageUrl } from '@/services/api';
import { getRecipeLibraryByIdWithRetry } from '@/services/recipeLibraryApi';
import { localizeRecipe } from '@/services/recipeLocalization';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { getShoppingCategoryFromIngredient } from '@/utils/shoppingCategory';
import { toShoppingQuantity } from '@/utils/recipeShoppingQuantity';
import { isSharedProductId } from '@/utils/productPermissions';
import { reportActionError } from '@/utils/asyncSafety';
import { mergeRecipeIngredients } from '@/utils/mergeRecipeIngredients';
import { isMicroUseProduct } from '@/utils/microUseProducts';
import { resolveRecipeConsumption } from '@/utils/usedIngredientsEdit';
import { UsedIngredientsPreview } from '@/components/inventory/UsedIngredientsPreview';
import { useUsedIngredientsAddMore } from '@/components/inventory/useUsedIngredientsAddMore';
import {
  IMPERIAL_UNITS,
  METRIC_UNITS,
  PICKER_GRID_GAP,
  PICKER_ITEM_WIDTH,
  PICKER_SECTION_CONFIGS,
  resolvePickUnit,
  useApproxPiecesHint,
} from '@/components/inventory/usedIngredientsConfig';
import { getCookState } from '@/utils/amountSystem';
import { JUST_USED_EPSILON } from '@/utils/justUsedFormula';
import { getCanonicalProductKey, getProductEnglishName, isSameOrVariantProduct } from '@/utils/productDetection';
import { getAlwaysHaveProductNames } from '@/utils/productSizeInfo';
import { fridgeMatch, ingredientNamesOf, isAlwaysAtHome, isFromFridge } from '@/recipes/fridgeMatch';
import { zustandStorage } from '@/utils/storage';
import { recipeTitle } from '@/utils/recipeTitle';
import { ingredientInList, ingredientList } from '@/utils/ingredientList';

/**
 * Upper bound for a nested Modal dismissal to report back. `onDismiss` is
 * iOS-only and is skipped when the sheet was never presented, so anything
 * waiting on it needs a deadline or the UI would wait forever.
 */
const MODAL_DISMISS_TIMEOUT_MS = 600;

/** Section-header action icons, sized and padded out to a 44pt touch target. */
const HEADER_ACTION_SIZE = 36;
const HEADER_ACTION_HIT_SLOP = { top: 4, bottom: 4, left: 4, right: 4 };

// Category config for grouping inventory items in the product picker
const ALL_CATEGORY_CONFIGS: { key: string; icon: string; nameKey: string }[] = [
  // Fridge
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, icon: '🥬', nameKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, icon: '🥛', nameKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, icon: '🥩', nameKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, icon: '🍞', nameKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, icon: '🫒', nameKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, icon: '🍱', nameKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, icon: '🍫', nameKey: 'home.categories.sweetsSnacks' },
  // Pantry
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, icon: '🍚', nameKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, icon: '🫘', nameKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, icon: '🧂', nameKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, icon: '🥐', nameKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, icon: '🥫', nameKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, icon: '☕️', nameKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, icon: '🫙', nameKey: 'home.pantryCategories.oilsVinegarSauces' },
  // Fallback
  { key: 'other', icon: '📦', nameKey: 'home.categories.other' },
];

// "Another recipe" (Kitas receptas) is limited to a fixed number of uses while
// viewing an AI-generated recipe (ai_provider other than the base library). The
// count is persisted across sessions.
const AI_ANOTHER_RECIPE_LIMIT = 3;
const AI_ANOTHER_RECIPE_COUNT_KEY = '@holo_fridge:ai_another_recipe_count';

// Recipes that live in the library are the ones with a database id, and only
// those can be read back in another language. Holo writes its own ids.
const LIBRARY_RECIPE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A recipe is considered AI-generated when it was produced from the user's selected
// products via the Holo hologram action (its id is prefixed with `holo_`), or when it
// has an ai_provider that is not the base recipe library.
const isHoloGeneratedRecipe = (recipe: Recipe | null): boolean =>
  typeof recipe?.id === 'string' && recipe.id.startsWith('holo_');

const isAiGeneratedRecipe = (recipe: Recipe | null): boolean => {
  if (isHoloGeneratedRecipe(recipe)) return true;
  const provider = recipe?.ai_provider;
  return !!provider && provider !== 'Library';
};

export const RecipeDetailScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const isDark = colors.scheme === 'dark';
  const { recipeId, targetServings, isCustomRecipe, customRecipeData, source, planEntryId } = route.params || {};
  
  const handleGoBack = React.useCallback(() => {
    if (source === 'holoHome') {
      navigation.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [{ name: 'Main', state: { routes: [{ name: 'Home' }] } }],
        })
      );
    } else if (source === 'chat') {
      navigation.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [{ name: 'Main', state: { routes: [{ name: 'Holo' }] } }],
        })
      );
    } else {
      navigation.goBack();
    }
  }, [navigation, source]);

  React.useEffect(() => {
    if (source !== 'chat' && source !== 'holoHome') return;
    navigation.setOptions({ gestureEnabled: false });
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleGoBack();
      return true;
    });
    return () => sub.remove();
  }, [navigation, source, handleGoBack]);
  
  const recipes = useRecipeStore((s) => s.recipes);
  const searchResults = useRecipeStore((s) => s.searchResults);
  const currentRecipe = useRecipeStore((s) => s.currentRecipe);
  // Recipe page v3 (D1): the photo runs under the status bar; buttons float.
  const insets = useSafeAreaInsets();
  const toggleFavorite = useRecipeStore((s) => s.toggleFavorite);
  const isFavorite = useRecipeStore((s) => s.isFavorite);
  const fetchFavoriteStatus = useRecipeStore((s) => s.fetchFavoriteStatus);
  const favoriteRecipeIds = useRecipeStore((s) => s.favoriteRecipeIds);
  const isGenerating = useRecipeStore((s) => s.isGenerating);
  const generatingCuisine = useRecipeStore((s) => s.generatingCuisine);
  const holoRecipeUnusedProducts = useRecipeStore((s) => s.holoRecipeUnusedProducts);
  const inventoryItems = useInventoryStore((s) => s.items);
  const fetchItems = useInventoryStore((s) => s.fetchItems);
  const showFamilyItems = useFamilyStore((s) => s.showFamilyItems);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const ensureCanDeleteProducts = useFamilyStore((s) => s.ensureCanDeleteProducts);
  const fetchFamilyInventory = useFamilyStore((s) => s.fetchFamilyInventory);
  const addShoppingItem = useShoppingListStore((s) => s.addItem);
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const createList = useShoppingListStore((s) => s.createList);
  const handleShoppingLimit = useShoppingLimitGate();
  const user = useAuthStore((s) => s.user);
  const session = useAuthStore((s) => s.session);
  const { formatWithUnit: formatAmountWithUnit, isImperial, translateUnit } = useMeasurementSystem();
  // 27 Nov 2026 (Mariia: "Strawberries (0.5)"): half pieces read as ½ in the recipe, not as a bare 0.5.
  const formatWithUnit = useCallback(
    (value: number | undefined | null, unit: string | undefined | null) =>
      formatAmountWithUnit(value, unit).replace(/^0\.5(?=$|\s)/, '½').replace(/^(\d+)\.5(?=$|\s)/, '$1½'),
    [formatAmountWithUnit],
  );
  const { getTranslatedName } = useProductTranslation([]);

  // Keep family members' products fresh so recipe availability can reflect them
  // when family mode is on (own inventory comes from the inventory store).
  useEffect(() => {
    if (showFamilyItems) {
      fetchFamilyInventory();
    }
  }, [showFamilyItems, fetchFamilyInventory]);
  
  // Ref for scrolling to top
  const scrollViewRef = useRef<ScrollView>(null);
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();
  // Last known scroll offset — used to restore the exact position after the user
  // returns from the Holo recipe chat (the screen stays mounted underneath).
  const lastScrollYRef = useRef(0);
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      lastScrollYRef.current = e.nativeEvent.contentOffset.y;
      scrollProps.onScroll(e);
    },
    [scrollProps],
  );
  const hasLeftForHoloRef = useRef(false);
  // Inline "Ask Holo about this recipe" card — replaces navigating to the Holo
  // chat screen. State is local to this recipe screen.
  const [showInlineHoloChat, setShowInlineHoloChat] = useState(false);
  const [inlineHoloAttachment, setInlineHoloAttachment] = useState<RecipeChatAttachment | null>(null);
  // Bumped on every open so the panel remounts on a fresh chat. See openHoloRecipeChat.
  const [holoChatSession, setHoloChatSession] = useState(0);
  
  

  // Initialize recipe immediately if available to avoid loading flash
  // PRIORITY: recipeId match > currentRecipe (if matches id or no id given) > search in store lists
  const initialRecipe = React.useMemo(() => {
    // If custom recipe data was passed directly (from My Recipes), use it
    if (isCustomRecipe && customRecipeData) return customRecipeData as Recipe;
    // If currentRecipe matches the requested ID (set by RecipesScreen before navigating), use it
    if (recipeId && currentRecipe && currentRecipe.id === recipeId) return currentRecipe;
    // Search in store lists
    if (recipeId) {
      const found = recipes.find((r) => r.id === recipeId) || searchResults.find((r) => r.id === recipeId);
      if (found) return found;
    }
    // No recipeId — use currentRecipe from store (e.g., after generating a recipe)
    if (!recipeId && currentRecipe) return currentRecipe;
    return null;
  }, []);
  
  const [recipe, setRecipe] = useState<Recipe | null>(initialRecipe);
  const recipeShownRef = useRef(!!initialRecipe);
  recipeShownRef.current = !!recipe;
  const [isLoading, setIsLoading] = useState(!initialRecipe);
  // True while the library read that carries total_weight_g is still in flight.
  // The screen opens on whatever the previous screen knew, which need not
  // include the batch weight, so until this settles "no weight" means "not yet"
  // rather than "never".
  const [batchWeightPending, setBatchWeightPending] = useState(false);
  // Persisted count of "Another recipe" uses made while viewing AI-generated recipes.
  const [aiAnotherRecipeCount, setAiAnotherRecipeCount] = useState(0);
  const [isTogglingFavorite, setIsTogglingFavorite] = useState(false);
  const [showUsedIngredientsModal, setShowUsedIngredientsModal] = useState(false);
  const [selectedIngredients, setSelectedIngredients] = useState<Set<string>>(new Set());
  const [isRemovingIngredients, setIsRemovingIngredients] = useState(false);
  const [matchedInventoryItems, setMatchedInventoryItems] = useState<Array<{
    id: string;
    ingredientName: string;
    // May be another member's product: it keeps the shared id prefix and its
    // group, which is what routes the deduction to the owner and gates it on
    // the delete permission.
    inventoryItem: FamilyAwareInventoryItem;
    recipeQuantity?: number;
    recipeUnit?: string;
  }>>([]);
  // A fresh preview per "I cooked this", so its servings start from the recipe's again.
  const [usedPreviewKey, setUsedPreviewKey] = useState(0);
  // The preview is a native modal; it steps aside while Add more → Voice, Photo or Manually is open.
  const focused = useIsFocused();
  const usedAddMore = useUsedIngredientsAddMore({
    target: 'RecipeDetail',
    addDrafts: route.params?.addDrafts,
    addKey: route.params?.addKey,
    setRows: setMatchedInventoryItems,
    setSelected: setSelectedIngredients,
  });
  // Swaps tapped in Holo's bubble (8 Oct), applied to this recipe in place.
  const [appliedSwaps, setAppliedSwaps] = useState<{ ingName: string; missing: string; option: SwapOption }[]>([]);
  const [initialMatchSnapshot, setInitialMatchSnapshot] = useState<string>('');
  const [initialSelectedSnapshot, setInitialSelectedSnapshot] = useState<string>('');

  // Servings adjustment state - manual change via the modal, saved to the plan
  // entry the recipe was opened from, or per recipe when opened outside a plan.
  const userDefaultServings = useUserStore((s) => s.settings.defaultServings);
  const isPremium = useUserStore((s) => s.isPremium);
  const planId = useSubscriptionStore((s) => s.planId);
  const isPaidUser = planId !== 'free';
  const canFavorite = canUseFeature(planId, 'recipes.favorite').allowed;
  const canPlanMeals = canUseFeature(planId, 'recipes.meal_plan').allowed;
  // Meal plan state shared with the recipe list cards, so the header calendar
  // icon and the card icon always reflect the same plan.
  const plannedRecipes = useCookingPlanStore((s) => s.plannedRecipes);
  const [planModalRecipe, setPlanModalRecipe] = useState<Recipe | null>(null);
  // Holo recipe chat is a Premium/Family-only feature (derived from the existing
  // plan-gating matrix). The button is hidden entirely for other plans.
  const canUseHoloChat = canUseHoloRecipeChat(planId);
  const setEntryServings = useCookingPlanStore((s) => s.setEntryServings);
  const servingsOverrides = useServingsOverrideStore((s) => s.overrides);
  const setServingsOverride = useServingsOverrideStore((s) => s.setOverride);
  // Holds the change made in this session so the picker reacts instantly and
  // keeps the user's number on screen even if saving it fails.
  const [adjustedServings, setAdjustedServings] = useState<number | null>(null);
  const [showServingsModal, setShowServingsModal] = useState(false);

  // How much of the cooked dish the user actually ate, asked once the
  // ingredients are deducted. Cooking for the household and eating one portion
  // are different amounts, and only the eaten one belongs in the diary.
  // null while the question is still open.
  const [logPortions, setLogPortions] = useState<number | null>(null);
  const [pendingMealLog, setPendingMealLog] = useState<{
    /** Nutrition of a single portion; the diary entry is this times logPortions. */
    perPortion: PortionNutrition;
    isEstimate: boolean;
    /** The cards' "from your fridge" match, taken before the ingredients left the fridge. */
    fromFridge: boolean;
  } | null>(null);

  /** What the confirm step prefills: the portions eaten, not one serving. */
  const loggedPortionPreview = React.useMemo<PortionNutrition | null>(() => {
    if (!pendingMealLog || logPortions == null) return null;
    return scalePortion(pendingMealLog.perPortion, logPortions);
  }, [pendingMealLog, logPortions]);

  // Declining logs nothing, but the ingredients have already left the fridge —
  // that is what the user asked for and it stands.
  const declineMealLog = React.useCallback(() => {
    setPendingMealLog(null);
    setLogPortions(null);
    if (source === 'chat' || source === 'holoHome') handleGoBack();
  }, [source, handleGoBack]);

  const confirmMealLog = React.useCallback(
    (logged: PortionNutrition | null) => {
      const pending = pendingMealLog;
      const portions = logPortions;
      setPendingMealLog(null);
      setLogPortions(null);
      if (pending && logged && recipe) {
        try {
          trackRecipeCooked({
            recipeId: recipe.id || recipe.slug || '',
            recipeName: recipe.name || recipe.title || '',
            servings: portions ?? 1,
            totalKcal: logged.kcal,
            macrosLogged: { protein: logged.protein, fat: logged.fat, carbs: logged.carbs },
            isEstimate: pending.isEstimate,
            fromFridge: pending.fromFridge,
          });
        } catch {}
      }
      // A good moment for the App Store / Google Play rating (throttled inside the store).
      requestStoreReview();
      if (source === 'chat' || source === 'holoHome') handleGoBack();
    },
    [pendingMealLog, logPortions, recipe, source, handleGoBack],
  );
  
  // Products the user marked "always at home" in Product rules (13 Oct): water,
  // salt, oil. They count as in the kitchen below and never reach "To Get".
  // Subscribed to the settings map so a rule saved elsewhere re-sorts the list.
  const productRules = useUserStore((s) => s.settings.productSizes);
  const alwaysHaveNames = useMemo(() => getAlwaysHaveProductNames(), [productRules]);

  // Currency selection state
  const userCurrency = useUserStore((s) => s.settings.currency);
  // Prices are a US base, so the country sets the price level; the currency only
  // decides which money it is quoted in.
  const userCountry = useUserStore((s) => s.settings.country);
  const defaultCurrencyCode = userCurrency?.code || 'USD';
  const [selectedCurrencyCode, setSelectedCurrencyCode] = useState<string | null>(null);
  const [showCurrencyModal, setShowCurrencyModal] = useState(false);
  const currentCurrencyCode = selectedCurrencyCode ?? defaultCurrencyCode;
  
  // ─── Customization state ─────────────────────────────────────────────
  const [isCustomizing, setIsCustomizing] = useState(false);
  // Which ingredient's cook-state info tooltip is currently open (tap the "!" icon)
  const [visibleCookInfoKey, setVisibleCookInfoKey] = useState<string | null>(null);
  const [visibleHolderKey, setVisibleHolderKey] = useState<string | null>(null);
  const [editedIngredients, setEditedIngredients] = useState<Array<{ name: string; quantity: number; unit: string }>>([]);
  const [patchedRecipe, setPatchedRecipe] = useState<Recipe | null>(null);
  const [patchWarnings, setPatchWarnings] = useState<string[]>([]);
  const [showIngredientModal, setShowIngredientModal] = useState(false);
  const [editingIngredientIndex, setEditingIngredientIndex] = useState<number | null>(null); // null = adding new
  const [ingredientModalName, setIngredientModalName] = useState('');
  const [ingredientModalQty, setIngredientModalQty] = useState('');
  const [ingredientModalUnit, setIngredientModalUnit] = useState('');
  const [showCustomizeProductPicker, setShowCustomizeProductPicker] = useState(false);
  const [customizePickerSearch, setCustomizePickerSearch] = useState('');
  const [customizePickerMode, setCustomizePickerMode] = useState<'replace' | 'add'>('replace');
  const [customizeActiveSection, setCustomizeActiveSection] = useState<string | null>(null);
  // Amount-adjustment step for the customize picker
  const [pendingCustomizeItem, setPendingCustomizeItem] = useState<FamilyAwareInventoryItem | null>(null);
  const [pendingCustomizeQty, setPendingCustomizeQty] = useState('');
  const [pendingCustomizeUnit, setPendingCustomizeUnit] = useState('pcs');
  const [pendingCustomizeSel, setPendingCustomizeSel] = useState<{ start: number; end: number } | undefined>(undefined);
  const [showStepInsertionPicker, setShowStepInsertionPicker] = useState(false);
  const [pendingAdditions, setPendingAdditions] = useState<Array<{ name: string; quantity: number; unit: string }>>([]);
  const [currentInsertionIndex, setCurrentInsertionIndex] = useState(0);
  const [stepInsertions, setStepInsertions] = useState<Array<{ step: number; text: string }>>([]);
  const saveCustomRecipe = useRecipeStore((s) => s.saveCustomRecipe);
  const isSavingCustomRecipe = useRecipeStore((s) => s.isSavingCustomRecipe);
  const currentLanguage = useLanguageStore((s) => s.language) || 'en';
  const [showHoloProud, setShowHoloProud] = useState(false);
  
  // The recipe to display: patched version if available, otherwise original
  const displayRecipe = patchedRecipe || recipe;

  // Products the user hand-picked that this Holo recipe left out, because nobody
  // cooks with them (an energy drink, a medicine). Stated quietly so the user
  // knows why they are absent; the selection was not a mistake, it just wasn't
  // all cookable. Tied to the Holo recipe the products were selected for.
  const unusedSelectedProducts = useMemo(() => {
    if (!isHoloGeneratedRecipe(recipe)) return [];
    return (holoRecipeUnusedProducts || [])
      .map((name) => String(name ?? '').trim())
      .filter((name) => name.length > 0);
  }, [recipe, holoRecipeUnusedProducts]);

  // What counts as being in the kitchen: own products plus the family group's
  // shared ones when the toggle is on. Same scope the availability check below
  // uses, so an ingredient shown as available is always pickable too.
  const familyAwareInventoryItems = useMemo(
    () => mergeFamilyAwareInventory(inventoryItems, familyItems, showFamilyItems),
    [inventoryItems, familyItems, showFamilyItems],
  );

  // Group the available inventory items into macro browse sections (fruits,
  // vegetables, proteins, carbs, fats, drinks) for the customization product
  // picker. Section detection resolves the product name across all app
  // languages, falling back to its stored category.
  const groupedInventoryItems = useMemo(() => {
    const itemsBySection = new Map<string, FamilyAwareInventoryItem[]>();

    for (const item of familyAwareInventoryItems) {
      const section = getInventoryItemSection(item.category, getCanonicalKey(item.name), item.name) ?? 'other';
      if (!itemsBySection.has(section)) {
        itemsBySection.set(section, []);
      }
      itemsBySection.get(section)!.push(item);
    }

    const groups: { key: string; icon: string; nameKey: string; items: FamilyAwareInventoryItem[] }[] = [];
    for (const config of PICKER_SECTION_CONFIGS) {
      const items = itemsBySection.get(config.key);
      if (items && items.length > 0) {
        groups.push({ ...config, items });
      }
    }
    return groups;
  }, [familyAwareInventoryItems]);

  // Group editedIngredients by matching against inventory categories
  const groupedEditedIngredients = useMemo(() => {
    if (!isCustomizing || editedIngredients.length === 0) return [];
    
    const groups: { key: string; icon: string; nameKey: string; ingredients: { ing: typeof editedIngredients[0]; idx: number }[] }[] = [];
    const ingByCategory = new Map<string, { ing: typeof editedIngredients[0]; idx: number }[]>();
    
    editedIngredients.forEach((ing, idx) => {
      // Try to find matching inventory item by name (case-insensitive)
      const matchingItem = familyAwareInventoryItems.find(
        (invItem) => invItem.name.toLowerCase() === ing.name.toLowerCase() || 
          getTranslatedName(invItem.name).toLowerCase() === ing.name.toLowerCase()
      );
      const cat = matchingItem?.category || 'other';
      if (!ingByCategory.has(cat)) {
        ingByCategory.set(cat, []);
      }
      ingByCategory.get(cat)!.push({ ing, idx });
    });
    
    for (const config of ALL_CATEGORY_CONFIGS) {
      const items = ingByCategory.get(config.key);
      if (items && items.length > 0) {
        groups.push({ ...config, ingredients: items });
      }
    }
    
    // Catch uncovered categories
    const coveredKeys = new Set(ALL_CATEGORY_CONFIGS.map(c => c.key));
    for (const [cat, items] of ingByCategory) {
      if (!coveredKeys.has(cat) && items.length > 0) {
        const otherGroup = groups.find(g => g.key === 'other');
        if (otherGroup) {
          otherGroup.ingredients.push(...items);
        } else {
          groups.push({ key: 'other', icon: '📦', nameKey: 'home.categories.other', ingredients: items });
        }
      }
    }
    
    return groups;
  }, [isCustomizing, editedIngredients, familyAwareInventoryItems, getTranslatedName]);
  
  // Get favorite status from store (will auto-update when store changes)
  // Access favoriteRecipeIds directly to ensure component re-renders when it changes
  const isFavorited = recipe ? favoriteRecipeIds.has(recipe.id) : false;
  const isPlanned = recipe ? plannedRecipes.some((p) => p.recipeId === recipe.id) : false;

  useEffect(() => {
    // Find the recipe to display — multiple sources, in order of priority
    let foundRecipe: Recipe | null = null;

    // Read the latest store state directly to avoid subscribing to array changes
    const storeState = useRecipeStore.getState();

    if (recipeId) {
      if (currentRecipe && currentRecipe.id === recipeId) {
        foundRecipe = currentRecipe;
      }
      if (!foundRecipe) {
        foundRecipe = storeState.recipes.find((r) => r.id === recipeId) || storeState.searchResults.find((r) => r.id === recipeId) || null;
      }
    } else if (currentRecipe) {
      foundRecipe = currentRecipe;
    }

    if (foundRecipe) {
      setRecipe(foundRecipe);
      setIsLoading(false);
      // Drop the session value only; the saved one is read below, so a change
      // the user made earlier survives switching recipes and coming back.
      setAdjustedServings(null);
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
      fetchFavoriteStatus(foundRecipe.id);
      trackRecipeOpened({
        recipeId: foundRecipe.id || foundRecipe.slug || '',
        recipeName: foundRecipe.name || foundRecipe.title || '',
      });
      noteRecipeOpened(foundRecipe);
    } else if (isCustomRecipe || !recipeId || !LIBRARY_RECIPE_ID.test(recipeId)) {
      // A library id the store does not hold (a streak reward, a deep link)
      // is still on its way from the library read below, which settles the
      // spinner itself. Ending it here showed "Recipe not found" first.
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeId, currentRecipe]);

  // The recipe handed to this screen carries the text it was written with, and
  // the places it comes from keep it far longer than a language lasts: a
  // cooking-plan entry stores the whole recipe, so a plan made in one language
  // still holds its steps and ingredients after the user switches to another.
  // Reading the library copy in the current language is what puts every recipe
  // in the language the app is in, and it is also what asks the backend to
  // translate a recipe nobody has opened in this language before.
  //
  // Keyed on the recipe on screen rather than the route parameter, because
  // "Another recipe" replaces the recipe in place and leaves the parameter
  // pointing at the one the user arrived on. Reading the parameter meant the
  // replacement was never looked up, so it kept whatever the endpoint that
  // produced it happened to send — including no batch weight.
  const displayedRecipeId = recipe?.id;
  useEffect(() => {
    const libraryId = displayedRecipeId || recipeId || initialRecipe?.id;
    if (isCustomRecipe || !libraryId || !LIBRARY_RECIPE_ID.test(libraryId)) return;

    let cancelled = false;
    setBatchWeightPending(true);
    (async () => {
      try {
        // A screen with nothing to show yet asks again; one that already shows
        // the recipe only misses the translation, so it does not wait.
        const localized = await getRecipeLibraryByIdWithRetry(libraryId, session?.access_token || undefined, currentLanguage, {
          stop: () => cancelled || recipeShownRef.current,
        });
        if (cancelled || !localized) return;
        const normalized = normalizeRecipe(localized);
        // Merged rather than swapped in, so what the opening screen knew about
        // the recipe and the library does not is kept.
        setRecipe((prev) => {
          if (prev && prev.id !== libraryId) return prev;
          return prev ? { ...prev, ...normalized } : normalized;
        });
        setIsLoading(false);
      } catch {
        // Whatever the screen already shows stays; it is only untranslated.
      } finally {
        if (!cancelled) {
          setBatchWeightPending(false);
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedRecipeId, recipeId, isCustomRecipe, currentLanguage, session?.access_token]);

  // The library read above can only help a recipe that has a library row. A plan
  // entry often holds one that does not — a recipe Holo wrote, or one a family
  // member typed — and that stored copy keeps its original language for good.
  // Nothing else covers it either: the ingredient names go through the product
  // catalog and come out in the reader's language, while the title, the
  // description and the steps have no catalog and stay as they were written, so
  // the screen ends up showing one recipe in two languages. Resolving the stored
  // text is what settles it on one.
  //
  // A recipe already in the app's language resolves to the object that went in,
  // so this reaches a fixed point instead of re-resolving its own output.
  const localizedKeyRef = useRef('');
  useEffect(() => {
    const token = session?.access_token;
    if (!recipe || !token) return;
    const key = `${recipe.id}:${currentLanguage}:${recipe.title}`;
    if (localizedKeyRef.current === key) return;
    localizedKeyRef.current = key;

    let cancelled = false;
    localizeRecipe(recipe, currentLanguage, token)
      .then((localized) => {
        if (cancelled || localized === recipe) return;
        setRecipe((prev) => (prev && prev.id === localized.id ? localized : prev));
      })
      .catch(() => {
        // The stored text stays on screen; it is only in the wrong language.
      });

    return () => {
      cancelled = true;
    };
  }, [recipe, currentLanguage, session?.access_token]);

  
  // Where a manual servings change is kept: on the plan entry when the recipe
  // was opened from the plan, otherwise per recipe. A plan entry that no longer
  // exists (removed while the screen was open) falls back to the per-recipe one.
  const planEntry = planEntryId
    ? plannedRecipes.find((p) => p.entryId === planEntryId)
    : undefined;
  const savedServings = planEntry
    ? planEntry.servings
    : recipe
      ? servingsOverrides[recipe.id]
      : undefined;

  const persistServings = useCallback(
    (next: number | undefined) => {
      if (planEntry) {
        setEntryServings(planEntry.entryId, next);
        return;
      }
      if (recipe?.id) setServingsOverride(recipe.id, next);
    },
    [planEntry, recipe?.id, setEntryServings, setServingsOverride]
  );

  // `null` resets to the Default Servings setting.
  const changeServings = useCallback(
    (next: number | null) => {
      setAdjustedServings(next);
      persistServings(next ?? undefined);
    },
    [persistServings]
  );

  // Calculate servings multiplier for ingredient adjustments
  // Priority: manual adjustment (this session, then the saved one) > servings
  // requested by the opening screen > user default from settings > recipe's own
  const originalServings = recipe?.servings || 4;
  const currentServings =
    adjustedServings ??
    savedServings ??
    (targetServings ? Number(targetServings) : undefined) ??
    userDefaultServings ??
    originalServings;
  const servingsMultiplier = currentServings / originalServings;
  const hasManualServings = (adjustedServings ?? savedServings) != null;

  // Calories per 100 g of finished dish. Falls back to the per-serving figure,
  // with the matching label, when the batch weight is unknown — the number and
  // the unit it is quoted in never disagree. Nothing is shown while the weight
  // is still on its way, so the badge is never read twice in two different
  // units.
  const kcalBadgeLabel = React.useMemo(() => {
    const per100g = recipeKcalPer100g(recipe);
    if (per100g != null) return `${per100g} ${t('recipeDetailScreen.units.kcalPer100g')}`;
    if (batchWeightPending) return null;
    const kcal = Math.round(Number(recipe?.calories));
    return Number.isFinite(kcal) && kcal > 0
      ? `${kcal} ${t('recipeDetailScreen.units.kcal')}`
      : null;
  }, [recipe, batchWeightPending, recipeId, t]);

  // Protein on the same basis as the calorie badge beside it. It used to be
  // quoted per serving next to a per-100 g calorie figure, so one dish reported
  // 34 g here and 24 g in the panel below and neither said which was which.
  const proteinBadgeLabel = React.useMemo(() => {
    const gShort = t('recipeDetailScreen.units.gShort');
    const name = t('recipeDetailScreen.nutritionLabels.protein');
    const per100g = recipeNutritionPer100g(recipe);
    if (per100g != null) {
      const grams = Math.round(per100g.protein);
      return grams > 0 ? `${grams}${gShort} ${name}/100${gShort}` : null;
    }
    if (batchWeightPending) return null;
    const grams = Math.round(Number(recipe?.protein));
    return Number.isFinite(grams) && grams > 0 ? `${grams}${gShort} ${name}` : null;
  }, [recipe, batchWeightPending, t]);

  // A portion is a fixed weight of finished dish, so the block shows what a
  // PORTION_GRAMS plate holds. Where the batch weight is unknown a portion
  // cannot be weighed out, and the recipe's own serving is shown instead — the
  // heading names whichever of the two is on screen.
  const portionNutrition = React.useMemo(() => recipePortionNutrition(recipe), [recipe]);
  const nutritionBlock = React.useMemo(() => {
    const perServing = recipePerServingNutrition(recipe);
    const shown = portionNutrition ?? perServing;
    // Non-breaking space inside "250 g" so the amount and its unit wrap as one
    // word; otherwise the line broke between them and left "g)" alone.
    const heading = portionNutrition
      ? `${t('recipeDetailScreen.nutrition')} (${t('recipeDetailScreen.costLabels.perServing')}, ${PORTION_GRAMS}\u00A0${t('recipeDetailScreen.units.gShort')})`
      : `${t('recipeDetailScreen.nutrition')} (${t('recipeDetailScreen.costLabels.perServing')})`;
    return { shown, heading };
  }, [recipe, portionNutrition, t]);

  // Price on the same basis as the nutrition above it: what one PORTION_GRAMS
  // plate costs. Null basis means the recipe stayed on its own servings, so the
  // two are never quoted against different things.
  //
  // The batch total is labelled by weight rather than by a portion count. A
  // batch rarely divides into a whole number of 250 g plates — 1787 g is 7.15 of
  // them — and rounding that to "7 portions" made the two figures contradict
  // each other, since 7 x 64.44 is not 460.65. Against the weight they reconcile
  // exactly.
  const costBasis = React.useMemo(() => {
    const storedCostPerServing = Number(recipe?.costPerServing ?? (recipe as any)?.cost_per_serving) || 0;
    const nbsp = '\u00A0';
    const gShort = t('recipeDetailScreen.units.gShort');
    // Streak recipes show nutrition per their own serving, not per 250 g, so
    // the price follows the same serving and names its weight.
    if (isStreakRecipe(recipe?.id)) {
      const perServing = recipeDisplayCost({ servings: recipe?.servings }, storedCostPerServing, userCountry)?.amountUSD ?? 0;
      const servingG = Math.round((Number(recipe?.total_weight_g) || 0) / (Number(recipe?.servings) || 1));
      return {
        perUnit: perServing,
        unitLabel: servingG > 0
          ? `${t('recipeDetailScreen.costLabels.perServing')} (${servingG}${nbsp}${gShort})`
          : t('recipeDetailScreen.costLabels.perServing'),
        totalLabel: servingG > 0
          ? t('recipeDetailScreen.costLabels.totalWeight', { weight: servingG * currentServings })
          : t('recipeDetailScreen.costLabels.total', { count: currentServings }),
        totalAmount: perServing * currentServings,
        showTotal: currentServings > 1,
      };
    }
    const display = recipeDisplayCost(recipe, storedCostPerServing, userCountry);
    if (!display?.isPortionBasis) {
      return {
        perUnit: display?.amountUSD ?? 0,
        unitLabel: t('recipeDetailScreen.costLabels.perServing'),
        totalLabel: t('recipeDetailScreen.costLabels.total', { count: currentServings }),
        totalAmount: (display?.amountUSD ?? 0) * currentServings,
        showTotal: currentServings > 1,
      };
    }
    const batchWeightG = Math.round((Number(recipe?.total_weight_g) || 0) * servingsMultiplier);
    return {
      perUnit: display.amountUSD,
      unitLabel: `${t('recipeDetailScreen.costLabels.perServing')} (${PORTION_GRAMS}${nbsp}${gShort})`,
      totalLabel: t('recipeDetailScreen.costLabels.totalWeight', { weight: batchWeightG }),
      totalAmount: display.amountUSD * (batchWeightG / PORTION_GRAMS),
      showTotal: batchWeightG > PORTION_GRAMS,
    };
  }, [recipe, currentServings, servingsMultiplier, userCountry, t]);

  // Helper function to adjust ingredient quantity based on servings
  const adjustQuantity = useCallback((quantity: number | undefined): number | undefined => {
    if (quantity === undefined || quantity === null) return undefined;
    const adjusted = quantity * servingsMultiplier;
    // Round to 2 decimal places for cleaner display
    return Math.round(adjusted * 100) / 100;
  }, [servingsMultiplier]);

  // Restore the exact scroll position when returning from the Holo recipe chat.
  // The screen stays mounted underneath the pushed chat, so all unsaved state
  // (serving adjustments, customization, etc.) is preserved as-is.
  useFocusEffect(
    useCallback(() => {
      if (hasLeftForHoloRef.current) {
        hasLeftForHoloRef.current = false;
        const y = lastScrollYRef.current;
        requestAnimationFrame(() => {
          scrollViewRef.current?.scrollTo({ y, animated: false });
        });
      }
      return () => {};
    }, []),
  );

  // Subtle approximate piece-count hint (e.g. "≈ 1.5 pcs"), the same helper
  // the used-ingredients preview uses so both show the exact same value.
  const getApproxPiecesHint = useApproxPiecesHint();

  // Helper: approximate piece (pcs) equivalent for products naturally counted
  // in pieces (banana, apple, carrot, egg…), rendered as a suffix inside the
  // ingredient line. Uses the same helper as the used-ingredients preview so
  // both stay consistent. Returns "" for everything else.
  const getPieceSuffix = useCallback((name: string, quantity: number | undefined, unit: string | undefined): string => {
    const hint = getApproxPiecesHint(name, quantity, unit);
    return hint ? ` ${hint}` : '';
  }, [getApproxPiecesHint]);

  // Determine whether an ingredient is cooked or needs cooking/drying.
  // Ingredient names may be localized, so resolve to the canonical English
  // name first so the keyword detection works across all 15 languages.
  const getIngredientCookState = useCallback((name: string): 'cooked' | 'needCook' | null => {
    const canonicalKey = getCanonicalProductKey(name);
    const englishName = canonicalKey ? getProductEnglishName(canonicalKey) : null;
    return getCookState(englishName || name) || getCookState(name);
  }, []);

  // Helper function to translate AI provider name
  const getTranslatedProvider = useCallback((provider: string): string => {
    const providerLower = provider.toLowerCase();
    if (providerLower === 'library') {
      return t('recipeDetailScreen.aiProviders.library');
    } else if (providerLower.includes('guest')) {
      return t('recipeDetailScreen.aiProviders.guest');
    } else if (providerLower.includes('free')) {
      return t('recipeDetailScreen.aiProviders.free');
    } else if (providerLower.includes('premium')) {
      return t('recipeDetailScreen.aiProviders.premium');
    }
    // Model and vendor names ("OpenAI (Fast)") are named in the privacy policy only.
    return t('recipeDetailScreen.aiProviders.custom');
  }, [t]);


  // The loading and not-found returns live at the bottom of the component, below
  // the last hook. `recipe` is null until the effect above resolves it, so
  // everything from here down has to tolerate that.
  // Report cooking time only, matching the recipe list. Adding prep on top put
  // every recipe well above the time buckets people filter by.
  const cookTime = recipe?.cookTime || recipe?.cook_time || 0;
  // The streak recipes show prep, cook and total, so a no-cook dish such as
  // the chia pudding reads its total instead of "0 min".
  const streakRecipe = isStreakRecipe(recipe?.id);
  const prepTime = recipe?.prepTime || recipe?.prep_time || 0;
  // 27 Nov 2026: a recipe with no cook time (most custom ones carry only prep) shows its total, not "0 min".
  const timeBadgeMinutes = streakRecipe || !cookTime ? prepTime + cookTime : cookTime;

  // Use displayRecipe (patched or original) for ingredient availability check
  const ingredientsSource = displayRecipe?.ingredients;
  
  // Check which ingredients are available
  const availableIngredients: Array<{ name: string; quantity?: number; unit?: string; fromMember?: string; holders?: Array<{ name: string; qty: number; isYou?: boolean }>; swappedFrom?: string; inventoryItemId?: string; alwaysHave?: boolean }> = [];
  const missingIngredients: Array<{ name: string; quantity?: number; unit?: string }> = [];

  // Collapse duplicate entries for the same product (e.g. "Chicken 900 g" +
  // "Chicken 300 g" listed in different steps) into a single combined amount
  // so each product shows up only once with its total quantity.
  const mergedIngredientsSource =
    ingredientsSource && Array.isArray(ingredientsSource)
      ? mergeRecipeIngredients(
          ingredientsSource.flatMap((ing: any) =>
            splitCompoundIngredient({
              name: typeof ing === 'string' ? ing : ing?.name || String(ing),
              quantity: typeof ing === 'object' ? ing?.quantity : undefined,
              unit: typeof ing === 'object' ? ing?.unit : undefined,
            }),
          ),
        )
      : [];

  if (mergedIngredientsSource.length > 0) {
    mergedIngredientsSource.forEach((ing) => {
      let ingName = cleanIngredientName(ing.name);
      
      if (!ingName) return;

      const applied = appliedSwaps.find((a) => a.ingName === ingName);
      if (applied) {
        availableIngredients.push({ name: applied.option.name, quantity: applied.option.grams, unit: 'g', swappedFrom: ingName, inventoryItemId: applied.option.inventory_item_id });
        return;
      }
      
      const ingQuantity = ing.quantity;
      const ingUnit = ing.unit;
      // A member's product counts as available too — the user just sees who it
      // belongs to. Shared rows are only present when family mode is on, and
      // own inventory always takes priority for attribution.
      const matches = familyAwareInventoryItems.filter(
        (item) => isSameOrVariantProduct(item.name, ingName)
      );
      const ownMatches = matches.filter((item) => !isSharedProductId(item.id));
      const hasIng = ownMatches.length > 0;
      const ownQty = ownMatches.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);

      // Per-member availability: sum each member's matching stock.
      const memberQtys = new Map<string, number>();
      for (const shared of matches) {
        if (!isSharedProductId(shared.id)) continue;
        const nm = shared.family_member_name || t('recipeDetailScreen.familyMember');
        memberQtys.set(nm, (memberQtys.get(nm) || 0) + (Number(shared.quantity) || 0));
      }
      const hasFamily = memberQtys.size > 0;
      const firstFamilyName = hasFamily ? Array.from(memberQtys.keys())[0] : undefined;

      // Compact per-household breakdown, e.g. "You: 2 · Lukas: 1".
      const holders: Array<{ name: string; qty: number; isYou?: boolean }> = [];
      if (hasIng) holders.push({ name: '', qty: ownQty, isYou: true });
      for (const [nm, q] of memberQtys) holders.push({ name: nm, qty: q });

      const ingredientInfo = {
        name: ingName,
        quantity: ingQuantity,
        unit: ingUnit,
        ...((!hasIng && firstFamilyName) ? { fromMember: firstFamilyName } : {}),
        ...(showFamilyItems && holders.length > 0 ? { holders } : {}),
      };
      if (hasIng || hasFamily) {
        availableIngredients.push(ingredientInfo);
      } else if (isAlwaysAtHome(ingName, alwaysHaveNames) || (streakRecipe && ingQuantity == null)) {
        // Not in the fridge list, but the user said they always have it: in the
        // kitchen, with no stock to deduct from (the Just Used flow skips it).
        // A streak recipe's line without an amount is "to taste" seasoning,
        // which has nothing to buy either.
        availableIngredients.push({ ...ingredientInfo, alwaysHave: true });
      } else {
        missingIngredients.push(ingredientInfo);
      }
    });
  }

  // Group edited ingredients (edit mode) by availability, preserving their order
  const editedAvailable: Array<{ ing: typeof editedIngredients[0]; idx: number }> = [];
  const editedMissing: Array<{ ing: typeof editedIngredients[0]; idx: number }> = [];
  editedIngredients.forEach((ing, idx) => {
    const ingName = cleanIngredientName(ing.name);
    const hasIng = ingName
      ? familyAwareInventoryItems.some((item) => isSameOrVariantProduct(item.name, ingName)) || isAlwaysAtHome(ingName, alwaysHaveNames)
      : false;
    if (hasIng) {
      editedAvailable.push({ ing, idx });
    } else {
      editedMissing.push({ ing, idx });
    }
  });
  
  // Toggle the inline "Ask Holo about this recipe" card. Instead of navigating
  // away to the Holo chat screen, the same Ask-Holo UI is rendered inline on this
  // screen. The recipe context (title, ingredients with amounts, what's missing
  // vs. inventory, kcal, time) is built here where the data lives and travels as
  // a compact attachment scoped to THIS recipe.
  const openHoloRecipeChat = () => {
    if (!displayRecipe) return;

    // Tapping the hologram again collapses the inline card.
    if (showInlineHoloChat) {
      setShowInlineHoloChat(false);
      return;
    }

    const ingredientsFormatted = mergedIngredientsSource.map((ing) => {
      const name = getTranslatedName(cleanIngredientName(ing.name));
      const qty = adjustQuantity(ing.quantity);
      return qty != null && ing.unit ? `${name} (${formatWithUnit(qty, ing.unit)})` : name;
    });
    // Step-by-step instructions for the expandable full-recipe view (and context).
    const rawSteps: any[] = Array.isArray(displayRecipe.instructions)
      ? displayRecipe.instructions
      : displayRecipe.instructions
      ? [displayRecipe.instructions]
      : Array.isArray(displayRecipe.steps)
      ? displayRecipe.steps
      : [];
    const stepsFormatted = rawSteps
      .map((step: any) => {
        const raw =
          typeof step === 'string'
            ? step
            : step?.description || step?.text || step?.instruction || '';
        return typeof raw === 'string' ? raw.replace(/^\d+[\.\)\-:]\s*/, '').trim() : '';
      })
      .filter(Boolean);

    const recipeTitle = displayRecipe.title || recipe?.title || '';
    const imageUrl =
      !isCustomRecipe && displayRecipe.image_url
        ? getFullImageUrl(displayRecipe.image_url, 200)
        : null;

    const attachment = buildRecipeChatAttachment({
      recipeId: String(displayRecipe.id ?? recipeId ?? ''),
      title: recipeTitle,
      imageUrl,
      context: {
        title: recipeTitle,
        servings: currentServings,
        calories: displayRecipe.calories ?? recipe?.calories ?? null,
        timeMinutes: cookTime,
        ingredients: ingredientsFormatted,
        steps: stepsFormatted,
      },
    });

    // Open the full-page Holo chat card (rendered as a modal over this screen).
    setInlineHoloAttachment(attachment);
    // A new session each time it is opened. The modal subtree stays mounted
    // once used, so without this the panel would reopen on the chat the user
    // left; past ones belong in its history list, not on screen.
    setHoloChatSession((n) => n + 1);
    setShowInlineHoloChat(true);
  };

  // ─── Customization handlers ──────────────────────────────────────────
  const handleStartCustomizing = () => {
    // Copy current ingredients into editable array (from patched recipe if exists, otherwise original)
    const source = patchedRecipe || recipe;
    const current = (source?.ingredients || []).map((ing: any) => ({
      name: typeof ing === 'string' ? ing : (ing.name || String(ing)),
      quantity: typeof ing === 'object' ? (ing.quantity || 0) : 0,
      unit: typeof ing === 'object' ? (ing.unit || '') : '',
    }));
    setEditedIngredients(current);
    setIsCustomizing(true);
    setPatchedRecipe(null);
    setPatchWarnings([]);
    setStepInsertions([]);
  };
  
  const handleStopCustomizing = () => {
    setIsCustomizing(false);
    setEditedIngredients([]);
    setPatchedRecipe(null);
    setPatchWarnings([]);
    setStepInsertions([]);
  };
  
  const handleRemoveIngredient = (index: number) => {
    const updated = editedIngredients.filter((_, i) => i !== index);
    setEditedIngredients(updated);
  };
  
  const handleOpenReplaceModal = (index: number) => {
    setEditingIngredientIndex(index);
    setCustomizePickerMode('replace');
    setCustomizeActiveSection(null);
    setShowCustomizeProductPicker(true);
  };
  
  const handleOpenAddModal = () => {
    setEditingIngredientIndex(null);
    setCustomizePickerMode('add');
    setCustomizeActiveSection(null);
    setShowCustomizeProductPicker(true);
  };

  // iOS presents every RN Modal with its own view controller, so the product
  // picker must never be torn down in the same commit as the amount sheet it
  // presents: UIKit then rejects the inner dismissal and leaves an invisible
  // full-screen controller on top that swallows every touch. The amount sheet
  // is always dismissed first, and the picker follows once that dismissal has
  // actually landed.
  const closePickerAfterAmountRef = useRef(false);
  const closePickerFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const closeCustomizePicker = useCallback(() => {
    closePickerAfterAmountRef.current = false;
    if (closePickerFallbackRef.current) {
      clearTimeout(closePickerFallbackRef.current);
      closePickerFallbackRef.current = null;
    }
    setShowCustomizeProductPicker(false);
    setCustomizePickerSearch('');
    setCustomizeActiveSection(null);
    // Both are re-set by the open handlers; clearing them here keeps a closed
    // picker from carrying a stale replace target into the next session.
    setEditingIngredientIndex(null);
    setCustomizePickerMode('add');
  }, []);

  const requestCloseCustomizePicker = useCallback(() => {
    if (pendingCustomizeItem === null) {
      closeCustomizePicker();
      return;
    }
    closePickerAfterAmountRef.current = true;
    setPendingCustomizeItem(null);
    if (closePickerFallbackRef.current) clearTimeout(closePickerFallbackRef.current);
    closePickerFallbackRef.current = setTimeout(() => {
      closePickerFallbackRef.current = null;
      if (closePickerAfterAmountRef.current) closeCustomizePicker();
      // Android renders modals as dialogs, has no stacked presentation to wait
      // for and never fires `onDismiss`, so it closes on the next tick.
    }, Platform.OS === 'ios' ? MODAL_DISMISS_TIMEOUT_MS : 0);
  }, [pendingCustomizeItem, closeCustomizePicker]);

  const handleAmountSheetDismissed = useCallback(() => {
    if (!closePickerAfterAmountRef.current) return;
    closeCustomizePicker();
  }, [closeCustomizePicker]);

  useEffect(() => () => {
    if (closePickerFallbackRef.current) clearTimeout(closePickerFallbackRef.current);
  }, []);
  
  const handleSaveIngredientModal = () => {
    const name = ingredientModalName.trim();
    if (!name) return;
    
    const qty = parseFloat(ingredientModalQty) || 0;
    const unit = ingredientModalUnit.trim();
    
    if (editingIngredientIndex !== null) {
      // Replace mode
      const updated = [...editedIngredients];
      updated[editingIngredientIndex] = { name, quantity: qty, unit };
      setEditedIngredients(updated);
    } else {
      // Add mode
      setEditedIngredients([...editedIngredients, { name, quantity: qty, unit }]);
    }
    setShowIngredientModal(false);
  };
  
  // Step 1: tap a product → open the amount-adjustment step
  const handleCustomizePickItem = (invItem: FamilyAwareInventoryItem) => {
    const qty = String(invItem.quantity ?? 1);
    setPendingCustomizeItem(invItem);
    setPendingCustomizeQty(qty);
    setPendingCustomizeUnit(resolvePickUnitForItem(invItem));
    setPendingCustomizeSel({ start: 0, end: qty.length });
  };

  // Step 2: confirm the chosen amount → apply replace/add with that amount
  const handleConfirmCustomizeAmount = () => {
    const picked = pendingCustomizeItem;
    if (!picked) return;
    const targetIndex = editingIngredientIndex;

    try {
      const name = getTranslatedName(picked.name);
      const quantity = parseFloat(pendingCustomizeQty) || 0;
      const unit = pendingCustomizeUnit;

      setEditedIngredients((prev) => {
        // Rows can be removed while the picker is open, so the replace target
        // is re-checked against the list it is actually applied to.
        if (customizePickerMode === 'replace' && targetIndex !== null && targetIndex < prev.length) {
          const updated = [...prev];
          updated[targetIndex] = { name, quantity, unit };
          return updated;
        }
        return [...prev, { name, quantity, unit }];
      });
    } catch (error) {
      holoAlert(
        t('recipeDetailScreen.alerts.updateFailedTitle'),
        error instanceof Error ? error.message : t('common.connectionError'),
      );
    } finally {
      // The picker closes even when the update above failed, so the user is
      // never left staring at a sheet that no longer does anything.
      requestCloseCustomizePicker();
    }
  };
  
  const handleApplyChanges = () => {
    if (!recipe) return;
    
    // Compute diff from original to edited
    const originalIngs = (recipe.ingredients || []).map((ing: any) => ({
      name: typeof ing === 'string' ? ing : (ing.name || String(ing)),
      quantity: typeof ing === 'object' ? (ing.quantity || 0) : 0,
      unit: typeof ing === 'object' ? (ing.unit || '') : '',
    }));
    
    const { replaced, added, removed } = computeIngredientDiff(originalIngs, editedIngredients);
    
    // Apply patch locally (instant, no network call needed)
    const diff: RecipeDiff = {
      replaced,
      added,
      removed,
      step_insertions: [],
    };
    
    const result = applyRecipePatch(recipe as any, diff);
    setPatchedRecipe(result.recipe as any as Recipe);
    setPatchWarnings(result.warnings);
    
    // If there are added ingredients, show step insertion picker
    if (added.length > 0) {
      setPendingAdditions(added);
      setCurrentInsertionIndex(0);
      setStepInsertions([]);
      setShowStepInsertionPicker(true);
    }
    
    setIsCustomizing(false);
  };
  
  const handleStepInsertionChoice = (stepNumber: number | null) => {
    const addition = pendingAdditions[currentInsertionIndex];
    
    if (stepNumber !== null && addition) {
      // Resolve template from i18n
      const insertionText = t('recipeDetail.stepInsertionTemplate', { name: addition.name });
      const newInsertions = [...stepInsertions, { step: stepNumber, text: insertionText }];
      setStepInsertions(newInsertions);
      
      // Re-apply patch with step insertions
      if (recipe) {
        const originalIngs = (recipe.ingredients || []).map((ing: any) => ({
          name: typeof ing === 'string' ? ing : (ing.name || String(ing)),
          quantity: typeof ing === 'object' ? (ing.quantity || 0) : 0,
          unit: typeof ing === 'object' ? (ing.unit || '') : '',
        }));
        const { replaced, added, removed } = computeIngredientDiff(originalIngs, editedIngredients);
        const diff: RecipeDiff = { replaced, added, removed, step_insertions: newInsertions };
        const result = applyRecipePatch(recipe as any, diff);
        setPatchedRecipe(result.recipe as any as Recipe);
        setPatchWarnings(result.warnings);
      }
    }
    
    // Move to next addition or close
    if (currentInsertionIndex < pendingAdditions.length - 1) {
      setCurrentInsertionIndex(currentInsertionIndex + 1);
    } else {
      setShowStepInsertionPicker(false);
    }
  };
  
  const handleSaveAsMyRecipe = async () => {
    if (!displayRecipe || !recipe) return;
    
    // Build the original snapshot for audit
    const originalSnapshot = {
      ingredients: recipe.ingredients,
      steps: recipe.steps || [],
      title: recipe.title,
      language_code: currentLanguage,
    };
    
    // Build the full diff
    const originalIngs = (recipe.ingredients || []).map((ing: any) => ({
      name: typeof ing === 'string' ? ing : (ing.name || String(ing)),
      quantity: typeof ing === 'object' ? (ing.quantity || 0) : 0,
      unit: typeof ing === 'object' ? (ing.unit || '') : '',
    }));
    const { replaced, added, removed } = computeIngredientDiff(originalIngs, editedIngredients.length > 0 ? editedIngredients : (displayRecipe.ingredients || []));
    const fullDiff = { replaced, added, removed, step_insertions: stepInsertions };
    
    try {
      const success = await saveCustomRecipe(
        displayRecipe,
        recipe.id,
        fullDiff,
        currentLanguage,
        originalSnapshot,
      );

      if (success) {
        setShowHoloProud(true);
      } else {
        holoAlert(
          t('recipeDetailScreen.alerts.updateFailedTitle'),
          t('common.connectionError'),
        );
      }
    } catch (error) {
      // The save button stays enabled off the store's own `finally`, so the
      // only thing missing on failure is telling the user it did not work.
      holoAlert(
        t('recipeDetailScreen.alerts.updateFailedTitle'),
        error instanceof Error ? error.message : t('common.connectionError'),
      );
    }
  };
  
  // Check if editedIngredients differ from original
  const hasIngredientChanges = isCustomizing && recipe && (() => {
    const originalIngs = (recipe.ingredients || []).map((ing: any) => ({
      name: typeof ing === 'string' ? ing : (ing.name || String(ing)),
      quantity: typeof ing === 'object' ? (ing.quantity || 0) : 0,
      unit: typeof ing === 'object' ? (ing.unit || '') : '',
    }));
    if (originalIngs.length !== editedIngredients.length) return true;
    return originalIngs.some((orig, i) => {
      const edited = editedIngredients[i];
      return !edited || orig.name.toLowerCase() !== edited.name.toLowerCase() || orig.quantity !== edited.quantity || orig.unit !== edited.unit;
    });
  })();

  // Analytics "from fridge" is the Recipes cards' rule, saved at cook time: the
  // phone's `fridgeMatch` on this recipe against the fridge before anything is deducted.
  const cookFromFridge = (): boolean =>
    !!recipe && isFromFridge(fridgeMatch(ingredientNamesOf(recipe.ingredients), familyAwareInventoryItems.map((item) => item.name)));

  const handleCookNow = async () => {
    if (!recipe || !recipe.ingredients) return;
    const cookedFromFridge = cookFromFridge();

    try {
      // Parse ingredients
      const ingredients = recipe.ingredients.map((ing: any) => {
        if (typeof ing === 'string') {
          return { name: ing, quantity: 1, unit: 'pieces' };
        }
        return {
          name: ing.name || String(ing),
          quantity: ing.quantity || 1,
          unit: ing.unit || 'pieces',
        };
      });

      // Call auto-deduction service
      const result = await inventoryDeductionService.deductIngredients(ingredients, {
        createLeftovers: true,
        updateExpiration: true,
        addToShoppingList: true,
      });

      // Track partial deductions in recently deleted so user can undo them
      // Skip micro-use products — they reduce silently, no undo trail
      if (result.matchedIngredients.length > 0) {
        try {
          const { useRecentlyDeletedStore } = require('@/store/useRecentlyDeletedStore');
          const currentItems = useInventoryStore.getState().items;
          for (const match of result.matchedIngredients) {
            if (match.quantityDeducted > 0 && match.quantityDeducted < match.inventoryItem.quantity) {
              if (isMicroUseProduct(match.inventoryItem.name)) continue;
              const fullItem = currentItems.find((i: any) => i.id === match.inventoryItem.id);
              if (fullItem) {
                await useRecentlyDeletedStore.getState().trackPartialUsage(fullItem, match.quantityDeducted);
              }
            }
          }
        } catch {}
      }

      // Refresh inventory
      if (user?.id) {
        await fetchItems(user.id);
      }

      // Track recipe cooked for insights (fire-and-forget)
      try {
        trackRecipeCooked({
          recipeId: recipe.id || recipe.slug || '',
          recipeName: recipe.name || recipe.title || '',
          servings: recipe.servings ? Number(recipe.servings) : 2,
          totalKcal: recipe.nutrition?.calories ? Number(recipe.nutrition.calories) : undefined,
          fromFridge: cookedFromFridge,
        });
      } catch {}

      // A good moment for the App Store / Google Play rating (throttled inside the store).
      requestStoreReview();

      // Show results
      const messages: string[] = [];
      
      if (result.matchedIngredients.length > 0) {
        const deducted = result.matchedIngredients
          .map(m => `${ingredientInList(m.inventoryItem.name)} (${formatWithUnit(m.quantityDeducted, m.inventoryItem.unit)})`)
          .join(', ');
        messages.push(`${t('recipeDetailScreen.alerts.deductedLabel')}: ${deducted}`);
      }

      if (result.shortagesDetected.length > 0) {
        const shortages = result.shortagesDetected
          .map(s => t('recipeDetailScreen.alerts.shortageItem', { name: ingredientInList(s.ingredient.name), shortage: s.shortage, unit: s.ingredient.unit }))
          .join(', ');
        messages.push(`${t('recipeDetailScreen.alerts.shortagesLabel')}: ${shortages}`);
      }

      if (result.leftoversCreated.length > 0) {
        const leftovers = result.leftoversCreated
          .map(l => t('recipeDetailScreen.alerts.leftoverItem', { name: ingredientInList(l.name), quantity: l.quantity, unit: l.unit }))
          .join(', ');
        messages.push(`${t('recipeDetailScreen.alerts.leftoversLabel')}: ${leftovers}`);
      }

      if (result.shoppingListItemsAdded && result.shoppingListItemsAdded > 0) {
        messages.push(t('recipeDetailScreen.alerts.shoppingAdded', { count: result.shoppingListItemsAdded }));
      }

      if (result.errors.length > 0) {
        messages.push(`${t('recipeDetailScreen.alerts.errorsLabel')}: ${result.errors.join(', ')}`);
      }

      if (messages.length > 0) {
        holoAlert(
          result.success ? t('recipeDetailScreen.alerts.successTitle') : t('recipeDetailScreen.alerts.partialSuccessTitle'),
          messages.join('\n\n'),
          [{ text: t('common.done') }]
        );
      } else {
        holoAlert(t('recipeDetailScreen.alerts.noMatchesTitle'), t('recipeDetailScreen.alerts.noIngredientsDeducted'));
      }
    } catch (error: any) {
      console.error('Error in auto-deduction:', error);
      holoAlert(
        t('recipeDetailScreen.alerts.deductionFailedTitle'),
        error.message || t('recipeDetailScreen.alerts.deductionFailedMessage'),
        [{ text: t('common.done') }]
      );
    }
  };

  // Open the modal to select which ingredients were used
  const handleOpenUsedIngredientsModal = useCallback(() => {
    // Match recipe ingredients with actual inventory items
    const matched: typeof matchedInventoryItems = [];
    const initialSelected = new Set<string>();

    availableIngredients.forEach((ing) => {
      // Own products come first in the family-aware list, so a member's product
      // is only reached for an ingredient the user doesn't have themselves. It
      // already carries the shared id prefix, which routes the deduction through
      // the permission-checked backend flow to the owner's item.
      const matchingItem =
        (ing.inventoryItemId ? familyAwareInventoryItems.find((item) => item.id === ing.inventoryItemId) : undefined) ??
        familyAwareInventoryItems.find((item) => isSameOrVariantProduct(item.name, ing.name));
      if (!matchingItem) return;

      // Multiple recipe ingredients can map to the same inventory item (e.g.
      // coconut milk + grated coconut → one "Coconut"). Only add each inventory
      // item once so it isn't shown or deducted twice.
      if (matched.some((m) => m.id === matchingItem.id)) return;

      matched.push({
        id: matchingItem.id,
        ingredientName: ing.name,
        inventoryItem: matchingItem,
        recipeQuantity: adjustQuantity(ing.quantity),
        recipeUnit: ing.unit,
      });
      initialSelected.add(matchingItem.id);
    });

    setMatchedInventoryItems(matched);
    setSelectedIngredients(initialSelected);
    const snapshot = JSON.stringify(matched.map((m) => ({
      id: m.id,
      qty: m.inventoryItem.quantity,
      unit: m.inventoryItem.unit,
      name: m.inventoryItem.name,
      emoji: m.inventoryItem.emoji,
      cat: m.inventoryItem.category,
      loc: m.inventoryItem.location,
    })));
    setInitialMatchSnapshot(snapshot);
    setInitialSelectedSnapshot(JSON.stringify([...initialSelected].sort()));
    setUsedPreviewKey((k) => k + 1);
    setShowUsedIngredientsModal(true);
  }, [availableIngredients, familyAwareInventoryItems, adjustQuantity]);

  // The evening check-in's "Yes, I made it": open "I cooked this" once, as soon as the fridge is matched.
  const openCookedDone = useRef(false);
  useEffect(() => {
    if (!route.params?.openCooked || openCookedDone.current || !recipe?.ingredients?.length || familyAwareInventoryItems.length === 0) return;
    openCookedDone.current = true;
    handleOpenUsedIngredientsModal();
  }, [route.params?.openCooked, recipe, familyAwareInventoryItems.length, handleOpenUsedIngredientsModal]);

  // Step 1 of the customize picker: the unit its amount editor opens on.
  const resolvePickUnitForItem = useCallback(
    (invItem: FamilyAwareInventoryItem): string => resolvePickUnit(invItem, isImperial),
    [isImperial],
  );

  const EDIT_UNITS = isImperial ? IMPERIAL_UNITS : METRIC_UNITS;

  const getEditUnitLabel = useCallback((unit: string) => {
    if (translateUnit) return translateUnit(unit);
    return t(`inventory.units.${unit}`, { defaultValue: unit });
  }, [translateUnit, t]);


  // Actually perform the inventory deduction and show log-meal prompt
  const executeInventoryDeduction = async (remainderMode: 'keep' | 'remove' = 'keep') => {
    setIsRemovingIngredients(true);
    // Tonight's dish is cooked: the evening check-in no longer asks about it.
    if (recipeId) usePlannedDish.getState().clear(recipeId);
    const cookedFromFridge = cookFromFridge();

    // Match the ~5s minimum display used by the other recipe-page Holo loadings.
    const loadingStartTime = Date.now();
    const MIN_DISPLAY_MS = 5000;
    const waitForMinDisplay = async () => {
      const elapsed = Date.now() - loadingStartTime;
      if (elapsed < MIN_DISPLAY_MS) {
        await new Promise(r => setTimeout(r, MIN_DISPLAY_MS - elapsed));
      }
    };

    const { markAsUsed, updateItem, consumeQuantity, deleteItem } = useInventoryStore.getState();

    // Remove any leftover "Just Used" open remainder for a product (mode A). The
    // sealed row is deleted separately; here we only clear the opened rest.
    // trackDeleted:false → gone for good, not shown in "Recently Deleted".
    const clearJustUsedRemainder = async (name: string, unit: string, excludeId: string) => {
      const justUsedRow = findExistingProduct(
        useInventoryStore.getState().items.filter((i) => i.id !== excludeId),
        name,
        'just_used',
        'fridge',
        unit,
      );
      if (justUsedRow) {
        await deleteItem(justUsedRow.id, { trackDeleted: false });
      }
    };
    const removedItems: string[] = [];
    // Shared family products the current user isn't allowed to delete are left
    // untouched and reported afterwards.
    const skippedNoPermission: string[] = [];
    // Used amounts + per-100g values of every deducted ingredient, for the
    // per-portion nutrition of the logged meal.
    const usedNutritionEntries: UsedNutritionEntry[] = [];

    try {
      const selectedItems = matchedInventoryItems.filter((item) =>
        selectedIngredients.has(item.id)
      );

      // Resolve the shared delete permission for the whole selection up front,
      // using the same rule as every other delete entry point.
      const { denied } = await ensureCanDeleteProducts(
        selectedItems.map((m) => ({
          id: m.id,
          user_id: (m.inventoryItem as any).user_id,
          family_group_id: (m.inventoryItem as any).family_group_id,
        })),
      );
      const deniedIds = new Set(denied.map((d) => d.id));

      for (const matched of selectedItems) {
        const isFamily = isSharedProductId(matched.id);
        // Chosen action: 'remove' deletes every product fully with nothing
        // returned to Just Used; 'keep' (default) uses the improved formula.
        const removeCompletely = remainderMode === 'remove';

        // Shared family product: enforce the deletion permission, then reduce
        // its quantity or fully remove it (which notifies the owner) via the
        // backend-routed store actions.
        if (isFamily) {
          if (deniedIds.has(matched.id)) {
            skippedNoPermission.push(getTranslatedName(matched.inventoryItem.name));
            continue;
          }
          // A row edited in the preview carries the edited amount and unit;
          // the shared product as stored is what the amount is taken from.
          const famStored = familyAwareInventoryItems.find((inv) => inv.id === matched.id) ?? matched.inventoryItem;
          const famQty = famStored.quantity;
          // Same rule as own products below: the recipe's amount brought into
          // the unit the shared product is stored in, capped at what exists.
          const famConsumption = resolveRecipeConsumption({
            recipeQuantity: matched.recipeQuantity,
            recipeUnit: matched.recipeUnit,
            itemName: famStored.name,
            itemUnit: famStored.unit,
            availableQuantity: famQty,
          });
          // No amount that can be expressed in the stored unit means no amount
          // to take. Someone else's product is the last thing to guess with.
          if (!famConsumption.converted) continue;
          const famUsed = famConsumption.usedQuantity;
          try {
            if (famUsed < famQty) {
              await updateItem(matched.id, { quantity: famQty - famUsed });
            } else {
              await markAsUsed(matched.id);
            }
            // "Remove completely" only means the leftover is not kept.
            if (removeCompletely) {
              await clearJustUsedRemainder(famStored.name, famStored.unit, matched.id);
            }
            removedItems.push(getTranslatedName(matched.inventoryItem.name));
            usedNutritionEntries.push({
              quantity: famUsed,
              unit: famStored.unit,
              name: matched.inventoryItem.name,
              calories_per_100g: (matched.inventoryItem as any).calories_per_100g,
              protein_per_100g: (matched.inventoryItem as any).protein_per_100g,
              fat_per_100g: (matched.inventoryItem as any).fat_per_100g,
              carbs_per_100g: (matched.inventoryItem as any).carbs_per_100g,
            });
          } catch {
            skippedNoPermission.push(getTranslatedName(matched.inventoryItem.name));
          }
          continue;
        }

        const realItem = inventoryItems.find((inv) => inv.id === matched.id);
        const microUse = isMicroUseProduct(matched.inventoryItem.name);

        const availableQuantity = realItem?.quantity ?? matched.inventoryItem.quantity;
        // The stored unit, not one picked or edited in the preview: the amount
        // is taken from the product as it sits in the fridge.
        const storedUnit = realItem?.unit ?? matched.inventoryItem.unit;
        const consumption = resolveRecipeConsumption({
          recipeQuantity: matched.recipeQuantity,
          recipeUnit: matched.recipeUnit,
          itemName: realItem?.name ?? matched.inventoryItem.name,
          itemUnit: storedUnit,
          availableQuantity,
        });
        // An ingredient with no amount, or one measured in something that says
        // nothing about how much of this product it is, gives no number to
        // subtract. Reading that as "all of it" is what emptied a 500 ml bottle
        // of oil for the two spoons a recipe poured, so the product is left as
        // it is and reported as neither removed nor eaten.
        if (!consumption.converted) continue;
        const usedQuantity = consumption.usedQuantity;

        if (removeCompletely) {
          // Mode A decides what happens to the leftover: nothing is handed back
          // to "Just Used", and any open remainder the product had is dropped.
          // It still takes only what the recipe used, so the row itself goes
          // (into "Recently Deleted", like a normal delete) only when that used
          // up everything left.
          if (realItem) {
            const remaining = realItem.quantity - usedQuantity;
            if (remaining >= JUST_USED_EPSILON) {
              await updateItem(matched.id, { quantity: remaining });
            } else {
              await deleteItem(matched.id);
            }
          }
          await clearJustUsedRemainder(matched.inventoryItem.name, storedUnit, matched.id);
        } else if (microUse) {
          // Micro-use: reduce in place, never move to just_used or recently deleted
          if (realItem) {
            const newQty = Math.max(realItem.quantity - usedQuantity, 0);
            await updateItem(matched.id, { quantity: newQty });
          }
        } else if (realItem && usedQuantity < realItem.quantity) {
          // Only the opened/touched unit's remainder goes to "Just Used"; the
          // untouched sealed stock stays in its section. The unit/package size is
          // resolved from the item (stored unit_size -> defaults table -> bulk).
          await consumeQuantity(matched.id, usedQuantity);
        } else {
          await markAsUsed(matched.id);
        }
        removedItems.push(getTranslatedName(matched.inventoryItem.name));
        usedNutritionEntries.push({
          quantity: usedQuantity,
          unit: storedUnit,
          name: matched.inventoryItem.name,
          calories_per_100g: matched.inventoryItem.calories_per_100g,
          protein_per_100g: matched.inventoryItem.protein_per_100g,
          fat_per_100g: matched.inventoryItem.fat_per_100g,
          carbs_per_100g: matched.inventoryItem.carbs_per_100g,
        });
      }

      if (user?.id) {
        await fetchItems(user.id);
      }
      // Keep shared inventory in sync after touching family products.
      if (showFamilyItems) {
        try { await fetchFamilyInventory(); } catch {}
      }

      await waitForMinDisplay();
      // One native modal moves at a time on iOS: the opaque loading overlay
      // nested in the preview closes first, then the preview, and only then
      // may the servings question present. All three in one render left the
      // overlay's empty window over the app, a black screen.
      const modalClosed = () => new Promise<void>((r) => setTimeout(r, Platform.OS === 'ios' ? MODAL_DISMISS_TIMEOUT_MS : 0));
      setIsRemovingIngredients(false);
      await modalClosed();
      setShowUsedIngredientsModal(false);
      await modalClosed();

      // Let the user know which shared products couldn't be removed for lack of
      // permission (the rest were still deducted).
      if (skippedNoPermission.length > 0) {
        holoAlert(
          t('profile.family.deleteNotAllowedTitle', 'Permission needed'),
          t('profile.family.deleteNotAllowedMessage', "You don't have permission to delete products added by other family members. The family group owner can enable this."),
        );
      }

      if (removedItems.length > 0) {
        // One person's portion, taken from the recipe's own per-serving
        // nutrition — the same numbers the card chips and the "per serving"
        // block show, so every surface agrees. What reaches the diary is this
        // times the servings the user says they ate.
        //
        // The deducted fridge items are NOT the source: they are only whatever
        // of the dish happened to be in stock (4 of 11 ingredients for a
        // falafel bowl), and each one is dropped again unless it carries
        // per-100g values — which collapsed a whole meal to a clove of
        // garlic. They stay as the fallback for recipes with no nutrition of
        // their own, flagged as an estimate.
        const servingsForLog = Math.max(Number(currentServings) || 1, 1);
        // A portion is PORTION_GRAMS of finished dish, which is what the
        // nutrition block above shows, so the logged entry is that same plate.
        // Without a batch weight a portion cannot be weighed out, and the
        // recipe's own serving stands in for it.
        const recipePortion = recipePortionNutrition(recipe) ?? recipePerServingNutrition(recipe);
        const nutritionTotals = recipePortion
          ? null
          : computeUsedItemsNutrition(usedNutritionEntries);
        let perPortion: PortionNutrition;
        let isEstimate: boolean;
        if (recipePortion) {
          perPortion = recipePortion;
          isEstimate = false;
        } else if (nutritionTotals?.hasAny) {
          perPortion = perPortionNutrition(nutritionTotals, servingsForLog);
          isEstimate = true;
        } else {
          perPortion = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
          isEstimate = true;
        }

        if (perPortion.kcal > 0 && recipe && canUseFeature(planId, 'kcal.log').allowed) {
          // How much was eaten is the user's to say, so the entry goes through
          // the servings question instead of being assumed to be one portion.
          setLogPortions(null);
          setPendingMealLog({ perPortion, isEstimate, fromFridge: cookedFromFridge });
        } else {
          holoAlert(
            t('recipeDetailScreen.alerts.successTitle'),
            `${t('recipeDetailScreen.alerts.removedLabel')}: ${ingredientList(removedItems, { start: false })}`,
            [{ text: t('common.done'), onPress: () => { if (source === 'chat' || source === 'holoHome') handleGoBack(); } }]
          );
        }
      }
    } catch (error) {
      console.error('Error removing ingredients:', error);
      await waitForMinDisplay();
      holoAlert(
        t('recipeDetailScreen.alerts.updateFailedTitle'),
        t('recipeDetailScreen.alerts.updateFailedMessage')
      );
    } finally {
      // The overlay blocks the screen, so it must come down on every path.
      setIsRemovingIngredients(false);
    }
  };

  // Step 2: Ask user if they want to save as their own recipe, then deduct
  const promptSaveAsMyRecipe = (remainderMode: 'keep' | 'remove' = 'keep') => {
    holoAlert(
      t('recipeDetailScreen.alerts.saveAsMyRecipeTitle', 'Save as my recipe?'),
      t('recipeDetailScreen.alerts.saveAsMyRecipeMessage', 'Save this recipe with your changes to My Recipes?'),
      [
        {
          text: t('common.no', 'No'),
          style: 'cancel',
          onPress: () => executeInventoryDeduction(remainderMode),
        },
        {
          text: t('common.yes', 'Yes'),
          onPress: async () => {
            if (displayRecipe && recipe) {
              const originalSnapshot = {
                ingredients: recipe.ingredients,
                steps: recipe.steps || [],
                title: recipe.title,
                language_code: currentLanguage,
              };
              const originalIngs = (recipe.ingredients || []).map((ing: any) => ({
                name: typeof ing === 'string' ? ing : (ing.name || String(ing)),
                quantity: typeof ing === 'object' ? (ing.quantity || 0) : 0,
                unit: typeof ing === 'object' ? (ing.unit || '') : '',
              }));
              const currentIngs = editedIngredients.length > 0
                ? editedIngredients
                : (displayRecipe.ingredients || []);
              const { replaced, added, removed } = computeIngredientDiff(originalIngs, currentIngs);
              const fullDiff = { replaced, added, removed, step_insertions: stepInsertions };
              const success = await saveCustomRecipe(displayRecipe, recipe.id, fullDiff, currentLanguage, originalSnapshot);
              if (success) {
                setShowHoloProud(true);
              }
            }
            executeInventoryDeduction(remainderMode);
          },
        },
      ]
    );
  };

  // Check if user made any changes in the preview modal
  const hasPreviewChanges = useCallback(() => {
    const currentSnapshot = JSON.stringify(matchedInventoryItems.map((m) => ({
      id: m.id,
      qty: m.inventoryItem.quantity,
      unit: m.inventoryItem.unit,
      name: m.inventoryItem.name,
      emoji: m.inventoryItem.emoji,
      cat: m.inventoryItem.category,
      loc: m.inventoryItem.location,
    })));
    const currentSelected = JSON.stringify([...selectedIngredients].sort());
    return currentSnapshot !== initialMatchSnapshot || currentSelected !== initialSelectedSnapshot;
  }, [matchedInventoryItems, selectedIngredients, initialMatchSnapshot, initialSelectedSnapshot]);

  // Step 1: Confirm removal, then proceed to save-recipe prompt if changes were made
  const handleConfirmUsedIngredients = (remainderMode: 'keep' | 'remove' = 'keep') => {
    if (selectedIngredients.size === 0) {
      setShowUsedIngredientsModal(false);
      return;
    }

    holoAlert(
      t('recipeDetailScreen.alerts.confirmRemoveTitle', 'Remove from inventory?'),
      t('recipeDetailScreen.alerts.confirmRemoveMessage', 'The selected products will be deducted from your inventory.'),
      [
        {
          text: t('common.no', 'No'),
          style: 'cancel',
        },
        {
          text: t('common.yes', 'Yes'),
          onPress: () => {
            if (hasPreviewChanges()) {
              promptSaveAsMyRecipe(remainderMode);
            } else {
              executeInventoryDeduction(remainderMode);
            }
          },
        },
      ]
    );
  };

  // Same add-to-plan flow as the calendar button on the recipe list cards:
  // paid-plan gate, then the shared AddToPlanModal day picker.
  const handleAddToPlan = () => {
    if (!recipe) return;
    if (!canPlanMeals) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'recipes.meal_plan',
        requiredPlan: getRequiredPlan('recipes.meal_plan'),
        returnRoute: 'RecipeDetail',
        returnParams: { recipeId: recipe.id },
      });
      return;
    }
    setPlanModalRecipe(recipe);
  };

  const handleToggleFavorite = async () => {
    if (!recipe) return;
    if (!canFavorite) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'recipes.favorite',
        requiredPlan: getRequiredPlan('recipes.favorite'),
        returnRoute: 'RecipeDetail',
        returnParams: { recipeId: recipe.id },
      });
      return;
    }
    
    setIsTogglingFavorite(true);
    try {
      await toggleFavorite(recipe.id);
    } catch (error) {
      console.error('Error toggling favorite:', error);
      holoAlert(t('recipeDetailScreen.alerts.favoriteFailedTitle'), t('recipeDetailScreen.alerts.favoriteFailedMessage'));
    } finally {
      setIsTogglingFavorite(false);
    }
  };

  // Load the persisted "Another recipe" usage count once on mount.
  useEffect(() => {
    let isMounted = true;
    (async () => {
      const stored = await zustandStorage.getItem(AI_ANOTHER_RECIPE_COUNT_KEY);
      const parsed = typeof stored === 'number' ? stored : Number(stored);
      if (isMounted && Number.isFinite(parsed) && parsed > 0) {
        setAiAnotherRecipeCount(parsed);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  // "Another recipe" is limited to AI_ANOTHER_RECIPE_LIMIT uses, but only when the
  // current recipe was generated by AI (not a base/library recipe).
  const isCurrentRecipeAi = isAiGeneratedRecipe(recipe);
  // 26 Nov 2026 (Mariia): a recipe imported from a link keeps its own photo, opens its video,
  // and names where it came from instead of "Holo: Custom".
  const importedFrom: { url: string; host: string } | null = (() => {
    const r: any = recipe;
    if (!r || !(r.tags ?? []).includes('imported')) return null;
    const url: string | undefined = r.source_url ?? r.original_recipe_snapshot?.url;
    if (!url) return null;
    let host: string = r.original_recipe_snapshot?.host ?? '';
    if (!host) {
      try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { host = ''; }
    }
    return { url, host };
  })();
  const importedIsVideo = !!importedFrom && /(instagram|tiktok|youtube|youtu\.be|facebook|vimeo)\./i.test(importedFrom.url);
  const [importedPhotoFailed, setImportedPhotoFailed] = useState(false);
  const anotherRecipeLimitReached =
    isCurrentRecipeAi && aiAnotherRecipeCount >= AI_ANOTHER_RECIPE_LIMIT;

  const handleAnotherRecipe = useCallback(async () => {
    if (!recipe) return;

    // Enforce the limit only for AI-generated recipes.
    const currentIsAi = isAiGeneratedRecipe(recipe);
    if (currentIsAi && aiAnotherRecipeCount >= AI_ANOTHER_RECIPE_LIMIT) {
      return;
    }
    
    // Set generating state immediately for fast feedback
    const cuisineKey = recipe.cuisine?.toLowerCase().replace(/\s+/g, '_') || null;
    useRecipeStore.setState({ isGenerating: true, generatingCuisine: cuisineKey });

    // Keep the Holo loading visible for a minimum time so all recipe-page
    // loadings last roughly as long as the Holo Suggestions one (5s).
    const loadingStartTime = Date.now();
    const MIN_DISPLAY_MS = 5000;
    
    try {
      const store = useRecipeStore.getState();

      let newRecipe: Recipe | null = null;

      // If this is a Holo recipe (generated from the user's selected products via the
      // hologram), regenerate a NEW Holo recipe from the SAME ingredients.
      if (isHoloGeneratedRecipe(recipe)) {
        const holoIngredients = store.holoRecipeIngredients;
        if (holoIngredients && holoIngredients.length > 0) {
          const generated = await generateHoloRecipeFromIngredients(holoIngredients);
          newRecipe = generated.recipe;
          // Each regeneration decides afresh which products it can cook with.
          store.setHoloRecipeUnusedProducts(generated.unusedProducts);
          store.setCurrentRecipe(newRecipe);
        }
      }

      // If this recipe was created from the user's selected ingredients + filters
      // (it belongs to the saved search context), generate a NEW recipe from the
      // SAME ingredients + filters instead of a random one. Otherwise (a browsed
      // base recipe) fall back to the random database lookup.
      if (!newRecipe) {
        const ctx = store.lastSearchContext;
        const belongsToContext = !!ctx && (
          ctx.sourceRecipeId === recipe.id ||
          (ctx.shownRecipeIds || []).includes(recipe.id)
        );

        if (belongsToContext) {
          newRecipe = await store.generateAnotherFromContext(recipe);
        }
      }
      if (!newRecipe) {
        // Use fast database lookup instead of slow AI generation
        newRecipe = await store.generateAnotherRecipeFast(recipe);
      }
      
      // Update local state with the new recipe
      setRecipe(newRecipe);

      // Count this use against the AI limit and persist it across sessions.
      if (currentIsAi) {
        const nextCount = aiAnotherRecipeCount + 1;
        setAiAnotherRecipeCount(nextCount);
        zustandStorage.setItem(AI_ANOTHER_RECIPE_COUNT_KEY, nextCount);
      }
      
      // Scroll to top to show the new recipe from the beginning
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      
      // Check favorite status for the new recipe
      if (newRecipe) {
        fetchFavoriteStatus(newRecipe.id);
      }
    } catch (error: any) {
      // Regenerating from the same products can legitimately come back empty —
      // the same expected outcome the first generation has, so it gets the same
      // calm dialog and a quiet log rather than a "failed" message and a red-box.
      if (error instanceof HoloRecipeNotPossibleError) {
        console.log('[HoloRecipe] No recipe possible from the selected products');
        holoAlert(
          t('holo.alerts.noRecipeFromSelectionTitle'),
          error.message || t('holo.alerts.noRecipeFromSelection')
        );
        return;
      }
      console.error('Error fetching another recipe:', error);
      // The store throws raw English error strings (e.g. "No more recipes for
      // these ingredients" / "No more recipes available"). Never surface those
      // to the user, since they wouldn't be translated. Map the "no more
      // recipes" case to its localized alert, otherwise use the localized
      // generic failure message.
      const rawMessage = String(error?.message || '');
      const isNoMoreRecipes = /no more recipes/i.test(rawMessage);
      if (isNoMoreRecipes) {
        holoAlert(
          t('recipeDetailScreen.alerts.noMoreRecipesTitle'),
          t('recipeDetailScreen.alerts.noMoreRecipesMessage')
        );
      } else {
        holoAlert(
          t('recipeDetailScreen.alerts.anotherFailedTitle'),
          t('recipeDetailScreen.alerts.anotherFailedMessage')
        );
      }
    } finally {
      const elapsed = Date.now() - loadingStartTime;
      if (elapsed < MIN_DISPLAY_MS) {
        await new Promise(r => setTimeout(r, MIN_DISPLAY_MS - elapsed));
      }
      useRecipeStore.setState({ isGenerating: false, generatingCuisine: null });
    }
  }, [recipe, fetchFavoriteStatus, t, aiAnotherRecipeCount]);

  const handleAddMissingToShopping = () => {
    // shopping.add_from_recipe, gated before the confirm dialog, so a plan
    // without it is offered the plan rather than a preview the save would refuse.
    if (!canUseFeature(planId, 'shopping.add_from_recipe').allowed) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'shopping.add_from_recipe',
        requiredPlan: getRequiredPlan('shopping.add_from_recipe'),
        returnRoute: 'RecipeDetail',
        returnParams: { recipeId: recipe?.id },
      });
      return;
    }

    // Preview the exact products and amounts that will be added before
    // confirming — the same servings-adjusted values the "To Get" list shows.
    const previewList = missingIngredients
      .map((ing) => {
        const adjustedQty = adjustQuantity(ing.quantity);
        const label = getTranslatedName(ing.name);
        return adjustedQty && ing.unit
          ? `• ${label} (${formatWithUnit(adjustedQty, ing.unit)})`
          : `• ${label}`;
      })
      .join('\n');
    const baseMessage = t('recipeDetailScreen.alerts.confirmShoppingMessage', { count: missingIngredients.length });
    holoAlert(
      t('recipeDetailScreen.alerts.confirmShoppingTitle'),
      previewList ? `${baseMessage}\n\n${previewList}` : baseMessage,
      [
        { text: t('recipeDetailScreen.alerts.confirmShoppingCancel'), style: 'cancel' },
        { text: t('recipeDetailScreen.alerts.confirmShoppingConfirm'), onPress: performAddMissingToShopping },
      ]
    );
  };

  /**
   * `replaceWith`: a similar product goes on the list in place of the missing
   * ingredient (Holo's "or something similar", 12 Oct), its amount × the rule ratio.
   */
  const performAddMissingToShopping = async (only?: string[] | string, replaceWith?: Record<string, { name: string; ratio: number }>) => {
    // S10 passes a subset; the confirm dialog passes nothing (or a button value).
    const toAdd = Array.isArray(only) ? missingIngredients.filter((ing) => only.some((n) => n.toLowerCase() === ing.name.toLowerCase())) : missingIngredients;
    const toastId = holoToast.loading(t('holoToast.shopping.adding', 'Holo is adding to your shopping list'));
    try {
      // A batch past the plan's unticked-item cap adds nothing (the limit gate opens Pricing).
      assertShoppingRoomFor(currentListId, toAdd.map((ing) => (replaceWith?.[ing.name] ? replaceWith[ing.name].name : cleanIngredientName(ing.name))));

      // Get or create a shopping list
      let listId = currentListId;
      if (!listId) {
        const userId = user?.id;
        listId = await createList('Shopping List', userId);
      }
      
      // Build a short readable recipe label (max ~20 chars)
      const fullTitle = recipe?.title || recipe?.name || '';
      const shortRecipeName = fullTitle.length > 22 ? fullTitle.slice(0, 20).trimEnd() + '…' : fullTitle;

      // Add missing ingredients to shopping list with recipe reference.
      // Amounts are stored for the recipe's own servings, so buy the amount the
      // chosen servings actually need — the same value the "To Get" list shows —
      // then convert it to the whole units the shopping list holds.
      for (const ing of toAdd) {
        const alt = replaceWith?.[ing.name];
        const name = alt ? alt.name : cleanIngredientName(ing.name);
        const aisle = getShoppingCategoryFromIngredient(name);
        const needed = adjustQuantity(ing.quantity);
        const amount = toShoppingQuantity(
          name,
          alt && needed != null ? replacementQuantity(needed, ing.unit ?? '', alt.ratio) : needed,
          ing.unit,
          aisle
        );
        await addShoppingItem(listId, {
          name,
          quantity: amount.quantity,
          unit: amount.unit,
          aisle_category: aisle,
          is_checked: false,
          source: 'recipe',
          recipe_id: recipe?.id || null,
          recipe_name: shortRecipeName || null,
        });
      }
      
      holoToast.success(
        t('holoToast.shopping.added', { count: toAdd.length, defaultValue: '{{count}} items added to your shopping list' }),
        {
          id: toastId,
          title: t('holoToast.title.success', 'All set!'),
          onPress: () => (navigation as any).popTo('Main', { screen: 'ShoppingList' }),
        },
      );
      return true;
    } catch (error) {
      if (handleShoppingLimit(error, { toastId })) return false;
      console.error('Error adding to shopping list:', error);
      holoToast.error(t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"), { id: toastId, title: t('holoToast.title.error', 'Oops') });
      return false;
    }
  };

  // Holo upgrade S10: Cook it anyway. The server intersects the substitution
  // table with the fridge; this screen only sends the recipe snapshot and shows
  // the result. Already-adapted variants (`key#hash`) do not offer it again.
  const recipeSwapKey: string = String((displayRecipe as any)?.recipe_key ?? displayRecipe?.id ?? '');
  const isAdaptedVariant = recipeSwapKey.includes('#');
  const adaptedInfo = (displayRecipe as any)?.adapted as { kcal_diff: number | null; swaps: { name: string }[] } | undefined;
  const swappedNames = new Set((adaptedInfo?.swaps ?? []).map((s) => s.name.toLowerCase()));
  // The preview body has to match the server schema. One long step, a
  // fractional serving or a non-string instruction used to 400 the whole
  // call, and the replacement bubble then never appeared.
  const swapTitle = typeof displayRecipe?.title === 'string' ? displayRecipe.title.trim().slice(0, 200) : '';
  const rawServings = Number(displayRecipe?.servings);
  const swapServings = Number.isFinite(rawServings) && rawServings > 0 ? Math.min(50, Math.max(1, Math.round(rawServings))) : undefined;
  const swapIngredients = mergedIngredientsSource.flatMap((ing) => {
    const raw = String(ing.name ?? '').trim();
    const name = (englishProductName(raw) || raw).slice(0, 120);
    if (!name) return [];
    const quantity = typeof ing.quantity === 'number' && Number.isFinite(ing.quantity) ? ing.quantity : null;
    const unit = typeof ing.unit === 'string' && ing.unit.trim() ? ing.unit.trim().slice(0, 40) : null;
    return [{ name, quantity, unit }];
  }).slice(0, 60);
  const rawSteps = displayRecipe?.instructions ?? (displayRecipe?.steps ?? []).map((s: any) => (typeof s === 'string' ? s : s?.description ?? ''));
  const swapSteps = (Array.isArray(rawSteps) ? rawSteps : [])
    .map((s: any) => (typeof s === 'string' ? s : String(s?.description ?? s?.text ?? '')))
    .map((s: string) => s.trim().slice(0, 1000))
    .filter(Boolean)
    .slice(0, 40);
  const swapSnapshot = {
    ...(swapTitle ? { title: swapTitle } : {}),
    ...(swapServings ? { servings: swapServings } : {}),
    ...(swapIngredients.length ? { ingredients: swapIngredients } : {}),
    ...(swapSteps.length ? { steps: swapSteps } : {}),
  };
  const handleSwapCooked = (adapted: Recipe) => {
    (navigation as any).push('RecipeDetail', { recipeId: adapted.id, isCustomRecipe: true, customRecipeData: adapted });
  };

  // Holo's bubble on "To Get" (Mariia, 8 Oct; mockup `docs/mockups/recipe-holo-one-bubble.png`,
  // placed on the To Get line as she asked): one Holo chef, one bubble for every
  // missing item, open by itself. It shows as soon as something is missing
  // (add to the list, or something similar). "Use the swaps" appears when the
  // table-based `/swaps` call names a fridge stand-in. Standard+ only (Free
  // sees nothing). Swapped rows count as missing for the key so applying one
  // does not refetch.
  const [swapPlan, setSwapPlan] = useState<SwapsResult | null>(null);
  const [swapAttempt, setSwapAttempt] = useState(0);
  const [swapRules, setSwapRules] = useState<SwapRule[]>([]);
  const [swapBubbleOpen, setSwapBubbleOpen] = useState(true);
  const [listedNames, setListedNames] = useState<string[]>([]);
  const [rewritingSteps, setRewritingSteps] = useState(false);
  const rewriteKeyRef = useRef<string | null>(null);
  const swapHintsKeyRef = useRef<string | null>(null);
  const swapSnapshotRef = useRef(swapSnapshot);
  swapSnapshotRef.current = swapSnapshot;
  const missingNamesKey = [...missingIngredients.map((m) => m.name), ...appliedSwaps.map((a) => a.ingName)].sort().join('|');
  useEffect(() => {
    setAppliedSwaps([]);
    setListedNames([]);
    setSwapBubbleOpen(true);
    setSwapPlan(null);
    setSwapAttempt(0);
    swapHintsKeyRef.current = null;
  }, [recipeSwapKey]);
  useEffect(() => {
    if (!isPaidUser || isAdaptedVariant || !recipeSwapKey || !missingNamesKey) return;
    const key = `${recipeSwapKey}|${missingNamesKey}`;
    if (swapHintsKeyRef.current === key) return;
    swapHintsKeyRef.current = key;
    let cancelled = false;
    void fetchSwaps(recipeSwapKey, swapSnapshotRef.current).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        // A timed-out preview used to stick, so the bubble never came back
        // for this recipe. One retry, then the list-only bubble stays.
        if (swapHintsKeyRef.current === key) swapHintsKeyRef.current = null;
        if (swapAttempt < 1) setSwapAttempt((n) => n + 1);
        return;
      }
      setSwapPlan(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [isPaidUser, isAdaptedVariant, recipeSwapKey, missingNamesKey, swapAttempt]);
  useEffect(() => {
    if (!isPaidUser) return;
    let cancelled = false;
    fetchSwapRules()
      .then((rules) => {
        if (!cancelled) setSwapRules(rules);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isPaidUser]);
  const localSwaps = swapPlan ? [] : localFridgeSwaps(
    missingIngredients.map((m) => m.name),
    familyAwareInventoryItems.map((i) => ({ id: i.id, name: i.name })),
    swapRules,
  );
  const swapFor = (name: string): Swap | null =>
    swapPlan?.swaps.find((sw) => sw.options[0] && namesMatch(sw.missing, name))
    ?? localSwaps.find((sw) => sw.options[0] && namesMatch(sw.missing, name))
    ?? null;

  const swappable = missingIngredients.flatMap((m) => {
    const sw = swapFor(m.name);
    return sw?.options[0] ? [{ ingName: m.name, missing: sw.missing, option: sw.options[0] }] : [];
  });
  // Identity ingredients (the server's `mains`, A9): the dish itself, never
  // swapped, so Holo says it needs them rather than "nothing stands in" (13 Oct).
  const isMainIngredient = (name: string): boolean => (swapPlan?.mains ?? []).some((m) => namesMatch(m, name));
  const unlisted = missingIngredients.filter((m) => !swapFor(m.name) && !listedNames.includes(m.name)).map((m) => m.name);
  const mainsToList = unlisted.filter(isMainIngredient);
  const othersToList = unlisted.filter((n) => !isMainIngredient(n));
  // Everything "Add N to the list" shops, mains first.
  const toList = [...mainsToList, ...othersToList];
  const listedCount = missingIngredients.filter((m) => listedNames.includes(m.name)).length;
  const swapBubble = swapBubbleText(t, {
    swaps: swappable.map((x) => ({ from: getTranslatedName(x.ingName), to: getTranslatedName(x.option.name) })),
    toList: othersToList.map((n) => getTranslatedName(n)),
    mains: mainsToList.map((n) => getTranslatedName(n)),
    appliedCount: appliedSwaps.length,
    listedCount,
  });
  const useAllSwaps = () => setAppliedSwaps((prev) => [...prev.filter((a) => !swappable.some((x) => x.ingName === a.ingName)), ...swappable]);
  const undoSwap = (ingName: string) => setAppliedSwaps((prev) => prev.filter((a) => a.ingName !== ingName));
  const listTheRest = async () => {
    const names = toList;
    if (names.length && (await performAddMissingToShopping(names))) setListedNames((prev) => [...prev, ...names.filter((n) => !prev.includes(n))]);
  };

  // "Or something similar" (12 Oct, after the in-store Not found bubble): for a
  // missing item nothing in the fridge stands in for, the editorial rules name
  // a store alternative; one tap puts that on the list instead of the original.
  // Not for identity ingredients (the dish needs them, A9), and never a product
  // already in the kitchen: there is nothing to buy there (13 Oct).
  // Same kitchen scope as "In Your Kitchen" above (own plus shared family items).
  // Names go through the English catalog first: the table is English, the
  // recipe on screen may not be.
  const fridgeLines = familyAwareInventoryItems.map((i) => ({
    name: englishProductName(i.name) || i.name,
    quantity: Number(i.quantity) || 0,
    unit: i.unit ?? '',
  }));
  const similar = othersToList
    .flatMap((ingName) => {
      const alt = similarProducts(englishProductName(ingName) || ingName, swapRules, 1, fridgeLines)[0];
      return alt ? [{ ingName, alt }] : [];
    })
    .slice(0, 4);
  const listSimilar = async (ingName: string, alt: { name: string; ratio: number }) => {
    if (await performAddMissingToShopping([ingName], { [ingName]: alt })) setListedNames((prev) => (prev.includes(ingName) ? prev : [...prev, ingName]));
  };

  // Premium: one `recipe_adapt` call rewrites the steps for the tapped swaps.
  // `swapsOverride`: the chat applies a swap and asks for the rewrite in one
  // tap, before the `appliedSwaps` state it just set has rendered.
  const rewriteStepsForSwaps = async (swapsOverride?: typeof appliedSwaps) => {
    const swapsToRewrite = swapsOverride ?? appliedSwaps;
    if (planId !== 'premium') {
      (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipe_adapt', requiredPlan: 'premium' });
      return;
    }
    if (rewritingSteps || !displayRecipe || !swapsToRewrite.length) return;
    setRewritingSteps(true);
    const key = rewriteKeyRef.current ?? makeIdempotencyKey();
    rewriteKeyRef.current = key;
    const choices = swapsToRewrite.map((a) => ({ missing: a.missing, inventory_item_id: a.option.inventory_item_id }));
    const res = await adaptRecipe(recipeSwapKey, { ...swapSnapshotRef.current, choices }, key);
    setRewritingSteps(false);
    if (res.ok) {
      rewriteKeyRef.current = null;
      handleSwapCooked(buildAdaptedRecipe(displayRecipe as Recipe, res.data));
      return;
    }
    rewriteKeyRef.current = null;
    if (res.reason === 'locked') {
      (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipe_adapt', requiredPlan: 'premium' });
    } else if (res.reason === 'consent') {
      (navigation as any).navigate('AIConsent');
    } else {
      holoToast.error(t(`swap.fail.${res.reason as SwapFailReason}`, { defaultValue: t('swap.fail.server') }));
    }
  };

  // Both guards must stay below every hook call. Moving them up makes the 27
  // hooks that follow conditional, and the screen then crashes with "Rendered
  // more hooks than during the previous render" the moment a recipe arrives
  // after the first render.
  if (isLoading) {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.deepTurquoise} />
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  if (!recipe) {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.header}>
            <TouchableOpacity onPress={handleGoBack} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>{t('recipeDetailScreen.headerTitle')}</Text>
            <View style={styles.placeholder} />
          </View>
          <Card style={styles.emptyCard} padding={spacing['3xl']}>
            <HoloEmoji emoji="🍽️" size={88} />
            <Text style={[styles.emptyText, { color: colors.text }]}>{t('recipeDetailScreen.notFound')}</Text>
          </Card>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  const isLightTheme = colors.scheme === 'light';
  /* Dec 2026 (Mariia): any recipe from the Holo Fridge library can be shared by link —
     the page opens in any browser or messenger, with its photo and title. */
  const shareable = Boolean(recipe?.id && !isCustomRecipe && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(recipe.id)));
  // A plain function, not a hook: this sits below the loading guards.
  const handleShareRecipe = async () => {
    if (!recipe?.id) return;
    const lang = (i18n?.language || 'en').slice(0, 2);
    const url = `${getApiBaseUrl()}/r/${recipe.id}?lang=${encodeURIComponent(lang)}`;
    try {
      await Share.share(Platform.OS === 'ios' ? { message: recipe.title ?? '', url } : { message: `${recipe.title ?? ''}\n${url}` });
    } catch { /* closed */ }
  };

  const recipeSourceEyebrow =
    source === 'christmas' ? t('christmas.eyebrow') : source === 'saved' ? t('savedV2.title') : source === 'holo_plan' ? t('recipeV3.from_plan') : t('recipeV3.for_you');

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
        {/* Recipe page v3 (17 Nov 2026, board D1): no title bar; glass back,
            plan and heart float over the full-bleed photo. */}
        <View style={[styles.floatBar, { top: insets.top + 6 }]} pointerEvents="box-none">
          <TouchableOpacity onPress={handleGoBack} style={styles.floatBtn} accessibilityRole="button" accessibilityLabel={t('common.back')} testID="recipe-back">
            <Ionicons name="chevron-back" size={20} color="#F4F2EC" />
          </TouchableOpacity>
          {recipe && (
            <View style={styles.floatRight}>
              <TouchableOpacity onPress={handleAddToPlan} style={styles.floatBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('recipeV3.plan')}>
                <Ionicons name={isPlanned ? 'calendar' : 'calendar-outline'} size={19} color={isPlanned ? '#5ED6CB' : '#F4F2EC'} />
                <TourAnchor id="recipeDetail.planHeader" />
              </TouchableOpacity>
              {shareable ? (
                <TouchableOpacity onPress={handleShareRecipe} style={styles.floatBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('recipeV3.share')} testID="recipe-share">
                  <Ionicons name="share-outline" size={19} color="#F4F2EC" />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={handleToggleFavorite} style={styles.floatBtn} disabled={isTogglingFavorite} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('recipeV3.save')}>
                {isTogglingFavorite ? <ActivityIndicator size="small" color="#5ED6CB" /> : <Ionicons name={isFavorited ? 'heart' : 'heart-outline'} size={19} color={isFavorited ? '#E8786E' : '#F4F2EC'} />}
                <TourAnchor id="recipeDetail.favorite" />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Lets the guided tour auto-scroll off-screen targets into view. */}
        <TourScrollHost pageId="recipeDetail" scrollRef={scrollViewRef} />
        <ScrollView
          ref={(node) => {
            (scrollViewRef as any).current = node;
            (scrollRef as any).current = node;
          }}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          bounces={true}
          scrollEnabled={true}
          nestedScrollEnabled={true}
          scrollEventThrottle={scrollProps.scrollEventThrottle}
          onScroll={handleScroll}
          onScrollBeginDrag={scrollProps.onScrollBeginDrag}
          onScrollEndDrag={scrollProps.onScrollEndDrag}
          onMomentumScrollEnd={scrollProps.onMomentumScrollEnd}
          onTouchMove={scrollProps.onTouchMove}
          onContentSizeChange={scrollProps.onContentSizeChange}
          onLayout={scrollProps.onLayout}
        >
          {/* Hero: the photo full-bleed, the title on it (D1). */}
          <View style={styles.heroWrap}>
            {/* 27 Nov 2026 (Mariia: "inside the recipe a different photo"): a custom recipe with a photo
                shows that photo, as its card does; the Holo chef artwork only when it has none or it fails. */}
            {isCustomRecipe && recipe.image_url && !importedPhotoFailed ? (
              <Image source={{ uri: importedFrom || /^https?:/.test(recipe.image_url) ? recipe.image_url : getFullImageUrl(recipe.image_url, HERO_IMAGE_WIDTH) }} style={styles.heroImage} contentFit="cover" cachePolicy="memory-disk" transition={200} onError={() => setImportedPhotoFailed(true)} />
            ) : isCustomRecipe ? (
              <Image source={getHoloChefImage(recipe.id)} style={styles.heroImage} contentFit="cover" transition={200} />
            ) : !recipe.image_url ? (
              <View style={styles.heroImage}><NoPhoto size={40} /></View>
            ) : (
              <Image source={{ uri: getFullImageUrl(recipe.image_url, HERO_IMAGE_WIDTH) }} style={styles.heroImage} contentFit="cover" cachePolicy="memory-disk" recyclingKey={`${recipe.id}-${recipe.image_url}`} priority="high" transition={200} />
            )}
            <LinearGradient colors={['rgba(11,12,12,0.35)', 'rgba(11,12,12,0)', isLightTheme ? 'rgba(247,245,240,0.85)' : 'rgba(11,12,12,0.85)', isLightTheme ? '#F7F5F0' : '#0B0C0C']} locations={[0, 0.3, 0.78, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
            {importedIsVideo && importedFrom ? (
              <TouchableOpacity
                onPress={() => { RNLinking.openURL(importedFrom.url).catch(() => {}); }}
                accessibilityRole="button"
                accessibilityLabel={t('importRecipe.open_source')}
                style={styles.importedPlay}
                testID="recipe-imported-play"
              >
                <Ionicons name="play" size={30} color="#FFFFFF" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            ) : null}
            <View style={styles.heroText}>
              <Text style={[styles.heroEyebrow, { color: isLightTheme ? '#1FA89B' : '#5ED6CB' }]} numberOfLines={1}>
                {[recipeSourceEyebrow, recipe.meal_type ? t(`recipeV3.meal.${String(recipe.meal_type).toLowerCase()}`, { defaultValue: String(recipe.meal_type) }) : null].filter(Boolean).join(' · ').toUpperCase()}
              </Text>
              <Text style={[styles.title, { color: colors.text }]}>{recipeTitle(recipe.title)}</Text>
            </View>
          </View>
          <View style={styles.titleBlock}>
            {recipe.description ? (
              <Text style={[styles.description, { color: colors.textSecondary }]} numberOfLines={3}>
                {recipe.description}
              </Text>
            ) : null}
            <View style={styles.metaRow}>
              {timeBadgeMinutes > 0 ? <MetaBadge key={`${recipe.id}-time`} icon="time-outline" label={`${timeBadgeMinutes} ${t('recipeDetailScreen.units.min')}`} color={colors.deepTurquoise} /> : null}
              <TouchableOpacity onPress={() => setShowServingsModal(true)} activeOpacity={0.7}>
                <MetaBadge 
                  key={`${recipe.id}-servings`} 
                  icon="restaurant-outline" 
                  label={servingsText(t, currentServings, i18n?.language)} 
                  color={(hasManualServings || userDefaultServings) ? colors.fresh : colors.deepTurquoise} 
                />
                <TourAnchor id="recipeDetail.servings" />
              </TouchableOpacity>
              {isPaidUser && kcalBadgeLabel != null && (
                <MetaBadge key={`${recipe.id}-calories`} icon="flame-outline" label={kcalBadgeLabel} color={colors.warning} />
              )}
              {isPaidUser && proteinBadgeLabel != null && (
                <MetaBadge
                  key={`${recipe.id}-protein`}
                  icon="barbell-outline"
                  // Built as a plain string from separate word lookups (like the
                  // working time/kcal/servings badges). i18next's {{value}}
                  // interpolation drops the trailing word ("білок") on some
                  // Android devices, so we must NOT rely on it here.
                  label={proteinBadgeLabel}
                  color={colors.mintTeal}
                />
              )}
              {isPremium && (recipe.costPerServing || recipe.cost_per_serving) ? (
                <TouchableOpacity onPress={() => setShowCurrencyModal(true)} activeOpacity={0.7}>
                  <MetaBadge 
                    key={`${recipe.id}-cost`}
                    icon="cash-outline" 
                    label={`${convertAndFormat(costBasis.perUnit, currentCurrencyCode)}/${costBasis.unitLabel}`} 
                    color={selectedCurrencyCode ? colors.fresh : colors.fresh} 
                  />
                </TouchableOpacity>
              ) : null}
              {((!isPaidUser && (recipe.calories != null && recipe.calories > 0)) || (!isPremium && (recipe.costPerServing || recipe.cost_per_serving))) && (
                <TouchableOpacity activeOpacity={0.7} onPress={() => (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: !isPaidUser ? 'recipes.nutrition' : 'shopping.budget_price_counting', requiredPlan: !isPaidUser ? 'standard' : 'premium' })} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.deepTurquoise + '10', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: colors.deepTurquoise + '30' }}>
                  <HoloHologram size={22} intensity={0.7} interactive={false} animationState="idle" />
                  <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 12 }}>{t('pricing.upgradePlan', 'Покращити план!')}</Text>
                </TouchableOpacity>
              )}
              {importedFrom ? (
                <MetaBadge key={`${recipe.id}-src`} icon="link-outline" label={importedFrom.host || t('importRecipe.entry')} color={colors.deepTurquoise} />
              ) : null}
              {!importedFrom && recipe.ai_provider && recipe.ai_provider.toLowerCase() !== 'library' && (
                <MetaBadge 
                  key={`${recipe.id}-ai`}
                  icon="sparkles-outline" 
                  label={t('recipeDetailScreen.aiProvider', { provider: getTranslatedProvider(recipe.ai_provider) })} 
                  color={colors.deepTurquoise} 
                />
              )}
            </View>
          </View>

          {streakRecipe && (
            <StreakTimesCard prepMinutes={prepTime} cookMinutes={cookTime} style={styles.sectionCard} />
          )}

          {/* Ingredients */}
          {displayRecipe?.ingredients && displayRecipe.ingredients.length > 0 && (
            <View style={styles.sectionLux}>
              <View style={styles.ingredientsHeaderRow}>
                <View style={styles.ingredientsHeaderTitle}>
                  <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>{t('recipeV3.you_need')}</Text>
                  {!isCustomizing && availableIngredients.length + missingIngredients.length > 0 ? (
                    <Text style={[styles.kitchenCount, { color: colors.textSecondary }]} testID="recipe-kitchen-count">
                      {t('recipeV3.in_kitchen', { have: availableIngredients.length, count: availableIngredients.length + missingIngredients.length })}
                    </Text>
                  ) : null}
                  {patchedRecipe && !isCustomizing && (
                    <Text style={[styles.customLabel, { color: colors.deepTurquoise }]}>
                      {t('recipeDetail.customBadge')}
                    </Text>
                  )}
                </View>
                <View style={styles.ingredientsHeaderActions}>
                  {!isCustomizing && (
                    <>
                      {/* Ask Holo about this recipe — Premium/Family only, no locked teaser. */}
                      {canUseHoloChat && (
                        <TouchableOpacity
                          onPress={openHoloRecipeChat}
                          style={styles.askHoloButton}
                          activeOpacity={0.8}
                          hitSlop={HEADER_ACTION_HIT_SLOP}
                          accessibilityRole="button"
                          accessibilityLabel={t('holo.recipeChat.openLabel')}
                        >
                          <TourAnchor id="recipeDetail.askHolo" />
                          <HoloHologram size={28} intensity={0.8} interactive={false} animationState="idle" imageSource={require('@/assets/holo/holo_chef.png')} />
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        onPress={isPaidUser ? handleStartCustomizing : () => (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.customize_ingredients', requiredPlan: 'standard' })}
                        style={[styles.customizeButton, { backgroundColor: colors.deepTurquoise + '15' }]}
                        hitSlop={HEADER_ACTION_HIT_SLOP}
                      >
                        <Ionicons name="create-outline" size={18} color={colors.deepTurquoise} />
                        <TourAnchor id="recipeDetail.customize" />
                      </TouchableOpacity>
                    </>
                  )}
                  {isCustomizing && (
                    <TouchableOpacity
                      onPress={handleStopCustomizing}
                      style={[styles.customizeButton, { backgroundColor: colors.critical + '15' }]}
                      hitSlop={HEADER_ACTION_HIT_SLOP}
                    >
                      <Ionicons name="close-outline" size={18} color={colors.critical} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {streakRecipe && !isCustomizing && (
                <View style={styles.streakStepperRow}>
                  <ServingsStepper value={currentServings} onChange={changeServings} />
                </View>
              )}
              
              {/* Patch warnings banner */}
              {patchWarnings.length > 0 && (
                <View style={[styles.warningBanner, { backgroundColor: colors.warning + '15' }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={colors.warning} />
                  <Text style={[styles.warningBannerText, { color: colors.warning }]}>{t('recipeDetail.patchWarning')}</Text>
                </View>
              )}
              
              {/* EDIT MODE: show editable ingredient list (flat, no categories) */}
              {isCustomizing ? (
                <View>
                  {editedAvailable.length > 0 && (
                    <View style={styles.ingredientGroup}>
                      <Text style={[styles.groupTitle, { color: colors.fresh }]}>{t('recipeDetailScreen.youHave')}</Text>
                      {editedAvailable.map(({ ing, idx }) => {
                        const cleanName = cleanIngredientName(ing.name);
                        const translatedName = getTranslatedName(cleanName);
                        const adjustedQty = adjustQuantity(ing.quantity);
                        const displayText = adjustedQty && ing.unit
                          ? `${translatedName} (${formatWithUnit(adjustedQty, ing.unit)}${getPieceSuffix(cleanName, adjustedQty, ing.unit)})`
                          : translatedName;
                        return (
                          <View key={idx} style={styles.editIngredientRow}>
                            <Ionicons name="checkmark-circle" size={20} color={colors.fresh} />
                            <Text style={[styles.ingredientText, { color: colors.text }]}>{displayText}</Text>
                            <TouchableOpacity onPress={() => handleOpenReplaceModal(idx)} style={[styles.editActionButton, { backgroundColor: colors.deepTurquoise + '15' }]}>
                              <Ionicons name="swap-horizontal" size={16} color={colors.deepTurquoise} />
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => handleRemoveIngredient(idx)} style={[styles.editActionButton, { backgroundColor: colors.critical + '15' }]}>
                              <Ionicons name="trash-outline" size={16} color={colors.critical} />
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                    </View>
                  )}

                  {editedMissing.length > 0 && (
                    <View style={styles.ingredientGroup}>
                      <Text style={[styles.groupTitle, { color: colors.critical }]}>{t('recipeDetailScreen.missing')}</Text>
                      {editedMissing.map(({ ing, idx }) => {
                        const cleanName = cleanIngredientName(ing.name);
                        const translatedName = getTranslatedName(cleanName);
                        const adjustedQty = adjustQuantity(ing.quantity);
                        const displayText = adjustedQty && ing.unit
                          ? `${translatedName} (${formatWithUnit(adjustedQty, ing.unit)}${getPieceSuffix(cleanName, adjustedQty, ing.unit)})`
                          : translatedName;
                        return (
                          <View key={idx} style={styles.editIngredientRow}>
                            <Ionicons name="close-circle" size={20} color={colors.critical} />
                            <Text style={[styles.ingredientText, { color: colors.text }]}>{displayText}</Text>
                            <TouchableOpacity onPress={() => handleOpenReplaceModal(idx)} style={[styles.editActionButton, { backgroundColor: colors.deepTurquoise + '15' }]}>
                              <Ionicons name="swap-horizontal" size={16} color={colors.deepTurquoise} />
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => handleRemoveIngredient(idx)} style={[styles.editActionButton, { backgroundColor: colors.critical + '15' }]}>
                              <Ionicons name="trash-outline" size={16} color={colors.critical} />
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                    </View>
                  )}
                  
                  <TouchableOpacity onPress={handleOpenAddModal} style={[styles.addIngredientButton, { borderColor: colors.deepTurquoise + '40' }]}>
                    <Ionicons name="add-circle-outline" size={20} color={colors.deepTurquoise} />
                    <Text style={[styles.addIngredientText, { color: colors.deepTurquoise }]}>{t('recipeDetail.addIngredient')}</Text>
                  </TouchableOpacity>
                  
                  {hasIngredientChanges && (
                    <TouchableOpacity onPress={handleApplyChanges} style={[styles.applyChangesButton, { backgroundColor: colors.deepTurquoise }]}>
                      <Ionicons name="checkmark-circle" size={20} color="#fff" />
                      <Text style={styles.applyChangesText}>{t('recipeDetail.applyChanges')}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                <>
                  {/* NORMAL MODE: show available/missing groups */}
                  {availableIngredients.length > 0 && (
                    <View style={styles.ingredientGroup}>
                      <Text style={[styles.groupTitle, { color: colors.fresh }]}>{t('recipeDetailScreen.youHave')}</Text>
                      {availableIngredients.map((ing, idx) => {
                        const adjustedQty = adjustQuantity(ing.quantity);
                        const translatedName = getTranslatedName(ing.name);
                        const memberName = ing.fromMember
                          ? (ing.fromMember === 'Family Member'
                              ? t('recipeDetailScreen.familyMember', 'Family Member')
                              : ing.fromMember)
                          : null;
                        // Per-household breakdown chips (family mode only).
                        // Skip entirely when the item is only yours — no need to label "You".
                        const hasFamilyHolder = !!ing.holders?.some((h) => !h.isYou);
                        const displayHolders = showFamilyItems && hasFamilyHolder && ing.holders
                          ? ing.holders.map((h) => ({
                              isYou: !!h.isYou,
                              label: h.isYou
                                ? t('profile.family.you', 'You')
                                : (h.name === 'Family Member'
                                    ? t('recipeDetailScreen.familyMember', 'Family Member')
                                    : (h.name.split(' ')[0] || h.name)),
                              qty: h.qty % 1 === 0 ? h.qty : Math.round(h.qty * 10) / 10,
                            }))
                          : null;
                        const displayText = adjustedQty && ing.unit 
                          ? `${translatedName} (${formatWithUnit(adjustedQty, ing.unit)}${getPieceSuffix(ing.name, adjustedQty, ing.unit)})`
                          : translatedName;
                        const cookState = getIngredientCookState(ing.name);
                        const cookInfoKey = `available-${idx}`;
                        const holderKey = `holders-${idx}`;
                        return (
                          <View key={idx} style={styles.ingredientItem}>
                            <View style={styles.ingredientRow}>
                              {ing.swappedFrom ? (
                                <View style={[styles.swapMark, { backgroundColor: colors.deepTurquoise }]}>
                                  <Ionicons name="swap-horizontal" size={12} color="#FFFFFF" />
                                </View>
                              ) : (
                                <Ionicons name="checkmark-circle" size={20} color={colors.fresh} />
                              )}
                              <Text style={[styles.ingredientText, { color: swappedNames.has(ing.name.toLowerCase()) ? colors.deepTurquoise : colors.text }]}>
                                {displayText}
                                {memberName && !displayHolders ? (
                                  <Text style={[styles.ingredientFromMember, { color: colors.textSecondary }]}>
                                    {`  ${t('recipeDetailScreen.fromFamilyMember', { name: memberName, defaultValue: 'from {{name}}' })}`}
                                  </Text>
                                ) : null}
                              </Text>
                              {cookState && (
                                <TouchableOpacity
                                  onPress={() => setVisibleCookInfoKey(visibleCookInfoKey === cookInfoKey ? null : cookInfoKey)}
                                  style={styles.cookInfoIconButton}
                                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                  activeOpacity={0.7}
                                >
                                  <View style={styles.cookInfoIconCircle}>
                                    <Text style={styles.cookInfoIconBang}>!</Text>
                                  </View>
                                </TouchableOpacity>
                              )}
                              {displayHolders ? (
                                <TouchableOpacity
                                  onPress={() => setVisibleHolderKey(visibleHolderKey === holderKey ? null : holderKey)}
                                  style={styles.cookInfoIconButton}
                                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                  activeOpacity={0.7}
                                >
                                  <View style={styles.familyInfoIconCircle}>
                                    <Text style={styles.cookInfoIconBang}>i</Text>
                                  </View>
                                </TouchableOpacity>
                              ) : null}
                            </View>
                            {ing.swappedFrom ? (
                              <Text style={[styles.swapCaptionText, styles.swapCaption, { color: colors.textSecondary }]}>
                                {`${t('swap.instead_of', { item: getTranslatedName(ing.swappedFrom) })} · `}
                                <Text
                                  onPress={() => undoSwap(ing.swappedFrom!)}
                                  style={[styles.swapUndo, { color: colors.deepTurquoise }]}
                                  accessibilityRole="button"
                                  testID={`swap-undo-${idx}`}
                                >
                                  {t('swap.undo')}
                                </Text>
                              </Text>
                            ) : null}
                            {cookState && visibleCookInfoKey === cookInfoKey && (
                              <TouchableOpacity
                                activeOpacity={0.9}
                                onPress={() => setVisibleCookInfoKey(null)}
                                style={[styles.cookTooltip, { backgroundColor: isDark ? 'rgba(255, 193, 7, 0.18)' : 'rgba(255, 193, 7, 0.12)', borderColor: isDark ? 'rgba(255, 193, 7, 0.4)' : 'rgba(255, 193, 7, 0.3)' }]}
                              >
                                <Text style={[styles.cookTooltipText, { color: colors.text }]}>
                                  {t(cookState === 'cooked' ? 'recipeDetailScreen.cookStateCooked' : 'recipeDetailScreen.cookStateNeedCook')}
                                </Text>
                              </TouchableOpacity>
                            )}
                            {displayHolders && visibleHolderKey === holderKey && (
                              <TouchableOpacity
                                activeOpacity={0.9}
                                onPress={() => setVisibleHolderKey(null)}
                                style={[styles.cookTooltip, { backgroundColor: isDark ? 'rgba(50, 192, 181, 0.18)' : 'rgba(50, 192, 181, 0.12)', borderColor: isDark ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)' }]}
                              >
                                <Text style={[styles.cookTooltipText, { color: colors.text }]} numberOfLines={1}>
                                  {displayHolders.slice(0, 3).map((h, hIdx) => (
                                    <Text key={`${h.label}-${hIdx}`}>
                                      {hIdx > 0 ? (
                                        <Text style={{ color: colors.textSecondary }}>{'   ·   '}</Text>
                                      ) : null}
                                      <Text style={{ color: h.isYou ? colors.deepTurquoise : colors.text }}>
                                        {h.label}
                                      </Text>
                                      <Text style={{ color: h.isYou ? colors.deepTurquoise : colors.text, fontWeight: '700' }}>
                                        {` ${h.qty}`}
                                      </Text>
                                    </Text>
                                  ))}
                                  {displayHolders.length > 3 ? (
                                    <Text style={{ color: colors.textSecondary }}>
                                      {`   ·   ${t('recipeDetailScreen.moreCount', { count: displayHolders.length - 3, defaultValue: '+{{count}} more' })}`}
                                    </Text>
                                  ) : null}
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  )}

                  {missingIngredients.length > 0 && (
                    <View style={styles.ingredientGroup}>
                      <View>
                        <Text style={[styles.groupTitle, { color: colors.critical }]}>{t('recipeDetailScreen.missing')}</Text>
                        {isPaidUser && !isAdaptedVariant && swapBubble ? (
                          <TouchableOpacity
                            onPress={() => setSwapBubbleOpen((o) => !o)}
                            style={styles.swapHolo}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            activeOpacity={0.7}
                            accessibilityRole="button"
                            accessibilityLabel={t('swap.bubble.a11y')}
                            testID="swap-holo"
                          >
                            <HoloHologram size={28} intensity={0.8} interactive={false} animationState="idle" imageSource={require('@/assets/holo/holo_chef.png')} />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      {isPaidUser && !isAdaptedVariant && swapBubble && swapBubbleOpen ? (
                        <GlowBubble style={styles.swapBubble} testID="swap-bubble">
                          <Text style={[styles.swapBubbleText, { color: colors.text }]}>{swapBubble}</Text>
                          {swappable.length || toList.length ? (
                            <View style={styles.swapBubbleActions}>
                              {swappable.length ? (
                                <TouchableOpacity onPress={useAllSwaps} style={[styles.swapBubbleButton, { backgroundColor: colors.deepTurquoise }]} accessibilityRole="button" testID="swap-use">
                                  <Ionicons name="swap-horizontal" size={16} color="#FFFFFF" />
                                  <Text style={[styles.swapBubbleButtonText, { color: '#FFFFFF' }]}>{t('swap.bubble.use', { count: swappable.length })}</Text>
                                </TouchableOpacity>
                              ) : null}
                              {toList.length ? (
                                <TouchableOpacity onPress={() => { void listTheRest(); }} style={[styles.swapBubbleButton, styles.swapBubbleButtonOutline, { borderColor: colors.deepTurquoise }]} accessibilityRole="button" testID="swap-list">
                                  <Ionicons name="cart-outline" size={16} color={colors.deepTurquoise} />
                                  <Text style={[styles.swapBubbleButtonText, { color: colors.deepTurquoise }]}>{t('swap.bubble.add', { count: toList.length })}</Text>
                                </TouchableOpacity>
                              ) : null}
                            </View>
                          ) : null}
                          {similar.length ? (
                            <View style={[styles.swapSimilar, { borderTopColor: colors.cardBorder }]} testID="swap-similar">
                              <Text style={[styles.swapSimilarTitle, { color: colors.textSecondary }]}>{t('swap.bubble.similar_title')}</Text>
                              {similar.map(({ ingName, alt }) => (
                                <View key={ingName} style={styles.swapSimilarRow} testID={`swap-similar-${ingName}`}>
                                  <View style={styles.swapSimilarText}>
                                    <Text style={[styles.swapSimilarName, { color: colors.text }]} numberOfLines={2}>
                                      {getTranslatedName(alt.name)}
                                    </Text>
                                    <FitText style={[styles.swapSimilarNote, { color: colors.textTertiary }]} numberOfLines={2}>
                                      {t('swap.bubble.similar_for', { item: getTranslatedName(ingName) })}
                                    </FitText>
                                  </View>
                                  <TouchableOpacity
                                    onPress={() => { void listSimilar(ingName, { name: alt.name, ratio: alt.ratio }); }}
                                    style={[styles.swapBubbleButton, styles.swapBubbleButtonOutline, { borderColor: colors.deepTurquoise }]}
                                    accessibilityRole="button"
                                    accessibilityLabel={`${t('swap.bubble.similar_add')} ${getTranslatedName(alt.name)}`}
                                    testID={`swap-similar-add-${ingName}`}
                                  >
                                    <Ionicons name="cart-outline" size={16} color={colors.deepTurquoise} />
                                    <Text style={[styles.swapBubbleButtonText, { color: colors.deepTurquoise }]}>{t('swap.bubble.similar_add')}</Text>
                                  </TouchableOpacity>
                                </View>
                              ))}
                            </View>
                          ) : null}
                        </GlowBubble>
                      ) : null}
                      {missingIngredients.map((ing, idx) => {
                        const adjustedQty = adjustQuantity(ing.quantity);
                        const translatedName = getTranslatedName(ing.name);
                        const displayText = adjustedQty && ing.unit 
                          ? `${translatedName} (${formatWithUnit(adjustedQty, ing.unit)}${getPieceSuffix(ing.name, adjustedQty, ing.unit)})`
                          : translatedName;
                        const cookState = getIngredientCookState(ing.name);
                        const cookInfoKey = `missing-${idx}`;
                        const listed = listedNames.includes(ing.name);
                        return (
                          <View key={idx} style={styles.ingredientItem}>
                            <View style={styles.ingredientRow}>
                              <Ionicons name="close-circle" size={20} color={colors.critical} />
                              <Text style={[styles.ingredientText, { color: colors.text }]}>{displayText}</Text>
                              {listed ? (
                                <View style={styles.cookInfoIconButton} accessibilityLabel={t('swap.on_list')} testID={`swap-listed-${idx}`}>
                                  <Ionicons name="cart-outline" size={18} color={colors.deepTurquoise} />
                                </View>
                              ) : null}
                              {cookState && (
                                <TouchableOpacity
                                  onPress={() => setVisibleCookInfoKey(visibleCookInfoKey === cookInfoKey ? null : cookInfoKey)}
                                  style={styles.cookInfoIconButton}
                                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                  activeOpacity={0.7}
                                >
                                  <View style={styles.cookInfoIconCircle}>
                                    <Text style={styles.cookInfoIconBang}>!</Text>
                                  </View>
                                </TouchableOpacity>
                              )}
                            </View>
                            {cookState && visibleCookInfoKey === cookInfoKey && (
                              <TouchableOpacity
                                activeOpacity={0.9}
                                onPress={() => setVisibleCookInfoKey(null)}
                                style={[styles.cookTooltip, { backgroundColor: isDark ? 'rgba(255, 193, 7, 0.18)' : 'rgba(255, 193, 7, 0.12)', borderColor: isDark ? 'rgba(255, 193, 7, 0.4)' : 'rgba(255, 193, 7, 0.3)' }]}
                              >
                                <Text style={[styles.cookTooltipText, { color: colors.text }]}>
                                  {t(cookState === 'cooked' ? 'recipeDetailScreen.cookStateCooked' : 'recipeDetailScreen.cookStateNeedCook')}
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  )}
                  {unusedSelectedProducts.length > 0 && (
                    <Text style={[styles.ingredientsNote, { color: colors.textSecondary }]}>
                      {t('recipeDetailScreen.ingredientsNotUsed', {
                        items: ingredientList(unusedSelectedProducts, { start: false }),
                      })}
                    </Text>
                  )}
                </>
              )}
              
              {/* Save to My Recipes button (shown when recipe is patched) */}
              {patchedRecipe && !isCustomizing && (
                <TouchableOpacity 
                  onPress={handleSaveAsMyRecipe} 
                  disabled={isSavingCustomRecipe}
                  style={[styles.saveMyRecipeButton, { backgroundColor: colors.deepTurquoise }]}
                >
                  {isSavingCustomRecipe ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="bookmark-outline" size={18} color="#fff" />
                      <Text style={styles.saveMyRecipeText}>{t('recipeDetail.saveToMyRecipes')}</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
              <TourAnchor id="recipeDetail.ingredients" />
            </View>
          )}

          {/* Steps */}
          {(displayRecipe?.instructions || displayRecipe?.steps) && (
            <View style={styles.sectionLux}>
              <View style={styles.sectionTitleRow}>
                <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>{t('recipeDetailScreen.instructions')}</Text>
                {/* Every plan, deliberately. This is the food-safety and
                    "verify before you cook" notice, not a feature: sending a
                    free user to the paywall for it puts a price on the one
                    thing in the recipe that exists to keep them safe. Do not
                    wrap this in isPaidUser. */}
                <TouchableOpacity
                  onPress={() => holoAlert(
                    t('recipeDetailScreen.instructionsDisclaimerTitle'),
                    t('recipeDetailScreen.instructionsDisclaimer'),
                    [{ text: t('alerts.ok') }]
                  )}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <View style={styles.instructionsWarningIcon}>
                    <Text style={styles.instructionsWarningIconText}>!</Text>
                  </View>
                </TouchableOpacity>
              </View>
              {displayRecipe?.instructions ? (
                Array.isArray(displayRecipe.instructions) ? (
                  displayRecipe.instructions.map((step: string, idx: number) => (
                    <View key={idx} style={styles.stepRow}>
                      <View style={[styles.stepNumber, { backgroundColor: colors.deepTurquoise + '20' }]}>
                        <Text style={[styles.stepNumberText, { color: colors.deepTurquoise }]}>
                          {idx + 1}
                        </Text>
                      </View>
                      <Text style={[styles.stepText, { color: colors.text }]}>{step.replace(/^\d+[\.\)\-:]\s*/, '')}</Text>
                    </View>
                  ))
                ) : (
                  <Text style={[styles.stepText, { color: colors.text }]}>{displayRecipe.instructions}</Text>
                )
              ) : displayRecipe?.steps && Array.isArray(displayRecipe.steps) ? (
                displayRecipe.steps.map((step: any, idx: number) => {
                  const rawDescription = typeof step === 'string' ? step : step.description || step.text || step.instruction || '';
                  const stepDescription = typeof rawDescription === 'string' ? rawDescription.replace(/^\d+[\.\)\-:]\s*/, '') : rawDescription;
                  return (
                    <View key={idx} style={styles.stepRow}>
                      <View style={[styles.stepNumber, { backgroundColor: colors.deepTurquoise + '20' }]}>
                        <Text style={[styles.stepNumberText, { color: colors.deepTurquoise }]}>
                          {step.number || idx + 1}
                        </Text>
                      </View>
                      <Text style={[styles.stepText, { color: colors.text }]}>{stepDescription}</Text>
                    </View>
                  );
                })
              ) : null}
              {/* Polish D1/D2 (17 Nov 2026): every recipe cooks step by step, a timer on each timed step. */}
              {/* Holo wrote these steps, so it says so. Base library recipes don't. */}
              {importedFrom ? (
                <Text style={[styles.stepsTrustNote, { color: colors.textSecondary }]}>
                  {t('importRecipe.ai_note')}
                </Text>
              ) : isCurrentRecipeAi && (
                <Text style={[styles.stepsTrustNote, { color: colors.textSecondary }]}>
                  {t('recipeDetailScreen.aiRecipeTrustNote')}
                </Text>
              )}
            </View>
          )}

          {/* Leftovers (knowledge layer, 23 Nov 2026): fridge / freezer life of the cooked dish, Second Life cards. */}
          <LeftoversBlock title={displayRecipe?.title ?? recipe.title ?? ''} ingredients={(displayRecipe?.ingredients ?? recipe.ingredients ?? []).map((i: any) => (typeof i === 'string' ? i : i?.name ?? ''))} />

          {/* Nutrition per serving */}
          {((recipe.calories != null && recipe.calories > 0) || (recipe.protein != null && recipe.protein > 0) || (recipe.carbs != null && recipe.carbs > 0) || (recipe.fats != null && recipe.fats > 0)) && (
            isPaidUser && streakRecipe ? (
            <StreakNutritionCard
              recipe={recipe}
              servings={currentServings}
              style={styles.sectionCard}
              titleStyle={[styles.sectionTitle, { color: colors.text }]}
            />
            ) : isPaidUser ? (
            <View style={styles.sectionLux}>
              <TourAnchor id="recipeDetail.nutrition" />
              <FitText style={[styles.sectionTitle, { color: colors.text }]}>{nutritionBlock.heading}</FitText>
              <View style={styles.nutritionGrid}>
                {(nutritionBlock.shown?.kcal ?? 0) > 0 && (
                  <View style={styles.nutritionItem}>
                    <Text style={[styles.nutritionValue, { color: colors.text }]}>
                      {nutritionBlock.shown!.kcal}
                    </Text>
                    <Text style={[styles.nutritionLabel, { color: colors.textSecondary }]}>{t('recipeDetailScreen.nutritionLabels.kcal')}</Text>
                  </View>
                )}
                {(nutritionBlock.shown?.protein ?? 0) > 0 && (
                  <View style={styles.nutritionItem}>
                    <Text style={[styles.nutritionValue, { color: colors.text }]}>
                      {nutritionBlock.shown!.protein}{t('recipeDetailScreen.units.gShort')}
                    </Text>
                    <Text style={[styles.nutritionLabel, { color: colors.textSecondary }]}>{t('recipeDetailScreen.nutritionLabels.protein')}</Text>
                  </View>
                )}
                {(nutritionBlock.shown?.carbs ?? 0) > 0 && (
                  <View style={styles.nutritionItem}>
                    <Text style={[styles.nutritionValue, { color: colors.text }]}>
                      {nutritionBlock.shown!.carbs}{t('recipeDetailScreen.units.gShort')}
                    </Text>
                    <Text style={[styles.nutritionLabel, { color: colors.textSecondary }]}>{t('recipeDetailScreen.nutritionLabels.carbs')}</Text>
                  </View>
                )}
                {(nutritionBlock.shown?.fat ?? 0) > 0 && (
                  <View style={styles.nutritionItem}>
                    <Text style={[styles.nutritionValue, { color: colors.text }]}>
                      {nutritionBlock.shown!.fat}{t('recipeDetailScreen.units.gShort')}
                    </Text>
                    <Text style={[styles.nutritionLabel, { color: colors.textSecondary }]}>{t('recipeDetailScreen.nutritionLabels.fats')}</Text>
                  </View>
                )}
              </View>
            </View>
            ) : (
            <TouchableOpacity activeOpacity={0.8} onPress={() => (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.nutrition', requiredPlan: 'standard' })}>
              <View style={styles.sectionLux}>
                <FitText style={[styles.sectionTitle, { color: colors.text, marginBottom: spacing.md }]}>{streakRecipe ? t('recipeDetailScreen.streak.nutrition') : nutritionBlock.heading}</FitText>
                <View style={{ alignItems: 'center' }}>
                  <HoloHologram size={60} intensity={0.7} interactive={false} animationState="idle" />
                  <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 15, marginTop: spacing.sm }}>{t('pricing.upgradePlan', 'Upgrade my Plan!')}</Text>
                </View>
              </View>
            </TouchableOpacity>
            )
          )}

          {streakRecipe && Array.isArray(recipe.allergens) && (
            <StreakAllergensCard
              allergens={recipe.allergens}
              style={styles.sectionCard}
              titleStyle={[styles.sectionTitle, { color: colors.text }]}
            />
          )}

          {/* Cost */}
          {(recipe.costPerServing || recipe.cost_per_serving) ? (
            !isPremium ? (
            <TouchableOpacity activeOpacity={0.8} onPress={() => (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'shopping.budget_price_counting', requiredPlan: 'premium' })}>
              <View style={styles.sectionLux}>
                <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: spacing.md }]}>{t('recipeDetail.cost')}</Text>
                <View style={{ alignItems: 'center' }}>
                  <HoloHologram size={60} intensity={0.7} interactive={false} animationState="idle" />
                  <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 15, marginTop: spacing.sm }}>{t('pricing.upgradePlan', 'Upgrade my Plan!')}</Text>
                </View>
              </View>
            </TouchableOpacity>
            ) : (
            <View style={styles.sectionLux}>
              <View style={styles.costHeader}>
                <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>{t('recipeDetail.cost')}</Text>
                <TouchableOpacity 
                  style={[styles.currencyPickerButton, { borderColor: colors.deepTurquoise }]}
                  onPress={() => setShowCurrencyModal(true)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="swap-horizontal" size={14} color={colors.deepTurquoise} />
                  <Text style={[styles.currencyPickerText, { color: colors.deepTurquoise }]}>
                    {getCurrencyInfo(currentCurrencyCode).symbol} {currentCurrencyCode}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={styles.costContainer}>
                <View style={styles.costItem}>
                  <Text style={[styles.costValue, { color: colors.text }]}>
                    {convertAndFormat(costBasis.perUnit, currentCurrencyCode)}
                  </Text>
                  <Text style={[styles.costLabel, { color: colors.textSecondary }]}>{costBasis.unitLabel}</Text>
                </View>
                {costBasis.showTotal && (
                  <View style={styles.costItem}>
                    <Text style={[styles.costValue, { color: colors.text }]}>
                      {convertAndFormat(costBasis.totalAmount, currentCurrencyCode)}
                    </Text>
                    <Text style={[styles.costLabel, { color: colors.textSecondary }]}>{costBasis.totalLabel}</Text>
                  </View>
                )}
              </View>
            </View>
            )
          ) : null}

          {/* Action Buttons */}
          <View style={styles.actionButtonsContainer}>
            {/* Primary Button: Mark Used Items - Opens preview modal */}
            {availableIngredients.length > 0 && (
              <TouchableOpacity
                style={[styles.actionButton, styles.primaryActionButton, { backgroundColor: colors.deepTurquoise, shadowColor: colors.deepTurquoise }]}
                onPress={handleOpenUsedIngredientsModal}
                activeOpacity={0.85}
              >
                <TourAnchor id="recipeDetail.cookButton" />
                <Text style={[styles.actionButtonText, { color: colors.whiteGlacier }]}>
                  {t('recipeDetailScreen.markUsedItems')}
                </Text>
              </TouchableOpacity>
            )}

            {/* Holo upgrade S10 "Cook it anyway" button and its "Missing N things" line were removed
                (Mariia, 8 Oct): the swap now lives in the ingredient list — Holo next to a missing
                ingredient, bubble with the replacement, tap opens the swap sheet. */}
            {adaptedInfo?.kcal_diff != null && (
              <Text style={[styles.servingsHint, { color: colors.textSecondary }]}>
                {t('swap.diff', { n: adaptedInfo.kcal_diff > 0 ? `+${adaptedInfo.kcal_diff}` : String(adaptedInfo.kcal_diff) })}
              </Text>
            )}

            {/* Secondary Button: Add Missing to Shopping List */}
            {missingIngredients.length > 0 && (
              <TouchableOpacity
                style={[
                  styles.actionButton, 
                  styles.secondaryActionButton, 
                  { 
                    backgroundColor: isDark 
                      ? 'rgba(255, 255, 255, 0.08)' 
                      : 'rgba(255, 255, 255, 0.65)',
                    borderColor: isDark
                      ? 'rgba(50, 192, 181, 0.3)'
                      : 'rgba(50, 192, 181, 0.5)',
                    ...(isDark && Platform.OS !== 'android' ? theme.shadows.level1 : {}),
                  }
                ]}
                onPress={handleAddMissingToShopping}
                activeOpacity={0.85}
              >
                <Text style={[styles.actionButtonText, { color: colors.deepTurquoise }]}>
                  {t('recipeDetailScreen.addMissingToShopping', { count: missingIngredients.length })}
                </Text>
                <TourAnchor id="recipeDetail.addMissing" />
              </TouchableOpacity>
            )}

            {/* Secondary Button: Another Recipe */}
            <TouchableOpacity
              style={[
                styles.actionButton, 
                styles.secondaryActionButton, 
                { 
                  backgroundColor: isDark 
                    ? 'rgba(255, 255, 255, 0.08)' 
                    : 'rgba(255, 255, 255, 0.65)',
                  borderColor: isDark
                    ? 'rgba(50, 192, 181, 0.3)'
                    : 'rgba(50, 192, 181, 0.5)',
                  ...(isDark && Platform.OS !== 'android' ? theme.shadows.level1 : {}),
                },
                anotherRecipeLimitReached && { opacity: 0.4 },
              ]}
              onPress={handleAnotherRecipe}
              disabled={isGenerating || anotherRecipeLimitReached}
              activeOpacity={0.85}
            >
              <View style={styles.actionButtonContent}>
                {isGenerating ? (
                  <ActivityIndicator size="small" color={colors.deepTurquoise} />
                ) : (
                  <Ionicons name="refresh" size={16} color={colors.deepTurquoise} />
                )}
                <Text style={[styles.actionButtonText, { color: colors.deepTurquoise }]}>
                  {isGenerating ? t('common.generating') : t('recipeDetail.anotherRecipe')}
                </Text>
              </View>
              <TourAnchor id="recipeDetail.another" />
            </TouchableOpacity>
          </View>
        </ScrollView>
        {/* D1: Cook with Holo stays at the bottom of the screen. */}
        <View style={[styles.cookDock, { bottom: insets.bottom + 12 }]} pointerEvents="box-none">
          {swapSteps.length > 0 ? (
                <TouchableOpacity
                  onPress={() =>
                    (navigation as any).navigate('Cook', {
                      title: swapTitle || t('recipeDetailScreen.cook'),
                      steps: swapSteps,
                      cover: !isCustomRecipe && displayRecipe?.image_url ? getFullImageUrl(displayRecipe.image_url, HERO_IMAGE_WIDTH) : null,
                      recipeId: isCustomRecipe ? null : recipe?.id ?? null,
                      // 24 Nov 2026: opened from a collection, finishing pays collection XP.
                      collection: typeof source === 'string' && (source === 'christmas' || source.startsWith('collection:')) ? source : null,
                    })
                  }
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  style={[styles.cookBar, !isDark && styles.cookBarLight]}
                  testID="recipe-cook-with-holo"
                >
                  <View style={[styles.cookBarHolo, !isDark && styles.cookBarHoloLight]}>
                    <Image source={require('@/assets/holo/poses/holo_proud.png')} style={styles.cookBarHoloImg} contentFit="contain" />
                  </View>
                  <View style={styles.cookBarText}>
                    <Text style={[styles.cookBarEyebrow, !isDark && styles.cookBarEyebrowLight]}>{t('cook.with_holo').toUpperCase()}</Text>
                    <Text style={[styles.cookBarLine, !isDark && styles.cookBarLineLight]} numberOfLines={2}>
                      {t('cook.steps_line', { count: swapSteps.length })}
                    </Text>
                  </View>
                  <View style={styles.cookBarBtn}>
                    <Text style={styles.cookBarBtnText}>{t('cook.start')}</Text>
                  </View>
                </TouchableOpacity>
              ) : null}
        </View>

        <ScrollArrows {...arrowProps} />

      </SafeAreaView>

      {/* Ask Holo about this recipe — opens as a full-page Holo-chat-style card
          (no navigation). Scoped to THIS recipe via the attachment. */}
      {canUseHoloChat && inlineHoloAttachment && (
        <Modal
          visible={showInlineHoloChat}
          animationType="slide"
          presentationStyle="fullScreen"
          onRequestClose={() => setShowInlineHoloChat(false)}
        >
          {/* SafeAreaProvider is required inside the Modal — without it the
              panel's SafeAreaView gets no insets and the header renders under
              the status bar / Dynamic Island (same pattern as the modals below). */}
          <SafeAreaProvider>
            <RecipeChatPanel
              key={holoChatSession}
              attachment={inlineHoloAttachment}
              onClose={() => setShowInlineHoloChat(false)}
              // Chat v2 cards act through the screen's own swap and servings
              // machinery: "Just for today" is the same as tapping the swap
              // on the To Get line, "Update this recipe" the same as the
              // rewrite button, "Use N servings" the same as the servings sheet.
              swapPlan={swapPlan}
              swapBusy={rewritingSteps}
              onApplySwap={(choice, mode) => {
                const next = [...appliedSwaps.filter((a) => a.ingName !== choice.ingName), choice];
                setAppliedSwaps(next);
                if (mode === 'today') {
                  setShowInlineHoloChat(false);
                  return;
                }
                setShowInlineHoloChat(false);
                void rewriteStepsForSwaps(next);
              }}
              onUseServings={(n) => changeServings(n)}
            />
            {/* Holo prompt host — nested for the same reason as the used
                ingredients modal below: on iOS the root host cannot present a
                dialog above this fullScreen modal, so the delete confirmation
                the trash icon fires never appeared here and instead surfaced
                over the recipe once this modal closed. `enabled` hands prompts
                back to the root host as soon as the modal starts closing. */}
            <HoloPrompt nested enabled={showInlineHoloChat} />
          </SafeAreaProvider>
        </Modal>
      )}

      {/* Used Ingredients Preview Modal - Full Screen like Receipt Preview */}
      <UsedIngredientsPreview
        key={usedPreviewKey}
        visible={showUsedIngredientsModal && focused}
        onClose={() => setShowUsedIngredientsModal(false)}
        items={matchedInventoryItems}
        setItems={setMatchedInventoryItems}
        selected={selectedIngredients}
        setSelected={setSelectedIngredients}
        candidates={familyAwareInventoryItems}
        busy={isRemovingIngredients}
        onKeep={() => handleConfirmUsedIngredients('keep')}
        onRemove={() => handleConfirmUsedIngredients('remove')}
        servingControls
        initialServings={currentServings}
        onAddMore={usedAddMore}
      />

      {/* Servings Adjustment Modal */}
      <AdjustServingsSheet
        visible={showServingsModal}
        value={currentServings}
        onChange={changeServings}
        onClose={() => setShowServingsModal(false)}
        original={hasManualServings ? originalServings : null}
        onReset={() => changeServings(null)}
      />

      {/* Meal logging, same two steps as the "Make My Recipe" flow: how much of
          the dish was eaten, then the nutrition that entry will carry. */}
      <ServingsModal
        visible={pendingMealLog != null && logPortions == null}
        question={t('recipeDetailScreen.alerts.logMealPortionsQuestion', 'How many servings did you eat?')}
        confirmLabel={t('common.continue', 'Continue')}
        onClose={declineMealLog}
        onConfirm={setLogPortions}
      />

      <LogMealConfirmModal
        visible={pendingMealLog != null && logPortions != null}
        portion={loggedPortionPreview}
        onClose={declineMealLog}
        onConfirm={confirmMealLog}
      />

      {/* Currency Picker Modal */}
      <Modal
        visible={showCurrencyModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowCurrencyModal(false)}
      >
        <TouchableOpacity
          style={styles.servingsModalOverlay}
          activeOpacity={1}
          onPress={() => setShowCurrencyModal(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            style={[
              styles.currencyModalContainer,
              { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' },
            ]}
          >
            <Text style={[styles.servingsModalTitle, { color: colors.text }]}>
              {t('recipeDetailScreen.changeCurrency', 'Change Currency')}
            </Text>
            <View style={styles.currencyList}>
              {CURRENCY_CODES_ORDERED.map((code) => {
                const info = getCurrencyInfo(code);
                const isSelected = code === currentCurrencyCode;
                const costUSD = (recipe?.costPerServing || recipe?.cost_per_serving) || 0;
                return (
                  <TouchableOpacity
                    key={code}
                    style={[
                      styles.currencyOption,
                      isSelected && { backgroundColor: `${colors.deepTurquoise}15` },
                      { borderColor: isSelected ? colors.deepTurquoise : '#E0E0E0' },
                    ]}
                    onPress={() => {
                      setSelectedCurrencyCode(code === defaultCurrencyCode ? null : code);
                      setShowCurrencyModal(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={styles.currencyOptionLeft}>
                      <Text style={[styles.currencySymbol, { color: isSelected ? colors.deepTurquoise : colors.text }]}>
                        {info.symbol}
                      </Text>
                      <View>
                        <Text style={[styles.currencyCode, { color: isSelected ? colors.deepTurquoise : colors.text }]}>
                          {code}
                        </Text>
                        <Text style={[styles.currencyName, { color: colors.textSecondary }]}>
                          {t(`recipeDetailScreen.currencyNames.${code}`, info.name)}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.currencyOptionRight}>
                      <Text style={[styles.currencyPreview, { color: isSelected ? colors.deepTurquoise : colors.textSecondary }]}>
                        {convertAndFormat(costUSD, code)}
                      </Text>
                      {isSelected && (
                        <Ionicons name="checkmark-circle" size={20} color={colors.deepTurquoise} />
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
            {selectedCurrencyCode && selectedCurrencyCode !== defaultCurrencyCode && (
              <TouchableOpacity
                style={[styles.servingsResetButton, { borderColor: colors.textSecondary, alignSelf: 'center', marginTop: spacing.sm }]}
                onPress={() => {
                  setSelectedCurrencyCode(null);
                  setShowCurrencyModal(false);
                }}
              >
                <Text style={[styles.servingsResetText, { color: colors.textSecondary }]}>
                  {t('recipeDetailScreen.resetCurrency', 'Reset to {{code}}', { code: defaultCurrencyCode })}
                </Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
      {/* ─── Ingredient Edit Modal ─── */}
      <Modal
        visible={showIngredientModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowIngredientModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.quickEditKeyboardAvoid}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <TouchableOpacity
            style={styles.ingredientModalOverlay}
            activeOpacity={1}
            onPress={() => setShowIngredientModal(false)}
          >
            <View
              style={[styles.ingredientModalContainer, { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' }]}
              onStartShouldSetResponder={() => true}
            >
            <Text style={[styles.ingredientModalTitle, { color: colors.text }]}>
              {editingIngredientIndex !== null ? t('recipeDetail.replaceIngredient') : t('recipeDetail.addIngredient')}
            </Text>
            
            <Text style={[styles.ingredientModalLabel, { color: colors.textSecondary }]}>{t('recipeDetail.ingredientName')}</Text>
            <TextInput
              style={[styles.ingredientModalInput, { color: colors.text, borderColor: '#E0E0E0', backgroundColor: isDark ? '#2A2A2A' : '#F5F5F5' }]}
              value={ingredientModalName}
              onChangeText={setIngredientModalName}
              placeholder={t('recipeDetail.ingredientName')}
              placeholderTextColor={colors.textSecondary}
              autoFocus
            />
            
            <View style={styles.ingredientModalRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.ingredientModalLabel, { color: colors.textSecondary }]}>{t('recipeDetail.ingredientQuantity')}</Text>
                <TextInput
                  style={[styles.ingredientModalInput, { color: colors.text, borderColor: '#E0E0E0', backgroundColor: isDark ? '#2A2A2A' : '#F5F5F5' }]}
                  value={ingredientModalQty}
                  onChangeText={setIngredientModalQty}
                  placeholder="0"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1, marginLeft: spacing.md }}>
                <Text style={[styles.ingredientModalLabel, { color: colors.textSecondary }]}>{t('recipeDetail.ingredientUnit')}</Text>
                <TextInput
                  style={[styles.ingredientModalInput, { color: colors.text, borderColor: '#E0E0E0', backgroundColor: isDark ? '#2A2A2A' : '#F5F5F5' }]}
                  value={ingredientModalUnit}
                  onChangeText={setIngredientModalUnit}
                  placeholder={`${t('inventory.units.g')}, ${t('inventory.units.ml')}, ${t('inventory.units.pcs')}...`}
                  placeholderTextColor={colors.textSecondary}
                />
              </View>
            </View>
            
            <View style={styles.ingredientModalActions}>
              <TouchableOpacity onPress={() => setShowIngredientModal(false)} style={[styles.ingredientModalCancelBtn, { borderColor: '#E0E0E0' }]}>
                <Text style={[styles.ingredientModalCancelText, { color: colors.text }]}>{t('recipeDetail.cancelCustomize')}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                onPress={handleSaveIngredientModal} 
                style={[styles.ingredientModalSaveBtn, { backgroundColor: colors.deepTurquoise }]}
                disabled={!ingredientModalName.trim()}
              >
                <Text style={styles.ingredientModalSaveText}>
                  {editingIngredientIndex !== null ? t('recipeDetail.replaceIngredient') : t('recipeDetail.addIngredient')}
                </Text>
              </TouchableOpacity>
            </View>
            </View>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      {/* ─── Customization Product Picker Modal (category-grouped) ─── */}
      <Modal
        visible={showCustomizeProductPicker}
        transparent={true}
        animationType="slide"
        onRequestClose={requestCloseCustomizePicker}
      >
        <KeyboardAvoidingView
          style={styles.quickEditKeyboardAvoid}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
        <TouchableOpacity
          style={styles.productPickerOverlay}
          activeOpacity={1}
          onPress={requestCloseCustomizePicker}
        >
          <View
            style={[
              styles.productPickerContainer,
              { backgroundColor: isDark ? '#0F0F0F' : '#F5F7FA' },
            ]}
            onStartShouldSetResponder={() => true}
          >
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <ScreenBackground>{null}</ScreenBackground>
            </View>
            <View style={styles.productPickerHeader}>
              <TouchableOpacity
                onPress={requestCloseCustomizePicker}
                style={styles.productPickerCancelButton}
              >
                <Text style={[styles.productPickerButtonText, { color: colors.textSecondary }]}>
                  {t('common.cancel', 'Cancel')}
                </Text>
              </TouchableOpacity>
              <Text style={[styles.productPickerTitle, { color: colors.text }]}>
                {t('recipeDetailScreen.selectProduct', 'Select Product')}
              </Text>
              <View style={{ width: 60 }} />
            </View>

            <View style={[styles.productPickerSearchContainer, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
              <Ionicons name="search" size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
              <TextInput
                style={[styles.productPickerSearchInput, { color: colors.text }]}
                placeholder={t('recipeDetailScreen.searchProducts', 'Search products...')}
                placeholderTextColor={colors.textSecondary}
                value={customizePickerSearch}
                onChangeText={setCustomizePickerSearch}
                autoCorrect={false}
              />
              {customizePickerSearch.length > 0 && (
                <TouchableOpacity onPress={() => setCustomizePickerSearch('')}>
                  <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            {/* Category chips (browse by section, like the add-manually screen) */}
            {groupedInventoryItems.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.pickerCategoryBar}
                contentContainerStyle={styles.pickerCategoryBarContent}
                keyboardShouldPersistTaps="handled"
              >
                {groupedInventoryItems.map((group) => {
                  const active = customizeActiveSection === group.key;
                  return (
                    <TouchableOpacity
                      key={group.key}
                      style={[
                        styles.pickerCategoryChip,
                        {
                          backgroundColor: active
                            ? colors.deepTurquoise
                            : isDark ? 'rgba(255,255,255,0.06)' : '#FFFFFF',
                          borderColor: active
                            ? 'transparent'
                            : isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)',
                        },
                      ]}
                      onPress={() => setCustomizeActiveSection(active ? null : group.key)}
                      activeOpacity={0.7}
                    >
                      <FitText
                        style={[styles.pickerCategoryChipText, { color: active ? '#FFFFFF' : colors.text }]}
                        numberOfLines={1}
                      >
                        {group.icon} {t(group.nameKey, group.key)}
                      </FitText>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            <ScrollView
              style={styles.productPickerScrollView}
              contentContainerStyle={styles.productPickerList}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {groupedInventoryItems
                .filter((group) => !customizeActiveSection || group.key === customizeActiveSection)
                .map((group) => {
                const filteredItems = filterInventoryCandidates(
                  group.items,
                  customizePickerSearch,
                  getTranslatedName,
                );
                if (filteredItems.length === 0) return null;
                return (
                <View key={group.key}>
                  <View style={styles.pickerCategoryHeader}>
                    <HoloEmoji emoji={group.icon} size={24} />
                    <Text style={[styles.pickerCategoryTitle, { color: colors.textSecondary }]}>
                      {t(group.nameKey, group.key)}
                    </Text>
                  </View>
                  <View style={styles.pickerGrid}>
                    {filteredItems.map((invItem) => {
                      const emoji = getProductIcon(invItem.name, invItem.category);
                      return (
                        <TouchableOpacity
                          key={invItem.id}
                          style={styles.pickerGridItem}
                          activeOpacity={0.7}
                          onPress={() => handleCustomizePickItem(invItem)}
                        >
                          <View
                            style={[
                              styles.pickerGridIconContainer,
                              {
                                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.8)',
                                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)',
                              },
                            ]}
                          >
                            <HoloEmoji emoji={emoji} name={invItem.name} size={44} />
                          </View>
                          <FitText style={[styles.pickerGridName, { color: colors.text }]} numberOfLines={2}>
                            {getTranslatedName(invItem.name)}
                          </FitText>
                          <Text style={[styles.pickerGridInfo, { color: colors.textSecondary }]} numberOfLines={1}>
                            {formatWithUnit(invItem.quantity, invItem.unit)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
                );
              })}
            </ScrollView>

            {/* Amount-adjustment step for the chosen product (nested) */}
            <Modal
              visible={pendingCustomizeItem !== null}
              transparent={true}
              animationType="slide"
              onRequestClose={() => setPendingCustomizeItem(null)}
              onDismiss={handleAmountSheetDismissed}
            >
              <KeyboardAvoidingView
                style={styles.quickEditKeyboardAvoid}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              >
                <TouchableOpacity
                  style={styles.productPickerOverlay}
                  activeOpacity={1}
                  onPress={() => setPendingCustomizeItem(null)}
                >
                  <View
                    style={[styles.quickEditContainer, { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' }]}
                    onStartShouldSetResponder={() => true}
                  >
                    {pendingCustomizeItem && (
                      <View style={styles.quickEditContent}>
                        <View style={styles.pendingPickHeader}>
                          <HoloEmoji emoji={getProductIcon(pendingCustomizeItem.name, pendingCustomizeItem.category)} name={pendingCustomizeItem.name} size={40} />
                          <Text style={[styles.quickEditTitle, { color: colors.text, marginBottom: 0 }]} numberOfLines={1}>
                            {getTranslatedName(pendingCustomizeItem.name)}
                          </Text>
                        </View>
                        <View style={styles.quickEditQuantityRow}>
                          <TextInput
                            style={[styles.quickEditInput, { color: colors.text, borderColor: colors.divider, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)' }]}
                            value={pendingCustomizeQty}
                            onChangeText={(v) => { setPendingCustomizeQty(v); setPendingCustomizeSel(undefined); }}
                            selection={pendingCustomizeSel}
                            onFocus={() => setPendingCustomizeSel({ start: 0, end: pendingCustomizeQty.length })}
                            keyboardType="decimal-pad"
                            autoFocus
                            selectTextOnFocus
                          />
                          <View style={styles.quickEditUnitRow}>
                            {EDIT_UNITS.map((u) => (
                              <TouchableOpacity
                                key={u}
                                onPress={() => setPendingCustomizeUnit(u)}
                                style={[styles.quickEditUnitChip, { backgroundColor: pendingCustomizeUnit === u ? colors.deepTurquoise : 'transparent', borderColor: pendingCustomizeUnit === u ? colors.deepTurquoise : colors.divider }]}
                              >
                                <Text style={[styles.quickEditUnitText, { color: pendingCustomizeUnit === u ? '#FFFFFF' : colors.text }]}>
                                  {getEditUnitLabel(u)}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                        <TouchableOpacity
                          style={[styles.quickEditDoneBtn, { backgroundColor: colors.deepTurquoise }]}
                          onPress={handleConfirmCustomizeAmount}
                        >
                          <Text style={styles.quickEditDoneText}>
                            {customizePickerMode === 'add'
                              ? t('common.add', 'Add')
                              : t('common.done', 'Done')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              </KeyboardAvoidingView>
            </Modal>

            {/* Holo prompt host — nested so a failure raised while the picker
                is open is actually presented instead of being swallowed by the
                modal's view controller. */}
            <HoloPrompt nested enabled={showCustomizeProductPicker} />
          </View>
        </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      {/* ─── Step Insertion Picker Modal ─── */}
      <Modal
        visible={showStepInsertionPicker}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowStepInsertionPicker(false)}
      >
        <TouchableOpacity
          style={styles.ingredientModalOverlay}
          activeOpacity={1}
          onPress={() => handleStepInsertionChoice(null)}
        >
          <View
            style={[styles.ingredientModalContainer, { backgroundColor: isDark ? colors.charcoal || '#1E1E1E' : '#FFFFFF' }]}
            onStartShouldSetResponder={() => true}
          >
            <Text style={[styles.ingredientModalTitle, { color: colors.text }]}>{t('recipeDetail.stepInsertionTitle')}</Text>
            {pendingAdditions[currentInsertionIndex] && (
              <Text style={[styles.stepInsertionPrompt, { color: colors.textSecondary }]}>
                {t('recipeDetail.stepInsertionPrompt', { name: pendingAdditions[currentInsertionIndex]?.name })}
              </Text>
            )}
            
            <ScrollView style={styles.stepInsertionList}>
              {(displayRecipe?.steps || displayRecipe?.instructions || []).map((_: any, idx: number) => (
                <TouchableOpacity 
                  key={idx} 
                  onPress={() => handleStepInsertionChoice(idx + 1)}
                  style={[styles.stepInsertionOption, { borderColor: '#E0E0E0' }]}
                >
                  <View style={[styles.stepInsertionNumber, { backgroundColor: colors.deepTurquoise + '20' }]}>
                    <Text style={[styles.stepInsertionNumberText, { color: colors.deepTurquoise }]}>{idx + 1}</Text>
                  </View>
                  <Text style={[styles.stepInsertionOptionText, { color: colors.text }]}>
                    {t('recipeDetail.insertAtStep', { number: idx + 1 })}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            
            <TouchableOpacity 
              onPress={() => handleStepInsertionChoice(null)}
              style={[styles.skipInsertionButton, { borderColor: '#E0E0E0' }]}
            >
              <Text style={[styles.skipInsertionText, { color: colors.textSecondary }]}>{t('recipeDetail.skipStepInsertion')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
      <HoloProudOverlay visible={showHoloProud} onDismiss={() => setShowHoloProud(false)} />

      {/* Holo loading overlay while generating "Another recipe" */}
      <HoloScanLoadingOverlay
        visible={isGenerating}
        context="recipe"
        cuisine={generatingCuisine ?? undefined}
        mainText={t('home.generatingRecipe', 'Holo is creating a recipe for you')}
        imageSource={require('@/assets/holo/holo_chef.png')}
      />

      <AddToPlanModal
        visible={planModalRecipe !== null}
        recipe={planModalRecipe}
        onClose={() => setPlanModalRecipe(null)}
      />
      <TrainerBubbleHost page={{ place: 'recipe', recipeId: recipeId ?? undefined }} />
    </ScreenBackground>
  );
};

interface MetaBadgeProps {
  icon: string;
  label: React.ReactNode;
  color: string;
}

// D1 (17 Nov 2026): quiet glass pills, the icon small and the words in ink.
const MetaBadge: React.FC<MetaBadgeProps> = ({ icon, label, color }) => {
  const { colors } = useTheme();
  const light = colors.scheme === 'light';
  const renderLabel = () => {
    if (typeof label === 'string' || typeof label === 'number') {
      return <Text style={[styles.metaBadgeText, { color: colors.text }]}>{label}</Text>;
    }
    return label;
  };

  return (
    <View style={[styles.metaBadge, { borderColor: light ? 'rgba(20,22,21,0.10)' : 'rgba(255,255,255,0.12)', backgroundColor: light ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.05)' }]}>
      <Ionicons name={icon as any} size={13} color={color} />
      {renderLabel()}
    </View>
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
  // Equal-width side slots keep the title centred now that the right side holds
  // two action icons instead of one.
  headerSide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerActions: {
    justifyContent: 'flex-end',
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...textStyles.h2,
    fontSize: 22,
  },
  placeholder: {
    width: 40,
  },
  planButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favoriteButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingBottom: 140, // Room for the Cook with Holo dock (D1)
  },
  // D1 (17 Nov 2026): full-bleed photo with the title set on its lower edge.
  floatBar: { position: 'absolute', left: 16, right: 16, zIndex: 20, flexDirection: 'row', justifyContent: 'space-between' },
  floatRight: { flexDirection: 'row', gap: 8 },
  floatBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: 'rgba(11,12,12,0.42)', alignItems: 'center', justifyContent: 'center' },
  heroWrap: { width: '100%', height: 400 },
  heroText: { position: 'absolute', left: 24, right: 24, bottom: 4 },
  heroEyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', marginBottom: 8 },
  titleBlock: { paddingHorizontal: 24, paddingTop: 10, paddingBottom: 6 },
  sectionLux: { marginHorizontal: 24, marginTop: 26 },
  kitchenCount: { fontSize: 13, marginTop: 6 },
  heroImage: {
    width: '100%',
    height: '100%',
    // Neutral surface shown while the remote image decodes so the hero
    // doesn't flash blank during loading on Android.
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  heroPlaceholder: {
    width: '100%',
    aspectRatio: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCard: {
    borderRadius: 32,
    marginHorizontal: layout.screenPaddingLarge,
    marginTop: spacing.lg,
    marginBottom: spacing['2xl'],
  },
  title: {
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: -0.5,
    lineHeight: 35,
  },
  description: {
    ...textStyles.body,
    fontSize: 14,
    marginBottom: spacing.lg,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: spacing.xs,
    // Allow a badge to shrink instead of overflowing past the card edge, which
    // on narrower real devices clipped off the trailing word (e.g. "білок").
    flexShrink: 1,
    minWidth: 0,
  },
  metaBadgeText: {
    ...textStyles.caption,
    fontWeight: '500',
    fontSize: 13,
    flexShrink: 1,
  },
  sectionCard: {
    borderRadius: 28,
    marginHorizontal: layout.screenPaddingLarge,
    marginBottom: spacing['2xl'],
  },
  // D1: section names are quiet eyebrows ("YOU NEED", "STEPS").
  sectionTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    opacity: 0.62,
    marginBottom: spacing.md,
  },
  ingredientGroup: {
    marginBottom: spacing.lg,
  },
  groupTitle: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  ingredientsNote: {
    ...textStyles.caption,
    marginTop: spacing.xs,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  ingredientItem: {
    marginBottom: spacing.sm,
  },
  ingredientText: {
    ...textStyles.body,
    fontSize: 14,
    flex: 1,
  },
  ingredientFromMember: {
    ...textStyles.body,
    fontSize: 12,
    fontStyle: 'italic',
  },
  familyInfoIconCircle: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#32C0B5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cookInfoIconButton: {
    marginLeft: 5,
    flexShrink: 0,
  },
  cookInfoIconCircle: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFC107',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cookInfoIconBang: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
  cookTooltip: {
    marginTop: 4,
    marginLeft: 28,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  cookTooltipText: {
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 15,
  },
  // Holo's bubble on "To Get" (GlowBubble: the shopping list tooltip look).
  swapHolo: { position: 'absolute', right: 0, top: -8 },
  swapBubble: { marginBottom: spacing.md },
  swapBubbleText: { ...glowBubbleText, fontSize: 14, lineHeight: 20 },
  swapBubbleActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  swapBubbleButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 18 },
  swapBubbleButtonOutline: { borderWidth: 1.4 },
  swapBubbleButtonText: { fontSize: 14, fontWeight: '700' },
  // "Or something similar" rows inside the same bubble (12 Oct).
  swapSimilar: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: spacing.md, paddingTop: spacing.sm },
  swapSimilarTitle: { fontSize: 12.5, lineHeight: 17, fontWeight: '600' },
  swapSimilarRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  swapSimilarText: { flex: 1, marginRight: spacing.sm },
  swapSimilarName: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  swapSimilarNote: { fontSize: 12.5, lineHeight: 17 },
  swapMark: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  swapCaption: { marginLeft: 28, marginTop: 2 },
  swapCaptionText: { fontSize: 12.5, lineHeight: 17 },
  swapUndo: { fontWeight: '600' },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.lg,
    gap: spacing.base,
  },
  stepNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    ...textStyles.bodyLarge,
    fontWeight: '700',
  },
  stepText: {
    ...textStyles.body,
    fontSize: 14,
    flex: 1,
    // Centers the first line against the 32px number circle: (32 - 22) / 2.
    paddingTop: 5,
  },
  stepsTrustNote: {
    ...textStyles.caption,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  importedPlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '34%',
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  instructionsWarningIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FF6B6B' + '20',
    alignItems: 'center',
    justifyContent: 'center',
  },
  instructionsWarningIconText: {
    color: '#FF6B6B',
    fontSize: 15,
    fontWeight: '800',
  },
  nutritionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  nutritionPer100g: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '500',
  },
  nutritionGrid: {
    flexDirection: 'row',
    gap: spacing['2xl'],
  },
  nutritionItem: {
    alignItems: 'center',
  },
  nutritionValue: {
    ...textStyles.h3,
    fontSize: 20,
    marginBottom: spacing.xs,
  },
  nutritionLabel: {
    ...textStyles.caption,
    fontSize: 10.5,
  },
  costContainer: {
    flexDirection: 'row',
    gap: spacing['2xl'],
    flexWrap: 'wrap',
  },
  costItem: {
    alignItems: 'flex-start',
  },
  costValue: {
    ...textStyles.h3,
    fontSize: 20,
    marginBottom: spacing.xs,
  },
  costLabel: {
    ...textStyles.caption,
    fontSize: 10.5,
  },
  emptyCard: {
    alignItems: 'center',
    borderRadius: 32,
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
  actionButtonsContainer: {
    marginHorizontal: layout.screenPaddingLarge,
    marginTop: spacing.lg,
    marginBottom: spacing['3xl'],
    gap: spacing.base,
  },
  actionButton: {
    width: '100%',
    borderRadius: 999,
    paddingVertical: spacing.base + 2,
    paddingHorizontal: spacing.xl,
    minHeight: 56,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryActionButton: {
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
  },
  secondaryActionButton: {
    borderWidth: 1,
  },
  actionButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm + 4,
  },
  actionButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  // Full-screen Modal styles - matching ReceiptItemsModal
  modalPlaceholder: {
    width: 44,
  },
  modalEmoji: {
    fontSize: 24,
    lineHeight: 24,
    marginRight: spacing.sm,
  },
  modalLocationEmoji: {
    fontSize: 10,
  },
  // Product Picker Modal styles
  productPickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  productPickerContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: spacing.xl + 34, // Extra padding for home indicator
    maxHeight: '80%',
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  productPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  productPickerSearchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.base,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 10,
  },
  productPickerSearchInput: {
    flex: 1,
    fontSize: 15,
    padding: 0,
    margin: 0,
    height: 36,
    includeFontPadding: false,
  },
  productPickerTitle: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 17,
    flex: 1,
    textAlign: 'center',
  },
  productPickerCancelButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    minWidth: 70,
  },
  productPickerButtonText: {
    ...textStyles.body,
    fontSize: 15,
  },
  productPickerScrollView: {
    flexShrink: 1,
    maxHeight: 350,
  },
  productPickerList: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingVertical: spacing.md,
    paddingBottom: spacing['2xl'],
  },
  productPickerItem: {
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
  productPickerEmoji: {
    fontSize: 32,
    marginRight: spacing.md,
    width: 40,
    textAlign: 'center',
  },
  productPickerItemContent: {
    flex: 1,
    minWidth: 0,
  },
  productPickerItemName: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
  },
  productPickerItemInfo: {
    ...textStyles.caption,
    fontSize: 13,
    marginTop: 3,
  },
  pickerCategoryBar: {
    flexGrow: 0,
    flexShrink: 0,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  pickerCategoryBarContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    gap: spacing.sm,
    alignItems: 'center',
  },
  pickerCategoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  pickerCategoryChipText: {
    fontSize: 14,
    fontWeight: '500',
  },
  pendingPickHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: PICKER_GRID_GAP,
    marginBottom: spacing.sm,
  },
  pickerGridItem: {
    width: PICKER_ITEM_WIDTH,
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  pickerGridIconContainer: {
    width: PICKER_ITEM_WIDTH - 8,
    height: PICKER_ITEM_WIDTH - 8,
    borderRadius: (PICKER_ITEM_WIDTH - 8) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  pickerGridName: {
    ...textStyles.caption,
    fontSize: 11,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 14,
    maxWidth: PICKER_ITEM_WIDTH,
  },
  pickerGridInfo: {
    ...textStyles.caption,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 1,
  },
  pickerCategoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    marginTop: spacing.sm,
  },
  pickerCategoryTitle: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  editCategoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  editCategoryTitle: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  // Servings Modal styles
  servingsModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  servingsModalTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: spacing.lg,
  },
  servingsHint: {
    ...textStyles.caption,
    fontSize: 13,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  servingsResetButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: 12,
    borderWidth: 1,
  },
  servingsResetText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '500',
  },
  // Cost section header with currency button
  costHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  currencyPickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  currencyPickerText: {
    fontSize: 13,
    fontWeight: '600',
  },
  // Currency Modal styles
  currencyModalContainer: {
    borderRadius: 20,
    padding: spacing.xl,
    width: '85%',
    maxWidth: 360,
    alignItems: 'stretch',
  },
  currencyList: {
    gap: 8,
  },
  currencyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  currencyOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  currencySymbol: {
    fontSize: 20,
    fontWeight: '700',
    width: 30,
    textAlign: 'center',
  },
  currencyCode: {
    fontSize: 15,
    fontWeight: '600',
  },
  currencyName: {
    fontSize: 12,
    marginTop: 1,
  },
  currencyOptionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  currencyPreview: {
    fontSize: 14,
    fontWeight: '500',
  },
  // ─── Customization styles ──────────────────────────────────────────
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  // The ingredients header carries actions next to a title that can run to two
  // lines (long locales on narrow screens), so the title column absorbs all the
  // slack and the actions keep their intrinsic size instead of being pushed out
  // past the card padding.
  ingredientsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  streakStepperRow: {
    marginBottom: spacing.lg,
  },
  // 24 Nov 2026 (Mariia): the kitchen count sits under the title, left-aligned — no indented second line.
  ingredientsHeaderTitle: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  ingredientsHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
    // Optically centres the actions on the title's first line.
    marginTop: 1,
  },
  customLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: 3,
  },
  customizeButton: {
    width: HEADER_ACTION_SIZE,
    height: HEADER_ACTION_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: HEADER_ACTION_SIZE / 2,
  },
  askHoloButton: {
    width: HEADER_ACTION_SIZE,
    height: HEADER_ACTION_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customizeButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: spacing.md,
  },
  warningBannerText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  editIngredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  editActionButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addIngredientButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    marginTop: spacing.sm,
  },
  addIngredientText: {
    fontSize: 14,
    fontWeight: '600',
  },
  applyChangesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.lg,
  },
  applyChangesText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  saveMyRecipeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.lg,
  },
  saveMyRecipeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  // ─── Ingredient Edit Modal ─────────────────────────────────────────
  ingredientModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  ingredientModalContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: spacing['2xl'],
    paddingBottom: 40,
  },
  ingredientModalTitle: {
    ...textStyles.h2,
    fontSize: 20,
    marginBottom: spacing.lg,
  },
  ingredientModalLabel: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 4,
  },
  ingredientModalInput: {
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  ingredientModalRow: {
    flexDirection: 'row',
  },
  ingredientModalActions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  ingredientModalCancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  ingredientModalCancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
  ingredientModalSaveBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  ingredientModalSaveText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  // ─── Step Insertion Picker ─────────────────────────────────────────
  stepInsertionPrompt: {
    fontSize: 14,
    marginBottom: spacing.lg,
  },
  stepInsertionList: {
    maxHeight: 300,
    marginBottom: spacing.md,
  },
  stepInsertionOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: spacing.sm,
  },
  stepInsertionNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepInsertionNumberText: {
    fontSize: 14,
    fontWeight: '700',
  },
  stepInsertionOptionText: {
    fontSize: 14,
    fontWeight: '500',
  },
  skipInsertionButton: {
    paddingVertical: 14,
    borderWidth: 1,
    borderRadius: 14,
    alignItems: 'center',
  },
  skipInsertionText: {
    fontSize: 14,
    fontWeight: '500',
  },
  // Inline Item Editor styles
  inlineEditorEmojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  inlineEditorEmojiOption: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  // Quick Edit Popup styles
  quickEditKeyboardAvoid: {
    flex: 1,
  },
  quickEditContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    paddingTop: spacing.lg,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  quickEditContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  quickEditTitle: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  quickEditQuantityRow: {
    gap: spacing.md,
  },
  quickEditInput: {
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 14,
    padding: spacing.md,
    fontSize: 18,
    fontWeight: '600',
    minHeight: 52,
  },
  quickEditUnitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  quickEditUnitChip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
  },
  quickEditUnitText: {
    ...textStyles.caption,
    fontSize: 14,
    fontWeight: '500',
  },
  quickEditDoneBtn: {
    marginTop: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  quickEditDoneText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  quickEditEmojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingBottom: spacing.md,
  },
  quickEditEmojiOption: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  quickEditEmojiText: {
    fontSize: 32,
  },
  cookDock: { position: 'absolute', left: 16, right: 16 },
  cookBar: { marginTop: 0, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 24, borderWidth: 1, borderColor: '#1F3A38', backgroundColor: 'rgba(20,24,24,0.94)', paddingVertical: 12, paddingHorizontal: 14 },
  cookBarHolo: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#102423', borderWidth: 1, borderColor: '#24504C', alignItems: 'center', justifyContent: 'center' },
  cookBarHoloImg: { width: 34, height: 34 },
  cookBarText: { flex: 1, minWidth: 0 },
  cookBarEyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', color: '#2EC4B6' },
  cookBarLine: { fontSize: 13, color: '#C9C6BD', marginTop: 3 },
  cookBarBtn: { height: 44, paddingHorizontal: 20, borderRadius: 999, backgroundColor: '#2EC4B6', justifyContent: 'center' },
  cookBarBtnText: { fontSize: 15, fontWeight: '600', color: '#062523' },
  // 19 Nov 2026 (Mariia): the dock in the light theme, ivory glass instead of the dark bar.
  cookBarLight: { borderColor: '#BFE3DE', backgroundColor: 'rgba(255,255,255,0.94)', shadowColor: '#0B3B37', shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  cookBarHoloLight: { backgroundColor: '#E6F4F2', borderColor: '#BFE3DE' },
  cookBarEyebrowLight: { color: '#1FA89B' },
  cookBarLineLight: { color: '#55524C' },
});
