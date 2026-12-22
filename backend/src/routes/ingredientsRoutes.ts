/**
 * Ingredients API Routes
 *
 * Localized search over `ingredient_catalog` — one row per canonical food,
 * carrying a clean name in all 15 supported languages. This is what the
 * "Include ingredients" screen searches; `products` remains the nutrition
 * source and is not searched here.
 *
 * - GET /search — ranked search in the caller's language
 */

import { Router, type Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase } from '../config/supabase.js';
import { isSupportedLanguage } from '../utils/languageDetection.js';
import { normalizeIngredientText } from '../utils/ingredientSearchText.js';

const router = Router();

/**
 * GET /api/ingredients/search
 *
 * Query params:
 * - q: search query (required, min 2 characters after normalization)
 * - lang: app language code (default 'en'; unsupported codes fall back to 'en')
 * - limit: max results (default 30, max 50)
 *
 * An unusable query answers with an empty list rather than an error: the
 * search box must never be able to put the screen into a failed state.
 */
router.get('/search', async (req: AuthRequest, res: Response) => {
  const empty = { success: true, data: { ingredients: [], count: 0 } };

  try {
    const { q, lang, limit: limitStr } = req.query;

    if (!q || typeof q !== 'string') return res.json(empty);

    // The same folding that produced ingredient_catalog.search_i18n, so the
    // query and the stored text are comparable.
    const query = normalizeIngredientText(q);
    if (query.length < 2) return res.json(empty);

    const language =
      typeof lang === 'string' && isSupportedLanguage(lang) ? lang : 'en';
    const limit = Math.min(Math.max(parseInt(limitStr as string, 10) || 30, 1), 50);

    const { data, error } = await supabase.rpc('search_ingredients_by_name', {
      p_query: query,
      p_lang: language,
      p_limit: limit,
    });

    if (error) throw new Error(error.message);

    const ingredients = (data ?? []).map((row: any) => ({
      canonical_key: row.canonical_key,
      // The name in the caller's language, falling back to English only for
      // an item whose translation is genuinely missing.
      name: row.name_i18n?.[language] || row.name_i18n?.en || row.name_en,
      name_en: row.name_en,
      category: row.category,
      kcal_per_100g: row.kcal_per_100g,
      protein_per_100g: row.protein_per_100g,
      fat_per_100g: row.fat_per_100g,
      carbs_per_100g: row.carbs_per_100g,
    }));

    return res.json({
      success: true,
      data: { ingredients, count: ingredients.length },
    });
  } catch (error: any) {
    // Degrade to no results instead of a 500: the caller renders "no products
    // found" and the user can still add a custom product.
    console.error('[IngredientsRoutes] Search failed:', error);
    return res.json(empty);
  }
});

export default router;
