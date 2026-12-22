/**
 * The main Holo chat pipeline behind POST /api/holo-chat/respond.
 *
 * This is the route taken when no scoped context is attached: the question is
 * about the user's own fridge rather than a specific recipe or shopping list.
 * Both plans are answered here, because both answer the same question — free
 * and standard through the deterministic v1 pipeline, premium through the model
 * with the deterministic pipeline still underneath it as the fallback.
 *
 * The controller owns auth, plan resolution, route selection and the HTTP
 * envelope; everything below decides only WHAT the answer is. Every exit
 * returns the `data` and the fully-built `meta` the controller sends verbatim,
 * so the pipeline never touches the response object.
 */

import { logger } from "../utils/logger.js";
import { buildFridgeSnapshot, getUserProfile } from "./fridgeSnapshotService.js";
import { routeIntent as routeIntentAI } from "./holoIntentRouter.js";
import { shortcutRoute } from "./holoRouterShortcut.js";
import { routeIntent, type IntentMatch } from "./holoChatIntentRouter.js";
import { executeAction } from "./holoChatActionExecutor.js";
import { buildResponse } from "./holoChatResponseBuilder.js";
import { generateHoloResponse } from "./holoResponseGenerator.js";
import { effectivePrimaryModel } from "../ai/providers/openai.js";
import { HoloChatResponseSchema, type PlanBuildMode } from "../types/holoChatSchemas.js";
import {
  buildTopicContext,
  intentAllowedForTopic,
  stripCardsForTopic,
  topicOutOfScopeLine,
  type ChatTopic,
} from "../config/multilingualPersonality.js";
import { matchRecipesFromDB, getFallbackRecipesFromDB, hasEnforceableFocus, type MatchedRecipe } from "./holoPremiumRecipeMatcher.js";
import { applyRecipeCardNutrition, coerceIngredientsEn } from "./holoRecipeCardNutrition.js";
import { applyRecipeCardPhotos } from "./holoRecipeCardPhotos.js";
import {
  dietMissMessage,
  dropCardsBreakingProfile,
  extractMemoryFacts,
  foldFacts,
  hasFacts,
  loadChatMemory,
  mergeMemoryIntoProfile,
  recipeCardCount,
  rememberChatFacts,
} from "./holoChatMemory.js";
import {
  collectRequestedIngredients,
  findFirstRecipeCard,
  markHonestMiss,
  missingRequestedIngredients,
  requiredIngredientLabels,
  withSelectedProducts,
  type RequestedIngredient,
} from "./holoRequestedIngredientGuard.js";
import { safeJsonParse } from "../utils/json.js";
import { aiCouldNotAnswer } from "../utils/paidCallGuard.js";
import { formatIngredientWithAmount } from "../utils/ingredientAmount.js";
import { repairOnce } from "./holoRepairService.js";
import { buildContextSnapshot, type HoloChatContext } from "./holoChatContextService.js";
import { createAppContext, onList, promptAppContext, type AppContext, type AppInventoryItem } from "./holoAppContext.js";
import { planSuggestion, type SuggestionPlan } from "./holoSuggestionAnswers.js";
import { suggestionFromText } from "./holoSuggestionText.js";
import { persistChatTurn, getThreadMemory, getLastMealCard } from "./holoChatHistoryService.js";
import { respondToTypedMeal, typedMealFromRouter } from "./holoTypedMealService.js";
import { cardRows, respondToMealAdjust } from "./holoMealAdjustService.js";
import { dishPortionFromText, mealAdjustOps, wholeDishOps } from "../photo/adjust.js";
import { detectInventoryStateQuery } from "./holoInventoryQueryDetector.js";
import { isDeterministicallyAnswerable } from "./holoDeterministicFirst.js";
import {
  buildPlanModeChoiceResponse,
  buildWeekPlanResponse,
  detectWeekPlanRequest,
  type PersonalDowngrade,
} from "./holoWeekPlanService.js";
import {
  canUseFeatureServer,
  incrementUsageServerBy,
  spendFeatureServer,
  type FeatureCheckResult,
  type PlanId,
  type UsagePeriod,
} from "../utils/userTier.js";
import { logDeterministicAnswer } from "../utils/llmUsageLog.js";
import { clampSentence, writeRecipeIntroSentence } from "./holoSentenceWriter.js";
import { clampConversationTurns, lastAnswerShowedMealCard, MAIN_CHAT_TURN_LIMITS, type SanitizedTurn } from "./holoScopedContext.js";
import type { HoloMode, RouterResult } from "../types/holoIntent.js";
import {
  createLimitReachedResponse,
  createServerErrorResponse,
  HOLO_FALLBACK_COPY,
  normalizeHoloUiLang,
} from "./holoFallbackCopy.js";

/**
 * Output ceiling for the main structured answer, per mode. A recipe card with
 * amounts and steps needs the room; storage, technique and inventory cards are
 * half of it, and a tighter roof keeps reasoning from spending what the card
 * does not need. The ceiling covers reasoning too, so it is not the card size.
 * The repair pass rewrites that same JSON, so it is given the same ceiling.
 */
const MAIN_GENERATOR_MAX_TOKENS: Record<HoloMode, number> = {
  recipe_suggest: 1250,
  shopping_list: 900,
  storage_advice: 600,
  cooking_howto: 600,
  inventory_help: 600,
};

function generatorMaxTokens(mode: HoloMode | undefined): number {
  return (mode && MAIN_GENERATOR_MAX_TOKENS[mode]) || MAIN_GENERATOR_MAX_TOKENS.recipe_suggest;
}

/**
 * GPT sometimes returns short mode/enum names that don't match our schema.
 * Normalise them in-place before Zod validation so we avoid unnecessary
 * fallback / repair round-trips.
 */
const MODE_ALIASES: Record<string, string> = {
  storage: "storage_advice",
  howto: "cooking_howto",
  cooking: "cooking_howto",
  recipe: "recipe_suggest",
  recipes: "recipe_suggest",
  shopping: "shopping_list",
  inventory: "inventory_help",
};

/**
 * `best_place` and `difficulty` are machine values the app localizes itself
 * (`t('inventory.locations.fridge')`), but the generator is told to write every
 * word in the user's language — so it returns "холодильник" or "Початковий" and
 * Zod rejects the whole answer. A Ukrainian storage question died at validation,
 * at repair, and came back as an apology.
 *
 * Matching is by stem against the lowercased value, so inflections ("у
 * холодильнику") and whole phrases ("at room temperature, in a dark place")
 * resolve too. Freezer stems are checked before fridge stems, and the accented
 * and unaccented spelling of each word is listed because models drop diacritics.
 */
const BEST_PLACE_STEMS: Array<[string, string[]]> = [
  ["freezer", [
    "freezer", "frys", "fryser", "gefrier", "congelador", "congélateur", "congelateur",
    "congelator", "zamraz", "zamraż", "saldikl", "šaldikl", "vriezer", "pakastin",
    "морозил", "морозилк",
  ]],
  ["fridge", [
    "fridge", "refrigerat", "køleskab", "koleskab", "kühlschrank", "kuhlschrank",
    "nevera", "frigo", "frigider", "frigorific", "koelkast", "lodówk", "lodowk",
    "kylskåp", "kylskap", "jääkaappi", "jaakaappi", "saldytuv", "šaldytuv",
    "холодильник",
  ]],
  ["room_temperature", [
    "room temp", "zimmertemperatur", "kamertemperatuur", "rumtemperatur",
    "stuetemperatur", "huoneenlämmö", "huoneenlammo", "temperatur ambiant", "ambiant",
    "ambiente", "pokojow", "camerei", "kambario temperat", "кімнатн", "комнатн",
  ]],
  ["counter", ["counter", "worktop", "arbeitsplatte", "blat", "стільниц", "столешниц"]],
  ["pantry", [
    "pantry", "cupboard", "shelf", "dark place", "cool place", "spisekammer",
    "vorrat", "despensa", "dispensa", "garde-manger", "ruokakomero", "sandeliuk",
    "sandėliuk", "voorraad", "spizarni", "spiżarni", "skafferi", "camar", "cămar",
    "кладов", "комор",
  ]],
];

const DIFFICULTY_STEMS: Array<[string, string[]]> = [
  ["beginner", [
    "beginner", "begynder", "anfänger", "anfanger", "principiante", "aloittelija",
    "débutant", "debutant", "pradedant", "początkuj", "poczatkuj", "începător",
    "inceput", "nybörjare", "nyborjare", "начинающ", "початков", "easy", "einfach",
    "facile", "fácil", "facil", "let", "lengva", "łatwe", "latwe", "helppo", "ușor",
    "usor", "makkelijk", "lätt", "latt", "легк", "прост",
  ]],
  ["intermediate", [
    "intermedi", "mittel", "medium", "medel", "medio", "médio", "moyen", "gemiddeld",
    "keskitaso", "vidutinis", "średni", "sredni", "mediu", "øvet", "ovet", "средн",
    "серед",
  ]],
  ["pro", [
    "pro", "profi", "proffs", "professionel", "ammattilainen", "hard", "difficile",
    "difícil", "dificil", "schwer", "svær", "svar", "trudne", "sunku", "vaikea",
    "moeilijk", "трудно", "важк", "склад",
  ]],
];

/** The enum value whose stem the model's localized wording contains. */
function matchEnumStem(value: string, table: Array<[string, string[]]>): string | null {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  for (const [canonical, stems] of table) {
    if (text === canonical) return canonical;
    if (stems.some((stem) => text.includes(stem))) return canonical;
  }
  return null;
}

/**
 * The schema's string ceilings per card field (holoChatSchemas.ts). The model
 * overshoots them by a few words now and then — a 52-character
 * `estimated_life` on a storage card is what turned "What should I use first?"
 * into a validation failure, a failed repair and an apology. Overlong text is
 * clipped here before validation; it is still the answer, just shorter.
 */
const CARD_STRING_LIMITS: Record<string, Record<string, number>> = {
  storage: { product: 80, container: 120, do: 120, avoid: 120, estimated_life: 40, based_on_user_state: 140 },
  howto: { title: 80, steps_short: 140, seasoning_options: 120, common_mistakes: 120, equipment_used: 40 },
  inventory_help: { title: 80, steps_short: 140, detected_intent: 60 },
  shopping_list: { title: 80, budget_tip: 140 },
  recipe: { title: 80, tips: 140 },
};

function clipText(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  return max > 1 ? `${text.slice(0, max - 1).trimEnd()}…` : text.slice(0, max);
}

function clipCardStrings(card: any): void {
  const limits = CARD_STRING_LIMITS[card?.type];
  if (!limits) return;
  for (const [field, max] of Object.entries(limits)) {
    const value = card[field];
    if (typeof value === "string") card[field] = clipText(value, max);
    else if (Array.isArray(value)) card[field] = value.map((v) => (typeof v === "string" ? clipText(v, max) : v));
  }
}

function normalizeResponsePayload(data: any): void {
  if (!data || typeof data !== "object") return;

  if (typeof data.mode === "string") {
    const lower = data.mode.trim().toLowerCase();
    if (MODE_ALIASES[lower]) {
      data.mode = MODE_ALIASES[lower];
    }
  }

  if (typeof data.message_short === "string" && data.message_short.length > 1200) {
    data.message_short = clipText(data.message_short, 1200);
  }

  if (Array.isArray(data.cards)) {
    for (const card of data.cards) {
      clipCardStrings(card);
      if (card.type === "storage" && typeof card.best_place === "string") {
        const place = matchEnumStem(card.best_place, BEST_PLACE_STEMS);
        // An unrecognised place is better served as pantry than as a rejected
        // answer: the advice text carries the real instruction either way.
        card.best_place = place ?? "pantry";
      }
      if (card.type === "recipe") {
        if (typeof card.difficulty === "string") {
          card.difficulty = matchEnumStem(card.difficulty, DIFFICULTY_STEMS) ?? "intermediate";
        }
        if (typeof card.why_this === "string" && card.why_this.length > 180) {
          card.why_this = card.why_this.substring(0, 177) + "...";
        }
        if (Array.isArray(card.steps_short)) {
          card.steps_short = card.steps_short.map((s: string) =>
            typeof s === "string" && s.length > 140 ? s.substring(0, 137) + "..." : s
          );
        }
        if (!card.servings || card.servings <= 0) card.servings = 2;
        // Nutrition is decided on the server (applyRecipeCardNutrition); a
        // figure the model wrote is never kept.
        for (const field of ["calories", "protein", "carbs", "fats", "calories_per_100g", "total_weight_g"]) delete card[field];
        const ingredientsEn = coerceIngredientsEn(card.ingredients_en);
        if (ingredientsEn) card.ingredients_en = ingredientsEn;
        else delete card.ingredients_en;
      }
    }
  }
}

/**
 * Sanitize an AI response for "only inventory" mode.
 * Strips missing/buy suggestions and removes photos (only DB recipes get photos).
 */
/**
 * Strip image_url/recipe_id from purely AI-generated recipe cards.
 * AI recipes have no real photo in our database, so any image_url the model
 * emits (often a placeholder copied from the schema example) would point to a
 * broken URL. Removing it lets the app fall back to the Holo chef image.
 */
function stripAiRecipeImages(data: any): any {
  if (Array.isArray(data?.cards)) {
    for (const card of data.cards) {
      if (card?.type === "recipe") {
        delete card.image_url;
        delete card.recipe_id;
      }
    }
  }
  return data;
}

/**
 * Deterministic guard for "recipe from MY ingredients / fridge" requests.
 * The AI intent router (gpt-4o-mini) sometimes misclassifies these, which
 * makes Holo serve an unrelated base recipe from the DB instead of generating
 * one from exactly what the user has. When the message explicitly references
 * the user's own ingredients / fridge / stock, force only-inventory mode.
 */
function messageRequestsOnlyInventory(message: string): boolean {
  const text = (message || "").toLowerCase();
  const phrases = [
    // English
    "my ingredients", "my fridge", "what i have", "what's in my fridge",
    "ingredients i have", "my products", "my stock", "my inventory",
    // Ukrainian
    "моїх інгредієнт", "мого холодильник", "моїх продукт", "з холодильник",
    "того що є", "того, що є", "що маю", "що в мене є", "що у мене є",
    // Russian
    "моих ингредиент", "моих продукт", "моего холодильник", "из холодильник",
    "того что есть", "того, что есть", "что есть у меня",
    // Lithuanian
    "mano produkt", "mano ingredient", "ką turiu", "ka turiu",
    // Danish
    "mine ingredienser", "det jeg har", "mit køleskab", "mit koleskab",
    // Dutch
    "mijn producten", "mijn ingrediënten", "mijn ingredienten", "mijn koelkast", "wat ik heb",
    // Spanish
    "mis productos", "mis ingredientes", "mi nevera", "mi refrigerador", "mi frigorífico", "mi frigorifico", "lo que tengo",
    // Swedish
    "mina produkter", "mina ingredienser", "mitt kylskåp", "mitt kylskap", "det jag har",
    // Portuguese
    "meus produtos", "meus ingredientes", "minha geladeira", "meu frigorífico", "meu frigorifico", "o que tenho", "o que eu tenho",
    // Romanian
    "produsele mele", "ingredientele mele", "frigiderul meu", "din frigider", "ce am în frigider", "ce am in frigider",
    // Finnish
    "tuotteistani", "ainesosistani", "jääkaapistani", "jaakaapistani", "jääkaapissa", "mitä minulla on", "mita minulla on",
    // Polish
    "moich produktów", "moich produktow", "moich składników", "moich skladnikow", "mojej lodówki", "mojej lodowki", "co mam w lodówce", "z tego co mam",
    // German
    "meinen produkten", "meinen zutaten", "meinem kühlschrank", "meinem kuhlschrank", "was ich habe",
    // French
    "mes produits", "mes ingrédients", "mes ingredients", "mon frigo", "mon réfrigérateur", "mon refrigerateur", "ce que j'ai",
    // Italian
    "miei prodotti", "miei ingredienti", "mio frigo", "mio frigorifero", "quello che ho", "cosa ho in frigo",
  ];
  return phrases.some((p) => text.includes(p));
}

function sanitizeOnlyInventoryResponse(data: any): any {
  if (data.grounding) {
    data.grounding.missing_items = [];
  }
  if (Array.isArray(data.cards)) {
    for (const card of data.cards) {
      if (card.type === "recipe") {
        card.ingredients_need_to_buy = [];
        delete card.image_url;
        delete card.recipe_id;
      }
    }
  }
  if (Array.isArray(data.actions)) {
    data.actions = data.actions.filter(
      (a: any) => a.type !== "add_to_shopping_list"
    );
  }
  return data;
}

/**
 * THE requested-ingredient invariant: when the user named ingredients explicitly
 * or hand-picked products in the app, the first recipe card we return must
 * contain all of them.
 *
 * Applied once, to a finished response, so it holds for every producing path —
 * the DB fast path, generateHoloResponse, the repaired payload and the
 * deterministic fallback. A violation buys exactly one regeneration attempt with
 * the missing ingredients stated as REQUIRED; if that also fails we keep the
 * answer but say plainly it is not what was asked for, and name the ingredients
 * in grounding.missing_items. A substitute is never presented as a match.
 */
async function enforceRequestedIngredients(params: {
  data: any;
  requested: RequestedIngredient[];
  language: string;
  /** One more attempt at the same question, with the misses stated as REQUIRED. */
  regenerate: (required: RequestedIngredient[]) => Promise<any | null>;
  logContext: Record<string, unknown>;
}): Promise<{ data: any; guard?: "regenerated" | "honest_miss" }> {
  const { data, requested, language, regenerate, logContext } = params;
  if (requested.length === 0) return { data };

  const card = findFirstRecipeCard(data);
  if (!card) return { data };

  const missing = missingRequestedIngredients(card, requested);
  if (missing.length === 0) return { data };

  const names = (items: RequestedIngredient[]) => items.map((i) => i.display);
  logger.warn(
    {
      ...logContext,
      requested: names(requested),
      missing: names(missing),
      cardTitle: card.title,
    },
    'Recipe card is missing requested ingredients - regenerating once'
  );

  const regenerated = await regenerate(missing);
  if (regenerated) {
    const regeneratedCard = findFirstRecipeCard(regenerated);
    if (regeneratedCard && missingRequestedIngredients(regeneratedCard, requested).length === 0) {
      logger.info(
        { ...logContext, requested: names(requested), cardTitle: regeneratedCard.title },
        'Regenerated recipe satisfies the requested ingredients'
      );
      return { data: regenerated, guard: "regenerated" };
    }
  }

  logger.warn(
    { ...logContext, missing: names(missing), cardTitle: card.title },
    'Could not honour the requested ingredients - answering with an honest miss'
  );
  markHonestMiss(data, missing, language);
  return { data, guard: "honest_miss" };
}

/**
 * Thrown inside the deterministic-first block to leave it for the model path.
 * Not an error: the message was recognised, and recognised as a follow-up the
 * database cannot answer.
 */
class SkipDeterministicFirst extends Error {
  constructor() {
    super("deterministic-first skipped");
    this.name = "SkipDeterministicFirst";
  }
}

/** Thrown when the context snapshot could not be fetched at all. */
class DeterministicContextError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeterministicContextError";
  }
}

/**
 * The model's answer, minus proposals the open list already holds: a card
 * whose Add button would put milk on the list a second time. A shopping answer
 * left with no card is text, so the app never draws an empty card for it.
 */
export function withoutListedItems(data: any, open: Parameters<typeof onList>[1] | null): any {
  if (!data || typeof data !== 'object') return data;
  let cards = Array.isArray(data.cards) ? data.cards : [];
  let grounding = data.grounding;
  if (open && open.length > 0) {
    cards = cards
      .map((card: any) => {
        if (card?.type !== 'shopping_list' || !Array.isArray(card.groups)) return card;
        const groups = card.groups
          .map((g: any) => ({ ...g, items: (Array.isArray(g?.items) ? g.items : []).filter((i: any) => !onList(String(i?.name ?? ''), open)) }))
          .filter((g: any) => g.items.length > 0);
        return groups.length > 0 ? { ...card, groups } : null;
      })
      .filter(Boolean);
    if (Array.isArray(grounding?.missing_items)) {
      grounding = { ...grounding, missing_items: grounding.missing_items.filter((name: unknown) => !onList(String(name ?? ''), open)) };
    }
  }
  const mode = data.mode === 'shopping_list' && cards.length === 0 ? 'inventory_help' : data.mode;
  return { ...data, mode, cards, ...(grounding ? { grounding } : {}) };
}

/** A tapped "Plan my meals for this week", in the words the planner reads. */
const SUGGESTED_WEEK_PLAN_REQUEST = 'plan my meals for this week';

/** Deterministic intents answered from the inventory, and from the shopping list. */
const INVENTORY_INTENT = /^(show_inventory|show_low_stock|show_expir|EXPIR|INVENTORY_|pantry_|suggest_from_inventory|suggest_expiring|RECIPE_SUGGEST_FROM_INVENTORY)/;
const LIST_INTENT = /^(show_shopping|SHOPPING_LIST_|shopping_|RECIPE_ADD_MISSING)/;

interface DeterministicResult {
  data: Record<string, unknown>;
  intentKey: string;
  actionTypes: string[];
}

/**
 * Run the v1 deterministic pipeline (routeIntent → executeAction → buildResponse)
 * and shape the result into the legacy chat payload.
 *
 * This is the free/basic path, and premium also reaches it in two cases: an
 * inventory-state question the pre-router intercepts, and an AI response we
 * could not parse. Callers own the HTTP response and the `meta` block.
 *
 * `forcedIntentKey` bypasses pattern matching for messages the pre-router has
 * already classified.
 */
async function buildDeterministicResponse(params: {
  userId: string;
  language: string;
  userMessage: string;
  clientMessageId: string;
  requestId: string;
  forcedIntentKey?: string;
  /** The shopping list the client has open, when it named one. */
  shoppingListId?: string | null;
  /**
   * A snapshot and routing decision the caller has already made.
   *
   * The premium deterministic-first path routes the message itself, against a
   * snapshot the premium pipeline was going to build regardless, so it can decide
   * whether a model is needed at all. Passing both back in means that choice costs
   * nothing extra: no second snapshot, no second pattern match.
   */
  prebuilt?: { context: HoloChatContext; intentMatch: IntentMatch };
  /** S19: the topic chat this message belongs to, if any. */
  topic?: ChatTopic;
}): Promise<DeterministicResult> {
  const { userId, language, userMessage, clientMessageId, requestId, forcedIntentKey, shoppingListId, prebuilt, topic } = params;

  // Check if this is a quick reply (starts with __qr=)
  const isQuickReply = userMessage.startsWith('__qr=');
  const quickReplyIntent = isQuickReply ? userMessage.substring(5) : null;

  // Build context snapshot
  let chatContext: HoloChatContext;
  if (prebuilt) {
    chatContext = prebuilt.context;
  } else {
    try {
      chatContext = await buildContextSnapshot(userId, language, { shoppingListId });
    } catch (contextError: any) {
      logger.error({ userId, error: contextError?.message, requestId }, 'Error building context snapshot');
      throw new DeterministicContextError(contextError?.message || 'context snapshot failed');
    }
  }

  // Route intent
  let intentMatch: IntentMatch;
  if (prebuilt) {
    intentMatch = prebuilt.intentMatch;
    logger.info(
      { requestId, userId, intent: intentMatch.intentKey, score: intentMatch.score },
      'Intent supplied by deterministic-first router'
    );
  } else if (isQuickReply && quickReplyIntent) {
    intentMatch = { intentKey: quickReplyIntent, score: 100, slots: {} };
    logger.info({ requestId, userId, quickReplyIntent }, 'Quick reply detected');
  } else if (forcedIntentKey) {
    // Slots still come from the pattern router so entity extraction is unchanged.
    const patternMatch = await routeIntent(userMessage, language, chatContext);
    intentMatch = { intentKey: forcedIntentKey, score: 100, slots: patternMatch.slots };
    logger.info(
      { requestId, userId, intent: forcedIntentKey, patternIntent: patternMatch.intentKey },
      'Intent forced by deterministic pre-router'
    );
  } else {
    intentMatch = await routeIntent(userMessage, language, chatContext);
    logger.info({ requestId, userId, intent: intentMatch.intentKey, score: intentMatch.score }, 'Intent routed');
  }

  const intentKey = intentMatch.intentKey;
  const slots = intentMatch.slots;

  // S19: a topic chat only runs the actions its topic allows. Anything else is
  // answered with one line and no mutation, no model call.
  if (topic && !intentAllowedForTopic(topic, intentKey)) {
    logger.info({ requestId, userId, topic, intent: intentKey }, 'Intent outside topic scope');
    return {
      data: {
        mode: 'inventory_help' as const,
        message_short: topicOutOfScopeLine(language),
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [],
        actions: [],
      },
      intentKey: 'TOPIC_OUT_OF_SCOPE',
      actionTypes: [],
    };
  }

  // A source the snapshot could not read is never answered as empty: "your
  // fridge is empty" after a failed query is the one wrong answer that looks right.
  const unreadSource =
    chatContext.unavailable?.inventory && INVENTORY_INTENT.test(intentKey)
      ? ('inventory' as const)
      : chatContext.unavailable?.shoppingList && LIST_INTENT.test(intentKey)
        ? ('shopping_list' as const)
        : null;
  if (unreadSource) {
    logger.warn({ requestId, userId, intent: intentKey, source: unreadSource }, 'Deterministic answer skipped: its source could not be read');
    return {
      data: {
        mode: 'inventory_help' as const,
        message_short: unreadSource === 'inventory'
          ? 'I could not open your fridge just now, so try again in a moment.'
          : 'I could not open your shopping list just now, so try again in a moment.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [],
        actions: [],
        holo_answer: { kind: 'source', status: `${unreadSource}_unavailable` },
      },
      intentKey: 'SOURCE_UNAVAILABLE',
      actionTypes: [],
    };
  }

  // Execute action
  const actionResult = await executeAction(intentKey, chatContext, slots, clientMessageId);
  const actionTypes: string[] = [];
  if (actionResult.inventoryUpdated) actionTypes.push('inventory');
  if (actionResult.shoppingListUpdated) actionTypes.push('shopping');

  // Rebuild context if mutation occurred
  let freshContext = chatContext;
  if (actionResult.updatedContext) {
    freshContext = actionResult.updatedContext;
  } else if (actionResult.inventoryUpdated || actionResult.shoppingListUpdated) {
    try {
      freshContext = await buildContextSnapshot(userId, language, { shoppingListId });
    } catch (rebuildError: any) {
      logger.warn({ userId, error: rebuildError?.message, requestId }, 'Error rebuilding context');
    }
  }

  // Build response
  logger.info({
    requestId,
    userId,
    intent: intentKey,
    inventoryTotal: freshContext.inventory.counts.total,
    inventoryByLocation: {
      fridge: freshContext.inventory.counts.fridge,
      freezer: freshContext.inventory.counts.freezer,
      pantry: freshContext.inventory.counts.pantry,
      longTerm: freshContext.inventory.counts.longTerm,
    },
    expiringCount: freshContext.inventory.expiringSoon.length,
    expiredCount: freshContext.inventory.expired?.length || 0,
    shoppingCount: freshContext.shoppingList.count,
  }, 'Building response with freshContext data');

  const response = await buildResponse(
    intentKey,
    language,
    freshContext,
    slots,
    {
      inventoryUpdated: actionResult.inventoryUpdated,
      shoppingListUpdated: actionResult.shoppingListUpdated,
    }
  );

  // Transform v1 response to legacy format for backward compatibility
  const textMessage = response.messages.find(m => m.type === 'text') as { type: 'text'; text: string } | undefined;
  const cardMessage = response.messages.find(m => m.type === 'card') as { type: 'card'; cardType: string; cardVersion: number; data: any } | undefined;
  const quickRepliesMessage = response.messages.find(m => m.type === 'quickReplies') as { type: 'quickReplies'; items: Array<{ id: string; label: string }> } | undefined;

  // Build legacy cards from v1 card data
  const legacyCards: any[] = [];
  if (cardMessage?.cardType === 'recipes' && cardMessage.data?.recipes) {
    for (const recipe of cardMessage.data.recipes) {
      legacyCards.push({
        type: "recipe" as const,
        title: recipe.title,
        recipe_id: recipe.id,
        image_url: recipe.imageUrl,
        cook_time_minutes: recipe.totalTime,
        match_percentage: Math.round((recipe.matchScore / 100) * 100),
        ingredients_have: recipe.matchedIngredients,
        ingredients_need: recipe.missingIngredients,
        uses_expiring: recipe.usesExpiringItems?.length > 0,
        expiring_used: recipe.usesExpiringItems,
      });
    }
  }

  // The expiry answers name inventory items inside their text, and the expired
  // one has no card to carry them. Product names are only translatable on the
  // client, so report which stored names the text used.
  const namedInventoryItems: string[] =
    intentKey === 'show_expired' || intentKey === 'EXPIRED_LIST'
      ? (freshContext.inventory.expired || []).map(item => item.name)
      : intentKey === 'show_expiring' || intentKey === 'EXPIRING_SOON_LIST'
        ? (freshContext.inventory.expiringSoon || []).map(item => item.name)
        : [];

  // CRITICAL: Log the actual response being sent
  logger.info({
    requestId,
    userId,
    intent: intentKey,
    textPreview: textMessage?.text?.substring(0, 100),
    inventoryCountInText: textMessage?.text?.match(/\d+/)?.[0],
    serverStateTotal: response.serverStatePatch.counts?.total,
  }, 'Response ready to send - with real data');

  return {
    intentKey,
    actionTypes,
    data: {
      mode: "inventory_help" as const,
      message_short: textMessage?.text || "I'm here to help!",
      grounding: { used_from_inventory: namedInventoryItems, expiring_soon_used: [], missing_items: [] },
      cards: legacyCards,
      actions: quickRepliesMessage?.items?.map(qr => ({
        type: "quick_reply" as const,
        label: qr.label,
        params: { intentId: qr.id },
      })) || [],
      // Include action data for frontend to trigger refreshes
      action: actionResult.inventoryUpdated || actionResult.shoppingListUpdated ? {
        type: actionResult.inventoryUpdated ? 'REFRESH_INVENTORY' : 'REFRESH_SHOPPING_LIST',
        refresh: actionResult.inventoryUpdated ? ['inventory'] : ['shopping'],
      } : undefined,
      // Include v1 response for new frontend
      v1Response: response,
    },
  };
}

/**
 * A refusal the controller answers with instead of a payload.
 *
 * Almost everything this pipeline cannot do is answered with a 200 and copy
 * explaining it — a plan the base filled instead of the model, an honest miss.
 * That is right whenever there is still something real to show. It stops being
 * right when there is not: a "limit reached" message attached to a working
 * feature is the whole reason the caps went unnoticed for so long.
 *
 * The shape is the one the app already understands for a spent allowance, so it
 * lands in the existing toast with the correct reset window rather than needing
 * new client handling (see frontend/src/services/limitErrorToast.ts).
 */
export interface MainChatRefusal {
  status: number;
  body:
    | {
        success: false;
        error: string;
        code: 'usage_limit_reached';
        feature: string;
        limit?: number;
        used?: number;
        period?: UsagePeriod;
      }
    | {
        success: false;
        error: 'feature_locked';
        featureKey: string;
        requiredPlan: string;
        message: string;
      };
}

/**
 * A plan the recipe base may not build: a plan lock (the app opens Pricing for
 * the plan that has it) when this plan does not include base plans at all,
 * otherwise the spent allowance.
 */
export function baseGenerateRefusal(spend: FeatureCheckResult): MainChatRefusal {
  if (spend.reason === 'plan_locked') {
    const requiredPlan = spend.requiredPlan ?? 'premium';
    return {
      status: 403,
      body: {
        success: false,
        error: 'feature_locked',
        featureKey: 'mealplan.base_generate',
        requiredPlan,
        message: `This feature requires the ${requiredPlan} plan.`,
      },
    };
  }
  return {
    status: 429,
    body: {
      success: false,
      error: 'Meal plan limit reached',
      code: 'usage_limit_reached',
      feature: 'mealplan.base_generate',
      limit: spend.limit,
      used: spend.used,
      period: spend.period,
    },
  };
}

export interface MainChatResult {
  /** The answer payload the client renders, sent verbatim by the controller. */
  data: unknown;
  /** The complete `meta` block: each path keeps the shape it always had. */
  meta: Record<string, unknown>;
  /**
   * Set only when the request cannot be answered at all. The controller sends
   * this and nothing else; `data` is then not meaningful.
   */
  refusal?: MainChatRefusal;
}

export interface MainChatParams {
  userId: string;
  userMessage: string;
  language: string;
  languageName: string;
  userPlan: PlanId;
  isPremium: boolean;
  focusIngredients: string[];
  clientMessageId: string;
  requestId: string;
  /** The shopping list the client has open, when it named one. */
  shoppingListId: string | null;
  /**
   * The conversation this turn belongs to. Absent on the first message of a
   * fresh chat, which is what creates one.
   */
  conversationId?: string | null;
  /**
   * How a requested meal plan should be built, when the user has already been
   * asked and answered. Absent on a plain plan request, which is what triggers
   * the question in the first place.
   */
  planMode?: PlanBuildMode | null;
  /**
   * S19 topic chat. Narrows the model's system context and the deterministic
   * actions allowed; absent for the main chat. No activity value reaches the
   * prompt: health data stays on the phone.
   */
  topic?: ChatTopic;
  /**
   * The suggested question the user tapped (`shopping.sections`), already
   * checked against SUGGESTION_KEYS. Absent for typed messages.
   */
  suggestion?: string | null;
  /**
   * The client's `Date.getTimezoneOffset()` (minutes west of UTC), so "today"
   * in the user profile is the user's day and not the server's. Absent = UTC.
   */
  tzOffsetMinutes?: number | null;
  /** When the request began, so every path reports the same elapsed time. */
  startTime: number;
}

/**
 * Answer a main-chat question and hand the controller a finished payload.
 *
 * `languageName` arrives from the controller for the same reason the scoped
 * services take it: resolving a language code to a model-facing name belongs to
 * the request layer, and passing it keeps a second copy of that table out of
 * here.
 *
 * The conversation a turn lands in is only known once it has been written — a
 * fresh chat has no id until its first message creates one — so it is reported
 * through `meta` here rather than from each of the pipeline's return points.
 */
export async function respondToMainChat(params: MainChatParams): Promise<MainChatResult> {
  let conversationId: string | null = params.conversationId ?? null;
  const result = await runMainChat(params, (id) => {
    conversationId = id;
  });
  return { ...result, meta: { ...result.meta, conversationId } };
}

async function runMainChat(
  params: MainChatParams,
  onConversation: (id: string) => void
): Promise<MainChatResult> {
  const {
    userId,
    userMessage,
    language,
    languageName,
    userPlan,
    isPremium,
    focusIngredients,
    clientMessageId,
    requestId,
    shoppingListId: requestedShoppingListId,
    planMode,
    topic,
    startTime,
  } = params;

  // S19: the extra system context a topic chat adds to every model call.
  // Undefined for the main chat, so the prompt is byte-for-byte what it was.
  const topicContext = topic ? buildTopicContext(topic) : undefined;

  // Null until the first turn of a fresh chat is written, then fixed for the
  // rest of the request.
  let activeConversationId: string | null = params.conversationId?.trim() || null;

  // Store the exchange the user is about to get, on every plan: the
  // deterministic free answers belong in the transcript as much as the model
  // ones. Called only on the paths that actually answered — error copies are
  // not worth remembering. Scoped recipe/shopping chats never reach here; a
  // topic chat does, and is filed under its topic so its history can find it.
  // Guarded here as well as inside the service: a lost transcript must never
  // turn an answer the user was about to read into a 500.
  const rememberTurn = async (data: unknown) => {
    try {
      const written = await persistChatTurn({
        userId,
        userMessage,
        response: (data ?? {}) as Record<string, unknown>,
        conversationId: activeConversationId,
        ...(topic ? { scope: 'topic' as const, scopeId: topic } : {}),
      });
      if (written) {
        activeConversationId = written;
        onConversation(written);
      }
    } catch (historyError: any) {
      logger.warn(
        { userId, requestId, error: historyError?.message },
        'Could not remember Holo chat turn'
      );
    }
  };

  // The persisted transcript is this chat's memory. Without it a follow-up
  // ("and if I don't want to cook, just advice?") reads as a fresh request and
  // gets routed to yet another recipe. The thread being continued is read in
  // full; in front of it goes a recap of the user's earlier conversations in
  // the same chat (this topic, or the main chat) from the last two weeks, so
  // a chat opened fresh still knows what was discussed yesterday. Read once,
  // on demand, and never allowed to fail the answer.
  let recentTurnsCache: SanitizedTurn[] | null = null;
  const loadRecentTurns = async (): Promise<SanitizedTurn[]> => {
    if (recentTurnsCache) return recentTurnsCache;
    try {
      recentTurnsCache = clampConversationTurns(
        await getThreadMemory(userId, {
          conversationId: activeConversationId,
          scope: topic ? 'topic' : 'main',
          scopeId: topic ?? null,
          maxTurns: MAIN_CHAT_TURN_LIMITS.maxTurns,
        }),
        MAIN_CHAT_TURN_LIMITS
      );
    } catch (historyError: any) {
      logger.warn({ userId, requestId, error: historyError?.message }, 'Could not read Holo chat memory');
      recentTurnsCache = [];
    }
    return recentTurnsCache;
  };

  // The user's list, plan, usuals and today's calories, read on first use and
  // shared by the suggested answers and the model prompt below.
  let appContext: AppContext | null = null;
  const getAppContext = (inventory?: AppInventoryItem[]) => {
    if (!appContext) {
      appContext = createAppContext(userId, {
        shoppingListId: requestedShoppingListId,
        tzOffsetMinutes: params.tzOffsetMinutes ?? 0,
        inventory,
        language,
      });
    }
    return appContext;
  };

  // A tapped suggested question is known exactly, on every plan. The ones whose
  // answer is the user's own data are answered from the database here; the
  // rest are sent to the pipeline they belong to. The same question typed is
  // answered the same way.
  const suggestion = params.suggestion ?? suggestionFromText(userMessage);
  if (suggestion && !params.suggestion) {
    logger.info({ requestId, userId, suggestion }, 'Typed message read as a suggested question');
  }
  let suggestionPlan: SuggestionPlan = null;
  if (suggestion) {
    try {
      suggestionPlan = await planSuggestion(suggestion, { ctx: getAppContext(), userPlan, isPremium });
    } catch (suggestionError: any) {
      logger.warn({ requestId, userId, suggestion, error: suggestionError?.message }, 'Suggested question could not be answered from app data');
    }
  }
  if (suggestionPlan?.kind === 'answer') {
    const data = stripCardsForTopic(topic, suggestionPlan.data as any);
    logDeterministicAnswer({ userId, chatType: 'main', intent: suggestionPlan.intent, latency_ms: Date.now() - startTime });
    await rememberTurn(data);
    return {
      data,
      meta: {
        processingTimeMs: Date.now() - startTime,
        plan: userPlan,
        model: 'deterministic',
        requestId,
        intentKey: suggestionPlan.intent,
        preRouted: 'suggestion',
      },
    };
  }
  const suggestedIntent = suggestionPlan?.kind === 'intent' ? suggestionPlan.intentKey : undefined;

  // DETERMINISTIC PRE-ROUTER (all plans, before any GPT call).
  // Questions purely about inventory state ("what expired?", "what's in my
  // fridge?") are answered from the DB snapshot. Premium gets the same
  // grounded answer as free at zero model cost, and the GPT router never
  // gets a chance to mistake them for recipe requests.
  const inventoryStateQuery = suggestedIntent
    ? { kind: 'suggestion' as const, intentKey: suggestedIntent }
    : detectInventoryStateQuery(userMessage);

  // The snapshot and profile the meal planner needs are the same two the
  // premium pipeline builds further down. Loaded lazily and once, so a message
  // that asks for neither pays for neither, and a plan request that falls
  // through to the ordinary answer does not read them twice.
  let planningContext: {
    fridgeSnapshot: Awaited<ReturnType<typeof buildFridgeSnapshot>>;
    userProfile: Awaited<ReturnType<typeof getUserProfile>>;
    /** Kept, not discarded, so the deterministic-first router can route against it. */
    contextSnapshot: HoloChatContext;
  } | null = null;

  const loadPlanningContext = async () => {
    if (planningContext) return planningContext;

    const fridgeSnapshot = await buildFridgeSnapshot(userId);

    const contextSnapshot = await buildContextSnapshot(userId, language, {
      shoppingListId: requestedShoppingListId,
    });
    if ((contextSnapshot as any).familyInventory) {
      (fridgeSnapshot as any).family_items = (contextSnapshot as any).familyInventory.items;
      (fridgeSnapshot as any).family_items_count = (contextSnapshot as any).familyInventory.count;
    }

    const savedProfile = await getUserProfile(userId, { tzOffsetMinutes: params.tzOffsetMinutes ?? 0 });

    // 4 Dec 2026 (Mariia): Holo keeps what the user told him ("I'm vegetarian"):
    // read from this message and the thread, stored in holo_memory, and carried
    // into every call with the Profile's diet, allergies and a must_avoid list.
    const [memory, turns] = await Promise.all([loadChatMemory(userId), loadRecentTurns()]);
    let folded = memory;
    for (const turn of turns) if (turn.role === 'user') folded = foldFacts(folded, extractMemoryFacts(turn.content));
    const said = extractMemoryFacts(userMessage);
    if (hasFacts(said)) folded = foldFacts(folded, said);
    if (JSON.stringify(folded) !== JSON.stringify(memory)) void rememberChatFacts(userId, folded);
    const userProfile = mergeMemoryIntoProfile(savedProfile, folded);

    planningContext = { fridgeSnapshot, userProfile, contextSnapshot };
    return planningContext;
  };

  // A request for a plan of meals is answered as a plan, not as the single
  // recipe card the ordinary path produces — and never as a shopping list, which
  // is what the router used to make of "give me a meal plan". Detected
  // deterministically, so it costs no router call and cannot be talked out of
  // it. Anything that goes wrong — including a plan we could not fill at all —
  // falls through to the ordinary answer rather than failing the message.
  //
  // This sits above the free/premium split because a plan assembled from the
  // recipe base is database work: every plan can have one. Only the meals the
  // base cannot supply are written by the model, and only those are gated and
  // counted. Inventory-state questions still win, on every plan, so "what's in
  // my fridge" is not read as a request to plan around it.
  // A tapped "plan my week" is a plan request in any language.
  const weekPlanRequest = suggestionPlan?.kind === 'week_plan'
    ? detectWeekPlanRequest(SUGGESTED_WEEK_PLAN_REQUEST)
    : inventoryStateQuery ? null : detectWeekPlanRequest(userMessage);
  if (weekPlanRequest) {
    try {
      // Free and standard get the base and nothing else. Premium may have the
      // model fill the gaps until the month's generated meals are spent — asked
      // before the call, so a refusal costs nothing.
      // Asked of `personal_request`, the per-request allowance, not of
      // `personal_generate` — that one counts meals the model wrote and is
      // uncapped telemetry, so asking it would always say yes. A read only:
      // nothing is charged until the plan is actually built personally.
      let allowGeneration = false;

      // Which window was spent, kept because the two clear at different times
      // and the user has to be told which one they are waiting on. The allowance
      // is 1/day inside 30/month, so the daily guard is the one nearly every
      // refusal comes from; the copy said "next month" for both.
      let spentPeriod: UsagePeriod | undefined;

      if (isPremium) {
        const generateCheck = await canUseFeatureServer(userId, 'mealplan.personal_request');
        allowGeneration = generateCheck.allowed;
        if (!generateCheck.allowed) spentPeriod = generateCheck.period;
      }

      // Ask before building, rather than guessing from the wording. The question
      // is asked on every plan request and never remembered — the choice belongs
      // to the request, not to the user.
      //
      // Asked of free and standard too, where `generated` is shown locked behind
      // a Premium pill: the choice is how they find out the other way exists,
      // and it is the honest place to say so — a plan request is exactly the
      // moment that feature is worth something.
      //
      // Not asked of a Premium user who has spent their plan allowance. They
      // know the feature; offering it now would promise meals written for them
      // that the next turn would silently downgrade to the base. Those requests
      // go straight to the plan, which explains the downgrade in its own copy.
      if (!planMode && (allowGeneration || !isPremium)) {
        const choice = buildPlanModeChoiceResponse();

        // Not remembered: the buttons are answered in this session or not at
        // all, and persisting them would replay a dead question on reload and
        // duplicate the user's request in the history of the turn that follows.
        return {
          data: choice,
          meta: {
            processingTimeMs: Date.now() - startTime,
            plan: userPlan,
            model: 'week-plan-mode-choice',
            requestId,
            intent: 'RECIPE_WEEK_PLAN',
          },
        };
      }

      // An answered question wins over the wording: the user was shown both
      // ways of building the plan and picked one.
      const personal = planMode ? planMode === 'generated' : weekPlanRequest.personal;

      // Charged here, not after the plan is built, and charged atomically. The
      // allowance is one a day: a check followed by an increment lets two taps
      // in the same second both read zero and both pass, which is the whole
      // month's worth of a 1/day cap gone in an afternoon. `spendFeatureServer`
      // increments first and compares after, so the database settles the race.
      //
      // A plan is charged for being asked for personally, whether or not the
      // model ends up writing anything: the request is what reserves the work.
      if (personal && allowGeneration) {
        const spend = await spendFeatureServer(userId, 'mealplan.personal_request');
        if (!spend.allowed) {
          allowGeneration = false;
          // The read above said yes and the charge said no, so this request is
          // the one that spent the allowance. Its window is the accurate one.
          spentPeriod = spend.period;
        }
      }

      // Whether the recipe base is what actually answers this request: either it
      // was asked for, or a personal plan has no allowance left and falls back
      // to it. The old condition was `!personal` alone, which missed the second
      // case entirely — a premium user out of personal plans could ask for one
      // repeatedly, be told the limit was reached, and receive an unlimited
      // number of base plans charged to nothing at all. That is the reported bug.
      const servedFromBase = !personal || !allowGeneration;

      // `mealplan.base_generate` (library assembly, no model) carries no cap;
      // a plan without it gets a plan lock. `spendFeatureServer` still runs so
      // a future cap lands in one place.
      if (servedFromBase) {
        const baseSpend = await spendFeatureServer(userId, 'mealplan.base_generate');

        // Nothing left to fall back to. Every other exhausted allowance here
        // downgrades to something real and says so in the copy; this one has no
        // "something real" behind it, so it refuses outright rather than
        // answering with a plan it did not build.
        if (!baseSpend.allowed) {
          return {
            data: null,
            meta: {
              processingTimeMs: Date.now() - startTime,
              plan: userPlan,
              model: baseSpend.reason === 'plan_locked' ? 'week-plan-locked' : 'week-plan-limit-reached',
              requestId,
              intent: 'RECIPE_WEEK_PLAN',
            },
            refusal: baseGenerateRefusal(baseSpend),
          };
        }
      }

      // Why a request for written meals is being answered from the base: spent
      // for a Premium user out of their plan allowance, locked for everyone else.
      //
      // A spent allowance names the window that ran out, so the copy can say
      // when it comes back. Anything other than the daily guard is worded as the
      // monthly quota, which is what the unqualified `limit` has always meant
      // and what an unknown window is safest read as — "next month" arriving
      // early is a smaller wrong than "tomorrow" that never does.
      const personalDowngrade: PersonalDowngrade = personal && !allowGeneration
        ? (isPremium ? (spentPeriod === 'daily' ? 'limit_daily' : 'limit') : 'locked')
        : null;

      const { fridgeSnapshot, userProfile } = await loadPlanningContext();

      const weekPlan = await buildWeekPlanResponse({
        userId,
        language,
        languageName,
        slots: weekPlanRequest.slots,
        days: weekPlanRequest.days,
        kcalPerDay: weekPlanRequest.kcalPerDay,
        personal,
        allowGeneration,
        personalDowngrade,
        fridgeSnapshot,
        userProfile,
        requestId,
      });

      if (weekPlan) {
        const weekPlanCard = weekPlan.cards[0];
        const meals = weekPlanCard?.type === 'week_plan' ? weekPlanCard.meals : [];

        // Charged per meal the model actually wrote, which is the only figure
        // that tracks what the request cost. A plan the base filled entirely is
        // free however it was asked for, and a calorie-targeted plan that fell
        // back for most of its slots is charged for every one of them.
        const generatedMeals = meals.filter((meal) => meal.source === 'generated').length;
        if (generatedMeals > 0) {
          await incrementUsageServerBy(
            userId,
            'mealplan.personal_generate',
            generatedMeals,
            'monthly',
          );
        }

        await rememberTurn(weekPlan);
        return {
          data: weekPlan,
          meta: {
            processingTimeMs: Date.now() - startTime,
            plan: userPlan,
            model: 'week-plan',
            requestId,
            intent: 'RECIPE_WEEK_PLAN',
            weekPlanMeals: meals.length,
            weekPlanGeneratedMeals: generatedMeals,
            personalDowngrade,
          },
        };
      }

      logger.info(
        { requestId, userId, isPremium, allowGeneration },
        'Week plan requested but no meal could be composed - answering the ordinary way'
      );
    } catch (weekPlanError: any) {
      logger.warn(
        { requestId, userId, error: weekPlanError?.message },
        'Week plan build failed, falling back to the ordinary recipe path'
      );
    }
  }

  // Route to appropriate handler based on plan
  if (!isPremium) {
    // FREE/STANDARD PLAN: Use v1 deterministic pipeline (DB-only, no GPT)
    console.log(`[HoloChat] ${userPlan} plan - using v1 deterministic pipeline`);

    try {
      const deterministic = await buildDeterministicResponse({
        userId,
        language,
        userMessage,
        clientMessageId,
        requestId,
        forcedIntentKey: inventoryStateQuery?.intentKey,
        shoppingListId: requestedShoppingListId,
        topic,
      });

      logDeterministicAnswer({
        userId,
        chatType: 'main',
        intent: deterministic.intentKey,
        latency_ms: Date.now() - startTime,
      });

      await rememberTurn(deterministic.data);

      return {
        data: deterministic.data,
        meta: {
          processingTimeMs: Date.now() - startTime,
          plan: 'free',
          requestId,
          intentKey: deterministic.intentKey,
          actionTypes: deterministic.actionTypes,
          preRouted: inventoryStateQuery?.kind,
        }
      };
    } catch (basicError: unknown) {
      if (basicError instanceof DeterministicContextError) {
        return {
          data: {
            mode: "inventory_help" as const,
            message_short: "I can't sync right now. Want to see cached counts or open Shopping List?",
            grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
            cards: [],
            actions: [
              { type: "quick_reply" as const, label: "Show cached", params: {} },
              { type: "quick_reply" as const, label: "Open Shopping List", params: {} },
            ],
          },
          meta: {
            processingTimeMs: Date.now() - startTime,
            plan: 'free',
            error: 'context_fetch_failed',
          }
        };
      }

      console.error("[HoloChat] v1 pipeline error:", basicError);
      const errorMessage = basicError instanceof Error ? basicError.message : String(basicError);
      logger.error({ error: errorMessage, userId }, 'v1 pipeline error');
      
      // Try to provide a helpful error message based on error type
      let fallbackMessage: ReturnType<typeof createServerErrorResponse> = createServerErrorResponse(language);
      
      // If it's a context error, provide more specific message
      if (errorMessage.includes('context') || errorMessage.includes('Context')) {
        const copy = HOLO_FALLBACK_COPY[normalizeHoloUiLang(language)];
        fallbackMessage = {
          mode: "inventory_help" as const,
          message_short: "I'm having trouble accessing your data right now. Please try again in a moment!",
          grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
          cards: [],
          actions: [
            { type: "open_screen" as const, label: copy.signInLabel, params: { screen: "auth" } },
          ],
        };
      }
      
      // Fall back to fallback response
      return {
        data: fallbackMessage,
        meta: {
          processingTimeMs: Date.now() - startTime,
          plan: 'free',
          fallback: true,
          error: errorMessage.substring(0, 100), // Truncate long errors
        }
      };
    }
  }

  // PREMIUM PLAN: Use AI-powered chat
  console.log(`[HoloChat] Premium plan - using AI chat`);

  // S19: in a topic chat, a deterministic shortcut only applies when its intent
  // is one the topic runs. Otherwise the question is not answered with the
  // out-of-scope line — a Premium user has the model, and the topic context
  // keeps it on subject — so the shortcut is skipped and the model answers.
  // ("What do I need to buy for the plan?" routes to a shopping intent that the
  // meal-plan topic does not execute; it is still a meal-plan question.)
  const deterministicFitsTopic = (intentKey: string) => !topic || intentAllowedForTopic(topic, intentKey);

  if (inventoryStateQuery && deterministicFitsTopic(inventoryStateQuery.intentKey)) {
    logger.info(
      { requestId, userId, kind: inventoryStateQuery.kind, intentKey: inventoryStateQuery.intentKey },
      'Premium inventory-state question answered deterministically (pre-router)'
    );
    try {
      const deterministic = await buildDeterministicResponse({
        userId,
        language,
        userMessage,
        clientMessageId,
        requestId,
        forcedIntentKey: inventoryStateQuery.intentKey,
        shoppingListId: requestedShoppingListId,
        topic,
      });

      logDeterministicAnswer({
        userId,
        chatType: 'main',
        intent: deterministic.intentKey,
        latency_ms: Date.now() - startTime,
      });

      await rememberTurn(deterministic.data);

      return {
        data: deterministic.data,
        meta: {
          processingTimeMs: Date.now() - startTime,
          plan: userPlan,
          model: 'deterministic',
          requestId,
          intentKey: deterministic.intentKey,
          actionTypes: deterministic.actionTypes,
          preRouted: inventoryStateQuery.kind,
        }
      };
    } catch (preRouterError: any) {
      // Falling through to the AI path is better than failing the request.
      logger.warn(
        { requestId, userId, error: preRouterError?.message },
        'Deterministic pre-router failed, falling back to AI path'
      );
    }
  }

  // 1) Snapshot (source of truth for the user's inventory, with the family's
  // folded in) and profile. Already built if a meal plan was attempted above.
  const { fridgeSnapshot, userProfile, contextSnapshot } = await loadPlanningContext();

  // 2) DETERMINISTIC-FIRST (premium, before any model call).
  //
  // Being a Premium user is not a reason to pay for GPT. "How many eggs do I
  // have?", "show my milk", "add milk to shopping", "what am I missing", "recipes
  // from what I have" are all `SELECT`s, and the model cannot answer any of them
  // without being handed the rows first.
  //
  // The hand-written pre-router above catches three phrasings. This catches the
  // rest by running the same pattern router Free and Standard use, against the
  // snapshot just loaded — no extra query, no extra model call — and answers from
  // the database whenever it lands on an intent the database can fully serve. See
  // `holoDeterministicFirst.ts` for what qualifies and why.
  //
  // A quick reply is already an explicit intent, so it never needs the model.
  // Anything that fails here falls through to the AI path rather than failing.
  //
  // Inside a conversation the same words can mean something else: "add it to
  // the list" or "and the other one?" score a shopping or inventory intent on
  // their keywords, but they are about the recipe two turns up. The pattern
  // router cannot see the thread; the model router can, so when there is a
  // thread it is asked first and a follow-up stays with the model. The router
  // call is not wasted — it is the same one the model path needs next.
  const recentTurns = await loadRecentTurns();
  const hasThread = recentTurns.length > 0;

  let routedByModel: RouterResult | null = null;
  const routeWithModel = async (): Promise<RouterResult> => {
    if (!routedByModel) {
      const shortcut = shortcutRoute(userMessage, hasThread);
      if (shortcut) {
        logger.info({ requestId, userId, intent: shortcut.intent_label }, 'Router call skipped: plain request');
      }
      routedByModel =
        shortcut ??
        (await routeIntentAI({
          user_message: userMessage,
          language,
          recent_turns: recentTurns,
          userId,
        }));
    }
    return routedByModel;
  };

  if (!weekPlanRequest) {
    try {
      const patternMatch = await routeIntent(userMessage, language, contextSnapshot);

      if (isDeterministicallyAnswerable(patternMatch) && deterministicFitsTopic(patternMatch.intentKey)) {
        // A tapped quick reply is a fact and is never second-guessed.
        const continuesThread =
          hasThread && patternMatch.explicit !== true && (await routeWithModel()).follow_up === true;

        if (continuesThread) {
          logger.info(
            { requestId, userId, intent: patternMatch.intentKey, score: patternMatch.score },
            'Deterministic-first skipped: the message continues the conversation'
          );
          throw new SkipDeterministicFirst();
        }

        const deterministic = await buildDeterministicResponse({
          userId,
          language,
          userMessage,
          clientMessageId,
          requestId,
          shoppingListId: requestedShoppingListId,
          prebuilt: { context: contextSnapshot, intentMatch: patternMatch },
          topic,
        });

        logDeterministicAnswer({
          userId,
          chatType: 'main',
          intent: deterministic.intentKey,
          latency_ms: Date.now() - startTime,
        });

        await rememberTurn(deterministic.data);

        logger.info(
          { requestId, userId, intent: patternMatch.intentKey, score: patternMatch.score },
          'Premium answered deterministically (no model call)'
        );

        return {
          data: deterministic.data,
          meta: {
            processingTimeMs: Date.now() - startTime,
            plan: userPlan,
            model: 'deterministic',
            requestId,
            intentKey: deterministic.intentKey,
            actionTypes: deterministic.actionTypes,
            preRouted: 'deterministic_first',
          }
        };
      }
    } catch (deterministicFirstError: any) {
      if (!(deterministicFirstError instanceof SkipDeterministicFirst)) {
        logger.warn(
          { requestId, userId, error: deterministicFirstError?.message },
          'Deterministic-first router failed, falling back to AI path'
        );
      }
    }
  }

  // 3) Router: determine intent and mode. Already called above when the
  // deterministic shortcut had to be checked against the thread.
  const routerResult = await routeWithModel();

  // Whether this message is the next line of an ongoing conversation rather
  // than a new request. Decides below that the answer is written with the
  // thread in front of the model instead of picked from the recipe base.
  const isFollowUp = hasThread && routerResult.follow_up === true;

  // The list and plan in front of the model, so "my list" and "this week's
  // meals" are answered from the user's rows in every topic. Read once, only
  // when the model is actually called; a failure leaves it out, never the answer.
  let promptContext: Record<string, unknown> | undefined;
  let promptContextLoaded = false;
  const loadPromptContext = async (): Promise<Record<string, unknown> | undefined> => {
    if (promptContextLoaded) return promptContext;
    promptContextLoaded = true;
    try {
      const ctx = getAppContext(
        (fridgeSnapshot.items ?? []).map((item) => ({ id: item.id, name: item.name, quantity: item.qty ?? null, unit: item.unit || null }))
      );
      promptContext = await promptAppContext(ctx, { usuals: topic === 'shopping' || routerResult.mode === 'shopping_list' });
    } catch (contextError: any) {
      logger.warn({ requestId, userId, error: contextError?.message }, 'App context for the prompt could not be built');
      promptContext = undefined;
    }
    return promptContext;
  };

  // A topic that has no recipe intent (Activity) never takes the recipe path:
  // "training plan for a month" read as recipe_suggest would otherwise hit the
  // DB fast path and answer with a recipe card (9 Oct). Downgrade to text and
  // let the topic prompt answer, or say the question is outside the topic.
  if (topic && routerResult.mode === "recipe_suggest" && !intentAllowedForTopic(topic, "RECIPE_SUGGEST_FROM_INVENTORY")) {
    logger.info({ requestId, userId, topic, routerIntent: routerResult.intent_label }, "Topic has no recipe intent - downgrading recipe_suggest to inventory_help");
    routerResult.mode = "inventory_help";
  }

  const isOnlyInventory =
    routerResult.constraints?.only_inventory === true ||
    routerResult.intent_label === "RECIPE_ONLY_WHAT_I_HAVE" ||
    messageRequestsOnlyInventory(userMessage);

  // The ingredients the user explicitly named, in their own words and in
  // English, plus the products they hand-picked in the app. Every premium answer
  // below leaves through `sendPremiumResponse`, which refuses to serve a recipe
  // card that does not contain them.
  const requestedIngredients = withSelectedProducts(
    collectRequestedIngredients(routerResult.entities),
    focusIngredients
  );

  // One more attempt at the same question with the misses stated as REQUIRED.
  // The DB is deliberately not consulted again: it already produced (or
  // failed to produce) a candidate, so this is a pure generation.
  const regenerateWithRequired = async (
    required: RequestedIngredient[]
  ): Promise<any | null> => {
    try {
      const raw = await generateHoloResponse({
        user_message: userMessage,
        router_result: routerResult,
        user_profile: userProfile,
        fridge_snapshot: fridgeSnapshot,
        language,
        onlyInventory: isOnlyInventory,
        focusIngredients: focusIngredients.length > 0 ? focusIngredients : undefined,
        requiredIngredients: requiredIngredientLabels(required),
        recent_turns: recentTurns,
        maxOutputTokens: generatorMaxTokens(routerResult.mode),
        userId,
        topicContext,
        appContext: await loadPromptContext(),
      });
      const parsed = safeJsonParse(raw);
      if (!parsed.ok) return null;
      normalizeResponsePayload(parsed.value);
      const validated = HoloChatResponseSchema.safeParse(parsed.value);
      if (!validated.success) return null;
      const data = isOnlyInventory
        ? sanitizeOnlyInventoryResponse(validated.data)
        : validated.data;
      // Regenerated recipes are invented, so they have no photo in our DB.
      return stripAiRecipeImages(data);
    } catch (regenerateError: any) {
      logger.warn(
        { requestId, userId, error: regenerateError?.message },
        'Requested-ingredient regeneration failed'
      );
      return null;
    }
  };

  /** One more answer when every recipe broke the diet or allergies (4 Dec 2026). */
  const regenerateForDiet = async (broken: string[]): Promise<any | null> => {
    if (!planningContext) return null;
    try {
      const raw = await generateHoloResponse({
        user_message: userMessage,
        router_result: routerResult,
        user_profile: planningContext.userProfile,
        fridge_snapshot: planningContext.fridgeSnapshot,
        language,
        onlyInventory: isOnlyInventory,
        focusIngredients: focusIngredients.length > 0 ? focusIngredients : undefined,
        dietViolation: broken,
        recent_turns: recentTurns,
        maxOutputTokens: generatorMaxTokens(routerResult.mode),
        userId,
        topicContext,
        appContext: await loadPromptContext(),
      });
      const parsed = safeJsonParse(raw);
      if (!parsed.ok) return null;
      normalizeResponsePayload(parsed.value);
      const validated = HoloChatResponseSchema.safeParse(parsed.value);
      if (!validated.success) return null;
      const data = isOnlyInventory ? sanitizeOnlyInventoryResponse(validated.data) : validated.data;
      return stripAiRecipeImages(data);
    } catch (err: any) {
      logger.warn({ requestId, userId, error: err?.message }, 'Diet regeneration failed');
      return null;
    }
  };

  /**
   * The single exit for a premium answer: enforce the requested-ingredient
   * invariant, remember the turn, then hand the payload back to be sent.
   */
  const sendPremiumResponse = async (
    data: any,
    meta: Record<string, unknown>
  ): Promise<MainChatResult> => {
    let open: Parameters<typeof onList>[1] | null = null;
    if (promptContextLoaded && appContext) {
      const list = await (appContext as AppContext).shoppingList();
      if (list.status !== 'unavailable') open = list.data.open;
    }
    const enforced = await enforceRequestedIngredients({
      // Activity is a text-only chat: whatever path produced the answer, no
      // recipe card or action leaves through here.
      data: withoutListedItems(stripCardsForTopic(topic, data), open),
      requested: requestedIngredients,
      language,
      regenerate: regenerateWithRequired,
      logContext: { requestId, userId },
    });
    // 4 Dec 2026 (Mariia): a recipe that breaks the diet or an allergy never reaches
    // the user. One more try with the rule spelled out; then an honest line instead.
    if (planningContext) {
      const profile = planningContext.userProfile;
      const before = recipeCardCount(enforced.data);
      const broken = dropCardsBreakingProfile(enforced.data, profile, language);
      if (broken.length > 0) {
        logger.warn({ requestId, userId, diet: profile.diet, broken }, 'Recipe card broke the diet or allergies; removed');
        if (before > 0 && recipeCardCount(enforced.data) === 0) {
          const retried = await regenerateForDiet(broken);
          if (retried && recipeCardCount(retried) > 0 && dropCardsBreakingProfile(retried, profile, language).length === 0) {
            enforced.data = retried;
          } else {
            enforced.data.message_short = dietMissMessage(language);
            if (Array.isArray(enforced.data.actions)) {
              enforced.data.actions = enforced.data.actions.filter((a: any) => a?.type === 'another_recipe');
            }
          }
        }
      }
    }
    await applyRecipeCardNutrition(enforced.data, userId);
    // 4 Dec 2026: each card shows its own library photo, Holo's art only when there is none.
    await applyRecipeCardPhotos(enforced.data, language);
    await rememberTurn(enforced.data);
    return {
      data: enforced.data,
      meta: {
        ...meta,
        processingTimeMs: Date.now() - startTime,
        ...(enforced.guard ? { ingredientGuard: enforced.guard } : {}),
      },
    };
  };

  // POST-ROUTER GUARD. Defence in depth behind the pre-router: if the model
  // still labels an inventory-state question as a recipe request, override it
  // and answer deterministically. A hit here means the pre-router let the
  // message through, so it is logged to track the router's error rate.
  if (routerResult.mode === 'recipe_suggest') {
    const misroutedQuery = detectInventoryStateQuery(userMessage);
    if (misroutedQuery && deterministicFitsTopic(misroutedQuery.intentKey)) {
      logger.warn({
        requestId,
        userId,
        routerIntent: routerResult.intent_label,
        routerConfidence: routerResult.confidence,
        overrideTo: misroutedQuery.intentKey,
        kind: misroutedQuery.kind,
      }, 'Router misrouted inventory-state question to recipe_suggest - overriding to inventory_help');

      try {
        const deterministic = await buildDeterministicResponse({
          userId,
          language,
          userMessage,
          clientMessageId,
          requestId,
          forcedIntentKey: misroutedQuery.intentKey,
          shoppingListId: requestedShoppingListId,
          topic,
        });

        return await sendPremiumResponse(deterministic.data, {
          plan: userPlan,
          model: 'deterministic',
          requestId,
          intentKey: deterministic.intentKey,
          actionTypes: deterministic.actionTypes,
          routerOverride: 'recipe_suggest_to_inventory_help',
        });
      } catch (overrideError: any) {
        logger.warn(
          { requestId, userId, error: overrideError?.message },
          'Router override failed, continuing with AI path'
        );
      }
    }
  }

  // The user described what they ate or cooked, with amounts ("50 g oats, 1
  // egg, 40 g protein powder… for the two of us"). The router only extracted
  // the structure; the numbers are computed here from the nutrition databases
  // and come back as a confirmable meal card, exactly like a photographed
  // meal. The generator never sees this turn, so it cannot invent a calorie.
  // Anything that fails here — a provider outage, an empty sentence — falls
  // through to the ordinary answer rather than costing the turn.
  //
  // A change to the meal Holo just showed ("half of each", "without avocado")
  // goes first: it edits that card's own rows, so the numbers move only by
  // the change instead of being looked up again and drifting. An amount of the
  // whole dish ("3 spoons of this", "half of the full dish") is read in code
  // and wins over the router, which can take it for a new typed meal and drop
  // the card's other foods.
  const routerOps = mealAdjustOps(routerResult.meal_adjust);
  const saysDishAmount = lastAnswerShowedMealCard(recentTurns) && dishPortionFromText(userMessage) != null;
  if (routerOps || saysDishAmount) {
    try {
      const card = await getLastMealCard(userId, activeConversationId);
      const rows = saysDishAmount ? cardRows(card) : null;
      const whole = rows ? wholeDishOps(userMessage, rows) : null;
      const adjustOps = whole?.ops ?? routerOps;
      const answer = card && adjustOps
        ? await respondToMealAdjust({
            userId,
            userMessage,
            card,
            ops: adjustOps,
            language,
            languageName,
            conversationTurns: recentTurns,
            userProfile,
            notes: whole?.said ? [whole.said] : undefined,
          })
        : null;
      if (answer && adjustOps) {
        logger.info(
          { requestId, userId, changes: adjustOps.length, wholeDish: Boolean(whole), unresolved: answer.unresolved.length },
          'Meal card adjusted from its own rows'
        );
        return await sendPremiumResponse(answer.data, {
          plan: userPlan,
          model: answer.model,
          requestId,
          intent: routerResult.intent_label,
          confidence: routerResult.confidence,
          mealAdjust: true,
          followUp: isFollowUp || undefined,
        });
      }
    } catch (adjustError: any) {
      logger.warn(
        { requestId, userId, error: adjustError?.message },
        'Meal card could not be adjusted, continuing with the ordinary answer'
      );
    }
  }

  const typedMeal = typedMealFromRouter(routerResult);
  if (typedMeal) {
    try {
      const answer = await respondToTypedMeal({
        userId,
        userMessage,
        typed: typedMeal,
        language,
        languageName,
        conversationTurns: recentTurns,
        userProfile,
      });
      logger.info(
        { requestId, userId, items: typedMeal.items.length, servings: typedMeal.servings, unresolved: answer.unresolved.length },
        'Typed meal computed from the nutrition databases'
      );
      return await sendPremiumResponse(answer.data, {
        plan: userPlan,
        model: answer.model,
        requestId,
        intent: routerResult.intent_label,
        confidence: routerResult.confidence,
        typedMeal: true,
        followUp: isFollowUp || undefined,
      });
    } catch (typedMealError: any) {
      logger.warn(
        { requestId, userId, error: typedMealError?.message },
        'Typed meal could not be computed, continuing with the ordinary answer'
      );
    }
  }

  // When the user asks for a SPECIFIC named dish (e.g. "cherry vareniki"),
  // we must GENERATE that exact dish with AI instead of serving an unrelated
  // recipe from our base. Our DB matcher keys off inventory keywords and may
  // return a different dish, so we bypass the DB paths for specific requests.
  const wantsSpecificDish =
    typeof routerResult.entities?.specific_dish === "string" &&
    routerResult.entities.specific_dish.trim().length > 0;

  console.log(`[HoloChat] Intent: ${routerResult.intent_label}, Mode: ${routerResult.mode}, Confidence: ${routerResult.confidence}${isOnlyInventory ? ', ONLY_INVENTORY mode' : ''}`);

  // 3.5) If recipe mode, search our recipes database first
  const routerFocusItems = routerResult.entities?.focus_items || [];
  const hasFocusItems = routerFocusItems.length > 0;
  // The matcher can only verify names against our English recipe data, so the
  // router's English aliases travel with the user's own wording. Without them
  // a request like "з тофу" yields no keyword at all and the focus filter
  // silently stands down — which is how a tofu request got a chicken recipe.
  const focusItemsForDb = [
    ...routerFocusItems,
    ...(routerResult.entities?.focus_items_en || []),
  ];
  // Only when the requested items are verifiable against our English recipe
  // data can the matcher guarantee a candidate actually contains them.
  const focusIsEnforceable = hasEnforceableFocus(focusItemsForDb);
  // The router reads only the message and the thread, so the diet, allergies
  // and dislikes saved in Profile have to reach the base picks from here.
  const savedProfile = {
    diet: userProfile.diet,
    allergies: userProfile.allergies,
    dislikes: userProfile.dislikes,
  };
  let dbRecipes: MatchedRecipe[] = [];
  if (routerResult.mode === "recipe_suggest") {
    try {
      dbRecipes = await matchRecipesFromDB(fridgeSnapshot, language, {
        limit: 8,
        cuisine: routerResult.constraints?.cuisine || null,
        diet: routerResult.constraints?.diet || null,
        maxTime: routerResult.constraints?.time_limit_min || null,
        focusItems: hasFocusItems ? focusItemsForDb : null,
        profile: savedProfile,
      });
      console.log(`[HoloChat] Matched ${dbRecipes.length} recipes from DB (top score: ${dbRecipes[0]?.match_score ?? 0})`);

      // Fallback: for generic recipe requests (NOT "from my ingredients"),
      // if inventory keyword matching found nothing (common for non-English
      // inventories), still serve real base recipes instead of generating.
      // Skipped when the user named specific ingredients: this path applies
      // no ingredient filter, so it would answer "watermelon and bread"
      // with an arbitrary high-quality recipe.
      if (dbRecipes.length === 0 && !isOnlyInventory && !wantsSpecificDish && !focusIsEnforceable) {
        dbRecipes = await getFallbackRecipesFromDB(fridgeSnapshot, language, {
          limit: 8,
          cuisine: routerResult.constraints?.cuisine || null,
          diet: routerResult.constraints?.diet || null,
          maxTime: routerResult.constraints?.time_limit_min || null,
          mealType: routerResult.constraints?.meal_type || null,
          profile: savedProfile,
        });
        console.log(`[HoloChat] Base fallback returned ${dbRecipes.length} recipes from DB`);
      }
    } catch (err: any) {
      console.warn("[HoloChat] DB recipe matching failed, AI will generate:", err?.message);
    }
  }

  // 4) If we have DB recipe matches, build the response directly (fast path — no AI call).
  //    Use DB recipes for both general and ingredient-specific requests.
  //    Only skip DB when user explicitly asks to CREATE/GENERATE a new recipe.
  // Serve from our recipe database for ALL recipe requests (breakfast, lunch,
  // dinner, specific/special dishes, etc.). Only generate a fresh recipe with
  // AI when the user explicitly asks for one from THEIR ingredients — or when
  // the message continues a conversation: "make it for four", "but I used oats
  // and protein powder" are about the dish already on the table, and a random
  // base recipe in reply is how a correction got answered with a stranger's
  // pancakes. "Another one" is the exception: a fresh pick from the base is
  // exactly what it asks for.
  const followUpNeedsModel = isFollowUp && routerResult.intent_label !== "RECIPE_REGENERATE_ANOTHER";
  if (dbRecipes.length > 0 && routerResult.mode === "recipe_suggest" && !isOnlyInventory && !wantsSpecificDish && !followUpNeedsModel) {
    // Pick a random recipe from the top candidates to add variety. When the
    // user named ingredients, take the best match instead so the answer is
    // reproducible and the strongest candidate always wins.
    const poolSize = focusIsEnforceable ? 1 : Math.min(dbRecipes.length, 5);
    const bestRecipe = dbRecipes[Math.floor(Math.random() * poolSize)];
    const difficultyMap: Record<string, string> = {
      easy: "beginner", medium: "intermediate", hard: "pro",
      beginner: "beginner", intermediate: "intermediate", pro: "pro",
    };
    const difficulty = difficultyMap[bestRecipe.difficulty?.toLowerCase()] || "intermediate";

    // Build card directly from DB data
    const useIngs = bestRecipe.translated_ingredients || bestRecipe.ingredients;
    const origIngs = bestRecipe.ingredients;
    const useSteps = bestRecipe.translated_steps || bestRecipe.steps;
    const useTitle = bestRecipe.translated_title || bestRecipe.title;

    // Build a mapping from English ingredient name -> translated name
    const engToTranslated = new Map<string, string>();
    if (bestRecipe.translated_ingredients && origIngs) {
      for (let i = 0; i < origIngs.length; i++) {
        const eng = (origIngs[i]?.name || "").toLowerCase();
        const trans = bestRecipe.translated_ingredients[i]?.name;
        if (eng && trans) engToTranslated.set(eng, trans);
      }
    }

    // The matcher reports matched/missing ingredients by English name only, so
    // find the row it came from to recover the amount the recipe actually calls for.
    const findIngIndex = (engName: string): number => {
      const lower = engName.toLowerCase();
      const exact = origIngs.findIndex((o) => (o.name || "").toLowerCase() === lower);
      if (exact >= 0) return exact;
      return origIngs.findIndex((o) => {
        const n = (o.name || "").toLowerCase();
        return n !== "" && (n.includes(lower) || lower.includes(n));
      });
    };

    // Helper: resolve an English ingredient name to its translated version
    const translateIng = (engName: string): string => {
      const direct = engToTranslated.get(engName.toLowerCase());
      if (direct) return direct;
      // Fuzzy: find a translated ingredient whose English original contains this name
      for (const [eng, trans] of engToTranslated.entries()) {
        if (eng.includes(engName.toLowerCase()) || engName.toLowerCase().includes(eng)) {
          return trans;
        }
      }
      // If we have translated_ingredients, try matching by index via useIngs
      const idx = findIngIndex(engName);
      if (idx >= 0 && useIngs[idx]) return useIngs[idx].name;
      return engName;
    };

    // Card ingredients keep the recipe's own quantity and unit, taken from the
    // translated row when there is one so the unit is localized too.
    const describeIng = (engName: string): string => {
      const idx = findIngIndex(engName);
      const source = idx >= 0 ? useIngs[idx] || origIngs[idx] : null;
      return formatIngredientWithAmount(
        translateIng(engName),
        source?.quantity,
        source?.unit
      );
    };

    const recipeCard: any = {
      type: "recipe" as const,
      recipe_id: bestRecipe.recipe_id,
      image_url: bestRecipe.image_url,
      title: useTitle,
      time_min: bestRecipe.total_time_minutes || 30,
      difficulty,
      servings: bestRecipe.servings || 2,
      calories: bestRecipe.calories || null,
      total_weight_g: bestRecipe.total_weight_g || null,
      protein: bestRecipe.protein || null,
      carbs: bestRecipe.carbs || null,
      fats: bestRecipe.fats || null,
      why_this: "",
      ingredients_have: bestRecipe.matched_inventory.map(describeIng),
      ingredients_need_to_buy: bestRecipe.missing_ingredients.map(describeIng),
      steps_short: (Array.isArray(useSteps) ? useSteps : []).slice(0, 8).map((s: any) =>
        typeof s === "string" ? s : s.description || s.text || JSON.stringify(s)
      ),
      tips: [],
    };

    // Ensure minimum 2 steps (schema requirement)
    if (recipeCard.steps_short.length < 2) {
      recipeCard.steps_short = [recipeCard.steps_short[0] || useTitle, useTitle];
    }
    // Trim steps to max 140 chars
    recipeCard.steps_short = recipeCard.steps_short.map((s: string) =>
      s.length > 140 ? s.substring(0, 137) + "..." : s
    );

    // Only the intro sentence is generated here — the card above is already
    // final. The card is the sole source: given the raw user message the
    // model described the dish that was asked for rather than the one being
    // sent, so the writer sees the chosen title and ingredients, nothing else.
    let messageShort = useTitle;
    try {
      const cardIngredients = [
        ...recipeCard.ingredients_have,
        ...recipeCard.ingredients_need_to_buy,
      ];
      const sentence = await writeRecipeIntroSentence({
        title: useTitle,
        ingredients: cardIngredients,
          languageName,
        userId,
        intent: routerResult.intent_label,
      });
      if (sentence) messageShort = sentence;
    } catch (msgErr: any) {
      console.warn("[HoloChat] AI message generation failed, using title:", msgErr?.message);
    }

    if (!recipeCard.why_this) {
      // why_this has a tighter ceiling than message_short.
      recipeCard.why_this = clampSentence(messageShort, 180);
    }

    const directResponse = {
      mode: "recipe_suggest" as const,
      message_short: messageShort,
      grounding: {
        used_from_inventory: bestRecipe.matched_inventory,
        expiring_soon_used: bestRecipe.uses_expiring,
        missing_items: bestRecipe.missing_ingredients,
      },
      cards: [recipeCard],
      actions: [],
    };

    console.log(`[HoloChat] Built recipe card directly from DB: ${bestRecipe.recipe_id} "${useTitle}"`);

    return await sendPremiumResponse(directResponse, {
      plan: "premium",
      model: "db-direct",
      intent: routerResult.intent_label,
      confidence: routerResult.confidence,
      dbRecipesMatched: dbRecipes.length,
    });
  }

  // 5) No DB recipes matched (or user asked for specific recipe) — AI generation.
  const model = effectivePrimaryModel();
  const aiHasDbRecipes = hasFocusItems && dbRecipes.length > 0 && !wantsSpecificDish && !followUpNeedsModel;
  console.log(`[HoloChat] ${isOnlyInventory ? 'ONLY_INVENTORY: generating from user ingredients' : wantsSpecificDish ? `SPECIFIC_DISH: generating "${routerResult.entities?.specific_dish}"` : followUpNeedsModel ? 'FOLLOW_UP: answering within the conversation' : aiHasDbRecipes ? 'User requested specific recipe, AI picks from DB' : 'No DB recipes'}, using AI model: ${model}`);
  
  // A limit or a failed AI service: no model answer this time.
  const noModelAnswer = (err: unknown): null => {
    if (!aiCouldNotAnswer(err)) throw err;
    logger.warn({ requestId, userId, reason: (err as any)?.reason ?? (err as any)?.code }, 'Generator could not answer');
    return null;
  };

  const rawResponse = await generateHoloResponse({
    user_message: userMessage,
    router_result: routerResult,
    user_profile: userProfile,
    fridge_snapshot: fridgeSnapshot,
    language,
    onlyInventory: isOnlyInventory,
    database_recipes: aiHasDbRecipes ? dbRecipes : undefined,
    focusIngredients: focusIngredients.length > 0 ? focusIngredients : undefined,
    recent_turns: recentTurns,
    maxOutputTokens: generatorMaxTokens(routerResult.mode),
    userId,
    topicContext,
    appContext: await loadPromptContext(),
  }).catch(noModelAnswer);

  // Holo says the limit is used up and will renew; nothing is stored.
  if (rawResponse === null) {
    return {
      data: createLimitReachedResponse(language),
      meta: { processingTimeMs: Date.now() - startTime, plan: 'premium', model, limitReached: true },
    };
  }

  // 6) Validate with Zod
  console.log("[HoloChat] Raw response length:", rawResponse.length);
  
  const parsed = safeJsonParse(rawResponse);
  if (parsed.ok) {
    normalizeResponsePayload(parsed.value);
    const validated = HoloChatResponseSchema.safeParse(parsed.value);
    if (validated.success) {
      let responseData = isOnlyInventory
        ? sanitizeOnlyInventoryResponse(validated.data)
        : validated.data;
      // Pure AI generation has no DB photo — drop bogus image_url so the app
      // uses the Holo chef fallback instead of showing an empty image box.
      if (!aiHasDbRecipes) {
        responseData = stripAiRecipeImages(responseData);
      }
      console.log("[HoloChat] Validation successful for mode:", responseData.mode);
      return await sendPremiumResponse(responseData, {
        plan: 'premium',
        model,
        intent: routerResult.intent_label,
        confidence: routerResult.confidence,
        onlyInventory: isOnlyInventory || undefined,
        followUp: isFollowUp || undefined,
      });
    }
    console.warn("[HoloChat] Validation failed:", JSON.stringify(validated.error.errors, null, 2));
  } else {
    console.warn("[HoloChat] JSON parse failed:", parsed.error);
  }

  // 7) Repair once if needed
  console.log("[HoloChat] Attempting repair...");
  // A broken answer whose repair cannot run still gets the deterministic answer (8).
  const repairedRaw = await repairOnce({
    invalid_output: rawResponse,
    required_mode: routerResult.mode,
    language,
    maxOutputTokens: generatorMaxTokens(routerResult.mode),
    userId,
    intent: routerResult.intent_label,
  }).catch(noModelAnswer);

  const repairedParsed = repairedRaw === null ? { ok: false as const, error: 'repair could not run' } : safeJsonParse(repairedRaw);
  if (repairedParsed.ok) {
    normalizeResponsePayload(repairedParsed.value);
    const repairedValidated = HoloChatResponseSchema.safeParse(repairedParsed.value);
    if (repairedValidated.success) {
      let responseData = isOnlyInventory
        ? sanitizeOnlyInventoryResponse(repairedValidated.data)
        : repairedValidated.data;
      if (!aiHasDbRecipes) {
        responseData = stripAiRecipeImages(responseData);
      }
      return await sendPremiumResponse(responseData, {
        plan: 'premium',
        model,
        intent: routerResult.intent_label,
        confidence: routerResult.confidence,
        repaired: true,
        onlyInventory: isOnlyInventory || undefined,
      });
    }
  }

  // 8) Both validation and repair failed. This is our formatting problem, so
  // answer the same question through the deterministic pipeline rather than
  // asking the user to reword it.
  console.error("[HoloChat] Repair failed, falling back to deterministic pipeline");
  try {
    const deterministic = await buildDeterministicResponse({
      userId,
      language,
      userMessage,
      clientMessageId,
      requestId,
      shoppingListId: requestedShoppingListId,
      topic,
    });

    // A HELP landing means the patterns did not recognise the question, so the
    // deterministic pipeline has nothing to say about it. A generic "I can help
    // you manage your items" would read as a non-answer; apologize instead.
    if (deterministic.intentKey === 'HELP' || deterministic.intentKey === 'fallback') {
      logger.warn(
        { requestId, userId, model },
        'AI response unparseable and deterministic pipeline did not recognise the question'
      );
      return {
        data: createServerErrorResponse(language),
        meta: {
          processingTimeMs: Date.now() - startTime,
          plan: 'premium',
          model,
          fallback: true,
        }
      };
    }

    logger.warn(
      { requestId, userId, intentKey: deterministic.intentKey, model },
      'AI response unparseable after repair - served deterministic answer'
    );

    return await sendPremiumResponse(deterministic.data, {
      plan: 'premium',
      model: 'deterministic',
      requestId,
      intentKey: deterministic.intentKey,
      actionTypes: deterministic.actionTypes,
      formatFallback: true,
    });
  } catch (deterministicError: any) {
    logger.error(
      { requestId, userId, error: deterministicError?.message },
      'Deterministic fallback also failed after format failure'
    );
  }

  // 9) Nothing worked. Apologize without blaming the user's phrasing.
  return {
    data: createServerErrorResponse(language),
    meta: {
      processingTimeMs: Date.now() - startTime,
      plan: 'premium',
      model,
      fallback: true
    }
  };
}
