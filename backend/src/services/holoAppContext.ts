/**
 * The user's app data, read once per question, for every Holo chat.
 *
 * Topic chats specialise how Holo answers; they never narrow what Holo knows.
 * A question on the Shopping topic about the meal plan, or on Fridge about the
 * list, reads the same rows the matching screen shows. Each source reports
 * whether it was read and empty or could not be read at all, because "your list
 * is empty" and "I could not open your list" are different answers, and the
 * second one must never be shown as the first.
 *
 * Every query is filtered by `user_id` (or by a list the user owns), and no
 * loader throws: a failed source is `unavailable`, the rest still answer.
 */

import { supabase as defaultSupabase } from "../config/supabase.js";
import { logger } from "../utils/logger.js";
import { isPlanMeal, type PlanMeal } from "../plan/ground.js";
import { displayIngredientName } from "../plan/library.js";
import { addDays, civilToday } from "../plan/rotation.js";
import { normalizeRecipeLanguageCode } from "../utils/languageDetection.js";
import { ingredientMatches, normalizeIngredient } from "./holoIngredientMatch.js";

export type SourceStatus = "ok" | "empty" | "unavailable";

export interface Source<T> {
  status: SourceStatus;
  data: T;
}

export interface AppListItem {
  id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  /** The stored aisle (`aisle_category`), the key the list screen groups by. */
  section: string;
  checked: boolean;
}

export interface AppShoppingList {
  listId: string | null;
  /** Unchecked lines, oldest first, the order they were added. */
  open: AppListItem[];
  /** Lines already ticked off on this list. */
  boughtCount: number;
}

export interface AppPlanIngredient {
  name: string;
  nameEn: string;
  quantity: number | null;
  unit: string | null;
  inventoryItemId: string | null;
}

export interface AppPlanMeal {
  date: string;
  slot: PlanMeal["mealType"];
  title: string;
  logged: boolean;
  ingredients: AppPlanIngredient[];
  /** The library recipe behind the slot; absent for a dish a model wrote. */
  recipeId?: string | null;
}

export interface AppPlan {
  planId: string | null;
  startDate: string | null;
  endDate: string | null;
  /** Every meal of the plan, in date and slot order. */
  meals: AppPlanMeal[];
}

export interface AppInventoryItem {
  id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
}

export interface AppNutritionToday {
  kcalTarget: number | null;
  proteinTarget: number | null;
  kcalEaten: number;
  proteinEaten: number;
  mealsLogged: number;
}

export interface AppUsual {
  name: string;
  quantity: number | null;
  unit: string | null;
  section: string;
  /** Distinct local days it was ticked off, last 90 days. */
  days: number;
}

/** Same windows as the Buy again screen (frontend/src/shopping/buyAgain.ts). */
export const USUALS_WINDOW_DAYS = 90;
export const USUALS_MIN_DAYS = 2;
const USUALS_OVERDUE_FLOOR_DAYS = 14;
const LIST_ITEMS_MAX = 500;
const HISTORY_LISTS_MAX = 200;
const HISTORY_ITEMS_MAX = 3000;
const PLAN_ROWS_MAX = 5;
const SLOT_ORDER: Record<string, number> = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };

/**
 * Plan lines a shop is never sent for. Matched on the whole English name, so
 * "bell pepper" and "sea salt flakes" still count.
 */
const NEVER_BOUGHT = new Set(["water", "salt", "pepper", "black pepper", "salt and pepper", "ice", "ice cubes"]);

export interface AppContextDeps {
  supabase?: any;
  now?: () => Date;
}

export interface AppContextOptions {
  /** The list the client has open; accepted only when this user owns it. */
  shoppingListId?: string | null;
  /** `Date.getTimezoneOffset()` of the client, minutes west of UTC. */
  tzOffsetMinutes?: number | null;
  /** The inventory, when the caller has already read it (the premium fridge snapshot). */
  inventory?: AppInventoryItem[];
  /** The app language; library dishes in the plan are read in it, as the Meal plan screen shows them. */
  language?: string | null;
}

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Lazily-read sources for one request. A handler asks only for what it needs,
 * and a source asked for twice is read once.
 */
export function createAppContext(userId: string, options: AppContextOptions = {}, deps: AppContextDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  const now = deps.now ?? (() => new Date());
  const offset = Number.isFinite(options.tzOffsetMinutes) ? Math.max(-840, Math.min(840, Number(options.tzOffsetMinutes))) : 0;
  const today = civilToday(now(), offset);
  const cache = new Map<string, Promise<unknown>>();

  const once = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    if (!cache.has(key)) cache.set(key, load());
    return cache.get(key) as Promise<T>;
  };

  const unavailable = <T>(source: string, data: T, error: unknown): Source<T> => {
    logger.warn({ userId, source, error: (error as any)?.message ?? (error as any)?.code ?? String(error) }, "Holo app context: source unavailable");
    return { status: "unavailable", data };
  };

  async function resolveListId(): Promise<{ listId: string | null; error: unknown }> {
    const requested = options.shoppingListId?.trim() || null;
    if (requested) {
      const { data, error } = await db()
        .from("shopping_lists")
        .select("id")
        .eq("id", requested)
        .eq("user_id", userId)
        .maybeSingle();
      if (!error && data?.id) return { listId: data.id, error: null };
    }
    const { data, error } = await db()
      .from("shopping_lists")
      .select("id")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) return { listId: null, error };
    return { listId: data?.[0]?.id ?? null, error: null };
  }

  const shoppingList = () =>
    once("list", async (): Promise<Source<AppShoppingList>> => {
      const blank: AppShoppingList = { listId: null, open: [], boughtCount: 0 };
      try {
        const { listId, error } = await resolveListId();
        if (error) return unavailable("shopping_list", blank, error);
        if (!listId) return { status: "empty", data: blank };
        const { data, error: itemsError } = await db()
          .from("shopping_list_items")
          .select("id, name, quantity, unit, aisle_category, is_checked, created_at")
          .eq("shopping_list_id", listId)
          .order("created_at", { ascending: true })
          .limit(LIST_ITEMS_MAX);
        if (itemsError) return unavailable("shopping_list", { ...blank, listId }, itemsError);
        const rows = (data ?? []).filter((row: any) => typeof row?.name === "string" && row.name.trim());
        const open: AppListItem[] = rows
          .filter((row: any) => !row.is_checked)
          .map((row: any) => ({
            id: String(row.id),
            name: row.name.trim(),
            quantity: num(row.quantity),
            unit: row.unit ?? null,
            section: row.aisle_category || "other",
            checked: false,
          }));
        const list = { listId, open, boughtCount: rows.length - open.length };
        return { status: open.length > 0 ? "ok" : "empty", data: list };
      } catch (error) {
        return unavailable("shopping_list", blank, error);
      }
    });

  const language = normalizeRecipeLanguageCode(options.language ?? "en");

  /**
   * A stored plan keeps the words it was written with. Library dishes (the
   * slots with a `recipe_id`) are handed back in the app language: the title
   * and each ingredient line from `recipes_core_translations`, whose lines sit
   * at the same positions as the recipe's own. `nameEn` keeps the English, so
   * matching the fridge and the list is unchanged. Any miss keeps the stored
   * words; a translation never costs the user the plan.
   */
  async function localizeLibraryMeals(meals: AppPlanMeal[]): Promise<AppPlanMeal[]> {
    if (language === "en") return meals;
    const ids = [...new Set(meals.map((m) => m.recipeId).filter((id): id is string => typeof id === "string" && id.length > 0))];
    if (ids.length === 0) return meals;
    try {
      const [core, translated] = await Promise.all([
        db().from("recipes_core").select("id, ingredients").in("id", ids),
        db().from("recipes_core_translations").select("recipe_id, title, ingredients").in("recipe_id", ids).eq("language_code", language),
      ]);
      if (core.error || translated.error) {
        logger.warn({ userId, code: core.error?.code ?? translated.error?.code }, "Holo app context: plan translations unavailable");
        return meals;
      }
      const lineName = (line: unknown) => displayIngredientName(String(typeof line === "string" ? line : (line as { name?: unknown } | null)?.name ?? "").trim());
      const english = new Map<string, unknown[]>((core.data ?? []).map((r: any) => [String(r.id), Array.isArray(r.ingredients) ? r.ingredients : []]));
      const byRecipe = new Map<string, { title: string; names: Map<string, string> }>();
      for (const t of (translated.data ?? []) as Array<{ recipe_id: string; title: string | null; ingredients: unknown }>) {
        const source = english.get(String(t.recipe_id)) ?? [];
        const lines = Array.isArray(t.ingredients) ? t.ingredients : [];
        const names = new Map<string, string>();
        if (lines.length === source.length) {
          source.forEach((line, i) => {
            const from = lineName(line);
            const to = lineName(lines[i]);
            if (from && to) names.set(from, to);
          });
        }
        byRecipe.set(String(t.recipe_id), { title: typeof t.title === "string" ? t.title.trim() : "", names });
      }
      return meals.map((meal) => {
        const found = meal.recipeId ? byRecipe.get(meal.recipeId) : undefined;
        if (!found) return meal;
        return {
          ...meal,
          title: found.title || meal.title,
          ingredients: meal.ingredients.map((i) => {
            const name = found.names.get(i.nameEn || i.name);
            return name ? { ...i, name, nameEn: i.nameEn || i.name } : i;
          }),
        };
      });
    } catch (error) {
      logger.warn({ userId, error: (error as any)?.message ?? String(error) }, "Holo app context: plan translations unavailable");
      return meals;
    }
  }

  /** The weekly v2 plan covering today, the same pick as GET /api/meal-plan/today. */
  const plan = () =>
    once("plan", async (): Promise<Source<AppPlan>> => {
      const blank: AppPlan = { planId: null, startDate: null, endDate: null, meals: [] };
      try {
        const { data, error } = await db()
          .from("meal_plans")
          .select("id, start_date, end_date, meals, created_at")
          .eq("user_id", userId)
          .eq("plan_type", "weekly")
          .lte("start_date", today)
          .gte("end_date", today)
          .order("created_at", { ascending: false })
          .limit(PLAN_ROWS_MAX);
        if (error) return unavailable("meal_plan", blank, error);
        for (const row of data ?? []) {
          const meals = (Array.isArray(row?.meals) ? row.meals : []).filter(isPlanMeal) as PlanMeal[];
          if (meals.length === 0) continue;
          const mapped: AppPlanMeal[] = meals
            .map((m) => ({
              date: m.date,
              slot: m.mealType,
              title: m.recipeTitle.trim(),
              logged: Boolean(m.logged_meal_id),
              ingredients: (m.ingredients ?? [])
                .filter((i) => i && typeof i.name === "string" && i.name.trim())
                .map((i) => ({
                  name: i.name.trim(),
                  nameEn: typeof i.name_en === "string" ? i.name_en.trim() : "",
                  quantity: num(i.quantity),
                  unit: i.unit || null,
                  inventoryItemId: i.inventory_item_id ?? null,
                })),
              recipeId: typeof m.recipe_id === "string" && m.recipe_id ? m.recipe_id : null,
            }))
            .sort((a, b) => a.date.localeCompare(b.date) || (SLOT_ORDER[a.slot] ?? 9) - (SLOT_ORDER[b.slot] ?? 9));
          const localized = await localizeLibraryMeals(mapped);
          return { status: "ok", data: { planId: row.id ?? null, startDate: row.start_date ?? null, endDate: row.end_date ?? null, meals: localized } };
        }
        return { status: "empty", data: blank };
      } catch (error) {
        return unavailable("meal_plan", blank, error);
      }
    });

  const inventory = () =>
    once("inventory", async (): Promise<Source<AppInventoryItem[]>> => {
      if (options.inventory) return { status: options.inventory.length > 0 ? "ok" : "empty", data: options.inventory };
      try {
        const { data, error } = await db()
          .from("inventory_items")
          .select("id, name, quantity, unit")
          .eq("user_id", userId);
        if (error) return unavailable("inventory", [], error);
        const items: AppInventoryItem[] = (data ?? [])
          .filter((row: any) => typeof row?.name === "string" && row.name.trim())
          .map((row: any) => ({ id: String(row.id), name: row.name.trim(), quantity: num(row.quantity), unit: row.unit ?? null }));
        return { status: items.length > 0 ? "ok" : "empty", data: items };
      } catch (error) {
        return unavailable("inventory", [], error);
      }
    });

  /** Goal and what was logged today, on the user's own calendar day. */
  const nutritionToday = () =>
    once("nutrition", async (): Promise<Source<AppNutritionToday>> => {
      const blank: AppNutritionToday = { kcalTarget: null, proteinTarget: null, kcalEaten: 0, proteinEaten: 0, mealsLogged: 0 };
      try {
        const { data: goal, error: goalError } = await db()
          .from("user_nutrition_goal")
          .select("kcal_target, protein_g")
          .eq("user_id", userId)
          .maybeSingle();
        if (goalError) return unavailable("nutrition", blank, goalError);
        const startMs = Date.parse(`${today}T00:00:00.000Z`) + offset * 60_000;
        const { data: meals, error: mealsError } = await db()
          .from("meals")
          .select("kcal, protein_g")
          .eq("user_id", userId)
          .gte("eaten_at", new Date(startMs).toISOString())
          .lt("eaten_at", new Date(startMs + 86_400_000).toISOString());
        if (mealsError) return unavailable("nutrition", blank, mealsError);
        const rows = meals ?? [];
        const target = num(goal?.kcal_target);
        const data: AppNutritionToday = {
          kcalTarget: target && target > 0 ? Math.round(target) : null,
          proteinTarget: num(goal?.protein_g) && Number(goal.protein_g) > 0 ? Math.round(Number(goal.protein_g)) : null,
          kcalEaten: Math.round(rows.reduce((s: number, m: any) => s + (num(m?.kcal) ?? 0), 0)),
          proteinEaten: Math.round(rows.reduce((s: number, m: any) => s + (num(m?.protein_g) ?? 0), 0)),
          mealsLogged: rows.length,
        };
        return { status: data.kcalTarget ? "ok" : "empty", data };
      } catch (error) {
        return unavailable("nutrition", blank, error);
      }
    });

  /**
   * What the user usually buys: products ticked off on two or more distinct
   * local days in the last 90, the rule the Buy again screen uses. A product
   * overdue by more than max(cadence, 14 days) has stopped being a usual.
   */
  const usuals = () =>
    once("usuals", async (): Promise<Source<AppUsual[]>> => {
      try {
        const { data: lists, error: listsError } = await db()
          .from("shopping_lists")
          .select("id")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(HISTORY_LISTS_MAX);
        if (listsError) return unavailable("usuals", [], listsError);
        const ids = (lists ?? []).map((l: any) => l.id).filter(Boolean);
        if (ids.length === 0) return { status: "empty", data: [] };
        const since = addDays(today, -USUALS_WINDOW_DAYS);
        const { data: lines, error: linesError } = await db()
          .from("shopping_list_items")
          .select("name, quantity, unit, original_quantity, original_unit, aisle_category, is_checked, updated_at")
          .in("shopping_list_id", ids)
          .eq("is_checked", true)
          .gte("updated_at", `${addDays(since, -1)}T00:00:00.000Z`)
          .limit(HISTORY_ITEMS_MAX);
        if (linesError) return unavailable("usuals", [], linesError);
        const found = deriveUsuals(lines ?? [], today, offset);
        return { status: found.length > 0 ? "ok" : "empty", data: found };
      } catch (error) {
        return unavailable("usuals", [], error);
      }
    });

  return { today, shoppingList, plan, inventory, nutritionToday, usuals };
}

export type AppContext = ReturnType<typeof createAppContext>;

/** Lower-case, trimmed, single spaces: the key the app uses to call two lines the same product. */
export function nameKey(name: string): string {
  return String(name ?? "").toLowerCase().trim().replace(/\s+/g, " ");
}

function localDay(iso: string, offsetMinutes: number): string | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms - offsetMinutes * 60_000).toISOString().slice(0, 10);
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

function medianGap(days: string[]): number | null {
  if (days.length < 2) return null;
  const gaps: number[] = [];
  for (let i = 1; i < days.length; i++) gaps.push(dayDiff(days[i - 1], days[i]));
  gaps.sort((x, y) => x - y);
  const mid = Math.floor(gaps.length / 2);
  const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  return Math.max(1, Math.round(median));
}

export function deriveUsuals(lines: any[], today: string, offsetMinutes = 0): AppUsual[] {
  const since = addDays(today, -USUALS_WINDOW_DAYS);
  const byKey = new Map<string, { name: string; section: string; last: number; quantity: number | null; unit: string | null; days: Set<string> }>();
  for (const line of lines) {
    if (!line?.is_checked || typeof line.name !== "string") continue;
    const day = localDay(line.updated_at, offsetMinutes);
    if (!day || day < since || day > today) continue;
    const key = nameKey(line.name);
    if (!key) continue;
    const ms = Date.parse(line.updated_at);
    const entry = byKey.get(key) ?? { name: line.name.trim(), section: line.aisle_category || "other", last: -Infinity, quantity: null, unit: null, days: new Set<string>() };
    if (ms >= entry.last) {
      entry.last = ms;
      entry.name = line.name.trim();
      entry.section = line.aisle_category || "other";
      const original = num(line.original_quantity);
      const quantity = original && original > 0 && line.original_unit ? original : num(line.quantity);
      entry.quantity = quantity && quantity > 0 ? quantity : null;
      entry.unit = original && original > 0 && line.original_unit ? line.original_unit : line.unit ?? null;
    }
    entry.days.add(day);
    byKey.set(key, entry);
  }
  const out: Array<AppUsual & { daysLeft: number }> = [];
  for (const entry of byKey.values()) {
    const days = [...entry.days].sort();
    if (days.length < USUALS_MIN_DAYS) continue;
    const cadence = medianGap(days);
    if (cadence == null) continue;
    const daysLeft = dayDiff(today, addDays(days[days.length - 1], cadence));
    if (-daysLeft > Math.max(cadence, USUALS_OVERDUE_FLOOR_DAYS)) continue;
    out.push({ name: entry.name, quantity: entry.quantity, unit: entry.unit, section: entry.section, days: days.length, daysLeft });
  }
  return out
    .sort((a, b) => a.daysLeft - b.daysLeft || b.days - a.days || a.name.localeCompare(b.name))
    .map(({ daysLeft: _left, ...usual }) => usual);
}

/** Whether a plan line or product is already in the fridge. */
function inInventory(ingredient: AppPlanIngredient, inventory: AppInventoryItem[]): boolean {
  if (ingredient.inventoryItemId && inventory.some((item) => item.id === ingredient.inventoryItemId)) return true;
  return inventory.some((item) => ingredientMatches(ingredient.name, item.name) || (!!ingredient.nameEn && ingredientMatches(ingredient.nameEn, item.name)));
}

/** `nameKey` with a trailing English plural dropped: "Apples" and "apple" are one line. */
function listKey(name: string): string {
  return nameKey(name).replace(/(?<=[a-z]{3})(es|s)$/, "");
}

/**
 * Whether the product already has an open line. Same product only: the fridge
 * matcher's shared-word rule would call "Oat milk" listed because "Milk" is,
 * and hide something the user still has to buy.
 */
export function onList(name: string, open: AppListItem[], nameEn = ""): boolean {
  const keys = new Set([listKey(name), nameEn ? listKey(nameEn) : ""].filter(Boolean));
  return open.some((item) => keys.has(listKey(item.name)));
}

export interface MissingItem {
  name: string;
  quantity: number | null;
  unit: string | null;
}

export interface MissingResult {
  /** Not in the fridge and not on the open list. */
  missing: MissingItem[];
  /** Not in the fridge, but already on the list. */
  onListCount: number;
}

const SPOON_UNITS = new Set(["tsp", "tbsp", "cup", "cups", "oz", "fl oz", "lb"]);

function ceilTo(quantity: number, step: number): number {
  const steps = Math.ceil(quantity / step - 1e-9);
  return Math.round(steps * step * 1000) / 1000;
}

function gramStep(quantity: number): number {
  if (quantity < 10) return 1;
  if (quantity < 100) return 5;
  if (quantity < 1000) return 10;
  return 50;
}

/**
 * A recipe's per-serving share (10 g of ginger over 3 servings) is not an
 * amount anyone buys: round up, never down, so the list always covers the meal.
 * g/ml to 1, 5, 10 or 50 by size, kg/l the same in grams, spoons and cups to a
 * quarter, and pieces and any other count to a whole one.
 */
export function buyableQuantity(quantity: number, unit: string | null): number {
  const u = String(unit ?? "").trim().toLowerCase();
  if (u === "g" || u === "ml") return ceilTo(quantity, gramStep(quantity));
  if (u === "kg" || u === "l") {
    const small = quantity * 1000;
    return ceilTo(small, gramStep(small)) / 1000;
  }
  if (SPOON_UNITS.has(u)) return ceilTo(quantity, 0.25);
  return ceilTo(quantity, 1);
}

/**
 * What the given meals still need: their ingredients minus what is in the
 * fridge minus what is already on the open list. Lines for the same product are
 * merged, amounts add up when the unit matches, and the sum is rounded up to a
 * buyable amount.
 */
export function missingForMeals(meals: AppPlanMeal[], inventory: AppInventoryItem[], open: AppListItem[]): MissingResult {
  const merged = new Map<string, MissingItem & { unitMixed: boolean }>();
  const onListKeys = new Set<string>();
  for (const meal of meals) {
    for (const ingredient of meal.ingredients) {
      const english = normalizeIngredient(ingredient.nameEn || ingredient.name);
      if (NEVER_BOUGHT.has(english) || NEVER_BOUGHT.has(normalizeIngredient(ingredient.name))) continue;
      if (inInventory(ingredient, inventory)) continue;
      const key = english || nameKey(ingredient.name);
      if (onList(ingredient.name, open, ingredient.nameEn)) {
        onListKeys.add(key);
        continue;
      }
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, { name: ingredient.name, quantity: ingredient.quantity, unit: ingredient.unit, unitMixed: false });
      } else if (!existing.unitMixed && existing.unit === ingredient.unit && existing.quantity != null && ingredient.quantity != null) {
        existing.quantity = Math.round((existing.quantity + ingredient.quantity) * 100) / 100;
      } else {
        existing.unitMixed = true;
        existing.quantity = null;
        existing.unit = null;
      }
    }
  }
  return {
    missing: [...merged.values()].map(({ unitMixed: _mixed, ...item }) => ({
      ...item,
      quantity: item.quantity != null && item.quantity > 0 ? buyableQuantity(item.quantity, item.unit) : item.quantity,
    })),
    onListCount: onListKeys.size,
  };
}

/**
 * Low on: the same rule the shopping list's restock suggestions use
 * (ShoppingListScreen: less than one of anything, or a single piece).
 */
export function lowStock(inventory: AppInventoryItem[]): AppInventoryItem[] {
  return inventory
    .filter((item) => {
      const q = item.quantity ?? 0;
      const unit = String(item.unit ?? "").toLowerCase();
      return q < 1 || (q < 2 && (unit === "pieces" || unit === "pcs" || unit === "piece"));
    })
    .sort((a, b) => (a.quantity ?? 0) - (b.quantity ?? 0));
}

/** The plan's meals from today on, not yet logged. */
export function remainingMeals(plan: AppPlan, today: string): AppPlanMeal[] {
  return plan.meals.filter((meal) => meal.date >= today && !meal.logged);
}

/** Caps for the prompt; `fitPayloadToBudget` trims further when the call is tight. */
export const PROMPT_LIST_MAX = 25;
export const PROMPT_WEEK_MAX = 12;
export const PROMPT_MISSING_MAX = 15;
export const PROMPT_USUALS_MAX = 10;

function promptAmount(quantity: number | null, unit: string | null): string {
  if (quantity == null || !(quantity > 0)) return "";
  const n = Math.round(quantity * 100) / 100;
  const u = String(unit ?? "").trim();
  return ` (${["", "pieces", "piece", "pcs", "pc"].includes(u.toLowerCase()) ? `${n} pcs` : `${n} ${u}`})`;
}

function weekdayShort(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
}

/**
 * The compact `app_context` block of the generator payload: the open list with
 * sections, the plan around today and what it still needs, each source with its
 * status. Lines, not rows, so a full week costs a few hundred tokens at most.
 */
export async function promptAppContext(ctx: AppContext, options: { usuals?: boolean } = {}): Promise<Record<string, unknown>> {
  const [list, plan, inventory, usuals] = await Promise.all([
    ctx.shoppingList(),
    ctx.plan(),
    ctx.inventory(),
    options.usuals ? ctx.usuals() : Promise.resolve(null),
  ]);
  const out: Record<string, unknown> = { today: `${ctx.today} (${weekdayShort(ctx.today)})` };

  out.shopping_list =
    list.status === "ok"
      ? {
          open: list.data.open.slice(0, PROMPT_LIST_MAX).map((i) => `${i.name}${promptAmount(i.quantity, i.unit)} [${i.section}]`),
          ...(list.data.open.length > PROMPT_LIST_MAX ? { open_truncated: `+${list.data.open.length - PROMPT_LIST_MAX} more` } : {}),
          ...(list.data.boughtCount > 0 ? { bought: list.data.boughtCount } : {}),
        }
      : { status: list.status };

  if (plan.status !== "ok") {
    out.meal_plan = { status: plan.status };
  } else {
    const tomorrow = addDays(ctx.today, 1);
    const label = (m: AppPlanMeal) => `${m.slot}: ${m.title}${m.logged ? " (logged)" : ""}`;
    const remaining = remainingMeals(plan.data, ctx.today);
    const mealPlan: Record<string, unknown> = {
      today: plan.data.meals.filter((m) => m.date === ctx.today).map(label),
      tomorrow: plan.data.meals.filter((m) => m.date === tomorrow).map(label),
      later: plan.data.meals
        .filter((m) => m.date > tomorrow)
        .slice(0, PROMPT_WEEK_MAX)
        .map((m) => `${weekdayShort(m.date)} ${label(m)}`),
    };
    if (inventory.status !== "unavailable" && list.status !== "unavailable") {
      const forWeek = missingForMeals(remaining, inventory.data, list.data.open);
      const dinner = remaining.find((m) => m.date === ctx.today && m.slot === "dinner");
      mealPlan.missing_this_week = forWeek.missing.slice(0, PROMPT_MISSING_MAX).map((m) => `${m.name}${promptAmount(m.quantity, m.unit)}`);
      if (dinner) mealPlan.missing_tonight = missingForMeals([dinner], inventory.data, list.data.open).missing.map((m) => m.name);
    }
    out.meal_plan = mealPlan;
  }

  if (usuals) {
    out.usual_buys = usuals.status === "ok" ? usuals.data.slice(0, PROMPT_USUALS_MAX).map((u) => u.name) : { status: usuals.status };
  }
  return out;
}
