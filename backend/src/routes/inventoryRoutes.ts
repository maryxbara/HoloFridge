/**
 * Inventory Routes
 * CRUD operations for inventory items
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import { inventoryController } from '../controllers/inventoryController.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { requireAiCostCap } from '../middlewares/entitlementMiddleware.js';
import { commitIdempotent, idempotent, type IdempotentRequest } from '../actions/idempotency.js';
import { ENRICH_MAX_IDS, enrichInventoryItems, type EnrichDeps } from '../nutrition/enrich.js';
import { logger } from '../utils/logger.js';

const router = Router();

/**
 * Three handlers here reach a model, which is not obvious from a router named
 * for CRUD:
 *
 *   POST /                     `categorizeItem` picks the category and the shelf
 *                              with GPT-4o-mini, Gemini Flash or Groq, but only
 *                              when the client sends neither — so most adds are
 *                              free and a bare `{ name }` is not.
 *   POST /deduct               `inventoryDeductionService` matches the recipe's
 *   GET  /debug/auto-deduction ingredients against the fridge the same way.
 *
 * The router is mounted under `authMiddleware`, so there was always a user to
 * charge; what was missing is anything that read the total back. The cap is a
 * premium ceiling, so free and standard adds are untouched — and a refusal here
 * would be wrong for them anyway, since categorising is a convenience the
 * client can and does supply itself.
 *
 * POST /nutrition/enrich fills empty nutrition on the caller's own items from
 * the food databases (nutrition/enrich.ts). It reaches the model only for
 * Premium users with AI allowed and budget left, and checks that itself per
 * request, so free and standard users still get every database match.
 */
router.get('/', inventoryController.getItems);
router.post('/', requireAiCostCap('inventory.categorize'), inventoryController.createItem);
// Shared family-inventory routes are registered before the parametric ":id"
// routes so "family" is never interpreted as an item id.
router.post('/family/delete', inventoryController.deleteFamilyItems);
router.put('/family/:id', inventoryController.updateFamilyItem);
router.put('/:id', inventoryController.updateItem);
router.delete('/:id', inventoryController.deleteItem);
router.post('/delete-batch', inventoryController.deleteBatch);
router.post('/deduct', requireAiCostCap('inventory.deduct'), inventoryController.deductIngredients);
router.get('/debug/auto-deduction', requireAiCostCap('inventory.deduct'), inventoryController.getDeductionDebug);

const EnrichBody = z.object({
  ids: z.array(z.string().uuid()).min(1).max(ENRICH_MAX_IDS),
  /** App language, a hint for the name lookup. */
  language: z.string().trim().min(2).max(10).optional(),
});

export function enrichHandler(deps: EnrichDeps = {}) {
  return async (req: IdempotentRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'unauthorized' });
    const parsed = EnrichBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'BAD_REQUEST' });
    try {
      const items = await enrichInventoryItems({ userId, ids: parsed.data.ids, language: parsed.data.language?.toLowerCase() ?? null }, deps);
      return commitIdempotent(req, res, 200, { success: true, items }, { supabase: deps.supabase });
    } catch (err) {
      logger.error({ code: (err as { code?: string })?.code }, 'inventory nutrition enrich failed');
      return res.status(503).json({ success: false, code: 'ENRICH_UNAVAILABLE', message: 'Try again in a minute.' });
    }
  };
}

router.post('/nutrition/enrich', idempotent('inventory_enrich'), enrichHandler());

export default router;
