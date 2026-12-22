/**
 * HOLO AI Routes
 */

import { Router } from 'express';
import { holoAiController } from '../controllers/holoAiController.js';
import { authMiddleware } from '../middlewares/authMiddleware.js';
import { requireAiCostCap, requireAiConsent, requirePremium } from '../middlewares/entitlementMiddleware.js';

const router = Router();

router.get('/health', holoAiController.health);
router.post('/upload-test', holoAiController.uploadTest);
router.post('/ocr-test', holoAiController.ocrTest);

// Reads the caller's own products out of the database; no model, so no gate.
router.get('/home', holoAiController.getHome);

/**
 * The two endpoints that reach a model, both through
 * `holoAiService.generateHoloJson` -> `openai.chat.completions.create`.
 *
 * This router is mounted under `optionalAuthMiddleware`, so both were open GPT
 * access for anyone who knew the path. No build of the app calls either of them
 * — the chat the app talks to is `/api/holo-chat/respond` — which is what makes
 * the tightest honest gate the right one: `authMiddleware` so there is a user to
 * charge, premium because that is the plan Holo's model answers belong to, and
 * the monthly cost cap behind it.
 *
 * `requirePremium` rather than `requireFeature`: there is no row for these in
 * the entitlement matrix, and a missing rule reads as locked, so
 * `requireFeature` would refuse premium too. `isAi` so a plan lookup that fails
 * refuses rather than granting free GPT calls for the length of the outage.
 */
const requireHoloAi = [
  authMiddleware,
  requireAiConsent('ai.holo_json'),
  requirePremium('ai.holo_json', { isAi: true }),
  requireAiCostCap('ai.holo_json'),
];

// Core strict JSON endpoint
router.post('/', requireHoloAi, holoAiController.holoJson);

// Chat wrapper: strict JSON -> chat-friendly messages
router.post('/chat', requireHoloAi, holoAiController.holoChat);

export default router;

