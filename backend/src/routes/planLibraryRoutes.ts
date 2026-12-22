/**
 * Holo's plan library (17 Nov 2026), mounted at /api/plans/library.
 *
 *   GET /training?goal=&level=&days=&place=   Premium   the matching Legram-built training plan
 *   GET /meals?kcal=&diet=&meals=&seed=        Premium   a week from the recipe library
 *
 * Below Premium both answer 403 PREMIUM_REQUIRED. No model call.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import { authMiddleware, type AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { getUserPlan as defaultGetUserPlan } from '../utils/userTier.js';
import { logger } from '../utils/logger.js';
import { buildMealWeek, matchMealTemplate, matchTraining, TRAINING } from '../plans/planLibrary.js';

export interface PlanLibraryDeps {
  supabase?: any;
  getUserPlan?: (userId: string) => Promise<string>;
}

const trainingQuery = z.object({
  goal: z.enum(['strength', 'muscle', 'fat_loss', 'fitness', 'mobility']).optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  days: z.coerce.number().int().min(1).max(7).optional(),
  place: z.enum(['bodyweight', 'dumbbells', 'gym']).optional(),
});
const mealQuery = z.object({
  kcal: z.coerce.number().int().min(1000).max(4000).optional(),
  diet: z.string().max(20).optional(),
  meals: z.coerce.number().int().min(3).max(4).optional(),
  seed: z.coerce.number().int().min(0).max(1000).optional(),
});

export function planLibraryRoutes(deps: PlanLibraryDeps = {}) {
  const supabase = deps.supabase ?? defaultSupabase;
  const planOf = deps.getUserPlan ?? defaultGetUserPlan;
  const router = Router();

  const premium = async (req: AuthRequest, res: Response) => {
    const plan = await planOf(req.user!.id);
    if (plan !== 'premium') {
      res.status(403).json({ success: false, code: 'PREMIUM_REQUIRED' });
      return false;
    }
    return true;
  };

  router.get('/training', authMiddleware, async (req: AuthRequest, res: Response) => {
    const q = trainingQuery.safeParse(req.query);
    if (!q.success) return res.status(400).json({ success: false, code: 'BAD_QUERY' });
    try {
      if (!(await premium(req, res))) return;
      const plan = matchTraining(q.data);
      if (!plan) return res.status(404).json({ success: false, code: 'NO_PLAN' });
      return res.json({ success: true, data: { plan, source: TRAINING.source } });
    } catch (err) {
      logger.error('[planLibrary] training failed', { err });
      return res.status(500).json({ success: false, code: 'PLAN_FAILED' });
    }
  });

  router.get('/meals', authMiddleware, async (req: AuthRequest, res: Response) => {
    const q = mealQuery.safeParse(req.query);
    if (!q.success) return res.status(400).json({ success: false, code: 'BAD_QUERY' });
    try {
      if (!(await premium(req, res))) return;
      const template = matchMealTemplate(q.data);
      const { data, error } = await supabase
        // The served library (recipes_core), so every meal opens on the recipe page.
        .from('recipes_core')
        .select('id, title, meal_type, calories, protein, image_url, diet_type, tags, ingredients')
        .or('core_exclude.is.null,core_exclude.eq.false')
        .gte('calories', 50)
        .lte('calories', 2000)
        .lte('protein', 100)
        .gte('prep_time_minutes', 1)
        .limit(6000);
      if (error) throw error;
      const week = buildMealWeek(template, data ?? [], q.data.seed ?? 0);
      return res.json({ success: true, data: week });
    } catch (err) {
      logger.error('[planLibrary] meals failed', { err });
      return res.status(500).json({ success: false, code: 'PLAN_FAILED' });
    }
  });

  return router;
}
