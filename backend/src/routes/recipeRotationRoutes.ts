/**
 * Holo upgrade S17: "For you" daily rotation (C5).
 *
 *   GET  /api/recipes/for-you?date=YYYY-MM-DD&goals=a,b   ranked library recipes
 *   POST /api/recipes/seen { recipe_key, cooked? }         user opened / cooked one
 *
 * No model call anywhere: candidates come from `recipes_core`, ranking is
 * `recipes/rotation.ts`, nutrition numbers are the database's per-serving
 * values. Rows shown are recorded in `seen_recipes` once per day
 * (`shown_at` fixed to the civil midnight, so the PK makes it idempotent).
 * Open to every tier: the rail is the Free experience of the Recipes page.
 */

import { createHash } from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { authMiddleware, type AuthRequest } from '../middlewares/authMiddleware.js';
import { aiRateLimit } from '../middlewares/rateLimiter.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { dayRange } from './mealRoutes.js';
import { goalFromDietType, parseGoals, type DietGoal } from '../recipes/diets.js';
import { fridgePool, ingredientAmounts, ingredientNames, rankForYou, shownAtFor, type RankedRecipe, type RotationInput, type RotationRecipe, type SeenRow } from '../recipes/rotation.js';
import { mapLimit } from '../utils/mapLimit.js';
import { normalizeRecipeLanguageCode } from '../utils/languageDetection.js';
import { hasDbNutrition, libraryNutrition } from '../plan/library.js';
import { notStreakReward } from '../recipes/streakRewards.js';

export interface RotationDeps {
  supabase?: any;
  now?: () => Date;
}

const RECIPE_COLUMNS = 'id, recipe_key, title, cuisine, meal_type, diet_type, tags, ingredients, image_url, prep_time_minutes, cook_time_minutes, nutrition_source, kcal_per_serving, protein_g_per_serving, servings, total_weight_g, equipment, created_at';
const POOL_PAGE = 1000;
const POOL_TTL_MS = 30 * 60_000;
const CANDIDATE_LIMIT = 400;
const RAIL_LIMIT = 4;
const POOL_RESULT_TTL_MS = 10 * 60_000;
const POOL_RESULT_MAX = 5_000;
const TITLE_CHUNK = 200;
const TITLE_CONCURRENCY = 4;

const seenBody = z.object({
  recipe_key: z.string().trim().min(1).max(200),
  cooked: z.boolean().optional(),
});

export interface ForYouItem {
  id: string;
  recipe_key: string;
  title: string;
  image_url: string | null;
  cuisine: string | null;
  /** breakfast | lunch | dinner | snack | dessert — lets a Holo suggestion open the exact dish (8 Oct). */
  meal_type: string | null;
  /** Protein per serving (g), database value. */
  protein_g: number | null;
  minutes: number | null;
  kcal_per_serving: number | null;
  /** Same figure the recipe page quotes: kcal per serving × servings ÷ batch weight × 100. */
  kcal_per_100g: number | null;
  matched: number;
  total: number;
  expiring_used: number;
  missing: string[];
  /** Every ingredient name, so the client can match against the fridge with the recipe page's engine. */
  ingredient_names: string[];
  /** Servings the recipe makes (14 Dec 2026: Cook now shows it next to the time). */
  servings: number | null;
  /** Kitchen tools (recipes_core.equipment), e.g. oven, blender, no_cook; Cook now's "No oven". */
  equipment: string[];
  /** Each ingredient's amount, same order as `ingredient_names`: Cook now's "Add to list". */
  ingredient_amounts: { q: number | null; u: string | null }[];
}

/** Mirrors `recipeNutritionPer100g` on the client so the card and the recipe page agree. Database values only. */
export function kcalPer100g(recipe: { nutrition_source?: string | null; kcal_per_serving?: number | null; servings?: number | null; total_weight_g?: number | null }): number | null {
  if (!hasDbNutrition({ nutrition_source: recipe.nutrition_source ?? null, kcal_per_serving: recipe.kcal_per_serving ?? null })) return null;
  const kcal = Number(recipe.kcal_per_serving);
  const servings = Number(recipe.servings);
  const weight = Number(recipe.total_weight_g);
  if (!(kcal > 0) || !(servings > 0) || !(weight > 0)) return null;
  const per100 = ((kcal * servings) / weight) * 100;
  return per100 < 5 || per100 > 900 ? null : Math.round(per100);
}

export function toItem(r: RankedRecipe, title?: string): ForYouItem {
  const nutrition = libraryNutrition({
    nutrition_source: r.recipe.nutrition_source ?? null,
    kcal_per_serving: r.recipe.kcal_per_serving ?? null,
    protein_g_per_serving: r.recipe.protein_g_per_serving ?? null,
    carbs_g_per_serving: null,
    fat_g_per_serving: null,
  });
  const cook = Number(r.recipe.cook_time_minutes);
  return {
    id: r.recipe.id,
    recipe_key: r.key,
    title: title ?? r.recipe.title,
    image_url: r.recipe.image_url ?? null,
    cuisine: r.recipe.cuisine ?? null,
    meal_type: (r.recipe as { meal_type?: string | null }).meal_type ?? null,
    protein_g: nutrition ? Math.round(nutrition.protein_g) : null,
    // The recipe page reports cooking time only; the card quotes the same number.
    minutes: cook > 0 ? Math.round(cook) : null,
    kcal_per_serving: nutrition?.kcal ?? null,
    kcal_per_100g: kcalPer100g(r.recipe),
    matched: r.matched,
    total: r.total,
    expiring_used: r.expiringUsed,
    missing: r.missing.slice(0, 3),
    ingredient_names: ingredientNames(r.recipe.ingredients),
    ingredient_amounts: ingredientAmounts(r.recipe.ingredients),
    servings: Number((r.recipe as { servings?: number | null }).servings) > 0 ? Math.round(Number((r.recipe as { servings?: number | null }).servings)) : null,
    equipment: Array.isArray((r.recipe as { equipment?: unknown }).equipment) ? ((r.recipe as { equipment?: unknown[] }).equipment ?? []).filter((e): e is string => typeof e === 'string') : [],
  };
}

export function createRecipeRotationRoutes(deps: RotationDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  const now = deps.now ?? (() => new Date());
  const router = Router();

  // "Recipes from your fridge" scans the whole library, not the rail's top-400:
  // for a 26-item fridge the top-400 held 7 rows within two ingredients and
  // the library 51. The rows (~5 MB with ingredients) are static, so they are
  // read once per process per half hour and shared by every user.
  let poolCache: { at: number; rows: RotationRecipe[] } | null = null;
  let poolInflight: Promise<RotationRecipe[]> | null = null;
  const poolCandidates = async (): Promise<RotationRecipe[]> => {
    const t = now().getTime();
    if (poolCache && t - poolCache.at < POOL_TTL_MS) return poolCache.rows;
    if (poolInflight) return poolInflight;
    poolInflight = (async () => {
      const rows: RotationRecipe[] = [];
      for (let from = 0; ; from += POOL_PAGE) {
        const { data, error } = await db()
          .from('recipes_core')
          .select(RECIPE_COLUMNS)
          .neq('core_exclude', true)
          .order('quality_score', { ascending: false })
          .range(from, from + POOL_PAGE - 1);
        if (error) throw error;
        if (!data?.length) break;
        rows.push(...(data as RotationRecipe[]).filter(notStreakReward));
        if (data.length < POOL_PAGE) break;
      }
      poolCache = { at: now().getTime(), rows };
      return rows;
    })().finally(() => {
      poolInflight = null;
    });
    return poolInflight;
  };

  // The rail's top-400 is the same static rows for every user, like the pool.
  let railCache: { at: number; rows: RotationRecipe[] } | null = null;
  let railInflight: Promise<RotationRecipe[]> | null = null;
  const railCandidates = async (): Promise<RotationRecipe[]> => {
    if (railCache && now().getTime() - railCache.at < POOL_TTL_MS) return railCache.rows;
    if (railInflight) return railInflight;
    railInflight = (async () => {
      const { data, error } = await db().from('recipes_core').select(RECIPE_COLUMNS).order('quality_score', { ascending: false }).limit(CANDIDATE_LIMIT);
      if (error) throw error;
      const rows = (data ?? []) as RotationRecipe[];
      railCache = { at: now().getTime(), rows };
      return rows;
    })().finally(() => {
      railInflight = null;
    });
    return railInflight;
  };

  // Scoring the whole library is the expensive step of this route, and its
  // result only moves with the fridge, the profile, the day or the library.
  const poolResults = new Map<string, { at: number; pool: RankedRecipe[] }>();
  const fridgePoolFor = async (input: RotationInput): Promise<RankedRecipe[]> => {
    const candidates = await poolCandidates();
    const key = createHash('sha1')
      .update(JSON.stringify([poolCache?.at, input.date, input.goals, input.allergens, input.dislikes, input.inventory]))
      .digest('base64');
    const t = now().getTime();
    const hit = poolResults.get(key);
    if (hit && t - hit.at < POOL_RESULT_TTL_MS) return hit.pool;
    const pool = fridgePool({ ...input, candidates });
    poolResults.delete(key);
    poolResults.set(key, { at: t, pool });
    if (poolResults.size > POOL_RESULT_MAX) poolResults.delete(poolResults.keys().next().value as string);
    return pool;
  };

  // The language the app is showing wins (`?lang=`), then the saved setting, then the header:
  // a device switched to ru with `user_settings.language = ua` was getting Ukrainian titles (8 Oct).
  const languageFor = (query: unknown, saved: unknown, header: unknown): string => {
    const pick = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    const raw = pick(query) ?? pick(saved) ?? pick(header) ?? 'en';
    return normalizeRecipeLanguageCode(raw);
  };

  // Library titles are static too; a missing translation is remembered as null
  // so it is not asked for again on every request.
  const titleCache = new Map<string, { at: number; titles: Map<string, string | null> }>();
  const localizedTitles = async (rows: RankedRecipe[], lang: string): Promise<Map<string, string>> => {
    const out = new Map<string, string>();
    if (lang === 'en' || rows.length === 0) return out;
    const t = now().getTime();
    let entry = titleCache.get(lang);
    if (!entry || t - entry.at >= POOL_TTL_MS) {
      entry = { at: t, titles: new Map() };
      titleCache.set(lang, entry);
    }
    const known = entry.titles;
    const ids = [...new Set(rows.map((r) => r.recipe.id))];
    const missing = ids.filter((id) => !known.has(id));
    // The fridge pool is uncapped; chunks keep each request URL a sane length.
    const chunks: string[][] = [];
    for (let i = 0; i < missing.length; i += TITLE_CHUNK) chunks.push(missing.slice(i, i + TITLE_CHUNK));
    await mapLimit(chunks, TITLE_CONCURRENCY, async (chunk) => {
      const { data, error } = await db().from('recipes_core_translations').select('recipe_id, title').in('recipe_id', chunk).eq('language_code', lang);
      if (error) {
        logger.warn({ code: error.code }, 'for-you titles failed');
        return;
      }
      const found = new Map<string, string | null>();
      for (const row of (data ?? []) as { recipe_id: string; title: string | null }[]) found.set(row.recipe_id, row.title || null);
      for (const id of chunk) known.set(id, found.get(id) ?? null);
    });
    for (const id of ids) {
      const title = known.get(id);
      if (title) out.set(id, title);
    }
    return out;
  };

  router.get('/for-you', authMiddleware, aiRateLimit, async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const offset = Number(req.query.offset ?? 0) || 0;
    const date = typeof req.query.date === 'string' ? req.query.date : new Date(now().getTime() - offset * 60_000).toISOString().slice(0, 10);
    if (!dayRange(date, 0)) return res.status(400).json({ success: false, code: 'INVALID_DATE', message: 'date must be YYYY-MM-DD' });

    const sinceIso = new Date(now().getTime() - 14 * 86_400_000).toISOString();
    const [{ data: inv }, { data: settings }, { data: seenRows }, { data: candidates, error }] = await Promise.all([
      db().from('inventory_items').select('name, expiration_date').eq('user_id', userId).limit(200),
      db().from('user_settings').select('diet_type, allergies, disliked_ingredients, language').eq('user_id', userId).maybeSingle(),
      db().from('seen_recipes').select('recipe_key, shown_at, cooked').eq('user_id', userId).gte('shown_at', sinceIso).limit(500),
      railCandidates().then(
        (rows) => ({ data: rows, error: null }),
        (e: { code?: string }) => ({ data: null, error: e ?? {} }),
      ),
    ]);
    if (error) {
      logger.warn({ code: error.code }, 'for-you candidates failed');
      return res.status(503).json({ success: false, code: 'RECIPES_UNAVAILABLE', message: 'Try again in a minute.' });
    }

    // Saved goal first, then any device-side goals the client sends (S21 moves them server-side).
    const goals: DietGoal[] = [];
    const saved = goalFromDietType(settings?.diet_type);
    if (saved) goals.push(saved);
    for (const g of parseGoals(req.query.goals)) if (!goals.includes(g)) goals.push(g);

    const rotationInput = {
      candidates: (candidates ?? []).filter(notStreakReward),
      inventory: (inv ?? []).map((r: any) => ({ name: r.name, expiration_date: r.expiration_date })),
      goals,
      allergens: settings?.allergies ?? [],
      dislikes: settings?.disliked_ingredients ?? [],
      seen: (seenRows ?? []) as SeenRow[],
      date,
      now: now(),
      limit: RAIL_LIMIT,
    };
    const ranked = rankForYou(rotationInput);
    // "N recipes from your fridge": the whole library, no rotation, most complete first.
    // A failed scan costs the count, not the rail.
    let pool: RankedRecipe[] = [];
    try {
      pool = await fridgePoolFor(rotationInput);
    } catch (e) {
      logger.warn({ err: e instanceof Error ? e.message : String(e) }, 'for-you fridge pool failed');
      pool = fridgePool(rotationInput);
    }

    // Record today's rail once; a repeat call on the same day hits the PK and is ignored.
    if (ranked.length) {
      const { error: insErr } = await db()
        .from('seen_recipes')
        .insert(ranked.map((r, i) => ({ user_id: userId, recipe_key: r.key, shown_at: shownAtFor(date, i), cooked: false })));
      if (insErr && insErr.code !== '23505') logger.warn({ code: insErr.code }, 'seen_recipes insert failed');
    }

    // Titles in the user's language (`recipes_core_translations`, every language
    // covered, Mariia 8 Oct); ingredient names stay English, they are match keys.
    const titles = await localizedTitles([...ranked, ...pool], languageFor(req.query.lang, settings?.language, req.headers['x-app-lang']));
    const item = (r: RankedRecipe) => toItem(r, titles.get(r.recipe.id));
    return res.json({ success: true, date, goals, items: ranked.map(item), fridge_pool: pool.map(item) });
  });

  router.post('/seen', authMiddleware, aiRateLimit, async (req: AuthRequest, res: Response) => {
    const parsed = seenBody.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_SEEN', message: 'recipe_key is required' });
    const { error } = await db()
      .from('seen_recipes')
      .insert({ user_id: req.user!.id, recipe_key: parsed.data.recipe_key, shown_at: now().toISOString(), cooked: parsed.data.cooked ?? false });
    if (error && error.code !== '23505') {
      logger.warn({ code: error.code }, 'seen_recipes mark failed');
      return res.status(500).json({ success: false, code: 'SEEN_FAILED' });
    }
    return res.status(204).end();
  });

  return router;
}

export const recipeRotationRoutes = createRecipeRotationRoutes();
