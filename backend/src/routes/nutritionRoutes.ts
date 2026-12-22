/**
 * Nutrition routes (Holo upgrade S3, B4.6):
 *
 *   GET /api/foods/search?q=&mode=fridge|meal   Standard+, per-user rate; FatSecret and Holo's
 *                                                product base (food_search_products, 2.66 M
 *                                                products) in parallel, merged; ingredient_catalog
 *                                                (USDA values) only when both are empty
 *   GET /api/foods/barcode/:gtin                 signed in; OFF → FatSecret
 *   GET /api/nutrition/goal                      Standard+
 *   PUT /api/nutrition/goal                      Standard+, manual or Mifflin-St Jeor formula
 *   PUT /api/nutrition/weight-goal               Standard+, goal weight + pace; Apply sets the target
 *
 * Both routers are mounted behind `authMiddleware` in server.ts. Nothing here
 * calls a model; kcal figures come from the database through nutrition/math.ts.
 * Request bodies and food names are never logged (B4.7).
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { rateLimiter } from '../middlewares/rateLimiter.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { requireTier } from '../entitlements/tier.js';
import { normalizeBarcode } from '../nutrition/barcode.js';
import { catalogEnglishTerms, searchCatalog } from '../nutrition/catalog.js';
import { fatsecretConfigured } from '../nutrition/config.js';
import { FatSecretError, searchFoods } from '../nutrition/fatsecret.js';
import { groundByBarcode } from '../nutrition/ground.js';
import { kcalTargetFromFormula, weightGoalSuggestion, WEIGHT_GOAL_PACES, type FormulaInput, type WeightGoalSuggestion } from '../nutrition/math.js';
import { mapFoodDbProduct } from '../nutrition/off.js';
import { ATTRIBUTION, type Food } from '../nutrition/types.js';
import { endOpenChallenges } from '../bridge/goalChallenge.js';
import { searchFoodDb, type FoodDbProduct } from '../services/foodDbService.js';

// ─── /api/foods ──────────────────────────────────────────────────────────────

export const foodsRouter = Router();

const searchQuery = z.object({
  q: z.string().trim().min(3).max(80),
  mode: z.enum(['fridge', 'meal']).default('fridge'),
  region: z.string().trim().length(2).optional(),
  language: z.string().trim().min(2).max(5).optional(),
});

/** Per-user burst guard for typed search (debounced client, 350 ms, ≥3 chars). */
const searchLimiter = rateLimiter({
  windowSec: 60,
  max: 60,
  key: (req) => `foods:${(req as AuthRequest).user?.id ?? req.ip ?? 'unknown'}`,
});

const SEARCH_LIMIT = 20;
/** FatSecret's generic foods ("Halloumi, 100 g") open the list, but Holo's products start no later than this row. */
const FATSECRET_LEAD = 8;

/**
 * Holo's product base for a typed query. Most of the 2.66 M products carry
 * only English, German or French names, so when the caller's language yields
 * a short list the catalog's aliases translate the word ("халумі" →
 * "halloumi") and the English search fills the rest. The matched name is
 * what the user sees, so a hit on a Ukrainian name shows the Ukrainian name.
 */
async function searchHoloDb(q: string, language: string | undefined): Promise<Food[]> {
  let rows = await searchFoodDb(q, { language, limit: SEARCH_LIMIT });
  if (language && rows.length < SEARCH_LIMIT / 2) {
    for (const term of await catalogEnglishTerms(q, { language })) {
      const more = await searchFoodDb(term, { language: 'en', limit: SEARCH_LIMIT });
      rows = rows.concat(more.filter((m) => !rows.some((r) => r.code === m.code)));
      if (rows.length >= SEARCH_LIMIT) break;
    }
  }
  return rows.slice(0, SEARCH_LIMIT).flatMap((row: FoodDbProduct) => {
    const food = mapFoodDbProduct(row, row.code);
    return food ? [{ ...food, name: row.match_name ?? food.name }] : [];
  });
}

/** One list, one row per product: FatSecret's first rows, Holo's products, then the rest of FatSecret. */
export function mergeSearchResults(fatsecret: Food[], holo: Food[], limit: number = SEARCH_LIMIT): Food[] {
  const seen = new Set<string>();
  const out: Food[] = [];
  const push = (food: Food) => {
    const key = food.barcode ? `barcode:${food.barcode}` : `${food.db_source}:${food.db_ref}`;
    if (out.length >= limit || seen.has(key)) return;
    seen.add(key);
    out.push(food);
  };
  fatsecret.slice(0, FATSECRET_LEAD).forEach(push);
  holo.forEach(push);
  fatsecret.slice(FATSECRET_LEAD).forEach(push);
  return out;
}

foodsRouter.get('/search', requireTier('foods_search'), searchLimiter, async (req: AuthRequest, res: Response) => {
  const parsed = searchQuery.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ success: false, code: 'INVALID_QUERY', message: 'Type at least three characters.' });
  }
  const { q, mode } = parsed.data;
  const language = parsed.data.language?.toLowerCase();
  const holoPending = searchHoloDb(q, language); // never rejects
  let fatsecret: Food[] = [];
  if (fatsecretConfigured()) {
    try {
      fatsecret = await searchFoods(q, { region: parsed.data.region?.toUpperCase(), language, maxResults: SEARCH_LIMIT });
    } catch (err) {
      const kind = err instanceof FatSecretError ? err.kind : 'unknown';
      logger.warn({ kind }, 'foods.search failed');
    }
  }
  const holo = await holoPending;
  if (fatsecret.length > 0 || holo.length > 0) {
    const attribution = [fatsecret.length > 0 ? ATTRIBUTION.fatsecret : null, holo.length > 0 ? ATTRIBUTION.off : null].filter(Boolean).join(' · ');
    return res.json({ success: true, data: { items: mergeSearchResults(fatsecret, holo), mode, attribution } });
  }
  const items = await searchCatalog(q, SEARCH_LIMIT, { language });
  return res.json({ success: true, data: { items, mode, attribution: ATTRIBUTION.catalog } });
});

foodsRouter.get('/barcode/:gtin', async (req: AuthRequest, res: Response) => {
  if (!req.user?.id) {
    return res.status(401).json({ success: false, error: 'authentication_required', message: 'Authentication required' });
  }
  const code = normalizeBarcode(req.params.gtin);
  if (!code) {
    return res.status(400).json({ success: false, code: 'INVALID_BARCODE', message: 'That barcode could not be read.' });
  }
  const region = typeof req.query.region === 'string' ? req.query.region.toUpperCase() : null;
  const language = typeof req.query.language === 'string' ? req.query.language.toLowerCase() : null;

  const outcome = await groundByBarcode({ barcode: code.raw, userId: req.user.id, region, language });
  if (outcome.status === 'matched') {
    return res.json({ success: true, data: { food: outcome.food, via: outcome.via, attribution: ATTRIBUTION[outcome.food.db_source] } });
  }
  if (outcome.reason === 'rate_limited') {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ success: false, code: 'RATE_LIMITED', message: 'Try again in a minute.' });
  }
  if (outcome.reason === 'provider_unavailable') {
    return res.status(503).json({ success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' });
  }
  return res.status(404).json({ success: false, code: 'NOT_FOUND', reason: outcome.reason });
});

// ─── /api/nutrition ──────────────────────────────────────────────────────────

export const nutritionRouter = Router();

const GOAL_COLUMNS = 'user_id, kcal_target, protein_g, carbs_g, fat_g, method, sex, birth_year, height_cm, weight_kg, activity_level, goal_weight_kg, pace_kg_week, weight_goal_applied, updated_at';

interface GoalRow {
  user_id: string;
  kcal_target: number;
  method: 'manual' | 'formula';
  sex: FormulaInput['sex'] | null;
  birth_year: number | null;
  height_cm: number | string | null;
  weight_kg: number | string | null;
  activity_level: FormulaInput['activity_level'] | null;
  goal_weight_kg: number | string | null;
  pace_kg_week: number | string | null;
  weight_goal_applied: boolean | null;
  [key: string]: unknown;
}

const num = (v: number | string | null | undefined): number | null => (v == null ? null : Number(v));

/** The Mifflin inputs on a row, when all five are there (formula goals, or a weight goal saved with measurements). */
function formulaInputOf(row: Partial<GoalRow> | null | undefined): FormulaInput | null {
  if (!row || !row.sex || row.birth_year == null || row.height_cm == null || row.weight_kg == null || !row.activity_level) return null;
  return { sex: row.sex, birth_year: row.birth_year, height_cm: Number(row.height_cm), weight_kg: Number(row.weight_kg), activity_level: row.activity_level };
}

/** The suggestion for a row with a goal weight, a pace and the measurements; null otherwise. */
function suggestionOf(row: Partial<GoalRow> | null | undefined): WeightGoalSuggestion | null {
  const input = formulaInputOf(row);
  const goal = num(row?.goal_weight_kg);
  const pace = num(row?.pace_kg_week);
  if (!input || goal == null || pace == null) return null;
  return weightGoalSuggestion(input, goal, pace);
}

/** What the client reads: the row with numerics as numbers plus `weight_goal`. */
function presentGoal(row: GoalRow | null): (Record<string, unknown> & { weight_goal: WeightGoalSuggestion | null }) | null {
  if (!row) return null;
  return {
    ...row,
    height_cm: num(row.height_cm),
    weight_kg: num(row.weight_kg),
    goal_weight_kg: num(row.goal_weight_kg),
    pace_kg_week: num(row.pace_kg_week),
    weight_goal_applied: row.weight_goal_applied === true,
    weight_goal: suggestionOf(row),
  };
}

async function readGoalRow(userId: string): Promise<{ row: GoalRow | null; error: { code?: string } | null }> {
  const { data, error } = await supabase.from('user_nutrition_goal').select(GOAL_COLUMNS).eq('user_id', userId).maybeSingle();
  return { row: (data as GoalRow | null) ?? null, error: error ?? null };
}

const macroSchema = z.number().int().min(0).max(1000).nullable().optional();

const manualGoal = z.object({
  method: z.literal('manual'),
  kcal_target: z.number().int().min(800).max(6000),
  protein_g: macroSchema,
  carbs_g: macroSchema,
  fat_g: macroSchema,
});

const formulaGoal = z.object({
  method: z.literal('formula'),
  sex: z.enum(['male', 'female']),
  birth_year: z.number().int().min(1900).max(2015),
  height_cm: z.number().min(100).max(250),
  weight_kg: z.number().min(30).max(300),
  activity_level: z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']),
  protein_g: macroSchema,
  carbs_g: macroSchema,
  fat_g: macroSchema,
});

const goalBody = z.discriminatedUnion('method', [manualGoal, formulaGoal]);

nutritionRouter.get('/goal', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  // A finished LEGRAM challenge gives the client's own goal back before it is read.
  await endOpenChallenges(req.user!.id, new Date().toISOString().slice(0, 10)).catch(() => undefined);
  const { row, error } = await readGoalRow(req.user!.id);
  if (error) {
    logger.error({ code: error.code }, 'nutrition.goal read failed');
    return res.status(500).json({ success: false, code: 'GOAL_READ_FAILED' });
  }
  return res.json({ success: true, data: { goal: presentGoal(row) } });
});

nutritionRouter.put('/goal', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const parsed = goalBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, code: 'INVALID_GOAL', issues: parsed.error.issues.map((i) => i.path.join('.')) });
  }
  const body = parsed.data;
  const row: Record<string, unknown> = {
    user_id: req.user!.id,
    method: body.method,
    protein_g: body.protein_g ?? null,
    carbs_g: body.carbs_g ?? null,
    fat_g: body.fat_g ?? null,
    updated_at: new Date().toISOString(),
  };

  if (body.method === 'manual') {
    // A typed target is the user's own number: the weight-goal suggestion no longer drives it.
    Object.assign(row, { kcal_target: body.kcal_target, sex: null, birth_year: null, height_cm: null, weight_kg: null, activity_level: null, weight_goal_applied: false });
  } else {
    // While Apply is in force, new measurements move the target with the suggestion, not back to plain upkeep.
    const { row: existing, error: readError } = await readGoalRow(req.user!.id);
    if (readError) {
      logger.error({ code: readError.code }, 'nutrition.goal read failed');
      return res.status(500).json({ success: false, code: 'GOAL_READ_FAILED' });
    }
    const applied = existing?.weight_goal_applied === true;
    const suggestion = applied ? suggestionOf({ ...existing, ...body }) : null;
    Object.assign(row, {
      kcal_target: suggestion ? suggestion.suggested_kcal : kcalTargetFromFormula(body),
      sex: body.sex,
      birth_year: body.birth_year,
      height_cm: body.height_cm,
      weight_kg: body.weight_kg,
      activity_level: body.activity_level,
    });
  }

  const { data, error } = await supabase.from('user_nutrition_goal').upsert(row, { onConflict: 'user_id' }).select(GOAL_COLUMNS).single();
  if (error) {
    logger.error({ code: error.code }, 'nutrition.goal write failed');
    return res.status(500).json({ success: false, code: 'GOAL_WRITE_FAILED' });
  }
  return res.json({ success: true, data: { goal: presentGoal(data as GoalRow) } });
});

const measurements = z.object({
  sex: z.enum(['male', 'female']),
  birth_year: z.number().int().min(1900).max(2015),
  height_cm: z.number().min(100).max(250),
  weight_kg: z.number().min(30).max(300),
  activity_level: z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']),
});

const weightGoalBody = z.object({
  goal_weight_kg: z.number().min(30).max(300).nullable(),
  pace_kg_week: z.union([z.literal(0.25), z.literal(0.5), z.literal(0.75)]).nullable(),
  /** The Apply tap: the stored target becomes the suggestion. Save-only leaves the target alone. */
  apply: z.boolean().optional(),
  /** Needed when the row has no Mifflin inputs yet; stored on the row for the kcal goal too. */
  measurements: measurements.optional(),
});

/**
 * Goal weight and pace (13 Oct, Activity page). The suggestion is computed
 * here from the row's Mifflin inputs; `apply` is the only thing that writes
 * it into `kcal_target`. A user without a goal row gets one (method formula,
 * target = upkeep) because a target is needed to store anything on the row.
 */
nutritionRouter.put('/weight-goal', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const parsed = weightGoalBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, code: 'INVALID_WEIGHT_GOAL', issues: parsed.error.issues.map((i) => i.path.join('.')) });
  }
  const body = parsed.data;
  const { row: existing, error: readError } = await readGoalRow(req.user!.id);
  if (readError) {
    logger.error({ code: readError.code }, 'nutrition.goal read failed');
    return res.status(500).json({ success: false, code: 'GOAL_READ_FAILED' });
  }

  const clearing = body.goal_weight_kg == null;
  const input = body.measurements ?? formulaInputOf(existing);
  if (!clearing && !input) return res.status(400).json({ success: false, code: 'MEASUREMENTS_REQUIRED' });
  if (!clearing && body.pace_kg_week == null) return res.status(400).json({ success: false, code: 'INVALID_WEIGHT_GOAL', issues: ['pace_kg_week'] });

  // Postgres checks NOT NULL on the proposed tuple before ON CONFLICT resolves, so an
  // upsert that leaves out kcal_target / method fails with 23502 even for an existing
  // row (13 Oct, Mariia's "Save goal only" spinner). Start from the stored row.
  const row: Record<string, unknown> = {
    ...(existing ?? {}),
    user_id: req.user!.id,
    goal_weight_kg: clearing ? null : body.goal_weight_kg,
    pace_kg_week: clearing ? null : body.pace_kg_week,
    weight_goal_applied: false,
    updated_at: new Date().toISOString(),
  };
  if (body.measurements) Object.assign(row, body.measurements);
  if (!existing) {
    if (!input) return res.status(400).json({ success: false, code: 'MEASUREMENTS_REQUIRED' });
    Object.assign(row, { method: 'formula', kcal_target: kcalTargetFromFormula(input), protein_g: null, carbs_g: null, fat_g: null });
  }
  if (!clearing && body.apply && input) {
    const suggestion = weightGoalSuggestion(input, body.goal_weight_kg!, body.pace_kg_week!);
    Object.assign(row, { kcal_target: suggestion.suggested_kcal, weight_goal_applied: true });
  }

  const { data, error } = await supabase.from('user_nutrition_goal').upsert(row, { onConflict: 'user_id' }).select(GOAL_COLUMNS).single();
  if (error) {
    logger.error({ code: error.code }, 'nutrition.weight_goal write failed');
    return res.status(500).json({ success: false, code: 'GOAL_WRITE_FAILED' });
  }
  return res.json({ success: true, data: { goal: presentGoal(data as GoalRow) } });
});
