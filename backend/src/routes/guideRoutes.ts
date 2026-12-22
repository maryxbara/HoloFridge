/**
 * Holo guide routes (S9, B4.6):
 *
 *   GET  /api/guide/card?page=home|recipes|shopping|profile|kcal|inventory[&hour&weekday&offset&list_total&budget&favourite&location]
 *        → { card | null }       no model call, ever
 *   GET  /api/guide/cards?page=…[&widget=fridge|kcal|…]  → { cards: Card[] }   (S14: ranked, ≤ 6 per page, ≤ 3 per widget)
 *   POST /api/guide/dismiss { card_type }  → 204   (7-day hide; 3 in a row switch the page off)
 *   POST /api/guide/enable  { page }       → 204   (Profile toggle brings the page back)
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { buildGuideContext, type GuideHints } from '../guide/context.js';
import { CARD_WIDGET, PAGE_CARD_TYPES, PAGE_OFF_PREFIX, cardsForWidget, pageShouldSwitchOff, pickCard, pickCards, type GuidePage, type GuideWidget } from '../guide/rules.js';

const PAGES = ['home', 'recipes', 'shopping', 'profile', 'kcal', 'inventory'] as const;
const WIDGETS = ['fridge', 'kcal', 'activity', 'shopping', 'recipes', 'meal_plan'] as const;
const LOCATIONS = ['fridge', 'freezer', 'pantry', 'longTerm'] as const;
// Device-only activity cards are dismissed through the same table.
const CARD_TYPES = new Set<string>([...Object.values(PAGE_CARD_TYPES).flat(), ...Object.keys(CARD_WIDGET), 'tip']);

const dismissSchema = z.object({ card_type: z.string().min(1).max(40) });
const enableSchema = z.object({ page: z.enum(PAGES) });

function num(v: unknown): number | undefined {
  if (typeof v !== 'string' || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export interface GuideRouteDeps {
  supabase?: any;
  now?: () => Date;
}

export function createGuideRoutes(deps: GuideRouteDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  const now = deps.now ?? (() => new Date());
  const router = Router();

  const hintsFrom = (q: Record<string, unknown>): GuideHints => ({
    hour: num(q.hour),
    weekday: num(q.weekday),
    offset: num(q.offset),
    listTotal: num(q.list_total) ?? null,
    budget: num(q.budget) ?? null,
    favourite: typeof q.favourite === 'string' && q.favourite ? q.favourite : null,
    location: typeof q.location === 'string' && (LOCATIONS as readonly string[]).includes(q.location) ? q.location : null,
  });

  router.get('/card', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const page = String(req.query.page ?? '');
    if (!(PAGES as readonly string[]).includes(page)) return res.status(400).json({ success: false, code: 'INVALID_PAGE', message: `page must be one of ${PAGES.join(', ')}` });
    try {
      const ctx = await buildGuideContext(userId, page as GuidePage, hintsFrom(req.query as Record<string, unknown>), db(), now());
      return res.json({ success: true, data: { card: pickCard(page as GuidePage, ctx) } });
    } catch (err) {
      logger.warn({ err: (err as Error)?.name }, 'guide card failed');
      return res.json({ success: true, data: { card: null } });
    }
  });

  /**
   * S14: every ranked candidate for a page (≤ 6), optionally narrowed to one
   * widget (≤ 3). Same context, same rules, still no model call. Activity cards
   * are built on the device from the health cache and never come from here.
   */
  router.get('/cards', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const page = String(req.query.page ?? '');
    if (!(PAGES as readonly string[]).includes(page)) return res.status(400).json({ success: false, code: 'INVALID_PAGE', message: `page must be one of ${PAGES.join(', ')}` });
    const widget = typeof req.query.widget === 'string' && req.query.widget ? req.query.widget : null;
    if (widget && !(WIDGETS as readonly string[]).includes(widget)) return res.status(400).json({ success: false, code: 'INVALID_WIDGET', message: `widget must be one of ${WIDGETS.join(', ')}` });
    try {
      const ctx = await buildGuideContext(userId, page as GuidePage, hintsFrom(req.query as Record<string, unknown>), db(), now());
      const all = pickCards(page as GuidePage, ctx);
      const cards = widget ? cardsForWidget(all, widget as GuideWidget) : all;
      return res.json({ success: true, data: { cards } });
    } catch (err) {
      logger.warn({ err: (err as Error)?.name }, 'guide cards failed');
      return res.json({ success: true, data: { cards: [] } });
    }
  });

  router.post('/dismiss', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const parsed = dismissSchema.safeParse(req.body);
    if (!parsed.success || !CARD_TYPES.has(parsed.data.card_type)) return res.status(400).json({ success: false, code: 'INVALID_CARD_TYPE', message: 'Unknown card type' });
    const type = parsed.data.card_type;
    const at = now().toISOString();
    const { error } = await db().from('guide_dismissals').upsert({ user_id: userId, card_type: type, dismissed_at: at }, { onConflict: 'user_id,card_type' });
    if (error) {
      logger.warn({ code: error.code }, 'guide dismiss failed');
      return res.status(500).json({ success: false, code: 'DISMISS_FAILED' });
    }
    // Three dismissals in a row on one page switch the guide off for that page.
    const page = (Object.keys(PAGE_CARD_TYPES) as GuidePage[]).find((p) => (PAGE_CARD_TYPES[p] as string[]).includes(type));
    if (page) {
      const { data: rows } = await db().from('guide_dismissals').select('card_type, dismissed_at').eq('user_id', userId);
      const dismissals: Record<string, string> = {};
      for (const r of rows ?? []) dismissals[r.card_type] = r.dismissed_at;
      if (pageShouldSwitchOff(page, dismissals, at)) {
        await db().from('guide_dismissals').upsert({ user_id: userId, card_type: `${PAGE_OFF_PREFIX}${page}`, dismissed_at: at }, { onConflict: 'user_id,card_type' });
      }
    }
    return res.status(204).send();
  });

  router.post('/enable', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const parsed = enableSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_PAGE' });
    const page = parsed.data.page;
    await db().from('guide_dismissals').delete().eq('user_id', userId).in('card_type', [`${PAGE_OFF_PREFIX}${page}`, ...PAGE_CARD_TYPES[page]]);
    return res.status(204).send();
  });

  return router;
}

export const guideRoutes = createGuideRoutes();
