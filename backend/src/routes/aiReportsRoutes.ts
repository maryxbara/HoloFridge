/**
 * AI Content Report routes.
 *
 * POST /api/ai-reports
 *   Submit a user report about an AI-generated message. Required for
 *   App Store + Play Store compliance with AI-content policies (2024+) and
 *   the EU AI Act transparency rules.
 *
 *   Body: {
 *     feature: 'chat' | 'holo' | 'voice' | 'recipe_gen' | string,
 *     messageId?: string,
 *     category: 'inappropriate' | 'inaccurate' | 'unsafe' | 'spam' | 'other',
 *     details?: string,
 *     contentExcerpt?: string,
 *     conversationContext?: any,
 *     clientMetadata?: { appVersion?, platform?, locale? },
 *   }
 *
 * Guests can also report (user_id is nullable in the table).
 */

import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';

const router = Router();

const ALLOWED_CATEGORIES = new Set(['inappropriate', 'inaccurate', 'unsafe', 'spam', 'other']);

router.post('/', async (req: AuthRequest, res) => {
  try {
    const {
      feature,
      messageId,
      category,
      details,
      contentExcerpt,
      conversationContext,
      clientMetadata,
    } = (req.body ?? {}) as Record<string, any>;

    if (!feature || typeof feature !== 'string') {
      return res.status(400).json({ success: false, message: 'feature is required' });
    }
    if (!ALLOWED_CATEGORIES.has(category)) {
      return res.status(400).json({ success: false, message: 'Invalid category' });
    }

    // Cap user-supplied strings so a malicious client can't fill the table.
    const safeString = (s: unknown, max: number): string | null => {
      if (typeof s !== 'string') return null;
      return s.length > max ? s.slice(0, max) : s;
    };

    const { error } = await supabase.from('ai_content_reports').insert({
      user_id: req.user?.id ?? null,
      feature: safeString(feature, 64) ?? 'unknown',
      message_id: safeString(messageId, 128),
      category,
      details: safeString(details, 2000),
      content_excerpt: safeString(contentExcerpt, 2048),
      conversation_context: conversationContext ?? null,
      client_metadata: clientMetadata ?? null,
    });

    if (error) {
      logger.error({ err: error }, 'Failed to insert ai_content_report');
      return res.status(500).json({ success: false, message: 'Failed to record report' });
    }

    return res.status(201).json({ success: true });
  } catch (err: any) {
    logger.error({ err }, 'ai-reports unexpected error');
    return res.status(500).json({ success: false, message: err?.message || 'Unknown error' });
  }
});

export default router;
