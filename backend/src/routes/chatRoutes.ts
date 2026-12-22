/**
 * Chat Routes
 * Holo assistant chat
 */

import { Router } from 'express';
import { chatController } from '../controllers/chatController.js';
import { chatRateLimit } from '../middlewares/rateLimitMiddleware.js';
import { topicScopeGuard } from '../middlewares/topicGuard.js';
import { moderationGuard } from '../middlewares/moderationGuard.js';
import { authMiddleware, adminMiddleware } from '../middlewares/authMiddleware.js';
import { streamingBackpressure } from '../middlewares/streamingBackpressure.js';
import { requireAiCostCap, requireAiConsent } from '../middlewares/entitlementMiddleware.js';
import { requireFeatureFlag } from '../middlewares/featureFlagMiddleware.js';
import { deterministicChatGate } from '../middlewares/deterministicChatGate.js';

const router = Router();

/**
 * Middleware chain: rate limit → moderation → topic scope → plan → cost cap → controller.
 *
 * `deterministicChatGate` is the load-bearing addition. This route used to decide
 * the model inside `chatService` — Groq for signed-out callers, gpt-4o-mini for
 * free, gpt-4o for premium — with `requireAiCostCap` as its only ceiling. That cap
 * is a Premium figure, so free and guest callers passed it untouched and reached a
 * paid model on the app's chattiest endpoint with no quota above them. Free and
 * Standard now answer from the deterministic assistant instead, which knows their
 * fridge and costs us nothing; only Premium continues to the controller.
 *
 * The gate sits after moderation and the topic guard, not before. A deterministic
 * answer is still an answer we put in front of a user, and it should not be the
 * one path in the app that skips the safety checks.
 *
 * `requireAiCostCap` stays, now behind the gate, because only Premium reaches it:
 * a premium user who has spent the month's AI budget stops here instead of
 * reaching a model again. Both doors carry both, because /stream reaches the same
 * models as / does — gating one and not the other only moves the spend to
 * whichever the client prefers.
 *
 * `requireAiConsent` sits behind `deterministicChatGate`, so only the callers the
 * gate lets through — Premium, the only plan whose chat reaches a model — have to
 * have said yes. Ahead of the gate it refused the endpoint outright, which took
 * the deterministic assistant away from a free user who declined AI, over a
 * feature that calls no model and sends nothing anywhere. Consent should cost a
 * user the model, not their fridge.
 *
 * A Premium user who declined gets the 403 here and the consent screen from it,
 * rather than being quietly demoted to the free pipeline: they are paying for the
 * generative answer, and an answer visibly worse than the one they bought needs
 * to come with the reason and the way to undo it.
 */
router.post(
  '/',
  requireFeatureFlag('ai_chat'),
  chatRateLimit,
  moderationGuard,
  topicScopeGuard({ enableFallbackLLM: false }),
  deterministicChatGate(),
  requireAiConsent('chat.legacy'),
  requireAiCostCap('chat.legacy'),
  chatController.sendMessage
);

// SSE streaming endpoint for React Native
router.post(
  '/stream',
  requireFeatureFlag('ai_chat'),
  streamingBackpressure,
  chatRateLimit,
  moderationGuard,
  topicScopeGuard({ enableFallbackLLM: false }),
  deterministicChatGate(),
  requireAiConsent('chat.legacy'),
  requireAiCostCap('chat.legacy'),
  chatController.streamMessageSSE
);

// History and conversation management
router.get('/history', chatController.getHistory);
router.delete('/history', chatController.clearHistory);
router.get('/conversations', chatController.getConversations);

// Debug endpoints (admin-only)
router.get('/debug/model', authMiddleware, adminMiddleware, chatController.getModelInfo);
router.get('/debug/chef-mode', authMiddleware, adminMiddleware, chatController.getChefModeDebug);
router.get('/debug/holo-chat', authMiddleware, adminMiddleware, chatController.getHoloChatDebug);
router.get('/debug/holo-gpt-mode', authMiddleware, adminMiddleware, chatController.getHoloGptMode);
router.get('/debug/cook-with-what-you-have', authMiddleware, adminMiddleware, chatController.getCookWithWhatYouHaveDebug);
router.get('/debug/language-system', authMiddleware, adminMiddleware, chatController.getLanguageSystemDebug);
router.get('/debug/multilingual-chat', authMiddleware, adminMiddleware, chatController.getMultilingualChatDebug);
router.get('/debug/holo-personality', authMiddleware, adminMiddleware, chatController.getPersonalityDebug);

export default router;

