/**
 * In-app Feedback routes.
 *
 * POST /api/feedback
 *   Submit user feedback from the post-action prompts (scan, pricing,
 *   Holo help, recipe) or the monthly UX questionnaire. The payload is
 *   emailed to the Holo Fridge Gmail inbox.
 *
 *   Body: {
 *     type: 'scan' | 'pricing' | 'holo_help' | 'recipe' | 'monthly_survey' | string,
 *     prompt?: string,
 *     rating?: number (1-5),
 *     comment?: string,
 *     answers?: { question: string; rating?: number; text?: string }[],
 *     language?: string,
 *     meta?: { appVersion?, platform?, userId?, isGuest? },
 *   }
 *
 * Guests can submit feedback (auth is optional on this route). For a verified
 * account the email also carries its plan and age in days, both read on the
 * server.
 */

import { Router } from 'express';
import { logger } from '../utils/logger.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { getUserPlan } from '../utils/userTier.js';
import { supabase } from '../config/supabase.js';
import {
  sendFeedbackEmail,
  type FeedbackAnswer,
  type FeedbackPayload,
} from '../services/feedbackEmailService.js';

const router = Router();

const ALLOWED_TYPES = new Set([
  'scan',
  'pricing',
  'holo_help',
  'recipe',
  'monthly_survey',
]);

const safeString = (s: unknown, max: number): string | null => {
  if (typeof s !== 'string') return null;
  const trimmed = s.trim();
  if (!trimmed) return null;
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
};

const safeRating = (r: unknown): number | null => {
  const n = typeof r === 'number' ? r : typeof r === 'string' ? Number(r) : NaN;
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n);
  if (rounded < 1 || rounded > 5) return null;
  return rounded;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days since the auth account was created; null when unreadable or not a past date. */
async function accountAgeDays(userId: string, now: number = Date.now()): Promise<number | null> {
  try {
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    const at = Date.parse(data?.user?.created_at ?? '');
    if (error || !Number.isFinite(at) || at > now) return null;
    return Math.floor((now - at) / DAY_MS);
  } catch {
    return null;
  }
}

router.post('/', async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, any>;
    const type = safeString(body.type, 64);

    if (!type || !ALLOWED_TYPES.has(type)) {
      return res.status(400).json({ success: false, message: 'Invalid feedback type' });
    }

    const rating = safeRating(body.rating);
    const comment = safeString(body.comment, 4000);

    // Parse structured answers (monthly questionnaire), capped in size.
    let answers: FeedbackAnswer[] | undefined;
    if (Array.isArray(body.answers)) {
      answers = body.answers
        .slice(0, 20)
        .map((a: any): FeedbackAnswer | null => {
          const question = safeString(a?.question, 500);
          if (!question) return null;
          return {
            question,
            rating: safeRating(a?.rating),
            text: safeString(a?.text, 2000),
          };
        })
        .filter((a: FeedbackAnswer | null): a is FeedbackAnswer => a !== null);
    }

    // Require at least one meaningful signal.
    const hasSignal =
      rating != null ||
      (comment && comment.length > 0) ||
      (answers && answers.length > 0);
    if (!hasSignal) {
      return res
        .status(400)
        .json({ success: false, message: 'Feedback must include a rating, comment, or answers' });
    }

    const meta = body.meta ?? {};
    const verifiedUserId = req.user?.id;
    // A lookup failure must not lose the feedback; the email just goes without that line.
    const [plan, ageDays] = verifiedUserId
      ? await Promise.all([
          getUserPlan(verifiedUserId).catch(() => undefined),
          accountAgeDays(verifiedUserId),
        ])
      : [undefined, null];
    const payload: FeedbackPayload = {
      type,
      prompt: safeString(body.prompt, 500),
      rating,
      comment,
      answers,
      language: safeString(body.language, 16),
      meta: {
        appVersion: safeString(meta.appVersion, 32) ?? undefined,
        platform: safeString(meta.platform, 32) ?? undefined,
        userId: req.user?.id ?? safeString(meta.userId, 128),
        isGuest: typeof meta.isGuest === 'boolean' ? meta.isGuest : !req.user?.id,
        plan,
        accountAgeDays: ageDays ?? undefined,
      },
    };

    const result = await sendFeedbackEmail(payload);

    if (result.delivered) {
      return res.status(201).json({ success: true, delivered: true });
    }

    // A skipped send used to answer 201 success so the client's thank-you could
    // complete. Nothing here writes to a database, so "skipped" means the
    // feedback exists only in a log line: reporting that as success is how
    // every submission since the Gmail credentials went missing was accepted,
    // thanked for, and lost. The client is now told the truth and keeps the
    // user's answer on screen to retry.
    logger.error(
      { reason: result.reason, type: payload.type },
      'Feedback was not delivered',
    );
    return res.status(503).json({
      success: false,
      delivered: false,
      reason: result.reason,
      message: 'Feedback could not be delivered',
    });
  } catch (err: any) {
    logger.error({ err }, 'feedback route unexpected error');
    return res.status(500).json({ success: false, message: err?.message || 'Unknown error' });
  }
});

export default router;
