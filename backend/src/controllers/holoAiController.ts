/**
 * HOLO AI Controller
 * Strict JSON endpoints for recipe/shopping/tips generation.
 */

import type { Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import {
  HoloInputSchema,
  generateHoloJson,
  getHomeProducts,
  jsonToChatText,
  redactBody,
} from '../services/holoAiService.js';

export const holoAiController = {
  health: async (_req: AuthRequest, res: Response) => {
    res.json({ success: true, ok: true, service: 'holo-ai' });
  },

  uploadTest: async (req: AuthRequest, res: Response) => {
    const body = req.body || {};
    const bytes = JSON.stringify(body).length;
    res.json({ success: true, ok: true, bytes, keys: Object.keys(body) });
  },

  ocrTest: async (req: AuthRequest, res: Response) => {
    const { image_id, ocr_text } = req.body || {};
    if (!image_id || typeof ocr_text !== 'string') {
      return res.status(400).json({ success: false, ok: false, error: 'Missing image_id or ocr_text' });
    }

    const lines = ocr_text
      .split(/\r?\n/)
      .map((s: string) => s.trim())
      .filter(Boolean)
      .slice(0, 50);

    res.json({ success: true, ok: true, image_id, items_detected: lines.length, preview: lines.slice(0, 5) });
  },

  getHome: async (req: AuthRequest, res: Response) => {
    const items = await getHomeProducts(req.user?.id);
    res.json({ success: true, data: items });
  },

  holoJson: async (req: AuthRequest, res: Response) => {
    const parsed = HoloInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: 'Invalid input', details: parsed.error.flatten() });
    }

    try {
      const out = await generateHoloJson({
        userId: req.user?.id,
        task: parsed.data.task,
        request: parsed.data.request,
        fridgeSnapshot: parsed.data.fridge_snapshot,
      });
      return res.json({ success: true, data: out });
    } catch (error: any) {
      console.warn('[HOLO] /api/ai/holo failed:', error?.message, redactBody(req.body));
      return res.status(502).json({ success: false, message: error?.message || 'Failed to generate response' });
    }
  },

  holoChat: async (req: AuthRequest, res: Response) => {
    const parsed = HoloInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: 'Invalid input', details: parsed.error.flatten() });
    }

    try {
      const out = await generateHoloJson({
        userId: req.user?.id,
        task: parsed.data.task,
        request: parsed.data.request,
        fridgeSnapshot: parsed.data.fridge_snapshot,
      });

      const content = jsonToChatText(out);
      return res.json({
        success: true,
        data: {
          messages: [{ role: 'assistant', content }],
          raw: out,
        },
      });
    } catch (error: any) {
      console.warn('[HOLO] /api/ai/holo/chat failed:', error?.message, redactBody(req.body));
      return res.status(502).json({ success: false, message: error?.message || 'Failed to generate response' });
    }
  },
};

