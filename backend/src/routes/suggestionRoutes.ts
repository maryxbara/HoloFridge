/**
 * Daily recipe pick (A8 "Tiers", B4.6) — the one AI call a page load may make,
 * once per user per day, cached in `recipe_suggestions_daily`. Premium + AI
 * consent. Mounted at /api/recipes/suggestion.
 *
 *   GET /today[?offset=&refresh=1]  → { recipe, cached, for_date }
 *       403 feature_locked | AI_CONSENT_REQUIRED · 429 AI_LIMIT_REACHED (refresh only)
 *       503 PROVIDER_UNAVAILABLE · 404 NO_INVENTORY
 *
 * The model names ingredients and grams; per-serving nutrition is computed from
 * the database and attached only when every ingredient grounds. Otherwise the
 * recipe ships without numbers rather than with the model's.
 */

import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { requireTier } from '../entitlements/tier.js';
import { hasAiConsent as defaultHasAiConsent } from '../utils/aiConsent.js';
import { aiCall, type AiCallPayload, type AiCallResult } from '../ai/aiCall.js';
import { isAiCallError } from '../ai/errors.js';
import type { RecipeGenerateOutput } from '../ai/schemas/recipeGenerate.js';
import { ground, type GroundDeps } from '../nutrition/ground.js';
import { itemMacros, recipePerServing, type Macros } from '../nutrition/math.js';
import { spendFeatureServer, type FeatureCheckResult } from '../utils/userTier.js';
import { dietPromptLabel } from '../recipes/diets.js';
import { clipToTokens, estimateTokens } from '../services/holoScopedContext.js';

export interface SuggestionDeps {
  supabase?: any;
  hasAiConsent?: (userId: string) => Promise<boolean>;
  ai?: <T>(task: 'recipe_generate', payload: AiCallPayload) => Promise<AiCallResult<T>>;
  ground?: typeof ground;
  groundDeps?: GroundDeps;
  spend?: (userId: string, featureKey: string) => Promise<FeatureCheckResult>;
  now?: () => Date;
}

export interface DailyRecipe {
  recipe_key: string;
  title: string;
  cuisine: string;
  servings: number;
  minutes: number;
  ingredients: { name: string; name_en: string; grams: number; inventory_item_id: string | null; is_main: boolean }[];
  steps: string[];
  diet_tags: string[];
  /** Database-computed per serving, or null when an ingredient did not ground. */
  nutrition: Macros | null;
  model: string;
}

function localDate(now: Date, offsetMinutes: number): string {
  return new Date(now.getTime() - offsetMinutes * 60000).toISOString().slice(0, 10);
}

/**
 * What the daily-pick prompt may hold, system and user, in estimated tokens.
 * With the recipe_generate schema the call stays inside the action's 1,500
 * input; fridge items that do not fit are left out.
 */
export const DAILY_PICK_PROMPT_TOKEN_BUDGET = 1350;

/**
 * Fridge items go to the model as "#n", not their uuid (~25 tokens each);
 * `refs[n - 1]` is the inventory id behind "#n".
 */
export function buildRecipePrompt(inventory: { id: string; name: string }[], settings: { diet_type?: string | null; allergies?: string[] | null; disliked?: string[] | null }): { system: string; user: string; refs: string[] } {
  const constraints = [
    settings.diet_type ? `Diet: ${dietPromptLabel(settings.diet_type)}.` : '',
    settings.allergies?.length ? `Never use (allergies): ${clipToTokens(settings.allergies.join(', '), 120)}.` : '',
    settings.disliked?.length ? `Avoid: ${clipToTokens(settings.disliked.join(', '), 80)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const system =
    'You write one realistic home-cooked recipe from what the user has. Return strict JSON matching the schema. ' +
    'Set inventory_item_id to the item\'s number from the list, like "#3"; set it to null for pantry staples not in the list (salt, oil, water). ' +
    'Grams per ingredient, never calories or nutrients. Mark is_main for the ingredients the dish cannot do without.';
  const head = 'Fridge contents:\n';
  const tail = `\n\n${constraints}\nWrite a dinner for today that uses mostly what is here.`;
  let left = DAILY_PICK_PROMPT_TOKEN_BUDGET - estimateTokens(system) - estimateTokens(head + tail);
  const lines: string[] = [];
  const refs: string[] = [];
  for (const item of inventory) {
    const line = `- ${clipToTokens(item.name, 20)} (#${refs.length + 1})`;
    const cost = estimateTokens(line) + 1;
    if (cost > left) break;
    left -= cost;
    lines.push(line);
    refs.push(item.id);
  }
  return { system, user: head + lines.join('\n') + tail, refs };
}

/** "#3" (or "3") → the inventory id it stands for; a real id the fridge has passes through. */
export function inventoryIdFromRef(value: string | null, refs: string[], ids: Set<string>): string | null {
  if (!value) return null;
  const n = /^#?(\d+)$/.exec(value.trim());
  if (n) return refs[Number(n[1]) - 1] ?? null;
  return ids.has(value) ? value : null;
}

export function createSuggestionRoutes(deps: SuggestionDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  const consent = deps.hasAiConsent ?? defaultHasAiConsent;
  const call = deps.ai ?? (aiCall as SuggestionDeps['ai'])!;
  const groundFn = deps.ground ?? ground;
  const spend = deps.spend ?? spendFeatureServer;
  const now = deps.now ?? (() => new Date());
  const router = Router();

  router.get('/today', requireTier('recipes_widget'), async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const offset = Number(req.query.offset ?? 0) || 0;
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const forDate = localDate(now(), offset);

    if (!refresh) {
      const { data: cached } = await db().from('recipe_suggestions_daily').select('payload, recipe_key').eq('user_id', userId).eq('for_date', forDate).maybeSingle();
      if (cached?.payload) return res.json({ success: true, data: { recipe: cached.payload, cached: true, for_date: forDate } });
    }

    if (!(await consent(userId))) return res.status(403).json({ success: false, code: 'AI_CONSENT_REQUIRED', message: 'AI consent is required for the daily pick' });

    if (refresh) {
      // "Next" is a fresh generation; it spends a normal recipe-generation unit.
      const q = await spend(userId, 'recipes.ai_generate_from_products');
      if (!q.allowed) {
        if (q.reason === 'limit_reached') return res.status(429).json({ success: false, code: 'AI_LIMIT_REACHED', message: 'Your recipe limit refreshes soon.' });
        return res.status(403).json({ success: false, error: 'feature_locked', featureKey: 'recipes.ai_generate_from_products', requiredPlan: q.requiredPlan ?? 'premium' });
      }
    }

    const [{ data: inv }, { data: settings }] = await Promise.all([
      db().from('inventory_items').select('id, name').eq('user_id', userId).limit(80),
      db().from('user_settings').select('diet_type, allergies, disliked_ingredients').eq('user_id', userId).maybeSingle(),
    ]);
    const inventory = (inv ?? []).map((r: any) => ({ id: r.id, name: r.name }));
    if (inventory.length < 2) return res.status(404).json({ success: false, code: 'NO_INVENTORY', message: 'Add a few items to your fridge first' });

    const prompt = buildRecipePrompt(inventory, { diet_type: settings?.diet_type, allergies: settings?.allergies, disliked: settings?.disliked_ingredients });
    let result: AiCallResult<RecipeGenerateOutput>;
    try {
      result = await call<RecipeGenerateOutput>('recipe_generate', { system: prompt.system, user: prompt.user, attribution: { userId, featureKey: 'recipes.daily_pick' } });
    } catch (err) {
      if (isAiCallError(err)) logger.warn({ code: err.code }, 'daily pick failed');
      return res.status(503).json({ success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' });
    }
    const out = result.data;
    const ids = new Set<string>(inventory.map((i: { id: string }) => i.id));

    // Allergens are a hard constraint: a recipe that names one is refused, not served.
    const allergens = (settings?.allergies ?? []).map((a: string) => a.toLowerCase());
    if (allergens.length && out.ingredients.some((i) => allergens.some((a: string) => i.name_en.toLowerCase().includes(a) || i.name.toLowerCase().includes(a)))) {
      return res.status(503).json({ success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' });
    }

    const macros: Macros[] = [];
    let allGrounded = true;
    for (const ing of out.ingredients) {
      const g = await groundFn({ name: ing.name_en || ing.name, userId }, deps.groundDeps ?? {});
      if (g.status === 'matched') macros.push(itemMacros(g.food, ing.grams));
      else allGrounded = false;
    }

    const recipe: DailyRecipe = {
      recipe_key: `daily-${randomUUID()}`,
      title: out.title,
      cuisine: out.cuisine,
      servings: out.servings,
      minutes: out.minutes,
      ingredients: out.ingredients.map((i) => ({ ...i, inventory_item_id: inventoryIdFromRef(i.inventory_item_id, prompt.refs, ids) })),
      steps: out.steps,
      diet_tags: out.diet_tags,
      nutrition: allGrounded ? recipePerServing(macros, out.servings) : null,
      model: result.model,
    };

    const { error } = await db().from('recipe_suggestions_daily').upsert({ user_id: userId, for_date: forDate, recipe_key: recipe.recipe_key, payload: recipe }, { onConflict: 'user_id,for_date' });
    if (error) logger.warn({ code: error.code }, 'daily pick cache write failed');

    return res.json({ success: true, data: { recipe, cached: false, for_date: forDate } });
  });

  return router;
}

export const suggestionRoutes = createSuggestionRoutes();
