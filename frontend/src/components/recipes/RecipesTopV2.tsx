/**
 * Holo upgrade S17: the top of the Recipes page behind `recipes_v2` (C5).
 * Composes PickHeroCard → SwapSuggestionRow → ForYouRail →
 * EntryCards and owns their data: the hero row of the "For you" rail (a
 * library recipe with its own photo — since 8 Oct never the model's daily
 * pick), the guide's `cook_it_anyway` card as the swap row, the rotation rail
 * without the hero's row, and the entry-card numbers the screen passes in.
 * "Next idea" moves the hero to the next rail row (`nextHeroPick`).
 * DietChips is not rendered here (Mariia, 7 Oct: the diet comes from Profile
 * settings); the component stays in `./DietChips.tsx`.
 * The list below is untouched; v1 keeps the single GuideCard.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { isFeatureEnabled } from '@/services/featureFlags';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useGuideStore } from '@/guide/store';
import { fetchGuideCard } from '@/guide/guideApi';
import type { Card as GuideCardModel } from '@/guide/rules';
import type { DailyPickResult } from '@/guide/guideApi';
import { getFullImageUrl } from '@/services/api';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { allGoals, useDietGoalsStore, usePrimaryGoal } from '@/recipes/diets';
import { markSeen, nextHeroPick, useHeroPick, type ForYouItem } from '@/recipes/rotation';
import { useRecipeStore } from '@/store/useRecipeStore';
import { PickHeroCard, type PickHero } from './PickHeroCard';
import { SwapSuggestionRow } from './SwapSuggestionRow';
import { ForYouRail } from './ForYouRail';

export interface RecipesTopV2Props {
  isPremium: boolean;
  /** Standard and up: recipe nutrition (`recipes.nutrition`) is on their plan. */
  showKcal: boolean;
  /**
   * Premium "Next idea" could not swap the pick in place (locked, consent,
   * limit, …): the screen decides where to send the user.
   */
  onNextPickFailed: (reason: Extract<DailyPickResult, { ok: false }>['reason']) => void;
  /** Kept for callers; the entry list they fed was removed on 18 Nov 2026. */
  cookableCount?: number;
  dinnerKcal?: number;
  onFromFridge?: () => void;
  onPlanWeek?: () => void;
  onDinnersUnder?: () => void;
  /** Shown between Holo's pick and the For you rail (the collections row, 18 Nov 2026). */
  afterHero?: React.ReactNode;
  /** "See all" on the For-you rail: the screen opens the library fold (8B, mockup approved 7 Oct). */
  onSeeAll?: () => void;
}

export const RecipesTopV2: React.FC<RecipesTopV2Props> = ({ isPremium, showKcal, onNextPickFailed, onSeeAll, afterHero }) => {
  const navigation = useNavigation<any>();
  const isFocused = useSafeIsFocused();
  const signedIn = useAuthStore((s) => !!s.session?.access_token);

  // Goals: saved primary + device-side secondary.
  const primary = usePrimaryGoal();
  const secondary = useDietGoalsStore((s) => s.secondary);
  const goals = useMemo(() => allGoals(primary, secondary).filter((g) => g !== 'balanced'), [primary, secondary]);

  // The hero is the first For-you row (a library recipe with its own photo,
  // 8 Oct — "from the base, not generated"); the rail shows the other rows.
  const { state: rail, hero: heroItem, rest: railItems } = useHeroPick(signedIn, goals);

  // Swap row: the guide's cook_it_anyway card (v2 store, or the single v1 card).
  const guideOn = isFeatureEnabled('holo_guide');
  const guideV2 = guideOn && isFeatureEnabled('holo_guide_v2');
  const storeCards = useGuideStore((s) => s.cards.recipes);
  const storeLoad = useGuideStore((s) => s.load);
  const [v1Card, setV1Card] = useState<GuideCardModel | null>(null);
  useEffect(() => {
    if (!guideOn || !isFocused || !signedIn) return;
    if (guideV2) {
      void storeLoad('recipes');
      return;
    }
    let cancelled = false;
    fetchGuideCard('recipes').then((c) => {
      if (!cancelled) setV1Card(c);
    });
    return () => {
      cancelled = true;
    };
  }, [guideOn, guideV2, isFocused, signedIn, storeLoad]);
  const swapCard = (guideV2 ? storeCards : v1Card ? [v1Card] : []).find((c) => c.type === 'cook_it_anyway') ?? null;

  // The hero always shows a recipe (Mariia, 15 Oct). When the rail has none —
  // it failed, or came back empty — the first library recipe with a photo that
  // the "All recipes" list already holds stands in, so the card is never a
  // sentence with no dish.
  const libraryRecipes = useRecipeStore((s) => s.recipes);
  const fallbackRecipe = useMemo(() => {
    if (heroItem || rail.status === 'loading') return null;
    return libraryRecipes.find((r) => r.id && r.title && r.image_url) ?? null;
  }, [heroItem, rail.status, libraryRecipes]);

  // The hero shows exactly what RecipeDetail will show for the same recipe
  // (Mariia, 7 Oct): the recipe's own image, or the Holo chef picture keyed by
  // the recipe id — no stock-photo lookup.
  const hero: PickHero | null = useMemo(() => {
    if (heroItem) {
      return {
        title: heroItem.title,
        image: heroItem.image_url ? { uri: getFullImageUrl(heroItem.image_url, 800) } : getHoloChefImage(heroItem.id),
        minutes: heroItem.minutes,
        kcal: heroItem.kcal_per_serving,
        kcalPer100g: heroItem.kcal_per_100g ?? null,
        expiringUsed: heroItem.expiring_used,
        matched: heroItem.matched,
        total: heroItem.total,
      };
    }
    if (fallbackRecipe) {
      const minutes = (fallbackRecipe.prepTime ?? 0) + (fallbackRecipe.cookTime ?? 0);
      return {
        title: fallbackRecipe.title,
        image: { uri: getFullImageUrl(fallbackRecipe.image_url, 800) },
        minutes: minutes > 0 ? minutes : null,
        kcal: fallbackRecipe.calories ?? null,
      };
    }
    return null;
  }, [heroItem, fallbackRecipe]);
  const heroLoading = rail.status === 'loading';

  const openLibrary = useCallback(
    (item: ForYouItem) => {
      void markSeen(item.recipe_key);
      navigation.navigate('RecipeDetail', { recipeId: item.id });
    },
    [navigation],
  );

  const cook = useCallback(() => {
    if (heroItem) openLibrary(heroItem);
    else if (fallbackRecipe) navigation.navigate('RecipeDetail', { recipeId: fallbackRecipe.id });
  }, [heroItem, fallbackRecipe, openLibrary, navigation]);

  // Next idea moves the hero to the next For-you row in place; the page stays put.
  const next = useCallback(() => {
    if (!isPremium) {
      navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.next_idea', requiredPlan: 'premium' });
      return;
    }
    if (rail.status === 'error') {
      onNextPickFailed('network');
      return;
    }
    nextHeroPick();
  }, [isPremium, rail.status, onNextPickFailed, navigation]);

  const openSwaps = useCallback(() => {
    if (!swapCard) return;
    navigation.navigate('RecipeDetail', { recipeId: String(swapCard.params.recipe_key), openSwaps: true });
  }, [swapCard, navigation]);

  // The rail skips the row the hero shows.
  const railState = useMemo(() => (rail.status === 'ready' ? { ...rail, items: railItems } : rail), [rail, railItems]);

  return (
    <View testID="recipes-top-v2">
      <PickHeroCard pick={hero} loading={heroLoading} nextLocked={!isPremium} showKcal={showKcal} onCook={cook} onNext={next} />
      {swapCard ? <SwapSuggestionRow recipeTitle={String(swapCard.params.recipe)} swaps={Number(swapCard.params.swaps) || 0} onPress={openSwaps} /> : null}
      {afterHero}
      <ForYouRail state={railState} onOpen={openLibrary} onSeeAll={onSeeAll} showKcal={showKcal} />
      {/* 18 Nov 2026 (Mariia): the fridge / plan / light-dinners list is gone —
          the "From your fridge" chip, the Plan tab and the filters already do it. */}
    </View>
  );
};
