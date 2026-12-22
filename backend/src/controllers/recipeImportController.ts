/**
 * POST /api/recipes/import-url  { url }
 *
 * Answers a draft recipe read from the link (services/recipeImportService.ts).
 * Nothing is saved: the app shows the draft and the user saves it to
 * My recipes through POST /api/recipes/custom.
 *
 * The model is asked only when the page publishes no structured recipe, and only
 * for a user who has given AI consent; everyone else gets AI_CONSENT_REQUIRED
 * for those pages and can still import every page that does publish one.
 */

import type { Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { importRecipeFromUrl, RecipeImportError } from '../services/recipeImportService.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { callOpenAI } from '../services/aiService.js';
import { logger } from '../utils/logger.js';

const STATUS: Record<RecipeImportError['code'], number> = {
  INVALID_URL: 400,
  BLOCKED_HOST: 400,
  FETCH_FAILED: 422,
  NOT_A_RECIPE: 422,
  AI_CONSENT_REQUIRED: 403,
};

export const recipeImportController = {
  importFromUrl: async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: 'Authentication required' });
    const url = typeof req.body?.url === 'string' ? req.body.url.slice(0, 2000) : '';
    if (!url) return res.status(400).json({ success: false, code: 'INVALID_URL', message: 'url is required' });
    try {
      const allowAi = await hasAiConsent(userId);
      const recipe = await importRecipeFromUrl(url, {
        allowAi,
        lang: typeof req.body?.lang === 'string' ? req.body.lang.slice(0, 8) : undefined,
        deeplKey: process.env.DEEPL_API_KEY,
        aiFallback: process.env.IMPORT_AI_FALLBACK === '1',
        callModel: (prompt, system) => callOpenAI(prompt, { system, jsonMode: true, temperature: 0, maxTokens: 2500 }),
      });
      logger.info(`[RECIPE IMPORT] ${recipe.method} ${recipe.source_host} "${recipe.title}" (${recipe.ingredients.length} ingredients) for ${userId}`);
      return res.json({ success: true, data: recipe });
    } catch (error: any) {
      if (error instanceof RecipeImportError) {
        return res.status(STATUS[error.code]).json({ success: false, code: error.code, message: error.message });
      }
      logger.error({ err: error }, '[RECIPE IMPORT] failed');
      return res.status(502).json({ success: false, code: 'FETCH_FAILED', message: 'Could not read this link' });
    }
  },
};
