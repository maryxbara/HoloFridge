/**
 * Photo, title, cooking time and kcal of the streak recipes, from the library in
 * the app's language. Loaded once per language per session and shared.
 */

import { useEffect } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { Image as CachedImage } from 'expo-image';
import { create } from 'zustand';
import { getRecipesByIds } from '@/services/recipeLibraryApi';
import { getFullImageUrl } from '@/services/api';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { recipeKcalPer100g } from '@/utils/mealNutrition';
import { STREAK_RECIPE_IDS } from './rewards';
import { useAvoided } from './useAvoided';

export interface StreakRecipe {
  id: string;
  title: string;
  image: ImageSourcePropType;
  minutes: number | null;
  /** Per serving; shown only when the per-100 g figure is unknown. */
  kcal: number | null;
  /** Same basis as recipe cards ("135 Kcal/100g"). */
  kcalPer100g: number | null;
}

interface CacheState {
  byLang: Record<string, Record<string, StreakRecipe>>;
}

export const useStreakRecipeCache = create<CacheState>(() => ({ byLang: {} }));

const inflight = new Set<string>();

export function toStreakRecipe(row: any): StreakRecipe | null {
  const id = row?.id != null ? String(row.id) : '';
  if (!id || !row.title) return null;
  const cook = Number(row.cook_time ?? row.cookTime);
  const kcal = Number(row.kcal_per_serving ?? row.calories);
  const storedPer100g = Number(row.calories_per_100g ?? row.kcal_per_100g);
  const kcalPer100g = recipeKcalPer100g({
    calories: row.kcal_per_serving ?? row.calories,
    servings: row.servings,
    total_weight_g: row.total_weight_g,
  }) ?? (storedPer100g > 0 ? Math.round(storedPer100g) : null);
  return {
    id,
    title: String(row.title),
    image: row.image_url ? { uri: getFullImageUrl(row.image_url, 800) } : getHoloChefImage(id),
    minutes: cook > 0 ? Math.round(cook) : null,
    kcal: kcal > 0 ? Math.round(kcal) : null,
    kcalPer100g,
  };
}

async function load(lang: string): Promise<void> {
  if (inflight.has(lang)) return;
  inflight.add(lang);
  try {
    const rows = await getRecipesByIds([...STREAK_RECIPE_IDS], useAuthStore.getState().session?.access_token, lang);
    const out: Record<string, StreakRecipe> = {};
    for (const row of rows) {
      const r = toStreakRecipe(row);
      if (r) out[r.id] = r;
    }
    useStreakRecipeCache.setState((s) => ({ byLang: { ...s.byLang, [lang]: out } }));
  } catch {
    // Cards show their placeholders; the next screen that needs them retries.
  } finally {
    inflight.delete(lang);
  }
}

/** Every streak recipe by id (empty until loaded), plus what the user's diet and allergies rule out. */
export function useStreakRecipes(): { byId: Record<string, StreakRecipe>; avoided: ReadonlySet<string> } {
  const lang = useLanguageStore((s) => s.language);
  const byId = useStreakRecipeCache((s) => s.byLang[lang]);
  const avoided = useAvoided();
  useEffect(() => {
    if (!byId) void load(lang);
  }, [byId, lang]);
  return { byId: byId ?? EMPTY, avoided };
}

const EMPTY: Record<string, StreakRecipe> = {};

/** The remote photo of a streak recipe, or null for the bundled Holo chef placeholder. */
export function streakRecipeImageUri(recipe: StreakRecipe | undefined): string | null {
  const src = recipe?.image;
  if (src && typeof src === 'object' && !Array.isArray(src) && typeof src.uri === 'string' && src.uri) return src.uri;
  return null;
}

/**
 * Warm the image cache for one recipe photo, so the unlock card shows it at
 * once. Resolves true when the photo is in the cache; false when there is no
 * remote photo or the download failed (never throws).
 */
export function prefetchStreakRecipeImage(recipe: StreakRecipe | undefined): Promise<boolean> {
  const uri = streakRecipeImageUri(recipe);
  if (!uri) return Promise.resolve(false);
  return CachedImage.prefetch(uri, { cachePolicy: 'memory-disk' }).catch(() => false);
}
