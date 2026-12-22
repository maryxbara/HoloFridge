/**
 * Cook with chosen products (18 Nov 2026, Mariia): the two ways the old shelf
 * screen had, for the new Fridge.
 *
 *  - fromLibrary: a library recipe that uses every chosen product (the
 *    ingredient search first, then the library search), the same rules as
 *    CategoryItemsScreen: Standard and up (`recipes.base_match_from_products`).
 *    When none uses them all, the closest one is offered with what it leaves out.
 *  - fromHolo: Holo writes a recipe from them (`recipes.ai_generate_from_products`),
 *    Premium or a gift open.
 *
 * Nothing here writes products; both end on the recipe page.
 */
import { takeFreeUse } from '@/features/films/freeDailyUses';
import { useCallback, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { normalizeRecipe, useRecipeStore } from '@/store/useRecipeStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useUserStore } from '@/store/useUserStore';
import { useGiftOpens } from '@/features/subscription/useEntitlement';
import { searchRecipeLibrary } from '@/services/recipeLibraryApi';
import { generateHoloRecipeFromIngredients, HoloRecipeNotPossibleError } from '@/services/holoRecipeGenerator';
import { enrichForRecipeSearch } from '@/utils/productDetection';
import { missingSelectedProducts, recipeUsesAllSelectedProducts } from '@/utils/requiredProducts';
import { holoAlert } from '@/store/useHoloPromptStore';

export function useCookFromProducts(returnRoute = 'Inventory') {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const isPremium = useUserStore((s) => s.isPremium);
  const planId = useSubscriptionStore((s) => s.planId);
  const holoGift = useGiftOpens('recipes.ai_generate_from_products');
  const canGenerate = isPremium || planId === 'premium';
  const canMatch = canGenerate || planId === 'standard';
  const [busy, setBusy] = useState<null | 'library' | 'holo'>(null);

  const openRecipe = (recipe: any, source?: string) => {
    useRecipeStore.getState().setCurrentRecipe(recipe);
    navigation.navigate('RecipeDetail', source ? { recipeId: recipe.id, source } : { recipeId: recipe.id });
  };

  const fromLibrary = useCallback(
    async (names: string[]): Promise<boolean> => {
      if (busy || names.length === 0) return false;
      if (!canMatch && !takeFreeUse('recipes.base_match_from_products')) {
        navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.base_match_from_products', requiredPlan: 'standard', returnRoute });
        return false;
      }
      setBusy('library');
      try {
        const lang = useLanguageStore.getState().language;
        const token = useAuthStore.getState().session?.access_token;
        const pool: any[] = [];
        const seen = new Set<string>();
        const add = (list: any[] | undefined) => {
          for (const r of list ?? []) {
            if (r?.id && !seen.has(r.id)) {
              seen.add(r.id);
              pool.push(r);
            }
          }
        };
        const library = async (ingredients: string[]) => {
          try {
            const result = await searchRecipeLibrary({ limit: 10, lang, tier: 'all', ingredients } as any, token);
            add(result.recipes.map(normalizeRecipe));
          } catch {
            /* one search failing is not the answer */
          }
        };
        try {
          add(await useRecipeStore.getState().findRecipeByIngredients(names));
        } catch {
          /* the library search below */
        }
        let full = pool.find((r) => recipeUsesAllSelectedProducts(r, names));
        if (!full) {
          await library(enrichForRecipeSearch(names));
          full = pool.find((r) => recipeUsesAllSelectedProducts(r, names));
        }
        if (full) {
          useRecipeStore.setState({
            lastSearchContext: { ingredients: enrichForRecipeSearch(names), requiredIngredients: names, filters: {}, shownRecipeIds: [full.id], sourceRecipeId: full.id },
          } as any);
          openRecipe(full);
          return true;
        }
        // No recipe uses every product (onion and strawberries rarely meet):
        // the closest one, said plainly, never passed off as a full match.
        for (const n of names.slice(0, 4)) await library(enrichForRecipeSearch([n]));
        const scored = pool
          .map((r) => ({ r, missing: missingSelectedProducts(r, names) }))
          .filter((x) => x.missing.length < names.length)
          .sort((x, y) => x.missing.length - y.missing.length);
        const best = scored[0];
        if (!best) {
          holoAlert(t('recipesScreen.noResultsTitle'), t('recipesErrors.noRecipesForIngredients'), [{ text: t('common.ok') }]);
          return false;
        }
        setBusy(null); // the loading screen must not sit over the question
        return await new Promise<boolean>((resolve) => {
          holoAlert(
            t('fridgeV2.cook.closest_title'),
            t('fridgeV2.cook.closest_body', { used: names.length - best.missing.length, total: names.length, missing: best.missing.join(', ') }),
            [
              { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
              {
                text: t('fridgeV2.cook.open'),
                onPress: () => {
                  openRecipe(best.r);
                  resolve(true);
                },
              },
            ],
          );
        });
      } catch (e: any) {
        holoAlert(t('recipesScreen.searchFailed'), e?.message || t('recipesErrors.noRecipesForIngredients'), [{ text: t('common.ok') }]);
        return false;
      } finally {
        setBusy(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, canMatch, navigation, returnRoute, t],
  );

  const fromHolo = useCallback(
    async (names: string[]): Promise<boolean> => {
      if (busy || names.length === 0) return false;
      if (!canGenerate && !holoGift) {
        navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.ai_generate_from_products', requiredPlan: 'premium', returnRoute });
        return false;
      }
      setBusy('holo');
      try {
        const { recipe, unusedProducts } = await generateHoloRecipeFromIngredients(names);
        useRecipeStore.getState().setHoloRecipeIngredients(names);
        useRecipeStore.getState().setHoloRecipeUnusedProducts(unusedProducts);
        openRecipe(recipe, 'holoHome');
        return true;
      } catch (e: any) {
        if (e instanceof HoloRecipeNotPossibleError) {
          holoAlert(t('holo.alerts.noRecipeFromSelectionTitle'), e.message || t('holo.alerts.noRecipeFromSelection'));
          return false;
        }
        holoAlert(t('holo.alerts.errorTitle'), e?.message || t('recipesErrors.noRecipesForIngredients'));
        return false;
      } finally {
        setBusy(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, canGenerate, holoGift, navigation, returnRoute, t],
  );

  return { fromLibrary, fromHolo, busy, canGenerate: canGenerate || !!holoGift };
}
