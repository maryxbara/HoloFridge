/**
 * Cook it anyway (A9, B5.7). Mounted under /api/recipes, before the legacy
 * recipes router; auth is per route so anonymous library browsing stays open.
 *
 *   GET  /api/recipes/swaps/rules             Standard+   active substitution rules (for the list chip)
 *   POST /api/recipes/:key/swaps              Standard+   deterministic swaps from the fridge, nutrition from the database
 *   POST /api/recipes/:key/adapt              Premium     one `recipe_adapt` call; replacements only from offered ids
 *
 * `:key` is a recipes_core id (uuid) or `recipe_key`. For recipes the library
 * does not hold (AI or custom), the client sends the recipe snapshot in the body.
 *
 * Nutrition never comes from the model: original and replacement ingredients
 * are grounded through nutrition/ground.ts and combined by `adaptedRecipe`.
 * When any ingredient fails to ground, nutrition is null — never a guess.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import { authMiddleware, type AuthRequest } from '../middlewares/authMiddleware.js';
import { aiRateLimit } from '../middlewares/rateLimiter.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { requireTier } from '../entitlements/tier.js';
import { hasAiConsent as defaultHasAiConsent } from '../utils/aiConsent.js';
import { aiCall, type AiCallPayload, type AiCallResult } from '../ai/aiCall.js';
import { isAiCallError } from '../ai/errors.js';
import type { RecipeAdaptOutput } from '../ai/schemas/recipeAdapt.js';
import { ground, type GroundDeps } from '../nutrition/ground.js';
import { adaptedRecipe, itemMacros, type Macros, type RecipeIngredientMacros } from '../nutrition/math.js';
import { ingredientGrams } from '../utils/ingredientWeight.js';
import { clipToTokens, estimateTokens } from '../services/holoScopedContext.js';
import { profileAllergens } from '../utils/allergenFilter.js';
import { spendFeatureServer, type FeatureCheckResult } from '../utils/userTier.js';
import { commitIdempotent, idempotent, type IdempotentRequest } from '../actions/idempotency.js';
import { allowedReplacementIds, candidateSwaps, swapHash, type InventoryRow, type RecipeIngredient, type SubstitutionRule, type SwapPlan } from '../recipes/swaps.js';

export interface SwapDeps {
  supabase?: any;
  hasAiConsent?: (userId: string) => Promise<boolean>;
  ai?: <T>(task: 'recipe_adapt', payload: AiCallPayload) => Promise<AiCallResult<T>>;
  ground?: typeof ground;
  groundDeps?: GroundDeps;
  spend?: (userId: string, featureKey: string) => Promise<FeatureCheckResult>;
  now?: () => Date;
}

const RECIPE_COLUMNS = 'id, recipe_key, title, servings, ingredients, steps, kcal_per_serving, protein_g_per_serving, carbs_g_per_serving, fat_g_per_serving, nutrition_source';
const INVENTORY_COLUMNS = 'id, name, quantity, unit, expiration_date';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ingredientSchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z.union([z.number(), z.string()]).optional().nullable(),
  unit: z.string().max(40).optional().nullable(),
  is_main: z.boolean().optional(),
  optional: z.boolean().optional(),
});

const snapshotSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  servings: z.number().int().min(1).max(50).optional(),
  ingredients: z.array(ingredientSchema).min(1).max(60).optional(),
  steps: z.array(z.string().max(1000)).max(40).optional(),
  offset: z.number().int().min(-840).max(840).optional(),
});

const adaptSchema = snapshotSchema.extend({
  /** Which option to use per missing ingredient; absent → the first offered. */
  choices: z.array(z.object({ missing: z.string().min(1).max(120), inventory_item_id: z.string().uuid() })).max(3).optional(),
  /** Optional ingredients the user skipped. */
  skipped: z.array(z.string().min(1).max(120)).max(10).optional(),
});

interface LoadedRecipe {
  key: string;
  title: string;
  servings: number;
  ingredients: RecipeIngredient[];
  steps: string[];
  per_serving: Macros | null;
  fromLibrary: boolean;
}

export interface SwapNutrition {
  original_per_serving: Macros | null;
  adapted_per_serving: Macros;
  kcal_diff: number;
}

function localDate(now: Date, offsetMin: number): string {
  return new Date(now.getTime() - offsetMin * 60_000).toISOString().slice(0, 10);
}

function asSteps(steps: unknown): string[] {
  if (!Array.isArray(steps)) return [];
  return steps.map((s: any) => (typeof s === 'string' ? s : String(s?.description ?? s?.text ?? ''))).filter(Boolean);
}

export function createSwapRoutes(deps: SwapDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  const consent = deps.hasAiConsent ?? defaultHasAiConsent;
  const call = deps.ai ?? (aiCall as SwapDeps['ai'])!;
  const groundFn = deps.ground ?? ground;
  const spend = deps.spend ?? spendFeatureServer;
  const now = deps.now ?? (() => new Date());
  const idem = { supabase: deps.supabase };

  async function loadRecipe(key: string, snapshot: z.infer<typeof snapshotSchema>): Promise<LoadedRecipe | null> {
    let q = db().from('recipes_core').select(RECIPE_COLUMNS).limit(1);
    q = UUID_RE.test(key) ? q.eq('id', key) : q.eq('recipe_key', key);
    const { data } = await q;
    const row = Array.isArray(data) ? data[0] : null;
    if (row) {
      const grounded = row.nutrition_source === 'db_computed' || row.nutrition_source === 'editorial';
      return {
        key: row.recipe_key ?? row.id,
        title: row.title,
        servings: Number(row.servings) > 0 ? Number(row.servings) : 1,
        ingredients: Array.isArray(row.ingredients) ? row.ingredients : [],
        steps: asSteps(row.steps),
        per_serving: grounded && row.kcal_per_serving != null ? { kcal: Number(row.kcal_per_serving), protein_g: Number(row.protein_g_per_serving ?? 0), carbs_g: Number(row.carbs_g_per_serving ?? 0), fat_g: Number(row.fat_g_per_serving ?? 0) } : null,
        fromLibrary: true,
      };
    }
    if (!snapshot.ingredients?.length) return null;
    return { key, title: snapshot.title ?? '', servings: snapshot.servings ?? 1, ingredients: snapshot.ingredients, steps: snapshot.steps ?? [], per_serving: null, fromLibrary: false };
  }

  async function loadRules(): Promise<SubstitutionRule[]> {
    const { data, error } = await db().from('substitution_rules').select('id, role, from_name, to_name, ratio, note_key, diet_flags').eq('active', true).limit(1000);
    if (error) {
      logger.warn({ code: error.code }, 'substitution_rules read failed');
      return [];
    }
    return (data ?? []).map((r: any) => ({ ...r, ratio: Number(r.ratio ?? 1) }));
  }

  async function loadContext(userId: string) {
    const [{ data: inv }, { data: settings }, rules] = await Promise.all([
      db().from('inventory_items').select(INVENTORY_COLUMNS).eq('user_id', userId).limit(400),
      db().from('user_settings').select('allergies, diet_type').eq('user_id', userId).maybeSingle(),
      loadRules(),
    ]);
    return { inventory: (inv ?? []) as InventoryRow[], allergens: profileAllergens(settings?.allergies), rules };
  }

  /**
   * Original − removed + replacements, every number from the database.
   * Returns null when any involved ingredient does not ground.
   */
  async function recompute(recipe: LoadedRecipe, removed: string[], replacements: { name: string; grams: number }[], userId: string): Promise<SwapNutrition | null> {
    const original: RecipeIngredientMacros[] = [];
    for (const ing of recipe.ingredients) {
      const grams = ingredientGrams({ name: ing.name, quantity: ing.quantity as any, unit: ing.unit ?? undefined });
      if (!(grams > 0)) return null;
      const g = await groundFn({ name: ing.name, userId }, deps.groundDeps ?? {});
      if (g.status !== 'matched') return null;
      original.push({ key: ing.name, ...itemMacros(g.food, grams) });
    }
    const reps: Macros[] = [];
    for (const r of replacements) {
      if (!(r.grams > 0)) continue;
      const g = await groundFn({ name: r.name, userId }, deps.groundDeps ?? {});
      if (g.status !== 'matched') return null;
      reps.push(itemMacros(g.food, r.grams));
    }
    const out = adaptedRecipe({ servings: recipe.servings, original, removedKeys: removed, replacements: reps });
    const origKcal = out.perServing.kcal - out.kcalDiffPerServing;
    const originalPer = original.reduce<Macros>((a, m) => ({ kcal: a.kcal + m.kcal, protein_g: a.protein_g + m.protein_g, carbs_g: a.carbs_g + m.carbs_g, fat_g: a.fat_g + m.fat_g }), { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
    return {
      original_per_serving: { kcal: origKcal, protein_g: Math.round((originalPer.protein_g / recipe.servings) * 10) / 10, carbs_g: Math.round((originalPer.carbs_g / recipe.servings) * 10) / 10, fat_g: Math.round((originalPer.fat_g / recipe.servings) * 10) / 10 },
      adapted_per_serving: out.perServing,
      kcal_diff: out.kcalDiffPerServing,
    };
  }

  /** `onlyChosen`: swaps without a choice stay out instead of taking the first option. */
  function pickChoices(plan: SwapPlan, choices: { missing: string; inventory_item_id: string }[] | undefined, skipped: string[], onlyChosen = false) {
    const skip = new Set(skipped.map((s) => s.toLowerCase()));
    const picked: { missing: string; inventory_item_id: string; name: string; grams: number; note_key: string | null }[] = [];
    for (const s of plan.swaps) {
      if (skip.has(s.missing.toLowerCase())) continue;
      const wanted = choices?.find((c) => c.missing.toLowerCase() === s.missing.toLowerCase());
      if (onlyChosen && !wanted) continue;
      const opt = wanted ? s.options.find((o) => o.inventory_item_id === wanted.inventory_item_id) : s.options[0];
      if (!opt) return null; // a choice outside the offered options
      picked.push({ missing: s.missing, inventory_item_id: opt.inventory_item_id, name: opt.name, grams: opt.grams, note_key: opt.note_key });
    }
    return picked;
  }

  const router = Router();

  router.get('/swaps/rules', authMiddleware, aiRateLimit, requireTier('recipe_swaps'), async (_req: AuthRequest, res: Response) => {
    const rules = await loadRules();
    res.set('Cache-Control', 'private, max-age=3600');
    return res.json({ success: true, data: { rules: rules.map((r) => ({ from_name: r.from_name, to_name: r.to_name, ratio: r.ratio, role: r.role })) } });
  });

  router.post('/:key/swaps', authMiddleware, aiRateLimit, requireTier('recipe_swaps'), async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const parsed = adaptSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY', issues: parsed.error.issues.map((i) => i.path.join('.')) });
    const recipe = await loadRecipe(String(req.params.key), parsed.data);
    if (!recipe) return res.status(404).json({ success: false, code: 'RECIPE_NOT_FOUND', message: 'Recipe not found' });

    const ctx = await loadContext(userId);
    const today = localDate(now(), parsed.data.offset ?? 0);
    const plan = candidateSwaps({ title: recipe.title, ingredients: recipe.ingredients, inventory: ctx.inventory, rules: ctx.rules, allergens: ctx.allergens, today });

    // The preview (no `choices`) only names what the fridge can stand in for.
    // Nutrition is recomputed when the user taps, and only for those taps:
    // grounding every ingredient here used to hold the answer until FatSecret
    // timed out, and the recipe then showed no replacement bubble at all.
    const chosen = parsed.data.choices;
    const preview = chosen === undefined;
    const picked = pickChoices(plan, chosen, parsed.data.skipped ?? [], !preview);
    if (!picked) return res.status(422).json({ success: false, code: 'SWAP_NOT_OFFERED', message: 'Pick one of the offered replacements.' });
    const nutrition = !preview && picked.length ? await recompute(recipe, picked.map((p) => p.missing), picked.map((p) => ({ name: p.name, grams: p.grams })), userId) : null;
    const hash = !preview && picked.length ? swapHash(picked) : null;

    return res.json({
      success: true,
      data: {
        recipe_key: recipe.key,
        title: recipe.title,
        servings: recipe.servings,
        available: plan.available,
        swaps: plan.swaps,
        mains: plan.mains,
        unresolved: plan.unresolved,
        too_many: plan.too_many,
        nutrition,
        /** The swaps `nutrition` covers. Empty on the preview, which carries no numbers. */
        counted: preview ? [] : picked.map((p) => p.missing),
        swap_hash: hash,
        variant_key: hash ? `${recipe.key}#${hash}` : null,
      },
    });
  });

  router.post('/:key/adapt', authMiddleware, aiRateLimit, requireTier('recipe_adapt'), idempotent('recipe_adapt', idem), async (req: IdempotentRequest, res: Response) => {
    const userId = req.user!.id;
    const parsed = adaptSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY', issues: parsed.error.issues.map((i) => i.path.join('.')) });
    const recipe = await loadRecipe(String(req.params.key), parsed.data);
    if (!recipe) return res.status(404).json({ success: false, code: 'RECIPE_NOT_FOUND', message: 'Recipe not found' });
    if (!(await consent(userId))) return res.status(403).json({ success: false, code: 'AI_CONSENT_REQUIRED', message: 'AI consent is required to adapt a recipe' });

    const ctx = await loadContext(userId);
    const today = localDate(now(), parsed.data.offset ?? 0);
    const plan = candidateSwaps({ title: recipe.title, ingredients: recipe.ingredients, inventory: ctx.inventory, rules: ctx.rules, allergens: ctx.allergens, today });
    const picked = pickChoices(plan, parsed.data.choices, parsed.data.skipped ?? []);
    if (!picked) return res.status(422).json({ success: false, code: 'SWAP_NOT_OFFERED', message: 'Pick one of the offered replacements.' });
    if (!picked.length) return res.status(422).json({ success: false, code: 'NOTHING_TO_SWAP', message: 'Nothing to swap here.' });

    const hash = swapHash(picked);
    const variantKey = `${recipe.key}#${hash}`;
    const { data: existing } = await db().from('recipe_adaptations').select('id, payload').eq('user_id', userId).eq('recipe_key', recipe.key).eq('swap_hash', hash).maybeSingle();
    if (existing?.payload) return commitIdempotent(req, res, 200, { success: true, data: { ...existing.payload, adaptation_id: existing.id, cached: true } }, idem);

    const q = await spend(userId, 'recipes.adapt');
    if (!q.allowed) {
      if (q.reason === 'limit_reached') return res.status(429).json({ success: false, code: 'AI_LIMIT_REACHED', message: 'Your adapted-recipe limit refreshes soon.' });
      return res.status(403).json({ success: false, error: 'feature_locked', featureKey: 'recipes.adapt', requiredPlan: q.requiredPlan ?? 'premium' });
    }

    const allowed = allowedReplacementIds(plan);
    const candidates = picked.map((p) => ({ missing: p.missing, inventory_item_id: p.inventory_item_id, name: p.name, grams: p.grams }));
    const prompt = buildAdaptPrompt(recipe, candidates, plan.mains);
    let result: AiCallResult<RecipeAdaptOutput>;
    try {
      result = await call<RecipeAdaptOutput>('recipe_adapt', { system: prompt.system, user: prompt.user, attribution: { userId, featureKey: 'recipes.adapt' } });
    } catch (err) {
      if (isAiCallError(err)) logger.warn({ code: err.code }, 'recipe adapt failed');
      return res.status(503).json({ success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' });
    }
    const out = result.data;
    // Replacements only from the ids the server offered — anything else is rejected.
    if (out.swaps.some((s) => !allowed.has(s.inventory_item_id))) {
      logger.warn({ task: 'recipe_adapt' }, 'model chose an id outside the offered set');
      return res.status(503).json({ success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' });
    }

    // The model may refine grams; the ingredient identity stays what the user picked.
    const finalSwaps = picked.map((p) => {
      const m = out.swaps.find((s) => s.inventory_item_id === p.inventory_item_id);
      return { missing: p.missing, inventory_item_id: p.inventory_item_id, name: p.name, grams: m?.grams ?? p.grams, note_key: p.note_key, effect_note: m?.effect_note ?? null };
    });
    const nutrition = await recompute(recipe, finalSwaps.map((s) => s.missing), finalSwaps.map((s) => ({ name: s.name, grams: s.grams })), userId);

    const skipped = new Set((parsed.data.skipped ?? []).map((s) => s.toLowerCase()));
    const ingredients: Array<Record<string, unknown>> = [];
    for (const ing of recipe.ingredients) {
      const lower = String(ing.name).toLowerCase();
      if (skipped.has(lower)) continue;
      const swap = finalSwaps.find((s) => s.missing.toLowerCase() === lower);
      if (swap) ingredients.push({ name: swap.name, quantity: swap.grams, unit: 'g', swapped: true, replaces: ing.name, inventory_item_id: swap.inventory_item_id });
      else ingredients.push({ name: ing.name, quantity: ing.quantity ?? null, unit: ing.unit ?? null, swapped: false });
    }

    const payload = {
      recipe_key: recipe.key,
      variant_key: variantKey,
      swap_hash: hash,
      title: recipe.title,
      servings: recipe.servings,
      ingredients,
      steps: mergeSteps(recipe.steps, prompt.stepIndexes, out.steps),
      swaps: finalSwaps,
      unresolved: [...plan.unresolved, ...out.unresolved.filter((u) => !plan.unresolved.includes(u))],
      mains: plan.mains,
      nutrition,
      model: result.model,
    };

    const { data: saved, error } = await db().from('recipe_adaptations').upsert({ user_id: userId, recipe_key: recipe.key, swap_hash: hash, payload }, { onConflict: 'user_id,recipe_key,swap_hash' }).select('id').maybeSingle();
    if (error) logger.warn({ code: error.code }, 'recipe_adaptations write failed');
    // The never-repeat rotation treats the variant as seen.
    const { error: seenErr } = await db().from('seen_recipes').insert({ user_id: userId, recipe_key: variantKey, shown_at: now().toISOString(), cooked: false });
    if (seenErr) logger.warn({ code: seenErr.code }, 'seen_recipes write failed');

    return commitIdempotent(req, res, 201, { success: true, data: { ...payload, adaptation_id: saved?.id ?? null, cached: false } }, idem);
  });

  return router;
}

/**
 * What the adapt prompt may hold, system and user, in estimated tokens. With
 * the recipe_adapt schema the call stays inside the action's 1,500 input.
 */
export const ADAPT_PROMPT_TOKEN_BUDGET = 1400;

/** Word starts that still match an inflected form ("сметана" → "сметану", "butter" → "buttered"). */
function nameStems(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length >= 3)
    .map((w) => (w.length > 5 ? w.slice(0, -2) : w));
}

/** Indexes of the steps that name one of the missing ingredients; all steps when none does. */
export function stepsToRewrite(steps: string[], missing: string[]): number[] {
  const stems = missing.flatMap(nameStems);
  const hit = steps.map((s, i) => (stems.some((st) => s.toLowerCase().includes(st)) ? i : -1)).filter((i) => i >= 0);
  return hit.length ? hit : steps.map((_, i) => i);
}

/**
 * The rewritten steps put back in place. A reply that does not return one step
 * per step sent keeps the original steps; the swaps still apply.
 */
export function mergeSteps(steps: string[], sent: number[], rewritten: string[]): string[] {
  if (!sent.length || rewritten.length !== sent.length) return steps;
  const out = [...steps];
  sent.forEach((idx, j) => {
    out[idx] = rewritten[j];
  });
  return out;
}

/**
 * The model sees only the steps the swaps touch, as many as fit the budget,
 * and returns those rewritten; the route merges them back (`stepIndexes`).
 * A long recipe would otherwise not fit the call's input, nor its steps the
 * answer.
 */
export function buildAdaptPrompt(recipe: LoadedRecipe, candidates: { missing: string; inventory_item_id: string; name: string; grams: number }[], mains: string[]): { system: string; user: string; stepIndexes: number[] } {
  const system = [
    'You adapt a recipe around replacements the user already has.',
    'Use only the inventory_item_id values listed under CANDIDATES; never invent an id or an ingredient.',
    'One swap per missing ingredient, grams close to the suggested grams unless technique requires otherwise.',
    'steps lists only the recipe steps the swaps may change; return exactly those steps, rewritten for the swaps, in the same order and number.',
    'Never mention calories, macros or nutrition.',
    mains.length ? `These ingredients are the dish itself and must not be replaced: ${clipToTokens(mains.join(', '), 60)}.` : '',
    'Return strict JSON for the recipe_adapt schema.',
  ].filter(Boolean).join(' ');

  const base = { title: clipToTokens(recipe.title, 40), servings: recipe.servings, CANDIDATES: candidates };
  let left = ADAPT_PROMPT_TOKEN_BUDGET - estimateTokens(system) - estimateTokens(JSON.stringify(base)) - 20;

  const stepIndexes: number[] = [];
  const steps: string[] = [];
  for (const idx of stepsToRewrite(recipe.steps, candidates.map((c) => c.missing))) {
    const cost = estimateTokens(JSON.stringify(recipe.steps[idx])) + 1;
    if (cost > left) break;
    left -= cost;
    stepIndexes.push(idx);
    steps.push(recipe.steps[idx]);
  }

  const ingredients: string[] = [];
  for (const i of recipe.ingredients) {
    const line = [i.name, i.quantity ?? '', i.unit ?? ''].join(' ').trim();
    const cost = estimateTokens(JSON.stringify(line)) + 1;
    if (cost > left) break;
    left -= cost;
    ingredients.push(line);
  }

  const user = JSON.stringify({ title: base.title, servings: base.servings, ingredients, steps, CANDIDATES: candidates });
  return { system, user, stepIndexes };
}

export const swapRoutes = createSwapRoutes();
