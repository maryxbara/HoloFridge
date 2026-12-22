/**
 * Holo Intent Router Service
 * Routes user messages to appropriate intent/mode using GPT-4o-mini
 */

import { z } from "zod";
import { callResponsesAPI } from "./openaiResponseClient.js";
import type { RouterResult, HoloMode, HoloIntentLabel } from "../types/holoIntent.js";
import { safeJsonParse } from "../utils/json.js";
import { clipToTokens, estimateTokens, lastAnswerShowedMealCard, MEAL_CARD_NOTE, measuredPromptTokens, promptTokenBudget, ROUTER_TURN_LIMITS, tailTurnsForPrompt } from "./holoScopedContext.js";

const RouterResultSchema = z.object({
  intent_label: z.string(),
  mode: z.enum(["recipe_suggest", "shopping_list", "storage_advice", "cooking_howto", "inventory_help"]),
  confidence: z.number().min(0).max(1),
  constraints: z.object({
    only_inventory: z.boolean().optional(),
    time_limit_min: z.number().nullable().optional(),
    servings: z.number().nullable().optional(),
    diet: z.string().nullable().optional(),
    avoid: z.array(z.string()).optional(),
    equipment_required: z.array(z.string()).optional(),
    budget_level: z.enum(["low", "mid", "high"]).nullable().optional(),
    cuisine: z.string().nullable().optional(),
    meal_type: z.string().nullable().optional()
  })
    // The model writes `"constraints": null` for a message with nothing to
    // extract ("why beef?"). That used to fail validation and drop the whole
    // route to the recipe fallback, which answered a question with a recipe card.
    .nullable()
    .optional()
    .transform((value) => value ?? {}),
  entities: z.object({
    focus_items: z.array(z.string()).optional(),
    /** Same ingredients as focus_items, English names, same order. */
    focus_items_en: z.array(z.string()).optional(),
    mentioned_missing_items: z.array(z.string()).optional(),
    specific_dish: z.string().nullable().optional()
  })
    .nullable()
    .optional()
    .transform((value) => value ?? {}),
  /** True when the message continues the thread in recent_turns rather than opening a new request. */
  follow_up: z.boolean().nullable().optional().transform((value) => value ?? undefined),
  /**
   * What the user says they ate or cooked, with amounts, when they spell it
   * out. Structure only — the server grounds every entry against the nutrition
   * databases and computes the numbers; the schema has no kcal or macro field.
   */
  meal_log: z
    .object({
      items: z
        .array(
          z.object({
            name: z.string().trim().min(1).max(80),
            name_en: z.string().trim().min(1).max(80),
            name_generic: z.string().trim().max(80).nullable().optional(),
            amount: z.number().positive().max(100000),
            unit: z.enum(["g", "ml", "pcs", "tbsp", "tsp", "cup", "slice"])
          })
        )
        .max(12),
      servings: z.number().positive().max(20).nullable().optional(),
      cooked_weight_g: z.number().positive().max(100000).nullable().optional()
    })
    .nullable()
    .optional(),
  /**
   * A change to the meal on the last photo-meal card: which row, the eaten
   * share, the eaten grams, what is left of a removed part. Validated and
   * applied by photo/adjust.ts; no kcal or macro field.
   */
  meal_adjust: z
    .object({ items: z.array(z.record(z.unknown())).max(12) })
    .passthrough()
    .nullable()
    .optional()
});

const ROUTER_SYSTEM_PROMPT = `Classify a message to a fridge app's assistant. Return JSON only:
{"intent_label","mode":"recipe_suggest|shopping_list|storage_advice|cooking_howto|inventory_help","confidence":0-1,"constraints":{only_inventory,time_limit_min,servings,diet,avoid[],equipment_required[],budget_level low|mid|high,cuisine,meal_type},"entities":{focus_items[],focus_items_en[],mentioned_missing_items[],specific_dish},"follow_up":bool,"meal_log":null|{items:[{name,name_en,name_generic,amount,unit}],servings,cooked_weight_g}}

Rules:
1. focus_items: each ingredient named, in the user's words, in any language (English, Ukrainian, Russian, Lithuanian, Polish, German, Romanian, Italian, French, Spanish, Dutch, Swedish, Danish, Finnish, Portuguese). focus_items_en: the same in English, same order. "Порадь мені рецепт з тофу." → ["тофу"], ["tofu"], RECIPE_FOCUS_SINGLE_ITEM.
2. specific_dish: only a concrete dish to make ("make me lasagna", "приготуй борщ"), else null; a bare ingredient is a focus_item.
3. only_inventory=true, RECIPE_ONLY_WHAT_I_HAVE: only when limited to their own ingredients ("only what I have", "з того що є"); "a recipe for me" is RECIPE_FROM_INVENTORY.
4. meal_log: what they ATE or COOKED with amounts ("I had 2 eggs and 150 g rice"): per ingredient name (their words), name_en (nutrition-database English, "rolled oats"), name_generic (closest plain everyday food if name_en is unusual, "pickled vegetables", else null), amount, unit g|ml|pcs|tbsp|tsp|cup|slice (whole items pcs); servings only if stated; cooked_weight_g only if the finished dish's weight is stated ("670 g ready"), in g. Then inventory_help, MEAL_DESCRIBED, also when correcting or asking about a meal Holo showed ("per 100 g?"): repeat its full meal_log from recent_turns. Else null; never calories.
5. follow_up=true when the message continues recent_turns: details, corrections, "it", "that", "more", "make it vegan", "for 4", or answers Holo; "[… card: …]" notes are cards Holo showed, "[earlier chat, …]" past chats. False without recent_turns. Keeps the mode: meal correction inventory_help, "for 4" RECIPE_WITH_CONSTRAINTS, "another one" RECIPE_REGENERATE_ANOTHER.
6. No cooking wanted, tips, food waste, storage or shopping habits, grocery costs: storage_advice (STORAGE_WASTE_REDUCTION) or cooking_howto, never recipe_suggest.
7. Meal plans and menus are recipe_suggest (RECIPE_WITH_CONSTRAINTS, several days RECIPE_BATCH_COOK_MEAL_PREP); shopping labels only for a list to BUY.
8. Only what is in stock, expired or expiring: inventory_help; recipe_suggest needs a wish to cook ("cook with what's expiring" RECIPE_USE_EXPIRING_SOON).

intent_label, one of:
RECIPE_FROM_INVENTORY RECIPE_WITH_CONSTRAINTS RECIPE_USE_EXPIRING_SOON RECIPE_FOCUS_SINGLE_ITEM RECIPE_BY_CUISINE RECIPE_BY_MEAL_TYPE RECIPE_ONE_POT_MIN_DISHES RECIPE_KID_FRIENDLY RECIPE_HIGH_PROTEIN RECIPE_LOW_CALORIE RECIPE_DIET_RESTRICTION RECIPE_ONLY_WHAT_I_HAVE RECIPE_LEFTOVERS_REMIX RECIPE_BATCH_COOK_MEAL_PREP RECIPE_EQUIPMENT_ONLY RECIPE_SNACK RECIPE_DESSERT RECIPE_NO_COOK RECIPE_DRINK_SMOOTHIE RECIPE_REGENERATE_ANOTHER RECIPE_COMPARE_OPTIONS RECIPE_STEP_BY_STEP_COOK_MODE
SHOPPING_LIST_FOR_RECIPE SHOPPING_LIST_WEEKLY_PLAN SHOPPING_LIST_RESTOCK_ESSENTIALS SHOPPING_LIST_BUDGET SHOPPING_LIST_HEALTHY SHOPPING_LIST_SUBSTITUTIONS SHOPPING_LIST_GROUP_BY_AISLE SHOPPING_LIST_PREVENT_WASTE SHOPPING_LIST_EVENT_PARTY SHOPPING_LIST_AUTO_LOW_STOCK
STORAGE_HOW_TO_STORE_ITEM STORAGE_WHERE_TO_PLACE_ITEM STORAGE_HOW_LONG_IT_LASTS STORAGE_CAN_I_FREEZE_THIS STORAGE_BEST_CONTAINER_WRAP STORAGE_OPENED_VS_UNOPENED STORAGE_LEFTOVER_STORAGE STORAGE_FRIDGE_ORGANIZATION STORAGE_WHAT_EXPIRES_NEXT STORAGE_WASTE_REDUCTION STORAGE_DEFROSTING
COOKING_HOW_TO_COOK_ITEM COOKING_TEXTURE_TROUBLESHOOT COOKING_SEASONING_IDEAS COOKING_SUBSTITUTIONS COOKING_SCALE_PORTIONS COOKING_TIME_TEMP_GUIDE COOKING_SAUCES_FROM_STAPLES COOKING_METHOD_SELECTION COOKING_FOOD_SAFETY
INVENTORY_ADD_ITEM INVENTORY_EDIT_QUANTITY INVENTORY_MARK_OPENED INVENTORY_CONSUME_ITEM INVENTORY_DISCARD_WASTE INVENTORY_SET_EXPIRY INVENTORY_SUGGEST_RESTOCK INVENTORY_MEAL_PLAN_FROM_INVENTORY APP_HELP_HOW_TO_USE MEAL_DESCRIBED`;
// Provider count; update after editing the prompt (scripts/measure-prompt-tokens.ts).
measuredPromptTokens(ROUTER_SYSTEM_PROMPT, 1106);

/**
 * The router prompt for a thread whose last answer showed a meal card: the
 * same prompt plus `meal_adjust`, which turns "half of each" or "no yolks"
 * into changes the server applies to that card's rows (photo/adjust.ts).
 * Only these threads pay for the rule; every other message keeps the full
 * room for its last exchange.
 */
const ROUTER_MEAL_CARD_PROMPT = ROUTER_SYSTEM_PROMPT.replace(
  "servings,cooked_weight_g}}",
  "servings,cooked_weight_g},\"meal_adjust\":null|{items:[]}}"
).replace(
  "\n5. follow_up",
  "\n4b. Instead of meal_log when they ate less or left a part out of the last \"[photo meal card: …]\" (\"half of each\", \"no avocado\", \"70% of the salad\", \"no yolks\"): meal_adjust items {name (\"*\" all),share of the dish 0-1,grams if stated,replace_en,replace_name: what remains (\"egg white\") or null}, meal_log null, MEAL_DESCRIBED. Else meal_adjust null.\n5. follow_up"
);
// Provider count; update after editing the prompt (scripts/measure-prompt-tokens.ts).
measuredPromptTokens(ROUTER_MEAL_CARD_PROMPT, 1216);

/** The router prompt for this thread; see ROUTER_MEAL_CARD_PROMPT. */
export function routerPromptFor(turns: ReadonlyArray<{ role: string; content: string }> | undefined): string {
  return lastAnswerShowedMealCard(turns) ? ROUTER_MEAL_CARD_PROMPT : ROUTER_SYSTEM_PROMPT;
}

/**
 * Route user intent on gpt-4o-mini (task `chat_route`), with the primary
 * behind it. Neither the profile nor the fridge summary is sent: the router
 * prompt reads neither, and the generator that does gets them.
 */
export async function routeIntent(params: {
  user_message: string;
  language?: string;
  /** Prior turns of this conversation, oldest first, already clamped. */
  recent_turns?: Array<{ role: "user" | "assistant"; content: string }>;
  userId: string;
}): Promise<RouterResult> {
  const hasThread = (params.recent_turns?.length ?? 0) > 0;
  const systemPrompt = routerPromptFor(params.recent_turns);
  // In a meal thread the card note goes first in its turn, so every clip
  // below keeps the meal rather than the opening of Holo's sentence.
  const source = systemPrompt === ROUTER_MEAL_CARD_PROMPT
    ? params.recent_turns!.map((turn) => {
        const at = turn.content.indexOf(MEAL_CARD_NOTE);
        return at > 0 ? { ...turn, content: `${turn.content.slice(at)} ${turn.content.slice(0, at).trim()}` } : turn;
      })
    : params.recent_turns;
  let turns = hasThread ? tailTurnsForPrompt(source, ROUTER_TURN_LIMITS) : [];
  let message = params.user_message;
  const payload = () =>
    JSON.stringify({
      user_message: message,
      language: params.language ?? null,
      recent_turns: turns.length > 0 ? turns : null
    });
  const budget = promptTokenBudget(systemPrompt);
  const over = () => estimateTokens(systemPrompt) + estimateTokens(payload()) > budget;
  // Older turns go first when over budget; the last exchange always stays, since
  // without it a follow-up cannot be told from a new request. Then the last
  // exchange is cut to its opening lines, and only then a page-long message.
  while (turns.length > 2 && over()) turns = turns.slice(1);
  if (over()) turns = turns.map((turn) => ({ ...turn, content: clipToTokens(turn.content, 60) }));
  if (over()) {
    const room = budget - estimateTokens(systemPrompt) - (estimateTokens(payload()) - estimateTokens(JSON.stringify(message)));
    message = clipToTokens(message, Math.max(50, room - 2));
  }
  const userContent = payload();

  try {
    const raw = await callResponsesAPI({
      systemPrompt,
      userContent,
      temperature: 0.1,
      // Room for focus_items_en and a described meal of up to twelve entries:
      // a truncated reply parses as invalid JSON and loses the extracted
      // entities entirely. Only replies that carry meal_log use the extra room.
      maxOutputTokens: 700,
      userId: params.userId,
      chatType: "main",
      // The intent is this call's output, so the call's own role is what we attribute.
      intent: "ROUTER",
      task: "chat_route"
    });

    const parsed = safeJsonParse(raw);
    if (!parsed.ok) {
      console.warn("[Router] JSON parse failed:", parsed.error);
      return createFallbackResult(hasThread);
    }

    const validated = RouterResultSchema.safeParse(parsed.value);
    if (!validated.success) {
      console.warn("[Router] Validation failed:", validated.error.errors);
      return createFallbackResult(hasThread);
    }

    return validated.data as unknown as RouterResult;
  } catch (error) {
    console.error("[Router] Error:", error);
    return createFallbackResult(hasThread);
  }
}

/**
 * What to do when the router gave nothing usable. Inside a conversation the
 * message is read as its next line and answered in text: picking a recipe
 * card for "why beef?" is the one outcome the thread must never get. A fresh
 * chat keeps the recipe default, which the DB path serves well.
 */
function createFallbackResult(hasThread: boolean): RouterResult {
  if (hasThread) {
    return {
      intent_label: "APP_HELP_HOW_TO_USE" as HoloIntentLabel,
      mode: "inventory_help" as HoloMode,
      confidence: 0.3,
      constraints: {},
      entities: {},
      follow_up: true
    };
  }
  return {
    intent_label: "RECIPE_FROM_INVENTORY" as HoloIntentLabel,
    mode: "recipe_suggest" as HoloMode,
    confidence: 0.3,
    constraints: {},
    entities: {}
  };
}

