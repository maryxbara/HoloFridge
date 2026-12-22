/**
 * Holo Chat Intent Types
 * Defines modes, intent labels, and router results for smart chat
 */

export type HoloMode =
  | "recipe_suggest"
  | "shopping_list"
  | "storage_advice"
  | "cooking_howto"
  | "inventory_help";

export type HoloIntentLabel =
  | "RECIPE_FROM_INVENTORY"
  | "RECIPE_WITH_CONSTRAINTS"
  | "RECIPE_USE_EXPIRING_SOON"
  | "RECIPE_FOCUS_SINGLE_ITEM"
  | "RECIPE_BY_CUISINE"
  | "RECIPE_BY_MEAL_TYPE"
  | "RECIPE_ONE_POT_MIN_DISHES"
  | "RECIPE_KID_FRIENDLY"
  | "RECIPE_HIGH_PROTEIN"
  | "RECIPE_LOW_CALORIE"
  | "RECIPE_DIET_RESTRICTION"
  | "RECIPE_ONLY_WHAT_I_HAVE"
  | "RECIPE_LEFTOVERS_REMIX"
  | "RECIPE_BATCH_COOK_MEAL_PREP"
  | "RECIPE_EQUIPMENT_ONLY"
  | "RECIPE_SNACK"
  | "RECIPE_DESSERT"
  | "RECIPE_NO_COOK"
  | "RECIPE_DRINK_SMOOTHIE"
  | "RECIPE_REGENERATE_ANOTHER"
  | "RECIPE_COMPARE_OPTIONS"
  | "RECIPE_STEP_BY_STEP_COOK_MODE"
  | "SHOPPING_LIST_FOR_RECIPE"
  | "SHOPPING_LIST_WEEKLY_PLAN"
  | "SHOPPING_LIST_RESTOCK_ESSENTIALS"
  | "SHOPPING_LIST_BUDGET"
  | "SHOPPING_LIST_HEALTHY"
  | "SHOPPING_LIST_SUBSTITUTIONS"
  | "SHOPPING_LIST_GROUP_BY_AISLE"
  | "SHOPPING_LIST_PREVENT_WASTE"
  | "SHOPPING_LIST_EVENT_PARTY"
  | "SHOPPING_LIST_AUTO_LOW_STOCK"
  | "STORAGE_HOW_TO_STORE_ITEM"
  | "STORAGE_WHERE_TO_PLACE_ITEM"
  | "STORAGE_HOW_LONG_IT_LASTS"
  | "STORAGE_CAN_I_FREEZE_THIS"
  | "STORAGE_BEST_CONTAINER_WRAP"
  | "STORAGE_OPENED_VS_UNOPENED"
  | "STORAGE_LEFTOVER_STORAGE"
  | "STORAGE_FRIDGE_ORGANIZATION"
  | "STORAGE_WHAT_EXPIRES_NEXT"
  | "STORAGE_WASTE_REDUCTION"
  | "STORAGE_DEFROSTING"
  | "COOKING_HOW_TO_COOK_ITEM"
  | "COOKING_TEXTURE_TROUBLESHOOT"
  | "COOKING_SEASONING_IDEAS"
  | "COOKING_SUBSTITUTIONS"
  | "COOKING_SCALE_PORTIONS"
  | "COOKING_TIME_TEMP_GUIDE"
  | "COOKING_SAUCES_FROM_STAPLES"
  | "COOKING_METHOD_SELECTION"
  | "COOKING_FOOD_SAFETY"
  | "INVENTORY_ADD_ITEM"
  | "INVENTORY_EDIT_QUANTITY"
  | "INVENTORY_MARK_OPENED"
  | "INVENTORY_CONSUME_ITEM"
  | "INVENTORY_DISCARD_WASTE"
  | "INVENTORY_SET_EXPIRY"
  | "INVENTORY_SUGGEST_RESTOCK"
  | "INVENTORY_MEAL_PLAN_FROM_INVENTORY"
  | "APP_HELP_HOW_TO_USE"
  /** The user described what they ate or cooked, with amounts (see RouterResult.meal_log). */
  | "MEAL_DESCRIBED";

/** One ingredient of a described meal, as the user gave it. Structure only — no nutrition. */
export type TypedMealItem = {
  /** The user's own words. */
  name: string;
  /** The common English food name, for the nutrition databases. */
  name_en: string;
  /** The closest plain everyday food, looked up when `name_en` finds nothing. */
  name_generic?: string;
  amount: number;
  unit: "g" | "ml" | "pcs" | "tbsp" | "tsp" | "cup" | "slice";
};

export type RouterResult = {
  intent_label: HoloIntentLabel;
  mode: HoloMode;
  confidence: number;
  constraints: {
    only_inventory?: boolean;
    time_limit_min?: number | null;
    servings?: number | null;
    diet?: string | null;
    avoid?: string[];
    equipment_required?: string[];
    budget_level?: "low" | "mid" | "high" | null;
    cuisine?: string | null;
    meal_type?: string | null;
  };
  entities: {
    focus_items?: string[];
    /** Same ingredients as focus_items, English names, same order. */
    focus_items_en?: string[];
    mentioned_missing_items?: string[];
    specific_dish?: string | null;
  };
  /**
   * The message continues the thread in recent_turns — a correction, an added
   * detail, a change to the last answer — rather than opening a new request.
   * Only ever true inside an existing conversation.
   */
  follow_up?: boolean;
  /**
   * What the user says they ate or cooked, with amounts, when the message
   * spells it out. The server grounds and computes it (holoTypedMealService);
   * the router never writes a calorie.
   */
  meal_log?: {
    items: TypedMealItem[];
    /** How many portions the amounts made, when the user said; null otherwise. */
    servings?: number | null;
    /** What the finished dish weighed in grams, when the user said; null otherwise. */
    cooked_weight_g?: number | null;
  } | null;
  /**
   * A change to the meal on the last photo-meal card ("half of each", "without
   * avocado"), unvalidated; photo/adjust.ts `mealAdjustOps` reads it.
   */
  meal_adjust?: { items: Array<Record<string, unknown>> } | null;
};

