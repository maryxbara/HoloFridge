/**
 * Cooking Plan View
 * Weekly menu plan: shows the recipes the user has planned ("chosen") to cook
 * for each day of the week. Premium / Family feature.
 */

import { useUserCurrency } from '@/achievements/useSavingsCurrency';
import React from 'react';
import { LineIcon } from '@/components/lux/LineIcon';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  UIManager,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { holoAlert } from '@/store/useHoloPromptStore';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useTheme } from '@/hooks/useTheme';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { spacing, textStyles, layout } from '@/theme';
import { useRecipeStore } from '@/store/useRecipeStore';
import { useUserStore } from '@/store/useUserStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useAuthStore } from '@/store/useAuthStore';
import { holoToast } from '@/store/useHoloToastStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { convertAndFormat } from '@/utils/currencyConversion';
import { useRecipeNameTranslation } from '@/hooks/useRecipeNameTranslation';
import { useLocalizedRecipes } from '@/hooks/useLocalizedRecipes';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { getHoloChefImage, getHoloChefContentPosition } from '@/utils/holoChefImages';
import { useKcalStore } from '@/kcal/useKcalStore';
import { localDate, newIdempotencyKey } from '@/kcal/helpers';
import { usePlanStore } from '@/plan/usePlanStore';
import { dateForWeekday, mirrorWeekToCookingPlan } from '@/plan/mirrorToCookingPlan';
import { cardKcalPer100g, kcalToGoal, sumNutrition, useLibraryNutritionStore, type LibraryNutrition } from './planKcal';
import { getCoverThumbnailImageUrl } from '@/services/api';
import { getShoppingCategoryFromIngredient } from '@/utils/shoppingCategory';
import { toShoppingQuantity } from '@/utils/recipeShoppingQuantity';
import {
  collectMissingPlanIngredients,
  type PlanShoppingIngredient,
} from '@/utils/planShoppingIngredients';
import {
  useCookingPlanStore,
  PLAN_DAYS,
  MEAL_SLOTS,
  defaultMealSlot,
  isMealSlot,
  type MealSlot,
  type PlanDay,
  type PlannedRecipe,
} from '@/store/useCookingPlanStore';
import {
  HoloPickModal,
  useHoloPickStore,
  type HoloPickCandidateView,
  type HoloPickWeightInput,
} from '@/features/holoPick';
import { recipeTitle } from '@/utils/recipeTitle';
import { TourAnchor } from '@/features/tour/TourAnchor';

// Plain Holo artwork for the unselected pick toggle (the glowing hologram is
// reserved for the selected state).
const HOLO_PNG = require('@/assets/holo/holo_chef.png');

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// JS getDay(): 0=Sun..6=Sat → PlanDay
const JS_DAYS: PlanDay[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const todayPlanDay = (): PlanDay => JS_DAYS[new Date().getDay()];


/**
 * The servings stored on a plan entry, or null when it has none.
 *
 * Read defensively: `cooking_plan_entries.servings` is nullable and older
 * entries (plus any cache written before the column existed) simply have no
 * value, in which case callers fall back to the Default Servings setting.
 */
const entryServings = (entry: PlannedRecipe): number | null => {
  const raw = Number(entry.servings);
  return Number.isFinite(raw) && raw > 0 ? raw : null;
};

interface PlanTotals {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  cost: number;
  hasCost: boolean;
  /** Dishes that had a number, out of all dishes on the day. */
  counted: number;
  total: number;
}

// Aggregate nutrition + cost across a set of planned entries.
//
// One planned dish is one serving (10 Oct). The figures come from the recipe
// library's database-computed per-serving row when it has one, else from the
// per-serving fields stored on the recipe (every write path divides by
// servings first), see `planKcal.ts`. Cost is the stored per-serving price.
const computePlanTotals = (entries: PlannedRecipe[], library: LibraryNutrition): PlanTotals => {
  const recipes = entries
    .filter((entry) => entry.recipe)
    .map((entry) => ({ ...entry.recipe, id: entry.recipe.id || entry.recipeId }));
  const sum = sumNutrition(recipes, library);
  const totals: PlanTotals = {
    calories: sum.kcal,
    protein: sum.protein,
    carbs: sum.carbs,
    fats: sum.fat,
    cost: 0,
    hasCost: false,
    counted: sum.counted,
    total: sum.total,
  };
  recipes.forEach((recipe) => {
    const cost = recipe.costPerServing ?? recipe.cost_per_serving;
    if (typeof cost === 'number' && cost > 0) {
      totals.cost += cost;
      totals.hasCost = true;
    }
  });
  return totals;
};

export interface CookingPlanViewProps {
  /** "+ Add" on an empty meal: the library filtered to that meal. */
  onAddForSlot?: (slot: MealSlot) => void;
}

export const CookingPlanView: React.FC<CookingPlanViewProps> = ({ onAddForSlot }) => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const shadowStyles = theme.shadows;
  const plannedRecipes = useCookingPlanStore((s) => s.plannedRecipes);
  const removeEntry = useCookingPlanStore((s) => s.removeEntry);
  const setEntrySlot = useCookingPlanStore((s) => s.setEntrySlot);
  // The card whose meal chips are open (one at a time).
  const [slotPickerFor, setSlotPickerFor] = React.useState<string | null>(null);
  const clearDay = useCookingPlanStore((s) => s.clearDay);
  const clearAll = useCookingPlanStore((s) => s.clearAll);

  /**
   * Wipe the whole plan. Clearing one day is a small, obvious undo-by-hand, but
   * this throws away a week of choices, so it asks first — the same destructive
   * confirmation the shopping list uses for its own clear.
   */
  const handleClearPlan = React.useCallback(() => {
    holoAlert(
      t('recipesScreen.mealPlan.clearPlanTitle'),
      t('recipesScreen.mealPlan.clearPlanMessage'),
      [
        { text: t('recipesScreen.mealPlan.clearPlanCancel'), style: 'cancel' },
        {
          text: t('recipesScreen.mealPlan.clearPlanConfirm'),
          style: 'destructive',
          onPress: () => clearAll(),
        },
      ]
    );
  }, [clearAll, t]);
  const maybeAutoClear = useCookingPlanStore((s) => s.maybeAutoClear);
  const fetchPlan = useCookingPlanStore((s) => s.fetchPlan);
  const setCurrentRecipe = useRecipeStore((s) => s.setCurrentRecipe);
  const userCurrencyCode = useUserCurrency();
  const userDefaultServings = useUserStore((s) => s.settings.defaultServings);

  // Shopping-list export: gather a day's / the week's missing ingredients.
  const inventoryItems = useInventoryStore((s) => s.items);
  const showFamilyItems = useFamilyStore((s) => s.showFamilyItems);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const addShoppingItem = useShoppingListStore((s) => s.addItem);
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const createList = useShoppingListStore((s) => s.createList);
  const handleShoppingLimit = useShoppingLimitGate();
  const user = useAuthStore((s) => s.user);
  const { getTranslatedName } = useProductTranslation([]);
  const { formatWithUnit } = useMeasurementSystem();
  const [isAddingToShopping, setIsAddingToShopping] = React.useState(false);

  // Shared family plan (mirrors the shared shopping list): other members' plan
  // entries are merged in — read-only — when the Family toggle is on. The
  // toggle control itself lives in the Recipes header (top-right, Plan tab).
  const familyCookingPlan = useFamilyStore((s) => s.familyCookingPlan);
  const showFamilyCookingPlan = useFamilyStore((s) => s.showFamilyCookingPlan);
  const fetchFamilyCookingPlan = useFamilyStore((s) => s.fetchFamilyCookingPlan);

  // Run the weekly auto-clear check whenever the plan is opened.
  React.useEffect(() => {
    maybeAutoClear();
  }, [maybeAutoClear]);

  // Sync the plan on focus (own entries + family entries when toggled on),
  // mirroring the shopping list's focus-refresh sync.
  useFocusEffect(
    React.useCallback(() => {
      if (user) {
        fetchPlan();
        if (showFamilyCookingPlan) fetchFamilyCookingPlan();
      }
    }, [user, fetchPlan, fetchFamilyCookingPlan, showFamilyCookingPlan])
  );

  const [selectedDay, setSelectedDay] = React.useState<PlanDay>(todayPlanDay());
  const today = todayPlanDay();

  // Auto-centre the day strip on "today" the first time it lays out, so the
  // current day is visible in the middle without the user scrolling.
  const dayScrollRef = React.useRef<ScrollView>(null);
  const dayLayouts = React.useRef<Record<string, { x: number; width: number }>>({});
  const dayStripWidth = React.useRef(0);
  const didCenterToday = React.useRef(false);
  const centerToday = React.useCallback(() => {
    if (didCenterToday.current) return;
    const layout = dayLayouts.current[today];
    if (!layout || dayStripWidth.current === 0) return;
    didCenterToday.current = true;
    const offset = Math.max(0, layout.x + layout.width / 2 - dayStripWidth.current / 2);
    dayScrollRef.current?.scrollTo({ x: offset, animated: false });
  }, [today]);

  // ─── "Holo picks the winner" (local mini-moment) ──────────────────────────
  // Base feature gating: this view only renders inside the Plan tab, which is
  // already gated to premium (isPremium) in RecipesScreen — so the whole
  // feature inherits that gate. Family member attribution below is shown only
  // when it actually exists on the winning entry (shared group entries),
  // mirroring how the rest of the plan surfaces attribution (family-group
  // membership + share toggle) rather than a plan-tier check.
  // The user marks which recipes to include via a per-card toggle icon (like the
  // favorite heart) — no separate select "mode".
  const [selectedEntryIds, setSelectedEntryIds] = React.useState<Set<string>>(
    new Set()
  );
  const [pickModalVisible, setPickModalVisible] = React.useState(false);
  // Which of the three minimalist icon panels (if any) is open for the day.
  const [activePanel, setActivePanel] = React.useState<'none' | 'totals' | 'shop'>(
    'none'
  );
  const setHoloPick = useHoloPickStore((s) => s.setPick);
  const holoPicksByDay = useHoloPickStore((s) => s.picksByDay);
  const holoPickEntryId = holoPicksByDay[selectedDay];

  // Leaving a day / exiting the plan drops any in-progress selection / panel.
  React.useEffect(() => {
    setSelectedEntryIds(new Set());
    setActivePanel('none');
  }, [selectedDay]);

  const togglePanel = (panel: 'totals' | 'shop') =>
    setActivePanel((cur) => (cur === panel ? 'none' : panel));

  // Translate planned recipe titles into the user's chosen language. The plan
  // stores a snapshot of the recipe (whatever language it was added in), so
  // resolve the translated name by recipe id / original title.
  // Family entries only contribute to the view (and translation) when merged in.
  const mergedFamilyEntries = React.useMemo(
    () => (showFamilyCookingPlan ? familyCookingPlan : []),
    [showFamilyCookingPlan, familyCookingPlan]
  );

  const recipeIds = React.useMemo(
    () => [
      ...plannedRecipes.map((p) => p.recipeId),
      ...mergedFamilyEntries.map((e) => e.recipe_id),
    ],
    [plannedRecipes, mergedFamilyEntries]
  );
  const recipeFallbackNames = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const p of plannedRecipes) {
      if (p.recipeId && p.recipe?.title) map.set(p.recipeId, p.recipe.title);
    }
    for (const e of mergedFamilyEntries) {
      if (e.recipe_id && e.recipe?.title && !map.has(e.recipe_id)) {
        map.set(e.recipe_id, e.recipe.title);
      }
    }
    return map;
  }, [plannedRecipes, mergedFamilyEntries]);
  const { getTranslatedRecipeName } = useRecipeNameTranslation(
    recipeIds,
    recipeFallbackNames
  );

  // Day-chip badges reflect what is visible: own entries always, plus family
  // entries when the toggle is on (kcal totals stay own-only regardless).
  const countsByDay = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of plannedRecipes) counts[p.day] = (counts[p.day] || 0) + 1;
    for (const e of mergedFamilyEntries) counts[e.day] = (counts[e.day] || 0) + 1;
    return counts;
  }, [plannedRecipes, mergedFamilyEntries]);

  // Own entries for the selected day — used for kcal totals and the shopping
  // export (both stay own-only, unchanged from before).
  const dayRecipes = React.useMemo(
    () =>
      plannedRecipes
        .filter((p) => p.day === selectedDay)
        .sort((a, b) => a.addedAt - b.addedAt),
    [plannedRecipes, selectedDay]
  );

  // A plan entry stores the recipe itself, in the language it was added in, and
  // a title translation only reaches the title. So a day holding a family
  // member's recipe is a day in two languages the moment it is opened: the
  // ingredient names resolve through the product catalog into the reader's
  // language while the steps stay as they were written. Reading the whole stored
  // recipe in the app's language is what makes it one language again.
  const dayEntryRecipes = React.useMemo(() => {
    const own = dayRecipes.map((e) => e.recipe);
    const family = mergedFamilyEntries
      .filter((e) => e.day === selectedDay)
      .map((e) => e.recipe);
    return [...own, ...family].filter(Boolean);
  }, [dayRecipes, mergedFamilyEntries, selectedDay]);
  const { localizeRecipe } = useLocalizedRecipes(dayEntryRecipes);

  // Merged list actually rendered as cards: own + family (read-only) for the day.
  const dayEntries = React.useMemo(() => {
    const own = dayRecipes.map((e) => ({
      entryId: e.entryId,
      recipeId: e.recipeId,
      recipe: localizeRecipe(e.recipe),
      servings: entryServings(e) ?? undefined,
      // Entries planned without a meal sit under the recipe's own type.
      mealSlot: e.mealSlot ?? defaultMealSlot(e.recipe),
      addedAt: e.addedAt,
      isFamily: false,
      memberName: undefined as string | undefined,
    }));
    const family = mergedFamilyEntries
      .filter((e) => e.day === selectedDay)
      .map((e) => ({
        entryId: `family_${e.id}`,
        recipeId: e.recipe_id,
        recipe: localizeRecipe(e.recipe),
        // Another member's entry is read-only, so it never carries an override.
        servings: undefined as number | undefined,
        mealSlot: isMealSlot(e.meal_slot) ? e.meal_slot : defaultMealSlot(e.recipe),
        addedAt: e.added_at,
        isFamily: true,
        // "Added by {first name}" — mirrors the shopping list attribution.
        memberName: (e.member_name || '').split(' ')[0] || e.member_name,
      }));
    return [...own, ...family].sort((a, b) => a.addedAt - b.addedAt);
  }, [dayRecipes, mergedFamilyEntries, selectedDay, localizeRecipe]);

  // The day by meal: entries with no meal at all first (no header), then
  // Breakfast · Lunch · Dinner · Snack, empty meals included.
  const dayGroups = React.useMemo(
    () => [
      { slot: null as MealSlot | null, entries: dayEntries.filter((e) => !e.mealSlot) },
      ...MEAL_SLOTS.map((slot) => ({ slot: slot as MealSlot | null, entries: dayEntries.filter((e) => e.mealSlot === slot) })),
    ],
    [dayEntries]
  );

  React.useEffect(() => {
    setSlotPickerFor(null);
  }, [selectedDay]);

  // The library's computed per-serving nutrition for the day's dishes (10 Oct).
  const libraryNutrition = useLibraryNutritionStore((s) => s.byId);
  const loadLibraryNutrition = useLibraryNutritionStore((s) => s.load);
  React.useEffect(() => {
    const ids = dayEntries.map((e) => e.recipeId).filter(Boolean);
    if (ids.length) loadLibraryNutrition(ids).catch(() => {});
  }, [dayEntries, loadLibraryNutrition]);
  const dayTotals = React.useMemo(
    () => computePlanTotals(dayRecipes, libraryNutrition),
    [dayRecipes, libraryNutrition]
  );
  // The goal the kcal widget shows; the day is read against it.
  const kcalGoal = useKcalStore((s) => s.goal);
  const kcalLeft = kcalToGoal(dayTotals.calories, kcalGoal?.kcal_target);

  // Holo picks the selected day or the whole week from the library (10 Oct);
  // the server's plan is then written into this plan, replacing own dishes on
  // those weekdays and meals. Premium; nothing changes before the tap.
  const [planning, setPlanning] = React.useState<null | 'day' | 'week'>(null);
  const planWithHolo = React.useCallback(
    async (scope: 'day' | 'week') => {
      if (planning) return;
      setPlanning(scope);
      try {
        const date = dateForWeekday(selectedDay);
        const plan = usePlanStore.getState();
        const res = scope === 'week' ? await plan.generate(localDate(), newIdempotencyKey()) : await plan.generateDay(date, newIdempotencyKey());
        if (!res.ok) {
          if (res.reason === 'locked') {
            if (res.message?.toLowerCase().includes('consent')) navigation.navigate('AIConsent');
            else navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'widget_meal_plan', requiredPlan: 'premium' });
            return;
          }
          if (res.reason === 'unavailable') return holoToast.info(t('mealPlanV2.toast.no_inventory'));
          if (res.reason === 'rate_limited') return holoToast.info(t('mealPlanV2.toast.limit'));
          return holoToast.error(t('mealPlanV2.toast.failed'));
        }
        const meals = scope === 'week' ? res.plan.meals : res.plan.meals.filter((m) => m.date === date);
        await mirrorWeekToCookingPlan(meals, i18n.language);
        usePlanStore.getState().markMirrored(res.plan.id);
        holoToast.success(scope === 'week' ? t('mealPlanV2.toast.planned') : t('mealPlanV2.toast.planned_day'));
      } catch {
        holoToast.error(t('mealPlanV2.toast.failed'));
      } finally {
        setPlanning(null);
      }
    },
    [planning, selectedDay, navigation, t, i18n.language]
  );

  const hasAnyPlanned =
    plannedRecipes.length > 0 || mergedFamilyEntries.length > 0;

  // ─── Holo pick: local weighting from already-loaded inventory/expiry data ──
  // Reuses inventory the app has already loaded — no new pipeline, no network.
  const inventoryLookup = React.useMemo(
    () =>
      inventoryItems.map((i) => ({
        name: cleanIngredientName(i.name || '').toLowerCase(),
        exp: i.expiration_date,
      })),
    [inventoryItems]
  );

  const daysUntilExpiry = React.useCallback((iso: string | null): number | null => {
    if (!iso) return null;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.ceil((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  }, []);

  // Weight input: more matched ingredients + more expiring-soon matches → higher
  // weight. Unavailable data falls back to neutral (empty input).
  const buildWeightInput = React.useCallback(
    (recipe: PlannedRecipe['recipe']): HoloPickWeightInput => {
      const ings = Array.isArray(recipe?.ingredients) ? recipe.ingredients : [];
      const totalIngredients = ings.length;
      if (totalIngredients === 0) return {};
      let matchCount = 0;
      let expiringCount = 0;
      for (const ing of ings) {
        const raw = typeof ing === 'string' ? ing : ing?.name || '';
        const name = cleanIngredientName(raw).toLowerCase();
        if (!name) continue;
        const hit = inventoryLookup.find(
          (inv) => inv.name && (inv.name.includes(name) || name.includes(inv.name))
        );
        if (hit) {
          matchCount++;
          const days = daysUntilExpiry(hit.exp);
          if (days !== null && days <= 3) expiringCount++;
        }
      }
      return { matchCount, totalIngredients, expiringCount };
    },
    [inventoryLookup, daysUntilExpiry]
  );

  const pickCandidates = React.useMemo<HoloPickCandidateView[]>(() => {
    return dayEntries
      .filter((e) => selectedEntryIds.has(e.entryId))
      .map((e) => ({
        entryId: e.entryId,
        recipeId: e.recipeId,
        title: getTranslatedRecipeName(e.recipeId, e.recipe.title),
        imageUrl: e.recipe.image_url,
        isFamily: e.isFamily,
        memberName: e.memberName,
        weight: buildWeightInput(e.recipe),
      }));
  }, [dayEntries, selectedEntryIds, getTranslatedRecipeName, buildWeightInput]);

  // Holo can weigh up to 5 recipes at once — keep the draw focused.
  const MAX_HOLO_PICK = 5;
  const toggleSelectEntry = (entryId: string) => {
    setSelectedEntryIds((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) {
        next.delete(entryId);
      } else {
        if (next.size >= MAX_HOLO_PICK) {
          holoToast.info(t('holoPick.maxHint', { count: MAX_HOLO_PICK }), {
            title: t('holoPick.entry'),
            emoji: '✨',
          });
          return prev;
        }
        next.add(entryId);
      }
      return next;
    });
  };

  const handleHoloAccept = (entryId: string) => {
    setHoloPick(selectedDay, entryId);
    setPickModalVisible(false);
    setSelectedEntryIds(new Set());
  };

  const handleHoloChoicePress = () => {
    if (selectedEntryIds.size >= 2) {
      setActivePanel('none');
      setPickModalVisible(true);
    } else {
      // Nudge the user to mark the recipes they're torn between first.
      holoToast.info(t('holoPick.selectHint'), {
        title: t('holoPick.entry'),
        emoji: '✨',
      });
    }
  };

  const openRecipe = (
    entryRecipe: typeof plannedRecipes[number]['recipe'],
    recipeId: string,
    planEntryId?: string
  ) => {
    // Prefer the freshest, already-translated recipe from the store; fall back
    // to the stored snapshot but with its title translated to the user's language.
    const store = useRecipeStore.getState();
    const fresh =
      store.recipes.find((r) => r.id === recipeId) ||
      store.searchResults.find((r) => r.id === recipeId);
    if (fresh) {
      setCurrentRecipe(fresh);
    } else {
      const translatedTitle = getTranslatedRecipeName(recipeId, entryRecipe.title);
      setCurrentRecipe({ ...entryRecipe, title: translatedTitle });
    }
    navigation.navigate('RecipeDetail', { recipeId, planEntryId });
  };

  // ─── Add planned ingredients to the shopping list (day or whole week) ──────
  const performAddToShopping = async (missing: PlanShoppingIngredient[]) => {
    if (isAddingToShopping) return;
    setIsAddingToShopping(true);
    const toastId = holoToast.loading(
      t('holoToast.shopping.adding', 'Holo is adding to your shopping list')
    );
    try {
      // Get or create a shopping list.
      let listId = currentListId;
      if (!listId) {
        const userId = user?.id;
        listId = await createList('Shopping List', userId);
      }

      // addShoppingItem merges by name, so duplicates are never created.
      for (const ing of missing) {
        // Attribute the row to its source recipe so the shopping list shows the
        // exact recipe name and lets the user tap through to open it. Store a
        // translated, truncated title (same format the shopping list uses).
        const recipeId = ing.recipeId || null;
        let recipeName: string | null = null;
        if (recipeId) {
          const translatedTitle = getTranslatedRecipeName(
            recipeId,
            ing.recipeName || ''
          );
          recipeName = translatedTitle
            ? translatedTitle.length > 22
              ? translatedTitle.slice(0, 20).trimEnd() + '…'
              : translatedTitle
            : null;
        }
        // Ingredient amounts are already scaled to each recipe's planned
        // servings and aggregated across recipes; convert them to the whole
        // units the list stores so a week's worth doesn't collapse to "×1".
        const name = cleanIngredientName(ing.name);
        const aisle = getShoppingCategoryFromIngredient(name);
        const amount = toShoppingQuantity(name, ing.quantity, ing.unit, aisle);
        await addShoppingItem(listId, {
          name,
          quantity: amount.quantity,
          unit: amount.unit,
          aisle_category: aisle,
          is_checked: false,
          source: 'recipe',
          recipe_id: recipeId,
          recipe_name: recipeName,
        });
      }

      holoToast.success(
        t('holoToast.shopping.added', {
          count: missing.length,
          defaultValue: '{{count}} items added to your shopping list',
        }),
        {
          id: toastId,
          title: t('holoToast.title.success', 'All set!'),
          onPress: () =>
            (navigation as any).popTo('Main', { screen: 'ShoppingList' }),
        }
      );
    } catch (error) {
      if (handleShoppingLimit(error, { toastId })) return;
      console.error('Error adding plan to shopping list:', error);
      holoToast.error(
        t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"),
        { id: toastId, title: t('holoToast.title.error', 'Oops') }
      );
    } finally {
      setIsAddingToShopping(false);
    }
  };

  const handleAddToShopping = (scope: 'day' | 'week') => {
    if (isAddingToShopping) return;
    const entries = scope === 'day' ? dayRecipes : plannedRecipes;
    const inventoryNames = inventoryItems.map((i) => i.name);
    const familyNames =
      showFamilyItems ? familyItems.map((i) => i.name) : [];
    const missing = collectMissingPlanIngredients(
      entries.map((e) => ({ recipe: e.recipe, servings: entryServings(e) })),
      inventoryNames,
      familyNames,
      userDefaultServings
    );

    // Nothing missing → everything is already in the inventory.
    if (missing.length === 0) {
      holoAlert(
        t('recipesScreen.mealPlan.nothingToAddTitle'),
        t('recipesScreen.mealPlan.nothingToAddMessage'),
        [{ text: t('recipesScreen.mealPlan.confirmShoppingClose') }]
      );
      return;
    }

    // Show the scaled amount alongside each name so the confirmation lists the
    // same quantities the recipes ask for at the planned servings.
    const previewList = missing
      .map((ing) => {
        const label = getTranslatedName(ing.name);
        return ing.quantity && ing.unit
          ? `• ${label} (${formatWithUnit(ing.quantity, ing.unit)})`
          : `• ${label}`;
      })
      .join('\n');
    const title =
      scope === 'day'
        ? t('recipesScreen.mealPlan.confirmShoppingTitleDay', {
            day: t(`recipesScreen.mealPlan.days.${selectedDay}`),
          })
        : t('recipesScreen.mealPlan.confirmShoppingTitleWeek');
    const baseMessage = t('recipesScreen.mealPlan.confirmShoppingMessage', {
      count: missing.length,
    });
    holoAlert(
      title,
      previewList ? `${baseMessage}\n\n${previewList}` : baseMessage,
      [
        {
          text: t('recipesScreen.mealPlan.confirmShoppingCancel'),
          style: 'cancel',
        },
        {
          text: t('recipesScreen.mealPlan.confirmShoppingConfirm'),
          onPress: () => performAddToShopping(missing),
        },
      ]
    );
  };

  // Whole plan empty
  if (!hasAnyPlanned) {
    return (
      <View style={styles.container}>
        {renderDaySelector()}
        <Card style={[styles.emptyCard, shadowStyles.level1]} padding={spacing.lg}>
          <View style={styles.emptyContent}>
            {/* "🗓️" has no Holo emoji and drew two "?" boxes (18 Nov 2026): a calm line icon instead. */}
            <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: 'rgba(46,196,182,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
              <LineIcon name="cal" size={28} color={colors.deepTurquoise} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {t('recipesScreen.mealPlan.emptyTitle')}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              {t('recipesScreen.mealPlan.emptySubtitle')}
            </Text>
          </View>
        </Card>
      </View>
    );
  }

  function renderDaySelector() {
    return (
      <ScrollView
        ref={dayScrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.daySelector}
        onLayout={(e) => {
          dayStripWidth.current = e.nativeEvent.layout.width;
          centerToday();
        }}
      >
        {PLAN_DAYS.map((day) => {
          const isActive = selectedDay === day;
          const isToday = day === today;
          const count = countsByDay[day] || 0;
          return (
            <TouchableOpacity
              key={day}
              activeOpacity={0.8}
              onPress={() => setSelectedDay(day)}
              onLayout={(e) => {
                dayLayouts.current[day] = {
                  x: e.nativeEvent.layout.x,
                  width: e.nativeEvent.layout.width,
                };
                if (day === today) centerToday();
              }}
              style={[
                styles.dayChip,
                {
                  backgroundColor: isActive ? colors.deepTurquoise : colors.card,
                  borderColor: isActive
                    ? colors.deepTurquoise
                    : isToday
                    ? colors.deepTurquoise + '80'
                    : colors.cardBorder,
                  ...(isActive ? shadowStyles.glowTurquoise : {}),
                },
              ]}
            >
              <Text
                style={[
                  styles.dayChipText,
                  { color: isActive ? '#FFFFFF' : colors.text },
                ]}
              >
                {t(`recipesScreen.mealPlan.daysShort.${day}`)}
              </Text>
              {count > 0 && (
                <View
                  style={[
                    styles.dayChipBadge,
                    {
                      backgroundColor: isActive ? '#FFFFFF' : colors.deepTurquoise,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayChipBadgeText,
                      { color: isActive ? colors.deepTurquoise : '#FFFFFF' },
                    ]}
                  >
                    {count}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    );
  }

  function renderTotals(
    key: string,
    title: string,
    totals: PlanTotals,
    headerIcon: keyof typeof Ionicons.glyphMap
  ) {
    // Tapping the Daily total tab opens the full breakdown straight away —
    // no extra collapse/expand chevron.
    const isExpanded = true;
    const macros: {
      key: string;
      value: string;
      unit?: string;
      label: string;
      icon: keyof typeof Ionicons.glyphMap;
      color: string;
    }[] = [
      {
        key: 'calories',
        value: `${Math.round(totals.calories)}`,
        // The goal from the kcal widget, when there is one (10 Oct).
        unit: kcalGoal?.kcal_target ? ` / ${Math.round(kcalGoal.kcal_target)}` : undefined,
        label: t('recipeDetailScreen.nutritionLabels.kcal'),
        icon: 'flame',
        color: colors.warning,
      },
      {
        key: 'protein',
        value: `${Math.round(totals.protein)}`,
        unit: kcalGoal?.protein_g ? ` / ${Math.round(kcalGoal.protein_g)}${t('recipeDetailScreen.units.gShort')}` : t('recipeDetailScreen.units.gShort'),
        label: t('recipeDetailScreen.nutritionLabels.protein'),
        icon: 'barbell',
        color: colors.mintTeal,
      },
      {
        key: 'carbs',
        value: `${Math.round(totals.carbs)}`,
        unit: kcalGoal?.carbs_g ? ` / ${Math.round(kcalGoal.carbs_g)}${t('recipeDetailScreen.units.gShort')}` : t('recipeDetailScreen.units.gShort'),
        label: t('recipeDetailScreen.nutritionLabels.carbs'),
        icon: 'leaf',
        color: colors.deepTurquoise,
      },
      {
        key: 'fats',
        value: `${Math.round(totals.fats)}`,
        unit: kcalGoal?.fat_g ? ` / ${Math.round(kcalGoal.fat_g)}${t('recipeDetailScreen.units.gShort')}` : t('recipeDetailScreen.units.gShort'),
        label: t('recipeDetailScreen.nutritionLabels.fats'),
        icon: 'water',
        color: colors.fresh,
      },
    ];
    const isLight = colors.scheme === 'light';
    const gradientColors: [string, string] = isLight
      ? ['rgba(50,192,181,0.10)', 'rgba(255,255,255,0.35)']
      : ['rgba(50,192,181,0.14)', 'rgba(255,255,255,0.02)'];
    return (
      <View style={[styles.summaryCard, Platform.OS === 'ios' && shadowStyles.level2]}>
        <LinearGradient
          colors={gradientColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.summaryGradient, { borderColor: colors.cardBorder }]}
        >
          <View style={[styles.summaryHeader, styles.summaryHeaderExpanded]}>
            <LinearGradient
              colors={[colors.deepTurquoise, colors.mintTeal]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.summaryHeaderIcon}
            >
              <Ionicons name={headerIcon} size={14} color="#FFFFFF" />
            </LinearGradient>
            <Text style={[styles.summaryTitle, { color: colors.text }]}>{title}</Text>
            <View style={styles.summaryHeaderSpacer} />
          </View>

          {isExpanded && (
          <>
          <View style={styles.summaryGrid}>
            {macros.map((macro) => (
              <View key={macro.key} style={styles.summaryItem}>
                <View
                  style={[
                    styles.summaryIconCircle,
                    { backgroundColor: macro.color + '24' },
                  ]}
                >
                  <Ionicons name={macro.icon} size={14} color={macro.color} />
                </View>
                <Text
                  style={[styles.summaryValue, { color: colors.text }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {macro.value}
                  {macro.unit ? (
                    <Text style={[styles.summaryUnit, { color: colors.textTertiary }]}>
                      {macro.unit}
                    </Text>
                  ) : null}
                </Text>
                <Text
                  style={[styles.summaryLabel, { color: colors.textTertiary }]}
                >
                  {macro.label}
                </Text>
              </View>
            ))}
          </View>
          {kcalLeft != null || totals.counted < totals.total ? (
            <Text style={[styles.summaryGoalLine, { color: colors.textSecondary }]} testID="plan-goal-line">
              {[
                kcalLeft == null ? null : kcalLeft >= 0 ? t('recipesScreen.mealPlan.goalLeft', { count: kcalLeft }) : t('recipesScreen.mealPlan.goalOver', { count: -kcalLeft }),
                totals.counted < totals.total ? t('recipesScreen.mealPlan.noNutrition', { count: totals.total - totals.counted }) : null,
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
          ) : null}

          {totals.hasCost && (
            <>
              <LinearGradient
                colors={['transparent', colors.cardBorder, 'transparent']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.summaryDivider}
              />
              <View style={styles.summaryCostRow}>
                <View style={styles.summaryCostLeft}>
                  <View
                    style={[
                      styles.summaryCostIcon,
                      { backgroundColor: colors.gold + '22' },
                    ]}
                  >
                    <Ionicons name="cash-outline" size={14} color={colors.gold} />
                  </View>
                  <Text
                    style={[styles.summaryCostLabel, { color: colors.textSecondary }]}
                  >
                    {t('recipesScreen.mealPlan.estimatedCost', 'Est. cost')}
                  </Text>
                </View>
                <Text style={[styles.summaryCostValue, { color: colors.gold }]}>
                  {convertAndFormat(totals.cost, userCurrencyCode)}
                </Text>
              </View>
            </>
          )}
          </>
          )}
        </LinearGradient>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {renderDaySelector()}

      <View style={styles.dayHeader}>
        <View style={styles.dayHeaderTextWrap}>
          <Text style={[styles.dayTitle, { color: colors.text }]}>
            {t(`recipesScreen.mealPlan.days.${selectedDay}`)}
            {selectedDay === today ? `  ·  ${t('recipesScreen.mealPlan.today')}` : ''}
          </Text>
          <Text style={[styles.daySubtitle, { color: colors.textSecondary }]}>
            {t('recipesScreen.mealPlan.recipesCount', { count: dayEntries.length })}
          </Text>
        </View>
        <View style={styles.dayHeaderActions}>
          {dayRecipes.length > 0 && (
            <TouchableOpacity
              onPress={() => clearDay(selectedDay)}
              style={styles.clearDayButton}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.clearDayText, { color: colors.deepTurquoise }]}>
                {t('recipesScreen.mealPlan.clearDay')}
              </Text>
            </TouchableOpacity>
          )}
          {plannedRecipes.length > 0 && (
            <TouchableOpacity
              onPress={handleClearPlan}
              style={styles.clearDayButton}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.clearDayText, { color: colors.deepTurquoise }]}>
                {t('recipesScreen.mealPlan.clearPlan')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Action bar — premium glass cards: daily total (kcal shown inline),
          shopping (Holo asks day vs week), Holo's choice. */}
      <View style={styles.actionTabsRow}>
        {dayRecipes.length > 0 &&
          (() => {
            const active = activePanel === 'totals';
            const kcal = Math.round(dayTotals.calories);
            return (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => togglePanel('totals')}
                style={[
                  styles.actionTab,
                  active && styles.actionTabActive,
                  { borderColor: active ? colors.deepTurquoise : colors.textSecondary + '40' },
                ]}
              >
                <Ionicons
                  name={active ? 'flame' : 'flame-outline'}
                  size={16}
                  color={active ? colors.deepTurquoise : colors.textSecondary}
                  style={{ marginRight: 4 }}
                />
                <Text
                  numberOfLines={2}
                  style={[
                    styles.actionTabValue,
                    { color: active ? colors.deepTurquoise : colors.textSecondary },
                  ]}
                >
                  {kcal > 0
                    ? `${kcal}${kcalGoal?.kcal_target ? ` / ${Math.round(kcalGoal.kcal_target)}` : ''} ${t('recipeDetailScreen.nutritionLabels.kcal')}`
                    : t('recipesScreen.mealPlan.dailyTotalTitle', 'Daily total')}
                </Text>
              </TouchableOpacity>
            );
          })()}

        {(() => {
          const active = activePanel === 'shop';
          return (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => togglePanel('shop')}
              style={[
                styles.actionTab,
                active && styles.actionTabActive,
                { borderColor: active ? colors.deepTurquoise : colors.textSecondary + '40' },
              ]}
            >
              <Ionicons
                name={active ? 'cart' : 'cart-outline'}
                size={16}
                color={active ? colors.deepTurquoise : colors.textSecondary}
                style={{ marginRight: 4 }}
              />
              <FitText
                numberOfLines={2}
                style={[
                  styles.actionTabText,
                  { color: active ? colors.deepTurquoise : colors.textSecondary },
                ]}
              >
                {t('holoPick.shopLabel')}
              </FitText>
            </TouchableOpacity>
          );
        })()}

        {dayEntries.length >= 2 &&
          (() => {
            const active = selectedEntryIds.size >= 2;
            return (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handleHoloChoicePress}
                style={[
                  styles.actionTab,
                  active && styles.actionTabActive,
                  { borderColor: active ? colors.deepTurquoise : colors.textSecondary + '40' },
                ]}
              >
                <Ionicons
                  name={active ? 'sparkles' : 'sparkles-outline'}
                  size={16}
                  color={active ? colors.deepTurquoise : colors.textSecondary}
                  style={{ marginRight: 4 }}
                />
                <FitText
                  numberOfLines={2}
                  style={[
                    styles.actionTabText,
                    { color: active ? colors.deepTurquoise : colors.textSecondary },
                  ]}
                >
                  {t('holoPick.choiceLabel')}
                </FitText>
              </TouchableOpacity>
            );
          })()}
      </View>

      {/* Daily total (kcal) — opens under the flame icon. */}
      {activePanel === 'totals' &&
        dayRecipes.length > 0 &&
        renderTotals(
          `day-${selectedDay}`,
          t('recipesScreen.mealPlan.dailyTotalTitle', 'Daily total'),
          dayTotals,
          'today-outline'
        )}

      {/* Shopping — Holo asks whether to add this day or the whole week. */}
      {activePanel === 'shop' && (
        <View
          style={[
            styles.shopQuestionCard,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
          ]}
        >
          <HoloHologram size={52} intensity={1} interactive={false} animationState="talking" imageSource={require('@/assets/holo/holo_chef.png')} />
          <Text style={[styles.shopQuestionText, { color: colors.text }]}>
            {t('holoPick.shopAsk')}
          </Text>
          <View style={styles.shopQuestionButtons}>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isAddingToShopping || dayRecipes.length === 0}
              onPress={() => {
                setActivePanel('none');
                handleAddToShopping('day');
              }}
              style={[
                styles.shopActionButton,
                {
                  backgroundColor: colors.deepTurquoise,
                  borderColor: colors.deepTurquoise,
                  opacity: isAddingToShopping || dayRecipes.length === 0 ? 0.5 : 1,
                },
              ]}
            >
              <Ionicons name="cart-outline" size={16} color="#FFFFFF" />
              <FitText
                style={[styles.shopActionText, { color: '#FFFFFF' }]}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {t('recipesScreen.mealPlan.addDayToShopping')}
              </FitText>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isAddingToShopping}
              onPress={() => {
                setActivePanel('none');
                handleAddToShopping('week');
              }}
              style={[
                styles.shopActionButton,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.deepTurquoise + '80',
                  opacity: isAddingToShopping ? 0.6 : 1,
                },
              ]}
            >
              <Ionicons name="cart-outline" size={16} color={colors.deepTurquoise} />
              <FitText
                style={[styles.shopActionText, { color: colors.deepTurquoise }]}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {t('recipesScreen.mealPlan.addWeekToShopping')}
              </FitText>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {dayEntries.length === 0 ? (
        <Card style={[styles.emptyCard, shadowStyles.level1]} padding={spacing.lg}>
          <View style={styles.emptyContent}>
            <HoloEmoji emoji="🍽️" size={72} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {t('recipesScreen.mealPlan.emptyDayTitle', {
                day: t(`recipesScreen.mealPlan.days.${selectedDay}`),
              })}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              {t('recipesScreen.mealPlan.emptyDaySubtitle')}
            </Text>
          </View>
        </Card>
      ) : (
        <View style={styles.list}>
          {dayGroups.map((group) => {
          // The meal's servings added up, own entries only like the day total (10 Oct).
          const groupKcal = group.slot ? sumNutrition(group.entries.filter((e) => !e.isFamily).map((e) => e.recipe), libraryNutrition).kcal : 0;
          return (
          <React.Fragment key={group.slot ?? 'none'}>
          {group.slot ? (
            <Text
              style={[styles.slotHeader, { color: colors.textTertiary }]}
              accessibilityRole="header"
              testID={`plan-slot-header-${group.slot}`}
            >
              {groupKcal > 0
                ? `${t(`kcal.slot.${group.slot}`)} · ${groupKcal} ${t('recipeDetailScreen.nutritionLabels.kcal')}`.toUpperCase()
                : t(`kcal.slot.${group.slot}`).toUpperCase()}
            </Text>
          ) : null}
          {group.slot && group.entries.length === 0 && onAddForSlot ? (
            <TouchableOpacity
              onPress={() => onAddForSlot(group.slot as MealSlot)}
              style={[styles.slotAddRow, { borderColor: colors.cardBorder }]}
              activeOpacity={0.7}
              accessibilityRole="button"
              testID={`plan-slot-add-${group.slot}`}
            >
              <Text style={[styles.slotAddText, { color: colors.textTertiary }]}>
                {`+ ${t(`recipesScreen.mealPlan.addSlot.${group.slot}`)}`}
              </Text>
            </TouchableOpacity>
          ) : null}
          {group.entries.map((entry) => {
            const recipe = entry.recipe;
            // Cooking time only, matching the recipe card and detail screen.
            const totalTime = recipe.cookTime || recipe.cook_time || 0;
            const displayServings = entry.servings ?? userDefaultServings ?? recipe.servings ?? 4;
            // Kcal per 100 g of the dish, the recipe page's figure (10 Oct).
            const kcalPer100g = cardKcalPer100g(recipe);
            const isSelected = selectedEntryIds.has(entry.entryId);
            const isHoloPick = holoPickEntryId === entry.entryId;
            // The pick-selection toggle is only meaningful with 2+ recipes.
            const canChoose = dayEntries.length >= 2;
            const selected = isSelected || isHoloPick;
            // The shared <Card> force-strips borderWidth/elevation on Android to
            // avoid stray grey outlines, which also kills the turquoise selection
            // frame there. iOS keeps the frame via the Card style below; on
            // Android we re-add just the turquoise border on an outer wrapper the
            // Card can't override (no inner glow shadow), so the frame matches.
            const androidFrame =
              Platform.OS === 'android' && selected
                ? [styles.androidSelectedFrame, { borderColor: colors.deepTurquoise }]
                : undefined;
            return (
              <View key={entry.entryId} style={androidFrame}>
              <Card
                style={[
                  styles.planCard,
                  shadowStyles.level2,
                  selected && {
                    borderWidth: 2,
                    borderColor: colors.deepTurquoise,
                    ...shadowStyles.glowTurquoise,
                  },
                ]}
                padding={0}
              >
                {isHoloPick && (
                  <View style={[styles.holoPickBadge, { backgroundColor: colors.deepTurquoise }]}>
                    <Ionicons name="sparkles" size={11} color="#FFFFFF" />
                    <Text style={styles.holoPickBadgeText}>{t('holoPick.pinnedBadge')}</Text>
                  </View>
                )}
                {canChoose && (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => toggleSelectEntry(entry.entryId)}
                    style={styles.holoSelectIcon}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={t('holoPick.entry')}
                  >
                    {/* Plain Holo artwork by default. It lights up as a glowing
                        hologram when the recipe is picked for the draw or is
                        Holo's chosen winner. */}
                    {isSelected || isHoloPick ? (
                      <>
                        <View style={styles.holoSelectGlow} />
                        <HoloHologram
                          size={30}
                          intensity={1}
                          interactive={false}
                          animationState="talking"
                          imageSource={require('@/assets/holo/holo_chef.png')}
                        />
                      </>
                    ) : (
                      <Image
                        source={HOLO_PNG}
                        style={styles.holoSelectPng}
                        contentFit="contain"
                      />
                    )}
                    {entry.entryId === dayEntries[0]?.entryId ? <TourAnchor id="recipes.holoChoice" /> : null}
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  activeOpacity={0.9}
                  style={styles.planCardInner}
                  onPress={() =>
                    openRecipe(recipe, entry.recipeId, entry.isFamily ? undefined : entry.entryId)
                  }
                >
                  {recipe.image_url ? (
                    // The photo column is 110pt wide and as tall as the card
                    // grows — a 2-line title plus the "added by" row and the
                    // cook button put that at ~176pt.
                    <Image
                      source={{ uri: getCoverThumbnailImageUrl(recipe.image_url, 110, 176) }}
                      style={styles.planImage}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      recyclingKey={`${entry.recipeId}-${recipe.image_url}`}
                    />
                  ) : (
                    // Same deterministic Holo chef artwork the recipe page shows
                    // as its hero, so the card matches what opens on tap.
                    <Image
                      source={getHoloChefImage(entry.recipeId)}
                      style={styles.planImage}
                      contentFit="cover"
                      contentPosition={getHoloChefContentPosition(entry.recipeId, 110 / 130)}
                      cachePolicy="memory-disk"
                      recyclingKey={entry.recipeId}
                    />
                  )}
                  <View style={styles.planContent}>
                    <Text
                      style={[styles.planTitle, { color: colors.text }]}
                      numberOfLines={2}
                    >
                      {recipeTitle(getTranslatedRecipeName(entry.recipeId, recipe.title))}
                    </Text>
                    <View style={styles.planMetaRow}>
                      {totalTime > 0 && (
                        <View style={styles.planMeta}>
                          <Ionicons
                            name="time-outline"
                            size={14}
                            color={colors.deepTurquoise}
                          />
                          <Text style={[styles.planMetaText, { color: colors.textSecondary }]}>
                            {totalTime} {t('recipeDetailScreen.units.min')}
                          </Text>
                        </View>
                      )}
                      <View style={styles.planMeta}>
                        <Ionicons
                          name="restaurant-outline"
                          size={14}
                          color={colors.deepTurquoise}
                        />
                        <Text style={[styles.planMetaText, { color: colors.textSecondary }]}>
                          {Platform.OS === 'android'
                            ? `${displayServings} ${t('recipeDetailScreen.servings', 'servings')}`
                            : t('recipesScreen.servingsCount', { count: displayServings })}
                        </Text>
                      </View>
                    </View>
                    {kcalPer100g != null ? (
                      <View style={styles.planMetaRow} testID={`plan-card-kcal-${entry.entryId}`}>
                        <View style={styles.planMeta}>
                          <Ionicons name="flame-outline" size={14} color={colors.deepTurquoise} />
                          <Text style={[styles.planMetaText, { color: colors.textSecondary }]} numberOfLines={1}>
                            {`${kcalPer100g} ${t('recipeDetailScreen.units.kcalPer100g')}`}
                          </Text>
                        </View>
                      </View>
                    ) : null}
                    {!entry.isFamily ? (
                      <TouchableOpacity
                        onPress={() => setSlotPickerFor((cur) => (cur === entry.entryId ? null : entry.entryId))}
                        style={[styles.slotPill, { borderColor: colors.cardBorder }]}
                        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                        accessibilityRole="button"
                        accessibilityLabel={t('recipesScreen.mealPlan.slotA11y', {
                          slot: entry.mealSlot ? t(`kcal.slot.${entry.mealSlot}`) : t('recipesScreen.mealPlan.chooseMeal'),
                        })}
                        testID={`plan-slot-pill-${entry.entryId}`}
                      >
                        <Text style={[styles.slotPillText, { color: colors.textSecondary }]}>
                          {entry.mealSlot ? t(`kcal.slot.${entry.mealSlot}`) : t('recipesScreen.mealPlan.chooseMeal')}
                        </Text>
                        <Ionicons
                          name={slotPickerFor === entry.entryId ? 'chevron-up' : 'chevron-down'}
                          size={12}
                          color={colors.textSecondary}
                        />
                      </TouchableOpacity>
                    ) : null}
                    {!entry.isFamily && slotPickerFor === entry.entryId ? (
                      <View style={styles.slotChips} testID={`plan-slot-chips-${entry.entryId}`}>
                        {MEAL_SLOTS.map((slot) => {
                          const chosen = entry.mealSlot === slot;
                          return (
                            <TouchableOpacity
                              key={slot}
                              onPress={() => {
                                setEntrySlot(entry.entryId, slot);
                                setSlotPickerFor(null);
                              }}
                              style={[
                                styles.slotChip,
                                {
                                  borderColor: chosen ? colors.deepTurquoise : colors.cardBorder,
                                  backgroundColor: chosen ? colors.deepTurquoise + '26' : 'transparent',
                                },
                              ]}
                              accessibilityRole="radio"
                              accessibilityState={{ selected: chosen }}
                              testID={`plan-slot-chip-${entry.entryId}-${slot}`}
                            >
                              <Text
                                style={[
                                  styles.slotChipText,
                                  { color: chosen ? colors.deepTurquoise : colors.textSecondary },
                                  chosen && styles.slotChipTextChosen,
                                ]}
                              >
                                {t(`kcal.slot.${slot}`)}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ) : null}
                    {entry.isFamily && entry.memberName ? (
                      <View style={styles.addedByRow}>
                        <Text
                          style={[styles.addedByText, { color: colors.deepTurquoise }]}
                          numberOfLines={1}
                        >
                          {`${t('shopping.source.addedBy')} ${entry.memberName}`}
                        </Text>
                      </View>
                    ) : null}
                    <View style={styles.planActions}>
                      <Button
                        title={t('recipeDetail.cookNow')}
                        onPress={() =>
                          openRecipe(recipe, entry.recipeId, entry.isFamily ? undefined : entry.entryId)
                        }
                        variant="primary"
                        size="small"
                        style={styles.cookButton}
                        textStyle={styles.cookButtonText}
                      />
                    </View>
                  </View>
                </TouchableOpacity>
                {/* Small trash floating in the card's bottom-right corner (mirrors
                    the Holo toggle top-right). Only the member who added an entry
                    can delete it (mirrors shopping list RLS: no family-delete). */}
                {!entry.isFamily && (
                  <TouchableOpacity
                    onPress={() => removeEntry(entry.entryId)}
                    style={styles.removeButton}
                    activeOpacity={0.7}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="trash-outline" size={16} color={colors.critical} />
                  </TouchableOpacity>
                )}
              </Card>
              </View>
            );
          })}
          </React.Fragment>
          );
          })}
        </View>
      )}

      {/* After the meals: same card as Shop — Holo asks day or week (10 Oct). */}
      <View
        style={[
          styles.shopQuestionCard,
          { backgroundColor: colors.card, borderColor: colors.cardBorder, marginTop: spacing.md },
        ]}
        testID="plan-holo-plan"
      >
        <HoloHologram size={52} intensity={1} interactive={false} animationState="talking" imageSource={require('@/assets/holo/holo_chef.png')} />
        <Text style={[styles.shopQuestionText, { color: colors.text }]}>
          {t('mealPlanV2.holo_offer')}
        </Text>
        <View style={styles.shopQuestionButtons}>
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={planning != null}
            onPress={() => void planWithHolo('day')}
            style={[
              styles.shopActionButton,
              {
                backgroundColor: colors.deepTurquoise,
                borderColor: colors.deepTurquoise,
                opacity: planning != null ? 0.5 : 1,
              },
            ]}
            accessibilityRole="button"
            testID="plan-holo-day"
          >
            {planning === 'day' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="calendar-outline" size={16} color="#FFFFFF" />
            )}
            <FitText
              style={[styles.shopActionText, { color: '#FFFFFF' }]}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {t('mealPlanV2.new_day')}
            </FitText>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={planning != null}
            onPress={() => void planWithHolo('week')}
            style={[
              styles.shopActionButton,
              {
                backgroundColor: colors.card,
                borderColor: colors.deepTurquoise + '80',
                opacity: planning != null ? 0.6 : 1,
              },
            ]}
            accessibilityRole="button"
            testID="plan-holo-week"
          >
            {planning === 'week' ? (
              <ActivityIndicator size="small" color={colors.deepTurquoise} />
            ) : (
              <Ionicons name="calendar-outline" size={16} color={colors.deepTurquoise} />
            )}
            <FitText
              style={[styles.shopActionText, { color: colors.deepTurquoise }]}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {t('mealPlanV2.new_week')}
            </FitText>
          </TouchableOpacity>
        </View>
      </View>

      <HoloPickModal
        visible={pickModalVisible}
        candidates={pickCandidates}
        onAccept={handleHoloAccept}
        onClose={() => {
          setPickModalVisible(false);
          // Back on the plan, the candidates should look normal again — clear the
          // Holo-choice selection so nothing stays highlighted.
          setSelectedEntryIds(new Set());
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginTop: spacing.lg,
  },
  daySelector: {
    paddingRight: layout.screenPaddingLarge,
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  dayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    borderWidth: 1.5,
    marginRight: spacing.sm,
    gap: spacing.xs,
  },
  dayChipText: {
    ...textStyles.caption,
    fontWeight: '700',
    fontSize: 13,
  },
  dayChipBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  dayChipBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginBottom: spacing.base,
  },
  dayHeaderTextWrap: {
    flex: 1,
  },
  dayTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '700',
  },
  daySubtitle: {
    ...textStyles.caption,
    fontSize: 13,
    marginTop: 2,
  },
  dayHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clearDayButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  clearDayText: {
    ...textStyles.caption,
    fontWeight: '700',
  },
  shopActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.base,
  },
  shopActionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  shopActionText: {
    ...textStyles.caption,
    fontWeight: '700',
    fontSize: 13,
    flexShrink: 1,
    textAlign: 'center',
  },
  summaryCard: {
    borderRadius: 22,
    marginBottom: spacing.base,
  },
  summaryGradient: {
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.base,
    overflow: 'hidden',
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  summaryHeaderExpanded: {
    marginBottom: spacing.base,
  },
  summaryHeaderSpacer: {
    flex: 1,
  },
  summaryPeek: {
    ...textStyles.caption,
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '700',
    marginRight: spacing.xs,
  },
  summaryChevron: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryHeaderIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTitle: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  summaryGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryItem: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  summaryIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryValue: {
    ...textStyles.h3,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  summaryUnit: {
    fontSize: 12,
    fontWeight: '600',
  },
  summaryLabel: {
    ...textStyles.caption,
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  summaryDivider: {
    height: 1,
    marginVertical: spacing.base,
  },
  summaryGoalLine: {
    ...textStyles.caption,
    marginTop: spacing.sm,
  },
  summaryCostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryCostLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  summaryCostIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCostLabel: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  summaryCostValue: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  list: {
    gap: spacing.md,
  },
  slotHeader: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1.2,
    marginBottom: -spacing.xs,
  },
  slotAddRow: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotAddText: {
    ...textStyles.caption,
    fontSize: 13,
  },
  slotPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 24,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  slotPillText: {
    fontSize: 12,
    fontWeight: '500',
  },
  slotChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  slotChip: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
  },
  slotChipText: {
    fontSize: 12,
  },
  slotChipTextChosen: {
    fontWeight: '600',
  },
  planCard: {
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 0,
  },
  // Android-only outer wrapper that carries the turquoise selection frame + glow,
  // because the shared <Card> strips border/elevation on Android. Matches the
  // card's own corner radius so the frame hugs it identically to iOS.
  androidSelectedFrame: {
    borderRadius: 20,
    borderWidth: 2,
  },
  planCardInner: {
    flexDirection: 'row',
  },
  planImage: {
    width: 110,
    height: '100%',
    minHeight: 130,
  },
  planImagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  planContent: {
    flex: 1,
    padding: spacing.base,
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  planTitle: {
    ...textStyles.body,
    fontSize: 16,
    fontWeight: '700',
    // Keep the title clear of the Holo toggle floating in the top-right corner.
    paddingRight: 34,
  },
  planMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.base,
  },
  planMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  planMetaText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '500',
  },
  addedByRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 4,
  },
  addedByText: {
    fontSize: 10,
    fontWeight: '500',
  },
  planActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingRight: 40,
  },
  cookButton: {
    alignSelf: 'flex-start',
    minHeight: 34,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  cookButtonText: {
    fontSize: 13,
  },
  removeButton: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    zIndex: 4,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTabsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.sm,
    marginBottom: spacing.base,
  },
  // Same pill as Recipes All / Plan / Favorites: equal width, grey frame at rest.
  actionTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  actionTabActive: {
    backgroundColor: 'rgba(50, 192, 181, 0.1)',
  },
  actionTabText: {
    ...textStyles.body,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
  actionTabValue: {
    ...textStyles.body,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
  shopQuestionCard: {
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    marginBottom: spacing.base,
    gap: spacing.sm,
  },
  shopQuestionText: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  shopQuestionButtons: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignSelf: 'stretch',
  },
  holoPickBadge: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderTopLeftRadius: 20,
    borderBottomRightRadius: 14,
  },
  holoPickBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  holoSelectIcon: {
    position: 'absolute',
    top: 6,
    right: 6,
    zIndex: 4,
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holoSelectPng: {
    width: 30,
    height: 30,
  },
  holoSelectGlow: {
    position: 'absolute',
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(50,192,181,0.20)',
    borderWidth: 1,
    borderColor: 'rgba(50,192,181,0.55)',
  },
  emptyCard: {
    borderRadius: 24,
    marginTop: spacing.xl,
  },
  emptyContent: {
    alignItems: 'center',
  },
  emptyTitle: {
    ...textStyles.body,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: spacing.base,
    marginBottom: spacing.xs,
  },
  emptySubtitle: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },
});
