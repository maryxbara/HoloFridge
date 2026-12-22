/**
 * Profile routes (S11, B5.10):
 *
 *   GET /api/profile/plan-stats?tz=<minutes east of UTC>
 *        → { meals_logged, days_in_rhythm }     numbers for the plan card
 *   GET /api/profile/export
 *        → { exported_at, user_id, tables: { <table>: rows[] } }   GDPR Art. 20
 *
 * Export is the user's own rows only, read with `eq('user_id', …)` per table and
 * never joined across households. Health values are not stored anywhere, so
 * none appear; photos are storage objects and are referenced by path only.
 */

import { Router, type Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

/** "Days in rhythm": consecutive local days with at least one meal, ending today or yesterday. */
export function daysInRhythm(eatenAt: readonly string[], now: Date, tzOffsetMin: number): number {
  const dayKey = (ms: number) => Math.floor((ms + tzOffsetMin * 60_000) / 86_400_000);
  const days = new Set(eatenAt.map((s) => dayKey(Date.parse(s))).filter((n) => Number.isFinite(n)));
  if (days.size === 0) return 0;
  let cursor = dayKey(now.getTime());
  if (!days.has(cursor)) {
    // A missed breakfast does not break the streak until the day is over.
    if (!days.has(cursor - 1)) return 0;
    cursor -= 1;
  }
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor -= 1;
  }
  return streak;
}

/** Table → owner column. Tables keyed by household are listed through the member's household. */
export const EXPORT_TABLES: readonly { table: string; columns: string }[] = [
  { table: 'user_settings', columns: '*' },
  { table: 'user_nutrition_goal', columns: '*' },
  { table: 'meals', columns: 'id, slot, eaten_at, kcal, protein_g, carbs_g, fat_g, kcal_low, kcal_high, source, recipe_key, photo_path, created_at' },
  { table: 'meal_items', columns: 'id, meal_id, name, grams, input_amount, input_unit, confidence, db_source, kcal, protein_g, carbs_g, fat_g' },
  { table: 'recipe_bookmarks', columns: '*' },
  { table: 'custom_recipes', columns: '*' },
  { table: 'recipe_adaptations', columns: 'recipe_key, swap_hash, payload, created_at' },
  { table: 'seen_recipes', columns: '*' },
  { table: 'guide_dismissals', columns: '*' },
  { table: 'user_widgets', columns: '*' },
  { table: 'user_achievements', columns: '*' },
  { table: 'shopping_list_items', columns: '*' },
  { table: 'inventory_items', columns: '*' },
  { table: 'stock_events', columns: '*' },
  { table: 'rescue_outcomes', columns: '*' },
  { table: 'holo_checkins', columns: '*' },
  { table: 'holo_tip_saves', columns: '*' },
  { table: 'academy_progress', columns: '*' },
  { table: 'academy_node_completions', columns: '*' },
  { table: 'academy_answers', columns: '*' },
  { table: 'academy_atlas', columns: '*' },
  { table: 'academy_gifts', columns: '*' },
];

export interface ProfileRouteDeps {
  supabase?: any;
  now?: () => Date;
}

export function createProfileRoutes(deps: ProfileRouteDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  const now = deps.now ?? (() => new Date());
  const router = Router();

  router.get('/plan-stats', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const tzRaw = Number(req.query.tz);
    const tz = Number.isFinite(tzRaw) ? Math.max(-840, Math.min(840, tzRaw)) : 0;
    const since = new Date(now().getTime() - 400 * 86_400_000).toISOString();
    const [{ count, error: countError }, { data: recent, error: recentError }] = await Promise.all([
      db().from('meals').select('id', { count: 'exact', head: true }).eq('user_id', userId),
      db().from('meals').select('eaten_at').eq('user_id', userId).gte('eaten_at', since).order('eaten_at', { ascending: false }).limit(2000),
    ]);
    if (countError || recentError) {
      logger.error({ code: countError?.code ?? recentError?.code }, 'profile.plan-stats failed');
      return res.status(500).json({ success: false, code: 'PLAN_STATS_FAILED' });
    }
    const eaten = ((recent ?? []) as { eaten_at: string }[]).map((r) => r.eaten_at);
    return res.json({ success: true, data: { meals_logged: count ?? 0, days_in_rhythm: daysInRhythm(eaten, now(), tz) } });
  });

  router.get('/export', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const tables: Record<string, unknown[]> = {};
    const skipped: string[] = [];
    for (const { table, columns } of EXPORT_TABLES) {
      const { data, error } = await db().from(table).select(columns).eq('user_id', userId).limit(5000);
      if (error) {
        // Older deployments may lack a table; the export still answers.
        skipped.push(table);
        continue;
      }
      tables[table] = data ?? [];
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, data: { exported_at: now().toISOString(), user_id: userId, tables, skipped } });
  });

  return router;
}

export const profileRoutes = createProfileRoutes();
