/**
 * Holo Premium Recipe Matcher
 *
 * Searches recipes_core (5,023 curated recipes) to find the best matches
 * based on the user's fridge inventory. Used by the Premium Chat flow so
 * Holo suggests real database recipes (with photos) instead of AI-invented ones.
 */

import { supabase } from "../config/supabase.js";
import { getPrimaryRecipeImage } from "./localRecipePhotosService.js";
import { ingredientMatches, negatesIngredient } from "./holoIngredientMatch.js";
import { applyDietToRecipes, dietFit, goalFromDietType, libraryDietLabel } from "../recipes/diets.js";
import { firstAllergenConflict, profileAllergens, recipeIngredientNames } from "../utils/allergenFilter.js";
import type { FridgeSnapshot, FridgeSnapshotItem } from "./fridgeSnapshotService.js";
import { libraryNutrition } from "../plan/library.js";
import { LIBRARY_NUTRITION_COLUMNS, type LibraryNutritionRow } from "./holoRecipeCardNutrition.js";

/** The row's per-serving database nutrition in card fields; all null for a model-written row. */
function cardNutrition(row: Partial<LibraryNutritionRow> | undefined): Pick<MatchedRecipe, "calories" | "protein" | "carbs" | "fats"> {
  const n = row ? libraryNutrition(row as LibraryNutritionRow) : null;
  return { calories: n?.kcal ?? null, protein: n?.protein_g ?? null, carbs: n?.carbs_g ?? null, fats: n?.fat_g ?? null };
}

export { negatesIngredient };

/** What the member saved in Profile. A pick never breaks it because the message did not repeat it. */
export interface MatcherProfile {
  diet?: string | null;
  allergies?: readonly string[] | null;
  dislikes?: readonly string[] | null;
}

/** The saved diet when it is one we know; "none" and empty values are no diet. */
function profileDiet(profile: MatcherProfile | null | undefined): string | null {
  return goalFromDietType(profile?.diet) ? (profile?.diet as string) : null;
}

/**
 * Whether a recipe is free of the member's allergies and dislikes. Allergies
 * always hold; a dislike the user asked for by name in this request does not.
 */
export function avoidsProfileExclusions(
  ingredientNames: readonly string[],
  profile: MatcherProfile | null | undefined,
  focusKeywords: readonly string[] = []
): boolean {
  if (!profile) return true;
  const names = ingredientNames.map((n) => String(n || ""));
  const allergens = profileAllergens(profile.allergies ?? []);
  if (allergens.length > 0 && firstAllergenConflict(names, allergens)) return false;
  const dislikes = (profile.dislikes ?? [])
    .map((d) => String(d || "").trim().toLowerCase())
    .filter((d) => d.length > 0 && !focusKeywords.some((fk) => d.includes(fk) || fk.includes(d)));
  return !names.some((name) => dislikes.some((d) => ingredientMatches(name, d)));
}

export interface MatchedRecipe {
  recipe_id: string;
  title: string;
  translated_title: string | null;
  image_url: string;
  difficulty: string;
  total_time_minutes: number;
  servings: number;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fats: number | null;
  /**
   * Cooked batch weight. Carried so a card can quote calories per 100 g, which
   * is comparable between dishes in a way a per-serving figure is not: servings
   * are whatever the recipe author decided a serving is.
   */
  total_weight_g: number | null;
  ingredients: Array<{ name: string; quantity: number | null; unit: string }>;
  translated_ingredients: Array<{ name: string; quantity: number | null; unit: string }> | null;
  steps: Array<{ number: number; description: string }>;
  translated_steps: Array<{ number: number; description: string }> | null;
  cuisine: string | null;
  diet_type: string | null;
  tags: string[];
  matched_inventory: string[];
  missing_ingredients: string[];
  uses_expiring: string[];
  match_score: number;
}

function buildSearchKeywords(items: FridgeSnapshotItem[]): string[] {
  const keywords = new Set<string>();
  for (const item of items) {
    const words = item.name
      .toLowerCase()
      .replace(/[^a-z\s]/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 2);
    for (const w of words) keywords.add(w);
  }
  return [...keywords].slice(0, 15);
}

/**
 * Extract latin keywords from an array of strings (e.g. focus_items from the router).
 */
function extractLatinKeywords(items: string[]): string[] {
  const keywords = new Set<string>();
  for (const item of items) {
    const words = item
      .toLowerCase()
      .replace(/[^a-z\s]/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 2);
    for (const w of words) keywords.add(w);
  }
  return [...keywords];
}

/**
 * Evaluates a candidate against the ingredients the user explicitly asked for.
 *
 * Hits are counted against ingredient names ONLY. The title is deliberately
 * excluded from hit counting (see `negatesIngredient`) and is instead scanned,
 * together with the tags, for explicit exclusions — a recipe that advertises
 * omitting a requested ingredient is disqualified rather than rewarded.
 */
export function evaluateFocusMatch(
  recipe: {
    title?: string | null;
    tags?: string[] | null;
    ingredients?: Array<{ name?: string | null }> | null;
  },
  focusKeywords: string[]
): { satisfiesAll: boolean; hits: number; negatedKeyword: string | null } {
  const ingredientText = (recipe.ingredients || [])
    .map((i) => (i?.name || "").toLowerCase())
    .join(" ");
  const metaText = [recipe.title || "", ...(recipe.tags || [])].join(" ");

  let hits = 0;
  for (const fk of focusKeywords) {
    if (negatesIngredient(metaText, fk)) {
      return { satisfiesAll: false, hits: 0, negatedKeyword: fk };
    }
    if (ingredientText.includes(fk)) hits++;
  }
  return {
    satisfiesAll: focusKeywords.length > 0 && hits === focusKeywords.length,
    hits,
    negatedKeyword: null,
  };
}

/**
 * Whether requested focus items can be verified against our recipe data, which
 * is stored in English. A non-latin request yields no usable keywords, so the
 * focus guard cannot run and callers must keep their previous behavior.
 */
export function hasEnforceableFocus(focusItems?: string[] | null): boolean {
  return !!focusItems?.length && extractLatinKeywords(focusItems).length > 0;
}

export async function matchRecipesFromDB(
  fridgeSnapshot: FridgeSnapshot,
  language: string,
  options?: {
    limit?: number;
    cuisine?: string | null;
    diet?: string | null;
    maxTime?: number | null;
    focusItems?: string[] | null;
    profile?: MatcherProfile | null;
  }
): Promise<MatchedRecipe[]> {
  const limit = options?.limit ?? 5;
  const items = fridgeSnapshot.items;
  const savedGoal = goalFromDietType(profileDiet(options?.profile));

  const inventoryKeywords = buildSearchKeywords(items);
  const focusKeywords = options?.focusItems?.length
    ? extractLatinKeywords(options.focusItems)
    : [];

  // Combine inventory + user-requested keywords for DB search
  const allKeywords = [...new Set([...inventoryKeywords, ...focusKeywords])];

  if (allKeywords.length === 0) {
    console.log("[PremiumRecipeMatcher] No latin keywords, skipping DB search");
    return [];
  }

  console.log(
    `[PremiumRecipeMatcher] Searching with keywords: ${allKeywords.join(", ")}` +
    (focusKeywords.length ? ` (focus: ${focusKeywords.join(", ")})` : "")
  );

  try {
    const { data: recipes, error } = await supabase.rpc(
      "search_recipes_by_ingredients",
      { keyword_arr: allKeywords, max_results: 300 }
    );

    if (error) {
      console.error("[PremiumRecipeMatcher] RPC error:", error.message);
      return [];
    }
    if (!recipes || recipes.length === 0) {
      console.log("[PremiumRecipeMatcher] No recipes matched keywords");
      return [];
    }

    console.log(`[PremiumRecipeMatcher] Pre-filtered ${recipes.length} recipes, scoring...`);

    const recipeIds = recipes.map((r: any) => r.id);
    const langCode = language === "ua" ? "uk" : language;
    const { data: translations } = await supabase
      .from("recipes_core_translations")
      .select("recipe_id, title, ingredients, steps")
      .in("recipe_id", recipeIds)
      .eq("language_code", langCode);

    const transMap = new Map<string, any>();
    if (translations) {
      for (const t of translations) transMap.set(t.recipe_id, t);
    }

    // search_recipes_by_ingredients does not return the batch weight or the
    // database nutrition, and widening its result type would mean recreating
    // the function. Read them alongside the translations instead.
    const { data: nutritionRows } = await supabase
      .from("recipes_core")
      .select(LIBRARY_NUTRITION_COLUMNS)
      .in("id", recipeIds);

    const nutritionById = new Map<string, LibraryNutritionRow>();
    for (const row of (nutritionRows || []) as LibraryNutritionRow[]) nutritionById.set(row.id, row);

    const inventoryNames = items.map((i) => i.name);
    const expiringNames = fridgeSnapshot.summary.expiring_soon;
    const hasFocusItems = focusKeywords.length > 0;

    const scored: Array<MatchedRecipe & { _score: number; _keepsSavedDiet: boolean }> = [];

    for (const recipe of recipes as any[]) {
      const recipeIngs: Array<{ name: string; quantity: number | null; unit: string }> =
        recipe.ingredients || [];
      if (recipeIngs.length === 0) continue;

      if (!avoidsProfileExclusions(recipeIngs.map((i) => i.name), options?.profile, focusKeywords)) continue;
      // A request without named ingredients never leaves the saved diet; one
      // that names them prefers recipes that keep it (see below the loop).
      const keepsSavedDiet = !savedGoal || dietFit(recipe, [savedGoal]) !== null;
      if (!keepsSavedDiet && !hasFocusItems) continue;

      if (options?.maxTime && recipe.total_time_minutes > options.maxTime) continue;
      if (options?.cuisine && recipe.cuisine?.toLowerCase() !== options.cuisine.toLowerCase()) continue;

      // Skip diet filter when user explicitly requested a specific ingredient
      // (e.g. user asks for salmon recipe even though they're vegetarian)
      if (options?.diet && !hasFocusItems) {
        const goal = goalFromDietType(options.diet);
        if (goal) {
          if (dietFit(recipe, [goal]) === null) continue;
        } else {
          const d = options.diet.toLowerCase();
          const rd = (recipe.diet_type || "").toLowerCase();
          const tagMatch = (recipe.tags || []).some((t: string) => t.toLowerCase().includes(d));
          if (!rd.includes(d) && !tagMatch) continue;
        }
      }

      const matched: string[] = [];
      const missing: string[] = [];
      const usesExpiring: string[] = [];

      for (const ing of recipeIngs) {
        const ingName = ing.name || "";
        let found = false;
        for (const invName of inventoryNames) {
          if (ingredientMatches(ingName, invName)) {
            matched.push(ingName);
            found = true;
            if (expiringNames.some((e) => ingredientMatches(ingName, e))) {
              usesExpiring.push(ingName);
            }
            break;
          }
        }
        if (!found) missing.push(ingName);
      }

      // When the user requested specific ingredients, the recipe must contain
      // ALL of them and must not advertise excluding any of them.
      let focusBonus = 0;
      if (hasFocusItems) {
        const focus = evaluateFocusMatch(
          { title: recipe.title, tags: recipe.tags, ingredients: recipeIngs },
          focusKeywords
        );
        if (!focus.satisfiesAll) continue;
        focusBonus = focus.hits * 50;
      } else {
        if (matched.length === 0) continue;
      }

      const matchPct = recipeIngs.length > 0 ? matched.length / recipeIngs.length : 0;
      let score = matched.length * 10 + usesExpiring.length * 25 + matchPct * 30 + focusBonus;
      score -= missing.length * 3;

      const primary = getPrimaryRecipeImage({
        recipeId: recipe.id,
        title: recipe.title || "",
        meal_type: recipe.meal_type,
        cuisine: recipe.cuisine,
        recipeImageUrl: recipe.image_url,
      });

      const trans = transMap.get(recipe.id);

      scored.push({
        recipe_id: recipe.id,
        title: recipe.title || "",
        translated_title: trans?.title || null,
        image_url: primary.url || recipe.image_url || "",
        difficulty: recipe.difficulty || "medium",
        total_time_minutes: recipe.total_time_minutes || 0,
        servings: recipe.servings || 2,
        ...cardNutrition(nutritionById.get(recipe.id)),
        total_weight_g: nutritionById.get(recipe.id)?.total_weight_g ?? null,
        ingredients: recipeIngs,
        translated_ingredients: trans?.ingredients || null,
        steps: recipe.steps || [],
        translated_steps: trans?.steps || null,
        cuisine: recipe.cuisine || null,
        diet_type: recipe.diet_type || null,
        tags: recipe.tags || [],
        matched_inventory: matched,
        missing_ingredients: missing,
        uses_expiring: usesExpiring,
        match_score: Math.max(0, score),
        _score: score,
        _keepsSavedDiet: keepsSavedDiet,
      });
    }

    scored.sort((a, b) => b._score - a._score);
    // A named ingredient outranks the saved diet ("salmon" from a vegetarian)
    // only when no recipe with it keeps the diet.
    const pool = scored.some((r) => r._keepsSavedDiet) ? scored.filter((r) => r._keepsSavedDiet) : scored;
    const results = pool.slice(0, limit).map(({ _score, _keepsSavedDiet, ...rest }) => rest);
    console.log(`[PremiumRecipeMatcher] Returning ${results.length} recipes (top score: ${results[0]?.match_score ?? 0})`);
    return results;
  } catch (err: any) {
    console.error("[PremiumRecipeMatcher] Error:", err?.message);
    return [];
  }
}

/**
 * Fallback base-recipe fetch from our curated DB.
 *
 * Used for generic recipe requests (breakfast/lunch/dinner/specific dishes) when
 * inventory keyword matching returns nothing — which happens for non-English
 * users whose inventory names don't match the English recipe data. Instead of
 * generating an AI recipe, we surface real database recipes (with photos),
 * optionally filtered by meal type / cuisine / diet / time.
 */
export async function getFallbackRecipesFromDB(
  fridgeSnapshot: FridgeSnapshot,
  language: string,
  options?: {
    limit?: number;
    cuisine?: string | null;
    diet?: string | null;
    maxTime?: number | null;
    mealType?: string | null;
    profile?: MatcherProfile | null;
  }
): Promise<MatchedRecipe[]> {
  const limit = options?.limit ?? 8;
  const savedDiet = profileDiet(options?.profile);
  try {
    let query = supabase
      .from("recipes_core")
      .select(
        "id, title, ingredients, steps, cuisine, meal_type, diet_type, tags, " +
        "prep_time_minutes, cook_time_minutes, servings, nutrition_source, kcal_per_serving, " +
        "protein_g_per_serving, carbs_g_per_serving, fat_g_per_serving, total_weight_g, image_url, quality_score"
      )
      .order("quality_score", { ascending: false })
      .limit(120);

    if (options?.mealType) query = query.ilike("meal_type", `%${options.mealType}%`);
    if (options?.cuisine) query = query.ilike("cuisine", `%${options.cuisine}%`);
    const queryDiet = options?.diet || savedDiet;
    const dietLabel = queryDiet ? libraryDietLabel(queryDiet) || (goalFromDietType(queryDiet) ? "" : queryDiet) : "";
    if (dietLabel) query = query.ilike("diet_type", `%${dietLabel}%`);

    const { data: recipes, error } = await query;
    if (error) {
      console.error("[PremiumRecipeMatcher] Fallback query error:", error.message);
      return [];
    }
    if (!recipes || recipes.length === 0) {
      console.log("[PremiumRecipeMatcher] Fallback found no base recipes");
      return [];
    }

    // The member's diet decides from the ingredient list for the diets the
    // base does not label; a rejected recipe never comes back as a fallback.
    const dietPool = applyDietToRecipes(applyDietToRecipes(recipes as any[], options?.diet), savedDiet).filter(
      (r) => avoidsProfileExclusions(recipeIngredientNames(r), options?.profile)
    );

    // Apply time filter and require at least a few ingredients
    let pool = dietPool.filter(
      (r) =>
        Array.isArray(r.ingredients) &&
        r.ingredients.length > 0 &&
        (!options?.maxTime ||
          (r.prep_time_minutes || 0) + (r.cook_time_minutes || 0) <= options.maxTime)
    );
    if (pool.length === 0) pool = dietPool;

    // Shuffle for variety, then take the requested number
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const selected = pool.slice(0, limit);

    const langCode = language === "ua" ? "uk" : language;
    const { data: translations } = await supabase
      .from("recipes_core_translations")
      .select("recipe_id, title, ingredients, steps")
      .in("recipe_id", selected.map((r) => r.id))
      .eq("language_code", langCode);

    const transMap = new Map<string, any>();
    if (translations) {
      for (const t of translations) transMap.set(t.recipe_id, t);
    }

    const inventoryNames = fridgeSnapshot.items.map((i) => i.name);
    const expiringNames = fridgeSnapshot.summary.expiring_soon;

    return selected.map((recipe) => {
      const recipeIngs: Array<{ name: string; quantity: number | null; unit: string }> =
        recipe.ingredients || [];

      const matched: string[] = [];
      const missing: string[] = [];
      const usesExpiring: string[] = [];
      for (const ing of recipeIngs) {
        const ingName = ing.name || "";
        let found = false;
        for (const invName of inventoryNames) {
          if (ingredientMatches(ingName, invName)) {
            matched.push(ingName);
            found = true;
            if (expiringNames.some((e) => ingredientMatches(ingName, e))) {
              usesExpiring.push(ingName);
            }
            break;
          }
        }
        if (!found) missing.push(ingName);
      }

      const primary = getPrimaryRecipeImage({
        recipeId: recipe.id,
        title: recipe.title || "",
        meal_type: recipe.meal_type,
        cuisine: recipe.cuisine,
        recipeImageUrl: recipe.image_url,
      });

      const trans = transMap.get(recipe.id);
      const totalTime = (recipe.prep_time_minutes || 0) + (recipe.cook_time_minutes || 0);
      const difficulty = totalTime <= 20 ? "easy" : totalTime <= 45 ? "medium" : "hard";

      return {
        recipe_id: recipe.id,
        title: recipe.title || "",
        translated_title: trans?.title || null,
        image_url: primary.url || recipe.image_url || "",
        difficulty,
        total_time_minutes: totalTime,
        servings: recipe.servings || 2,
        ...cardNutrition(recipe),
        total_weight_g: recipe.total_weight_g ?? null,
        ingredients: recipeIngs,
        translated_ingredients: trans?.ingredients || null,
        steps: recipe.steps || [],
        translated_steps: trans?.steps || null,
        cuisine: recipe.cuisine || null,
        diet_type: recipe.diet_type || null,
        tags: recipe.tags || [],
        matched_inventory: matched,
        missing_ingredients: missing,
        uses_expiring: usesExpiring,
        match_score: matched.length,
      } as MatchedRecipe;
    });
  } catch (err: any) {
    console.error("[PremiumRecipeMatcher] Fallback error:", err?.message);
    return [];
  }
}

/**
 * Find the best matching recipe photo from the DB for an AI-generated recipe.
 * Uses multi-word title searches for high-precision matching.
 * Prefers no photo over a wrong/misleading photo.
 */
export async function findRecipePhotoByTitle(
  title: string,
  language: string,
  ingredientNames?: string[]
): Promise<string> {
  try {
    const getImageUrl = (r: any): string =>
      r.image_url && r.image_url.trim() ? r.image_url : "";

    const langCode = language === "ua" ? "uk" : language;

    // Search translations, return multiple candidates for scoring
    const searchTranslations = async (keyword: string, limit = 5): Promise<Array<{ id: string; title: string; image_url: string }>> => {
      const { data: trans } = await supabase
        .from("recipes_core_translations")
        .select("recipe_id, title")
        .eq("language_code", langCode)
        .ilike("title", `%${keyword}%`)
        .limit(limit);
      if (!trans?.length) return [];
      const { data: recipes } = await supabase
        .from("recipes_core")
        .select("id, title, image_url")
        .in("id", trans.map((t: any) => t.recipe_id))
        .not("image_url", "is", null)
        .neq("image_url", "")
        .order("quality_score", { ascending: false })
        .limit(limit);
      return (recipes || []).filter((r: any) => getImageUrl(r));
    };

    const searchEnglish = async (keyword: string, limit = 5): Promise<Array<{ id: string; title: string; image_url: string }>> => {
      const { data } = await supabase
        .from("recipes_core")
        .select("id, title, image_url")
        .ilike("title", `%${keyword}%`)
        .not("image_url", "is", null)
        .neq("image_url", "")
        .order("quality_score", { ascending: false })
        .limit(limit);
      return (data || []).filter((r: any) => getImageUrl(r));
    };

    if (!title || title.trim().length < 2) return "";

    const titleTrimmed = title.trim();
    const titleLower = titleTrimmed.toLowerCase();
    const titleWords = titleLower.split(/\s+/).filter((w) => w.length > 2);
    const significantWords = titleWords.filter((w) => w.length > 3);

    // --- STEP 1: Full title search (highest confidence) ---
    let candidates = await searchTranslations(titleTrimmed);
    if (candidates.length > 0) {
      console.log(`[PhotoLookup] Full title match "${titleTrimmed}" → "${candidates[0].title}"`);
      return candidates[0].image_url;
    }

    candidates = await searchEnglish(titleTrimmed);
    if (candidates.length > 0) {
      console.log(`[PhotoLookup] Full EN title match "${titleTrimmed}" → "${candidates[0].title}"`);
      return candidates[0].image_url;
    }

    // --- STEP 2: Multi-word combined search (2+ significant words) ---
    if (significantWords.length >= 2) {
      for (let i = 0; i < significantWords.length - 1 && i < 3; i++) {
        for (let j = i + 1; j < significantWords.length && j < 4; j++) {
          const combo = `${significantWords[i]} ${significantWords[j]}`;
          const isLatin = /^[a-z]/.test(significantWords[i]);

          candidates = isLatin
            ? await searchEnglish(combo, 3)
            : await searchTranslations(combo, 3);

          if (candidates.length > 0) {
            console.log(`[PhotoLookup] Combo "${combo}" → "${candidates[0].title}"`);
            return candidates[0].image_url;
          }
        }
      }
    }

    // --- STEP 3: Single longest significant word (only if very specific, 6+ chars) ---
    const specificWords = significantWords
      .filter((w) => w.length >= 6)
      .sort((a, b) => b.length - a.length);

    for (const w of specificWords.slice(0, 2)) {
      const isLatin = /^[a-z]/.test(w);
      candidates = isLatin
        ? await searchEnglish(w, 3)
        : await searchTranslations(w, 3);

      if (candidates.length > 0) {
        console.log(`[PhotoLookup] Specific word "${w}" → "${candidates[0].title}"`);
        return candidates[0].image_url;
      }
    }

    // --- No confident match found — return empty (better than a wrong photo) ---
    console.log(`[PhotoLookup] No confident match for: "${titleTrimmed}"`);
    return "";
  } catch (err: any) {
    console.warn(`[PhotoLookup] Error:`, err?.message);
    return "";
  }
}
