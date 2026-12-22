/**
 * Recipes Screen
 * Premium Apple-style recipe discovery with Holo branding
 */

import { matchesIntent, parseSearchIntent } from '@/recipes/searchIntent';
import React, { useEffect, useCallback, useRef, useMemo } from 'react';
import { ChefsTableCard } from '@/components/recipes/ChefsTableCard';
import { ChefsDishGrid } from '@/components/recipes/ChefsDishGrid';
import { EmptyState, LuxSheet, Segmented } from '@/components/lux/kit';
import { CollectionsRail } from '@/components/recipes/CollectionsRail';
import { LineIcon } from '@/components/lux/LineIcon';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Animated,
  Dimensions,
  Platform,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { holoAlert } from '@/store/useHoloPromptStore';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { TextInput } from '@/components/ui/TextInput';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, useFocusEffect, useScrollToTop } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { GuideCard } from '@/components/holo/GuideCard';
import { RecipesTopV2 } from '@/components/recipes/RecipesTopV2';
import { LibraryRecipeCard } from '@/components/recipes/LibraryRecipeCard';
import { dinnerKcalBound, fridgeNames, refreshForYou, useFridgeCookable } from '@/recipes/rotation';
import { ingredientList } from '@/utils/ingredientList';
import { translateProductName } from '@/utils/productNameTranslation';
import { allGoals, useDietGoalsStore, usePrimaryGoal } from '@/recipes/diets';
import { fridgeMatch, ingredientNamesOf, isFromFridge } from '@/recipes/fridgeMatch';
import { useKcalStore } from '@/kcal/useKcalStore';
import { isFeatureEnabled } from '@/services/featureFlags';
import { fetchDailyPick, dailyRecipeToRecipe, type DailyPickResult } from '@/guide/guideApi';
import { countTableSwaps, fetchSwapRules, type SwapRule } from '@/recipes/swapApi';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { TrainerBubbleHost } from '@/components/trainer/bubble/TrainerBubbleHost';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { useProductTranslation, getCanonicalKey } from '@/hooks/useProductTranslation';
import { enrichForRecipeSearch, getProductNameToKeyMap, isSameOrVariantProduct } from '@/utils/productDetection';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { mergeRecipeIngredients } from '@/utils/mergeRecipeIngredients';
import { getHoloChefImage, getHoloChefContentPosition } from '@/utils/holoChefImages';
import { diversifyRecipeOrder } from '@/utils/diversifyRecipeOrder';
import { PORTION_GRAMS, recipeDisplayCost, recipeKcalPer100g, recipeNutritionPer100g } from '@/utils/mealNutrition';
import { deriveAvailableCuisines, filterRecipesByCuisines } from '@/utils/cuisineFilter';
import { keepShownOrder } from '@/utils/keepShownOrder';
import { spacing, layout, textStyles } from '@/theme';
import { useRecipeStore } from '@/store/useRecipeStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { mergeFamilyAwareInventory } from '@/utils/familyAwareInventory';
import { useSelectedItemsStore } from '@/store/useSelectedItemsStore';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';
import { searchRecipeLibrary, getRecipesByIds, type RecipeLibrarySearchParams } from '@/services/recipeLibraryApi';
import { apiClient, getThumbnailImageUrl, getFullImageUrl } from '@/services/api';
import { HERO_IMAGE_WIDTH } from './heroImage';
import { normalizeRecipe, fetchSearchPage, cuisineKeyForQuery, cuisineDishForQuery, filteredBrowseKey } from '@/store/useRecipeStore';
import type { Recipe, SearchContinuation } from '@/store/useRecipeStore';
import { isExampleRecipe } from '@/store/exampleRecipes';
import { recipeSourceOf, sourceCounts, type RecipeSource } from '@/recipes/recipeSource';
import { FIRST_CARDS, nextScreenful, RECIPE_GRID_WINDOW } from './recipeGridWindow';
import { useUserStore } from '@/store/useUserStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { canUseFeature, getRequiredPlan } from '@/features/subscription/entitlements';
import { useServingsOverrideStore } from '@/store/useServingsOverrideStore';
import { TourAnchor, TourScrollHost } from '@/features/tour';
import { useTourRecheck } from '@/features/tour/useTourRecheck';
import { convertAndFormat } from '@/utils/currencyConversion';
import { reportActionError } from '@/utils/asyncSafety';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useTabRetap } from '@/hooks/useTabRetap';
import { CUISINE_THEMES } from '@/constants/cuisineThemes';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useShallow } from 'zustand/react/shallow';
import { shouldRefreshOnFocus } from '@/utils/focusRefresh';
import { useCookingPlanStore } from '@/store/useCookingPlanStore';
import { CookingPlanView } from '@/components/meal-planning/CookingPlanView';
import { AddToPlanModal } from '@/components/meal-planning/AddToPlanModal';
import { CuisinePickerSheet } from './CuisinePickerSheet';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = SCREEN_WIDTH - layout.screenPaddingLarge * 2;

type FilterGroup = 'time' | 'budget' | 'mealType' | 'diet' | 'cuisine' | 'calories';

/** Diets `recipes_core.diet_type` labels; every other diet is decided server-side from ingredients. */
const LABELLED_DIETS = new Set(['vegetarian', 'vegan', 'pescatarian', 'gluten_free', 'sugar_free']);

const FILTER_KEYS: Record<Exclude<FilterGroup, 'budget'>, string[]> = {
  time: ['15', '30', '60'],
  mealType: ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'],
  diet: ['vegetarian', 'vegan', 'gluten_free', 'sugar_free', 'paleo', 'keto', 'pescatarian'],
  cuisine: [
    'international', 'american', 'italian', 'mexican', 'mediterranean',
    'indian', 'thai', 'french', 'chinese', 'japanese', 'korean',
    'german', 'british', 'greek', 'vietnamese', 'spanish',
    'ukrainian', 'lithuanian', 'turkish', 'moroccan', 'portuguese',
    'lebanese', 'swedish', 'polish', 'romanian', 'ethiopian',
    'georgian', 'peruvian',
  ],
  calories: ['100', '200', '300', '300+'],
};

const BUDGET_LEVEL_KEYS = ['low', 'medium', 'premium'] as const;
// Kitchen tools a recipe needs, most common first (values of recipes_core.equipment).
const EQUIPMENT_KEYS: { key: string; icon: string }[] = [
  // stove + no_cook (26 Nov 2026): every recipe in the base now sits under at least one chip.
  { key: 'stove', icon: 'restaurant-outline' },
  { key: 'no_cook', icon: 'leaf-outline' },
  { key: 'oven', icon: 'flame-outline' },
  { key: 'blender', icon: 'nutrition-outline' },
  { key: 'steamer', icon: 'cloud-outline' },
  { key: 'air_fryer', icon: 'sunny-outline' },
  { key: 'waffle_maker', icon: 'grid-outline' },
  { key: 'microwave', icon: 'radio-outline' },
  { key: 'grill', icon: 'bonfire-outline' },
];

/**
 * Key signature used by the diversity re-ranking pass: a recipe's dominant
 * (first) ingredient combined with its cuisine when available. Recipes sharing
 * a signature are considered near-identical (e.g. two tuna dishes), so the list
 * ordering can avoid showing them back-to-back.
 */
const buildRecipeSignature = (recipe: Recipe): string => {
  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  let mainKey = '';
  for (const ing of ingredients) {
    const raw = typeof ing === 'string' ? ing : ing?.name || '';
    const name = cleanIngredientName(raw).toLowerCase();
    if (!name) continue;
    mainKey = getCanonicalKey(name) || name;
    break;
  }
  const cuisine = (recipe.cuisine || '').toLowerCase().trim();
  return `${mainKey}|${cuisine}`;
};

/**
 * Delegated to ProductDetectionEngine.enrichForRecipeSearch.
 * Auto-resolves product names in any supported language to their canonical key
 * + English display name so the backend can match against English recipe data.
 */
const enrichIngredientNames = enrichForRecipeSearch;

// Not ingredients: wipes, cleaning and the like never name the fridge (18 Nov 2026).
const NOT_FOOD = new Set(['other', 'essentials', 'just_used']);
const FRIDGE_PHOTO = require('@/assets/academy/tasks/spot_fridge_fifo.jpg');
const NO_RECIPES: Recipe[] = [];
const recipeKey = (recipe: Recipe) => recipe.id;

export const RecipesScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const shadowStyles = theme.shadows;
  
  const recipeState = useRecipeStore(useShallow((s) => ({
    recipes: s.recipes ?? [],
    searchResults: s.searchResults ?? [],
    manualSearchResults: s.manualSearchResults ?? [],
    isLoading: s.isLoading ?? false,
    isGenerating: s.isGenerating ?? false,
    isManualSearching: s.isManualSearching ?? false,
    searchQuery: s.searchQuery ?? '',
    favoriteRecipeIds: s.favoriteRecipeIds,
    generatingCuisine: s.generatingCuisine,
    isLoadingMore: s.isLoadingMore ?? false,
    nextCursor: s.nextCursor,
  })));
  const {
    recipes, searchResults, manualSearchResults,
    isLoading, isGenerating, isManualSearching,
    searchQuery, favoriteRecipeIds, generatingCuisine,
    isLoadingMore, nextCursor,
  } = recipeState;

  const fetchRecipes = useRecipeStore((s) => s.fetchRecipes);
  const loadMoreRecipes = useRecipeStore((s) => s.loadMoreRecipes);
  const searchRecipes = useRecipeStore((s) => s.searchRecipes);
  const manualSearchRecipes = useRecipeStore((s) => s.manualSearchRecipes);
  const generateAISuggestions = useRecipeStore((s) => s.generateAISuggestions);
  const generateRecipesWithFilters = useRecipeStore((s) => s.generateRecipesWithFilters);
  const generateRecipeFromQuery = useRecipeStore((s) => s.generateRecipeFromQuery);
  const clearSearch = useRecipeStore((s) => s.clearSearch);
  const clearManualSearch = useRecipeStore((s) => s.clearManualSearch);
  const setSearchQuery = useRecipeStore((s) => s.setSearchQuery);
  const toggleFavorite = useRecipeStore((s) => s.toggleFavorite);
  const isFavorite = useRecipeStore((s) => s.isFavorite);
  const fetchAllFavorites = useRecipeStore((s) => s.fetchAllFavorites);
  const setCurrentRecipe = useRecipeStore((s) => s.setCurrentRecipe);

  const inventoryItems = useInventoryStore((state) => state.items);
  const showFamilyItems = useFamilyStore((s) => s.showFamilyItems);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const fetchFamilyInventory = useFamilyStore((s) => s.fetchFamilyInventory);
  const toggleFamilyItems = useFamilyStore((s) => s.toggleFamilyItems);
  // Shared family toggle — lives in the header top-right (all tabs).
  const myGroups = useFamilyStore((s) => s.myGroups);
  const showFamilyCookingPlan = useFamilyStore((s) => s.showFamilyCookingPlan);
  const toggleFamilyCookingPlan = useFamilyStore((s) => s.toggleFamilyCookingPlan);
  const fetchFamilyCookingPlan = useFamilyStore((s) => s.fetchFamilyCookingPlan);
  const { selectedItems, clearSelection } = useSelectedItemsStore(useShallow((s) => ({ selectedItems: s.selectedItems, clearSelection: s.clearSelection })));
  const { getTranslatedName } = useProductTranslation([]);
  const userCurrency = useUserStore((s) => s.settings.currency);
  const userCurrencyCode = userCurrency?.code || 'USD';
  // Prices are a US base, so the country sets the price level; the currency only
  // decides which money it is quoted in.
  const userCountry = useUserStore((s) => s.settings.country);
  const userDefaultServings = useUserStore((s) => s.settings.defaultServings);
  const servingsOverrides = useServingsOverrideStore((s) => s.overrides);
  const isPremium = useUserStore((s) => s.isPremium);
  const planId = useSubscriptionStore((s) => s.planId);
  const isPaidUser = planId !== 'free';
  const canFavorite = canUseFeature(planId, 'recipes.favorite').allowed;
  const canPlanMeals = canUseFeature(planId, 'recipes.meal_plan').allowed;

  // Holo upgrade S9: the daily pick behind the Recipes guide card. "Show me"
  // opens today's cached pick; "Next" asks for a fresh one (spends one unit).
  const onDailyPickFailed = React.useCallback((reason: Extract<DailyPickResult, { ok: false }>['reason']) => {
    if (reason === 'locked') {
      (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes_widget', requiredPlan: 'premium' });
      return;
    }
    if (reason === 'consent') {
      (navigation as any).navigate('AIConsent');
      return;
    }
    holoAlert(t(`guide.daily_pick.${reason}`));
  }, [navigation, t]);
  const openDailyPick = React.useCallback((_card?: unknown, refresh = false): boolean => {
    void (async () => {
      const r = await fetchDailyPick(refresh);
      if (r.ok) {
        (navigation as any).navigate('RecipeDetail', { recipeId: `daily:${r.recipe.recipe_key}`, isCustomRecipe: true, customRecipeData: dailyRecipeToRecipe(r.recipe) });
        return;
      }
      onDailyPickFailed(r.reason);
    })();
    return true;
  }, [navigation, onDailyPickFailed]);
  // Get selected items from route params or store
  const rawRouteSelectedItems = route.params?.selectedItems;
  const routeSelectedItems = React.useMemo(() => rawRouteSelectedItems || [], [rawRouteSelectedItems]);
  const routeFilters = route.params?.filters;
  // Note: useExpiringItems is deprecated - now we pass expiring items directly as selectedItems
  
  // Determine which items to use for search - prioritize route params, then selected items
  const itemsToUse = React.useMemo(() => {
    if (routeSelectedItems.length > 0) {
      return routeSelectedItems;
    }
    return selectedItems?.map(i => i.name) || [];
  }, [routeSelectedItems, selectedItems]);
  
  // Initialize filters from route params if provided (from SelectedItemsBar)
  const [selectedFilters, setSelectedFilters] = React.useState<Record<Exclude<FilterGroup, 'budget'>, string | null>>({
    time: routeFilters?.time || null,
    mealType: routeFilters?.mealType || null,
    diet: routeFilters?.diet || null,
    cuisine: routeFilters?.cuisine || null,
    calories: routeFilters?.calories || null,
  });
  // Cuisines feature — a session-level, multi-select cuisine filter that is
  // separate from the single-cuisine chip in the filters panel. It is NOT
  // persisted across app restarts (plain component state, no store/AsyncStorage).
  const [cuisineFilter, setCuisineFilter] = React.useState<string[]>([]);
  const [cuisinePickerVisible, setCuisinePickerVisible] = React.useState(false);
  const hasCuisineFilter = cuisineFilter.length > 0;
  const [budgetLevel, setBudgetLevel] = React.useState<'low' | 'medium' | 'premium' | null>(routeFilters?.budgetLevel || null);
  // Kitchen tool filter (25 Nov 2026): oven, blender, air fryer… — searched across all recipes.
  const [equipment, setEquipment] = React.useState<string | null>((routeFilters as any)?.equipment || null);
  // 27 Nov 2026 (Mariia): a search the allergy gate emptied says so, instead of a blank "no results".
  const [allergyHidden, setAllergyHidden] = React.useState<{ count: number; allergens: string[] } | null>(null);
  const [servings, setServings] = React.useState<number | null>(routeFilters?.servings || null);

  /**
   * The servings a card shows, resolved in the same order the detail screen
   * uses: the per-recipe number the user saved there, then the servings
   * filter, then their default, then the recipe's own. The card skipped the
   * saved override, so one recipe read "2 servings" here and "1 serving" on
   * its detail screen.
   */
  const cardServings = React.useCallback(
    (recipe: { id?: string; servings?: number | null }): number =>
      (recipe.id ? servingsOverrides[recipe.id] : undefined) ??
      servings ??
      userDefaultServings ??
      recipe.servings ??
      4,
    [servingsOverrides, servings, userDefaultServings],
  );
  // Calories per 100 g of finished dish. Falls back to the per-serving figure,
  // with the matching label, when the batch weight is unknown — the number and
  // the unit it is quoted in never disagree.
  const kcalBadgeLabel = React.useCallback(
    (recipe: { calories?: number | null; servings?: number | null; total_weight_g?: number | null }): string => {
      const per100g = recipeKcalPer100g(recipe);
      return per100g != null
        ? `${per100g} ${t('recipeDetailScreen.units.kcalPer100g')}`
        : `${Math.round(Number(recipe.calories))} ${t('recipeDetailScreen.units.kcal')}`;
    },
    [t],
  );
  // Protein on the same basis as the calorie badge beside it, rather than per
  // serving next to a per-100 g calorie figure.
  const proteinBadgeLabel = React.useCallback(
    (recipe: { protein?: number | null; calories?: number | null; servings?: number | null; total_weight_g?: number | null }): string | null => {
      const gShort = t('recipeDetailScreen.units.gShort');
      const name = t('recipeDetailScreen.nutritionLabels.protein');
      const per100g = recipeNutritionPer100g(recipe);
      if (per100g != null) {
        const grams = Math.round(per100g.protein);
        return grams > 0 ? `${grams}${gShort} ${name}/100${gShort}` : null;
      }
      const grams = Math.round(Number(recipe.protein));
      return Number.isFinite(grams) && grams > 0 ? `${grams}${gShort} ${name}` : null;
    },
    [t],
  );
  // Price on the same basis as the badges beside it, and adjusted to the user's
  // country. The card used to show the raw per-serving figure while the detail
  // screen showed the price of a 250 g plate, so opening a recipe changed its
  // price. Both now read the same helper.
  const costBadgeLabel = React.useCallback(
    (recipe: { calories?: number | null; servings?: number | null; total_weight_g?: number | null; costPerServing?: number | null; cost_per_serving?: number | null }): string | null => {
      const stored = Number(recipe.costPerServing ?? recipe.cost_per_serving) || 0;
      const display = recipeDisplayCost(recipe, stored, userCountry);
      if (display == null) return null;
      const price = convertAndFormat(display.amountUSD, userCurrencyCode);
      if (!display.isPortionBasis) return price;
      // Non-breaking space so "250 g" wraps as one word.
      return `${price}/${PORTION_GRAMS}\u00A0${t('recipeDetailScreen.units.gShort')}`;
    },
    [userCountry, userCurrencyCode, t],
  );
  const [excludeIngredients, setExcludeIngredients] = React.useState<string>(routeFilters?.excludeIngredients || '');
  const [showFilters, setShowFilters] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<'all' | 'favorites' | 'mealPlan' | 'yours'>('all');
  // 26 Nov 2026 (Mariia): "my recipes I want to see on the recipe page": Yours, for everyone.
  const customRecipes = useRecipeStore((s) => s.customRecipes);
  const fetchCustomRecipes = useRecipeStore((s) => s.fetchCustomRecipes);
  // Yours is a small library of its own: by source here, by meal and kcal through the filters.
  const [yoursSource, setYoursSource] = React.useState<RecipeSource | null>(null);
  const yoursSources = React.useMemo(() => sourceCounts(customRecipes as any[]), [customRecipes]);
  // Yours filters (27 Nov 2026, Mariia): where it came from, meal, kcal, cuisine and order.
  const [yoursPanel, setYoursPanel] = React.useState(false);
  const [yoursMeal, setYoursMeal] = React.useState<string | null>(null);
  const [yoursKcal, setYoursKcal] = React.useState<number | null>(null);
  const [yoursCuisine, setYoursCuisine] = React.useState<string | null>(null);
  const [yoursSort, setYoursSort] = React.useState<'new' | 'kcal' | 'time'>('new');
  const yoursCuisines = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of customRecipes as any[]) {
      const c = String(r.cuisine || '').trim();
      if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c.charAt(0).toUpperCase() + c.slice(1));
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [customRecipes]);
  const yoursActive = (yoursMeal ? 1 : 0) + (yoursKcal ? 1 : 0) + (yoursCuisine ? 1 : 0) + (yoursSort !== 'new' ? 1 : 0);
  React.useEffect(() => {
    if (activeTab === 'yours') void fetchCustomRecipes().catch(() => undefined);
  }, [activeTab, fetchCustomRecipes]);
  // The Home Meal plan widget opens this page on its plan (10 Oct); the param is
  // cleared at once because tab params persist across tab switches.
  const routeTab = route.params?.tab;
  // Set when the widget asks for the plan; the plan section scrolls into view
  // as soon as it has laid out, so the page opens on the plan, not its top.
  const scrollToPlanPending = useRef(false);
  React.useEffect(() => {
    if (routeTab !== 'mealPlan') return;
    scrollToPlanPending.current = true;
    setActiveTab('mealPlan');
    navigation.setParams({ tab: undefined } as any);
  }, [routeTab, navigation]);
  const onPlanSectionLayout = useCallback((e: { nativeEvent: { layout: { y: number } } }) => {
    if (!scrollToPlanPending.current) return;
    scrollToPlanPending.current = false;
    const y = e.nativeEvent.layout.y;
    requestAnimationFrame(() => {
      scrollHostRef.current?.scrollTo?.({ y: Math.max(0, LIST_HEADER_TOP + y - spacing.md), animated: false });
    });
  }, []);
  const [fetchedFavoriteRecipes, setFetchedFavoriteRecipes] = React.useState<Recipe[]>([]);
  const [planModalRecipe, setPlanModalRecipe] = React.useState<Recipe | null>(null);
  const plannedRecipes = useCookingPlanStore((s) => s.plannedRecipes);
  const plannedRecipeCount = plannedRecipes.length;
  const plannedRecipeIds = React.useMemo(
    () => new Set(plannedRecipes.map((p) => p.recipeId)),
    [plannedRecipes]
  );
  const authUserId = useAuthStore((s) => s.user?.id);
  // Reconcile the locally cached plan with the signed-in account so the
  // Plan tab badge never shows a previous account's recipes (fetchPlan drops
  // the cache when the owner differs, then loads this user's own entries).
  React.useEffect(() => {
    if (authUserId) {
      useCookingPlanStore.getState().fetchPlan();
    }
  }, [authUserId]);
  const isFetchingFavoriteDetails = React.useRef(false);
  const scrollY = useRef(new Animated.Value(0)).current;
  const filterAnimation = useRef(new Animated.Value(0)).current;
  // Tap the active bottom-tab icon again to scroll back to top
  const scrollViewRef = useRef<any>(null);
  // The list's own ScrollView: the tour measures inside it, and `scrollTo` lives on it.
  const scrollHostRef = useRef<any>(null);
  useScrollToTop(scrollViewRef);
  const { scrollRef, scrollProps } = useScrollArrows<any>();
  
  // Pagination state
  const [displayedRecipeCount, setDisplayedRecipeCount] = React.useState(20);
  const RECIPES_PER_PAGE = 20;
  
  const hasActiveFilters = React.useMemo(() => {
    return Object.values(selectedFilters).some((filter) => filter !== null) || 
      budgetLevel !== null ||
      equipment !== null ||
      servings !== null ||
      excludeIngredients.trim() !== '';
  }, [selectedFilters, budgetLevel, equipment, servings, excludeIngredients]);
  
  const activeFilterCount = React.useMemo(() => {
    return [
      selectedFilters.time,
      selectedFilters.mealType,
      selectedFilters.diet,
      selectedFilters.cuisine,
      selectedFilters.calories,
      budgetLevel,
      equipment,
      servings,
      excludeIngredients.trim() || null,
    ].filter(Boolean).length;
  }, [selectedFilters, budgetLevel, equipment, servings, excludeIngredients]);
  
  // Get displayed recipes - prioritize manual search results - moved before use
  const displayedRecipes = React.useMemo(() => {
    let result: Recipe[];
    let source: string;
    // If we have manual search results (from filter search or text search), show them
    if (manualSearchResults.length > 0) {
      result = manualSearchResults;
      source = 'manualSearchResults';
    } else if (searchQuery.trim().length > 0 && searchResults.length > 0) {
      // If we have a search query, show search results
      result = searchResults;
      source = 'searchResults';
    } else {
      // Otherwise show all recipes
      result = recipes;
      source = 'recipes';
    }
    return result;
  }, [searchQuery, manualSearchResults, searchResults, recipes]);

  // Search/manual-search lists are short and replace the browse list, so the
  // library still has recipes to hand out even once the cursor has run out.
  const isShowingSearchList = manualSearchResults.length > 0 ||
    (searchQuery.trim().length > 0 && searchResults.length > 0);

  // Distinct cuisines present in the loaded recipe data (derived, never
  // hardcoded), used to populate the Cuisines picker. Built from every recipe
  // we currently hold so the picker reflects what's actually available.
  const availableCuisines = React.useMemo(() => {
    const all = [...recipes, ...searchResults, ...manualSearchResults];
    const seen = new Set<string>();
    const deduped: Recipe[] = [];
    for (const r of all) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        deduped.push(r);
      }
    }
    return deriveAvailableCuisines(deduped);
  }, [recipes, searchResults, manualSearchResults]);

  const clearCuisineFilter = useCallback(() => {
    setCuisineFilter([]);
    setDisplayedRecipeCount(20);
    // Restore the normal recipe list (drop the cuisine-scoped fetch results).
    useRecipeStore.setState({
      manualSearchResults: [],
      searchResults: [],
      searchQuery: '',
    });
  }, []);

  // Apply the Cuisines picker selection. Unlike a pure in-memory filter (which
  // could show only the handful of loaded recipes for a cuisine), we pull EVERY
  // recipe of the chosen cuisines straight from the library so the list is
  // complete. Results go into manualSearchResults, which the pipeline shows and
  // the existing ingredient-match ranking + diversity pass then orders.
  const handleApplyCuisines = useCallback(async (keys: string[]) => {
    setCuisineFilter(keys);
    setDisplayedRecipeCount(20);
    setCuisinePickerVisible(false);

    if (!keys || keys.length === 0) {
      useRecipeStore.setState({
        manualSearchResults: [],
        searchResults: [],
        searchQuery: '',
      });
      return;
    }

    // Keep the Holo loading overlay up for the same minimum as a normal recipe
    // search so it plays the full animation instead of flashing for ~1s when the
    // library fetch returns quickly.
    const cuisineStartTime = Date.now();
    const MIN_DISPLAY_MS = 5000;

    try {
      useRecipeStore.setState({
        isLoading: true,
        isGenerating: true,
        generatingCuisine: keys[0],
        manualSearchResults: [],
        searchResults: [],
        searchQuery: '',
      });

      // One library stream per cuisine; "Discover more" follows each to its end.
      // A failed cuisine is skipped and retried on the next page.
      const page = await fetchSearchPage({
        kind: 'library',
        streams: keys.map((key) => ({ params: { cuisine: key.replace(/_/g, ' '), tier: 'all', limit: 100 }, cursor: null })),
      });

      const elapsed = Date.now() - cuisineStartTime;
      if (elapsed < MIN_DISPLAY_MS) {
        await new Promise((r) => setTimeout(r, MIN_DISPLAY_MS - elapsed));
      }

      useRecipeStore.getState().setSearchList(page.recipes, page.next);
      useRecipeStore.setState({
        isLoading: false,
        isGenerating: false,
        generatingCuisine: null,
      });
    } catch {
      const elapsed = Date.now() - cuisineStartTime;
      if (elapsed < MIN_DISPLAY_MS) {
        await new Promise((r) => setTimeout(r, MIN_DISPLAY_MS - elapsed));
      }
      useRecipeStore.setState({
        isLoading: false,
        isGenerating: false,
        generatingCuisine: null,
      });
    }
  }, []);
  
  // Get favorite recipes (deduplicated by id), including separately fetched favorites
  const favoriteRecipes = React.useMemo(() => {
    const allRecipes = [...recipes, ...searchResults, ...manualSearchResults, ...fetchedFavoriteRecipes];
    const seen = new Set<string>();
    return allRecipes.filter((recipe) => {
      if (seen.has(recipe.id) || !favoriteRecipeIds.has(recipe.id)) return false;
      seen.add(recipe.id);
      return true;
    });
  }, [recipes, searchResults, manualSearchResults, fetchedFavoriteRecipes, favoriteRecipeIds]);

  // When family mode is on, a member's products count as available too, so the
  // "available" badge on the main recipes page reflects family-shared products.
  const availableProductNames = React.useMemo(
    () =>
      mergeFamilyAwareInventory(inventoryItems, familyItems, showFamilyItems).map(
        (item) => item.name,
      ),
    [inventoryItems, showFamilyItems, familyItems],
  );

  // Keep family members' products fresh so availability can reflect them when
  // family mode is on (own inventory comes from the inventory store).
  React.useEffect(() => {
    if (showFamilyItems) {
      fetchFamilyInventory();
    }
  }, [showFamilyItems, fetchFamilyInventory]);

  // Must stay identical to the "In your kitchen" split on the recipe detail
  // screen: same de-duplication of the ingredient list, same matcher. Otherwise
  // the badge promises ingredients the detail screen then reports as missing.
  // Holo upgrade S10: the "2 swaps" chip. Rules load once per hour for Standard+;
  // the count is a client estimate, the sheet asks the server with the guardrails.
  const [swapRules, setSwapRules] = React.useState<SwapRule[]>([]);
  React.useEffect(() => {
    if (planId === 'free') return;
    let cancelled = false;
    void fetchSwapRules().then((rules) => {
      if (!cancelled) setSwapRules(rules);
    });
    return () => {
      cancelled = true;
    };
  }, [planId]);
  const countSwaps = React.useCallback((recipe: Recipe) => {
    if (!swapRules.length || !recipe.ingredients || !Array.isArray(recipe.ingredients)) return 0;
    const missing = mergeRecipeIngredients(
      recipe.ingredients.map((ing: any) => ({ name: typeof ing === 'string' ? ing : ing?.name || String(ing) }))
    )
      .map((ing) => ing.name)
      .filter((name) => !availableProductNames.some((inv) => isSameOrVariantProduct(inv, name)));
    return missing.length === 0 ? 0 : countTableSwaps(missing, availableProductNames, swapRules);
  }, [swapRules, availableProductNames]);

  const countAvailableIngredients = React.useCallback((recipe: Recipe) => {
    if (!recipe.ingredients || !Array.isArray(recipe.ingredients)) return 0;
    const merged = mergeRecipeIngredients(
      recipe.ingredients.map((ing: any) => ({
        name: typeof ing === 'string' ? ing : ing?.name || String(ing),
      }))
    );
    let count = 0;
    for (const ing of merged) {
      if (availableProductNames.some((name) => isSameOrVariantProduct(name, ing.name))) {
        count++;
      }
    }
    return count;
  }, [availableProductNames]);

  // Holo upgrade S17 (recipes_v2): the entry cards narrow the list to recipes
  // the fridge covers completely, or to dinners under a kcal bound. Plain
  // component state; the v1 filters above are untouched.
  const recipesV2 = isFeatureEnabled('recipes_v2');
  const [v2Filter, setV2Filter] = React.useState<null | { kind: 'cookable' } | { kind: 'kcal'; max: number }>(null);
  // Under recipes_v2 the full library (search, filters, tabs, list) folds away
  // behind one row; entry cards and a filter open it.
  const [libraryOpen, setLibraryOpen] = React.useState(false);
  // 8B: "See all" on the For-you rail opens the fold and scrolls to it.
  const libraryToggleY = useRef(0);
  // 18 Nov 2026 (Mariia): search, filters and the chips open the library in
  // place; only "See all" still scrolls down to it.
  const openLibraryFold = useCallback((scroll: boolean = true) => {
    setLibraryOpen(true);
    if (!scroll) return;
    requestAnimationFrame(() => {
      scrollHostRef.current?.scrollTo?.({ y: Math.max(0, LIST_HEADER_TOP + libraryToggleY.current - spacing.md), animated: true });
    });
  }, []);
  const showLibrary = !recipesV2 || libraryOpen || v2Filter != null || activeTab !== 'all' || routeSelectedItems.length > 0 || !!routeFilters;
  useTourRecheck('recipes', `${showLibrary}-${activeTab}`);
  // The "from your fridge" rows live in manualSearchResults while that filter
  // is on. Dropping them goes with turning the filter off, whichever way it is
  // turned off; otherwise the library kept showing only those rows after the
  // fold was closed and opened again.
  const fridgeListLoaded = useRef(false);
  const clearFridgeRows = React.useCallback(() => {
    if (!fridgeListLoaded.current) return;
    fridgeListLoaded.current = false;
    useRecipeStore.setState({ manualSearchResults: [], searchResults: [], searchQuery: '' });
  }, []);
  // Re-tapping the Recipes tab folds the library away again — the same reset
  // as tapping the library row while it is open. useScrollToTop does the scroll.
  useTabRetap(() => {
    if (!recipesV2 || !showLibrary) return;
    setLibraryOpen(false);
    setV2Filter(null);
    clearFridgeRows();
    setActiveTab('all');
  });
  // Same engine as the recipe page's "In Fridge" / "To Get" (8 Oct), so the
  // entry-card count, this filter and the page agree on what is cookable.
  const isCookable = React.useCallback(
    (recipe: Recipe): boolean => isFromFridge(fridgeMatch(ingredientNamesOf(recipe.ingredients), availableProductNames)),
    [availableProductNames]
  );
  // "N recipes from your fridge" is one rule with the cards' ✓: the phone's
  // `fridgeMatch` against the same fridge names. It counts the server's fridge
  // pool (every fitting candidate, re-scored here) once that has arrived; until
  // then, or when it failed, the library rows the filter would list.
  const primaryGoal = usePrimaryGoal();
  const secondaryGoals = useDietGoalsStore((s) => s.secondary);
  const fridgeGoals = React.useMemo(() => allGoals(primaryGoal, secondaryGoals).filter((g) => g !== 'balanced'), [primaryGoal, secondaryGoals]);
  const signedInForFridge = useAuthStore((s) => !!s.session?.access_token);
  const fridgeCookable = useFridgeCookable(recipesV2 && signedInForFridge, fridgeGoals, availableProductNames);
  const poolReady = fridgeCookable.status === 'ready';
  const loadedCookableCount = React.useMemo(
    () => (recipesV2 && !poolReady ? displayedRecipes.filter(isCookable).length : 0),
    [recipesV2, poolReady, displayedRecipes, isCookable]
  );
  const cookableCount = !recipesV2 ? 0 : poolReady ? fridgeCookable.items.length : loadedCookableCount;
  // Tapping the card lists those recipes: their full rows are fetched by id
  // into manualSearchResults (the list the pipeline shows), and cleared again
  // when the filter is turned off.
  const fridgeListInFlight = useRef(false);
  const [fridgeListLoading, setFridgeListLoading] = React.useState(false);
  const loadFridgeList = React.useCallback(async (ids: string[], all = false) => {
    if (fridgeListInFlight.current) return;
    fridgeListInFlight.current = true;
    setFridgeListLoading(true);
    try {
      // `all`: a filter (oven, blender, time…) narrows on the phone, so every fridge recipe is
      // loaded first; otherwise a filter only saw the first 50 (26 Nov 2026, Mariia: "0 by filters").
      const first = all ? ids : ids.slice(0, 50);
      const rest = all ? [] : ids.slice(50);
      const token = useAuthStore.getState().session?.access_token;
      const lang = useLanguageStore.getState().language;
      const rows: any[] = [];
      for (let i = 0; i < first.length; i += 50) rows.push(...(await getRecipesByIds(first.slice(i, i + 50), token, lang)));
      const byId = new Map(rows.map((r) => [String((r as any).id), r]));
      const ordered = first.map((id) => byId.get(id)).filter(Boolean).map((r) => normalizeRecipe(r as any)).filter((r): r is Recipe => !!r && !!r.id);
      fridgeListLoaded.current = true;
      useRecipeStore.getState().setSearchList(ordered, rest.length > 0 ? { kind: 'ids', ids: rest } : null);
      useRecipeStore.setState({ searchResults: [], searchQuery: '' });
      setDisplayedRecipeCount(20);
    } catch (err) {
      if (__DEV__) console.warn('[RecipesScreen] fridge list failed', err);
    } finally {
      fridgeListInFlight.current = false;
      setFridgeListLoading(false);
    }
  }, []);
  const setFridgeFilter = React.useCallback((on: boolean) => {
    if (!on) {
      setV2Filter((f) => (f?.kind === 'cookable' ? null : f));
      clearFridgeRows();
      return;
    }
    // The effect below fetches the rows; it also covers a tap that lands
    // before the fridge pool has arrived.
    setV2Filter({ kind: 'cookable' });
    setActiveTab('all');
  }, [clearFridgeRows]);
  // I-board "Offline" (17 Nov): when the kitchen server cannot be reached, the
  // page says so calmly and offers Try again; the fridge and list keep working.
  const [offline, setOffline] = React.useState(false);
  const recheckOnline = useCallback(async () => {
    try {
      const { apiClient } = require('@/services/api');
      setOffline(!(await apiClient.checkHealth()));
    } catch {
      setOffline(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void recheckOnline();
    }, [recheckOnline]),
  );
  // Polish mockups G, M1, M2 (17 Nov 2026): one row of chips over the page.
  const [section, setSection] = React.useState<'you' | 'fridge' | 'chef' | 'quick'>('you');
  const pickSection = useCallback(
    (k: 'you' | 'fridge' | 'chef' | 'quick') => {
      setSection(k);
      setFridgeFilter(k === 'fridge');
      setSelectedFilters((prev) => ({ ...prev, time: k === 'quick' ? '30' : prev.time === '30' ? null : prev.time }));
      if (k === 'fridge' || k === 'quick') openLibraryFold(false);
    },
    [setFridgeFilter, openLibraryFold],
  );
  // Home's "What do I cook now?" (14 Dec 2026) opens the page on "From your fridge";
  // the param is cleared at once because tab params persist across tab switches.
  const routeSection = route.params?.section;
  React.useEffect(() => {
    if (routeSection !== 'fridge' && routeSection !== 'quick') return;
    pickSection(routeSection);
    navigation.setParams({ section: undefined } as any);
  }, [routeSection, pickSection, navigation]);
  // 18 Nov 2026 (Mariia: "searching not working"): while a query is typed the
  // results come straight under the field; the For you / fridge / Chef's Table
  // content steps aside so they are not buried below it.
  const searching = searchQuery.trim().length > 0;
  const searchInputRef = useRef<any>(null);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const openSearch = useCallback(() => {
    setSearchOpen(true);
    openLibraryFold(false);
    setTimeout(() => searchInputRef.current?.focus?.(), 350);
  }, [openLibraryFold]);
  const openFilters = useCallback(() => {
    openLibraryFold(false);
    if (!showFilters) toggleFiltersVisibility();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLibraryFold, showFilters]);
  // While the fridge filter is on and its rows are not loaded, fetch them as
  // soon as the pool has ids. Before, a tap before the pool was ready did
  // nothing until the user cleared and tapped again (13 Oct, Mariia: "not
  // auto loading recipes").
  const fridgeIdsKey = fridgeCookable.items.map((i) => i.id).join(',');
  useEffect(() => {
    if (v2Filter?.kind !== 'cookable' || fridgeListLoaded.current || !fridgeIdsKey) return;
    void loadFridgeList(fridgeIdsKey.split(','));
  }, [v2Filter?.kind, fridgeIdsKey, loadFridgeList]);
  const kcalRemainingToday = useKcalStore((s) => s.today?.remaining ?? null);
  const dinnerKcal = dinnerKcalBound(kcalRemainingToday);
  const fridgeHeadNames = React.useMemo(() => {
    const { head, more } = fridgeNames(inventoryItems.filter((i: any) => !NOT_FOOD.has(i.category)).map((i: any) => getTranslatedName(i.name)));
    const names = ingredientList(head);
    return head.length === 0 ? t('recipesV2.entry.no_items') : more > 0 ? t('recipesV2.entry.names_more', { names, count: more }) : names;
  }, [inventoryItems, getTranslatedName, t]);

  // Filter recipes based on selected filters - moved before use in useEffect
  const filteredRecipes = React.useMemo(() => {
    const recipesToFilter =
      activeTab === 'favorites'
        ? favoriteRecipes
        : activeTab === 'yours'
          ? (customRecipes as Recipe[])
              .filter((r) => !yoursSource || recipeSourceOf(r as any) === yoursSource)
              .filter((r: any) => !yoursMeal || String(r.meal_type || '').toLowerCase().includes(yoursMeal))
              .filter((r: any) => !yoursKcal || (Number(r.calories) > 0 && Number(r.calories) <= yoursKcal))
              .filter((r: any) => !yoursCuisine || String(r.cuisine || '').trim().toLowerCase() === yoursCuisine)
              .sort((a: any, b: any) =>
                yoursSort === 'kcal' ? (Number(a.calories) || 1e9) - (Number(b.calories) || 1e9)
                : yoursSort === 'time' ? ((Number(a.prepTime ?? a.prep_time) || 0) + (Number(a.cookTime ?? a.cook_time) || 0) || 1e9) - ((Number(b.prepTime ?? b.prep_time) || 0) + (Number(b.cookTime ?? b.cook_time) || 0) || 1e9)
                : String(b.created_at || '').localeCompare(String(a.created_at || '')))
          : displayedRecipes;
    
    // Parse excluded ingredients once
    const excludedIngredients = excludeIngredients
      .split(',')
      .map(ing => ing.trim().toLowerCase())
      .filter(ing => ing.length > 0);
    
    const filtered = recipesToFilter.filter((recipe) => {
      if (selectedFilters.time) {
        // Match on cooking time alone, the same number the card's badge shows.
        // Including prep put every recipe above 15 minutes, so that bucket
        // could never return a result.
        const cookTime = recipe.cookTime || recipe.cook_time || 0;
        const timeLimit = parseInt(selectedFilters.time, 10);
        if (cookTime > timeLimit) return false;
      }
      // Filter by budget level (skip recipes with unknown cost rather than excluding them)
      if (budgetLevel) {
        const cost = recipe.costPerServing || recipe.cost_per_serving || 0;
        if (cost > 0) {
          if (budgetLevel === 'low' && cost > 3) return false;
          if (budgetLevel === 'medium' && (cost < 3 || cost > 7)) return false;
          if (budgetLevel === 'premium' && cost < 7) return false;
        }
      }
      if (equipment) {
        const tools = (recipe as any).equipment;
        if (Array.isArray(tools) && !tools.includes(equipment)) return false;
      }
      if (servings !== null) {
        const recipeServings = recipe.servings || 4;
        if (servings >= 5) {
          if (recipeServings < servings) return false;
        } else {
          if (Math.abs(recipeServings - servings) > 1) return false;
        }
      }
      if (selectedFilters.mealType) {
        const recipeMeal = (recipe.meal_type || '').toLowerCase().trim();
        if (recipeMeal !== selectedFilters.mealType && !recipeMeal.includes(selectedFilters.mealType)) return false;
      }
      // The base labels five diets; the server decides the others (keto, paleo,
      // …) from the ingredient list, so only a labelled diet is re-checked here.
      // A vegan recipe satisfies a vegetarian.
      if (selectedFilters.diet && LABELLED_DIETS.has(selectedFilters.diet)) {
        const recipeDiet = (recipe.diet_type || '').toLowerCase().replace(/[-\s]+/g, '_').trim();
        const wanted = selectedFilters.diet === 'vegetarian' ? ['vegetarian', 'vegan'] : [selectedFilters.diet];
        if (!wanted.some((d) => recipeDiet === d || recipeDiet.includes(d))) return false;
      }
      if (selectedFilters.cuisine) {
        const recipeCuisine = (recipe.cuisine || '').toLowerCase().replace(/[\s-]+/g, '_').trim();
        if (recipeCuisine !== selectedFilters.cuisine && !recipeCuisine.includes(selectedFilters.cuisine)) return false;
      }
      // Filter by calories per 100g (skip recipes with unknown calorie data).
      // Derived rather than read from calories_per_100g, which is stored as one
      // serving's calories over the whole batch weight and so reads low by a
      // factor of `servings`.
      if (selectedFilters.calories) {
        const calPer100g = recipeKcalPer100g(recipe) ?? 0;
        if (calPer100g > 0) {
          if (selectedFilters.calories === '300+') {
            if (calPer100g <= 300) return false;
          } else {
            const calorieLimit = parseInt(selectedFilters.calories, 10);
            if (calPer100g > calorieLimit) return false;
          }
        }
      }
      
      if (excludedIngredients.length > 0 && recipe.ingredients && Array.isArray(recipe.ingredients)) {
        const recipeIngredientNames = recipe.ingredients.map(ing => 
          (typeof ing === 'string' ? ing : ing.name || '').toLowerCase()
        );
        
        for (const excluded of excludedIngredients) {
          if (excluded.length < 2) continue;
          const exWords = excluded.split(/\s+/).filter(w => w.length >= 2);
          for (const recipeIng of recipeIngredientNames) {
            if (recipeIng.length < 2) continue;
            if (recipeIng.includes(excluded)) return false;
            const ingWords = recipeIng.split(/\s+/).filter(w => w.length >= 2);
            if (exWords.some(ew => ingWords.some(iw => iw === ew || (ew.length >= 4 && iw.includes(ew))))) return false;
          }
        }
      }
      
      return true;
    });

    // S17 entry-card filters (recipes_v2 only; `v2Filter` is always null otherwise).
    const narrowed = !v2Filter
      ? filtered
      : v2Filter.kind === 'cookable'
        ? filtered.filter(isCookable)
        : filtered.filter((recipe) => {
            const kcal = Number(recipe.calories) || 0;
            const mt = (recipe.meal_type || '').toLowerCase();
            return kcal > 0 && kcal <= v2Filter.max && (!mt || mt.includes('dinner') || mt.includes('main'));
          });

    // Cuisines feature: narrow to the selected cuisines (AND with everything
    // above). Applied here, BEFORE ranking, so the existing ingredient-match
    // sort + diversity pass downstream still fully governs ordering.
    return filterRecipesByCuisines(narrowed, cuisineFilter);
  }, [displayedRecipes, favoriteRecipes, customRecipes, yoursSource, yoursMeal, yoursKcal, yoursCuisine, yoursSort, activeTab, selectedFilters, budgetLevel, equipment, servings, excludeIngredients, cuisineFilter, countAvailableIngredients, v2Filter, isCookable]);

  const ingredientCountCache = useMemo(() => {
    const cache = new Map<string, number>();
    for (const r of filteredRecipes) {
      cache.set(r.id, countAvailableIngredients(r));
    }
    return cache;
  }, [filteredRecipes, countAvailableIngredients]);

  const sortedFilteredRecipes = useMemo(() => {
    // PRIMARY ranking: how many of the recipe's ingredients the user already
    // has (match count), then quality score as a tiebreak.
    const ranked = [...filteredRecipes].sort((a, b) => {
      const aCount = ingredientCountCache.get(a.id) || 0;
      const bCount = ingredientCountCache.get(b.id) || 0;
      if (bCount !== aCount) return bCount - aCount;
      return (b.quality_score || 0) - (a.quality_score || 0);
    });
    // Diversity pass: break up runs of near-identical recipes (e.g. tuna, tuna,
    // tuna) while keeping match ranking as the main principle. Deterministic per
    // inventory/filter state, so the order doesn't jump on re-render.
    return diversifyRecipeOrder(
      ranked,
      buildRecipeSignature,
      (recipe) => ingredientCountCache.get(recipe.id) || 0,
    );
  }, [filteredRecipes, ingredientCountCache]);
  
  // Identifies the list on screen. "Discover more" pins what is shown under
  // this key; any other list (new search, filter, tab) starts unpinned.
  const listKey = [
    activeTab,
    manualSearchResults.length > 0 ? 'manual' : searchQuery.trim().length > 0 && searchResults.length > 0 ? 'search' : 'browse',
    searchQuery.trim(),
    JSON.stringify(selectedFilters),
    budgetLevel ?? '',
    servings ?? '',
    excludeIngredients.trim(),
    cuisineFilter.join(','),
    v2Filter ? JSON.stringify(v2Filter) : '',
  ].join('|');
  const shownRecipeIds = useRef<{ key: string; ids: string[] }>({ key: '', ids: [] });

  const paginatedRecipes = React.useMemo(() => {
    const pinned = shownRecipeIds.current.key === listKey && displayedRecipeCount > RECIPES_PER_PAGE
      ? shownRecipeIds.current.ids
      : [];
    return keepShownOrder(sortedFilteredRecipes, pinned, displayedRecipeCount);
  }, [sortedFilteredRecipes, displayedRecipeCount, listKey]);
  
  // Warm the image cache for the screenful after the cards in view, so scrolling on finds them loaded.
  const prefetchedImageUrls = useRef<Set<string>>(new Set());
  const [prefetchFrom, setPrefetchFrom] = React.useState(FIRST_CARDS);
  useEffect(() => setPrefetchFrom(FIRST_CARDS), [listKey]);
  const onViewableRecipes = useRef(({ viewableItems }: { viewableItems: { index: number | null }[] }) => {
    const last = viewableItems.reduce((max, v) => Math.max(max, v.index ?? -1), -1);
    if (last >= 0) setPrefetchFrom((from) => Math.max(from, last + 1));
  }).current;
  useEffect(() => {
    const sourceUrls = nextScreenful(paginatedRecipes, prefetchFrom, prefetchedImageUrls.current);
    if (sourceUrls.length === 0) return;
    sourceUrls.forEach(u => prefetchedImageUrls.current.add(u));
    // Prefetch the same downsized thumbnail variant the cards render, so opening
    // the list warms the exact bytes shown (faster first paint on Android).
    const urls = sourceUrls.map(u => getThumbnailImageUrl(u));
    Image.prefetch(urls, { cachePolicy: 'memory-disk' }).catch(() => {});
  }, [paginatedRecipes, prefetchFrom]);

  // Fridge coverage per card, once per page or fridge change rather than per render.
  const [fridgeLens, setFridgeLens] = React.useState<'home' | 'buy'>('home');
  const fridgeMissing = React.useCallback(
    (r: Recipe) => {
      const m = fridgeMatch(ingredientNamesOf(r.ingredients), availableProductNames);
      return m.total > 0 ? m.total - m.matched : null;
    },
    [availableProductNames],
  );
  const fridgeLensCounts = React.useMemo(() => {
    let home = 0;
    let buy = 0;
    for (const r of sortedFilteredRecipes) {
      const miss = fridgeMissing(r);
      if (miss === 0) home++;
      else if (miss != null) buy++;
    }
    return { home, buy };
  }, [sortedFilteredRecipes, fridgeMissing]);
  // Nothing fully at home yet: open on "1 or 2 to buy" rather than an empty grid.
  useEffect(() => {
    if (section === 'fridge' && fridgeLens === 'home' && fridgeLensCounts.home === 0 && fridgeLensCounts.buy > 0) setFridgeLens('buy');
  }, [section, fridgeLens, fridgeLensCounts.home, fridgeLensCounts.buy]);
  const gridData = React.useMemo(() => {
    if (section !== 'fridge' || activeTab !== 'all' || searching) return paginatedRecipes;
    // Filter the whole list, then page: filtering only the loaded page showed
    // "All at home · 1" over an empty grid (18 Nov 2026).
    return sortedFilteredRecipes
      .filter((r) => {
        const miss = fridgeMissing(r);
        return fridgeLens === 'home' ? miss === 0 : miss != null && miss > 0;
      })
      .slice(0, displayedRecipeCount);
  }, [section, activeTab, searching, paginatedRecipes, sortedFilteredRecipes, displayedRecipeCount, fridgeLens, fridgeMissing]);
  const fridgeMatchById = React.useMemo(() => {
    const byId = new Map<string, ReturnType<typeof fridgeMatch>>();
    for (const recipe of paginatedRecipes) {
      byId.set(recipe.id, fridgeMatch(ingredientNamesOf(recipe.ingredients), availableProductNames));
    }
    return byId;
  }, [paginatedRecipes, availableProductNames]);

  // Library cards are memoized, so each recipe keeps the same handlers across
  // renders; the handlers read the screen's current state when pressed.
  const cardActions = useRef({
    open: (_recipe: Recipe) => {},
    favorite: (_recipe: Recipe) => {},
    plan: (_recipe: Recipe) => {},
  });
  const cardHandlers = useRef(new WeakMap<Recipe, { onPress: () => void; onFavorite: () => void; onPlan: () => void }>());
  const cardHandlersFor = (recipe: Recipe) => {
    let handlers = cardHandlers.current.get(recipe);
    if (!handlers) {
      handlers = {
        onPress: () => cardActions.current.open(recipe),
        onFavorite: () => cardActions.current.favorite(recipe),
        onPlan: () => cardActions.current.plan(recipe),
      };
      cardHandlers.current.set(recipe, handlers);
    }
    return handlers;
  };

  // The server-side part of the filters on the browse list (same mapping as
  // the filter search), so "Discover more" can pull every match from the library.
  const browseFilters = React.useMemo<RecipeLibrarySearchParams | null>(() => {
    const params: RecipeLibrarySearchParams = { tier: 'all', limit: 100 };
    if (selectedFilters.cuisine) params.cuisine = selectedFilters.cuisine.replace(/_/g, ' ');
    if (selectedFilters.mealType) params.meal_type = selectedFilters.mealType;
    if (selectedFilters.diet) params.diet_type = selectedFilters.diet.replace(/_/g, '-');
    if (servings !== null) {
      if (servings >= 5) {
        params.servings_min = servings;
      } else {
        params.servings_min = Math.max(1, servings - 1);
        params.servings_max = servings + 1;
      }
    }
    return params.cuisine || params.meal_type || params.diet_type || params.servings_min != null ? params : null;
  }, [selectedFilters.cuisine, selectedFilters.mealType, selectedFilters.diet, servings]);

  const searchHasMore = useRecipeStore((s) =>
    s.manualSearchResults.length > 0 && s.searchMore?.list === s.manualSearchResults && !!s.searchMore.next);
  const filteredBrowseMore = useRecipeStore((s) => s.filteredBrowseMore);
  const browseHasMore = browseFilters
    ? filteredBrowseMore?.key !== filteredBrowseKey(browseFilters) || !!filteredBrowseMore?.next
    : !!nextCursor;

  const hasMoreRecipes = activeTab === 'favorites' || activeTab === 'yours'
    ? sortedFilteredRecipes.length > displayedRecipeCount
    : sortedFilteredRecipes.length > displayedRecipeCount || (isShowingSearchList ? searchHasMore : browseHasMore);
  const gridHasMore = section === 'fridge' && activeTab === 'all' && !searching
    ? (fridgeLens === 'home' ? fridgeLensCounts.home : fridgeLensCounts.buy) > gridData.length
    : hasMoreRecipes;

  // Built once per mount: this screen re-renders on every store tick and each
  // `.interpolate()` call creates a new native animated node.
  const headerOpacity = React.useMemo(
    () => scrollY.interpolate({ inputRange: [0, 100], outputRange: [1, 0.95], extrapolate: 'clamp' }),
    [scrollY],
  );
  const appliedRouteFilters = useRef<typeof routeFilters>(undefined);

  // Reset screen to initial state on focus (but preserve search state when returning from RecipeDetail)
  useFocusEffect(
    useCallback(() => {
      // The refetch waits for the tab transition to finish and is dropped if the
      // user has already moved on, so fast tab switching stays smooth.
      let fetchIdleId: number | null = null;
      const currentStore = useRecipeStore.getState();
      const hasActiveSearch = (currentStore.searchQuery && currentStore.searchQuery.trim().length > 0) ||
                              (currentStore.manualSearchResults && currentStore.manualSearchResults.length > 0);

      const hasRouteItems = routeSelectedItems && routeSelectedItems.length > 0;

      if (hasRouteItems) {
        // Navigating from Home with selected items:
        // 1) Clear stale results immediately so old recipes never flash
        // 2) Show loading overlay right away
        useRecipeStore.setState({
          manualSearchResults: [],
          isLoading: true,
          isGenerating: true,
        });
        setDisplayedRecipeCount(20);
        scrollY.setValue(0);

        // Apply route filters (or reset when none provided)
        if (routeFilters) {
          setSelectedFilters({
            time: routeFilters.time || null,
            mealType: routeFilters.mealType || null,
            diet: routeFilters.diet || null,
            cuisine: routeFilters.cuisine || null,
            calories: routeFilters.calories || null,
          });
          setBudgetLevel(routeFilters.budgetLevel || null);
          setEquipment((routeFilters as any).equipment || null);
          setServings(routeFilters.servings || null);
          setExcludeIngredients(routeFilters.excludeIngredients || '');
          const hasFilters = routeFilters.time || routeFilters.mealType || routeFilters.diet || 
                            routeFilters.cuisine || routeFilters.calories ||
                            routeFilters.budgetLevel || routeFilters.servings || routeFilters.excludeIngredients;
          if (hasFilters) {
            setShowFilters(true);
          }
        } else {
          setSelectedFilters({ time: null, mealType: null, diet: null, cuisine: null, calories: null });
          setBudgetLevel(null);
                        setEquipment(null);
          setServings(null);
          setExcludeIngredients('');
          setShowFilters(false);
        }
        // Don't call fetchRecipes — handleSearchRecipes runs from the useEffect below
      } else if (routeFilters && routeFilters !== appliedRouteFilters.current) {
        // Arrived with filters only (Home "All lunch recipes", a Holo suggestion): open
        // the library with them once. Tab params persist, so later visits reset as usual.
        appliedRouteFilters.current = routeFilters;
        setSelectedFilters({
          time: routeFilters.time || null,
          mealType: routeFilters.mealType || null,
          diet: routeFilters.diet || null,
          cuisine: routeFilters.cuisine || null,
          calories: routeFilters.calories || null,
        });
        setBudgetLevel(routeFilters.budgetLevel || null);
          setEquipment((routeFilters as any).equipment || null);
        setServings(routeFilters.servings || null);
        setExcludeIngredients(routeFilters.excludeIngredients || '');
        setShowFilters(true);
        setLibraryOpen(true);
        setActiveTab('all');
        setDisplayedRecipeCount(20);
        if (clearManualSearch) clearManualSearch();
        scrollY.setValue(0);
        if (fetchRecipes) {
          fetchIdleId = requestIdleCallback(() => {
            fetchRecipes();
          });
        }
      } else if (!hasActiveSearch) {
        // Normal tab navigation (no route items, no active search)
        setSelectedFilters({ time: null, mealType: null, diet: null, cuisine: null, calories: null });
        setBudgetLevel(null);
                        setEquipment(null);
        setServings(null);
        setExcludeIngredients('');
        setShowFilters(false);
        setDisplayedRecipeCount(20);
        if (clearManualSearch) clearManualSearch();
        scrollY.setValue(0);
        // Even the store's cached path replaces `recipes` and rebuilds the local
        // index, so a return to this tab inside the focus window skips it.
        if (fetchRecipes && shouldRefreshOnFocus('recipes')) {
          fetchIdleId = requestIdleCallback(() => {
            fetchRecipes();
          });
        }
      }
      // If hasActiveSearch && !hasRouteItems: preserve search state (returning from RecipeDetail)

      return () => {
        if (fetchIdleId != null) cancelIdleCallback(fetchIdleId);
      };
    }, [clearManualSearch, fetchRecipes, scrollY, routeFilters, routeSelectedItems])
  );

  // Load favorites on mount (recipes loaded via useFocusEffect above)
  useEffect(() => {
    if (fetchAllFavorites) {
      fetchAllFavorites();
    }
    // Run the weekly meal-plan auto-clear check.
    useCookingPlanStore.getState().maybeAutoClear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch full recipe data for favorited IDs not already loaded in memory
  const fetchedFavoriteIdsRef = React.useRef(new Set<string>());
  useEffect(() => {
    if (activeTab !== 'favorites' || favoriteRecipeIds.size === 0) return;
    const loadedIds = new Set<string>();
    for (const r of recipes) loadedIds.add(r.id);
    for (const r of searchResults) loadedIds.add(r.id);
    for (const r of manualSearchResults) loadedIds.add(r.id);
    for (const r of fetchedFavoriteRecipes) loadedIds.add(r.id);
    const missingIds = [...favoriteRecipeIds].filter(id => !loadedIds.has(id) && !fetchedFavoriteIdsRef.current.has(id));
    if (missingIds.length === 0 || isFetchingFavoriteDetails.current) return;
    isFetchingFavoriteDetails.current = true;
    missingIds.forEach(id => fetchedFavoriteIdsRef.current.add(id));
    const token = useAuthStore.getState().session?.access_token;
    const lang = useLanguageStore.getState().language;
    getRecipesByIds(missingIds, token || undefined, lang)
      .then(async (fetched) => {
        const foundIds = new Set(fetched.map(r => r.id));
        const stillMissing = missingIds.filter(id => !foundIds.has(id));
        const fallbackResults = await Promise.all(
          stillMissing.map(id =>
            apiClient.get<any>(`/api/recipes/${id}`, token || undefined).catch(() => null)
          )
        );
        const fallbackRecipes: Recipe[] = fallbackResults
          .filter((r): r is NonNullable<typeof r> => r?.success && r?.data)
          .map(r => r.data);
        const allFetched = [...fetched, ...fallbackRecipes];
        if (allFetched.length > 0) {
          const normalized = allFetched.map(normalizeRecipe);
          setFetchedFavoriteRecipes(prev => {
            const existingIds = new Set(prev.map(r => r.id));
            const newRecipes = normalized.filter(r => !existingIds.has(r.id));
            return newRecipes.length > 0 ? [...prev, ...newRecipes] : prev;
          });
        }
      })
      .catch(err => {
        if (__DEV__) console.error('[FAVORITES] Failed to fetch favorite recipe details:', err);
      })
      .finally(() => {
        isFetchingFavoriteDetails.current = false;
      });
  }, [activeTab, favoriteRecipeIds, recipes, searchResults, manualSearchResults, fetchedFavoriteRecipes]);

  // Favourites fetched above were asked for in the language of that moment and
  // are never re-fetched, so after a language switch they kept the old titles
  // (13 Oct). Forgetting them makes the effect above fetch them again.
  const appLanguage = useLanguageStore((s) => s.language);
  const favoritesLanguageRef = React.useRef(appLanguage);
  useEffect(() => {
    if (favoritesLanguageRef.current === appLanguage) return;
    favoritesLanguageRef.current = appLanguage;
    fetchedFavoriteIdsRef.current = new Set();
    setFetchedFavoriteRecipes([]);
  }, [appLanguage]);

  // Auto-search with selected items from route params (e.g., from "Get Recipes" button with expiring items)
  // Track which items we've already searched for to prevent duplicate searches
  const lastSearchedItems = React.useRef<string>('');
  const isSearching = React.useRef<boolean>(false);
  // Track whether the current search is an ingredient-based search from Home
  // (so auto-generate doesn't kick in and show random AI recipes)
  const isIngredientSearchRef = React.useRef<boolean>(false);
  
  // Reset search tracking when screen loses focus (so user can search again on next visit)
  useFocusEffect(
    React.useCallback(() => {
      return () => {
        lastSearchedItems.current = '';
        isSearching.current = false;
        isIngredientSearchRef.current = false;
        // Clear prefetched URLs to free memory; they will be re-warmed on focus
        prefetchedImageUrls.current.clear();
      };
    }, [])
  );
  
  useEffect(() => {
    if (!routeSelectedItems || routeSelectedItems.length === 0) {
      return;
    }
    
    const itemsKey = [...routeSelectedItems].sort().join(',');
    
    if (isSearching.current || lastSearchedItems.current === itemsKey) {
      return;
    }
    
    isSearching.current = true;
    lastSearchedItems.current = itemsKey;
    isIngredientSearchRef.current = true;
    
    // Capture items and filters before clearing route params
    const capturedItems = [...routeSelectedItems];
    const capturedFilters = routeFilters ? { ...routeFilters } : null;
    
    if (__DEV__) console.log('[AUTO SEARCH] Triggering search for selected items:', capturedItems);
    
    // 24 Nov 2026 (Mariia): the label reads in the app language, each product once ("рецепти з хліб",
    // not "bread, Bread"); the search itself still gets the full enriched list.
    const shown: string[] = [];
    for (const name of capturedItems.map((n) => translateProductName(n))) {
      if (!shown.some((x) => x.toLowerCase() === name.toLowerCase())) shown.push(name);
    }
    const query = t('recipesScreen.searchWithIngredients', { ingredients: shown.join(', ') });
    // 24 Nov 2026 (Mariia): "recipes with bread" must show exactly those recipes, whatever
    // section or fridge filter the page was left on, so both step aside first.
    setSection('you');
    setFridgeFilter(false);
    setV2Filter(null);
    setSearchQuery(query);
    // Under recipes_v2 the library only stays unfolded while the route still
    // carries the items; they are cleared just below, so hold it open
    // explicitly (and scroll to it) or the results land behind the folded
    // "All recipes" row.
    openLibraryFold();
    setActiveTab('all');
    
    // Clear route params immediately so they don't re-trigger on future tab navigations
    // (React Navigation tab params persist across tab switches)
    navigation.setParams({ selectedItems: undefined, filters: undefined } as any);
    
    // Pass captured filters directly to avoid React state timing issues
    handleSearchRecipes(capturedFilters ? {
      filters: {
        time: capturedFilters.time || null,
        mealType: capturedFilters.mealType || null,
        diet: capturedFilters.diet || null,
        cuisine: capturedFilters.cuisine || null,
        calories: capturedFilters.calories || null,
      },
      budget: capturedFilters.budgetLevel || null,
      srvs: capturedFilters.servings || null,
      exclude: capturedFilters.excludeIngredients || '',
      items: capturedItems,
    } : { items: capturedItems }).finally(() => {
      isSearching.current = false;
    });
    
    if (clearSelection) {
      clearSelection();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSelectedItems]);

  // NOTE: Removed auto-reset of isGenerating - it was causing the overlay to flicker off immediately
  // isGenerating is now managed explicitly in handleSearchRecipes success/error handlers

  // Handle manual search input with auto-search (debounced)
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleSearchChange = useCallback((text: string) => {
    setSearchQuery(text);
    setDisplayedRecipeCount(20); // Reset pagination when search changes
    
    if (text.trim().length === 0) {
      clearManualSearch();
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
        searchTimeoutRef.current = null;
      }
      return;
    }
    
    // Clear previous timeout
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    
    // Auto-search after user stops typing (300ms debounce for manual search)
    searchTimeoutRef.current = setTimeout(() => {
      if (text.trim().length > 0) {
        if (__DEV__) console.log('[MANUAL SEARCH] Auto-triggering manual search for:', text);
        manualSearchRecipes(text.trim());
      }
    }, 300);
  }, [clearManualSearch, setSearchQuery, manualSearchRecipes]);
  
  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  // Auto-generate recipes when search completes with no results (similar to AI Suggestions)
  const autoGenerateRef = useRef<string | null>(null); // Track which query we've auto-generated for
  useEffect(() => {
    // Reset auto-generate flag when search query changes
    if (searchQuery.trim().length === 0) {
      autoGenerateRef.current = null;
      return;
    }

    // Only auto-generate if:
    // 1. Not currently loading or generating
    // 2. Search has completed (not loading, not manual searching)
    // 3. No recipes are displayed (empty state)
    // 4. We have a search query
    // 5. Search results are empty (search completed but found nothing)
    // 6. We haven't already triggered auto-generation for this exact query
    // Never auto-generate for ingredient-based searches from Home —
    // those should only show DB-matched recipes, not random AI suggestions
    const shouldAutoGenerate = 
      !isIngredientSearchRef.current &&
      !isLoading && 
      !isGenerating && 
      !isManualSearching &&
      paginatedRecipes.length === 0 &&
      searchQuery.trim().length > 0 &&
      searchResults.length === 0 &&
      manualSearchResults.length === 0 &&
      autoGenerateRef.current !== searchQuery.trim();

    if (shouldAutoGenerate) {
      const queryToGenerate = searchQuery.trim();
      autoGenerateRef.current = queryToGenerate; // Mark that we've triggered auto-generation for this query
      
      // Small delay to ensure search has fully completed
      const timer = setTimeout(async () => {
        // Double-check conditions haven't changed and we still need to generate
        const currentState = useRecipeStore.getState();
        if (currentState.searchQuery === queryToGenerate && 
            currentState.searchResults.length === 0 && 
            currentState.manualSearchResults.length === 0 &&
            !currentState.isGenerating &&
            !currentState.isLoading) {
          if (__DEV__) console.log('[AUTO-GENERATE] No recipes found after search, generating recipes for:', queryToGenerate);
          try {
            // Generate recipes based on search query (works for free/premium)
            await searchRecipes(queryToGenerate);
          } catch (error) {
            console.error('[AUTO-GENERATE] Failed to generate from search query:', error);
            // Reset on error so user can retry if they search again
            if (autoGenerateRef.current === queryToGenerate) {
              autoGenerateRef.current = null;
            }
          }
        }
      }, 1000); // Delay to ensure search has completed

      return () => clearTimeout(timer);
    }
  }, [isLoading, isGenerating, isManualSearching, paginatedRecipes.length, searchQuery, searchResults.length, manualSearchResults.length, searchRecipes]);

  // Track if we're in AI suggestions mode (for loading overlay text)
  const [isAISuggestionsMode, setIsAISuggestionsMode] = React.useState(false);

  // Handle AI suggestions - no overlay, just fetch and show recipes
  const handleAISuggestions = useCallback(async () => {
    // Prevent multiple taps
    if (isAISuggestionsMode) {
      return;
    }
    
    // Set button loading state
    setIsAISuggestionsMode(true);
    
    // Clear search results so new recipes show at top
    useRecipeStore.setState({ 
      manualSearchResults: [],
      searchResults: [],
      searchQuery: '',
    });
    
    try {
      await generateAISuggestions(5);
    } catch (error: any) {
      const errorMessage = error?.message || t('recipesErrors.aiGeneric');
      holoAlert(
        t('recipesErrors.aiFailedTitle'),
        errorMessage,
        [{ text: t('common.done') }]
      );
    } finally {
      setIsAISuggestionsMode(false);
    }
  }, [generateAISuggestions, t, isAISuggestionsMode]);

  // Handle Search Recipes - searches recipe library with structured filters
  const handleSearchRecipes = useCallback(async (overrideFilters?: {
    filters?: Record<string, string | null>;
    budget?: 'low' | 'medium' | 'premium' | null;
    srvs?: number | null;
    exclude?: string;
    items?: string[];
  }) => {
    // When called from auto-search (route params), React state may not have
    // committed yet.  Use overrideFilters to read the correct values directly.
    const effectiveFilters = overrideFilters?.filters ?? selectedFilters;
    const effectiveBudget = overrideFilters?.budget ?? budgetLevel;
    const effectiveServings = overrideFilters?.srvs ?? servings;
    const effectiveExclude = overrideFilters?.exclude ?? excludeIngredients;
    const effectiveItems = overrideFilters?.items ?? itemsToUse;
    const effectiveHasActiveFilters = overrideFilters
      ? Object.values(overrideFilters.filters ?? {}).some(Boolean) ||
        !!overrideFilters.budget || overrideFilters.srvs != null ||
        !!(overrideFilters.exclude?.trim())
      : hasActiveFilters;

    // "From your fridge" + filters: narrow the fridge recipes themselves, never replace them
    // with a general library search (26 Nov 2026, Mariia: blender/oven showed 0 from inventory).
    if (v2Filter?.kind === 'cookable' && fridgeIdsKey && !searchQuery.trim() && !overrideFilters) {
      setShowFilters(false);
      fridgeListLoaded.current = false;
      await loadFridgeList(fridgeIdsKey.split(','), true);
      return;
    }

    const searchStartTime = Date.now();
    const MIN_DISPLAY_MS = 5000;

    // Detect cuisine: explicit filter first, then scan query text
    let detectedCuisine: string | null = effectiveFilters.cuisine ?? null;
    if (!detectedCuisine && searchQuery.trim()) {
      const lower = searchQuery.toLowerCase();
      const allCuisineKeys = Object.keys(CUISINE_THEMES);
      const matches = allCuisineKeys.filter(k =>
        lower.includes(k) || lower.includes(k.replace(/_/g, ' '))
      );
      if (matches.length > 0) {
        detectedCuisine = matches[Math.floor(Math.random() * matches.length)];
      }
    }

    // Close filter panel for clean full-screen loading
    setShowFilters(false);
    setAllergyHidden(null);

    try {
      useRecipeStore.setState({ 
        isLoading: true,
        isGenerating: true,
        generatingCuisine: detectedCuisine,
        manualSearchResults: [],
      });
      
      if (__DEV__) console.log('[SEARCH RECIPES] Searching with filters:', { 
        searchQuery,
        effectiveFilters,
        effectiveServings,
        effectiveBudget,
        effectiveExclude,
        effectiveHasActiveFilters,
        detectedCuisine,
        effectiveItems: effectiveItems?.slice(0, 5),
        effectiveItemsCount: effectiveItems?.length,
        usingOverrides: !!overrideFilters,
      });
      
      const lang = useLanguageStore.getState().language;
      const token = useAuthStore.getState().session?.access_token;
      
      const searchParams: any = {
        limit: 100,
        lang,
        tier: 'all',
      };
      
      if (effectiveFilters.cuisine) {
        searchParams.cuisine = effectiveFilters.cuisine.replace(/_/g, ' ');
      }

      // Words that mean a filter ("easy breakfast", "no sugar", "light") become filters (18 Nov 2026).
      const intent = parseSearchIntent(searchQuery.trim());
      const queryText = intent.matched ? intent.text : searchQuery.trim();
      if (intent.mealType && !effectiveFilters.mealType) searchParams.meal_type = intent.mealType;
      if (intent.maxTime && !effectiveFilters.time) searchParams.max_time = intent.maxTime;
      if (intent.diet && !effectiveFilters.diet) searchParams.diet_type = intent.diet;
      
      if (effectiveFilters.mealType) {
        searchParams.meal_type = effectiveFilters.mealType;
      }
      
      if (effectiveFilters.diet) {
        searchParams.diet_type = effectiveFilters.diet.replace(/_/g, '-');
      }
      
      if (effectiveFilters.time) {
        searchParams.max_time = parseInt(effectiveFilters.time, 10);
      }
      
      if (equipment) {
        searchParams.equipment = equipment;
      }

      if (effectiveServings !== null && effectiveServings !== undefined) {
        if (effectiveServings >= 5) {
          searchParams.servings_min = effectiveServings;
        } else {
          searchParams.servings_min = Math.max(1, effectiveServings - 1);
          searchParams.servings_max = effectiveServings + 1;
        }
      }
      
      if (effectiveItems && effectiveItems.length > 0) {
        searchParams.ingredients = enrichIngredientNames(effectiveItems);
      } else if (!searchQuery.trim() && !effectiveHasActiveFilters && inventoryItems.length > 0) {
        const topItems = inventoryItems.slice(0, 10).map(i => i.name);
        searchParams.ingredients = enrichIngredientNames(topItems);
      }
      
      // Helper: wait until minimum display time has elapsed
      const waitForMinDisplay = async () => {
        const elapsed = Date.now() - searchStartTime;
        if (elapsed < MIN_DISPLAY_MS) {
          await new Promise(r => setTimeout(r, MIN_DISPLAY_MS - elapsed));
        }
      };

      let rawRecipes: any[] = [];
      // How "Discover more" continues this exact search.
      let continuation: SearchContinuation | null = null;

      // A query that only names a cuisine ("lithuanian") is the cuisine filter,
      // answered from the whole library rather than by recipe title.
      const hasItems = !!effectiveItems && effectiveItems.length > 0;
      const queryCuisine = queryText && !hasItems ? cuisineKeyForQuery(queryText) : null;
      if (queryCuisine && !searchParams.cuisine) {
        searchParams.cuisine = queryCuisine.replace(/_/g, ' ');
      }

      // When there's a text search query (and no ingredient items), use backend text search
      if (queryText.length > 0 && !hasItems && !queryCuisine) {
        try {
          if (__DEV__) console.log('[SEARCH RECIPES] Using text search for query:', queryText);
          const cuisineDish = cuisineDishForQuery(queryText) ?? undefined;
          const page = await fetchSearchPage({
            kind: 'text',
            query: queryText,
            offset: 0,
            cuisineDish,
          });
          rawRecipes = page.recipes;
          continuation = page.next;
          if (__DEV__) console.log(`[SEARCH RECIPES] Text search returned ${rawRecipes.length} recipes`);
        } catch (textErr: any) {
          console.warn('[SEARCH RECIPES] Text search failed, falling back to library:', textErr?.message);
        }
      }

      // Fall back to library search if no text query or text search returned nothing
      if (rawRecipes.length === 0) {
        const cuisineDish = queryText && !hasItems ? cuisineDishForQuery(queryText) : null;
        if (cuisineDish && !searchParams.cuisine) {
          searchParams.cuisine = cuisineDish.cuisine;
        }
        // A word the titles don't have ("oats") is searched as an ingredient, never
        // answered with the whole library (18 Nov 2026: "Oats" showed stuffed zucchini).
        if (queryText && !hasItems && !cuisineDish && !queryCuisine && !searchParams.ingredients) {
          searchParams.ingredients = enrichIngredientNames(queryText.split(' ').filter((w) => w.length > 2));
        }
        if (__DEV__) console.log('[SEARCH RECIPES] Calling searchRecipeLibrary with params:', searchParams);
        const result = await searchRecipeLibrary(searchParams, token);
        setAllergyHidden(result.withheldForAllergens ? { count: result.withheldForAllergens, allergens: result.withheldAllergens ?? [] } : null);
        if (__DEV__) console.log(`[SEARCH RECIPES] Found ${result.recipes.length} recipes from library`);
        rawRecipes = result.recipes;
        continuation = result.nextCursor
          ? { kind: 'library', streams: [{ params: searchParams, cursor: result.nextCursor }] }
          : null;
      }

      if (rawRecipes.length > 0) {
        let filteredResults = rawRecipes.map(normalizeRecipe);
        
        if (effectiveItems && effectiveItems.length > 0) {
          if (__DEV__) console.log(`[SEARCH RECIPES] Ingredients sent to backend: ${effectiveItems.join(', ')}`);
        }
        
        if (intent.light || intent.noSugar) {
          filteredResults = filteredResults.filter((recipe) => matchesIntent(recipe as any, intent, recipeKcalPer100g(recipe)));
        }

        if (effectiveBudget) {
          filteredResults = filteredResults.filter(recipe => {
            const cost = recipe.costPerServing || recipe.cost_per_serving || 0;
            if (cost === 0) return true;
            if (effectiveBudget === 'low') return cost <= 3;
            if (effectiveBudget === 'medium') return cost >= 3 && cost <= 7;
            if (effectiveBudget === 'premium') return cost >= 7;
            return true;
          });
        }
        
        if (effectiveFilters.calories) {
          filteredResults = filteredResults.filter(recipe => {
            // Derived, not the stored calories_per_100g column: that column
            // divides one serving's calories by the whole batch weight, so it
            // reads a factor of `servings` too low and let every recipe through.
            const calPer100g = recipeKcalPer100g(recipe);
            if (calPer100g == null) return true;
            if (effectiveFilters.calories === '300+') {
              return calPer100g > 300;
            }
            const calorieLimit = parseInt(effectiveFilters.calories!, 10);
            return calPer100g <= calorieLimit;
          });
        }
        
        if (effectiveExclude.trim()) {
          const excluded = effectiveExclude.split(',').map(ing => ing.trim().toLowerCase()).filter(ing => ing.length >= 2);
          if (excluded.length > 0) {
            filteredResults = filteredResults.filter(recipe => {
              if (!recipe.ingredients || !Array.isArray(recipe.ingredients)) return true;
              const recipeIngNames = recipe.ingredients.map(ing => 
                (typeof ing === 'string' ? ing : ing.name || '').toLowerCase()
              );
              return !excluded.some(ex => {
                const exWords = ex.split(/\s+/).filter(w => w.length >= 2);
                return recipeIngNames.some(ri => {
                  if (ri.includes(ex)) return true;
                  const riWords = ri.split(/\s+/).filter(w => w.length >= 2);
                  return exWords.some(ew => riWords.some(iw => iw === ew || (ew.length >= 4 && iw.includes(ew))));
                });
              });
            });
          }
        }
        
        if (__DEV__) console.log(`[SEARCH RECIPES] After client-side filters: ${filteredResults.length} recipes`);
        
        const minRecipes = 5;
        if (filteredResults.length < minRecipes && effectiveItems && effectiveItems.length > 0) {
          if (__DEV__) console.log(`[SEARCH RECIPES] Only ${filteredResults.length} recipes found`);
        }
        
        await waitForMinDisplay();
        useRecipeStore.setState({ 
          manualSearchResults: filteredResults,
          searchMore: { list: filteredResults, next: continuation },
          isLoading: false,
          isGenerating: false,
          generatingCuisine: null,
        });
        
        // Save ingredient search context so "Another Recipe" in RecipeDetail
        // can find recipes based on the same selected ingredients
        if (effectiveItems && effectiveItems.length > 0 && filteredResults.length > 0) {
          const enrichedIngredients = searchParams.ingredients || enrichIngredientNames(effectiveItems);
          useRecipeStore.setState({
            lastSearchContext: {
              ingredients: enrichedIngredients,
              requiredIngredients: enrichedIngredients,
              filters: {
                mealType: effectiveFilters.mealType || undefined,
                dietType: effectiveFilters.diet || undefined,
                time: effectiveFilters.time ? parseInt(effectiveFilters.time, 10) : undefined,
                servings: effectiveServings || undefined,
              },
              shownRecipeIds: [],
              sourceRecipeId: '',
            },
          });
        }
      } else {
        if (__DEV__) console.log('[SEARCH RECIPES] No recipes found from backend');
        await waitForMinDisplay();
        useRecipeStore.setState({ 
          manualSearchResults: [],
          isLoading: false,
          isGenerating: false,
          generatingCuisine: null,
        });
      }
      
    } catch (error: any) {
      const errorMessage = error?.message || t('recipesErrors.searchFailed');
      
      console.error('[SEARCH RECIPES] Error:', errorMessage);
      
      const elapsed = Date.now() - searchStartTime;
      if (elapsed < MIN_DISPLAY_MS) {
        await new Promise(r => setTimeout(r, MIN_DISPLAY_MS - elapsed));
      }

      useRecipeStore.setState({ 
        isLoading: false,
        isGenerating: false,
        generatingCuisine: null,
      });
      
      setTimeout(() => {
        holoAlert(t('recipesScreen.searchFailed'), errorMessage, [{ text: t('common.done') }]);
      }, 100);
    }
  }, [searchQuery, selectedFilters, servings, budgetLevel, equipment, excludeIngredients, inventoryItems, itemsToUse, hasActiveFilters, t, v2Filter?.kind, fridgeIdsKey, loadFridgeList]);

  // Handle refresh
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setDisplayedRecipeCount(20); // Reset pagination on refresh
    try {
      // The For-you rail and the hero too (13 Oct: the error copy says "pull to refresh").
      await Promise.all([fetchRecipes(), refreshForYou()]);
    } catch (error) {
      reportActionError(error);
    } finally {
      // Otherwise a failed fetch leaves the pull-to-refresh spinner running.
      setRefreshing(false);
    }
  }, [fetchRecipes]);
  
  // 4 Dec 2026 (Mariia, Android: "Show more is very stuck"): the tap shows the spinner at once and the
  // heavy part (20 more cards, the next page) runs on the next frames, so the button never looks frozen.
  const [moreBusy, setMoreBusy] = React.useState(false);
  useEffect(() => {
    if (!moreBusy) return;
    const id = setTimeout(() => setMoreBusy(false), 600);
    return () => clearTimeout(id);
  }, [moreBusy, displayedRecipeCount]);
  const loadMoreNow = useCallback(() => {
    shownRecipeIds.current = { key: listKey, ids: paginatedRecipes.map((r) => r.id) };
    const newCount = displayedRecipeCount + RECIPES_PER_PAGE;
    setDisplayedRecipeCount(newCount);
    // Fetch more from the API whenever we're about to run past the recipes we can
    // actually display locally (after filtering/dedup). The store owns cursor
    // state, including where to resume from for search lists.
    if (activeTab !== 'favorites' && activeTab !== 'yours' && newCount >= sortedFilteredRecipes.length) {
      loadMoreRecipes({ browseFilters });
    }
  }, [displayedRecipeCount, sortedFilteredRecipes.length, activeTab, loadMoreRecipes, listKey, paginatedRecipes, browseFilters]);
  const loadMoreRef = useRef(loadMoreNow);
  loadMoreRef.current = loadMoreNow;
  const handleLoadMore = useCallback(() => {
    setMoreBusy(true);
    requestAnimationFrame(() => setTimeout(() => loadMoreRef.current(), 0));
  }, []);

  const toggleFilter = (group: Exclude<FilterGroup, 'budget'>, value: string) => {
    setSelectedFilters((prev) => ({
      ...prev,
      [group]: prev[group] === value ? null : value,
    }));
    // Reset pagination when filters change
    setDisplayedRecipeCount(20);
  };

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


  // Pre-compute search/AI recipe IDs for O(1) lookups instead of O(n) per recipe
  const searchOrAIRecipeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of searchResults) ids.add(r.id);
    for (const r of manualSearchResults) ids.add(r.id);
    return ids;
  }, [searchResults, manualSearchResults]);

  const isRecipeFromSearchOrAI = useCallback((recipe: Recipe) => {
    return searchOrAIRecipeIds.has(recipe.id) || !!recipe.ai_provider;
  }, [searchOrAIRecipeIds]);

  // Handle generate recipe from existing recipe
  const handleGenerateRecipe = useCallback(async (recipe: Recipe) => {
    if (isGenerating) return; // Prevent multiple simultaneous generations
    
    try {
      // Extract ingredients from recipe
      const ingredients = recipe.ingredients?.map(ing => {
        if (typeof ing === 'string') return ing;
        return ing.name || String(ing);
      }).filter(Boolean) || [];
      
      // Build query based on recipe title and ingredients
      const query = ingredients.length > 0 
        ? `recipe similar to ${recipe.title} with ${ingredients.slice(0, 5).join(', ')}`
        : `recipe similar to ${recipe.title}`;
      
      // Generate recipe with preferences from the original recipe
      const preferences = {
        meal_type: recipe.meal_type,
        diet_type: recipe.diet_type,
        servings: recipe.servings || 4,
      };
      
      const generatedRecipe = await generateRecipeFromQuery(query, preferences);
      
      // Navigate to the new recipe
      (navigation as any).navigate('RecipeDetail', { recipeId: generatedRecipe.id });
    } catch (error: any) {
      const errorMessage = error?.message || t('recipesErrors.generateFailed');
      holoAlert(t('recipesErrors.aiFailedTitle'), errorMessage, [{ text: t('common.done') }]);
    }
  }, [generateRecipeFromQuery, navigation, isGenerating, t]);



  const glassSurface = isLight 
    ? 'rgba(255, 255, 255, 0.75)' 
    : 'rgba(255, 255, 255, 0.1)';
  const chipSurface = isLight 
    ? 'rgba(255, 255, 255, 0.5)' 
    : 'rgba(255, 255, 255, 0.15)';
  // Lux filter chips (27 Nov 2026, Mariia: "more lux premium"): hairline ring, a soft teal tint when on, no solid fill or glow.
  const luxChipOn = isLight ? 'rgba(46,196,182,0.10)' : 'rgba(46,196,182,0.14)';
  const luxChipOff = isLight ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.03)';
  const luxRingOn = 'rgba(46,196,182,0.60)';
  const luxRingOff = isLight ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.10)';
  const accentSurface = isLight 
    ? 'rgba(50, 192, 181, 0.15)' 
    : 'rgba(50, 192, 181, 0.25)';
  const glowSurface = isLight
    ? 'rgba(166, 245, 232, 0.2)'
    : 'rgba(166, 245, 232, 0.15)';

  cardActions.current = {
    open: (recipe) => {
      setCurrentRecipe(recipe);
      // Warm the detail hero image so it appears instantly.
      if (recipe.image_url) {
        Image.prefetch(getFullImageUrl(recipe.image_url, HERO_IMAGE_WIDTH), { cachePolicy: 'memory-disk' }).catch(() => {});
      }
      const ctx = useRecipeStore.getState().lastSearchContext;
      if (ctx && ctx.ingredients.length > 0) {
        useRecipeStore.setState({
          lastSearchContext: {
            ...ctx,
            shownRecipeIds: [...ctx.shownRecipeIds, recipe.id],
            sourceRecipeId: ctx.sourceRecipeId || recipe.id,
          },
        });
      }
      if (activeTab === 'yours') {
        (navigation as any).navigate('RecipeDetail', { recipeId: recipe.id, isCustomRecipe: true, customRecipeData: recipe });
        return;
      }
      (navigation as any).navigate('RecipeDetail', { recipeId: recipe.id, ...((servings !== null || userDefaultServings) ? { targetServings: servings ?? userDefaultServings } : {}) });
    },
    favorite: (recipe) => {
      if (!canFavorite) {
        (navigation as any).navigate('Pricing', {
          source: 'locked_feature',
          sourceFeature: 'recipes.favorite',
          requiredPlan: getRequiredPlan('recipes.favorite'),
          returnRoute: 'Recipes',
        });
        return;
      }
      void toggleFavorite(recipe.id);
    },
    plan: (recipe) => {
      if (!canPlanMeals) {
        (navigation as any).navigate('Pricing', {
          source: 'locked_feature',
          sourceFeature: 'recipes.meal_plan',
          requiredPlan: getRequiredPlan('recipes.meal_plan'),
          returnRoute: 'Recipes',
        });
        return;
      }
      setPlanModalRecipe(recipe);
    },
  };

  // 27 Nov 2026 (Mariia: "scrolling down to an empty page", "Discover more → empty page"):
  // when the list gets shorter while scrolled far down (a new search clears it, a lens or
  // filter narrows it), the page stayed at the old offset below the end — all blank.
  // The offset is pulled back to the end of what is there now.
  const gridOffset = useRef(0);
  const gridViewport = useRef(0);
  const onGridScroll = useCallback((e: any) => {
    gridOffset.current = e?.nativeEvent?.contentOffset?.y ?? 0;
    (scrollProps.onScroll as any)?.(e);
  }, [scrollProps.onScroll]);
  const onGridLayout = useCallback((e: any) => {
    gridViewport.current = e?.nativeEvent?.layout?.height ?? 0;
    (scrollProps.onLayout as any)?.(e);
  }, [scrollProps.onLayout]);
  const onGridContentSize = useCallback((w: number, h: number) => {
    (scrollProps.onContentSizeChange as any)?.(w, h);
    const end = Math.max(0, h - gridViewport.current);
    if (gridViewport.current > 0 && gridOffset.current > end + 8) {
      gridOffset.current = end;
      scrollViewRef.current?.scrollToOffset?.({ offset: end, animated: false });
    }
  }, [scrollProps.onContentSizeChange]);
  // Two per row, built like the "For you today" cards (8 Oct). The badge
  // counts what the fridge already covers with the recipe page's engine.
  const gridOn = (section !== 'chef' || searching) && showLibrary && activeTab !== 'mealPlan' && !(activeTab === 'favorites' && favoriteRecipeIds.size === 0) && !(activeTab === 'yours' && customRecipes.length === 0);
  const renderRecipeCard = ({ item: recipe, index }: { item: Recipe; index: number }) => {
    const match = fridgeMatchById.get(recipe.id) ?? fridgeMatch(ingredientNamesOf(recipe.ingredients), availableProductNames);
    const handlers = cardHandlersFor(recipe);
    const cookTime = recipe.cookTime || recipe.cook_time || 0;
    const meta = [
      isExampleRecipe(recipe.id) ? t('common.sampleBadge') : null,
      cookTime > 0 ? `${cookTime} ${t('recipeDetailScreen.units.min')}` : null,
      // Board M2: "22 min · all at home" / "1 to buy"; kcal only where the fridge says nothing.
      match.total > 0
        ? match.total - match.matched === 0
          ? t('recipeV3.all_at_home')
          : t('recipeV3.to_buy', { count: match.total - match.matched })
        : isPaidUser && recipe.calories != null && recipe.calories > 0
          ? kcalBadgeLabel(recipe)
          : null,
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <LibraryRecipeCard
        id={recipe.id}
        title={recipe.title}
        imageUrl={recipe.image_url}
        have={match.matched}
        total={match.total}
        meta={meta}
        favorite={favoriteRecipeIds.has(recipe.id)}
        planned={plannedRecipeIds.has(recipe.id)}
        first={index === 0}
        anchors={index === 0 ? { card: <TourAnchor id="recipes.firstCard" />, plan: <TourAnchor id="recipes.planButton" /> } : undefined}
        onPress={handlers.onPress}
        onFavorite={handlers.onFavorite}
        onPlan={handlers.onPlan}
      />
    );
  };

  return (
    <AnimatedTabScreen>
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.keyboardAvoid}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
        {/* Lets the guided tour auto-scroll off-screen targets into view. */}
        <TourScrollHost pageId="recipes" scrollRef={scrollHostRef} />
        <Animated.FlatList
          ref={(node: any) => {
            scrollViewRef.current = node;
            (scrollRef as any).current = node;
            scrollHostRef.current = node?.getNativeScrollRef?.() ?? node;
          }}
          data={gridOn ? gridData : NO_RECIPES}
          keyExtractor={recipeKey}
          renderItem={renderRecipeCard}
          numColumns={2}
          columnWrapperStyle={styles.recipeGrid}
          ItemSeparatorComponent={RecipeRowGap}
          initialNumToRender={RECIPE_GRID_WINDOW.initialNumToRender}
          maxToRenderPerBatch={RECIPE_GRID_WINDOW.maxToRenderPerBatch}
          windowSize={RECIPE_GRID_WINDOW.windowSize}
          onViewableItemsChanged={onViewableRecipes}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl 
              refreshing={refreshing} 
              onRefresh={handleRefresh}
              tintColor={colors.deepTurquoise}
            />
          }
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { useNativeDriver: true, listener: onGridScroll }
          )}
          scrollEventThrottle={scrollProps.scrollEventThrottle}
          onScrollBeginDrag={scrollProps.onScrollBeginDrag}
          onScrollEndDrag={scrollProps.onScrollEndDrag}
          onMomentumScrollBegin={scrollProps.onMomentumScrollBegin}
          onMomentumScrollEnd={scrollProps.onMomentumScrollEnd}
          onTouchMove={scrollProps.onTouchMove}
          onContentSizeChange={onGridContentSize}
          onLayout={onGridLayout}
          ListHeaderComponent={<>
          {/* Header — above the v2 top section, as in `recipes-lets-cook-today.jpg` */}
          <Animated.View style={[styles.header, { opacity: headerOpacity }]}>
            {/* Search opens in place of the title row (board M1), not lower in the page. */}
            {searchOpen || searchQuery.length > 0 ? (
            <View style={[styles.luxSearch, { backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.05)', borderColor: isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.09)' }]} testID="recipes-search-field">
              <TourAnchor id="recipes.searchBar" />
              <LineIcon name="search" size={17} color={colors.textSecondary} />
              <TextInput
                ref={searchInputRef}
                style={[styles.luxSearchInput, { color: colors.text }]}
                placeholder={t('recipes.searchPlaceholder') || 'Search recipes...'}
                placeholderTextColor={colors.textSecondary}
                value={searchQuery}
                onChangeText={handleSearchChange}
                returnKeyType="search"
                onSubmitEditing={() => {
                  if (searchQuery.trim().length > 0) manualSearchRecipes(searchQuery.trim());
                }}
              />
              {isGenerating || isLoading ? <ActivityIndicator size="small" color={colors.deepTurquoise} /> : null}
              <TouchableOpacity
                onPress={() => {
                  handleSearchChange('');
                  clearManualSearch();
                  setSearchOpen(false);
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                testID="recipes-search-close"
              >
                <LineIcon name="close" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            ) : (
            <View style={styles.headerTop}>
              <View style={styles.headerText}>
                {/* Polish mockups G, M1, M2 (17 Nov 2026): "Recipes" and two glass buttons, the chips under it. */}
                <Text style={[styles.titleLux, { color: colors.text }]} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.62}>
                  {t('nav.recipes')}
                </Text>
              </View>
              <View style={styles.headerBtns}>
                <TouchableOpacity onPress={openSearch} style={[styles.roundBtn, isLight && styles.roundBtnLight]} accessibilityRole="button" accessibilityLabel={t('recipes.searchPlaceholder')} testID="recipes-search-btn">
                  <LineIcon name="search" size={18} color={colors.text} />
                </TouchableOpacity>
                {/* 26 Nov 2026 (Mariia: "still don't see where import recipe"): Import from a link, one tap from Recipes. */}
                <TouchableOpacity onPress={() => (navigation as any).navigate('ImportRecipe')} style={[styles.roundBtn, isLight && styles.roundBtnLight]} accessibilityRole="button" accessibilityLabel={t('quick.import_recipe')} testID="recipes-import-btn">
                  <Ionicons name="link-outline" size={19} color={colors.text} />
                </TouchableOpacity>
                <TouchableOpacity onPress={openFilters} style={[styles.roundBtn, isLight && styles.roundBtnLight]} accessibilityRole="button" accessibilityLabel={t('recipes.filters.title', 'Filters')} testID="recipes-filters-btn">
                  <LineIcon name="sliders" size={18} color={colors.text} />
                  <TourAnchor id="recipes.filtersBtn" />
                </TouchableOpacity>
              </View>
              {myGroups.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    // Single "Family" mode for the Recipes area: keep the plan-sharing
                    // flag and the inventory flag (drives per-member recipe availability)
                    // in sync off the same control.
                    const next = !showFamilyItems;
                    toggleFamilyItems();
                    if (showFamilyCookingPlan !== next) toggleFamilyCookingPlan();
                    if (next) {
                      fetchFamilyInventory();
                      fetchFamilyCookingPlan();
                    }
                  }}
                  activeOpacity={0.7}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    // Same 8 pt as between Search and Filters (headerBtns gap), 18 Nov 2026.
                    marginLeft: 8,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: 4,
                    borderRadius: 20,
                    backgroundColor: showFamilyItems
                      ? (isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(50, 192, 181, 0.25)')
                      : (isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)'),
                    borderWidth: 1,
                    borderColor: showFamilyItems
                      ? (isLight ? 'rgba(50, 192, 181, 0.3)' : 'rgba(50, 192, 181, 0.4)')
                      : 'transparent',
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t('home.familyItems')}
                >
                  <Ionicons
                    name={showFamilyItems ? 'people' : 'people-outline'}
                    size={14}
                    color={showFamilyItems ? colors.deepTurquoise : colors.textSecondary}
                  />
                  <Text style={{
                    marginLeft: 4,
                    fontSize: 11,
                    fontWeight: '600',
                    color: showFamilyItems ? colors.deepTurquoise : colors.textSecondary,
                  }}>
                    {t('home.familyItems')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            )}
          </Animated.View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sectionChips} style={styles.sectionChipsWrap} testID="recipes-sections">
            {(['you', 'fridge', 'chef', 'quick'] as const).map((k) => {
              const on = section === k;
              const gold = k === 'chef';
              return (
                <TouchableOpacity
                  key={k}
                  onPress={() => pickSection(k)}
                  style={[styles.sectionChip, isLight && styles.sectionChipLight, gold ? (on ? (isLight ? styles.sectionChipGoldOnLight : styles.sectionChipGoldOn) : (isLight ? styles.sectionChipGoldLight : styles.sectionChipGold)) : on ? (isLight ? styles.sectionChipOnLight : styles.sectionChipOn) : null]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={`recipes-section-${k}`}
                >
                  <Text style={[styles.sectionChipText, { color: isLight ? (on ? '#0E6F67' : '#3C3E3C') : gold ? '#D9C08A' : on ? '#F4F2EC' : '#C9C6BD', fontWeight: on ? '600' : '500' }]}>{t(`recipes.sections.${k}`)}</Text>
                  {k === 'fridge' ? <TourAnchor id="recipes.fridgeChip" /> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {offline ? (
            <EmptyState
              icon="wifi"
              title={t('statesV2.offline.title')}
              body={t('statesV2.offline.body')}
              action={{ label: t('statesV2.offline.retry'), onPress: () => void recheckOnline(), testID: 'recipes-offline-retry', kind: 'ghost' }}
              testID="recipes-offline"
            />
          ) : null}
          {/* Holo upgrade S9: one guide card per load, behind `holo_guide` (Q18).
              S17 (`recipes_v2`): hero + swap row + diet chips + For you rail + entry cards instead. */}
          {recipesV2 && section === 'you' && !searching ? (
            <>
              <RecipesTopV2
                afterHero={<CollectionsRail />}
                isPremium={isPremium}
                showKcal={isPaidUser}
                onNextPickFailed={onDailyPickFailed}
                onSeeAll={openLibraryFold}
                cookableCount={cookableCount}
                dinnerKcal={dinnerKcal}
                onFromFridge={() => {
                  void setFridgeFilter(v2Filter?.kind !== 'cookable');
                }}
                onPlanWeek={() => {
                  if (!canPlanMeals) {
                    (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.meal_plan', requiredPlan: getRequiredPlan('recipes.meal_plan'), returnRoute: 'Recipes' });
                    return;
                  }
                  setActiveTab('mealPlan');
                  setDisplayedRecipeCount(20);
                }}
                onDinnersUnder={() => {
                  if (!isPaidUser) {
                    (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.filter_calories', requiredPlan: 'standard', returnRoute: 'Recipes' });
                    return;
                  }
                  setV2Filter((f) => (f?.kind === 'kcal' ? null : { kind: 'kcal', max: dinnerKcal }));
                  setActiveTab('all');
                }}
              />
              {v2Filter ? (
                <View style={styles.v2FilterRow} testID="recipes-v2-filter">
                  <Text style={[styles.v2FilterText, styles.v2FilterLabel, { color: colors.textSecondary }]}>
                    {v2Filter.kind === 'cookable' ? t('recipesV2.filter.cookable') : t('recipesV2.filter.kcal', { count: v2Filter.max })}
                  </Text>
                  <TouchableOpacity onPress={() => (v2Filter.kind === 'cookable' ? void setFridgeFilter(false) : setV2Filter(null))} accessibilityRole="button" testID="recipes-v2-filter-clear" style={styles.v2FilterClear}>
                    <Text style={[styles.v2FilterText, { color: colors.deepTurquoise }]}>{t('recipesV2.filter.clear')}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </>
          ) : recipesV2 ? null : (
            <GuideCard page="recipes" onAction={openDailyPick} onNext={() => openDailyPick(undefined, true)} />
          )}

          {/* The Chef's Table (17 Nov): twelve restaurant plates, Premium; first on its own chip (mockup G). */}
          {/* The collections moved up under Holo's pick (CollectionsRail, 18 Nov 2026). */}
          {section === 'chef' && !searching ? (<><ChefsTableCard /><ChefsDishGrid /></>) : null}

          {/* Board M2: "From your fridge" opens on its own header card. */}
          {section === 'fridge' && !searching ? (
            <View style={[styles.fridgeHead, { backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.035)', borderColor: isLight ? 'rgba(0,0,0,0.06)' : '#1F2322' }]} testID="recipes-fridge-head">
              <Image source={FRIDGE_PHOTO} style={styles.fridgeHeadPhoto} contentFit="cover" />
              <View style={{ flex: 1 }}>
                <Text style={[styles.fridgeHeadTitle, { color: colors.text }]}>{t('recipesV2.entry.from_fridge', { count: fridgeLensCounts.home + fridgeLensCounts.buy || cookableCount })}</Text>
                <Text style={[styles.fridgeHeadSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  {fridgeHeadNames}
                </Text>
              </View>
            </View>
          ) : null}
          {recipesV2 && section === 'you' && !searching ? (
            <TouchableOpacity
              onPress={() => {
                if (showLibrary) {
                  setLibraryOpen(false);
                  setV2Filter(null);
                  clearFridgeRows();
                  setActiveTab('all');
                } else {
                  setLibraryOpen(true);
                }
              }}
              style={styles.libraryToggle}
              onLayout={(e) => { libraryToggleY.current = e.nativeEvent.layout.y; }}
              accessibilityRole="button"
              accessibilityState={{ expanded: showLibrary }}
              testID="recipes-library-toggle"
            >
              <Text style={[styles.libraryTitle, { color: colors.textSecondary }]}>{t('recipesV2.library.title')}</Text>
              <View style={styles.libraryAction}>
                <Text style={[styles.libraryActionText, { color: colors.deepTurquoise }]}>{showLibrary ? t('recipesV2.library.close') : t('recipesV2.library.open')}</Text>
              </View>
              <TourAnchor id="recipes.libraryToggle" />
            </TouchableOpacity>
          ) : null}
          {showLibrary ? (<>
          {/* Recipes v3 (17 Nov 2026, Mariia: "only the new style"): no old
              search card. Search and filters live in the two glass buttons up
              top; here a slim glass field (when searching) and one quiet
              segmented row: All · Plan · Saved. Holo's suggestion is the hero's
              "Another idea"; cuisines are in the filters. */}
          {hasCuisineFilter ? (
            <TouchableOpacity onPress={clearCuisineFilter} style={styles.v2FilterRow} accessibilityRole="button" testID="recipes-cuisine-clear">
              <Text style={[styles.v2FilterText, styles.v2FilterLabel, { color: colors.textSecondary }]}>{t('recipesScreen.cuisines.button')}</Text>
              <Text style={[styles.v2FilterText, { color: colors.deepTurquoise }]}>{t('recipesV2.filter.clear')}</Text>
            </TouchableOpacity>
          ) : null}
          {/* 18 Nov 2026 (Mariia): All · Plan · Favourites always sit over the library on "For you". */}
          {section === 'you' || activeTab !== 'all' ? (
          <View style={styles.lensWrap}>
            <TourAnchor id="recipes.mealPlanTab" />
            <TourAnchor id="recipes.favoritesTab" />
            <Segmented
              items={[
                { key: 'all' as const, label: t('recipesScreen.tabs.all') },
                { key: 'mealPlan' as const, label: plannedRecipeCount > 0 ? `${t('recipeV3.plan')} · ${plannedRecipeCount}` : t('recipeV3.plan') },
                { key: 'favorites' as const, icon: 'heart-outline' as const, label: favoriteRecipeIds.size > 0 ? String(favoriteRecipeIds.size) : '', a11y: t('savedV2.favourites') },
                { key: 'yours' as const, label: t('savedV2.yours') },
              ]}
              value={activeTab}
              onChange={(k) => {
                if (k === 'mealPlan' && !canPlanMeals) {
                  (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.meal_plan', requiredPlan: getRequiredPlan('recipes.meal_plan'), returnRoute: 'Recipes' });
                  return;
                }
                if (k === 'favorites' && !canFavorite) {
                  (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.favorite', requiredPlan: getRequiredPlan('recipes.favorite'), returnRoute: 'Recipes' });
                  return;
                }
                setActiveTab(k);
                setDisplayedRecipeCount(20);
              }}
              testID="recipes-lens"
            />
            {activeTab === 'yours' && customRecipes.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sourceRow} testID="recipes-yours-sources">
                <TouchableOpacity
                  onPress={() => setYoursPanel(true)}
                  style={[styles.sourceChip, styles.yoursFilterBtn, { borderColor: yoursPanel || yoursActive ? colors.deepTurquoise : isLight ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.12)' }, (yoursPanel || yoursActive > 0) && { backgroundColor: isLight ? 'rgba(46,196,182,0.10)' : 'rgba(46,196,182,0.16)' }]}
                  accessibilityRole="button"
                  accessibilityLabel={t('yours.filter')}
                  accessibilityState={{ expanded: yoursPanel }}
                  testID="recipes-yours-filter"
                >
                  <Ionicons name="options-outline" size={18} color={yoursPanel || yoursActive ? colors.text : colors.textSecondary} />
                  {yoursActive > 0 ? <Text style={[styles.sourceChipText, { color: colors.text, marginLeft: 6 }]}>{yoursActive}</Text> : null}
                </TouchableOpacity>
                {(yoursSources.length > 1 ? [{ key: null as RecipeSource | null, count: customRecipes.length }, ...yoursSources] : []).map((c) => {
                  const on = yoursSource === c.key;
                  const label =
                    c.key === null ? t('recipesScreen.tabs.all')
                    : c.key === 'web' ? t('yours.web')
                    : c.key === 'holo' ? 'Holo'
                    : c.key === 'instagram' ? 'Instagram'
                    : c.key === 'tiktok' ? 'TikTok'
                    : 'YouTube';
                  return (
                    <TouchableOpacity
                      key={c.key ?? 'all'}
                      onPress={() => {
                        setYoursSource(c.key);
                        setDisplayedRecipeCount(20);
                      }}
                      style={[styles.sourceChip, { borderColor: on ? colors.deepTurquoise : isLight ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.12)' }, on && { backgroundColor: isLight ? 'rgba(46,196,182,0.10)' : 'rgba(46,196,182,0.16)' }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      testID={`recipes-yours-source-${c.key ?? 'all'}`}
                    >
                      <Text style={[styles.sourceChipText, { color: on ? colors.text : colors.textSecondary }]}>{`${label} · ${c.count}`}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>
          ) : null}
          {/* Board M2: "All at home · 12 | 1 or 2 to buy · 93" on the fridge chip. */}
          {section === 'fridge' && activeTab === 'all' && !searching ? (
            <View style={styles.lensWrap}>
              <Segmented
                items={[
                  { key: 'home' as const, label: `${t('recipeV3.lens_home')} · ${fridgeLensCounts.home}` },
                  { key: 'buy' as const, label: `${t('recipeV3.lens_buy')} · ${fridgeLensCounts.buy}` },
                ]}
                value={fridgeLens}
                onChange={setFridgeLens}
                testID="recipes-fridge-lens"
              />
            </View>
          ) : null}


          {/* Recipe Cards - Appear right after search section */}
          {activeTab === 'mealPlan' ? (
            <View onLayout={onPlanSectionLayout} testID="recipes-plan-section">
            <CookingPlanView
              onAddForSlot={(slot) => {
                setSelectedFilters((f) => ({ ...f, mealType: slot }));
                setShowFilters(true);
                setLibraryOpen(true);
                setActiveTab('all');
                setDisplayedRecipeCount(20);
              }}
            />
            </View>
          ) : activeTab === 'yours' && customRecipes.length === 0 ? (
            <View style={styles.emptyContainer} testID="recipes-yours-empty">
              <Ionicons name="link-outline" size={56} color={colors.textSecondary} />
              <Text style={[styles.emptyText, { color: colors.text }]}>{t('savedV2.empty_yours')}</Text>
              <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>{t('savedV2.empty_yours_body')}</Text>
              <TouchableOpacity onPress={() => (navigation as any).navigate('ImportRecipe')} style={{ marginTop: 16 }} accessibilityRole="button" testID="recipes-yours-import">
                <Text style={{ color: colors.deepTurquoise, fontSize: 16, fontWeight: '600' }}>{t('quick.import_recipe')}</Text>
              </TouchableOpacity>
            </View>
          ) : activeTab === 'favorites' && favoriteRecipeIds.size === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="heart-outline" size={64} color={colors.textSecondary} />
              <Text style={[styles.emptyText, { color: colors.text }]}>
                {t('recipesScreen.favoritesEmptyTitle')}
              </Text>
              <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
                {t('recipesScreen.favoritesEmptySubtitle')}
              </Text>
            </View>
          ) : (
            // The cards are the list's rows (two per row); this keeps the space above them.
            <View style={styles.recipeList} />
          )}
          </>) : null}
          </>}
          ListFooterComponent={gridOn ? (
            <View>
              {/* Load More Button */}
              {gridHasMore && gridData.length > 0 && (
                <View style={styles.loadMoreContainer}>
                  <TouchableOpacity
                    style={[
                      styles.loadMoreButton,
                      { backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.05)', borderColor: isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.12)' },
                    ]}
                    onPress={handleLoadMore}
                    disabled={isLoadingMore || moreBusy}
                    activeOpacity={0.8}
                  >
                    {isLoadingMore || moreBusy ? (
                      <ActivityIndicator size="small" color={colors.deepTurquoise} />
                    ) : (
                      <Text style={[styles.loadMoreButtonText, { color: colors.text }]}>
                        {t('recipeV3.show_more')}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* The fridge rows are on their way: a spinner, not "No recipes yet" for a second. */}
              {sortedFilteredRecipes.length === 0 && fridgeListLoading && !isLoading && !isGenerating ? (
                <ActivityIndicator size="small" color={colors.deepTurquoise} style={styles.loadMoreContainer} testID="recipes-fridge-loading" />
              ) : null}

              {/* Empty State */}
              {sortedFilteredRecipes.length === 0 && !fridgeListLoading && !isLoading && !isGenerating && (
                <Card style={[styles.emptyCard, shadowStyles.level1]} padding={spacing.lg}>
                  <View style={styles.emptyContent}>
                    <HoloEmoji emoji="🍽️" size={88} />
                    <Text style={[styles.emptyTitle, { color: colors.text }]}>
                      {hasCuisineFilter
                        ? t('recipesScreen.cuisines.emptyTitle')
                        : searchQuery ? t('recipesScreen.empty.noResultsTitle') : t('recipesScreen.noRecipesYet')}
                    </Text>
                    <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                      {hasCuisineFilter
                        ? t('recipesScreen.cuisines.empty')
                        : allergyHidden && allergyHidden.count > 0
                          ? t('recipesScreen.empty.allergyHidden', {
                              count: allergyHidden.count,
                              allergens: allergyHidden.allergens
                                .map((a) => {
                                  const name = t(`profile.allergiesList.${a}`, a);
                                  return i18n.language === 'de' ? name : name.toLowerCase();
                                })
                                .join(', '),
                            })
                        : searchQuery
                          ? (isGenerating ? t('recipesScreen.empty.generatingFromSearch') : t('recipesScreen.empty.noResultsSubtitle'))
                          : t('recipesScreen.emptySubtitleNoSearch')}
                    </Text>
                    {hasCuisineFilter ? (
                      <TouchableOpacity
                        style={[
                          styles.emptyButton,
                          { backgroundColor: colors.deepTurquoise, ...shadowStyles.glowTurquoise },
                        ]}
                        onPress={clearCuisineFilter}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="close-circle-outline" size={20} color="#FFFFFF" />
                        <Text style={styles.emptyButtonText}>{t('recipesScreen.cuisines.clear', 'Clear cuisines')}</Text>
                      </TouchableOpacity>
                    ) : searchQuery && isGenerating ? (
                      // Show loading/generating state for search
                      <View style={styles.emptyGeneratingContainer}>
                        <ActivityIndicator size="small" color={colors.deepTurquoise} />
                        <Text style={[styles.emptyGeneratingText, { color: colors.textSecondary }]}>
                          {t('recipesScreen.loading.generating')}
                        </Text>
                      </View>
                    ) : !searchQuery ? (
                      // Show AI Suggestions button when no search query
                      <TouchableOpacity
                        style={[
                          styles.emptyButton,
                          {
                            backgroundColor: colors.deepTurquoise,
                            ...shadowStyles.glowTurquoise,
                          },
                        ]}
                        onPress={handleAISuggestions}
                        disabled={isAISuggestionsMode}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="sparkles" size={20} color="#FFFFFF" />
                        <Text style={styles.emptyButtonText}>{t('recipesScreen.getAiSuggestions')}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </Card>
              )}
            </View>
          ) : null}
        />
        </KeyboardAvoidingView>
        {/* Recipes v3 (18 Nov 2026, Mariia): filters open as a sheet from the
            sliders button, not as a panel pushed into the page. */}
        <LuxSheet visible={showFilters} onClose={toggleFiltersVisibility} testID="recipes-filters-sheet">
          <ScrollView style={{ maxHeight: 600 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View>
                <View style={styles.filtersHeader}>
                  <Text style={[styles.filtersTitle, { color: colors.text }]}>
                    {t('selectedItems.filters')}
                  </Text>
                {hasActiveFilters && (
                  <TouchableOpacity
                    onPress={() => {
                        setSelectedFilters({
                          time: null,
                          mealType: null,
                          diet: null,
                          cuisine: null,
                          calories: null,
                        });
                        setBudgetLevel(null);
                        setEquipment(null);
                        setServings(null);
                        setExcludeIngredients('');
                        setDisplayedRecipeCount(20); // Reset pagination when clearing filters
                    }}
                    style={styles.clearFiltersButton}
                  >
                    <Text style={[styles.clearFiltersText, { color: colors.deepTurquoise }]}>
                      {t('selectedItems.clearAll')}
                    </Text>
                  </TouchableOpacity>
                )}
                </View>

                {/* From my fridge: the same cookable filter as the entry card, reachable from here too. */}
                {recipesV2 ? (
                  <TouchableOpacity
                    onPress={() => void setFridgeFilter(v2Filter?.kind !== 'cookable')}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: v2Filter?.kind === 'cookable' }}
                    style={[styles.fridgeToggle, { borderColor: v2Filter?.kind === 'cookable' ? luxRingOn : luxRingOff, backgroundColor: colors.card }]}
                    testID="recipes-filter-fridge"
                  >
                    <View style={styles.fridgeToggleText}>
                      <Text style={[styles.fridgeToggleTitle, { color: colors.text }]}>{t('recipes.filters.from_fridge')}</Text>
                      <Text style={[styles.fridgeToggleSub, { color: colors.textSecondary }]} numberOfLines={2}>
                        {t('recipes.filters.from_fridge_sub')}
                      </Text>
                    </View>
                    <View style={[styles.fridgeToggleDot, { borderColor: v2Filter?.kind === 'cookable' ? luxRingOn : luxRingOff, backgroundColor: v2Filter?.kind === 'cookable' ? colors.deepTurquoise : 'transparent' }]}>
                      {v2Filter?.kind === 'cookable' ? <Ionicons name="checkmark" size={14} color={colors.luxuryBlack} /> : null}
                    </View>
                  </TouchableOpacity>
                ) : null}

                {/* Cuisine Filter */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.cuisine')}
                  </Text>
                  <ScrollView 
                    horizontal 
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterScroll}
                  >
                    {FILTER_KEYS.cuisine.map((optionKey) => {
                      const isActive = selectedFilters.cuisine === optionKey;
                      return (
                        <TouchableOpacity
                          key={optionKey}
                          onPress={() => toggleFilter('cuisine', optionKey)}
                          style={[
                            styles.filterChip,
                            {
                              backgroundColor: isActive ? luxChipOn : luxChipOff,
                              borderColor: isActive ? luxRingOn : luxRingOff,
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              { color: isActive ? colors.text : colors.textSecondary },
                            ]}
                          >
                            {t(`recipes.filters.cuisineOptions.${optionKey}`)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Servings Filter - Number of Persons */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.servings')}
                  </Text>
                  <View style={styles.servingsContainer}>
                    {[1, 2, 3, 4, '5+'].map((num) => (
                      <TouchableOpacity
                        key={num}
                        onPress={() => setServings((num === '5+' ? servings === 5 : servings === num) ? null : (num === '5+' ? 5 : num as number))}
                        style={[
                          styles.servingsButton,
                          {
                            backgroundColor: (num === '5+' ? servings === 5 : servings === num) ? luxChipOn : luxChipOff,
                            borderColor: (num === '5+' ? servings === 5 : servings === num) ? luxRingOn : luxRingOff,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.servingsButtonText,
                            { color: (num === '5+' ? servings === 5 : servings === num) ? colors.text : colors.textSecondary },
                          ]}
                        >
                          {num}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Kitchen tools Filter (25 Nov 2026) */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.equipment')}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterScroll}
                  >
                    {EQUIPMENT_KEYS.map(({ key, icon }) => {
                      const isActive = equipment === key;
                      return (
                        <TouchableOpacity
                          key={key}
                          onPress={() => setEquipment(isActive ? null : key)}
                          style={[
                            styles.filterChip,
                            {
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              backgroundColor: isActive ? luxChipOn : luxChipOff,
                              borderColor: isActive ? luxRingOn : luxRingOff,
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          <Ionicons name={icon as any} size={15} color={isActive ? colors.deepTurquoise : colors.textSecondary} />
                          <Text
                            style={[
                              styles.filterChipText,
                              { color: isActive ? colors.text : colors.textSecondary },
                            ]}
                          >
                            {t(`recipes.filters.equipmentOptions.${key}`)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Budget Level Filter */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('selectedItems.budgetLevel')}
                  </Text>
                  {isPremium ? (
                  <View style={styles.budgetContainer}>
                    {BUDGET_LEVEL_KEYS.map((levelKey) => {
                      const isSelected = budgetLevel === levelKey;
                      const icons: Record<string, string> = { low: 'cash-outline', medium: 'wallet-outline', premium: 'diamond-outline' };
                      return (
                        <TouchableOpacity
                          key={levelKey}
                          onPress={() => setBudgetLevel(budgetLevel === levelKey ? null : levelKey)}
                          style={[
                            styles.budgetButton,
                            {
                              backgroundColor: isSelected ? luxChipOn : luxChipOff,
                              borderColor: isSelected ? luxRingOn : luxRingOff,
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          <Ionicons
                            name={icons[levelKey] as any}
                            size={24}
                            color={isSelected ? colors.deepTurquoise : colors.textSecondary}
                          />
                          <Text
                            style={[
                              styles.budgetLabel,
                              { color: isSelected ? colors.text : colors.textSecondary },
                            ]}
                          >
                            {t(`recipes.filters.budgetOptions.${levelKey}`)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  ) : (
                    <TouchableOpacity activeOpacity={0.8} onPress={() => (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.filter_budget', requiredPlan: 'premium' })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 }}>
                      <HoloHologram size={28} intensity={0.7} interactive={false} animationState="idle" />
                      <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 13 }}>{t('pricing.upgradePlan', 'Покращити план!')}</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Time Filter */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.time')}
                  </Text>
                  <ScrollView 
                    horizontal 
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterScroll}
                  >
                    {FILTER_KEYS.time.map((optionKey) => {
                      const isActive = selectedFilters.time === optionKey;
                      return (
                        <TouchableOpacity
                          key={optionKey}
                          onPress={() => toggleFilter('time', optionKey)}
                          style={[
                            styles.filterChip,
                            {
                              backgroundColor: isActive ? luxChipOn : luxChipOff,
                              borderColor: isActive ? luxRingOn : luxRingOff,
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              { color: isActive ? colors.text : colors.textSecondary },
                            ]}
                          >
                            {t(`recipes.filters.timeOptions.${optionKey}`)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Meal Type Filter */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.mealType')}
                  </Text>
                  <ScrollView 
                    horizontal 
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterScroll}
                  >
                    {FILTER_KEYS.mealType.map((optionKey) => {
                      const isActive = selectedFilters.mealType === optionKey;
                      return (
                        <TouchableOpacity
                          key={optionKey}
                          onPress={() => toggleFilter('mealType', optionKey)}
                          style={[
                            styles.filterChip,
                            {
                              backgroundColor: isActive ? luxChipOn : luxChipOff,
                              borderColor: isActive ? luxRingOn : luxRingOff,
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              { color: isActive ? colors.text : colors.textSecondary },
                            ]}
                          >
                            {t(`recipes.filters.mealTypeOptions.${optionKey}`)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Diet Type Filter */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.dietType')}
                  </Text>
                  <ScrollView 
                    horizontal 
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterScroll}
                  >
                    {FILTER_KEYS.diet.map((optionKey) => {
                      const isActive = selectedFilters.diet === optionKey;
                      return (
                        <TouchableOpacity
                          key={optionKey}
                          onPress={() => toggleFilter('diet', optionKey)}
                          style={[
                            styles.filterChip,
                            {
                              backgroundColor: isActive ? luxChipOn : luxChipOff,
                              borderColor: isActive ? luxRingOn : luxRingOff,
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              { color: isActive ? colors.text : colors.textSecondary },
                            ]}
                          >
                            {t(`recipes.filters.dietTypeOptions.${optionKey}`)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Calories per Recipe Filter */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.calories')}
                  </Text>
                  {isPaidUser ? (
                  <ScrollView 
                    horizontal 
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterScroll}
                  >
                    {FILTER_KEYS.calories.map((optionKey) => {
                      const isActive = selectedFilters.calories === optionKey;
                      return (
                        <TouchableOpacity
                          key={optionKey}
                          onPress={() => toggleFilter('calories', optionKey)}
                          style={[
                            styles.filterChip,
                            {
                              backgroundColor: isActive ? luxChipOn : luxChipOff,
                              borderColor: isActive ? luxRingOn : luxRingOff,
                            },
                          ]}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              { color: isActive ? colors.text : colors.textSecondary },
                            ]}
                          >
                            {t(`recipes.filters.caloriesOptions.${optionKey}`)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                  ) : (
                    <TouchableOpacity activeOpacity={0.8} onPress={() => (navigation as any).navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.filter_calories', requiredPlan: 'standard' })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 }}>
                      <HoloHologram size={28} intensity={0.7} interactive={false} animationState="idle" />
                      <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 13 }}>{t('pricing.upgradePlan', 'Покращити план!')}</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Exclude Ingredients - optional text input */}
                <View style={styles.filterGroup}>
                  <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
                    {t('recipes.filters.excludeIngredients')}
                  </Text>
                  <TextInput
                    style={[
                      styles.excludeInput,
                      { 
                        color: colors.text,
                        backgroundColor: chipSurface,
                        borderColor: excludeIngredients.trim() ? luxRingOn : luxRingOff,
                      },
                    ]}
                    placeholder={t('recipes.filters.excludePlaceholder')}
                    placeholderTextColor={colors.textSecondary}
                    value={excludeIngredients}
                    onChangeText={setExcludeIngredients}
                  />
                </View>
                
                {/* Generate Recipes Button - appears when filters are active */}
                {/* Works exactly like AI Suggestions but with filters applied */}
                {hasActiveFilters && (
                  <TouchableOpacity
                    style={[
                      styles.generateRecipesButton,
                      { 
                        backgroundColor: colors.deepTurquoise,
                        ...shadowStyles.glowTurquoise,
                      },
                    ]}
                    onPress={async () => {
                      await handleSearchRecipes();
                      // Straight down to the results after Apply (26 Nov 2026).
                      openLibraryFold(true);
                    }}
                    disabled={isGenerating || isLoading}
                    activeOpacity={0.8}
                  >
                    {(isGenerating || isLoading) ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="sparkles" size={20} color="#FFFFFF" />
                        <Text style={styles.generateRecipesButtonText}>
                          {t('selectedItems.applyFilters')}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
            </View>
          </ScrollView>
        </LuxSheet>
        {/* Yours filters (27 Nov 2026): the same sheet and lux chips as the main Filters. */}
        <LuxSheet visible={yoursPanel} onClose={() => setYoursPanel(false)} testID="recipes-yours-sheet">
          <ScrollView style={{ maxHeight: 600 }} showsVerticalScrollIndicator={false}>
            <View style={styles.filtersHeader}>
              <Text style={[styles.filtersTitle, { color: colors.text }]}>{t('selectedItems.filters')}</Text>
              {yoursActive > 0 ? (
                <TouchableOpacity onPress={() => { setYoursMeal(null); setYoursKcal(null); setYoursCuisine(null); setYoursSort('new'); }} style={styles.clearFiltersButton} testID="recipes-yours-clear">
                  <Text style={[styles.clearFiltersText, { color: colors.deepTurquoise }]}>{t('selectedItems.clearAll')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {([
              ['meal', t('recipes.filters.mealType'), (['breakfast', 'lunch', 'dinner', 'snack', 'dessert'] as const).map((k) => ({ k, label: t(`recipes.filters.mealTypeOptions.${k}`), on: yoursMeal === k, set: () => setYoursMeal(yoursMeal === k ? null : k) }))],
              ['kcal', t('yours.kcal'), [300, 500, 700].map((n) => ({ k: String(n), label: `≤ ${n} kcal`, on: yoursKcal === n, set: () => setYoursKcal(yoursKcal === n ? null : n) }))],
              ...(yoursCuisines.length > 0 ? [['cuisine', t('recipes.filters.cuisine'), yoursCuisines.map(([k, label]) => ({ k, label, on: yoursCuisine === k, set: () => setYoursCuisine(yoursCuisine === k ? null : k) }))]] : []),
              ['sort', t('yours.sort'), (['new', 'kcal', 'time'] as const).map((k) => ({ k, label: t(`yours.sort_${k}`), on: yoursSort === k, set: () => setYoursSort(k) }))],
            ] as [string, string, { k: string; label: string; on: boolean; set: () => void }[]][]).map(([id, title, opts]) => (
              <View key={id} style={styles.filterGroup}>
                <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>{title}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
                  {opts.map((o) => (
                    <TouchableOpacity
                      key={o.k}
                      onPress={() => { o.set(); setDisplayedRecipeCount(20); }}
                      style={[styles.filterChip, { backgroundColor: o.on ? luxChipOn : luxChipOff, borderColor: o.on ? luxRingOn : luxRingOff }]}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityState={{ selected: o.on }}
                      testID={`recipes-yours-${id}-${o.k}`}
                    >
                      <Text style={[styles.filterChipText, { color: o.on ? colors.text : colors.textSecondary }]}>{o.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            ))}
          </ScrollView>
        </LuxSheet>
        </SafeAreaView>
        <TrainerBubbleHost page={{ place: 'recipes' }} />
      </ScreenBackground>

      <HoloScanLoadingOverlay
        visible={isGenerating}
        context="recipe"
        cuisine={generatingCuisine ?? undefined}
        mainText={t('recipe.loading.creating', 'Holo finding recipes for you')}
        imageSource={require('@/assets/holo/holo_chef.png')}
      />

      <AddToPlanModal
        visible={planModalRecipe !== null}
        recipe={planModalRecipe}
        onClose={() => setPlanModalRecipe(null)}
      />

      <CuisinePickerSheet
        visible={cuisinePickerVisible}
        availableCuisines={availableCuisines}
        initialSelected={cuisineFilter}
        onApply={handleApplyCuisines}
        onClose={() => setCuisinePickerVisible(false)}
      />

      </AnimatedTabScreen>
  );
};

interface MetaBadgeProps {
  icon: string;
  label: React.ReactNode;
  color: string;
}

const MetaBadge: React.FC<MetaBadgeProps> = React.memo(({ icon, label, color }) => {
  const borderColor = color + '40';
  return (
    <View style={[styles.metaBadge, { borderColor }]}>
      <Ionicons name={icon as any} size={14} color={color} />
      {typeof label === 'string' || typeof label === 'number' ? (
        // numberOfLines={1} keeps the label on a single line at its full
        // intrinsic width so Android never clips the trailing word ("білок")
        // — the badge wraps as a whole unit instead of the text being cut.
        <Text style={[styles.metaBadgeText, { color }]} numberOfLines={1}>{label}</Text>
      ) : (
        label
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  // S17 (recipes_v2): active entry-card filter row. New element, no existing style changed.
  sourceRow: { gap: 8, paddingTop: 12, paddingRight: 8 },
  yoursFilterBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  yoursPanel: { marginTop: 10, gap: 12 },
  yoursGroup: { gap: 8 },
  yoursGroupTitle: { fontSize: 12, letterSpacing: 1.6, textTransform: 'uppercase', fontWeight: '600' },
  yoursOpts: { gap: 8, paddingRight: 8 },
  yoursClear: { alignSelf: 'flex-start', paddingVertical: 4 },
  sourceChip: { paddingHorizontal: 14, height: 34, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  sourceChipText: { fontSize: 14, letterSpacing: 0.2 },
  v2FilterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  libraryToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginBottom: 4 },
  libraryTitle: { fontSize: 11, fontWeight: '600', letterSpacing: 2.5, textTransform: 'uppercase' },
  libraryAction: { flexDirection: 'row', alignItems: 'center' },
  libraryActionText: { fontSize: 13, fontWeight: '500' },
  luxSearch: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, borderRadius: 999, borderWidth: 1, paddingHorizontal: 18 },
  luxSearchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  lensWrap: { marginBottom: 20 },
  fridgeHead: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 22, borderWidth: 1, marginBottom: 14 },
  fridgeHeadPhoto: { width: 56, height: 56, borderRadius: 14 },
  fridgeHeadTitle: { fontSize: 16, fontWeight: '600' },
  fridgeHeadSub: { fontSize: 12, marginTop: 3 },
  v2FilterText: { ...textStyles.caption },
  // The sentence wraps instead of pushing "Clear" off the screen (German "…höchstens zwei Zutaten zum Nachkaufen." showed "Zur", 13 Oct).
  v2FilterLabel: { flex: 1 },
  v2FilterClear: { minHeight: 32, justifyContent: 'center', paddingHorizontal: spacing.xs },
  keyboardAvoid: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    // SafeAreaView already handles the device inset, so only small breathing room is needed.
    paddingTop: spacing.md,
    paddingBottom: spacing['4xl'] + 100, // Extra padding to ensure full scroll
  },
  header: {
    marginBottom: 0,
    minHeight: 48,
    justifyContent: 'center',
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerText: {
    flex: 1,
    marginRight: 10,
  },
  familyToggleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    gap: 5,
    borderWidth: 1,
    marginLeft: spacing.sm,
  },
  familyToggleLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  kicker: {
    ...textStyles.caption,
    textTransform: 'uppercase',
    letterSpacing: 2.5,
    marginBottom: spacing.xs / 2,
    fontWeight: '600',
    opacity: 0.85,
  },
  title: {
    ...textStyles.h2,
    fontSize: 22,
    fontWeight: '600',
  },
  subtitle: {
    ...textStyles.body,
    fontSize: 14,
  },
  searchCard: {
    marginBottom: spacing.lg,
    borderRadius: 24,
  },
  searchRowContainer: {
    flexDirection: 'row',
    gap: spacing.base,
    marginBottom: spacing.md, // Reduced from lg
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    ...(Platform.OS === 'android' ? { height: 56 } : { paddingVertical: spacing.base }),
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
    marginBottom: spacing['2xl'],
  },
  filtersCard: {
    borderRadius: 24,
  },
  filtersHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  filtersTitle: {
    ...textStyles.h3,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  clearFiltersButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.base,
  },
  clearFiltersText: {
    ...textStyles.caption,
    fontWeight: '600',
  },
  searchInput: {
    flex: 1,
    marginLeft: spacing.base,
    fontSize: 16,
    fontWeight: '400',
    ...(Platform.OS === 'android' ? { textAlignVertical: 'center', includeFontPadding: false } : {}),
  },
  searchActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  searchActionButton: {
    padding: spacing.xs / 2,
  },
  searchSubmitButton: {
    marginLeft: spacing.xs / 2,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    gap: spacing.sm,
  },
  actionButtonPrimary: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 180,
    borderRadius: 22,
  },
  actionButtonSecondary: {
    // Size to its content so the full "Cuisines" label is always visible at
    // full text size; the primary button flex-grows to fill the rest of the row.
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
  },
  actionButtonInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 22,
    minHeight: Platform.OS === 'android' ? 46 : 40,
  },
  actionButtonTextPrimary: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 16,
    letterSpacing: 0.4,
    textAlign: 'center',
    flexShrink: 1,
  },
  cuisineButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 22,
    minHeight: Platform.OS === 'android' ? 46 : 40,
    borderWidth: 1,
  },
  cuisineButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  cuisineButtonText: {
    fontWeight: '600',
    fontSize: 16,
    letterSpacing: 0.4,
    textAlign: 'center',
    flexShrink: 1,
  },
  cuisineClearButton: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 16,
    gap: spacing.xs,
  },
  aiButtonText: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  aiButtonFullWidth: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 16,
    minHeight: 48,
  },
  aiButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  aiButtonTextWrapper: {
    flexShrink: 1,
  },
  aiButtonFullWidthText: {
    fontWeight: '600',
    fontSize: 16,
    letterSpacing: 0.5,
  },
  customButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 16,
    gap: spacing.xs,
  },
  customButtonText: {
    ...textStyles.body,
    fontWeight: '600',
    fontSize: 16,
  },
  fridgeToggle: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 20 },
  fridgeToggleText: { flex: 1, minWidth: 0 },
  fridgeToggleTitle: { fontSize: 15, fontWeight: '600' },
  fridgeToggleSub: { fontSize: 12, marginTop: 2 },
  fridgeToggleDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  filterGroup: {
    marginBottom: spacing['2xl'],
  },
  filterLabel: {
    ...textStyles.body,
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 14,
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  filterScroll: {
    paddingRight: layout.screenPaddingLarge,
  },
  filterChip: {
    paddingHorizontal: 16,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    marginRight: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterChipText: {
    ...textStyles.caption,
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  servingsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  servingsButton: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
    minWidth: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  servingsButtonText: {
    ...textStyles.caption,
    fontWeight: '600',
  },
  budgetContainer: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  budgetButton: {
    flex: 1,
    paddingVertical: spacing.base,
    borderRadius: 16,
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  budgetLabel: {
    ...textStyles.caption,
    fontWeight: '600',
    fontSize: 12,
  },
  excludeInput: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm + 2,
    borderRadius: 16,
    borderWidth: Platform.OS === 'android' ? 0 : 1.5,
    fontSize: 14,
    fontWeight: '400',
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: spacing['4xl'],
  },
  loadingText: {
    ...textStyles.body,
    marginTop: spacing.lg,
    fontSize: 14,
    fontWeight: '600',
  },
  loadingSubtext: {
    ...textStyles.caption,
    marginTop: spacing.xs,
    fontSize: 12,
    opacity: 0.7,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['4xl'],
    paddingHorizontal: layout.screenPaddingLarge,
  },
  emptyText: {
    ...textStyles.h3,
    marginTop: spacing.lg,
    fontSize: 18,
    fontWeight: '600',
  },
  emptySubtext: {
    ...textStyles.body,
    marginTop: spacing.sm,
    fontSize: 14,
    textAlign: 'center',
    opacity: 0.7,
  },
  // 18 Nov 2026: one rhythm on the page — 20 pt between blocks, like search → section chips.
  recipeList: {
    marginTop: 0,
  } as any,
  recipeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  // The grid's row gap, now between the list's rows.
  recipeRowGap: {
    height: spacing.md,
  },
  recipeCardWrapper: {
    marginBottom: spacing.lg,
  },
  recipeCard: {
    borderRadius: 24,
    overflow: 'hidden',
  },
  tabsContainer: {
    flexDirection: 'row',
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  tabActive: {
    backgroundColor: 'rgba(50, 192, 181, 0.1)',
  },
  tabText: {
    ...textStyles.body,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
  recipeImageContainer: {
    position: 'relative',
  },
  recipeImage: {
    // Use a FIXED aspect ratio (not one derived from SCREEN_WIDTH) so the photo
    // is framed identically on every device. Tying it to screen width made wider
    // phones crop the top/bottom of the dish and zoom in. 1.6 shows the full
    // photo like the reference design.
    width: '100%',
    aspectRatio: 1.6,
    // Neutral surface shown while the remote image decodes so Android cards
    // don't flash blank during loading.
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  recipeImagePlaceholder: {
    aspectRatio: 1.6, // Match recipeImage framing on every device
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  favoriteButton: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  planButton: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md + 48,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  recipeContent: {
    padding: spacing.lg,
  },
  recipeTitle: {
    ...textStyles.h3,
    fontSize: 19,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  recipeDescription: {
    ...textStyles.body,
    fontSize: 14,
    marginBottom: spacing.lg,
  },
  recipeMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    // Space badges with per-item margins instead of `gap`. On some real Android
    // devices `gap` + `flexWrap` miscounts the row width, so the last badge on a
    // line overflows past the (overflow:hidden) card edge and its trailing word
    // ("білок") gets clipped. Margins make the wrap math correct.
    marginBottom: spacing.lg - spacing.sm,
  } as any,
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    gap: spacing.xs,
    marginRight: spacing.sm,
    marginBottom: spacing.sm,
    // Keep each badge at its full intrinsic width so it wraps to the next line
    // as a whole unit rather than being compressed until Android clips its
    // trailing word.
    flexShrink: 0,
  },
  metaBadgeText: {
    ...textStyles.caption,
    fontWeight: '500',
    fontSize: 11,
  },
  recipeFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  recipeFooterButtons: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
  },
  generateRecipeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.base,
    borderRadius: 12,
    gap: spacing.xs / 2,
    minHeight: 36,
  },
  generateRecipeButtonText: {
    ...textStyles.caption,
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 12,
  },
  usesBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.base,
    borderRadius: 12,
    gap: spacing.xs,
  },
  usesBadgeText: {
    ...textStyles.caption,
    fontWeight: '600',
    fontSize: 11,
    textAlign: 'center',
  },
  recipeButton: {
    minWidth: 120,
  },
  emptyCard: {
    borderRadius: 24,
    marginTop: spacing.xl,
  },
  emptyContent: {
    alignItems: 'center',
  },
  emptyEmoji: {
    fontSize: 64,
    marginBottom: spacing.lg,
  },
  emptyTitle: {
    ...textStyles.body,
    fontSize: 19,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  emptySubtitle: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  emptyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.base + 4,
    paddingHorizontal: spacing['2xl'],
    borderRadius: 16,
    gap: spacing.sm,
  },
  emptyButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 16,
  },
  emptyGeneratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  emptyGeneratingText: {
    ...textStyles.body,
    fontSize: 14,
  },
  generateRecipesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.base + 2,
    paddingHorizontal: spacing.xl,
    borderRadius: 16,
    marginTop: spacing.base,
    minHeight: 48,
    gap: spacing.sm,
  },
  generateRecipesButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 16,
    letterSpacing: 0.5,
  },
  loadMoreContainer: {
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
    alignItems: 'center',
  },
  loadMoreButton: { height: 46, paddingHorizontal: 28, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center', minWidth: 180 },
  loadMoreButtonText: { fontSize: 15, fontWeight: '500' },
  loadMoreSubtext: {
    ...textStyles.caption,
    color: '#FFFFFF',
    fontSize: 12,
    marginTop: spacing.xs / 2,
    opacity: 0.9,
  },
  titleLux: { fontSize: 30, fontWeight: '600', letterSpacing: -0.4 },
  headerBtns: { flexDirection: 'row', gap: 8 },
  roundBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#262828', backgroundColor: 'rgba(255,255,255,0.03)', alignItems: 'center', justifyContent: 'center' },
  sectionChipsWrap: { marginTop: 16, marginBottom: 20, marginHorizontal: -layout.screenPaddingLarge, flexGrow: 0 },
  sectionChips: { gap: 8, paddingHorizontal: layout.screenPaddingLarge, paddingBottom: 4 },
  sectionChip: { height: 34, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: '#262828', backgroundColor: 'rgba(255,255,255,0.03)', justifyContent: 'center' },
  sectionChipOn: { borderColor: 'rgba(46,196,182,0.5)', backgroundColor: 'rgba(46,196,182,0.16)' },
  sectionChipGold: { borderColor: 'rgba(217,192,138,0.30)' },
  sectionChipGoldOn: { borderColor: 'rgba(217,192,138,0.55)', backgroundColor: 'rgba(217,192,138,0.10)' },
  sectionChipText: { fontSize: 13 },
  // Light theme (18 Nov 2026, Mariia): ivory glass, hairline borders, ink that reads.
  roundBtnLight: { borderColor: 'rgba(20,22,21,0.08)', backgroundColor: 'rgba(255,255,255,0.78)', shadowColor: '#141615', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  sectionChipLight: { borderColor: 'rgba(20,22,21,0.08)', backgroundColor: 'rgba(255,255,255,0.72)' },
  sectionChipOnLight: { borderColor: 'rgba(31,168,155,0.38)', backgroundColor: 'rgba(31,168,155,0.10)' },
  // 20 Nov (Mariia): no gold in light — The Chef's Table chip reads like the others.
  sectionChipGoldLight: { borderColor: 'rgba(20,22,21,0.08)', backgroundColor: 'rgba(255,255,255,0.72)' },
  sectionChipGoldOnLight: { borderColor: 'rgba(31,168,155,0.38)', backgroundColor: 'rgba(31,168,155,0.10)' },
});

const RecipeRowGap = () => <View style={styles.recipeRowGap} />;
/** The list's header sits below the content's top padding; layout `y` inside it starts there. */
const LIST_HEADER_TOP = styles.content.paddingTop as number;
