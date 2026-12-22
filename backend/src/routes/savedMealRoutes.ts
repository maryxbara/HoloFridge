/**
 * Saved meals (S16, Part C4 / C10). A saved meal is a reusable template
 * `{name, items}` — the items carry only what re-grounding needs
 * (`name, grams, db_source, db_ref`); no nutrition is stored, the server
 * recomputes it when the template is logged through `POST /api/meals`.
 *
 *   GET    /api/saved-meals        → {meals}
 *   POST   /api/saved-meals        {name, items[]} → 201 {meal}     400 INVALID_SAVED_MEAL
 *   DELETE /api/saved-meals/:id    → 204 | 404
 *
 * The `saved_meals` table lands with S21's migration. Until it exists every
 * route answers 503 SAVED_MEALS_UNAVAILABLE and the client hides the section.
 * Standard and up (same gate as the kcal journal). Names are never logged.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { requireTier } from '../entitlements/tier.js';

export const savedMealRoutes = Router();

const COLUMNS = 'id, name, items, created_at';
const MAX_PER_USER = 50;

const itemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  grams: z.number().positive().max(5000),
  db_source: z.enum(['fatsecret', 'off', 'catalog']),
  db_ref: z.string().trim().min(1).max(64),
});

export const savedMealBody = z.object({
  name: z.string().trim().min(1).max(80),
  items: z.array(itemSchema).min(1).max(30),
});

/** Postgres "relation does not exist" / PostgREST "table not in schema cache". */
export function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /saved_meals.*(does not exist|schema cache)/i.test(error.message ?? '');
}

function unavailable(res: Response) {
  return res.status(503).json({ success: false, code: 'SAVED_MEALS_UNAVAILABLE', message: 'Saved meals are not available yet.' });
}

savedMealRoutes.get('/', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { data, error } = await supabase.from('saved_meals').select(COLUMNS).eq('user_id', userId).order('created_at', { ascending: false }).limit(MAX_PER_USER);
  if (error) {
    if (isMissingTable(error)) return unavailable(res);
    logger.error({ code: error.code }, 'saved_meals.read failed');
    return res.status(500).json({ success: false, code: 'SAVED_MEALS_READ_FAILED' });
  }
  return res.json({ success: true, data: { meals: data ?? [] } });
});

savedMealRoutes.post('/', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const parsed = savedMealBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_SAVED_MEAL', issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const { data, error } = await supabase.from('saved_meals').insert({ user_id: userId, name: parsed.data.name, items: parsed.data.items }).select(COLUMNS).single();
  if (error || !data) {
    if (isMissingTable(error)) return unavailable(res);
    logger.error({ code: error?.code }, 'saved_meals.write failed');
    return res.status(500).json({ success: false, code: 'SAVED_MEALS_WRITE_FAILED' });
  }
  return res.status(201).json({ success: true, data: { meal: data } });
});

savedMealRoutes.delete('/:id', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
  const { data, error } = await supabase.from('saved_meals').delete().eq('id', id).eq('user_id', userId).select('id');
  if (error) {
    if (isMissingTable(error)) return unavailable(res);
    logger.error({ code: error.code }, 'saved_meals.delete failed');
    return res.status(500).json({ success: false, code: 'SAVED_MEALS_DELETE_FAILED' });
  }
  if (!data || data.length === 0) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
  return res.status(204).end();
});
