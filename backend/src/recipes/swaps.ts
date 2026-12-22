/**
 * Cook it anyway — table-based substitutions (A9, B5.7). Pure: no I/O, no AI.
 *
 * `candidateSwaps` intersects the editorial `substitution_rules` with the
 * user's inventory and returns only swaps the user can actually make:
 *   - expired items are never offered;
 *   - items that imply one of the user's allergens are never offered;
 *   - clearly insufficient quantities (under half the grams needed, when the
 *     stock is measured in grams / ml) are never offered;
 *   - `is_main` ingredients are never swapped — they come back under `mains`;
 *   - at most MAX_SWAPS swaps per recipe.
 *
 * Nutrition for the adapted recipe is computed elsewhere from database values
 * (`nutrition/math.ts` `adaptedRecipe`); this module only picks replacements.
 */

import { createHash } from 'node:crypto';
import { ingredientMatches, normalizeIngredient } from '../services/holoIngredientMatch.js';
import { firstAllergenConflict } from '../utils/allergenFilter.js';
import { ingredientGrams } from '../utils/ingredientWeight.js';

export const MAX_SWAPS = 3;
/** Stock under this share of the grams needed is "clearly too small". */
export const MIN_STOCK_SHARE = 0.5;

export interface RecipeIngredient {
  name: string;
  quantity?: number | string | null;
  unit?: string | null;
  is_main?: boolean;
  optional?: boolean;
}

export interface InventoryRow {
  id: string;
  name: string;
  quantity?: number | null;
  unit?: string | null;
  expiration_date?: string | null;
}

export interface SubstitutionRule {
  id: string;
  role: string;
  from_name: string;
  to_name: string;
  ratio: number;
  note_key?: string | null;
  diet_flags?: string[] | null;
}

export interface SwapOption {
  inventory_item_id: string;
  name: string;
  /** grams of the replacement to use (needed grams × ratio). */
  grams: number;
  ratio: number;
  note_key: string | null;
  rule_id: string;
}

export interface Swap {
  missing: string;
  grams_needed: number;
  optional: boolean;
  options: SwapOption[];
}

export interface SwapPlan {
  /** Ingredients the fridge already covers. */
  available: string[];
  /** Missing, swappable, with at least one option (≤ MAX_SWAPS). */
  swaps: Swap[];
  /** Missing identity ingredients: never swapped, "add it to the list?". */
  mains: string[];
  /** Missing, not main, but no safe option in the fridge. */
  unresolved: string[];
  /** More than MAX_SWAPS non-main ingredients are missing; swaps hold the first three. */
  too_many: boolean;
}

export interface SwapInput {
  title?: string | null;
  ingredients: readonly RecipeIngredient[];
  inventory: readonly InventoryRow[];
  rules: readonly SubstitutionRule[];
  allergens?: readonly string[];
  /** YYYY-MM-DD in the user's day; items expiring before it are expired. */
  today: string;
}

const GRAM_UNITS = /^(g|gram|grams|gr)$/i;
const KG_UNITS = /^(kg|kilogram|kilograms)$/i;
const ML_UNITS = /^(ml|milliliter|millilitre|milliliters|millilitres)$/i;
const L_UNITS = /^(l|liter|litre|liters|litres)$/i;

/** Stock in grams when the unit is a mass / volume one; null for pieces or unknown. */
export function stockGrams(item: Pick<InventoryRow, 'quantity' | 'unit'>): number | null {
  const q = typeof item.quantity === 'number' ? item.quantity : Number(item.quantity);
  if (!Number.isFinite(q)) return null;
  const u = String(item.unit ?? '').trim();
  if (GRAM_UNITS.test(u) || ML_UNITS.test(u)) return q;
  if (KG_UNITS.test(u) || L_UNITS.test(u)) return q * 1000;
  return null;
}

export function isExpired(item: Pick<InventoryRow, 'expiration_date'>, today: string): boolean {
  const d = item.expiration_date;
  if (!d) return false;
  return String(d).slice(0, 10) < today;
}

/**
 * Identity ingredients. Explicit `is_main` wins; otherwise an ingredient whose
 * first content word appears in the title is the dish ("Chicken curry" → chicken).
 */
export function isMainIngredient(ingredient: RecipeIngredient, title?: string | null): boolean {
  if (typeof ingredient.is_main === 'boolean') return ingredient.is_main;
  if (!title) return false;
  const t = normalizeIngredient(title);
  const words = normalizeIngredient(ingredient.name).split(' ').filter((w) => w.length > 3);
  return words.some((w) => t.split(' ').some((tw) => tw === w || tw.startsWith(w) || w.startsWith(tw)));
}

/**
 * Every word of a rule name appears (as a word, plural-tolerant) in `text`.
 * `ingredientMatches` accepts one shared word, which turned "curry powder" into
 * Matcha powder and "olive oil" into Olives; a swap must name the real thing.
 */
export function ruleNameIn(ruleName: string, text: string): boolean {
  const ruleWords = normalizeIngredient(ruleName).split(' ').filter((w) => w.length > 1);
  const words = normalizeIngredient(text).split(' ').filter(Boolean);
  if (!ruleWords.length || !words.length) return false;
  return ruleWords.every((rw) => words.some((w) => w === rw || (rw.length > 3 && w.length > 3 && (w.startsWith(rw) || rw.startsWith(w)) && Math.abs(w.length - rw.length) <= 2)));
}

function ruleMatchesIngredient(rule: SubstitutionRule, ingredientName: string): boolean {
  return ruleNameIn(rule.from_name, ingredientName);
}

/**
 * An item the table names as its own product is only that product:
 * "Peanut butter" holds every word of "butter" but is not a stand-in for it.
 */
function inventoryMatchesRule(rule: SubstitutionRule, item: InventoryRow, tableProducts: ReadonlySet<string>): boolean {
  const name = normalizeIngredient(item.name);
  if (tableProducts.has(name) && name !== normalizeIngredient(rule.to_name)) return false;
  return ruleNameIn(rule.to_name, item.name);
}

export function candidateSwaps(input: SwapInput): SwapPlan {
  const allergens = [...(input.allergens ?? [])];
  const safeInventory = input.inventory.filter((item) => {
    if (isExpired(item, input.today)) return false;
    if (allergens.length && firstAllergenConflict([item.name], allergens)) return false;
    return true;
  });

  const available: string[] = [];
  const missing: { ing: RecipeIngredient; grams: number }[] = [];
  for (const ing of input.ingredients) {
    const name = String(ing.name ?? '').trim();
    if (!name) continue;
    const have = input.inventory.some((item) => !isExpired(item, input.today) && ingredientMatches(name, item.name));
    if (have) available.push(name);
    else missing.push({ ing, grams: ingredientGrams({ name, quantity: ing.quantity as any, unit: ing.unit ?? undefined }) });
  }

  const mains: string[] = [];
  const swappable: { ing: RecipeIngredient; grams: number }[] = [];
  for (const m of missing) {
    if (isMainIngredient(m.ing, input.title)) mains.push(m.ing.name);
    else swappable.push(m);
  }

  const tableProducts = new Set(input.rules.flatMap((r) => [normalizeIngredient(r.from_name), normalizeIngredient(r.to_name)]));
  const swaps: Swap[] = [];
  const unresolved: string[] = [];
  for (const m of swappable) {
    const need = m.grams > 0 ? m.grams : 0;
    const options: SwapOption[] = [];
    const seen = new Set<string>();
    for (const rule of input.rules) {
      if (!ruleMatchesIngredient(rule, m.ing.name)) continue;
      for (const item of safeInventory) {
        if (seen.has(item.id) || !inventoryMatchesRule(rule, item, tableProducts)) continue;
        // A replacement that is itself an ingredient the recipe already uses
        // elsewhere is fine; one that matches the missing ingredient cannot be
        // (it would have been "available").
        const grams = need > 0 ? Math.round(need * Number(rule.ratio || 1)) : 0;
        const stock = stockGrams(item);
        if (grams > 0 && stock != null && stock < grams * MIN_STOCK_SHARE) continue;
        seen.add(item.id);
        options.push({ inventory_item_id: item.id, name: item.name, grams, ratio: Number(rule.ratio || 1), note_key: rule.note_key ?? null, rule_id: rule.id });
      }
    }
    if (options.length) swaps.push({ missing: m.ing.name, grams_needed: need, optional: !!m.ing.optional, options });
    else unresolved.push(m.ing.name);
  }

  const too_many = swaps.length > MAX_SWAPS;
  return { available, swaps: swaps.slice(0, MAX_SWAPS), mains, unresolved: too_many ? [...unresolved, ...swaps.slice(MAX_SWAPS).map((s) => s.missing)] : unresolved, too_many };
}

/** Stable hash of the chosen replacements, so the same choice is the same variant. */
export function swapHash(choices: readonly { missing: string; inventory_item_id: string }[]): string {
  const canon = [...choices]
    .map((c) => `${normalizeIngredient(c.missing)}=${c.inventory_item_id}`)
    .sort()
    .join('|');
  return createHash('sha1').update(canon).digest('hex').slice(0, 16);
}

/** Candidate inventory ids the model may choose from — anything else is rejected. */
export function allowedReplacementIds(plan: SwapPlan): Set<string> {
  const ids = new Set<string>();
  for (const s of plan.swaps) for (const o of s.options) ids.add(o.inventory_item_id);
  return ids;
}
