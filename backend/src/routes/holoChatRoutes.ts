/**
 * Holo Chat Routes
 * Smart chat endpoints for recipe suggestions, shopping lists,
 * storage advice, and cooking tips
 * 
 * Request Contract:
 * - Text message: { type: "text", text: string, locale: string }
 * - UI event: { type: "ui_event", event: "OPEN_RECIPE" | "TAP_QUICK_REPLY" | "OPEN_TOP_RESULT", data?: any, locale: string }
 * - Legacy (backward compatible): { message: string, language?: string, lang?: string }
 */

import { Router, Request, Response, NextFunction } from "express";
import { holoChatController } from "../controllers/holoChatController.js";
import { authMiddleware, adminMiddleware } from "../middlewares/authMiddleware.js";
import { requireAiConsent, requireFeature } from "../middlewares/entitlementMiddleware.js";
import { requireFeatureFlag } from "../middlewares/featureFlagMiddleware.js";
import { moderationGuard } from "../middlewares/moderationGuard.js";
import { chatRateLimit } from "../middlewares/rateLimitMiddleware.js";
import { topicScopeGuard } from "../middlewares/topicGuard.js";
import { PAID_CALL_LIMITS } from "../config/costGuard.js";
import { isChatTopic } from "../config/multilingualPersonality.js";

const router = Router();

// ============================================================================
// REQUEST VALIDATION TYPES
// ============================================================================

type ChatInputType = "text" | "ui_event";
type UIEventType = "OPEN_RECIPE" | "TAP_QUICK_REPLY" | "OPEN_TOP_RESULT" | "SHOW_STEPS" | "SHOW_INGREDIENTS" | "SHOW_NUTRITION" | "ADD_MISSING_TO_SHOPPING";

interface TextInput {
  type: "text";
  text: string;
  locale: string;
}

interface UIEventInput {
  type: "ui_event";
  event: UIEventType;
  data?: {
    recipe_id?: string;
    key?: string;
    query?: string;
  };
  locale: string;
}

interface LegacyInput {
  message: string;
  language?: string;
  lang?: string;
}

type ChatInput = TextInput | UIEventInput | LegacyInput;

// ============================================================================
// VALIDATION MIDDLEWARE
// ============================================================================

// All 15 app languages ('uk' is the i18n alias for the canonical 'ua'). Codes
// missing here fall back to English, which silently untranslated the chat.
const SUPPORTED_LOCALES = ['en', 'uk', 'ua', 'ru', 'lt', 'pl', 'ro', 'de', 'es', 'it', 'fr', 'nl', 'pt', 'da', 'fi', 'sv'];
const SUPPORTED_UI_EVENTS: UIEventType[] = ['OPEN_RECIPE', 'TAP_QUICK_REPLY', 'OPEN_TOP_RESULT', 'SHOW_STEPS', 'SHOW_INGREDIENTS', 'SHOW_NUTRITION', 'ADD_MISSING_TO_SHOPPING'];

function normalizeLocale(locale: string | undefined): string {
  if (!locale) return 'en';
  const base = locale.toLowerCase().split(/[-_]/)[0];
  if (base === 'ua') return 'uk';
  return SUPPORTED_LOCALES.includes(base) ? base : 'en';
}

function isTextInput(body: ChatInput): body is TextInput {
  return (body as TextInput).type === 'text' && typeof (body as TextInput).text === 'string';
}

function isUIEventInput(body: ChatInput): body is UIEventInput {
  return (body as UIEventInput).type === 'ui_event' && typeof (body as UIEventInput).event === 'string';
}

function isLegacyInput(body: ChatInput): body is LegacyInput {
  return typeof (body as LegacyInput).message === 'string' && !(body as TextInput).type;
}

/**
 * The longest message we will accept, from the one place that limit is decided.
 *
 * Both request shapes below already refused at 2000 characters, each with its own
 * literal, while `PAID_CALL_LIMITS.maxUserMessageChars` said 2000 and was read by
 * nobody. Three copies of a number agree until one of them is edited.
 */
const MAX_MESSAGE_CHARS = PAID_CALL_LIMITS.maxUserMessageChars;

/**
 * Validate and normalize chat request body
 * Supports both new contract (type: text/ui_event) and legacy (message)
 */
function validateChatRequest(req: Request, res: Response, next: NextFunction): void {
  const body = req.body as ChatInput;

  // Handle new contract: type = "text"
  if (isTextInput(body)) {
    if (!body.text || body.text.trim().length === 0) {
      res.status(400).json({ success: false, error: 'Missing or empty text' });
      return;
    }
    if (body.text.length > MAX_MESSAGE_CHARS) {
      res.status(400).json({ success: false, error: `Text too long (max ${MAX_MESSAGE_CHARS} chars)` });
      return;
    }
    // Normalize to legacy format for controller
    req.body.message = body.text.trim();
    req.body.language = normalizeLocale(body.locale);
    next();
    return;
  }

  // Handle new contract: type = "ui_event"
  if (isUIEventInput(body)) {
    if (!SUPPORTED_UI_EVENTS.includes(body.event)) {
      res.status(400).json({ success: false, error: `Invalid event type. Supported: ${SUPPORTED_UI_EVENTS.join(', ')}` });
      return;
    }
    // Convert UI event to internal format
    req.body.message = `[UI_EVENT:${body.event}]`;
    req.body.language = normalizeLocale(body.locale);
    req.body.ui_event = {
      type: body.event.toLowerCase().replace(/_/g, '_'),
      recipe_id: body.data?.recipe_id,
      key: body.data?.key,
    };
    // Map event types to internal format
    switch (body.event) {
      case 'OPEN_RECIPE':
        req.body.ui_event.type = 'open_recipe';
        break;
      case 'SHOW_STEPS':
        req.body.ui_event.type = 'show_steps';
        break;
      case 'SHOW_INGREDIENTS':
        req.body.ui_event.type = 'show_ingredients';
        break;
      case 'SHOW_NUTRITION':
        req.body.ui_event.type = 'show_nutrition';
        break;
      case 'TAP_QUICK_REPLY':
        req.body.ui_event.type = 'tap_quick_reply';
        // If quick reply has a key, use it as the message
        if (body.data?.key) {
          req.body.message = body.data.key;
        }
        break;
      case 'OPEN_TOP_RESULT':
        req.body.ui_event.type = 'open_recipe';
        break;
      case 'ADD_MISSING_TO_SHOPPING':
        req.body.ui_event.type = 'add_missing_to_shopping';
        break;
    }
    next();
    return;
  }

  // Handle legacy contract: { message: string }
  if (isLegacyInput(body)) {
    if (!body.message || body.message.trim().length === 0) {
      res.status(400).json({ success: false, error: 'Missing message' });
      return;
    }
    if (body.message.length > MAX_MESSAGE_CHARS) {
      res.status(400).json({ success: false, error: `Message too long (max ${MAX_MESSAGE_CHARS} chars)` });
      return;
    }
    req.body.message = body.message.trim();
    req.body.language = normalizeLocale(body.language || body.lang);
    next();
    return;
  }

  // Invalid request format
  res.status(400).json({ 
    success: false, 
    error: 'Invalid request format. Expected: { type: "text", text: string, locale: string } or { type: "ui_event", event: string, locale: string } or { message: string }' 
  });
}

/**
 * S19 topic chats. `topic` narrows the system context and the deterministic
 * actions the pipeline may take; an unknown value is dropped so the request
 * behaves exactly like today's main chat. Health data stays on the phone:
 * any activity an older app still sends (`activity`, `steps_rounded`,
 * `active_kcal_rounded`) is dropped here, on every topic, before the
 * controller reads the body.
 */
export function chatTopicScope(req: Request, _res: Response, next: NextFunction): void {
  const body = req.body as Record<string, unknown>;
  delete body.activity;
  delete body.steps_rounded;
  delete body.active_kcal_rounded;
  if (!isChatTopic(body.topic)) delete body.topic;
  next();
}

// ============================================================================
// ROUTES
// ============================================================================

// POST /api/holo-chat/respond - Main chat endpoint
// Processes user message and returns structured JSON response
// Supports both new contract (type: text/ui_event) and legacy (message)
// Entitlement gating happens inside holoChatController.respond — it routes
// free users to the v1 deterministic pipeline and premium users to GPT, and
// spends the premium monthly allowance only on the branch that reaches a model.
// Do NOT add requireFeature here; that would block free chat entirely.
//
// `chatRateLimit` is the burst guard in front of all of that: per minute, hour
// and day, keyed by user and falling back to IP, so an unauthenticated flood
// cannot walk through the endpoint before the plan is even known. It is what
// /api/chat has always had, and this endpoint — the one the app actually talks
// to — had nothing.
// There is deliberately no `requireAiConsent` here either, for the same reason:
// the free branch of that split is the deterministic pipeline, which calls no
// model and sends nothing anywhere, so a route-level gate would take chat away
// from a user who declined AI without there being any AI to decline. Consent is
// checked inside the controller, on the premium branch only — the one that
// reaches GPT — which is where /api/chat now checks it too (behind
// `deterministicChatGate`).
//
// `moderationGuard` then `topicScopeGuard`, the order /api/chat uses, but both
// behind `validateChatRequest` rather than ahead of it: `moderationGuard` reads
// `req.body.message` and nothing else, and `message` is what validation
// *produces* — the app's `{ type: "text", text }` and the UI-event shape both
// arrive without it. Ahead of validation the guard would find an empty string
// and wave every one of those through, which looks identical to a guard that is
// working. Do not move these two up to match /api/chat line for line.
router.post(
  "/respond",
  requireFeatureFlag('ai_chat'),
  chatRateLimit,
  validateChatRequest,
  moderationGuard,
  topicScopeGuard({ enableFallbackLLM: false }),
  chatTopicScope,
  holoChatController.respond
);

// GET /api/holo-chat/debug - Debug endpoint (admin-only)
router.get("/debug", authMiddleware, adminMiddleware, holoChatController.debug);

// POST /api/holo-chat/clear-cache - Clear basic chat cache (admin-only)
router.post("/clear-cache", authMiddleware, adminMiddleware, holoChatController.clearCache);

// GET /api/holo-chat/history - Tail of the active conversation, oldest first
// Mounted with optionalAuth like the rest of this router: guests get an empty
// transcript rather than a 401, because their chat never left the device.
router.get("/history", holoChatController.history);

// DELETE /api/holo-chat/history - Erase the stored transcript
// "Clear chat" has to reach the server: the transcript outlives the screen, so
// clearing only the local copy lets the next restore bring it all back.
router.delete("/history", holoChatController.clearHistory);

// The chat history screen. The chat itself opens empty and past conversations
// are reached from here, so these three are what the screen needs: the list,
// one transcript, and removing a single row.
router.get("/conversations", holoChatController.conversations);
router.get("/conversations/:id/messages", holoChatController.conversationMessages);
router.delete("/conversations/:id", holoChatController.deleteConversation);

// GET /api/holo-chat/context - Get context snapshot
// Returns complete user context (inventory, shopping, profile)
router.get("/context", holoChatController.context);

// POST /api/holo-chat/plan-swap - Replace one meal of a plan already on screen
// Premium is checked inside the controller, as it is for the plan itself, and
// a swap that writes a new meal is charged to the same monthly counter as the
// plan. Rate limited too: a swap can reach the model, so tapping the button
// repeatedly is the same burst risk as sending messages.
router.post("/plan-swap", requireFeatureFlag('ai_chat'), requireAiConsent('chat.legacy'), chatRateLimit, holoChatController.planSwap);

// POST /api/holo-chat/message - Main message endpoint (new v1)
// Returns context snapshot + response (currently HELP only)
// No consent gate: this endpoint reads the user's own fridge and answers from
// the intent table. Nothing on it reaches a model, so nothing on it is the
// user's to permit.
router.post("/message", requireFeatureFlag('ai_chat'), chatRateLimit, holoChatController.message);

export default router;

