/**
 * Holo upgrade S17: daily "For you" rotation (C5). Pure, no I/O, no AI.
 *
 * Ranks library recipes for one user and one civil date:
 *   1. inventory match, expiring items first — share of ingredients the user
 *      has, with a bonus for each matched item that goes off within 3 days;
 *   2. diet fit — hard goals remove, soft goals re-rank (`recipes/diets.ts`);
 *   3. freshness — a small bonus for recipes added to the library recently.
 * Exclusions: allergens and disliked ingredients (never shown), recipes
 * shown in the last 14 days, recipes cooked in the last 7 days. At most two
 * recipes per cuisine per day. Ties break on a hash of (recipe_key, date), so
 * two users with the same fridge see different orders and the same user sees
 * a stable list all day.
 */

import { createHash } from 'node:crypto';
import { ingredientMatches } from '../services/holoIngredientMatch.js';
import { firstAllergenConflict } from '../utils/allergenFilter.js';
import { dietFit, type DietGoal, type DietRecipe } from './diets.js';

export const SEEN_WINDOW_DAYS = 14;
export const COOKED_WINDOW_DAYS = 7;
export const EXPIRING_WINDOW_DAYS = 3;
export const MAX_PER_CUISINE = 2;
export const DEFAULT_LIMIT = 4;
const FRESH_DAYS = 30;
const DAY_MS = 86_400_000;

export interface RotationRecipe extends DietRecipe {
  id: string;
  recipe_key?: string | null;
  title: string;
  ingredients?: unknown;
  image_url?: string | null;
  prep_time_minutes?: number | null;
  cook_time_minutes?: number | null;
  nutrition_source?: string | null;
  kcal_per_serving?: number | null;
  protein_g_per_serving?: number | string | null;
  servings?: number | null;
  total_weight_g?: number | null;
  created_at?: string | null;
}

export interface RotationInventory {
  name: string;
  expiration_date?: string | null;
}

export interface SeenRow {
  recipe_key: string;
  shown_at: string;
  cooked: boolean;
}

export interface RankedRecipe {
  recipe: RotationRecipe;
  key: string;
  matched: number;
  total: number;
  expiringUsed: number;
  missing: string[];
  score: number;
}

export interface RotationInput {
  candidates: RotationRecipe[];
  inventory: RotationInventory[];
  goals: readonly DietGoal[];
  allergens?: string[];
  dislikes?: string[];
  seen: SeenRow[];
  /** Civil date YYYY-MM-DD the list is built for; also the tiebreak seed. */
  date: string;
  now?: Date;
  limit?: number;
}

/**
 * Keys already shown on `date`, in the order they were shown (8 Oct: the
 * hero changed on every fetch because a rail shown today fell into its own
 * seen window on the next call). These are served again, first and in the same
 * order, as long as they still fit the user; the rest of the rail is filled
 * from the normal ranking.
 */
export function shownToday(seen: SeenRow[], date: string): string[] {
  const start = Date.parse(shownAtFor(date));
  const earliest = new Map<string, number>();
  for (const row of seen) {
    const at = Date.parse(row.shown_at);
    if (Number.isNaN(at) || at < start || at >= start + SHOWN_SLOTS * 1000) continue;
    earliest.set(row.recipe_key, Math.min(earliest.get(row.recipe_key) ?? at, at));
  }
  // Ties (rows recorded before positions existed) fall back to the key, so the order is still fixed for the day.
  return [...earliest.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([key]) => key);
}

/** The library key used in seen_recipes; falls back to the row id. */
export function recipeKeyOf(recipe: { id: string; recipe_key?: string | null }): string {
  return recipe.recipe_key && recipe.recipe_key.trim() ? recipe.recipe_key : recipe.id;
}

/** Ingredient names from the jsonb column, which holds strings or objects. */
/**
 * Each ingredient's amount, in the same order as `ingredientNames` (14 Dec
 * 2026): Cook now's "Add to list" files the real amount, not one piece.
 */
export function ingredientAmounts(raw: unknown): { q: number | null; u: string | null }[] {
  if (!Array.isArray(raw)) return [];
  const out: { q: number | null; u: string | null }[] = [];
  for (const ing of raw) {
    const name = typeof ing === 'string' ? ing : ing && typeof ing === 'object' ? String((ing as { name?: unknown }).name ?? '') : '';
    if (!name.trim()) continue;
    if (!ing || typeof ing !== 'object') {
      out.push({ q: null, u: null });
      continue;
    }
    const o = ing as { quantity?: unknown; amount?: unknown; unit?: unknown };
    const q = Number(o.quantity ?? o.amount);
    out.push({ q: Number.isFinite(q) && q > 0 ? Math.round(q * 100) / 100 : null, u: typeof o.unit === 'string' && o.unit.trim() ? o.unit.trim() : null });
  }
  return out;
}

export function ingredientNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const ing of raw) {
    const name = typeof ing === 'string' ? ing : ing && typeof ing === 'object' ? String((ing as { name?: unknown }).name ?? '') : '';
    const clean = name.trim();
    if (clean) out.push(clean);
  }
  return out;
}

function daysUntil(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.floor((t - now.getTime()) / DAY_MS);
}

/** Recipe keys the user must not see today, by the two windows. */
export function excludedKeys(seen: SeenRow[], now: Date): Set<string> {
  const out = new Set<string>();
  for (const row of seen) {
    const age = now.getTime() - Date.parse(row.shown_at);
    if (Number.isNaN(age)) continue;
    const window = row.cooked ? COOKED_WINDOW_DAYS : SEEN_WINDOW_DAYS;
    if (age <= window * DAY_MS) out.add(row.recipe_key);
  }
  return out;
}

/** Stable per-day tiebreak in [0, 1). */
export function tiebreak(key: string, date: string): number {
  const hex = createHash('sha1').update(`${key}|${date}`).digest('hex').slice(0, 8);
  return parseInt(hex, 16) / 0x1_0000_0000;
}

function freshness(createdAt: string | null | undefined, now: Date): number {
  const age = createdAt ? (now.getTime() - Date.parse(createdAt)) / DAY_MS : NaN;
  if (Number.isNaN(age) || age < 0) return 0;
  return Math.max(0, 1 - age / FRESH_DAYS);
}

/**
 * Ranks and caps. Score = 0.6·match + 0.15·expiring + 0.2·dietFit + 0.05·freshness,
 * with the hash tiebreak only separating equal scores.
 *
 * When the seen windows leave nothing at all (8 Oct: a vegetarian, dairy-free
 * user had every fitting candidate inside the 14-day window and the rail came
 * back empty), the list is built from the rows seen least recently instead —
 * a repeat beats an empty page. As long as one unseen row exists the windows
 * hold.
 */
export function rankForYou(input: RotationInput): RankedRecipe[] {
  const now = input.now ?? new Date(`${input.date}T12:00:00Z`);
  const limit = input.limit ?? DEFAULT_LIMIT;
  // Today's rail comes back in the same order; only the seen windows of other days exclude.
  const pinned = new Map(shownToday(input.seen, input.date).map((key, i) => [key, i]));
  const rank = (r: RankedRecipe) => pinned.get(r.key) ?? pinned.size;
  const cmp = (a: RankedRecipe, b: RankedRecipe) => rank(a) - rank(b);
  const excluded = excludedKeys(input.seen, now);
  for (const key of pinned.keys()) excluded.delete(key);
  const strict = rankExcluding(input, excluded, now, limit, cmp);
  if (strict.length > 0) return strict;
  const lastShown = new Map<string, number>();
  for (const row of input.seen) {
    const at = Date.parse(row.shown_at);
    if (!Number.isNaN(at)) lastShown.set(row.recipe_key, Math.max(lastShown.get(row.recipe_key) ?? 0, at));
  }
  return rankExcluding(input, new Set(), now, limit, (a, b) => (lastShown.get(a.key) ?? 0) - (lastShown.get(b.key) ?? 0));
}

/**
 * "Recipes from your fridge" (8 Oct): every fitting candidate the fridge
 * covers or nearly covers (at most `maxMissing` ingredients short), most
 * complete first. No seen window, no per-cuisine cap and no size cap — this is
 * a count and a list, not a rotation; the client pages through it. The client
 * re-scores each row with the recipe page's ingredient engine, so the number it
 * shows is the number the list has.
 */
export function fridgePool(input: RotationInput, maxMissing = 2, limit = Number.POSITIVE_INFINITY): RankedRecipe[] {
  const now = input.now ?? new Date(`${input.date}T12:00:00Z`);
  return scoreCandidates(input, new Set(), now)
    .filter((r) => r.total - r.matched <= maxMissing)
    .sort((a, b) => {
      const short = (a.total - a.matched) - (b.total - b.matched);
      if (short !== 0) return short;
      if (b.score !== a.score) return b.score - a.score;
      return tiebreak(a.key, input.date) - tiebreak(b.key, input.date);
    })
    .slice(0, limit);
}

function rankExcluding(input: RotationInput, excluded: Set<string>, now: Date, limit: number, before?: (a: RankedRecipe, b: RankedRecipe) => number): RankedRecipe[] {
  const scored = scoreCandidates(input, excluded, now);
  scored.sort((a, b) => {
    const first = before ? before(a, b) : 0;
    if (first !== 0) return first;
    if (b.score !== a.score) return b.score - a.score;
    return tiebreak(a.key, input.date) - tiebreak(b.key, input.date);
  });

  const perCuisine = new Map<string, number>();
  const out: RankedRecipe[] = [];
  for (const r of scored) {
    const cuisine = (r.recipe.cuisine ?? 'other').toLowerCase().trim() || 'other';
    const n = perCuisine.get(cuisine) ?? 0;
    if (n >= MAX_PER_CUISINE) continue;
    perCuisine.set(cuisine, n + 1);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

/** Every fitting, non-excluded candidate with its fridge match and score, unsorted. */
function scoreCandidates(input: RotationInput, excluded: Set<string>, now: Date): RankedRecipe[] {
  const allergens = (input.allergens ?? []).map((a) => a.toLowerCase().trim()).filter(Boolean);
  const dislikes = (input.dislikes ?? []).map((d) => d.toLowerCase().trim()).filter((d) => d.length >= 2);
  const expiringNames = new Set(
    input.inventory
      .filter((i) => {
        const d = daysUntil(i.expiration_date, now);
        return d !== null && d >= 0 && d <= EXPIRING_WINDOW_DAYS;
      })
      .map((i) => i.name),
  );

  // The fridge pool scores the whole library: thousands of recipes share
  // "salt" or "garlic", and each match normalises both strings.
  const hits = new Map<string, RotationInventory | null>();
  const hitFor = (name: string) => {
    let hit = hits.get(name);
    if (hit === undefined) {
      hit = input.inventory.find((i) => ingredientMatches(name, i.name)) ?? null;
      hits.set(name, hit);
    }
    return hit;
  };

  const scored: RankedRecipe[] = [];
  const seenKeys = new Set<string>();
  for (const recipe of input.candidates) {
    const key = recipeKeyOf(recipe);
    if (seenKeys.has(key) || excluded.has(key)) continue;
    seenKeys.add(key);
    const names = ingredientNames(recipe.ingredients);
    if (names.length === 0) continue;
    if (allergens.length && firstAllergenConflict(names, allergens)) continue;
    if (dislikes.length && names.some((n) => dislikes.some((d) => n.toLowerCase().includes(d)))) continue;
    const fit = dietFit({ ...recipe, ingredient_names: names }, input.goals);
    if (fit === null) continue;

    let matched = 0;
    let expiringUsed = 0;
    const missing: string[] = [];
    for (const name of names) {
      const hit = hitFor(name);
      if (hit) {
        matched += 1;
        if (expiringNames.has(hit.name)) expiringUsed += 1;
      } else {
        missing.push(name);
      }
    }
    const matchShare = matched / names.length;
    const expiringShare = Math.min(1, expiringUsed / 2);
    const score = 0.6 * matchShare + 0.15 * expiringShare + 0.2 * fit + 0.05 * freshness(recipe.created_at, now);
    scored.push({ recipe, key, matched, total: names.length, expiringUsed, missing, score });
  }
  return scored;
}

/** Rail positions a day can record in `seen_recipes.shown_at`, one second each. */
const SHOWN_SLOTS = 60;

/**
 * Fixed per-day timestamp, so recording "shown today" is idempotent on the PK;
 * `position` adds one second per rail slot so the order can be read back.
 */
export function shownAtFor(date: string, position = 0): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + Math.min(position, SHOWN_SLOTS - 1) * 1000).toISOString();
}

/** Total minutes when the library knows either half. */
export function recipeMinutes(recipe: RotationRecipe): number | null {
  const prep = recipe.prep_time_minutes ?? 0;
  const cook = recipe.cook_time_minutes ?? 0;
  const total = prep + cook;
  return total > 0 ? total : null;
}
