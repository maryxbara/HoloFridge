/**
 * Meal plan v2 — the week from the recipe library (10 Oct).
 *
 * No model call: the seven days × breakfast / lunch / dinner are picked from
 * `recipes_core`, the same rows the Recipes page and its daily rotation use.
 * Each slot therefore has a photo, a recipe page to open and — when the
 * library has computed it from FatSecret / Open Food Facts (S3b,
 * `nutrition_source` in db_computed / editorial) — per-serving database
 * nutrition. A row whose numbers were written by a model ships with
 * `nutrition: null` and `nutrition_source: 'unavailable'`; the client renders
 * "—", never that figure.
 *
 * Ranking is the rotation's (recipes/rotation.ts): fridge match with expiring
 * items first, diet fit, freshness — plus a bonus for database nutrition so a
 * week can be logged. Hard rules: allergens and dislikes never appear; a dish
 * appears once per week; rows the user saw in the last 14 days (cooked: 7)
 * are skipped as long as something else fits; at most two dishes of one
 * cuisine per day. With a kcal goal, the week averages to it: the mains are
 * spread evenly, a day that still falls short gets up to two database-nutrition
 * snacks (one snack at most three times a week), and what one day misses the
 * next days aim to make up. Pure; the route reads and writes.
 */

import { PLAN_SLOTS } from '../ai/schemas/mealPlanWeek.js';
import { roundKcal, roundMacro, type Macros } from '../nutrition/math.js';
import { dietFit, type DietGoal } from '../recipes/diets.js';
import { EXPIRING_WINDOW_DAYS, MAX_PER_CUISINE, excludedKeys, ingredientNames, recipeKeyOf, recipeMinutes, tiebreak, type RotationRecipe, type SeenRow } from '../recipes/rotation.js';
import { ingredientMatches } from '../services/holoIngredientMatch.js';
import { firstAllergenConflict } from '../utils/allergenFilter.js';
import { ingredientGrams } from '../utils/ingredientWeight.js';
import { MEAL_SLOTS, type MealSlot, type PlanIngredient, type PlanMeal } from './ground.js';
import { weekDates } from './rotation.js';

/** Columns the picker needs; `core_exclude` and `quality_score` are read for filtering and order only. */
export const LIBRARY_COLUMNS =
  'id, recipe_key, title, cuisine, meal_type, diet_type, tags, ingredients, image_url, prep_time_minutes, cook_time_minutes, servings, protein, kcal_per_serving, protein_g_per_serving, carbs_g_per_serving, fat_g_per_serving, nutrition_source, core_exclude, created_at';

/** Weight of database nutrition in the score: a loggable dish beats one that is a little closer to the fridge. */
export const DB_NUTRITION_BONUS = 0.2;
/** How many ranked dishes per slot we try when matching a day's kcal to the goal. */
const KCAL_POOL = 16;
/** Extra dishes nearest the slot's share of the daily goal, so a 2500 day can still find heavier plates. */
const KCAL_NEAR = 8;
/** A day this far under the goal gets a snack; a smaller gap is left alone. */
const SNACK_MIN_GAP = 100;
/** A day may aim this far above or below the goal to bring the week's average back to it. */
const MAX_DAY_SHARE = 1.2;
const MIN_DAY_SHARE = 0.8;
/** Snacks a day can hold. */
const MAX_SNACKS = 2;
/** Times one snack may appear in a week. */
const MAX_SNACK_USES = 3;
/** kcal a snack must win by for each time it is already planned this week. */
const SNACK_REPEAT_COST = 60;
const FRESH_DAYS = 30;
const DAY_MS = 86_400_000;

export interface LibraryRecipe extends RotationRecipe {
  meal_type?: string | null;
  nutrition_source?: string | null;
  protein_g_per_serving?: number | string | null;
  carbs_g_per_serving?: number | string | null;
  fat_g_per_serving?: number | string | null;
  core_exclude?: boolean | null;
}

export interface LibraryInventory {
  id: string;
  name: string;
  expiration_date?: string | null;
}

export interface LibraryWeekInput {
  candidates: readonly LibraryRecipe[];
  inventory: readonly LibraryInventory[];
  goals: readonly DietGoal[];
  allergens?: readonly string[];
  dislikes?: readonly string[];
  seen: readonly SeenRow[];
  /** First civil date of the week; also the tiebreak seed. */
  startDate: string;
  /** The dates to fill; the seven days from `startDate` when absent. One date plans a single day. */
  dates?: readonly string[];
  now: Date;
  /** Titles in the user's language, by recipe id. */
  titles?: ReadonlyMap<string, string>;
  /** The user's daily kcal goal from the kcal widget; a day's three dishes aim at this total. */
  kcalTarget?: number | null;
}

/** The plan slot a library meal type fills; desserts fill none. */
export function slotForMealType(mealType: string | null | undefined): MealSlot | null {
  const t = String(mealType ?? '').trim().toLowerCase();
  return (MEAL_SLOTS as readonly string[]).includes(t) ? (t as MealSlot) : null;
}

/** True when the library computed this row's per-serving nutrition from database values. */
export function hasDbNutrition(recipe: Pick<LibraryRecipe, 'nutrition_source' | 'kcal_per_serving'>): boolean {
  const kcal = Number(recipe.kcal_per_serving);
  return (recipe.nutrition_source === 'db_computed' || recipe.nutrition_source === 'editorial') && Number.isFinite(kcal) && kcal > 0;
}

/** Per-serving macros of a library row, or null when it has no database nutrition. */
export function libraryNutrition(
  recipe: Pick<LibraryRecipe, 'nutrition_source' | 'kcal_per_serving' | 'protein_g_per_serving' | 'carbs_g_per_serving' | 'fat_g_per_serving'>
): Macros | null {
  if (!hasDbNutrition(recipe)) return null;
  return {
    kcal: roundKcal(Number(recipe.kcal_per_serving)),
    protein_g: roundMacro(Number(recipe.protein_g_per_serving ?? 0) || 0),
    carbs_g: roundMacro(Number(recipe.carbs_g_per_serving ?? 0) || 0),
    fat_g: roundMacro(Number(recipe.fat_g_per_serving ?? 0) || 0),
  };
}

/** "Eggs, hard-boiled - 4 large, 200 g (7.05 oz)" → "Eggs, hard-boiled". */
export function displayIngredientName(raw: string): string {
  const head = raw.split(/\s[-–—]\s/)[0] ?? raw;
  return head.replace(/\s*\([^)]*\)\s*$/, '').trim() || raw.trim();
}

/**
 * The recipe's ingredient lines as plan ingredients for one serving: the
 * library amount is divided by the recipe's servings, the fridge item that
 * covers the line is referenced, and no database ref is attached (a library
 * slot is logged from the recipe's per-serving values, not line by line).
 */
export function libraryIngredients(recipe: LibraryRecipe, inventory: readonly LibraryInventory[]): PlanIngredient[] {
  const servings = Number(recipe.servings);
  const perServing = Number.isFinite(servings) && servings > 0 ? servings : 1;
  const out: PlanIngredient[] = [];
  if (!Array.isArray(recipe.ingredients)) return out;
  for (const raw of recipe.ingredients as unknown[]) {
    const line = typeof raw === 'string' ? { name: raw } : raw && typeof raw === 'object' ? (raw as { name?: unknown; quantity?: unknown; unit?: unknown }) : null;
    const name = String(line?.name ?? '').trim();
    if (!name) continue;
    const quantityRaw = typeof line?.quantity === 'number' ? line.quantity : parseFloat(String(line?.quantity ?? ''));
    const quantity = Number.isFinite(quantityRaw) && quantityRaw > 0 ? quantityRaw : null;
    const unit = String(line?.unit ?? '').trim().toLowerCase() || null;
    const batchGrams = ingredientGrams({ name, quantity, unit });
    const grams = batchGrams > 0 ? Math.round((batchGrams / perServing) * 10) / 10 : 0;
    const hit = inventory.find((i) => ingredientMatches(name, i.name));
    out.push({
      name: displayIngredientName(name),
      name_en: displayIngredientName(name),
      quantity: quantity != null ? Math.round((quantity / perServing) * 100) / 100 : grams,
      unit: quantity != null && unit ? unit : 'g',
      category: 'plan',
      grams,
      inventory_item_id: hit ? hit.id : null,
      db_source: null,
      db_ref: null,
    });
  }
  return out;
}

interface Scored {
  recipe: LibraryRecipe;
  key: string;
  slot: MealSlot;
  cuisine: string;
  score: number;
}

function daysUntil(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.floor((t - now.getTime()) / DAY_MS);
}

function freshness(createdAt: string | null | undefined, now: Date): number {
  const age = createdAt ? (now.getTime() - Date.parse(createdAt)) / DAY_MS : NaN;
  if (Number.isNaN(age) || age < 0) return 0;
  return Math.max(0, 1 - age / FRESH_DAYS);
}

/** Every fitting candidate with its slot and score. Allergens, dislikes and a failed hard diet goal remove a row. */
export function scoreLibrary(input: LibraryWeekInput): Scored[] {
  const allergens = (input.allergens ?? []).map((a) => a.toLowerCase().trim()).filter(Boolean);
  const dislikes = (input.dislikes ?? []).map((d) => d.toLowerCase().trim()).filter((d) => d.length >= 2);
  const expiring = new Set(
    input.inventory
      .filter((i) => {
        const d = daysUntil(i.expiration_date, input.now);
        return d !== null && d >= 0 && d <= EXPIRING_WINDOW_DAYS;
      })
      .map((i) => i.name),
  );
  const out: Scored[] = [];
  const keys = new Set<string>();
  for (const recipe of input.candidates) {
    if (recipe.core_exclude) continue;
    const slot = slotForMealType(recipe.meal_type);
    if (!slot) continue;
    const key = recipeKeyOf(recipe);
    if (keys.has(key)) continue;
    keys.add(key);
    const names = ingredientNames(recipe.ingredients);
    if (names.length === 0) continue;
    if (allergens.length && firstAllergenConflict(names, allergens)) continue;
    if (dislikes.length && names.some((n) => dislikes.some((d) => n.toLowerCase().includes(d)))) continue;
    const fit = dietFit({ ...recipe, ingredient_names: names }, input.goals);
    if (fit === null) continue;
    let matched = 0;
    let expiringUsed = 0;
    for (const name of names) {
      const hit = input.inventory.find((i) => ingredientMatches(name, i.name));
      if (!hit) continue;
      matched += 1;
      if (expiring.has(hit.name)) expiringUsed += 1;
    }
    const score = 0.6 * (matched / names.length) + 0.15 * Math.min(1, expiringUsed / 2) + 0.2 * fit + 0.05 * freshness(recipe.created_at, input.now) + (hasDbNutrition(recipe) ? DB_NUTRITION_BONUS : 0);
    out.push({ recipe, key, slot, cuisine: (recipe.cuisine ?? 'other').toLowerCase().trim() || 'other', score });
  }
  return out;
}

function toPlanMeal(s: Scored, date: string, input: LibraryWeekInput): PlanMeal {
  const nutrition = libraryNutrition(s.recipe);
  return {
    version: 2,
    date,
    mealType: s.slot,
    recipeKey: s.key,
    recipeTitle: input.titles?.get(s.recipe.id) ?? s.recipe.title,
    ingredients: libraryIngredients(s.recipe, input.inventory),
    cost: 0,
    prepTime: recipeMinutes(s.recipe) ?? 0,
    calories: 0,
    nutrition,
    nutrition_source: nutrition ? 'db' : 'unavailable',
    logged_meal_id: null,
    source: 'library',
    recipe_id: s.recipe.id,
    image_url: s.recipe.image_url ?? null,
    cuisine: s.recipe.cuisine ?? null,
  };
}

/**
 * Seven days × three slots from the library, in date / slot order. A slot
 * nothing fits stays absent (the client shows it empty) rather than being
 * filled with a dish that breaks a rule. Rows inside the seen windows are
 * used only once every unseen row of that slot is taken.
 */
export function pickLibraryWeek(input: LibraryWeekInput): PlanMeal[] {
  const scored = scoreLibrary(input);
  const excluded = excludedKeys([...input.seen], input.now);
  const bySlot: Record<MealSlot, Scored[]> = { breakfast: [], lunch: [], dinner: [], snack: [] };
  for (const s of scored) bySlot[s.slot].push(s);
  for (const slot of MEAL_SLOTS) {
    bySlot[slot].sort((a, b) => {
      const seenA = excluded.has(a.key) ? 1 : 0;
      const seenB = excluded.has(b.key) ? 1 : 0;
      if (seenA !== seenB) return seenA - seenB;
      if (b.score !== a.score) return b.score - a.score;
      return tiebreak(a.key, input.startDate) - tiebreak(b.key, input.startDate);
    });
  }

  const used = new Set<string>();
  const snackUses = new Map<string, number>();
  const meals: PlanMeal[] = [];
  const target = Number(input.kcalTarget);
  const kcalTarget = Number.isFinite(target) && target > 0 ? target : null;
  const dates = input.dates ?? weekDates(input.startDate);
  const ceiling = mainsCeiling(bySlot, dates.length);
  let planned = 0;
  for (const [i, date] of dates.entries()) {
    // The goal is the week's average: a short day is made up on the days after it.
    const dayTarget = kcalTarget == null ? null : Math.min(kcalTarget * MAX_DAY_SHARE, Math.max(kcalTarget * MIN_DAY_SHARE, kcalTarget * (i + 1) - planned));
    const day = pickDay(bySlot, used, snackUses, dayTarget, dayTarget == null ? null : Math.min(dayTarget, ceiling));
    planned += day.reduce((n, s) => n + (dishKcal(s) ?? 0), 0);
    for (const pick of day) {
      used.add(pick.key);
      if (pick.slot === 'snack') snackUses.set(pick.key, (snackUses.get(pick.key) ?? 0) + 1);
      meals.push(toPlanMeal(pick, date, input));
    }
  }
  return meals;
}

function dishKcal(s: Scored): number | null {
  return hasDbNutrition(s.recipe) ? Number(s.recipe.kcal_per_serving) : null;
}

function greedyDay(bySlot: Record<MealSlot, Scored[]>, used: ReadonlySet<string>): Scored[] {
  const perCuisine = new Map<string, number>();
  const out: Scored[] = [];
  for (const slot of PLAN_SLOTS) {
    const pick = bySlot[slot].find((s) => !used.has(s.key) && !out.some((p) => p.key === s.key) && (perCuisine.get(s.cuisine) ?? 0) < MAX_PER_CUISINE)
      ?? bySlot[slot].find((s) => !used.has(s.key) && !out.some((p) => p.key === s.key));
    if (!pick) continue;
    perCuisine.set(pick.cuisine, (perCuisine.get(pick.cuisine) ?? 0) + 1);
    out.push(pick);
  }
  return out;
}

function poolFor(list: readonly Scored[], used: ReadonlySet<string>, slotTarget: number | null): Scored[] {
  const free = list.filter((s) => !used.has(s.key));
  const ranked = free.slice(0, KCAL_POOL);
  if (slotTarget == null) return ranked;
  const near = [...free]
    .filter((s) => dishKcal(s) != null)
    .sort((a, b) => Math.abs((dishKcal(a) as number) - slotTarget) - Math.abs((dishKcal(b) as number) - slotTarget))
    .slice(0, KCAL_NEAR);
  const keys = new Set(ranked.map((s) => s.key));
  const out = [...ranked];
  for (const s of near) {
    if (keys.has(s.key)) continue;
    keys.add(s.key);
    out.push(s);
  }
  return out;
}

/**
 * One day's slots. With a kcal goal, the three-dish combination whose database
 * servings land closest to that total wins (a 1400 day stays near 1400, a
 * 2500 day near 2500); fridge rank breaks ties inside 5% of the goal. When
 * the three fall short, up to two snacks close the gap.
 * Without a goal, the first unused dish of each slot (existing behaviour).
 */
function pickDay(bySlot: Record<MealSlot, Scored[]>, used: ReadonlySet<string>, snackUses: ReadonlyMap<string, number>, kcalTarget: number | null, mainsTarget: number | null): Scored[] {
  const fallback = greedyDay(bySlot, used);
  if (kcalTarget == null || mainsTarget == null || fallback.length === 0) return fallback;
  let day = pickMains(bySlot, used, mainsTarget, fallback);
  for (let i = 0; i < MAX_SNACKS; i += 1) day = topUpWithSnack(day, bySlot.snack, snackUses, kcalTarget);
  return day;
}

/**
 * The heaviest three-dish day the library can repeat for `days` days without
 * reusing a dish: per slot, the mean of its `days` heaviest database servings.
 * Aiming every day's mains at this (when it is under the goal) keeps the week
 * even instead of spending the heavy dishes on Monday.
 */
function mainsCeiling(bySlot: Record<MealSlot, Scored[]>, days: number): number {
  let total = 0;
  for (const slot of PLAN_SLOTS) {
    const heaviest = bySlot[slot].map(dishKcal).filter((k): k is number => k != null).sort((a, b) => b - a).slice(0, Math.max(1, days));
    if (heaviest.length) total += heaviest.reduce((n, k) => n + k, 0) / Math.max(days, heaviest.length);
  }
  return total;
}

/**
 * The snack whose database kcal brings the day closest to the goal, added only
 * when the day is at least SNACK_MIN_GAP short and the snack narrows the gap.
 * Fridge rank breaks ties; the per-day cuisine cap holds.
 */
function topUpWithSnack(day: Scored[], snacks: readonly Scored[], snackUses: ReadonlyMap<string, number>, kcalTarget: number): Scored[] {
  const gap = kcalTarget - day.reduce((n, s) => n + (dishKcal(s) ?? 0), 0);
  if (gap < SNACK_MIN_GAP) return day;
  const perCuisine = new Map<string, number>();
  for (const s of day) perCuisine.set(s.cuisine, (perCuisine.get(s.cuisine) ?? 0) + 1);
  let best: Scored | null = null;
  let bestCost = gap;
  for (const s of snacks) {
    const kcal = dishKcal(s);
    if (kcal == null || day.some((d) => d.key === s.key)) continue;
    if ((perCuisine.get(s.cuisine) ?? 0) >= MAX_PER_CUISINE) continue;
    const uses = snackUses.get(s.key) ?? 0;
    if (uses >= MAX_SNACK_USES) continue;
    const cost = Math.abs(gap - kcal) + uses * SNACK_REPEAT_COST;
    if (cost < bestCost || (best && cost === bestCost && s.score > best.score)) {
      best = s;
      bestCost = cost;
    }
  }
  return best ? [...day, best] : day;
}

function pickMains(bySlot: Record<MealSlot, Scored[]>, used: ReadonlySet<string>, kcalTarget: number, fallback: Scored[]): Scored[] {

  const breakfasts = poolFor(bySlot.breakfast, used, Math.round(kcalTarget * 0.25));
  const lunches = poolFor(bySlot.lunch, used, Math.round(kcalTarget * 0.35));
  const dinners = poolFor(bySlot.dinner, used, Math.round(kcalTarget * 0.4));
  if (!breakfasts.length && !lunches.length && !dinners.length) return fallback;

  const band = Math.max(75, kcalTarget * 0.05);
  let best = fallback;
  let bestDelta = Number.POSITIVE_INFINITY;
  let bestScore = -Infinity;
  const consider = (combo: Scored[]) => {
    if (combo.length === 0) return;
    const keys = new Set<string>();
    const perCuisine = new Map<string, number>();
    for (const s of combo) {
      if (keys.has(s.key)) return;
      keys.add(s.key);
      perCuisine.set(s.cuisine, (perCuisine.get(s.cuisine) ?? 0) + 1);
    }
    const kcal = combo.reduce((n, s) => n + (dishKcal(s) ?? 0), 0);
    const delta = Math.abs(kcal - kcalTarget);
    const score = combo.reduce((n, s) => n + s.score, 0);
    const close = delta <= band;
    const bestClose = bestDelta <= band;
    const cuisineOverflow = [...perCuisine.values()].some((n) => n > MAX_PER_CUISINE);
    const bestOverflow = (() => {
      const c = new Map<string, number>();
      for (const s of best) c.set(s.cuisine, (c.get(s.cuisine) ?? 0) + 1);
      return [...c.values()].some((n) => n > MAX_PER_CUISINE);
    })();
    if (cuisineOverflow && !bestOverflow) return;
    if (close && bestClose) {
      if (score > bestScore || (score === bestScore && delta < bestDelta)) {
        best = combo;
        bestDelta = delta;
        bestScore = score;
      }
      return;
    }
    if (delta < bestDelta || (delta === bestDelta && score > bestScore)) {
      best = combo;
      bestDelta = delta;
      bestScore = score;
    }
  };

  const B = breakfasts.length ? breakfasts : [null];
  const L = lunches.length ? lunches : [null];
  const D = dinners.length ? dinners : [null];
  for (const b of B) {
    for (const l of L) {
      for (const d of D) {
        consider([b, l, d].filter((s): s is Scored => !!s));
      }
    }
  }
  return best;
}
