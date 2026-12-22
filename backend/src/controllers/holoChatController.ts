/**
 * Holo Chat Controller
 *
 * Resolves who is asking and what they attached, then hands the question to the
 * service that owns that conversation and sends back what it returns. Which
 * route a request takes is decided by the context on the request, not by the
 * plan: an attached recipe goes to holoRecipeChatService, an attached shopping
 * list to holoShoppingChatService, and everything else — a question about the
 * user's own fridge, on any plan — to holoMainChatService.
 *
 * What stays here is the HTTP contract: auth and plan resolution, language
 * resolution, status codes and error envelopes. How an answer is produced is
 * deliberately not this file's business.
 */

import type { Response } from "express";
import crypto from "crypto";
import { logger } from "../utils/logger.js";
import { detectPlanAsk } from "../plans/planIntent.js";
import { planReply } from "../plans/planReply.js";
import { supabase as planSupabase } from "../config/supabase.js";
import type { AuthRequest } from "../middlewares/authMiddleware.js";
import { buildFridgeSnapshot, getUserProfile } from "../services/fridgeSnapshotService.js";
import { routeIntent, type IntentMatch, clearCache as clearIntentRouterCache } from "../services/holoChatIntentRouter.js";
import { executeAction } from "../services/holoChatActionExecutor.js";
import { buildResponse } from "../services/holoChatResponseBuilder.js";
import { resolveLanguage } from "./scanLang.js";
import { clearCache as clearBasicChatCache } from "../services/holoBasicChatService.js";
import {
  isPremiumUser,
  getUserPlan,
  canUseFeatureServer,
  incrementUsageServerBy,
  spendFeatureServer,
} from "../utils/userTier.js";
import { openForRequest } from "../utils/featureGift.js";
import { PREMIUM_CHAT_FEATURE_KEY, spendPremiumChatMessage } from "../utils/premiumChatAllowance.js";
import { hasAiConsent } from "../utils/aiConsent.js";
import { countTokensPerCall } from "../utils/aiUsageContext.js";
import { reserveWelcome, reserveWelcomeSlot, WELCOME_LIMITS } from "../utils/welcomeAllowance.js";
import { holdWelcome } from "../middlewares/entitlementMiddleware.js";

/** What a refused welcome recipe names, so the app opens the recipe upsell. */
const WELCOME_RECIPE_FEATURE_KEY = "recipes.ai_generate_from_products";
import { buildSwapMeal } from "../services/holoWeekPlanService.js";

const PLAN_SWAP_DAYS = new Set(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
const PLAN_SWAP_SLOTS = new Set(["breakfast", "lunch", "dinner"]);

/**
 * How far back to look for the plan a swap belongs to. A plan is swapped from
 * the card it arrived on, so it is within the last turn or two; the extra room
 * covers a few follow-up questions asked before the swap.
 */
const PLAN_SWAP_HISTORY_DEPTH = 20;

/**
 * Whether the meal at this slot was one the model wrote, according to the plan
 * we sent — not according to the client.
 *
 * The request used to carry a `personal` flag and be believed, which made a
 * paid model call something any caller could ask for by setting a boolean. The
 * stored transcript holds the plan verbatim, cards and all, so the honest
 * answer is already on the server.
 *
 * Unknown counts as "from the base": a swap that cannot be traced to a stored
 * plan gets the free path, never the paid one.
 */
async function storedMealWasGenerated(
  userId: string,
  day: string,
  slot: string,
): Promise<boolean> {
  try {
    const { messages } = await getRecentMessages(userId, PLAN_SWAP_HISTORY_DEPTH, null);

    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const message = messages[i];
      if (message.role !== "assistant") continue;

      const cards = (message.content as any)?.cards;
      if (!Array.isArray(cards)) continue;

      const plan = cards.find((card: any) => card?.type === "week_plan");
      if (!plan) continue;

      const meal = Array.isArray(plan.meals)
        ? plan.meals.find((m: any) => m?.day === day && m?.slot === slot)
        : null;
      return meal?.source === "generated";
    }
  } catch (error: any) {
    logger.warn(
      { userId, error: error?.message },
      "Could not read the stored plan for a swap - treating it as a base meal",
    );
  }

  return false;
}
import { buildContextSnapshot, type HoloChatContext } from "../services/holoChatContextService.js";
import {
  deleteChatHistory,
  deleteConversation,
  getEarlierTurns,
  getRecentMessages,
  getThreadMemory,
  isHoloChatScope,
  listConversations,
  persistChatTurn,
  HISTORY_PAGE_SIZE,
  type HoloChatScope,
} from "../services/holoChatHistoryService.js";
import {
  clampConversationTurns,
  type SanitizedTurn,
  MAIN_CHAT_TURN_LIMITS,
} from "../services/holoScopedContext.js";
import { createGuestFallbackResponse, createLimitReachedResponse, normalizeLangCode } from "../services/holoFallbackCopy.js";
import { aiCouldNotAnswer } from "../utils/paidCallGuard.js";
import { respondToRecipeChat } from "../services/holoRecipeChatService.js";
import { respondToShoppingChat } from "../services/holoShoppingChatService.js";
import { respondToPhotoChat } from "../services/holoPhotoChatService.js";
import { respondToMainChat } from "../services/holoMainChatService.js";
import { parseSuggestionKey } from "../services/holoSuggestionAnswers.js";
import type { PlanBuildMode } from "../types/holoChatSchemas.js";
import { isChatTopic } from "../config/multilingualPersonality.js";

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English", ua: "Ukrainian", uk: "Ukrainian", ru: "Russian",
  lt: "Lithuanian", pl: "Polish", de: "German", ro: "Romanian",
  it: "Italian", fr: "French", es: "Spanish", nl: "Dutch",
  pt: "Portuguese", da: "Danish", fi: "Finnish", sv: "Swedish",
};

/**
 * Store a scoped chat turn and report which conversation it landed in.
 *
 * The main pipeline does this itself because it has to thread the id through
 * several return points; the scoped chats answer in one place, so remembering
 * the turn belongs here next to the response.
 *
 * Guarded even though the service already swallows its own errors: a lost
 * transcript must never turn an answer the user was about to read into a 500.
 */
async function rememberScopedTurn(params: {
  userId: string;
  userMessage: string;
  data: unknown;
  conversationId: string | null;
  scope: HoloChatScope;
  scopeId: string | null;
}): Promise<string | null> {
  try {
    return await persistChatTurn({
      userId: params.userId,
      userMessage: params.userMessage,
      response: (params.data ?? {}) as Record<string, unknown>,
      conversationId: params.conversationId,
      scope: params.scope,
      scopeId: params.scopeId,
    });
  } catch (error: any) {
    logger.warn(
      { userId: params.userId, scope: params.scope, error: error?.message },
      "Could not remember scoped Holo chat turn"
    );
    return null;
  }
}

/**
 * The user sees Holo's limit sentence whatever failed; the log keeps the
 * difference. A limit or the AI service is expected, anything else is a bug.
 */
function logChatFailure(error: any, userId: string | undefined, what: string): void {
  if (aiCouldNotAnswer(error)) {
    logger.warn({ userId, err: error?.name, reason: error?.reason ?? error?.code }, what);
  } else {
    logger.error({ userId, err: error?.name, error: error?.message, stack: error?.stack }, what);
  }
}

export const holoChatController = {
  /**
   * Main endpoint: POST /api/holo-chat/respond
   * Processes user message and returns structured JSON response
   */
  respond: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    // For the limit reply in the catch below; set once they are known.
    let replyLanguage = "en";
    let replyPlan: string | undefined;

    try {
      const userId = req.user?.id;
      const hasAuthHeader = !!req.headers.authorization;

      // Log authentication status for debugging
      if (!userId) {
        logger.warn({
          hasAuthHeader,
          message: 'Holo chat request without authenticated user - treating as guest',
        }, 'Guest user detected in holo chat');
      } else {
        logger.debug({ userId }, 'Holo chat request from authenticated user');
      }
      
      const userMessage = String(req.body?.message ?? "").trim();
      // Exact products the user selected to build a recipe from (hologram flow).
      // When present, the recipe must be built around these specific products
      // and must not substitute them with other proteins/items from the fridge.
      const focusIngredients: string[] = Array.isArray(req.body?.focusIngredients)
        ? (req.body.focusIngredients as unknown[])
            .map((n) => String(n ?? "").trim())
            .filter((n) => n.length > 0)
        : [];
      // The language the client is currently showing, if it told us. It decides
      // what THIS response is written in and nothing more — it is deliberately
      // not written back to user_settings. The app is the only writer of that
      // column, and having the chat endpoint write it too meant whatever
      // language a request happened to carry became the user's stored
      // preference, which then drove the UI and their push notifications.
      const requestedLangRaw =
        (req.headers["x-app-lang"] as string | undefined) ||
        (req.body?.language as string | undefined) ||
        (req.body?.lang as string | undefined);
      const requestedLang = requestedLangRaw ? normalizeLangCode(requestedLangRaw) : null;

      const language = requestedLang || normalizeLangCode((await resolveLanguage(req)) || "en");
      replyLanguage = language;

      // Validate message
      if (!userMessage) {
        return res.status(400).json({
          success: false,
          error: "Missing message"
        });
      }

      // For guest users, return limited response
      if (!userId) {
        return res.json({
          success: true,
          data: createGuestFallbackResponse(language),
          meta: {
            processingTimeMs: Date.now() - startTime,
            isGuest: true
          }
        });
      }

      // Determine user plan (free/standard use DB-only pipeline; premium gets GPT)
      const userPlan = await openForRequest(userId, await getUserPlan(userId), 'chat.premium_holo');
      const isPremium = userPlan === 'premium';
      replyPlan = userPlan;

      // Whatever failed — a limit, the AI service or our own code — Holo says
      // its limit is used up and renews. The turn is not stored.
      const limitReply = (route: Record<string, boolean> = {}) =>
        res.json({
          success: true,
          data: createLimitReachedResponse(language),
          meta: { processingTimeMs: Date.now() - startTime, plan: userPlan, limitReached: true, ...route },
        });

      // Consent is checked here rather than as route middleware, because the
      // route serves both branches of that split and only one of them reaches a
      // model. Refusing the whole endpoint would have taken the deterministic
      // assistant away from a free user who declined AI, over a pipeline that
      // sends nothing anywhere.
      //
      // Ahead of `spendPremiumChatMessage` on purpose: a refused turn must not
      // cost the user a message from their monthly allowance.
      //
      // Premium is refused rather than demoted to the free pipeline. The client
      // turns this code into the consent screen, so the user is asked; silently
      // answering a paying user with the lesser pipeline would give them a worse
      // reply than the one they bought and no way to see why.
      if (isPremium && !(await hasAiConsent(userId))) {
        return res.status(403).json({
          success: false,
          code: 'AI_CONSENT_REQUIRED',
          featureKey: 'chat.legacy',
          message: 'Holo needs your permission to use AI features.',
        });
      }

      // Premium is the only plan whose chat reaches a model, so it is the only
      // one with a monthly allowance to spend. Spent here rather than as route
      // middleware because the same endpoint serves the free deterministic
      // pipeline, which must stay open — `requireFeature` on the route would
      // have turned free chat off entirely.
      //
      // The rule itself lives in utils/premiumChatAllowance.ts, shared with
      // /api/chat and /api/chat/stream: those two counted nothing, so the same
      // allowance was enforced here and ignored there.
      const chatRefusal = await spendPremiumChatMessage(userId, userPlan);
      if (chatRefusal) return res.status(429).json(chatRefusal);

      // Recipe-scoped chat (opened from the recipe detail view). The attached
      // recipe is the ONLY context: a single model call with a strict system
      // prompt — no intent routing, no fridge pipeline. The full plain-text
      // answer is returned in `message` (message_short is intentionally
      // omitted so the client shows the complete answer, not a 160-char teaser).
      //
      // The presence of recipeContext selects this route; the plan only decides
      // whether it succeeds. Folding the plan into the condition would let a
      // non-premium caller fall through to the free keyword pipeline and get an
      // unrelated fridge answer rendered inside the recipe-scoped UI — which is
      // what happens whenever the client's cached plan outruns the server's.
      // Which conversation to append to, for whichever route this request
      // takes. Absent — a chat opened fresh — the first turn creates one.
      const requestedConversationId =
        typeof req.body?.conversationId === "string" ? req.body.conversationId.trim() || null : null;

      // Working memory for the scoped chats: the panels resend the tail of
      // their own transcript, clamped to a fixed budget. The turns are also
      // stored now, but this is what the model reads — it is already in hand,
      // where a read would cost a round trip on every message.
      //
      // The main chat sends nothing of the kind, so a photo attached there used
      // to arrive with no memory at all: the stored transcript is read instead
      // whenever the client sent none and the conversation already exists.
      const clientTurns = clampConversationTurns(req.body?.conversationContext);

      // The client's Date.getTimezoneOffset(), so "today" in the profile is the
      // user's day. Bounded like the other routes that take it.
      const tzOffsetRaw = Number(req.body?.tzOffset);
      const tzOffsetMinutes = Number.isFinite(tzOffsetRaw) ? Math.max(-840, Math.min(840, tzOffsetRaw)) : 0;

      // Who is asking, for the scoped chats (the main pipeline reads it itself).
      // Best-effort: a scoped answer without the profile is still an answer.
      const readScopedProfile = async () => {
        try {
          return await getUserProfile(userId, { tzOffsetMinutes });
        } catch (profileError: any) {
          logger.warn({ userId, error: profileError?.message }, "Could not read the user profile for a scoped turn");
          return null;
        }
      };

      // How to build a requested meal plan, when the client is answering the
      // question the previous turn asked. Anything else is treated as unanswered,
      // so a malformed value asks again rather than picking a mode for the user.
      const requestedPlanMode =
        req.body?.planMode === "generated" || req.body?.planMode === "from_base"
          ? (req.body.planMode as PlanBuildMode)
          : null;

      // S19: topic chat. Already validated by `chatTopicScope`, which also
      // drops any activity the request carried: none reaches the prompt.
      const requestedTopic = isChatTopic(req.body?.topic) ? req.body.topic : undefined;

      // Which of the user's shopping lists the question is about. Accepting the
      // id the client has open is safe because the snapshot re-checks ownership
      // before reading it; absent an id it falls back to the newest list.
      const requestedShoppingListIdRaw =
        (req.body?.shoppingContext as { listId?: unknown } | undefined)?.listId ??
        req.body?.shoppingListId;
      const requestedShoppingListId =
        typeof requestedShoppingListIdRaw === "string" && requestedShoppingListIdRaw.trim()
          ? requestedShoppingListIdRaw.trim().slice(0, 64)
          : null;

      // Which chat this turn belongs to: a recipe panel, a list panel, a topic
      // or the main chat. Decides where the turn is stored and which earlier
      // conversations it may remember.
      const chatRecipeId = (req.body?.recipeContext as { recipeId?: unknown } | undefined)?.recipeId;
      const chatScope: { scope: HoloChatScope; scopeId: string | null } = req.body?.recipeContext?.recipe
        ? { scope: "recipe", scopeId: typeof chatRecipeId === "string" && chatRecipeId.trim() ? chatRecipeId.trim().slice(0, 64) : null }
        : req.body?.shoppingContext?.shoppingList
          ? { scope: "shopping", scopeId: requestedShoppingListId }
          : { scope: requestedTopic ? "topic" : "main", scopeId: requestedTopic ?? null };

      // What the scoped turn remembers: the panel's own transcript tail when it
      // sent one (already in hand), else the stored thread; and in front of
      // either, a recap of the user's earlier conversations in the same chat
      // from the last two weeks, so a panel opened fresh still knows what was
      // said about this recipe, list or topic yesterday. Best-effort: memory
      // that cannot be read never costs the answer.
      let resolvedTurns: SanitizedTurn[] | null = null;
      const resolveConversationTurns = async (): Promise<SanitizedTurn[]> => {
        if (resolvedTurns) return resolvedTurns;
        if (!userId) return (resolvedTurns = clientTurns);
        try {
          const memory = clientTurns.length > 0
            ? [
                ...(await getEarlierTurns(userId, { ...chatScope, excludeConversationId: requestedConversationId })),
                ...clientTurns,
              ]
            : await getThreadMemory(userId, {
                conversationId: requestedConversationId,
                ...chatScope,
                maxTurns: MAIN_CHAT_TURN_LIMITS.maxTurns,
              });
          resolvedTurns = clampConversationTurns(memory, MAIN_CHAT_TURN_LIMITS);
        } catch (memoryError: any) {
          logger.warn({ userId, error: memoryError?.message }, "Could not read Holo chat memory for a scoped turn");
          resolvedTurns = clientTurns;
        }
        return resolvedTurns;
      };

      // A photo attached from the composer. The picture decides the route: it
      // goes through the meal-photo pipeline (Premium, consent, quota — all
      // enforced inside, with the photo route's own refusals) and Holo answers
      // the question with the grounded items in hand. Stored in the chat the
      // user is in (recipe, list, topic or main), so each keeps its photo turns.
      const imagePath = typeof req.body?.imagePath === "string" ? req.body.imagePath.trim().slice(0, 200) : "";
      if (imagePath) {
        const photoScope = chatScope;
        try {
          const photoChat = await respondToPhotoChat({
            userId,
            imagePath,
            userMessage,
            language,
            languageName: LANGUAGE_NAMES[language] || "English",
            conversationTurns: await resolveConversationTurns(),
            userProfile: await readScopedProfile(),
          });
          if (photoChat.refusal) return res.status(photoChat.refusal.status).json(photoChat.refusal.body);

          const conversationId = await rememberScopedTurn({
            userId,
            userMessage,
            data: photoChat.data,
            conversationId: requestedConversationId,
            ...photoScope,
          });

          return res.json({
            success: true,
            data: photoChat.data,
            meta: {
              processingTimeMs: Date.now() - startTime,
              plan: userPlan,
              model: photoChat.model,
              photoScoped: true,
              conversationId,
            },
          });
        } catch (photoChatError: any) {
          logChatFailure(photoChatError, userId, "Photo chat could not answer");
          return limitReply({ photoScoped: true });
        }
      }

      // A training or meal plan (17 Nov 2026): straight from Holo's plan
      // library (Legram exercises, Holo recipes), Premium, no model call.
      const planAsk = isPremium && !req.body?.recipeContext?.recipe ? detectPlanAsk(userMessage) : null;
      if (planAsk) {
        try {
          const data = await planReply(planAsk, language, async () => {
            // The served library (recipes_core), so every meal opens on the recipe page.
            // Read in pages of 1000: the API caps one request at 1000 rows (25 Nov 2026: only 729 fitted).
            const all: any[] = [];
            for (let from = 0; from < 6000; from += 1000) {
              const { data: rows, error } = await planSupabase
                .from("recipes_core")
                .select("id, title, meal_type, calories, protein, image_url, diet_type, tags, ingredients")
                .or("core_exclude.is.null,core_exclude.eq.false")
                .gte("calories", 50)
                .lte("calories", 2000)
                .lte("protein", 100)
                .gte("prep_time_minutes", 1)
                .order("id")
                .range(from, from + 999);
              if (error) throw error;
              all.push(...(rows ?? []));
              if (!rows || rows.length < 1000) break;
            }
            return all;
          }, async (ids) => {
            // Titles in the reader's language (25 Nov 2026: the week showed English titles in Ukrainian).
            const code = language === "ua" ? "uk" : language;
            const { data: tr } = await planSupabase.from("recipes_core_translations").select("recipe_id, title").eq("language_code", code).in("recipe_id", ids);
            return new Map((tr ?? []).filter((r: any) => r.title).map((r: any) => [r.recipe_id as string, r.title as string]));
          });
          const conversationId = await rememberScopedTurn({ userId, userMessage, data, conversationId: requestedConversationId, ...chatScope });
          return res.json({ success: true, data, meta: { processingTimeMs: Date.now() - startTime, plan: userPlan, model: "plan-library", conversationId } });
        } catch (planError: any) {
          logger.warn({ err: planError?.message, userId }, "Plan library answer failed; falling back to chat");
        }
      }

      // A chat message routes and then answers; each of those calls gets the
      // per-call limit. The photo branch above stays one action.
      countTokensPerCall();

      const recipeContext = req.body?.recipeContext as
        | { recipe?: Record<string, unknown>; offTopicMessage?: string; recipeId?: unknown }
        | undefined;
      if (recipeContext?.recipe && typeof recipeContext.recipe === "object") {
        if (!isPremium) {
          logger.info({ userId, plan: userPlan }, "Recipe-scoped chat blocked for non-premium plan");
          return res.status(403).json({
            success: false,
            error: "recipe_chat_premium_only",
            code: "PREMIUM_REQUIRED",
            upgradeRequired: true,
          });
        }
        try {
          const langName = LANGUAGE_NAMES[language] || "English";
          const recipeChat = await respondToRecipeChat({
            userId,
            userMessage,
            language,
            languageName: langName,
            recipe: recipeContext.recipe,
            offTopicMessage: recipeContext.offTopicMessage,
            conversationTurns: await resolveConversationTurns(),
            userProfile: await readScopedProfile(),
          });

          // The recipe this chat is about. Without an id the turn is still
          // stored, as an unattached recipe conversation — losing the
          // transcript would be worse than a row no list can reach.
          const recipeScopeId =
            typeof recipeContext.recipeId === "string" && recipeContext.recipeId.trim()
              ? recipeContext.recipeId.trim().slice(0, 64)
              : null;

          const conversationId = await rememberScopedTurn({
            userId,
            userMessage,
            data: recipeChat.data,
            conversationId: requestedConversationId,
            scope: "recipe",
            scopeId: recipeScopeId,
          });

          return res.json({
            success: true,
            data: recipeChat.data,
            meta: {
              processingTimeMs: Date.now() - startTime,
              plan: userPlan,
              model: recipeChat.model,
              recipeScoped: true,
              conversationId,
            },
          });
        } catch (recipeChatError: any) {
          logChatFailure(recipeChatError, userId, "Recipe chat could not answer");
          return limitReply({ recipeScoped: true });
        }
      }

      // Shopping-list-scoped chat (opened from the Shopping List page via the
      // "Holo Suggestions" entry point). The current shopping list, fridge
      // inventory and budget settings are the ONLY context: a single model call
      // with a strict system prompt — no intent routing, no fridge pipeline.
      // Holo may propose a new/modified list, but the proposal is returned as
      // structured data (`shoppingProposal`) that the client renders with an
      // explicit confirm button — the assistant never applies changes itself.
      const shoppingContext = req.body?.shoppingContext as
        | {
            shoppingList?: Array<Record<string, unknown>>;
            budget?: number | null;
            currency?: string;
            offTopicMessage?: string;
            /** Items of the most recent proposal, so follow-ups about it can be answered. */
            lastProposal?: Array<Record<string, unknown>>;
          }
        | undefined;
      // As with recipeContext: presence selects the route, the plan decides
      // whether it succeeds.
      if (shoppingContext && Array.isArray(shoppingContext.shoppingList)) {
        if (!isPremium) {
          logger.info({ userId, plan: userPlan }, "Shopping-scoped chat blocked for non-premium plan");
          return res.status(403).json({
            success: false,
            error: "shopping_chat_premium_only",
            code: "PREMIUM_REQUIRED",
            upgradeRequired: true,
          });
        }
        try {
          const langName = LANGUAGE_NAMES[language] || "English";
          const shoppingChat = await respondToShoppingChat({
            userId,
            userMessage,
            language,
            languageName: langName,
            shoppingList: shoppingContext.shoppingList,
            budget: shoppingContext.budget,
            currency: shoppingContext.currency,
            offTopicMessage: shoppingContext.offTopicMessage,
            lastProposal: shoppingContext.lastProposal,
            conversationTurns: await resolveConversationTurns(),
            shoppingListId: requestedShoppingListId,
            userProfile: await readScopedProfile(),
          });

          const conversationId = await rememberScopedTurn({
            userId,
            userMessage,
            data: shoppingChat.data,
            conversationId: requestedConversationId,
            scope: "shopping",
            scopeId: requestedShoppingListId,
          });

          return res.json({
            success: true,
            data: shoppingChat.data,
            meta: {
              processingTimeMs: Date.now() - startTime,
              plan: userPlan,
              model: shoppingChat.model,
              shoppingScoped: true,
              conversationId,
            },
          });
        } catch (shoppingChatError: any) {
          logChatFailure(shoppingChatError, userId, "Shopping chat could not answer");
          return limitReply({ shoppingScoped: true });
        }
      }

      // Extract UI event and context from request body
      const uiEvent = req.body?.ui_event as { type: 'open_recipe' | 'show_steps'; recipe_id?: string } | undefined;
      const context = req.body?.context as Record<string, unknown> | undefined;

      const requestId = crypto.randomUUID();
      const clientMessageId = req.body?.clientMessageId || crypto.randomUUID();

      // The welcome recipe (utils/welcomeAllowance.ts): a Free or Standard user's
      // one recipe from the products they picked, answered by the premium
      // pipeline. Asked for explicitly, so no ordinary free message ever spends
      // it, and refused with the same consent and plan answers Premium gets.
      let welcomeRecipe = false;
      if (!isPremium && req.body?.welcome === "recipe" && focusIngredients.length > 0) {
        if (!(await hasAiConsent(userId))) {
          return res.status(403).json({
            success: false,
            code: 'AI_CONSENT_REQUIRED',
            featureKey: WELCOME_RECIPE_FEATURE_KEY,
            message: 'Holo needs your permission to use AI features.',
          });
        }
        if (!(await reserveWelcome(userId, userPlan, "recipe"))) {
          return res.status(403).json({
            success: false,
            error: 'feature_locked',
            featureKey: WELCOME_RECIPE_FEATURE_KEY,
            requiredPlan: 'premium',
            message: 'This feature requires the premium plan.',
          });
        }
        holdWelcome(req, res, userId, "recipe");
        welcomeRecipe = true;
      }

      // The welcome chat: three messages a new Free account may send to the
      // premium pipeline, once. Asked for explicitly like the recipe, and
      // refused with the same consent and plan answers Premium chat gets.
      let welcomeChatSlot: number | null = null;
      if (!isPremium && !welcomeRecipe && req.body?.welcome === "chat") {
        if (!(await hasAiConsent(userId))) {
          return res.status(403).json({
            success: false,
            code: 'AI_CONSENT_REQUIRED',
            featureKey: PREMIUM_CHAT_FEATURE_KEY,
            message: 'Holo needs your permission to use AI features.',
          });
        }
        welcomeChatSlot = await reserveWelcomeSlot(userId, userPlan, "chat");
        if (welcomeChatSlot === null) {
          return res.status(403).json({
            success: false,
            error: 'feature_locked',
            featureKey: PREMIUM_CHAT_FEATURE_KEY,
            requiredPlan: 'premium',
            message: 'This feature requires the premium plan.',
          });
        }
        holdWelcome(req, res, userId, "chat");
      }

      // No scoped context: the question is about the user's own fridge, so it
      // goes to the main pipeline. Which plan the caller is on decides how the
      // answer is produced, not which route it takes, so the branch lives with
      // the pipeline rather than here.
      let mainChat: Awaited<ReturnType<typeof respondToMainChat>>;
      try {
        mainChat = await respondToMainChat({
          userId,
          userMessage,
          language,
          languageName: LANGUAGE_NAMES[language] || "English",
          userPlan,
          isPremium: isPremium || welcomeRecipe || welcomeChatSlot !== null,
          focusIngredients,
          clientMessageId,
          requestId,
          shoppingListId: requestedShoppingListId,
          conversationId: requestedConversationId,
          planMode: requestedPlanMode,
          topic: requestedTopic,
          suggestion: parseSuggestionKey(req.body?.suggestion),
          tzOffsetMinutes,
          startTime,
        });
      } catch (mainChatError: any) {
        logChatFailure(mainChatError, userId, "Main chat could not answer");
        return limitReply();
      }

      // A spent allowance with nothing left to downgrade to. The pipeline
      // answers everything it can with a 200 and copy that explains itself, so
      // this is the one path that refuses, and it says so with the status the
      // app already reads as a limit.
      if (mainChat.refusal) {
        return res.status(mainChat.refusal.status).json(mainChat.refusal.body);
      }

      // Spent only when a recipe came back; any other answer gives it back.
      if (welcomeRecipe && (mainChat.data as any)?.cards?.[0]?.type === "recipe") {
        await req.recordUsage?.();
      }

      // A welcome message is spent by an answer; Holo's limit or apology gives it back.
      let meta = mainChat.meta;
      if (welcomeChatSlot !== null && !mainChat.meta?.limitReached && !mainChat.meta?.fallback) {
        await req.recordUsage?.();
        meta = { ...mainChat.meta, welcomeChatLeft: WELCOME_LIMITS.chat - welcomeChatSlot };
      }

      return res.json({
        success: true,
        data: mainChat.data,
        meta,
      });

    } catch (error: any) {
      logChatFailure(error, req.user?.id, "Holo chat failed");
      if (res.headersSent) return;
      return res.json({
        success: true,
        data: createLimitReachedResponse(replyLanguage),
        meta: { processingTimeMs: Date.now() - startTime, plan: replyPlan, limitReached: true },
      });
    }
  },

  /**
   * Debug endpoint: GET /api/holo-chat/debug
   * Returns current inventory snapshot for debugging
   */
  debug: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized"
        });
      }

      const fridgeSnapshot = await buildFridgeSnapshot(userId);
      const userProfile = await getUserProfile(userId);

      return res.json({
        success: true,
        data: {
          fridgeSnapshot,
          userProfile,
          itemCount: fridgeSnapshot.items.length,
          expiringCount: fridgeSnapshot.summary.expiring_soon.length,
          lowStockCount: fridgeSnapshot.summary.low_stock.length
        }
      });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        error: error?.message ?? "Server error"
      });
    }
  },

  /**
   * Clear free chat cache - useful after seeding or for debugging
   * POST /api/holo-chat/clear-cache
   * Clears both old basic chat cache and new intent router cache
   */
  clearCache: async (_req: AuthRequest, res: Response) => {
    try {
      // Clear old basic chat cache (if still exists)
      clearBasicChatCache();
      // Clear new intent router cache
      clearIntentRouterCache();
      return res.json({ success: true, message: 'Free chat cache cleared' });
    } catch (error: unknown) {
      console.error('[HoloChat] Error clearing cache:', error);
      return res.status(500).json({ success: false, error: 'Failed to clear cache' });
    }
  },

  /**
   * History endpoint: GET /api/holo-chat/history
   *
   * The tail of the user's active conversation, oldest first. Assistant turns
   * come back as the response envelope they were rendered from, so the restored
   * screen shows the same cards it did live. Guests get an empty transcript:
   * their chat only ever existed on the device.
   */
  history: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.json({ success: true, data: { conversationId: null, messages: [] } });
      }

      const requestedLimit = Number(req.query.limit);
      const limit =
        Number.isFinite(requestedLimit) && requestedLimit > 0 ? requestedLimit : HISTORY_PAGE_SIZE;

      const { conversationId, messages } = await getRecentMessages(userId, limit);

      return res.json({ success: true, data: { conversationId, messages } });
    } catch (error: any) {
      logger.error({ error: error?.message }, 'Error fetching Holo chat history');
      return res.status(500).json({ success: false, error: error?.message ?? 'Server error' });
    }
  },

  /**
   * Clear-history endpoint: DELETE /api/holo-chat/history
   *
   * Reports failure rather than assuming it worked: the client tells the user
   * their history is gone, and it may only say so if the rows are actually
   * gone. A guest has nothing stored, so clearing is already true for them.
   */
  clearHistory: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.json({ success: true });
      }

      const cleared = await deleteChatHistory(userId);
      if (!cleared) {
        return res.status(500).json({ success: false, error: 'clear_history_failed' });
      }

      return res.json({ success: true });
    } catch (error: any) {
      logger.error({ error: error?.message }, 'Error clearing Holo chat history');
      return res.status(500).json({ success: false, error: error?.message ?? 'Server error' });
    }
  },

  /**
   * Conversation list: GET /api/holo-chat/conversations?scope=&scopeId=&includeTopics=
   *
   * Names and dates for one history list, newest first. `scope` picks which
   * chat is asking and `scopeId` which recipe, shopping list or topic it is
   * open on; the default is the main chat, so the parameterless call still
   * means what it used to. `includeTopics=1` on the main list adds the topic
   * chats, each row naming its topic, for the grouped history screen. Guests
   * get an empty list — their chat only ever existed on the device.
   */
  conversations: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.json({ success: true, data: { conversations: [] } });
      }

      const requestedScope = req.query.scope;
      const scope: HoloChatScope = isHoloChatScope(requestedScope) ? requestedScope : 'main';
      const scopeId =
        typeof req.query.scopeId === 'string' ? req.query.scopeId.trim().slice(0, 64) || null : null;

      const includeTopics = req.query.includeTopics === '1' || req.query.includeTopics === 'true';

      const conversations = await listConversations(userId, { scope, scopeId, includeTopics });
      return res.json({ success: true, data: { conversations } });
    } catch (error: any) {
      logger.error({ error: error?.message }, 'Error listing Holo chat conversations');
      return res.status(500).json({ success: false, error: error?.message ?? 'Server error' });
    }
  },

  /**
   * Transcript of one conversation: GET /api/holo-chat/conversations/:id/messages
   *
   * Assistant turns come back as the response envelope they were rendered from,
   * so an opened conversation shows the same cards it did live.
   */
  conversationMessages: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.json({ success: true, data: { conversationId: null, messages: [] } });
      }

      const conversationId = String(req.params.id ?? '').trim();
      if (!conversationId) {
        return res.status(400).json({ success: false, error: 'Missing conversation id' });
      }

      const requestedLimit = Number(req.query.limit);
      const limit =
        Number.isFinite(requestedLimit) && requestedLimit > 0 ? requestedLimit : HISTORY_PAGE_SIZE;

      const result = await getRecentMessages(userId, limit, conversationId);
      // An id that resolves to nothing is either gone or someone else's; the
      // client is told the same thing either way.
      if (!result.conversationId) {
        return res.status(404).json({ success: false, error: 'conversation_not_found' });
      }

      return res.json({ success: true, data: result });
    } catch (error: any) {
      logger.error({ error: error?.message }, 'Error fetching Holo chat conversation');
      return res.status(500).json({ success: false, error: error?.message ?? 'Server error' });
    }
  },

  /**
   * Delete one conversation: DELETE /api/holo-chat/conversations/:id
   *
   * A row the user swiped away has to be gone before the screen says it is —
   * the list is re-read from the server, so a failed delete would put it back.
   * An already-missing conversation reports success: the end state the user
   * asked for is the state they are in.
   */
  deleteConversation: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.json({ success: true });
      }

      const conversationId = String(req.params.id ?? '').trim();
      if (!conversationId) {
        return res.status(400).json({ success: false, error: 'Missing conversation id' });
      }

      const result = await deleteConversation(userId, conversationId);
      if (result === 'failed') {
        return res.status(500).json({ success: false, error: 'delete_conversation_failed' });
      }

      return res.json({ success: true });
    } catch (error: any) {
      logger.error({ error: error?.message }, 'Error deleting Holo chat conversation');
      return res.status(500).json({ success: false, error: error?.message ?? 'Server error' });
    }
  },

  /**
   * Context endpoint: GET /api/holo-chat/context
   * Returns the complete context snapshot for the user
   */
  context: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized"
        });
      }

      const requestedLang = req.query.locale as string || req.headers["x-app-lang"] as string;
      const locale = requestedLang ? normalizeLangCode(requestedLang) : 'en';
      const shoppingListId = typeof req.query.shoppingListId === "string" ? req.query.shoppingListId : null;

      const context = await buildContextSnapshot(userId, locale, { shoppingListId });

      return res.json({
        success: true,
        data: context
      });
    } catch (error: any) {
      logger.error({ error: error?.message, stack: error?.stack }, 'Error fetching context snapshot');
      return res.status(500).json({
        success: false,
        error: error?.message ?? "Server error"
      });
    }
  },

  /**
   * Plan swap endpoint: POST /api/holo-chat/plan-swap
   *
   * Replaces one meal of a plan the user is looking at, rather than rebuilding
   * the plan around it. Premium only, like the plan itself. A slot with nothing
   * suitable left answers with meal: null and a 200 — that is an outcome, not a
   * failure, and the card says so in place.
   */
  planSwap: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      if (!(await isPremiumUser(userId)) && (await openForRequest(userId, 'free', 'mealplan.personal_request')) !== 'premium') {
        return res.status(403).json({ success: false, error: "Premium required" });
      }

      const body = req.body ?? {};
      const day = String(body.day ?? "");
      const slot = String(body.slot ?? "");
      if (!PLAN_SWAP_DAYS.has(day) || !PLAN_SWAP_SLOTS.has(slot)) {
        return res.status(400).json({ success: false, error: "Invalid day or slot" });
      }

      const requestedLang = (body.locale as string) || (req.headers["x-app-lang"] as string);
      const language = requestedLang ? normalizeLangCode(requestedLang) : "en";

      const kcalValue = Number(body.kcal);
      const kcal = Number.isFinite(kcalValue) && kcalValue > 0 ? Math.round(kcalValue) : null;

      const asStrings = (value: unknown): string[] =>
        Array.isArray(value)
          ? value.map((v) => String(v ?? "").trim()).filter((v) => v.length > 0).slice(0, 60)
          : [];

      // `body.personal` is ignored: a swap replaces the meal that is there, and
      // what that meal was is on the server. A replacement is written only when
      // the meal it replaces was written, and only while the user still has plan
      // allowance left, so a plan cannot be rebuilt one swap at a time for free.
      //
      // Read against `personal_request` — the same allowance the plan itself
      // spends — and not charged: a swap is a touch-up of a plan already paid
      // for, not a new plan. Once those are spent, swaps stop being written and
      // fall back to the base, exactly as a fresh plan would. It cannot be
      // `personal_generate`: that counter is uncapped telemetry now, so asking
      // it would always say yes and swaps would generate without end.
      const [fridgeSnapshot, userProfile, wasGenerated, generateCheck] = await Promise.all([
        buildFridgeSnapshot(userId),
        getUserProfile(userId),
        storedMealWasGenerated(userId, day, slot),
        canUseFeatureServer(userId, "mealplan.personal_request"),
      ]);

      const meal = await buildSwapMeal({
        userId,
        language,
        languageName: LANGUAGE_NAMES[language] || "English",
        day: day as any,
        slot: slot as any,
        kcal,
        personal: wasGenerated,
        allowGeneration: generateCheck.allowed,
        excludeTitles: asStrings(body.excludeTitles),
        excludeRecipeIds: asStrings(body.excludeRecipeIds),
        fridgeSnapshot,
        userProfile,
      });

      if (meal?.source === "generated") {
        await incrementUsageServerBy(userId, "mealplan.personal_generate", 1, "monthly");
      }

      return res.json({ success: true, data: { meal: meal ?? null } });
    } catch (error: any) {
      logger.error({ error: error?.message, stack: error?.stack }, "Plan swap failed");
      return res.status(500).json({ success: false, error: error?.message ?? "Server error" });
    }
  },

  /**
   * Message endpoint: POST /api/holo-chat/message
   * Main chat endpoint - returns context snapshot + HELP response for now
   * This is step 2 of the implementation: returns snapshot-only + HELP
   */
  message: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    const requestId = crypto.randomUUID();

    try {
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized"
        });
      }

      const text = String(req.body?.text || req.body?.message || "").trim();
      const requestedLang = req.body?.locale || req.body?.language || req.body?.lang || req.headers["x-app-lang"] as string;
      const locale = requestedLang ? normalizeLangCode(requestedLang) : 'en';
      const clientMessageId = req.body?.clientMessageId || crypto.randomUUID();
      const timezone = req.body?.timezone || 'UTC';
      const shoppingListId =
        typeof req.body?.shoppingListId === "string" ? req.body.shoppingListId.trim().slice(0, 64) : null;

      // Check if this is a quick reply (starts with __qr=)
      const isQuickReply = text.startsWith('__qr=');
      const quickReplyIntent = isQuickReply ? text.substring(5) : null;

      // Build context snapshot (fresh from DB)
      let context: HoloChatContext;
      try {
        context = await buildContextSnapshot(userId, locale, { shoppingListId });
      } catch (contextError: any) {
        // Safe fallback: return error message with helpful quick replies
        logger.error({ userId, error: contextError?.message }, 'Error building context snapshot');
        return res.json({
          success: true,
          response: {
            schemaVersion: 1,
            messages: [
              {
                type: 'text',
                text: "I can't sync right now. Want to see cached counts or open Shopping List?"
              },
              {
                type: 'quickReplies',
                items: [
                  { id: "SHOW_CACHED_COUNTS", label: "Show cached" },
                  { id: "OPEN_SHOPPING_LIST", label: "Open Shopping List" }
                ]
              }
            ],
            uiEvents: []
          },
          serverStatePatch: {},
          meta: {
            requestId,
            processingTimeMs: Date.now() - startTime,
            error: 'context_fetch_failed'
          }
        });
      }

      // ============================================================================
      // STEP 2: Route intent (quick reply bypass or normal routing)
      // ============================================================================
      let intentMatch: IntentMatch;

      if (isQuickReply && quickReplyIntent) {
        // Quick reply: route directly to intent (bypasses NLP)
        intentMatch = {
          intentKey: quickReplyIntent,
          score: 100, // Perfect match for quick replies
          slots: {},
        };
        logger.info({ requestId, userId, quickReplyIntent }, 'Quick reply detected, bypassing NLP');
      } else {
        // Normal message: use deterministic intent router
        intentMatch = await routeIntent(text, locale, context);
        logger.info({ requestId, userId, intent: intentMatch.intentKey, score: intentMatch.score }, 'Intent routed');
      }

      const intentKey = intentMatch.intentKey;
      const slots = intentMatch.slots;

      // ============================================================================
      // STEP 3: Execute action (if needed) - idempotent + atomic RPC underneath
      // ============================================================================
      const actionResult = await executeAction(intentKey, context, slots, clientMessageId);
      const actionTypes: string[] = [];
      if (actionResult.inventoryUpdated) actionTypes.push('inventory');
      if (actionResult.shoppingListUpdated) actionTypes.push('shopping');

      if (actionResult.error) {
        logger.warn({ requestId, userId, intentKey, error: actionResult.error }, 'Action execution had error');
      }

      // ============================================================================
      // STEP 4: Rebuild context if mutation occurred (always safe)
      // ============================================================================
      let freshContext = context;
      if (actionResult.updatedContext) {
        // Action handler already returned updated context
        freshContext = actionResult.updatedContext;
      } else if (actionResult.inventoryUpdated || actionResult.shoppingListUpdated) {
        // Rebuild context to get fresh counts after mutation
        try {
          freshContext = await buildContextSnapshot(userId, locale, { shoppingListId });
          logger.info({ requestId, userId }, 'Context rebuilt after mutation');
        } catch (rebuildError: any) {
          logger.warn({ userId, error: rebuildError?.message, requestId }, 'Error rebuilding context after action, using original');
          // Continue with original context (better than failing)
        }
      }

      // ============================================================================
      // STEP 5: Build response (text + cards + quick replies with IDs)
      // ============================================================================
      const response = await buildResponse(
        intentKey,
        locale,
        freshContext,
        slots,
        {
          inventoryUpdated: actionResult.inventoryUpdated,
          shoppingListUpdated: actionResult.shoppingListUpdated,
        }
      );

      // ============================================================================
      // STEP 6: Attach server state patch (store refresh hints + counts)
      // ============================================================================
      response.serverStatePatch = {
        inventoryUpdated: actionResult.inventoryUpdated,
        shoppingListUpdated: actionResult.shoppingListUpdated,
        counts: {
          fridge: freshContext.inventory.counts.fridge,
          freezer: freshContext.inventory.counts.freezer,
          pantry: freshContext.inventory.counts.pantry,
          longTerm: freshContext.inventory.counts.longTerm,
          total: freshContext.inventory.counts.total,
        },
      };

      const duration = Date.now() - startTime;

      // ============================================================================
      // STEP 7: Observability logging
      // ============================================================================
      logger.info({
        requestId,
        userId,
        intent: intentKey,
        actionTypes,
        durationMs: duration,
        errorCode: actionResult.error ? 'action_failed' : null,
      }, 'Chat message processed');

      // ============================================================================
      // Return response
      // ============================================================================
      return res.json({
        success: true,
        response,
        meta: {
          requestId,
          processingTimeMs: duration,
          intent: intentKey,
          actionTypes,
        },
      });

    } catch (error: any) {
      // ============================================================================
      // Error handling with safe fallback (never blank screen)
      // ============================================================================
      const duration = Date.now() - startTime;

      logger.error({
        requestId,
        userId: req.user?.id,
        error: error?.message,
        stack: error?.stack,
        durationMs: duration,
      }, 'Error in Holo Chat message endpoint');

      // Safe fallback response (never blank)
      return res.json({
        success: true,
        response: {
          schemaVersion: 1,
          messages: [
            {
              type: 'text',
              text: "I can't sync right now. Want to open Shopping List?"
            },
            {
              type: 'quickReplies',
              items: [
                { id: 'SHOPPING_LIST_SUMMARY', label: 'Open Shopping List' },
                { id: 'HELP', label: 'What can you do?' },
              ],
            },
          ],
          uiEvents: [],
        },
        serverStatePatch: {},
        meta: {
          requestId,
          processingTimeMs: duration,
          error: 'message_endpoint_error',
        },
      });
    }
  }
};

/**
 * Get HELP message based on locale and context
 */
function getHelpMessage(locale: string, context: HoloChatContext): Array<{ type: 'text' | 'quickReplies', text?: string, items?: Array<{ id: string, label: string }> }> {
  const messages: Array<{ type: 'text' | 'quickReplies', text?: string, items?: Array<{ id: string, label: string }> }> = [];

  const helpTexts: Record<string, string> = {
    en: "Hi! I'm Holo. I can help you manage your kitchen. What would you like to do?",
    uk: "Привіт! Я Holo. Я можу допомогти вам керувати вашою кухнею. Що ви хочете зробити?",
    ua: "Привіт! Я Holo. Я можу допомогти вам керувати вашою кухнею. Що ви хочете зробити?",
    ru: "Привет! Я Holo. Я могу помочь вам управлять вашей кухней. Что вы хотите сделать?",
    lt: "Sveiki! Aš esu Holo. Galiu padėti jums valdyti savo virtuvę. Ką norėtumėte padaryti?",
    pl: "Cześć! Jestem Holo. Mogę pomóc Ci zarządzać kuchnią. Co chciałbyś zrobić?",
    ro: "Bună! Sunt Holo. Pot să te ajut să gestionezi bucătăria. Ce ai vrea să faci?",
    de: "Hallo! Ich bin Holo. Ich kann dir helfen, deine Küche zu verwalten. Was möchtest du tun?",
    es: "¡Hola! Soy Holo. Puedo ayudarte a gestionar tu cocina. ¿Qué te gustaría hacer?",
    it: "Ciao! Sono Holo. Posso aiutarti a gestire la tua cucina. Cosa vorresti fare?",
    fr: "Bonjour! Je suis Holo. Je peux vous aider à gérer votre cuisine. Que souhaitez-vous faire?"
  };

  const text = helpTexts[locale] || helpTexts.en;
  messages.push({ type: 'text', text });

  // Add quick replies based on context
  const quickReplies: Array<{ id: string, label: string }> = [];

  if (context.inventory.counts.total > 0) {
    const inventoryLabels: Record<string, string> = {
      en: "Show inventory",
      uk: "Показати інвентар",
      ua: "Показати інвентар",
      ru: "Показать инвентарь",
      lt: "Rodyti inventorių",
      pl: "Pokaż inwentarz",
      ro: "Afișează inventarul",
      de: "Inventar anzeigen",
      es: "Mostrar inventario",
      it: "Mostra inventario",
      fr: "Afficher l'inventaire"
    };
    quickReplies.push({ id: "INVENTORY_SUMMARY", label: inventoryLabels[locale] || inventoryLabels.en });
  }

  if (context.inventory.expiringSoon.length > 0) {
    const expiringLabels: Record<string, string> = {
      en: "Expiring soon",
      uk: "Скоро зіпсується",
      ua: "Скоро зіпсується",
      ru: "Скоро испортится",
      lt: "Greitai pasibaigs",
      pl: "Wkrótce się zepsuje",
      ro: "Expiră în curând",
      de: "Läuft bald ab",
      es: "Próximo a vencer",
      it: "In scadenza",
      fr: "Expire bientôt"
    };
    quickReplies.push({ id: "EXPIRING_SOON_LIST", label: expiringLabels[locale] || expiringLabels.en });
  }

  if (context.shoppingList.count > 0) {
    const shoppingLabels: Record<string, string> = {
      en: "Show shopping list",
      uk: "Показати список покупок",
      ua: "Показати список покупок",
      ru: "Показать список покупок",
      lt: "Rodyti pirkinių sąrašą",
      pl: "Pokaż listę zakupów",
      ro: "Afișează lista de cumpărături",
      de: "Einkaufsliste anzeigen",
      es: "Mostrar lista de compras",
      it: "Mostra lista della spesa",
      fr: "Afficher la liste de courses"
    };
    quickReplies.push({ id: "SHOPPING_LIST_SUMMARY", label: shoppingLabels[locale] || shoppingLabels.en });
  }

  const recipeLabels: Record<string, string> = {
    en: "Suggest recipes",
    uk: "Запропонувати рецепти",
    ua: "Запропонувати рецепти",
    ru: "Предложить рецепты",
    lt: "Pasiūlyti receptus",
    pl: "Zaproponuj przepisy",
    ro: "Sugerează rețete",
    de: "Rezepte vorschlagen",
    es: "Sugerir recetas",
    it: "Suggerisci ricette",
    fr: "Suggérer des recettes"
  };
  quickReplies.push({ id: "RECIPE_SUGGEST_FROM_INVENTORY", label: recipeLabels[locale] || recipeLabels.en });

  if (quickReplies.length > 0) {
    messages.push({ type: 'quickReplies', items: quickReplies });
  }

  return messages;
}
