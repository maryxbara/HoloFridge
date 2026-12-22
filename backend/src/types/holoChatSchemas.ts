/**
 * Holo Chat Response Schemas
 * Zod validation schemas for structured chat responses
 */

import { z } from "zod";

export const ModeSchema = z.enum([
  "recipe_suggest",
  "shopping_list",
  "storage_advice",
  "cooking_howto",
  "inventory_help"
]);

export const GroundingSchema = z.object({
  used_from_inventory: z.array(z.string()).default([]),
  expiring_soon_used: z.array(z.string()).default([]),
  missing_items: z.array(z.string()).default([])
});

export const ActionSchema = z.object({
  type: z.enum([
    "another_recipe",
    "add_to_shopping_list",
    "save_recipe",
    "save_shopping_list",
    "start_recipe_from_list",
    "set_reminder",
    "show_recipes_for_item",
    "start_cook_mode",
    "suggest_recipe",
    "inventory_add_item",
    "inventory_update_item",
    "inventory_remove_item",
    "open_screen"
  ]),
  label: z.string().min(1).max(60),
  params: z.record(z.any()).default({})
});

const RecipeCardSchema = z.object({
  type: z.literal("recipe"),
  recipe_id: z.string().optional(),
  image_url: z.string().optional(),
  title: z.string().min(1).max(80),
  time_min: z.number().int().min(1).max(300),
  difficulty: z.enum(["beginner", "intermediate", "pro"]),
  servings: z.number().int().min(1).max(50).default(2),
  calories: z.number().min(0).nullable().default(null),
  calories_per_100g: z.number().min(0).nullable().optional(),
  total_weight_g: z.number().min(0).nullable().optional(),
  protein: z.number().min(0).nullable().default(null),
  carbs: z.number().min(0).nullable().default(null),
  fats: z.number().min(0).nullable().default(null),
  why_this: z.string().min(1).max(180),
  ingredients_have: z.array(z.string()).max(30),
  ingredients_need_to_buy: z.array(z.string()).max(30),
  /**
   * Hand-picked products the recipe deliberately left out because they are not
   * culinary ingredients (an energy drink, a cleaning product, a medicine).
   *
   * Declared rather than inferred: the selected-products invariant treats an
   * absent product as a silent substitution and regenerates, so the only way to
   * skip one honestly is to name it here. The client shows these as a quiet
   * note; the steps must never mention them.
   */
  ingredients_omitted: z.array(z.string()).max(30).default([]),
  steps_short: z.array(z.string().min(1).max(140)).min(2).max(10),
  tips: z.array(z.string().min(1).max(140)).max(6).default([]),
  /**
   * A model-written recipe's ingredients in English with grams for all
   * servings. Server-only: holoRecipeCardNutrition.ts computes the card's
   * nutrition from it and removes it before the answer is sent.
   */
  ingredients_en: z.array(z.object({
    name_en: z.string().min(2).max(80),
    grams: z.number().positive().max(5000)
  })).max(30).optional()
});

const ShoppingListItemSchema = z.object({
  name: z.string().min(1).max(80),
  qty: z.string().max(40).optional(),
  note: z.string().max(80).optional()
});

const ShoppingListGroupSchema = z.object({
  group: z.string().min(1).max(40),
  items: z.array(ShoppingListItemSchema).min(1).max(50)
});

const ShoppingListCardSchema = z.object({
  type: z.literal("shopping_list"),
  title: z.string().min(1).max(80),
  groups: z.array(ShoppingListGroupSchema).min(1).max(12),
  budget_tip: z.string().max(140).optional()
});

const StorageCardSchema = z.object({
  type: z.literal("storage"),
  product: z.string().min(1).max(80),
  best_place: z.enum(["fridge", "freezer", "pantry", "counter", "room_temperature", "room temperature"]),
  container: z.string().min(1).max(120),
  do: z.array(z.string().min(1).max(120)).min(1).max(6),
  avoid: z.array(z.string().min(1).max(120)).max(6).default([]),
  estimated_life: z.string().min(1).max(40),
  based_on_user_state: z.string().max(140).optional()
});

const HowToCardSchema = z.object({
  type: z.literal("howto"),
  title: z.string().min(1).max(80),
  time_min: z.number().int().min(1).max(300),
  steps_short: z.array(z.string().min(1).max(140)).min(2).max(10),
  seasoning_options: z.array(z.string().min(1).max(120)).max(6).default([]),
  common_mistakes: z.array(z.string().min(1).max(120)).max(6).default([]),
  equipment_used: z.array(z.string().min(1).max(40)).max(8).default([])
});

const InventoryHelpCardSchema = z.object({
  type: z.literal("inventory_help"),
  title: z.string().min(1).max(80),
  steps_short: z.array(z.string().min(1).max(140)).min(1).max(8),
  detected_intent: z.string().max(60).optional()
});

export const WeekPlanDaySchema = z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
export const WeekPlanSlotSchema = z.enum(["breakfast", "lunch", "dinner"]);

/**
 * One meal of a week plan.
 *
 * Carries the recipe-card fields the plan block shows plus the ones the planner
 * needs for its snapshot, and nothing else: a week holds up to 21 of these, so
 * every field is paid twenty-one times over.
 *
 * `source` records whether the recipe came from our curated base or was written
 * for this user. It never reaches the screen — the app reads it to decide
 * whether the planner entry can point at a real recipe id.
 */
const WeekPlanMealSchema = z.object({
  day: WeekPlanDaySchema,
  slot: WeekPlanSlotSchema,
  source: z.enum(["base", "generated"]),
  recipe_id: z.string().optional(),
  image_url: z.string().optional(),
  title: z.string().min(1).max(80),
  time_min: z.number().int().min(1).max(300),
  difficulty: z.enum(["beginner", "intermediate", "pro"]),
  servings: z.number().int().min(1).max(50).default(2),
  calories: z.number().min(0).nullable().default(null),
  protein: z.number().min(0).nullable().default(null),
  carbs: z.number().min(0).nullable().default(null),
  fats: z.number().min(0).nullable().default(null),
  /**
   * Cooked batch weight, for meals taken from the recipe base. Lets the card put
   * calories on a per-100 g footing, the same basis the recipe screens use, so a
   * plan and a recipe never quote the same dish two different ways. Null for
   * generated meals, which have no weighed batch behind them.
   */
  total_weight_g: z.number().min(0).nullable().default(null),
  ingredients_have: z.array(z.string()).max(40).default([]),
  ingredients_need_to_buy: z.array(z.string()).max(40).default([]),
  steps_short: z.array(z.string().min(1).max(200)).max(10).default([])
});

const WeekPlanCardSchema = z.object({
  type: z.literal("week_plan"),
  title: z.string().min(1).max(80),
  meals: z.array(WeekPlanMealSchema).min(1).max(21)
});

/**
 * How a meal plan should be put together.
 *
 * `from_base` picks the best matches out of our curated recipe base;
 * `generated` skips the base and has every meal written for this user.
 */
export const PlanBuildModeSchema = z.enum(["generated", "from_base"]);

/**
 * The plan-building question, asked before any plan is built.
 *
 * Deliberately carries no copy. The prompt and both button labels are
 * localized on the client, which is the only place that knows the user's
 * language for UI text — so this card only names which choices may be offered
 * back, and the client sends the chosen one as `planMode` on the next turn.
 */
const PlanModeChoiceCardSchema = z.object({
  type: z.literal("plan_mode_choice"),
  modes: z.array(PlanBuildModeSchema).min(1).max(2)
});

export const CardSchema = z.discriminatedUnion("type", [
  RecipeCardSchema,
  ShoppingListCardSchema,
  StorageCardSchema,
  HowToCardSchema,
  InventoryHelpCardSchema,
  WeekPlanCardSchema,
  PlanModeChoiceCardSchema
]);

export const HoloChatResponseSchema = z.object({
  mode: ModeSchema,
  // The main chat prompt still asks for 1-2 sentences (280 chars); topic chats
  // ask for a full answer of up to 900 (`topicDepthRules`). The cap only has
  // to stop runaway output, so it sits above both.
  message_short: z.string().min(1).max(1200),
  grounding: GroundingSchema.default({
    used_from_inventory: [],
    expiring_soon_used: [],
    missing_items: []
  }),
  cards: z.array(CardSchema).max(5).default([]),
  actions: z.array(ActionSchema).max(8).default([])
});

/* ------------------------------------------------------------------------- *
 * Scoped chat answers — the recipe and shopping panels
 * ------------------------------------------------------------------------- */

/**
 * These validate exactly one thing: that the model returned an answer the panel
 * can actually put on screen. They deliberately do NOT restate the limits
 * parseScopedAnswer already enforces by truncation (6 bullets, 6 steps, 40
 * proposal items), and they leave a malformed `proposed_list` alone — an answer
 * that renders correctly today must not start costing a repair call over a
 * limit the narrowing step fixes silently.
 */

/** `{"off_topic": true}` is a complete answer that carries no card fields. */
const OffTopicAnswerSchema = z.object({ off_topic: z.literal(true) }).passthrough();

/** The five ScopedAnswer fields, each optional exactly as the narrowing treats them. */
const scopedCardFields = {
  title: z.string().optional(),
  intro: z.string().optional(),
  bullets: z.array(z.string()).optional(),
  steps: z.array(z.string()).optional(),
  note: z.string().optional()
};

/** Whether any of the five card fields still holds something after trimming. */
function hasCardContent(v: {
  title?: string;
  intro?: string;
  bullets?: string[];
  steps?: string[];
  note?: string;
}): boolean {
  return Boolean(
    v.title?.trim() ||
      v.intro?.trim() ||
      v.note?.trim() ||
      v.bullets?.some((entry) => entry.trim()) ||
      v.steps?.some((entry) => entry.trim())
  );
}

/**
 * A proposal counts as content only when at least one item carries a name,
 * mirroring the filter the narrowing applies before it keeps a proposal.
 */
function hasNamedProposalItem(proposal: unknown): boolean {
  if (!proposal || typeof proposal !== "object") return false;
  const items = (proposal as { items?: unknown }).items;
  if (!Array.isArray(items)) return false;
  return items.some(
    (item) =>
      !!item &&
      typeof item === "object" &&
      typeof (item as { name?: unknown }).name === "string" &&
      !!(item as { name: string }).name.trim()
  );
}

const NO_RENDERABLE_CONTENT = "no field the panel can render";

export const RecipeScopedAnswerSchema = z.union([
  OffTopicAnswerSchema,
  z
    .object(scopedCardFields)
    .passthrough()
    .refine(hasCardContent, { message: NO_RENDERABLE_CONTENT })
]);

export const ShoppingScopedAnswerSchema = z.union([
  OffTopicAnswerSchema,
  z
    .object({
      ...scopedCardFields,
      /** The shopping panel also accepts a bare `message` in place of card fields. */
      message: z.string().optional(),
      /**
       * Left untyped on purpose: the narrowing drops a proposal it cannot read,
       * so a malformed one must not fail an answer whose text is perfectly fine.
       */
      proposed_list: z.unknown().optional()
    })
    .passthrough()
    .refine(
      (v) => hasCardContent(v) || !!v.message?.trim() || hasNamedProposalItem(v.proposed_list),
      { message: NO_RENDERABLE_CONTENT }
    )
]);

// Export inferred types
export type HoloChatResponse = z.infer<typeof HoloChatResponseSchema>;
export type HoloCard = z.infer<typeof CardSchema>;
export type HoloWeekPlanCard = z.infer<typeof WeekPlanCardSchema>;
export type PlanBuildMode = z.infer<typeof PlanBuildModeSchema>;
export type HoloWeekPlanMeal = z.infer<typeof WeekPlanMealSchema>;
export type WeekPlanDay = z.infer<typeof WeekPlanDaySchema>;
export type WeekPlanSlot = z.infer<typeof WeekPlanSlotSchema>;
export type HoloAction = z.infer<typeof ActionSchema>;
export type HoloGrounding = z.infer<typeof GroundingSchema>;

