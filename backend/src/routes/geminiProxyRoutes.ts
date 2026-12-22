/**
 * Recipe-generation and title-translation proxy.
 *
 * Still mounted at /api/gemini for the released iOS 1.0.1 and Android 1.0.0
 * clients, which call these two paths by name; the model behind them has not
 * been Gemini since Holo upgrade S2. Both routes go through `aiCall` (task
 * `legacy_text`), so the model is whatever `AI_PRIMARY_MODEL` names, the
 * request carries the task timeout and retry, and gpt-4o-mini stands behind Luna.
 *
 * Two endpoints:
 *   POST /api/gemini/generate-recipe
 *     Body: { ingredients: string[], query?, preferences? }
 *     -> { success, data: { text } }  // raw model text, parsed by the client
 *
 *   POST /api/gemini/translate-recipe-names
 *     Body: { names: string[], targetLanguage: string }
 *     -> { success, data: { translations: Record<string, string> } }
 *
 * Both are rate-limited per-user (the global rate limiter applies). Auth is
 * required so we can attribute calls and shut off abusers.
 *
 * The generate-recipe prompt still asks for calories/protein/carbs/fats
 * because the released client parses them. They are model-written estimates:
 * under R-answers GLOBAL they count as `nutrition_source='model'` and must not
 * feed any Kcal flow. S3/S3b replace them with database values; until then the
 * shape is kept for the clients already in the stores.
 */

import { Router } from 'express';
import { logger } from '../utils/logger.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { requirePremium, requireAiConsent, requireAiCostCap } from '../middlewares/entitlementMiddleware.js';
import { requireFeatureFlag } from '../middlewares/featureFlagMiddleware.js';
import { aiCall } from '../ai/aiCall.js';
import { isAiCallError } from '../ai/errors.js';

const router = Router();

/**
 * One model call for this proxy, with the error shape the two routes return.
 *
 * A refusal from the paid-call guard or a router error is turned into a status
 * rather than allowed to reject: an async throw out of an Express 4 handler is
 * an unhandled rejection, and a backstop that can take the process down is
 * worse than the leak it guards.
 */
async function callModel(
  prompt: string,
  options: { temperature: number; maxOutputTokens: number; jsonMode?: boolean },
): Promise<{ text: string | null; error?: string; status?: number }> {
  try {
    const result = await aiCall('legacy_text', {
      user: prompt,
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
      jsonMode: options.jsonMode,
    });
    return { text: result.text || null };
  } catch (err: any) {
    const status = isAiCallError(err) ? err.httpStatus : (err?.httpStatus ?? err?.statusCode ?? 502);
    return { text: null, error: err?.message ?? 'Model call failed', status };
  }
}

const LANG_NAMES: Record<string, string> = {
  en: 'English', uk: 'Ukrainian', ua: 'Ukrainian', ru: 'Russian',
  lt: 'Lithuanian', pl: 'Polish', de: 'German', ro: 'Romanian',
  it: 'Italian', fr: 'French', es: 'Spanish', nl: 'Dutch',
  sv: 'Swedish', da: 'Danish', fi: 'Finnish',
  pt: 'Portuguese', ja: 'Japanese', zh: 'Chinese', ko: 'Korean',
};

/**
 * Proxy a free-form recipe generation prompt to the primary model. The frontend
 * supplies the structured inputs; the backend builds the prompt so the
 * exact format stays server-controlled.
 *
 * Premium-only, which it was not before.
 *
 * The proxy exists because the client must not hold a provider key, and that was
 * read as a reason to serve every plan: free and standard users generated recipes
 * here at our expense, at roughly €0.0004 a call with no quota above it. Free and
 * Standard are now a hard €0, so the plan gate is the point and the cost cap is
 * the ceiling behind it. `requirePremium` rather than `requireFeature` because
 * there is no counter of this proxy's own to charge — the recipe-generation quota
 * lives on the feature the app calls this from.
 */
router.post(
  '/generate-recipe',
  requireFeatureFlag('ai_recipe_gen'),
  requireAiConsent('recipes.gemini_proxy'),
  requirePremium('recipes.gemini_proxy', { isAi: true }),
  requireAiCostCap('recipes.gemini_proxy'),
  async (req: AuthRequest, res) => {
  const {
    ingredients,
    query,
    preferences,
  } = (req.body ?? {}) as {
    ingredients?: string[];
    query?: string;
    preferences?: { cuisine?: string; servings?: number; maxTime?: number; dietType?: string; language?: string };
  };

  if (!Array.isArray(ingredients)) {
    return res.status(400).json({ success: false, message: 'ingredients[] required' });
  }
  if (ingredients.length > 50) {
    return res.status(400).json({ success: false, message: 'Too many ingredients (max 50)' });
  }

  const cleaned = ingredients
    .filter((s) => typeof s === 'string')
    .map((s) => s.slice(0, 64));

  const langCode = (preferences?.language || 'en').slice(0, 8);
  const langName = LANG_NAMES[langCode] || 'English';
  const servings = Math.min(Math.max(Number(preferences?.servings) || 4, 1), 12);

  const prompt = `You are a professional chef creating a recipe. Generate a complete recipe in JSON format.

${cleaned.length > 0 ? `=== FRIDGE SNAPSHOT (User's Inventory) ===
${cleaned.map((ing, i) => `${i + 1}. ${ing}`).join('\n')}
===========================================

⚠️ INVENTORY-FIRST REQUIREMENTS:
- Use ONLY the ingredients from the Fridge Snapshot above whenever possible.
- These are the user's ACTUAL products. Use EXACT names.
- Mark each ingredient as "available: true" if from the snapshot, false if not.
- Minimize missing ingredients - only essential basics (salt, pepper, oil, water).` : ''}
${query ? `\nUSER REQUEST: ${String(query).slice(0, 500)}` : ''}
${preferences?.cuisine ? `\nCUISINE STYLE: ${String(preferences.cuisine).slice(0, 64)}` : ''}
${preferences?.dietType ? `\nDIETARY RESTRICTION: ${String(preferences.dietType).slice(0, 64)}` : ''}
SERVINGS: ${servings}
${preferences?.maxTime ? `MAX COOKING TIME: ${Number(preferences.maxTime)} minutes` : ''}

Return ONLY valid JSON in this exact shape (no markdown):
{
  "title": "Recipe Name",
  "description": "Short description",
  "prepTime": 15,
  "cookTime": 30,
  "servings": ${servings},
  "calories": 450, "protein": 25, "carbs": 35, "fats": 18,
  "costPerServing": 4.50,
  "ingredients": [ { "name": "...", "quantity": 2, "unit": "medium" } ],
  "steps": [ { "number": 1, "description": "..." } ],
  "tags": ["..."],
  "meal_type": "Dinner",
  "diet_type": "${preferences?.dietType || 'None'}"
}

CRITICAL LANGUAGE: All string values MUST be in ${langName} (${langCode}). Keep JSON keys in English.`;

  const result = await callModel(prompt, { temperature: 0.9, maxOutputTokens: 2048 });

  if (result.error) {
    logger.warn({ userId: req.user?.id, err: result.error }, 'generate-recipe model call failed');
    return res.status(result.status ?? 502).json({ success: false, message: result.error });
  }
  return res.json({ success: true, data: { text: result.text } });
  },
);

/**
 * Translate a batch of recipe titles to a target language.
 *
 * Premium-only for the same reason as the recipe proxy above: it is a model bill
 * per call, and free and standard cost us nothing. The app degrades to the
 * untranslated title, which is what it already does when this returns an error —
 * a recipe name in English is a smaller problem than an unbounded translation
 * bill for a plan that pays nothing.
 *
 * No feature flag, deliberately: a kill switch that stopped translating what the
 * screen is already showing would leave it in mixed languages. The plan gate and
 * the ceiling are the guards that belong here.
 */
router.post(
  '/translate-recipe-names',
  requireAiConsent('recipes.translate_names'),
  requirePremium('recipes.translate_names', { isAi: true }),
  requireAiCostCap('recipes.translate_names'),
  async (req: AuthRequest, res) => {
  const { names, targetLanguage } = (req.body ?? {}) as { names?: string[]; targetLanguage?: string };
  if (!Array.isArray(names) || names.length === 0) {
    return res.status(400).json({ success: false, message: 'names[] required' });
  }
  if (names.length > 100) {
    return res.status(400).json({ success: false, message: 'Too many names (max 100)' });
  }
  const langName = LANG_NAMES[String(targetLanguage)];
  if (!langName) {
    return res.status(400).json({ success: false, message: 'Unsupported targetLanguage' });
  }

  const cleaned = names.filter((s) => typeof s === 'string').map((s) => s.slice(0, 200));
  const prompt = `Translate these recipe dish names to ${langName}. Return a JSON object mapping each original name to its ${langName} translation. Keep it natural and short — these are recipe titles.

Names: ${JSON.stringify(cleaned)}`;

  const result = await callModel(prompt, { temperature: 0.1, maxOutputTokens: 2048, jsonMode: true });

  if (result.error || !result.text) {
    return res.status(result.status ?? 502).json({ success: false, message: result.error ?? 'No response' });
  }

  try {
    let jsonText = result.text.trim();
    if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    }
    const parsed: Record<string, string> = JSON.parse(jsonText);
    return res.json({ success: true, data: { translations: parsed } });
  } catch (err: any) {
    return res.status(502).json({ success: false, message: `Failed to parse model response: ${err?.message ?? ''}` });
  }
  },
);

export default router;
