/**
 * The Chef's Table (17 Nov 2026), mounted at /api/recipes/chefs-table.
 *
 *   GET /                     everyone    the collection: titles, photos, time, level, kcal
 *   GET /:id?country=DE       Premium     the whole dish: parts, steps, techniques, plating,
 *                                         nutrition (USDA rows) and the budget for that country
 *
 * Below Premium, a dish answers 403 PREMIUM_REQUIRED with its card, so the
 * app can show the photo and the plan page. The Premium week counts
 * (getUserPlan). No model call anywhere.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import { authMiddleware, type AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { getUserPlan as defaultGetUserPlan } from '../utils/userTier.js';
import { logger } from '../utils/logger.js';
import { budgetOf, cardOf, CHEFS_TABLE, dishFor, findDish, pick, priceKeys, type PriceRow } from '../recipes/chefsTable.js';

export interface ChefsTableDeps {
  supabase?: any;
  getUserPlan?: (userId: string) => Promise<string>;
}

const lang = (req: AuthRequest) => {
  const raw = typeof req.query.lang === 'string' && /^[a-z]{2}$/.test(req.query.lang) ? req.query.lang : 'en';
  return raw === 'uk' ? 'ua' : raw;
};
const countryQuery = z.string().regex(/^[A-Z]{2}$/);

export function chefsTableRoutes(deps: ChefsTableDeps = {}) {
  const supabase = deps.supabase ?? defaultSupabase;
  const planOf = deps.getUserPlan ?? defaultGetUserPlan;
  const router = Router();

  router.get('/', authMiddleware, (req: AuthRequest, res: Response) => {
    const l = lang(req);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      data: { title: pick(CHEFS_TABLE.collection.title, l), line: pick(CHEFS_TABLE.collection.line, l), dishes: CHEFS_TABLE.dishes.map((d) => cardOf(d, l)) },
    });
  });

  router.get('/:id', authMiddleware, async (req: AuthRequest, res: Response) => {
    const dish = findDish(String(req.params.id));
    if (!dish) return res.status(404).json({ success: false, code: 'DISH_NOT_FOUND' });
    const l = lang(req);
    try {
      const plan = await planOf(req.user!.id);
      if (plan !== 'premium') return res.status(403).json({ success: false, code: 'PREMIUM_REQUIRED', data: cardOf(dish, l) });
      const country = countryQuery.safeParse(req.query.country);
      let budget = null;
      if (country.success) {
        const { data, error } = await supabase
          .from('product_prices')
          .select('product_key, unit_type, price_minor, currency_code')
          .eq('country_code', country.data)
          .in('product_key', priceKeys(dish));
        if (error) logger.warn('chefs_table_prices_failed', { error: error.message });
        else budget = budgetOf(dish, (data ?? []) as PriceRow[], country.data);
      }
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, data: { ...dishFor(dish, l), budget } });
    } catch (err) {
      logger.error('chefs_table_dish_failed', { error: (err as Error).message });
      return res.status(500).json({ success: false, code: 'INTERNAL' });
    }
  });

  return router;
}

export default chefsTableRoutes();
