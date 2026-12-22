/**
 * POST /api/shopping-list/dish-ingredients — Premium only (see the route).
 * Body: { dish: string, servings?: number }. Answers in the member's language.
 */

import type { Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { resolveLanguage } from './scanLang.js';
import { clampServings, generateDishIngredients } from '../services/dishIngredientsService.js';

export const dishIngredientsController = {
  create: async (req: AuthRequest, res: Response) => {
    try {
      if (!req.user?.id) {
        return res.status(401).json({ success: false, message: 'Sign in to use this' });
      }
      const dish = typeof req.body?.dish === 'string' ? req.body.dish.trim() : '';
      if (dish.length < 2 || dish.length > 120) {
        return res.status(400).json({ success: false, message: 'dish must be 2–120 characters' });
      }
      const servings = clampServings(req.body?.servings);
      const language = await resolveLanguage(req);
      const result = await generateDishIngredients({ dish, servings, language });
      // Charged only when there is something to show.
      if (result.isDish) await req.recordUsage?.();
      return res.json({ success: true, data: result });
    } catch (error: any) {
      console.error('[Dish Ingredients] Failed:', error?.message);
      return res.status(500).json({ success: false, message: 'Could not list the ingredients' });
    }
  },
};
