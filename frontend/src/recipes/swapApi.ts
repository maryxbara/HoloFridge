/**
 * Cook it anyway client (S10, A9 / B5.7).
 *
 * `fetchSwaps` is deterministic on the server (Standard+): table rules ∩ fridge,
 * nutrition recomputed from database values. `adaptRecipe` is the one Premium
 * model call, always with an Idempotency-Key. Nothing here invents a number:
 * when the server has no grounded nutrition the adapted recipe shows none.
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import type { Recipe } from '@/store/useRecipeStore';
import { getCanonicalProductKey, getProductEnglishName, isSameProduct } from '@/utils/productDetection';
import { fridgeHolds, productKey, ruleApplies, sameProduct } from '@/shopping/notFoundSwaps';

const token = () => useAuthStore.getState().session?.access_token;

export interface Macros { kcal: number; protein_g: number; carbs_g: number; fat_g: number }
export interface SwapNutrition { original_per_serving: Macros | null; adapted_per_serving: Macros; kcal_diff: number }
export interface SwapOption { inventory_item_id: string; name: string; grams: number; ratio: number; note_key: string | null; rule_id: string }
export interface Swap { missing: string; grams_needed: number; optional: boolean; options: SwapOption[] }

export interface SwapsResult {
  recipe_key: string;
  title: string;
  servings: number;
  available: string[];
  swaps: Swap[];
  mains: string[];
  unresolved: string[];
  too_many: boolean;
  nutrition: SwapNutrition | null;
  /** The swaps `nutrition` covers; absent from servers older than 8 Oct. */
  counted?: string[];
  swap_hash: string | null;
  variant_key: string | null;
}

export interface AdaptedIngredient { name: string; quantity: number | string | null; unit: string | null; swapped: boolean; replaces?: string; inventory_item_id?: string }
export interface AdaptResult {
  recipe_key: string;
  variant_key: string;
  swap_hash: string;
  title: string;
  servings: number;
  ingredients: AdaptedIngredient[];
  steps: string[];
  swaps: { missing: string; inventory_item_id: string; name: string; grams: number; note_key: string | null; effect_note: string | null }[];
  unresolved: string[];
  mains: string[];
  nutrition: SwapNutrition | null;
  adaptation_id: string | null;
  cached: boolean;
}

export interface RecipeSnapshot {
  title?: string;
  servings?: number;
  /** Omitted when the library already holds the recipe; the server uses that copy. */
  ingredients?: { name: string; quantity?: number | string | null; unit?: string | null; is_main?: boolean; optional?: boolean }[];
  steps?: string[];
}

export type SwapFailReason = 'locked' | 'consent' | 'limit' | 'provider' | 'not_found' | 'not_offered' | 'nothing' | 'network' | 'server';
export type SwapResult<T> = { ok: true; data: T } | { ok: false; reason: SwapFailReason };

function fail(res: { success: boolean; code?: string; errorCode?: string }): { ok: false; reason: SwapFailReason } {
  const code = (res as any).code ?? (res as any).errorCode ?? (res as any).error ?? '';
  if (code === 'feature_locked') return { ok: false, reason: 'locked' };
  if (code === 'AI_CONSENT_REQUIRED') return { ok: false, reason: 'consent' };
  if (code === 'AI_LIMIT_REACHED') return { ok: false, reason: 'limit' };
  if (code === 'PROVIDER_UNAVAILABLE') return { ok: false, reason: 'provider' };
  if (code === 'RECIPE_NOT_FOUND') return { ok: false, reason: 'not_found' };
  if (code === 'SWAP_NOT_OFFERED') return { ok: false, reason: 'not_offered' };
  if (code === 'NOTHING_TO_SWAP') return { ok: false, reason: 'nothing' };
  if (!code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'server' };
}

const offset = () => new Date().getTimezoneOffset();

/** With `choices` the server's nutrition covers only those swaps (the ones tapped on the recipe). */
export async function fetchSwaps(recipeKey: string, snapshot: RecipeSnapshot, choices?: { missing: string; inventory_item_id: string }[]): Promise<SwapResult<SwapsResult>> {
  const res = await apiClient.post<SwapsResult>(`/api/recipes/${encodeURIComponent(recipeKey)}/swaps`, { ...snapshot, ...(choices ? { choices } : {}), offset: offset() }, token(), 20000);
  if (res.success && res.data) return { ok: true, data: res.data };
  return fail(res as any);
}

export interface AdaptBody extends RecipeSnapshot {
  choices?: { missing: string; inventory_item_id: string }[];
  skipped?: string[];
}

export async function adaptRecipe(recipeKey: string, body: AdaptBody, idempotencyKey: string): Promise<SwapResult<AdaptResult>> {
  const res = await apiClient.post<AdaptResult>(`/api/recipes/${encodeURIComponent(recipeKey)}/adapt`, { ...body, offset: offset() }, token(), 45000, { headers: { 'Idempotency-Key': idempotencyKey }, userAction: true });
  if (res.success && res.data) return { ok: true, data: res.data };
  return fail(res as any);
}

export interface SwapRule { from_name: string; to_name: string; ratio: number; role: string }

let rulesCache: { at: number; rules: SwapRule[] } | null = null;
const RULES_TTL_MS = 60 * 60 * 1000;

/** Active rules for the recipe-list chip; cached for an hour, empty on any failure. */
export async function fetchSwapRules(now = Date.now()): Promise<SwapRule[]> {
  if (rulesCache && now - rulesCache.at < RULES_TTL_MS) return rulesCache.rules;
  const res = await apiClient.get<{ rules: SwapRule[] }>('/api/recipes/swaps/rules', token(), false);
  const rules = res.success && res.data?.rules ? res.data.rules : [];
  if (res.success) rulesCache = { at: now, rules };
  return rules;
}

export function resetSwapRulesCache(): void {
  rulesCache = null;
}

function norm(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-zA-Zа-яА-ЯіІїЇєЄґҐ0-9\s]/g, '').replace(/\s+/g, ' ');
}

const EMBEDDED_QTY = /^(.*?)[\s,\-–—]*(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l|oz|lb|pcs|г|кг|мл|л)\.?$/i;

/** "Сіль 18 г (0.63 oz)" → "Сіль 18 г": the imperial echo is not part of the name. */
function withoutParens(s: string): string {
  return s.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

function resolveEnglish(value: string): string | null {
  const key = getCanonicalProductKey(value);
  const en = key ? getProductEnglishName(key) : null;
  return en && en.trim() ? en.trim() : null;
}

/** A comma segment that the catalog knows as a product, not a prep note ("halved"). */
function segmentProductName(segment: string): string | null {
  const trimmed = withoutParens(segment);
  if (!trimmed) return null;
  const qty = trimmed.match(EMBEDDED_QTY);
  const name = (qty ? qty[1] : trimmed).trim();
  if (!name) return null;
  return resolveEnglish(name) ?? (getCanonicalProductKey(name) ? name : null);
}

/**
 * "Salt 30 g, pepper, lemon juice 20 g" is three products. "Cherry tomatoes,
 * halved" is still one — the tail is only how it is cut.
 */
export function splitCompoundIngredient<T extends { name: string; quantity?: number | null; unit?: string | null }>(ing: T): T[] {
  const parts = withoutParens(String(ing.name ?? '')).split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return [ing];
  const products = parts.map((part) => {
    const qty = part.match(EMBEDDED_QTY);
    const rawName = (qty ? qty[1] : part).trim();
    const product = segmentProductName(part);
    if (!product || !rawName) return null;
    const quantity = qty ? Number(String(qty[2]).replace(',', '.')) : undefined;
    const unit = qty ? qty[3] : undefined;
    return { ...ing, name: rawName, quantity, unit };
  });
  if (products.some((p) => p == null)) return [ing];
  const unique = new Set(products.map((p) => englishProductName(p!.name).toLowerCase()));
  return unique.size >= 2 ? (products as T[]) : [ing];
}

/** The English catalog name, so a Ukrainian "лимонний сік" still hits the English swap table. */
export function englishProductName(name: string): string {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return '';
  const direct = resolveEnglish(trimmed);
  if (direct) return direct;
  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2 && parts.filter((p) => segmentProductName(p)).length >= 2) {
    return trimmed;
  }
  const head = parts[0] ?? '';
  if (head && head !== trimmed) {
    const fromHead = resolveEnglish(head);
    if (fromHead) return fromHead;
  }
  return trimmed;
}

function looseMatch(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  // A list ("salt, pepper, lemon juice") must not match one item inside it.
  if (x.includes(',') || y.includes(',')) return false;
  if (x.includes(y) || y.includes(x)) return true;
  const xw = x.split(' ').filter((w) => w.length > 2);
  const yw = y.split(' ').filter((w) => w.length > 2);
  return xw.some((p) => yw.some((q) => p === q || p.startsWith(q) || q.startsWith(p)));
}

/** Same loose matcher the server uses, plus the product catalog across languages. */
export function namesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  // A seasoning list is not one product — "salt, pepper, lemon juice" must
  // not match the lemon-juice rule and replace the whole line with a lemon.
  if (splitCompoundIngredient({ name: a }).length > 1 || splitCompoundIngredient({ name: b }).length > 1) return false;
  if (isSameProduct(a, b)) return true;
  if (looseMatch(a, b)) return true;
  const ae = englishProductName(a);
  const be = englishProductName(b);
  if ((ae !== a || be !== b) && (isSameProduct(ae, be) || looseMatch(ae, be))) return true;
  return false;
}

/**
 * Fridge stand-ins from the editorial table, matched in any language. Used
 * only until the `/swaps` answer is in; that answer also applies the expiry,
 * allergen and quantity guardrails, so it is final once it arrives.
 *
 * Matching is the strict one of the shopping "Not found" sheet: the loose
 * matcher read "Pea protein powder" as peanut butter (pea / peanut) and
 * "coconut drink" as coconut oil, then offered Peanut butter for both.
 */
export function localFridgeSwaps(
  missing: readonly string[],
  inventory: readonly { id: string; name: string }[],
  rules: readonly SwapRule[],
): Swap[] {
  if (!missing.length || !inventory.length || !rules.length) return [];
  const tableProducts = new Set(rules.flatMap((r) => [productKey(r.from_name), productKey(r.to_name)]).filter(Boolean));
  const english = (s: string) => englishProductName(s) || s;
  const swaps: Swap[] = [];
  for (const name of missing) {
    if (splitCompoundIngredient({ name }).length > 1) continue;
    const options: SwapOption[] = [];
    const seen = new Set<string>();
    for (const rule of rules) {
      if (!ruleApplies(english(name), rule.from_name)) continue;
      for (const item of inventory) {
        if (seen.has(item.id)) continue;
        const have = english(item.name);
        // "Peanut butter" is its own product in the table, not a kind of butter.
        if (!fridgeHolds(have, rule.to_name) || (tableProducts.has(productKey(have)) && !sameProduct(have, rule.to_name))) continue;
        seen.add(item.id);
        options.push({
          inventory_item_id: item.id,
          name: item.name,
          grams: 0,
          ratio: rule.ratio || 1,
          note_key: null,
          rule_id: `${rule.from_name}>${rule.to_name}`,
        });
      }
    }
    if (options.length) {
      swaps.push({ missing: englishProductName(name) || name, grams_needed: 0, optional: false, options });
    }
    if (swaps.length >= 3) break;
  }
  return swaps;
}

/**
 * How many of the missing ingredients have a table swap in the fridge — the
 * "2 swaps" chip. Client-side estimate only; the sheet asks the server, which
 * also applies the expiry / allergen / quantity guardrails.
 */
export function countTableSwaps(missing: readonly string[], inventoryNames: readonly string[], rules: readonly SwapRule[]): number {
  if (!missing.length || !rules.length || !inventoryNames.length) return 0;
  let n = 0;
  for (const m of missing) {
    const hit = rules.some((r) => namesMatch(m, r.from_name) && inventoryNames.some((inv) => namesMatch(r.to_name, inv)));
    if (hit) n += 1;
  }
  return Math.min(n, 3);
}

/**
 * The adapted recipe as RecipeDetail understands it. Nutrition comes from the
 * server's database recomputation; without it the macros are 0 so RecipeDetail
 * shows no nutrition section rather than a stale or invented number.
 */
export function buildAdaptedRecipe(base: Recipe, data: AdaptResult | (SwapsResult & { chosen: { missing: string; option: SwapOption }[]; skipped: string[]; steps?: string[] })): Recipe {
  const isAdapt = 'variant_key' in data && Array.isArray((data as AdaptResult).ingredients);
  let ingredients: AdaptedIngredient[];
  let steps: string[];
  let swaps: { missing: string; name: string; grams: number; note_key: string | null; effect_note: string | null }[];
  if (isAdapt) {
    const d = data as AdaptResult;
    ingredients = d.ingredients;
    steps = d.steps;
    swaps = d.swaps;
  } else {
    const d = data as SwapsResult & { chosen: { missing: string; option: SwapOption }[]; skipped: string[]; steps?: string[] };
    const skipped = new Set(d.skipped.map((s) => s.toLowerCase()));
    ingredients = (base.ingredients ?? []).flatMap((ing: any): AdaptedIngredient[] => {
      const name = typeof ing === 'string' ? ing : String(ing?.name ?? '');
      if (skipped.has(name.toLowerCase())) return [];
      const c = d.chosen.find((x) => x.missing.toLowerCase() === name.toLowerCase());
      if (c) return [{ name: c.option.name, quantity: c.option.grams, unit: 'g', swapped: true, replaces: name, inventory_item_id: c.option.inventory_item_id }];
      return [{ name, quantity: typeof ing === 'object' ? ing?.quantity ?? null : null, unit: typeof ing === 'object' ? ing?.unit ?? null : null, swapped: false }];
    });
    steps = d.steps ?? (base.steps ?? []).map((s: any) => (typeof s === 'string' ? s : s?.description ?? ''));
    swaps = d.chosen.map((c) => ({ missing: c.missing, name: c.option.name, grams: c.option.grams, note_key: c.option.note_key, effect_note: null }));
  }
  const n = data.nutrition;
  const variantKey = (data as AdaptResult).variant_key ?? (data as SwapsResult).variant_key ?? `${data.recipe_key}#local`;
  return {
    ...base,
    id: `variant:${variantKey}`,
    recipe_key: variantKey,
    title: base.title,
    servings: data.servings || base.servings,
    ingredients: ingredients.map((i) => ({ name: i.name, quantity: Number(i.quantity ?? 0) || 0, unit: i.unit ?? '', available: true, swapped: i.swapped, replaces: i.replaces })) as Recipe['ingredients'],
    steps: steps.map((description, idx) => ({ number: idx + 1, description })),
    instructions: steps,
    calories: n?.adapted_per_serving.kcal ?? 0,
    protein: n?.adapted_per_serving.protein_g ?? 0,
    carbs: n?.adapted_per_serving.carbs_g ?? 0,
    fats: n?.adapted_per_serving.fat_g ?? 0,
    calories_per_100g: null,
    protein_per_100g: null,
    carbs_per_100g: null,
    fats_per_100g: null,
    adapted: { from: data.recipe_key, kcal_diff: n?.kcal_diff ?? null, swaps },
  } as unknown as Recipe;
}
