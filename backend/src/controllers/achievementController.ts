/**
 * Achievement Controller
 * Handles achievement evaluation, listing, and seen-marking.
 */

import { Response } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware.js';
import {
  getAchievements,
  evaluateAchievements,
  markAchievementSeen,
  getAchievementProgress,
} from '../services/achievementService.js';
import { z } from 'zod';
import { getAchievementsV2Cached } from '../services/achievementsV2Service.js';

/**
 * Query of GET /api/achievements/v2/progress. The user comes from the auth
 * token only — there is no user id parameter. `offset` is the device's UTC
 * offset in minutes (UTC−12 … UTC+14); `currency` an ISO 4217 code for the
 * savings badges.
 */
export const v2QuerySchema = z.object({
  offset: z.coerce.number().int().min(-720).max(840).default(0),
  currency: z.string().regex(/^[A-Z]{3}$/).default('USD'),
});

export const achievementController = {
  /** Ranks, XP and badges v2 (9 Oct 2026). */
  v2: async (req: AuthRequest, res: Response) => {
    const parsed = v2QuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid query', issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
      return;
    }
    try {
      const userId = req.user!.id;
      const data = await getAchievementsV2Cached(userId, parsed.data.offset, parsed.data.currency);
      res.json({ success: true, ...data });
    } catch (error: any) {
      console.error('[Achievements] v2 error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to fetch progress' });
    }
  },

  list: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const achievements = await getAchievements(userId);
      res.json({ success: true, achievements });
    } catch (error: any) {
      console.error('[Achievements] list error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to fetch achievements' });
    }
  },

  evaluate: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const newlyUnlocked = await evaluateAchievements(userId);
      res.json({ success: true, newlyUnlocked });
    } catch (error: any) {
      console.error('[Achievements] evaluate error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to evaluate achievements' });
    }
  },

  markSeen: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const { achievementId } = req.params;
      await markAchievementSeen(userId, achievementId);
      res.json({ success: true });
    } catch (error: any) {
      console.error('[Achievements] markSeen error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to mark achievement as seen' });
    }
  },

  progress: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const result = await getAchievementProgress(userId);
      res.json({ success: true, progress: result.progress, xp: result.xp, ranks: result.ranks });
    } catch (error: any) {
      console.error('[Achievements] progress error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to fetch progress' });
    }
  },
};
