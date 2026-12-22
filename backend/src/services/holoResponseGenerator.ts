/**
 * Holo Response Generator Service
 * Generates structured chat responses on the primary model
 */

import { callResponsesAPI } from "./openaiResponseClient.js";
import type { RouterResult } from "../types/holoIntent.js";
import { compactSnapshotForPrompt, type FridgeSnapshot, type PromptFridgeSnapshot } from "./fridgeSnapshotService.js";
import type { MatchedRecipe } from "./holoPremiumRecipeMatcher.js";
import {
  clipToTokens,
  estimateTokens,
  GENERATOR_TURN_LIMITS,
  measuredPromptTokens,
  promptTokenBudget,
  rememberExactTokens,
  tailTurnsForPrompt,
} from "./holoScopedContext.js";
import { logger } from "../utils/logger.js";

/**
 * Modes whose answers are grounded in what the user actually has. Storage and
 * cooking-technique answers are general knowledge, so the family members'
 * inventories — up to several hundred rows — are left out of those prompts.
 */
const MODES_NEEDING_INVENTORY = new Set<string>([
  "recipe_suggest",
  "shopping_list",
  "inventory_help",
]);

/** A storage or technique answer sees the items asked about, then the most urgent, up to this many. */
const ADVICE_ITEMS_MAX = 10;

/** The matcher returns recipes best first; the model rarely shows more than this many cards. */
const PROMPT_DB_RECIPES_MAX = 3;
const PROMPT_DB_RECIPE_STEPS_MAX = 8;
const PROMPT_DB_RECIPE_STEP_CHARS = 240;

function clip(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed;
}

/** "Chickpeas (400 g)" — the form the card itself uses. */
function ingredientLine(ingredient: { name: string; quantity: number | null; unit: string }): string {
  const amount = [ingredient?.quantity ?? "", ingredient?.unit ?? ""].join(" ").trim();
  return amount ? `${ingredient.name} (${amount})` : ingredient.name;
}

/** A follow-up that names the family fridge still gets the family items. */
const MENTIONS_FAMILY = /famil|родин|сімей|семь|šeim|rodzin/i;

/** Null, empty-string and empty-list profile fields say nothing the model can use. */
function withoutEmptyFields(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value as Record<string, unknown>)) {
    if (field === null || field === undefined || field === "") continue;
    if (Array.isArray(field) && field.length === 0) continue;
    out[key] = withoutEmptyFields(field);
  }
  return out;
}

/**
 * Serialise the payload within `budget` tokens, dropping the least useful
 * context first: family items, older turns, the long tail of the fridge, extra
 * database recipes and their later steps, the selected-products reminder the
 * system prompt already states, then ever shorter turns, fridge and recipes,
 * down to the last turn. The user's own message is shortened only after that.
 */
function fitPayloadToBudget(payload: any, budget: number, totalItems: number): string {
  const fridge = payload.fridge_snapshot;
  const capItems = (max: number) => {
    if (!Array.isArray(fridge?.items) || fridge.items.length <= max) return;
    fridge.items = fridge.items.slice(0, max);
    fridge.items_truncated = `+${Math.max(0, totalItems - max)} more items`;
  };
  const keepTurns = (max: number) => {
    if (Array.isArray(payload.recent_turns) && payload.recent_turns.length > max) {
      payload.recent_turns = payload.recent_turns.slice(-max);
    }
  };
  const app = payload.app_context;
  const capAppList = (max: number) => {
    const open = app?.shopping_list?.open;
    if (!Array.isArray(open) || open.length <= max) return;
    app.shopping_list.open = open.slice(0, max);
    app.shopping_list.open_truncated = "more not shown";
  };
  const capAppPlan = (key: "later" | "missing_this_week", max: number) => {
    const lines = app?.meal_plan?.[key];
    if (Array.isArray(lines) && lines.length > max) app.meal_plan[key] = lines.slice(0, max);
  };
  const trims: Array<() => void> = [
    () => {
      delete fridge.family_items;
      delete fridge.family_items_count;
      delete fridge.family_items_truncated;
    },
    () => keepTurns(4),
    () => {
      capAppPlan("later", 6);
      if (app) delete app.usual_buys;
    },
    () => capItems(25),
    () => capAppList(15),
    () => keepTurns(2),
    () => {
      if (Array.isArray(payload.database_recipes)) payload.database_recipes = payload.database_recipes.slice(0, 2);
    },
    () => {
      for (const recipe of payload.database_recipes ?? []) recipe.steps = recipe.steps.slice(0, 4);
    },
    () => {
      if (typeof payload.schema_hint === "string") {
        payload.schema_hint = payload.schema_hint.replace(SELECTED_PRODUCTS_SCHEMA_HINT, "").replace(/\s+/g, " ").trim();
      }
    },
    () => capItems(12),
    () => {
      capAppList(10);
      capAppPlan("missing_this_week", 8);
      if (app?.meal_plan) delete app.meal_plan.later;
    },
    () => {
      for (const turn of payload.recent_turns ?? []) turn.content = clipToTokens(turn.content, 60);
    },
    () => {
      for (const recipe of payload.database_recipes ?? []) recipe.steps = recipe.steps.slice(0, 2);
    },
    () => capItems(6),
    () => {
      if (Array.isArray(payload.database_recipes)) payload.database_recipes = payload.database_recipes.slice(0, 1);
    },
    () => {
      for (const recipe of payload.database_recipes ?? []) recipe.ingredients = recipe.ingredients.slice(0, 8);
    },
    () => {
      for (const turn of payload.recent_turns ?? []) turn.content = clipToTokens(turn.content, 35);
    },
    () => capItems(4),
    () => capAppList(6),
    () => {
      for (const recipe of payload.database_recipes ?? []) recipe.steps = recipe.steps.map((step: string) => clipToTokens(step, 25));
    },
    () => {
      keepTurns(1);
      if (Array.isArray(fridge?.summary?.expiring_soon)) fridge.summary.expiring_soon = fridge.summary.expiring_soon.slice(0, 2);
    },
    () => {
      for (const turn of payload.recent_turns ?? []) turn.content = clipToTokens(turn.content, 20);
    },
    () => capItems(2),
    () => {
      if (fridge?.summary) fridge.summary.expiring_soon = [];
    },
  ];

  let text = JSON.stringify(payload);
  for (const trim of trims) {
    if (estimateTokens(text) <= budget) break;
    trim();
    text = JSON.stringify(payload);
  }
  // Last of all, only a message longer than a page is shortened.
  if (estimateTokens(text) > budget && typeof payload.user_message === "string") {
    const rest = estimateTokens(text) - estimateTokens(JSON.stringify(payload.user_message));
    payload.user_message = clipToTokens(payload.user_message, Math.max(50, budget - rest - 2));
    text = JSON.stringify(payload);
  }
  return text;
}

function itemsForAdvice(snapshot: PromptFridgeSnapshot, totalItems: number, askedAbout: string[]): PromptFridgeSnapshot {
  const wanted = askedAbout.map((term) => String(term ?? "").trim().toLowerCase()).filter(Boolean);
  const isAsked = (name: string) => {
    const lower = name.toLowerCase();
    return lower.length > 0 && wanted.some((term) => lower.includes(term) || term.includes(lower));
  };
  const asked = snapshot.items.filter((item) => isAsked(item.name));
  const rest = snapshot.items.filter((item) => !isAsked(item.name));
  const items = [...asked, ...rest.slice(0, Math.max(0, ADVICE_ITEMS_MAX - asked.length))];
  const omitted = Math.max(0, totalItems - items.length);
  const { items_truncated: _dropped, ...kept } = snapshot;
  return { ...kept, items, ...(omitted > 0 ? { items_truncated: `+${omitted} more items` } : {}) };
}

function getLanguageNameForPrompt(code: string): string {
  const normalizedFull = (code || "en").trim().toLowerCase();
  const normalized = normalizedFull.split(/[-_]/)[0] || "en";
  const names: Record<string, string> = {
    en: "English",
    ua: "Ukrainian",
    uk: "Ukrainian",
    de: "German",
    fr: "French",
    es: "Spanish",
    it: "Italian",
    pl: "Polish",
    ro: "Romanian",
    lt: "Lithuanian",
    ru: "Russian",
    nl: "Dutch",
    pt: "Portuguese",
    ja: "Japanese",
    zh: "Chinese",
    ko: "Korean",
  };
  return names[normalized] || normalized;
}

/**
 * The generator prompt, in pieces. What every answer needs comes first and is
 * byte-identical across users, modes and languages, so the provider's prompt
 * cache can reuse it; the pieces a mode or a request adds follow, most stable
 * first, and the reply language comes last of all.
 *
 * The core: identity, hard rules, the profile and the response schema.
 */
const GENERATOR_CORE_PROMPT = `You are HOLO, the assistant in the HOLO FRIDGE app.
HARD RULES:
1. Only fridge_snapshot.items are available; others go in ingredients_need_to_buy AND grounding.missing_items. "Only what I have": ingredients_need_to_buy [].
2. message_short: 1-2 sentences, max 280 characters, never cut mid-word.
3. Every word in the LANGUAGE named at the end, except English machine values: mode, card type, difficulty (beginner|intermediate|pro), best_place (fridge|freezer|pantry|counter|room_temperature).
4. user_profile is the user: no allergens or dislikes, respect diet, household_size when no servings given, prefer likes, budget_level, units. Diet and allergies are hard rules in every answer and every turn: nothing in must_avoid, ever, even if the user names it (offer the closest dish that fits). remembered_from_chat is what the user told you before; stay consistent with it. kcal_target and kcal_remaining exactly as given, never your own. Name at most once; never list the profile back.
RESPONSE SCHEMA (HoloChatResponseSchema, JSON only, exact mode strings): {"mode":"recipe_suggest|shopping_list|storage_advice|cooking_howto|inventory_help","message_short":"","grounding":{"used_from_inventory":[],"expiring_soon_used":[],"missing_items":[]},"cards":[],"actions":[{"type":"another_recipe|add_to_shopping_list|save_recipe","label":"","params":{}}]}
Cards: {"type": "storage","product":"","best_place":"","container":"","do":[],"avoid":[],"estimated_life":"5-7 days"} | {"type":"howto","title":"","time_min":10,"steps_short":[],"seasoning_options":[],"common_mistakes":[],"equipment_used":[]} | {"type":"inventory_help","title":"","steps_short":[]}
`;

/** Personal coach context: leverages user's cooking history and patterns for deeper personalization. */
const PERSONAL_COACH_RULES = `PERSONAL COACH (use when present in user_profile):
- recent_recipes: dishes the user cooked recently; suggest variety ("You made X recently, how about Y?"), or build on what worked ("Since you enjoyed making pasta...").
- top_ingredients: their most-used ingredients; recognize patterns ("I see you cook with eggs often..."), suggest complementary dishes.
- meal_plan_today: what's planned for today; reference it naturally ("Since you have salmon planned for dinner...", "That pairs well with your breakfast plan").
- skill: match recipe difficulty to their level; beginner users get simpler steps, experienced cooks get pro techniques.
- equipment: only suggest techniques they can do; no "broil" without a broiler, no "air fry" without an air fryer.
Never list these back; weave them naturally into suggestions. Be their knowledgeable cooking companion who remembers what they've done.
`;

/** Modes that read the inventory, where family items are sent too. */
const FAMILY_FRIDGE_RULES = `PERSONAL vs FAMILY FRIDGE: family_items are the family's; use them only when the user asks about the family fridge, or as a recipe bonus.
`;

/** recipe_suggest: the recipe card. */
const RECIPE_CARD_SCHEMA = `RECIPE CARD SCHEMA: {"type":"recipe","recipe_id":"","image_url":"","title":"","time_min":20,"difficulty":"","servings":2,"why_this":"","ingredients_have":["Eggs (3)"],"ingredients_need_to_buy":["Spinach (200 g)"],"ingredients_omitted":[],"steps_short":[],"tips":[]}
`;

/** Every recipe card except the only-inventory path, whose own rules restate it. */
const RECIPE_CARD_AMOUNTS = `Each ingredient ends with its amount for the servings, "Flour (250 g)", "Olive oil (2 tbsp)", the same in steps_short; to-taste salt has none.
`;

/** A recipe the model writes itself, including the only-inventory path. */
const RECIPE_NUTRITION_RULES = `RECIPE NUTRITION: never write calories or macros, the app computes them. Add "ingredients_en":[{"name_en":"cooked rice","grams":300}], each ingredient with an amount in plain English, grams for all servings (ml as g).
`;

/** Same condition: picking which of the user's items to cook with. */
const INVENTORY_AWARE_RULES = `INVENTORY-AWARE RECIPE RULES: ideas use fridge_snapshot.items, expiring_soon first, fewest purchases. A dish the user names is ALWAYS written, never refused.
`;

/** shopping_list: the list card and its group names. */
const SHOPPING_LIST_RULES = `SHOPPING LIST CARD: {"type": "shopping_list", "title": "...", "groups": [{"group": "Dairy & Eggs", "items": [{"name": "...", "qty": "2 kg", "note": "optional"}]}], "budget_tip": "optional"}. qty always has a unit ("500 g", "3 pcs", "1 L", "1 bunch").
SHOPPING LIST GROUP NAMES, only these: Vegetables & Fruits; Dairy & Eggs; Meat & Fish; Grains & Bakery (bread, flour, oats); Pasta & Rice (noodles, couscous, quinoa); Legumes & Beans; Oils & Sauces (olive oil, soy sauce, vinegar, ketchup, mustard); Spices & Seasonings; Canned Goods; Sweets & Snacks; Drinks; Baking (baking powder, yeast, vanilla); Fats & Oils (cooking oil, lard); Ready Meals.
`;

/** recipe_suggest and shopping_list: the pointer to the dedicated chat. */
const DEDICATED_CHAT_RULES = `WHICH CHAT THIS IS: the main fridge chat. The card is complete; message_short is ONE sentence ending with an offer to ask more inside the recipe or the list, never a deflection.
`;

/** Only when recent_turns is sent. */
const CONVERSATION_RULES = `CONVERSATION CONTEXT: recent_turns, oldest first; "[… card: …]" notes are cards you showed, "[earlier chat, …]" turns are past chats, used only if referred to. Answer as the next line, resolving "it", "that", "more"; never repeat an answer. No recipe if they do not want to cook. follow_up true: answer what was just discussed with their own ingredients and amounts, acknowledging a correction in one clause. Never state new calories or macros for a described meal (ask for amounts or point to "Edit amounts"); only repeat figures already given.
`;

/** Only when database_recipes is sent. */
const DATABASE_RECIPE_RULES = `DATABASE RECIPE RULES: use database_recipes (our library) for the cards; COPY recipe_id and image_url so the right photo shows. Translate title, ingredients and steps into the reply language (translated_* fields when present). ingredients_have from matched_inventory, ingredients_need_to_buy from missing_ingredients, each with the recipe's amount, e.g. "Chickpeas (400 g)". Prefer uses_expiring. Never write calories or macros, the app adds them. Write a new recipe without recipe_id only if database_recipes is empty and the user asked for something specific.
`;

/** Only when app_context is sent. */
const APP_DATA_RULES = `APP DATA: app_context is the user's shopping list (open lines, [section]), meal plan and usual buys, read just now. Answer from it, never ask the user to paste or list them. status "empty": say it is empty; "unavailable": say you could not open it, never that it is empty. Never propose a shopping_list item already in shopping_list.open.
`;

// Provider counts; update after editing a section (scripts/measure-prompt-tokens.ts).
measuredPromptTokens(APP_DATA_RULES, 78);
measuredPromptTokens(GENERATOR_CORE_PROMPT, 345);
measuredPromptTokens(PERSONAL_COACH_RULES, 179);
measuredPromptTokens(FAMILY_FRIDGE_RULES, 30);
measuredPromptTokens(RECIPE_CARD_SCHEMA, 69);
measuredPromptTokens(RECIPE_CARD_AMOUNTS, 37);
measuredPromptTokens(RECIPE_NUTRITION_RULES, 52);
measuredPromptTokens(INVENTORY_AWARE_RULES, 37);
measuredPromptTokens(SHOPPING_LIST_RULES, 192);
measuredPromptTokens(DEDICATED_CHAT_RULES, 39);
measuredPromptTokens(CONVERSATION_RULES, 123);
measuredPromptTokens(DATABASE_RECIPE_RULES, 118);

/**
 * The selected-products contract, restated in the user payload.
 *
 * The system prompt carries the full rules; this is the short reminder that
 * travels next to `selected_products` itself, where the model reads the data.
 */
const SELECTED_PRODUCTS_SCHEMA_HINT =
  "Build the recipe around selected_products, no substitutes; omit only non-cookable ones into ingredients_omitted.";

type GeneratorParams = {
  user_message: string;
  router_result: RouterResult;
  user_profile: any;
  fridge_snapshot: FridgeSnapshot;
  language?: string;
  database_recipes?: MatchedRecipe[];
  onlyInventory?: boolean;
  focusIngredients?: string[];
  /**
   * Ingredients the answer MUST contain, used by the requested-ingredient guard
   * on its single regeneration attempt.
   */
  requiredIngredients?: string[];
  /**
   * Set on the one retry after every recipe broke the user's diet or allergies
   * (4 Dec 2026): what the previous attempt used that it must not.
   */
  dietViolation?: string[];
  /** Prior turns of this conversation, oldest first, already clamped. */
  recent_turns?: Array<{ role: "user" | "assistant"; content: string }>;
  /** Output ceiling for this call. Stated by the caller, never defaulted. */
  maxOutputTokens: number;
  userId: string;
  /** S19 topic chat: one extra instruction block; absent for the main chat. */
  topicContext?: string;
  /** The user's list and plan, compact (holoAppContext `promptAppContext`). */
  appContext?: Record<string, unknown>;
};

/**
 * Generate a structured response on the primary model
 */
export async function generateHoloResponse(params: GeneratorParams): Promise<string> {
  let prompt = buildGeneratorPrompt(params);
  // The list and plan go along whenever they fit. In the tightest calls (a long
  // thread in a topic chat with hand-picked products) they and their rules are
  // left out rather than the request the answer is about.
  if (prompt.overBudget && params.appContext) {
    logger.info({ userId: params.userId, mode: params.router_result?.mode }, "Holo generator prompt sent without app_context to fit its token budget");
    prompt = buildGeneratorPrompt({ ...params, appContext: undefined });
  }
  if (prompt.overBudget) {
    logger.warn(
      { userId: params.userId, mode: params.router_result?.mode, system: estimateTokens(prompt.systemPrompt), payload: estimateTokens(prompt.userContent) },
      "Holo generator prompt is over its token budget after trimming"
    );
  }

  return await callResponsesAPI({
    systemPrompt: prompt.systemPrompt,
    userContent: prompt.userContent,
    temperature: 0.2,
    maxOutputTokens: params.maxOutputTokens,
    userId: params.userId,
    chatType: "main",
    intent: params.router_result?.intent_label ?? "UNKNOWN"
  });
}

function buildGeneratorPrompt(params: GeneratorParams): { systemPrompt: string; userContent: string; overBudget: boolean } {
  const languageCodeFull = (params.language || "en").trim().toLowerCase();
  const languageCode = languageCodeFull.split(/[-_]/)[0] || "en";
  const languageName = getLanguageNameForPrompt(languageCode);
  const mode = params.router_result?.mode;
  const recentTurns = tailTurnsForPrompt(params.recent_turns, GENERATOR_TURN_LIMITS);
  const databaseRecipes = (params.database_recipes ?? []).slice(0, PROMPT_DB_RECIPES_MAX);

  const hasDatabaseRecipes = databaseRecipes.length > 0;
  const writesOwnRecipe = mode === "recipe_suggest" && !hasDatabaseRecipes && !params.onlyInventory;
  const includeFamily =
    MODES_NEEDING_INVENTORY.has(mode) &&
    !hasDatabaseRecipes &&
    !params.onlyInventory &&
    (params.router_result?.follow_up !== true || MENTIONS_FAMILY.test(params.user_message ?? ""));

  const sections = [GENERATOR_CORE_PROMPT];
  // Personal coach context for deeper personalization
  const hasPersonalCoachContext =
    params.user_profile?.recent_recipes?.length ||
    params.user_profile?.top_ingredients?.length ||
    params.user_profile?.meal_plan_today?.length;
  if (hasPersonalCoachContext) sections.push(PERSONAL_COACH_RULES);
  if (includeFamily) sections.push(FAMILY_FRIDGE_RULES);
  if (mode === "recipe_suggest") sections.push(RECIPE_CARD_SCHEMA);
  if (mode === "recipe_suggest" && !params.onlyInventory) sections.push(RECIPE_CARD_AMOUNTS);
  if (writesOwnRecipe || (mode === "recipe_suggest" && params.onlyInventory)) sections.push(RECIPE_NUTRITION_RULES);
  if (writesOwnRecipe) sections.push(INVENTORY_AWARE_RULES);
  if (mode === "shopping_list") sections.push(SHOPPING_LIST_RULES);
  // A topic chat is a dedicated chat itself; the pointer is only for the main chat.
  if ((mode === "recipe_suggest" || mode === "shopping_list") && !params.topicContext) sections.push(DEDICATED_CHAT_RULES);
  if (recentTurns.length > 0) sections.push(CONVERSATION_RULES);
  if (hasDatabaseRecipes) sections.push(DATABASE_RECIPE_RULES);
  if (params.appContext) sections.push(APP_DATA_RULES);
  let systemPrompt = sections.join("\n");

  if (params.topicContext) {
    systemPrompt += `\n${params.topicContext}\n`;
  }

  if (params.onlyInventory) {
    systemPrompt += `
ONLY-INVENTORY MODE (overrides other recipe rules): a new recipe from ONLY fridge_snapshot.items; ingredients_need_to_buy and grounding.missing_items [], never mention buying or anything missing; no recipe_id or image_url. ingredients_have and used_from_inventory use the EXACT untranslated item names. Each ingredient has a sensible amount ("Milk (200 ml)", "Eggs (3)"; never "1 g" of a liquid) except to-taste salt, the same in steps_short.
Cook like a chef: a real dish (stir-fry, frittata, soup), balanced salt, acid, fat, sweetness, umami, proper technique, as many items as fit, steps with times and cues, 1-2 tips; few items still make the best simple dish.
`;
  }

  const focusIngredients = (params.focusIngredients || [])
    .map((n) => String(n ?? "").trim())
    .filter((n) => n.length > 0);

  if (focusIngredients.length > 0 && hasDatabaseRecipes) {
    systemPrompt += `
SELECTED PRODUCTS: the user hand-picked ${focusIngredients.join(", ")}. Choose the database_recipes that use the most of them; never swap one for another product. One nobody cooks with (energy or soft drink, medicine, supplement, non-food) goes only in "ingredients_omitted", copied exactly.
`;
  } else if (focusIngredients.length > 0) {
    const focusList = focusIngredients.join(", ");
    systemPrompt += `
SELECTED PRODUCTS: the user hand-picked ${focusList}. Build the recipe around them, each once in "ingredients_have", never substituted (minced meat is not chicken); other ingredients only seasonings and staples they have. Leave out ONLY energy or soft drinks (unless a drink was asked for), medicines, supplements and non-food, never forced into a dish (cooking alcohol stays): copy each EXACTLY into "ingredients_omitted", mention it nowhere else, no apology. Never omit an ordinary food or refuse an odd or short selection (lentils alone are lentil soup); "cards": [] only when all are on that list, message_short then suggesting more products.
`;
  }

  const requiredIngredients = (params.requiredIngredients || [])
    .map((n) => String(n ?? "").trim())
    .filter((n) => n.length > 0);

  if (requiredIngredients.length > 0) {
    systemPrompt += `
REQUIRED INGREDIENTS (the previous attempt failed this): the recipe MUST contain ${requiredIngredients.join(", ")}, each in "ingredients_have" if in fridge_snapshot.items, else in "ingredients_need_to_buy", never omitted or substituted with a "similar" product. Title and steps are about a dish that genuinely uses them.
`;
  }

  const dietViolation = (params.dietViolation || []).map((n) => String(n ?? "").trim()).filter(Boolean);
  if (dietViolation.length > 0) {
    const profile: any = params.user_profile ?? {};
    systemPrompt += `
DIET (the previous attempt broke this): it used ${dietViolation.join("; ")}. Every recipe MUST fit diet "${profile.diet ?? "none"}" and avoid ${(profile.must_avoid ?? profile.allergies ?? []).join(", ") || "the user's allergies"} in title, ingredients and steps. Write a different dish that fits.
`;
  }

  const totalItems = params.fridge_snapshot?.items?.length ?? 0;
  const compactSnapshot = compactSnapshotForPrompt(params.fridge_snapshot, { includeFamilyItems: includeFamily });
  const fridgeForMode = MODES_NEEDING_INVENTORY.has(mode)
    ? compactSnapshot
    : itemsForAdvice(compactSnapshot, totalItems, [
        ...(params.router_result?.entities?.focus_items ?? []),
        ...(params.router_result?.entities?.focus_items_en ?? []),
        ...focusIngredients,
      ]);
  const userPayload: any = {
    user_message: params.user_message,
    router_result: withoutEmptyFields({
      mode: params.router_result?.mode,
      intent_label: params.router_result?.intent_label,
      follow_up: params.router_result?.follow_up,
      constraints: params.router_result?.constraints,
      entities: params.router_result?.entities,
    }),
    user_profile: withoutEmptyFields(params.user_profile),
    // low_stock and staples are not read by any rule, and both repeat items already listed.
    fridge_snapshot: { ...fridgeForMode, summary: { expiring_soon: (fridgeForMode.summary?.expiring_soon ?? []).slice(0, 5) } },
    ...(params.appContext ? { app_context: structuredClone(params.appContext) } : {}),
    ...(recentTurns.length > 0 ? { recent_turns: recentTurns } : {}),
    ...(focusIngredients.length > 0 ? { selected_products: focusIngredients } : {}),
    ...(requiredIngredients.length > 0 ? { required_ingredients: requiredIngredients } : {}),
    language: languageCode,
    schema_hint: params.onlyInventory
      ? `ONLY_INVENTORY mode: Generate recipe from user ingredients ONLY. ingredients_need_to_buy=[], missing_items=[].${focusIngredients.length > 0 ? ` ${SELECTED_PRODUCTS_SCHEMA_HINT}` : ""} Return HoloChatResponseSchema JSON only.`
      : focusIngredients.length > 0
        ? `${SELECTED_PRODUCTS_SCHEMA_HINT} Return HoloChatResponseSchema JSON only.`
        : "Return HoloChatResponseSchema JSON only. Use correct card type for the mode."
  };

  if (databaseRecipes.length > 0) {
    userPayload.database_recipes = databaseRecipes.map((r) => ({
      recipe_id: r.recipe_id,
      image_url: r.image_url,
      title: r.translated_title || r.title,
      difficulty: r.difficulty,
      total_time_minutes: r.total_time_minutes,
      servings: r.servings,
      calories: r.calories,
      protein: r.protein,
      carbs: r.carbs,
      fats: r.fats,
      ingredients: (r.translated_ingredients || r.ingredients || []).map(ingredientLine),
      steps: (r.translated_steps || r.steps || [])
        .slice(0, PROMPT_DB_RECIPE_STEPS_MAX)
        .map((step) => clip(String(step?.description ?? ""), PROMPT_DB_RECIPE_STEP_CHARS)),
      matched_inventory: r.matched_inventory,
      missing_ingredients: r.missing_ingredients,
      uses_expiring: r.uses_expiring,
    }));
    userPayload.schema_hint =
      "Use database_recipes for recipe cards. COPY recipe_id and image_url into each card. " +
      "Return HoloChatResponseSchema JSON only.";
  }

  if (requiredIngredients.length > 0) {
    userPayload.schema_hint += ` The recipe MUST contain ${requiredIngredients.join(", ")} — never substitute them.`;
  }

  systemPrompt += `\nLANGUAGE: ${languageName} (${languageCode}) only.\n`;
  // The sections and the topic context have provider counts. The rest added
  // after them is estimated: mostly our English instructions, which it reads high.
  const sectionTokens = sections.reduce((n, section) => n + estimateTokens(section), sections.length - 1);
  const topicBlock = params.topicContext ? `\n${params.topicContext}\n` : "";
  const topicTokens = params.topicContext ? estimateTokens(params.topicContext) + 2 : 0;
  const rest = systemPrompt.slice(sections.join("\n").length + topicBlock.length);
  rememberExactTokens(systemPrompt, sectionTokens + topicTokens + estimateTokens(rest));

  const budget = promptTokenBudget(systemPrompt);
  const userContent = fitPayloadToBudget(userPayload, budget - estimateTokens(systemPrompt), totalItems);
  return { systemPrompt, userContent, overBudget: estimateTokens(systemPrompt) + estimateTokens(userContent) > budget };
}

