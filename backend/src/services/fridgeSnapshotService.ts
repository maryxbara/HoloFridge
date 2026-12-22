/**
 * Fridge Snapshot Service
 * Builds a comprehensive snapshot of user's inventory for AI context
 */

import { supabase } from "../config/supabase.js";
import { EXPIRING_SOON_DAYS } from "../config/constants.js";

type InventoryRow = {
  id: string;
  user_id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  category: string | null;
  location: string | null; // "fridge" | "freezer" | "pantry"
  is_open: boolean | null;
  expiration_date: string | null; // ISO date
};

function daysBetweenUTC(a: Date, b: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  const aUTC = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const bUTC = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  return Math.round((bUTC - aUTC) / msPerDay);
}

export type FridgeSnapshotItem = {
  id: string;
  name: string;
  qty: number;
  unit: string;
  category: string;
  location: "fridge" | "freezer" | "pantry";
  opened: boolean;
  expires_on: string | null;
  days_left: number;
};

export type FridgeSnapshot = {
  now_iso: string;
  items: FridgeSnapshotItem[];
  summary: {
    expiring_soon: string[];
    low_stock: string[];
    staples: string[];
  };
};

/** `days_left` for an item with no expiration date on record. */
const NO_EXPIRY_DAYS = 9999;

/** How many items a prompt may name before the rest become a count. */
const PROMPT_ITEMS_MAX = 60;

/**
 * An inventory item as the model sees it: only the four fields the prompt rules
 * actually reason about. Ids, categories, locations, open flags and raw dates
 * are dropped — nothing in the prompts references them, and at ~40 tokens per
 * item they were the bulk of a main-chat request.
 */
export type PromptFridgeItem = {
  name: string;
  qty: number;
  unit: string;
  /** Omitted when the item has no expiration date. */
  daysLeft?: number;
};

export type PromptFridgeSnapshot = {
  now_iso: string;
  items: PromptFridgeItem[];
  /** Present only when items were capped, e.g. "+12 more items". */
  items_truncated?: string;
  summary: FridgeSnapshot["summary"];
  family_items?: PromptFridgeItem[];
  family_items_count?: number;
  family_items_truncated?: string;
};

/** Most urgent first, alphabetical within the same day count. */
function byExpiryThenName(a: PromptFridgeItem, b: PromptFridgeItem): number {
  const aDays = a.daysLeft ?? NO_EXPIRY_DAYS;
  const bDays = b.daysLeft ?? NO_EXPIRY_DAYS;
  if (aDays !== bDays) return aDays - bDays;
  return a.name.localeCompare(b.name);
}

function capItems(items: PromptFridgeItem[]): { items: PromptFridgeItem[]; truncated?: string } {
  if (items.length <= PROMPT_ITEMS_MAX) return { items };
  return {
    items: items.slice(0, PROMPT_ITEMS_MAX),
    truncated: `+${items.length - PROMPT_ITEMS_MAX} more items`,
  };
}

/**
 * Reduce a snapshot to what goes INTO A PROMPT. The full `FridgeSnapshot` stays
 * untouched for the deterministic code (recipe matcher, card builders) that
 * needs ids and locations — this is only the model-facing view.
 *
 * Family items are included only when the caller says the routed intent needs
 * inventory context; they can run to hundreds of rows and mean nothing to a
 * storage or cooking-technique answer.
 */
export function compactSnapshotForPrompt(
  snapshot: FridgeSnapshot,
  options: { includeFamilyItems?: boolean } = {}
): PromptFridgeSnapshot {
  const items = (snapshot?.items ?? [])
    .map((item) => {
      const compact: PromptFridgeItem = {
        name: item.name,
        qty: item.qty,
        unit: item.unit,
      };
      if (item.days_left < NO_EXPIRY_DAYS) compact.daysLeft = item.days_left;
      return compact;
    })
    .sort(byExpiryThenName);

  const capped = capItems(items);
  const out: PromptFridgeSnapshot = {
    now_iso: snapshot?.now_iso,
    items: capped.items,
    ...(capped.truncated ? { items_truncated: capped.truncated } : {}),
    summary: snapshot?.summary ?? { expiring_soon: [], low_stock: [], staples: [] },
  };

  // Bolted onto the snapshot by the controller, hence the untyped read.
  const rawFamily = (snapshot as { family_items?: unknown })?.family_items;
  if (options.includeFamilyItems && Array.isArray(rawFamily) && rawFamily.length > 0) {
    const familyItems = rawFamily
      .map((item: any) => ({
        name: String(item?.name ?? ""),
        qty: typeof item?.quantity === "number" ? item.quantity : 1,
        unit: typeof item?.unit === "string" ? item.unit : "",
      }))
      .filter((item) => item.name.length > 0)
      .sort(byExpiryThenName);

    const cappedFamily = capItems(familyItems);
    out.family_items = cappedFamily.items;
    out.family_items_count = familyItems.length;
    if (cappedFamily.truncated) out.family_items_truncated = cappedFamily.truncated;
  }

  return out;
}

/**
 * Build a snapshot of the user's fridge/inventory
 * Used as context for AI to generate relevant responses
 */
export async function buildFridgeSnapshot(userId: string, now = new Date()): Promise<FridgeSnapshot> {
  // Fetch inventory items from database
  const { data, error } = await supabase
    .from("inventory_items")
    .select("id,user_id,name,quantity,unit,category,location,is_open,expiration_date")
    .eq("user_id", userId);

  if (error) throw new Error(`Failed to load inventory: ${error.message}`);

  const items: FridgeSnapshotItem[] = ((data as InventoryRow[]) || []).map((row) => {
    const expires = row.expiration_date ? new Date(row.expiration_date) : null;
    const days_left = expires ? daysBetweenUTC(now, expires) : 9999;

    return {
      id: row.id,
      name: row.name,
      qty: row.quantity ?? 0,
      unit: row.unit ?? "",
      category: row.category ?? "other",
      location: (row.location ?? "fridge") as "fridge" | "freezer" | "pantry",
      opened: Boolean(row.is_open),
      expires_on: row.expiration_date,
      days_left
    };
  });

  // Sort by days left (most urgent first)
  items.sort((a, b) => a.days_left - b.days_left);

  // Expiring soon, excluding already-expired items (see EXPIRING_SOON_DAYS).
  const expiring_soon = items
    .filter((i) => i.days_left >= 0 && i.days_left <= EXPIRING_SOON_DAYS)
    .slice(0, 12)
    .map((i) => i.name);

  // Low stock items (quantity < 2)
  const low_stock = items
    .filter((i) => typeof i.qty === "number" && i.qty > 0 && i.qty < 2)
    .slice(0, 12)
    .map((i) => i.name);

  // Common staples
  const stapleNames = ["salt", "pepper", "oil", "olive oil", "butter", "flour", "sugar", "eggs", "milk"];
  const staples = items
    .filter((i) => stapleNames.some(s => i.name.toLowerCase().includes(s)))
    .slice(0, 12)
    .map((i) => i.name);

  return {
    now_iso: now.toISOString().slice(0, 10),
    items,
    summary: { expiring_soon, low_stock, staples }
  };
}

/**
 * The person Holo is talking to, as the router and the generator see them.
 *
 * Everything here is what the user entered in the app: settings, the household
 * they joined, the nutrition goal they set and the meals they logged. Nothing
 * comes from HealthKit / Health Connect — that stays on the device. The goal's
 * formula inputs (sex, birth year, height, weight) are deliberately left out:
 * the target already encodes them and the model has no use for the raw values.
 */
export interface UserChatProfile {
  /** First name, for addressing the user sparingly. Null when unknown. */
  name: string | null;
  diet: string;
  /** Secondary diet goals next to the primary diet (high_protein, low_carb, …). */
  diet_tags: string[];
  allergies: string[];
  /** Portions a recipe is sized for when the user does not say. */
  servings_default: number;
  /** The user plus accepted family members. 1 when they cook alone. */
  household_size: number;
  budget_level: "low" | "mid" | "high";
  weekly_budget: number | null;
  equipment: string[];
  skill: string;
  likes: string[];
  dislikes: string[];
  language: string;
  units: "metric" | "imperial";
  country: string | null;
  /**
   * The nutrition goal the user set in the app; null when they have not. The
   * inputs they typed for it (sex, age, height, weight) ride along so Holo can
   * answer "is this enough for my weight" — they are the user's own entries,
   * never HealthKit data, and the prompt only lets the model cite them when
   * the question depends on them.
   */
  nutrition_goal: {
    kcal_target: number;
    protein_g: number | null;
    carbs_g: number | null;
    fat_g: number | null;
    activity_level: string | null;
    sex: "male" | "female" | null;
    age: number | null;
    height_cm: number | null;
    weight_kg: number | null;
  } | null;
  /**
   * What the user has logged today (their day, per `tzOffsetMinutes`), totals
   * computed by the app so the model repeats rather than calculates. Null
   * when nothing is logged yet and there is no goal to count down from.
   */
  today: {
    meals_logged: number;
    kcal_logged: number;
    kcal_remaining: number | null;
  } | null;
  /**
   * Recipes the user has cooked recently (last 30 days), for personalized
   * suggestions. Holo can reference these: "You made pasta carbonara last week".
   */
  recent_recipes?: Array<{ name: string; days_ago: number }>;
  /**
   * Top ingredients the user cooks with most often (last 30 days). Helps Holo
   * understand cooking patterns: "I see you cook with eggs and chicken a lot".
   */
  top_ingredients?: string[];
  /**
   * Today's planned meals from the meal plan. Holo can reference what's coming:
   * "Since you have salmon planned for dinner tonight...".
   */
  meal_plan_today?: Array<{ slot: string; title: string }>;
}

/** Household members beyond the user, through their accepted family groups. */
async function countFamilyMembers(userId: string): Promise<number> {
  const { data: memberRows } = await supabase
    .from("family_members")
    .select("family_group_id")
    .eq("user_id", userId)
    .eq("status", "accepted")
    .limit(5);
  const groupIds = (memberRows ?? []).map((r: any) => r.family_group_id).filter(Boolean);
  if (groupIds.length === 0) return 0;

  const { data: members } = await supabase
    .from("family_members")
    .select("user_id")
    .in("family_group_id", groupIds)
    .eq("status", "accepted");
  const others = new Set((members ?? []).map((r: any) => String(r.user_id)).filter((id: string) => id !== userId));
  return others.size;
}

/** Start and end of the user's current day in UTC, from the client's `getTimezoneOffset()`. */
function todayRange(now: Date, tzOffsetMinutes: number): { start: string; end: string } {
  const offsetMs = tzOffsetMinutes * 60_000;
  const local = new Date(now.getTime() - offsetMs);
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const start = startLocal + offsetMs;
  return { start: new Date(start).toISOString(), end: new Date(start + 86_400_000).toISOString() };
}

const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim().length > 0) : [];

/** A read that answers null instead of throwing: the profile is context, not the answer. */
async function readRow<T>(run: () => PromiseLike<{ data: T | null }>): Promise<T | null> {
  try {
    const result = await run();
    return result?.data ?? null;
  } catch {
    return null;
  }
}

/**
 * A v2 plan meal, as `isPlanMeal` in plan/ground.ts reads it. Kept local so the
 * profile does not load the nutrition grounding modules.
 */
function isPlanMealRow(value: any): value is { date: string; mealType: string; recipeTitle: string } {
  return (
    !!value &&
    value.version === 2 &&
    typeof value.date === "string" &&
    typeof value.recipeTitle === "string" &&
    Array.isArray(value.ingredients) &&
    ["breakfast", "lunch", "dinner", "snack"].includes(String(value.mealType))
  );
}

/** ISO date string for N days ago. */
function daysAgoIso(days: number, now: Date): string {
  const d = new Date(now.getTime() - days * 86_400_000);
  return d.toISOString();
}

/** Today's date as YYYY-MM-DD. */
function todayDateString(now: Date, tzOffsetMinutes: number): string {
  const offsetMs = tzOffsetMinutes * 60_000;
  const local = new Date(now.getTime() - offsetMs);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Get user profile data for AI context.
 *
 * Every lookup beyond settings is best-effort: a profile with a missing table
 * or a failed read is still a profile, just a thinner one.
 */
export async function getUserProfile(
  userId: string,
  options: { tzOffsetMinutes?: number; now?: Date } = {}
): Promise<UserChatProfile> {
  const now = options.now ?? new Date();
  const tzOffsetMinutes = Number.isFinite(options.tzOffsetMinutes)
    ? Math.max(-840, Math.min(840, options.tzOffsetMinutes as number))
    : 0;
  const day = todayRange(now, tzOffsetMinutes);
  const thirtyDaysAgo = daysAgoIso(30, now);
  const todayStr = todayDateString(now, tzOffsetMinutes);

  const [settings, user, goal, mealRows, familyCount, holoMemory, recentRecipeEvents, topIngredientEvents, mealPlanToday] = await Promise.all([
    // Core user settings
    readRow<any>(() =>
      supabase
        .from("user_settings")
        .select("diet_type, diet_tags, allergies, disliked_ingredients, favorite_foods, weekly_budget, language, units, country")
        .eq("user_id", userId)
        .maybeSingle()
    ),
    readRow<any>(() => supabase.from("users").select("full_name").eq("id", userId).maybeSingle()),
    readRow<any>(() =>
      supabase
        .from("user_nutrition_goal")
        .select("kcal_target, protein_g, carbs_g, fat_g, activity_level, sex, birth_year, height_cm, weight_kg")
        .eq("user_id", userId)
        .maybeSingle()
    ),
    readRow<any[]>(() =>
      supabase
        .from("meals")
        .select("kcal")
        .eq("user_id", userId)
        .gte("eaten_at", day.start)
        .lt("eaten_at", day.end)
        .limit(50)
    ),
    countFamilyMembers(userId).catch(() => 0),
    // Holo memory for equipment and cooking skill
    readRow<any>(() =>
      supabase
        .from("holo_memory")
        .select("cooking_skill, equipment")
        .eq("user_id", userId)
        .maybeSingle()
    ),
    // Recent cooked recipes (last 30 days) for personal coach context
    readRow<any[]>(() =>
      supabase
        .from("user_events")
        .select("recipe_name, occurred_at")
        .eq("user_id", userId)
        .eq("event_type", "recipe_cooked")
        .gte("occurred_at", thirtyDaysAgo)
        .order("occurred_at", { ascending: false })
        .limit(10)
    ),
    // Top used ingredients (last 30 days) for cooking pattern insights
    readRow<any[]>(() =>
      supabase
        .from("user_events")
        .select("product_name")
        .eq("user_id", userId)
        .eq("event_type", "inventory_consumed")
        .gte("occurred_at", thirtyDaysAgo)
        .not("product_name", "is", null)
        .limit(100)
    ),
    // The weekly plan covering today (the same pick as GET /api/meal-plan/today).
    readRow<any[]>(() =>
      supabase
        .from("meal_plans")
        .select("meals, created_at")
        .eq("user_id", userId)
        .eq("plan_type", "weekly")
        .lte("start_date", todayStr)
        .gte("end_date", todayStr)
        .order("created_at", { ascending: false })
        .limit(5)
    ),
  ]);

  const meals: Array<{ kcal: unknown }> = Array.isArray(mealRows) ? mealRows : [];

  // Determine budget level from weekly_budget
  const weeklyBudget = settings?.weekly_budget != null ? Number(settings.weekly_budget) : null;
  let budget_level: "low" | "mid" | "high" = "mid";
  if (weeklyBudget) {
    if (weeklyBudget < 50) budget_level = "low";
    else if (weeklyBudget > 150) budget_level = "high";
  }

  const firstName =
    typeof user?.full_name === "string" && user.full_name.trim()
      ? user.full_name.trim().split(/\s+/)[0]
      : null;

  const kcalTarget = goal && Number.isFinite(Number(goal.kcal_target)) ? Number(goal.kcal_target) : null;
  const kcalLogged = meals.reduce((sum, m) => sum + (Number.isFinite(Number(m.kcal)) ? Number(m.kcal) : 0), 0);

  // Process equipment and skill from holo_memory (dynamic, not hardcoded)
  const equipment = stringArray(holoMemory?.equipment);
  const skill = typeof holoMemory?.cooking_skill === "string" && holoMemory.cooking_skill.trim()
    ? holoMemory.cooking_skill.trim()
    : "intermediate";

  // Process recent recipes for personal coach context
  const recentRecipes: Array<{ name: string; days_ago: number }> = [];
  const seenRecipes = new Set<string>();
  for (const event of (recentRecipeEvents ?? [])) {
    const name = typeof event.recipe_name === "string" ? event.recipe_name.trim() : null;
    if (!name || seenRecipes.has(name.toLowerCase())) continue;
    seenRecipes.add(name.toLowerCase());
    const occurredAt = new Date(event.occurred_at).getTime();
    const daysAgo = Math.max(0, Math.floor((now.getTime() - occurredAt) / 86_400_000));
    recentRecipes.push({ name, days_ago: daysAgo });
    if (recentRecipes.length >= 5) break;
  }

  // Process top ingredients for cooking patterns
  const ingredientCounts = new Map<string, number>();
  for (const event of (topIngredientEvents ?? [])) {
    const name = typeof event.product_name === "string" ? event.product_name.trim().toLowerCase() : null;
    if (!name) continue;
    ingredientCounts.set(name, (ingredientCounts.get(name) ?? 0) + 1);
  }
  const topIngredients = Array.from(ingredientCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name]) => name);

  // Process today's meal plan: the newest plan that has v2 meals.
  const mealPlanTodays: Array<{ slot: string; title: string }> = [];
  const planRow = (mealPlanToday ?? []).find((row: any) => Array.isArray(row?.meals) && row.meals.some(isPlanMealRow));
  for (const meal of (planRow?.meals ?? []).filter(isPlanMealRow)) {
    if (meal.date !== todayStr || !meal.recipeTitle.trim()) continue;
    mealPlanTodays.push({ slot: meal.mealType, title: meal.recipeTitle.trim() });
    if (mealPlanTodays.length >= 5) break;
  }

  return {
    name: firstName,
    diet: settings?.diet_type || "none",
    diet_tags: stringArray(settings?.diet_tags),
    allergies: stringArray(settings?.allergies),
    servings_default: 2,
    household_size: 1 + familyCount,
    budget_level,
    weekly_budget: weeklyBudget,
    equipment: equipment.length > 0 ? equipment : ["oven", "pan", "pot"],
    skill,
    likes: stringArray(settings?.favorite_foods),
    dislikes: stringArray(settings?.disliked_ingredients),
    language: settings?.language || "en",
    units: settings?.units === "imperial" ? "imperial" : "metric",
    country: typeof settings?.country === "string" && settings.country ? settings.country : null,
    nutrition_goal: kcalTarget
      ? {
          kcal_target: kcalTarget,
          protein_g: goal.protein_g != null ? Number(goal.protein_g) : null,
          carbs_g: goal.carbs_g != null ? Number(goal.carbs_g) : null,
          fat_g: goal.fat_g != null ? Number(goal.fat_g) : null,
          activity_level: typeof goal.activity_level === "string" ? goal.activity_level : null,
          sex: goal.sex === "male" || goal.sex === "female" ? goal.sex : null,
          age:
            Number.isFinite(Number(goal.birth_year)) && Number(goal.birth_year) > 1900
              ? Math.max(0, now.getUTCFullYear() - Number(goal.birth_year))
              : null,
          height_cm: goal.height_cm != null && Number.isFinite(Number(goal.height_cm)) ? Number(goal.height_cm) : null,
          weight_kg: goal.weight_kg != null && Number.isFinite(Number(goal.weight_kg)) ? Number(goal.weight_kg) : null,
        }
      : null,
    // Nothing logged yet still has a remaining budget: the whole goal.
    today: meals.length || kcalTarget
      ? {
          meals_logged: meals.length,
          kcal_logged: Math.round(kcalLogged),
          kcal_remaining: kcalTarget ? Math.max(0, Math.round(kcalTarget - kcalLogged)) : null,
        }
      : null,
    // Personal coach context: what the user has cooked recently
    recent_recipes: recentRecipes.length > 0 ? recentRecipes : undefined,
    // Cooking patterns: ingredients the user works with most often
    top_ingredients: topIngredients.length > 0 ? topIngredients : undefined,
    // Meal plan awareness: what's planned for today
    meal_plan_today: mealPlanTodays.length > 0 ? mealPlanTodays : undefined,
  };
}

