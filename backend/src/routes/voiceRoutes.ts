/**
 * Voice Routes
 *
 * Holo does not speak. Voice in this app is a microphone feeding speech-to-text
 * and nothing else: dictating a product to add, dictating a message into Holo
 * Chat. So exactly one endpoint below is live — `/stt` — and it is Premium-only,
 * because transcription is a per-minute OpenAI bill and Free and Standard must
 * cost us nothing.
 *
 * Free and Standard have not lost dictation. The operating-system keyboard has
 * its own microphone and hands the app finished text, which costs us nothing;
 * what those plans cannot reach is our paid transcriber.
 *
 * Everything else here — text-to-speech, the realtime voice session, cook mode's
 * spoken steps — answers 404 in production. Nothing in the app calls them, and
 * they are the most expensive endpoints in the codebase per minute of use. The
 * code stays for a future talking Holo; the live route does not. See
 * `VOICE_TTS_ENABLED` and `VOICE_REALTIME_ENABLED` in config/costGuard.ts.
 */

import { Router } from 'express';
import { voiceController } from '../controllers/voiceController.js';
import { chatRateLimit } from '../middlewares/rateLimitMiddleware.js';
import { topicScopeGuard } from '../middlewares/topicGuard.js';
import { moderationGuard } from '../middlewares/moderationGuard.js';
import { requireAiCostCap, requireAiConsent, requireFeature } from '../middlewares/entitlementMiddleware.js';
import { requireFeatureFlag } from '../middlewares/featureFlagMiddleware.js';
import { disabledInProduction } from '../middlewares/productionDisabledGuard.js';
import { VOICE_REALTIME_ENABLED, VOICE_TTS_ENABLED } from '../config/costGuard.js';

const router = Router();

router.use(requireFeatureFlag('ai_voice'));

const ttsDisabled = disabledInProduction({
  feature: 'voice.tts',
  enabled: VOICE_TTS_ENABLED,
  envVar: 'VOICE_TTS_ENABLED',
});

const realtimeDisabled = disabledInProduction({
  feature: 'voice.realtime',
  enabled: VOICE_REALTIME_ENABLED,
  envVar: 'VOICE_REALTIME_ENABLED',
});

/**
 * Dictation. The one live voice endpoint.
 *
 * No topic or moderation guard: audio has not been transcribed yet, so there is
 * nothing to read. The resulting text is checked where it is used, in chat and in
 * parse-items.
 *
 * `requireFeature` and not just the cap, which is the change that closes the
 * hole. `voice.transcribe` used to be `{ allowed: true }` on every plan and this
 * route carried the cost cap alone — and the cap is a Premium ceiling, so a free
 * account passed it untouched and could hold the record button all afternoon at
 * our expense. The entitlement is now Premium-only with a daily and monthly burst
 * quota, and `incrementAfter` charges it only once a transcript actually came back.
 * `isAi` so a plan lookup that fails refuses rather than transcribing for free.
 */
router.post(
  '/stt',
  chatRateLimit,
  requireAiConsent('voice.transcribe'),
  requireFeature('voice.transcribe', { incrementAfter: true, isAi: true }),
  requireAiCostCap('voice.transcribe'),
  voiceController.speechToText,
);

/**
 * Parse a voice transcript into structured items.
 * No topicScopeGuard: this parses inventory items, not chat.
 *
 * `voice.add_items` carries a monthly quota but no `isAi` in the matrix, so the
 * quota was the only thing standing between this endpoint and the model:
 * 250 parses a month were counted and never costed. The cap is added at the
 * route rather than by marking the matrix row, which keeps the server's rule
 * identical to the copy the app mirrors. `isAi` on the check itself so a plan
 * lookup that fails refuses instead of parsing for free.
 */
router.post(
  '/parse-items',
  chatRateLimit,
  requireAiConsent('voice.add_items'),
  requireFeature('voice.add_items', { incrementAfter: true, isAi: true }),
  requireAiCostCap('voice.add_items'),
  moderationGuard,
  voiceController.parseItems,
);

// ─── Switched off in production ──────────────────────────────────────────────
//
// The guard is first in each chain so a call costs a 404 rather than a rate-limit
// bucket, a moderation pass and a plan lookup on the way to being refused.

router.post(
  '/tts',
  ttsDisabled,
  chatRateLimit,
  requireAiConsent('voice.tts'),
  requireAiCostCap('voice.tts'),
  moderationGuard,
  topicScopeGuard({ enableFallbackLLM: false }),
  voiceController.textToSpeech,
);

router.post(
  '/realtime/session',
  realtimeDisabled,
  chatRateLimit,
  requireAiConsent('voice.realtime'),
  requireAiCostCap('voice.realtime'),
  moderationGuard,
  topicScopeGuard({ enableFallbackLLM: false }),
  voiceController.createRealtimeSession,
);
router.get('/realtime/session/:sessionId', realtimeDisabled, voiceController.getRealtimeSessionStatus);
router.delete('/realtime/session/:sessionId', realtimeDisabled, voiceController.closeRealtimeSession);

/**
 * Cook Mode.
 *
 * All three are behind the realtime switch, not just the one that speaks.
 * `/start` and `/command` answer from an in-memory step position and cost nothing
 * on their own, but both refuse without a realtime session — so with realtime off
 * they can only ever return "session not found", and answering 404 is the honest
 * version of that. `/read-step` speaks through the same `voiceService.textToSpeech`
 * as `/tts`, so it also carries the TTS switch and the same cap key.
 */
router.post(
  '/cook-mode/start',
  realtimeDisabled,
  chatRateLimit,
  moderationGuard,
  topicScopeGuard({ enableFallbackLLM: false }),
  voiceController.startCookMode,
);
router.post(
  '/cook-mode/command',
  realtimeDisabled,
  chatRateLimit,
  moderationGuard,
  topicScopeGuard({ enableFallbackLLM: false }),
  voiceController.processCookModeCommand,
);
router.post(
  '/cook-mode/read-step',
  ttsDisabled,
  chatRateLimit,
  requireAiConsent('voice.tts'),
  requireAiCostCap('voice.tts'),
  moderationGuard,
  topicScopeGuard({ enableFallbackLLM: false }),
  voiceController.readStepAloud,
);

export default router;
