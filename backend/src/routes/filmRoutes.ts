/**
 * Free with Holo films (2 Dec 2026).
 *   GET  /api/films/state            → { today, cap, resetsAt, bonus, film }
 *   POST /api/films/reward { feature } → the new state, or 409 { reason }
 * Only a Free account earns films; paid plans have no film limits.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { getUserPlan } from '../utils/userTier.js';
import { filmState, grantFilm } from '../utils/filmRewards.js';
import { filmsInStorage } from '../academy/v3.js';
import { supabase } from '../config/supabase.js';

export const filmRoutes = Router();
const films = filmsInStorage(supabase);

async function pickFilm(userId: string, n: number): Promise<string | null> {
  const list = await films().catch(() => [] as string[]);
  if (!list.length) return null;
  const path = list[(userId.charCodeAt(0) + n) % list.length];

  return path;
}

filmRoutes.get('/state', async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const state = await filmState(userId);
  res.json({ ...state, film: await pickFilm(userId, state.today) });
});

const body = z.object({ feature: z.string().min(3).max(64) });

filmRoutes.post('/reward', async (req: AuthRequest, res: Response) => {
  const parsed = body.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'bad_request' });
  const userId = req.user!.id;
  if ((await getUserPlan(userId)) !== 'free') return res.status(409).json({ reason: 'not_free' });
  const r = await grantFilm(userId, parsed.data.feature);
  if (!r.ok) return res.status(409).json({ reason: r.reason, state: r.state ?? null });
  res.json({ ...r.state, film: await pickFilm(userId, r.state.today) });
});
