/**
 * Photo → draft → grounded preview (A6 steps 2–4, B4.2, B4.3).
 *
 * The model names things: for each item a name, a gram estimate, a
 * confidence, a visible barcode and which fridge item it probably is, plus its
 * own per-100 g estimate. Numbers come from FatSecret / Open Food Facts per
 * 100 g × grams (`nutrition/math.ts`). No match for the dish → the closest
 * everyday food the model named (`name_generic`) is looked up instead and the
 * row is an estimate, low confidence. Nothing in any database → the model's
 * per-100 g estimate, when it passes `plausiblePer100`, as an 'ai' row (Mariia,
 * 12 Oct: "if not from database, the model counts it"), low confidence and
 * marked as Holo's estimate; only an implausible one leaves the row `unmatched`.
 *
 * Estimates are the most likely portion, not the larger of two (Mariia, 20 Oct:
 * "neither systematically too high nor too low"). The model also gives each
 * item a realistic weight range; the server turns it into the meal's kcal range
 * and a recommended figure, all from the same per-100 g values
 * (`nutrition/math.ts` `portionRange`, `mealEstimate`). The meal's range is
 * held to about ±100–150 kcal of the estimate (Mariia, 20 Oct), the item
 * ranges narrowed to match (`capMealRange`).
 *
 * Which database food stands for a plate item (`groundItem`): the catalog and
 * FatSecret before a fuzzy pick among Holo's branded packs, tried by every
 * name the model gave — "raw green apple" is the catalog's green apple, not
 * "Juvo Organic Raw Meal, Green Apple" (31 Oct: 666 kcal for one apple). A
 * hit is checked the way fridge nutrition checks one (`nutrition/enrich.ts`):
 * one that cannot be the food is skipped, a branded pack only counts when it
 * roughly agrees with the model's own per-100 g figure, and any other source
 * when it is not several times off it. The model's figure only rules a hit
 * out; the numbers stay the database's.
 *
 * Fridge links (`matchInventory`) come from the user's own items and, when the
 * app shows family items, those of family members whose items the user may
 * use up (B4.6 family rule), matched in code across languages by product key.
 *
 * The prompt carries only the user's own inventory names — never quantities,
 * prices, goals, a family member's items or anything from HealthKit (B4.7).
 */

import { aiCall, type AiCallPayload, type AiCallResult } from '../ai/aiCall.js';
import type { MealPhotoOutput } from '../ai/schemas/mealPhoto.js';
import { ground, normalizeName, type GroundDeps } from '../nutrition/ground.js';
import { matchCatalogName } from '../nutrition/catalog.js';
import { matchProblem, roughlyAgrees } from '../nutrition/enrich.js';
import type { GroundOutcome, GroundedFood } from '../nutrition/types.js';
import { getProductKey } from '../utils/productNameTranslation.js';
import { PRODUCT_NAME_TRANSLATIONS } from '../data/productNameTranslations.js';
import {
  KCAL_ATWATER_TOLERANCE,
  capMealRange,
  itemMacros,
  mealEstimate,
  mealTotal,
  per100Consistent,
  portionRange,
  roundKcal,
  type EstimatedItem,
  type MealEstimate,
} from '../nutrition/math.js';
import { SUPPORTED_LANGUAGES, isSupportedLanguage, type SupportedLanguageCode } from '../utils/languageDetection.js';
import { estimateTokens } from '../services/holoScopedContext.js';
import { logger } from '../utils/logger.js';
import type { PreviewItem } from './previewStore.js';

/** `family`: a family member's item; listed after the user's own and never sent to the model. */
export interface InventoryName {
  id: string;
  name: string;
  family?: boolean;
}

export interface AnalyzeDeps {
  ai?: <T>(task: 'meal_photo', payload: AiCallPayload) => Promise<AiCallResult<T>>;
  ground?: typeof ground;
  groundDeps?: GroundDeps;
  /** Whole-alias catalog lookup for the item's other names; tests stub this. */
  catalogMatch?: typeof matchCatalogName;
  region?: string | null;
  language?: string | null;
}

/**
 * `tokens_used`: what the photo call read and wrote, for the photo action's token total.
 * `estimate`: the counted rows at their range ends and recommended weights; null when none counted.
 */
export type AnalyzeOutcome =
  | { status: 'ok'; items: PreviewItem[]; totals: ReturnType<typeof mealTotal>; estimate: MealEstimate | null; model: string; tokens_used: number }
  | { status: 'not_food'; tokens_used: number };

export const MAX_INVENTORY_NAMES = 60;

/**
 * The fridge names the photo prompt may carry, in estimated tokens. The call
 * reads ~1,415 with no names (the photo alone is ~930), and the action may read
 * 1,500; names that do not fit are still matched in code by the dish's name.
 */
export const INVENTORY_NAMES_TOKEN_BUDGET = 50;

/**
 * Sampling temperature for the photo draft. The same plate used to come back
 * with 100 g, 120 g and 150 g of pancake on three taps; at 0 the gram estimates
 * are repeatable. Dropped silently by aiCall for models without sampling.
 */
export const PHOTO_TEMPERATURE = 0;

/** App/API code → the language `name` is written in. Unknown codes read as English. */
export function photoLanguage(code: string | null | undefined): SupportedLanguageCode {
  const raw = (code ?? '').trim().toLowerCase();
  const short = raw === 'uk' ? 'ua' : raw.split(/[-_]/)[0];
  return isSupportedLanguage(short) ? short : 'en';
}

export function buildPrompt(inventory: InventoryName[], language: SupportedLanguageCode = 'en'): { system: string; user: string } {
  const lines: string[] = [];
  let used = 0;
  for (const item of inventory.filter((i) => !i.family).slice(0, MAX_INVENTORY_NAMES)) {
    const line = `- ${item.name}`;
    used += estimateTokens(line) + 1;
    if (used > INVENTORY_NAMES_TOKEN_BUDGET) break;
    lines.push(line);
  }
  const names = lines.join('\n');
  const languageName = SUPPORTED_LANGUAGES[language];
  return {
    system:
      'Identify the foods in a meal photo; return JSON matching the schema. ' +
      'Each edible component is an item, sauces, dressings, cheese, nuts and toppings included; skip decoration. ' +
      'Cooking oil or butter only when visible or the dish is normally cooked in it; restaurants use more than home, never assume a lot. ' +
      'Judge grams by food volume and density, not plate size; nuts, cheese and sauces weigh more than they look. ' +
      'Scale by cutlery, hands or packaging, else the typical portion of that dish. ' +
      'grams_estimate: most likely edible weight, never padded; grams_min/grams_max: realistic range, wider when unsure, longer on the likelier side. ' +
      'Count only what is on the plate. confidence "low" when portion or food is unclear. ' +
      'per_100g: typical values as served, used only without a database match; no nutrients elsewhere. ' +
      'Not food: is_food false, items [].',
    user:
      (names ? `The user's fridge currently has these items (name only):\n${names}\n\n` : '') +
      `The user's app language is ${languageName}. Write every name in ${languageName} only, the way the user would say it, ` +
      'never mixing alphabets or languages inside one name. ' +
      'name_en: plain English name with cooking state for a database lookup (poached egg, cooked rice; no brands). ' +
      'name_generic: closest plain everyday food a nutrition database surely lists, 1-3 English words ' +
      '(pink pickled turnip → pickled vegetables), else as name_en. ' +
      'matches_inventory_hint: a fridge name above, or null.',
  };
}

/** Words that only say the food is uncooked; the catalog lists it under the plain name. */
const PLAIN_STATE = /(?<![\p{L}\p{N}])(?:raw|fresh|ripe|uncooked)(?![\p{L}\p{N}])/gu;

/** "raw green apple" → "green apple". */
export function plainName(name: string): string {
  return normalizeName(name.replace(PLAIN_STATE, ' '));
}

function words(name: string): string[] {
  return normalizeName(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

/** The English name of a product the dictionary knows, in any language it is written in. */
function englishName(name: string): string | null {
  const key = getProductKey(name);
  return key ? PRODUCT_NAME_TRANSLATIONS[key]?.en ?? null : null;
}

/**
 * One food named more or less specifically: every word of the shorter English
 * name is in the longer one and both end on the same word, so "green apple"
 * is the fridge's "Apples", while "apple juice" and "pineapple" are not.
 */
function sameFood(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  if (x.length === 0 || y.length === 0 || x[x.length - 1] !== y[y.length - 1]) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.every((w) => long.includes(w));
}

/**
 * The fridge item a plate item is, or null. Names are compared across
 * languages: the stored name of a fridge item is often the catalog's English
 * one while the model names the plate in the app language. In order: the same
 * spelling, the same product key, the same food in English (`sameFood`), and
 * the model's own hint contained in a fridge name. The inventory order breaks
 * ties, so the caller lists the user's own items first.
 */
export function matchInventory(
  item: { hint?: string | null; name?: string | null; name_en?: string | null; name_generic?: string | null },
  inventory: InventoryName[],
): string | null {
  if (inventory.length === 0) return null;
  const local = [item.hint, item.name].filter((n): n is string => !!n && !!normalizeName(n));
  const english = [item.name_en, item.name_en ? plainName(item.name_en) : null, item.name_generic].filter((n): n is string => !!n && !!normalizeName(n));
  const all = [...local, ...english];
  if (all.length === 0) return null;

  const spelled = new Set(all.map(normalizeName));
  const exact = inventory.find((i) => spelled.has(normalizeName(i.name)));
  if (exact) return exact.id;

  const keys = new Set(all.map((n) => getProductKey(n)).filter(Boolean));
  const byKey = keys.size ? inventory.find((i) => keys.has(getProductKey(i.name))) : undefined;
  if (byKey) return byKey.id;

  const englishOf = [...english, ...local.map(englishName).filter((n): n is string => !!n)];
  const byFood = inventory.find((i) => {
    const fridge = englishName(i.name) ?? i.name;
    return englishOf.some((n) => sameFood(n, fridge));
  });
  if (byFood) return byFood.id;

  const h = item.hint ? normalizeName(item.hint) : '';
  if (h.length < 3) return null;
  const partial = inventory.find((i) => {
    const n = normalizeName(i.name);
    return n.length >= 3 && (n.includes(h) || h.includes(n));
  });
  return partial?.id ?? null;
}

/** A database food the plate item may be counted as; `estimate` when it is the closest everyday food. */
interface FoodPick {
  food: GroundedFood;
  estimate: boolean;
}

/** kcal per 100 g further apart than this, and at least twice the smaller, cannot be the same food. */
export const FAR_OFF_KCAL = 80;

/**
 * Whether a database food cannot be the plate item: the fridge checks
 * (`matchProblem`), then the model's own per-100 g figure — a branded pack has
 * to roughly agree with it, any other source only must not be far off it.
 */
export function unlikelyFood(
  itemName: string,
  food: GroundedFood,
  via: Extract<GroundOutcome, { status: 'matched' }>['via'],
  own: NonNullable<PreviewItem['per_100g']> | null,
): boolean {
  if (matchProblem(itemName, null, food)) return true;
  if (!own) return false;
  if (via === 'holo_db') {
    return !roughlyAgrees(food, { calories_per_100g: own.kcal_100g, protein_per_100g: own.protein_100g, carbs_per_100g: own.carbs_100g, fat_per_100g: own.fat_100g });
  }
  const hi = Math.max(food.kcal_100g, own.kcal_100g);
  const lo = Math.min(food.kcal_100g, own.kcal_100g);
  return hi - lo > FAR_OFF_KCAL && hi > 2 * lo;
}

/**
 * The database food for one plate item, or null. A branded pack from Holo's
 * product base is kept back while any other name may still reach the catalog
 * or FatSecret; each name is looked up once.
 */
async function groundItem(
  d: MealPhotoOutput['items'][number],
  own: NonNullable<PreviewItem['per_100g']> | null,
  lookup: { userId: string; region: string | null; language: string | null },
  groundFn: typeof ground,
  groundDeps: GroundDeps,
  catalogMatch: typeof matchCatalogName,
): Promise<FoodPick | null> {
  const itemName = d.name_en || d.name;
  const tried = new Set<string>();
  let branded: FoodPick | null = null;

  /** The pick when the outcome settles the item; a usable branded pack is only kept back. */
  const take = (outcome: GroundOutcome, estimate: boolean): FoodPick | null => {
    if (outcome.status !== 'matched' || unlikelyFood(itemName, outcome.food, outcome.via, own)) return null;
    if (outcome.via === 'holo_db') {
      branded ??= { food: outcome.food, estimate };
      return null;
    }
    return { food: outcome.food, estimate };
  };

  const primary = normalizeName(itemName);
  tried.add(primary);
  const first = take(await groundFn({ name: itemName, barcode: d.barcode_visible, ...lookup }, groundDeps), false);
  if (first) return first;

  // The same food under its plain or app-language name, from the catalog only.
  for (const alt of [plainName(itemName), d.name]) {
    const n = normalizeName(alt ?? '');
    if (n.length < 2 || tried.has(n)) continue;
    tried.add(n);
    const food = await catalogMatch(n, { supabase: groundDeps.supabase, language: lookup.language }).catch(() => null);
    const hit = food ? take({ status: 'matched', food, via: 'catalog' }, false) : null;
    if (hit) return hit;
  }

  const generic = normalizeName(d.name_generic ?? '');
  if (generic.length >= 2 && !tried.has(generic)) {
    tried.add(generic);
    const close = take(await groundFn({ name: d.name_generic!, barcode: null, ...lookup }, groundDeps), true);
    if (close) return close;
  }

  return branded;
}

export function presetsFor(grams: number): [number, number, number] {
  const r = (g: number) => Math.max(1, Math.round(g));
  return [r(grams * 0.75), r(grams), r(grams * 1.25)];
}

/** kcal may differ from 4·protein + 4·carbs + 9·fat by this share (fibre, alcohol, rounding) or 25 kcal. */
export const AI_KCAL_TOLERANCE = KCAL_ATWATER_TOLERANCE;

/**
 * The model's per-100 g estimate in the database's shape, or null when it
 * cannot be real food: macros over 100 g, or kcal that disagree with them.
 */
export function plausiblePer100(p: MealPhotoOutput['items'][number]['per_100g']): NonNullable<PreviewItem['per_100g']> | null {
  if (!p) return null;
  const per100 = { kcal_100g: p.kcal, protein_100g: p.protein_g, carbs_100g: p.carbs_g, fat_100g: p.fat_g };
  return per100Consistent(per100) ? per100 : null;
}

export async function analyzePhoto(
  input: { userId: string; imageUrl: string; inventory: InventoryName[]; language?: string | null },
  deps: AnalyzeDeps = {},
): Promise<AnalyzeOutcome> {
  const call = deps.ai ?? (aiCall as AnalyzeDeps['ai'])!;
  const groundFn = deps.ground ?? ground;
  const prompt = buildPrompt(input.inventory, photoLanguage(input.language ?? deps.language));

  const result = await call<MealPhotoOutput>('meal_photo', {
    system: prompt.system,
    user: prompt.user,
    images: [{ url: input.imageUrl }],
    temperature: PHOTO_TEMPERATURE,
    attribution: { userId: input.userId, featureKey: 'meal.photo' },
  });

  const tokensUsed = (result.tokensIn ?? 0) + (result.tokensOut ?? 0);
  const draft = result.data;
  if (!draft || !draft.is_food || draft.items.length === 0) return { status: 'not_food', tokens_used: tokensUsed };

  const items: PreviewItem[] = [];
  const counted: EstimatedItem[] = [];
  /** Index in `items` of each `counted` entry. */
  const countedAt: number[] = [];
  for (const [idx, d] of draft.items.entries()) {
    const grams = Math.max(1, Math.round(d.grams_estimate));
    const rangeFor = (confidence: PreviewItem['confidence']) => portionRange(grams, d.grams_min, d.grams_max, confidence);
    const lookup = { userId: input.userId, region: deps.region ?? null, language: input.language ?? deps.language ?? null };
    const own = plausiblePer100(d.per_100g);
    const picked = await groundItem(d, own, lookup, groundFn, deps.groundDeps ?? {}, deps.catalogMatch ?? matchCatalogName);
    const estimate = picked?.estimate ?? false;
    const inventoryId = matchInventory({ hint: d.matches_inventory_hint, name: d.name, name_en: d.name_en, name_generic: d.name_generic }, input.inventory);
    if (picked) {
      const m = itemMacros(picked.food, grams);
      const confidence = estimate ? 'low' : d.confidence;
      const range = rangeFor(confidence);
      countedAt.push(items.length);
      counted.push({ per100: picked.food, range });
      items.push({
        idx,
        name: d.name,
        name_en: d.name_en,
        grams,
        confidence,
        db_source: picked.food.db_source,
        db_ref: picked.food.db_ref,
        food_name: picked.food.name,
        inventory_item_id: inventoryId,
        kcal: m.kcal,
        protein_g: m.protein_g,
        carbs_g: m.carbs_g,
        fat_g: m.fat_g,
        presets: presetsFor(grams),
        grams_min: range.grams_min,
        grams_max: range.grams_max,
        grams_recommended: range.grams_recommended,
        ...(estimate ? { estimate: true } : {}),
      });
    } else if (own) {
      const per100 = own;
      const m = itemMacros(per100, grams);
      const range = rangeFor('low');
      countedAt.push(items.length);
      counted.push({ per100, range });
      items.push({
        idx,
        name: d.name,
        name_en: d.name_en,
        grams,
        confidence: 'low',
        db_source: 'ai',
        db_ref: null,
        food_name: null,
        inventory_item_id: inventoryId,
        kcal: m.kcal,
        protein_g: m.protein_g,
        carbs_g: m.carbs_g,
        fat_g: m.fat_g,
        presets: presetsFor(grams),
        grams_min: range.grams_min,
        grams_max: range.grams_max,
        grams_recommended: range.grams_recommended,
        estimate: true,
        per_100g: per100,
      });
    } else {
      const range = rangeFor(d.confidence);
      items.push({
        idx,
        name: d.name,
        name_en: d.name_en,
        grams,
        confidence: d.confidence,
        db_source: 'unmatched',
        db_ref: null,
        food_name: null,
        inventory_item_id: inventoryId,
        kcal: 0,
        protein_g: 0,
        carbs_g: 0,
        fat_g: 0,
        presets: presetsFor(grams),
        grams_min: range.grams_min,
        grams_max: range.grams_max,
        grams_recommended: range.grams_recommended,
      });
    }
  }

  const capped = capMealRange(counted);
  capped.forEach(({ range }, k) => {
    Object.assign(items[countedAt[k]], { grams_min: range.grams_min, grams_max: range.grams_max, grams_recommended: range.grams_recommended });
  });

  const totals = mealTotal(items.filter((i) => i.db_source !== 'unmatched'));
  const sources = (s: PreviewItem['db_source']) => items.filter((i) => i.db_source === s).length;
  // Counts only: grams and kcal never reach the logs (B4.7).
  logger.info(
    { items: items.length, database: items.length - sources('ai') - sources('unmatched'), closest_food: items.filter((i) => i.estimate && i.db_source !== 'ai').length, holo_estimate: sources('ai'), unmatched: sources('unmatched') },
    'meal photo grounded',
  );
  return {
    status: 'ok',
    items,
    totals: { ...totals, kcal: roundKcal(totals.kcal) },
    estimate: capped.length ? mealEstimate(capped) : null,
    model: result.model,
    tokens_used: tokensUsed,
  };
}
