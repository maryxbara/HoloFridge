/**
 * "What do you want to cook?" on Shopping (boards N1, N2 — 7 Dec 2026).
 *
 * The member types (or dictates) a dish, e.g. "Lasagne for 4". Holo matches it
 * against its own recipe library — a title search, no model, every language —
 * and for the chosen recipe splits the ingredients into what is still to buy
 * and what is already at home, scaled to the servings asked for. Free for
 * everyone. Only when the library has nothing does a Premium member get an
 * AI ingredient list (POST /api/shopping-list/dish-ingredients, consent-gated).
 */

import { apiClient } from '@/services/api';
import { normalizeRecipe, type Recipe } from '@/store/useRecipeStore';
import type { InventoryItem } from '@/store/useInventoryStore';
import type { ShoppingListItem } from '@/store/useShoppingListStore';
import { checkInventoryDuplicate } from '@/shopping/atHome';
import { isAlwaysAtHome } from '@/recipes/fridgeMatch';
import { splitCompoundIngredient } from '@/recipes/swapApi';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { mergeRecipeIngredients } from '@/utils/mergeRecipeIngredients';
import { isSameOrVariantProduct } from '@/utils/productDetection';
import { getAlwaysHaveProductNames } from '@/utils/productSizeInfo';
import { scaleIngredientQuantity, servingsMultiplier } from '@/utils/recipeServings';
import { matchesAcrossLanguages } from '@/hooks/useProductTranslation';

export const DISH_MAX_MATCHES = 3;
export const DISH_MAX_SERVINGS = 20;

// ---------------------------------------------------------------------------
// Parsing "Lasagne for 4"
// ---------------------------------------------------------------------------

/** Words that join a dish to its number ("for 4", "на 4", "dla 4"). */
const CONNECTORS = new Set([
  'for', 'für', 'fur', 'pour', 'para', 'per', 'voor', 'til', 'för', 'dla', 'na', 'pentru',
  'для', 'на', 'за', 'po', 'x', '×', 'kohta', 'à', 'a', 'de', 'с', 'з', 'w',
]);

/** Serving words after the number, matched by prefix so cases and plurals pass. */
const SERVING_PREFIXES = [
  'people', 'person', 'pers', 'serving', 'portion', 'guest', 'pax', 'adult',
  'leute', 'gäst', 'gast', 'personne', 'couvert', 'persona', 'porcion', 'porción', 'comensal',
  'porzion', 'ospit', 'pessoa', 'porç', 'porc', 'personer', 'gæst',
  'henk', 'annos', 'hlö', 'osob', 'osób', 'porcj', 'asmen', 'porcij', 'persoan', 'porți', 'porti',
  'порц', 'персон', 'люд', 'чолов', 'челов', 'ос', 'гост', 'їдц', 'едок',
];

export interface ParsedDishQuery {
  /** The dish with the servings part removed, trimmed. */
  dish: string;
  /** Servings named in the text, or null when none was given. */
  servings: number | null;
}

export function parseDishQuery(raw: string): ParsedDishQuery {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return { dish: '', servings: null };
  const tokens = text.split(' ');
  let servings: number | null = null;
  let at = -1;
  for (let i = 0; i < tokens.length; i++) {
    const m = tokens[i].match(/^[x×]?(\d{1,2})[x×]?[.,!?]?$/i);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= DISH_MAX_SERVINGS) {
        servings = n;
        at = i;
        break;
      }
    }
  }
  if (at < 0) return { dish: stripPunctuation(text), servings: null };
  let from = at;
  let to = at;
  const joined = from > 0 && CONNECTORS.has(tokens[from - 1].toLowerCase());
  if (joined) from -= 1;
  const next = tokens[to + 1]?.toLowerCase().replace(/[.,!?]$/, '');
  const counted = !!next && SERVING_PREFIXES.some((p) => next.startsWith(p));
  if (counted) to += 1;
  // A number inside the name is part of the dish ("Pizza 4 formaggi"): it is a
  // serving count only when joined ("for 4"), counted ("4 people") or last.
  const last = at === tokens.length - 1;
  if (!joined && !counted && !last) return { dish: stripPunctuation(text), servings: null };
  const dish = stripPunctuation([...tokens.slice(0, from), ...tokens.slice(to + 1)].join(' '));
  return { dish, servings };
}

function stripPunctuation(s: string): string {
  return s.replace(/^[\s,.;:!?–—-]+|[\s,.;:!?–—-]+$/g, '').trim();
}

/**
 * Title searches to try, in order. The library matches a title fragment, so a
 * light stem lets "Lasagne" find "Lasagna" and "лазанью" find "Лазанья".
 */
export function searchVariants(dish: string): string[] {
  const clean = dish.trim();
  if (!clean) return [];
  const stem = (w: string) => (w.length >= 7 ? w.slice(0, -2) : w.length >= 5 ? w.slice(0, -1) : w);
  const words = clean.split(/\s+/).filter((w) => w.length >= 3);
  const longest = words.reduce((best, w) => (w.length > best.length ? w : best), '');
  const out = [clean];
  if (words.length <= 1) out.push(stem(clean));
  else if (longest) out.push(longest, stem(longest));
  return Array.from(new Set(out.map((v) => v.trim()).filter((v) => v.length >= 3)));
}

// ---------------------------------------------------------------------------
// Fridge split
// ---------------------------------------------------------------------------

export interface DishLine {
  name: string;
  /** Amount for the chosen servings; undefined when the recipe gives none. */
  quantity?: number;
  unit?: string;
  /** Already an unticked line on the shopping list. */
  onList?: boolean;
}

export interface DishPlan {
  toBuy: DishLine[];
  atHome: DishLine[];
  total: number;
}

interface RawIngredient {
  name: string;
  quantity?: number | null;
  unit?: string | null;
}

/** At home the way Shopping says it (atHome.ts) and the recipe page counts it. */
export function isIngredientAtHome(name: string, inventory: readonly InventoryItem[], alwaysHave: readonly string[]): boolean {
  if (checkInventoryDuplicate(name, inventory as InventoryItem[]).hasDuplicate) return true;
  const now = Date.now();
  const usable = inventory.some(
    (inv) =>
      inv.quantity > 0 &&
      !(inv.expiration_date && new Date(inv.expiration_date).getTime() < now) &&
      isSameOrVariantProduct(inv.name, name),
  );
  return usable || isAlwaysAtHome(name, alwaysHave);
}

export function isOnList(name: string, listItems: readonly Pick<ShoppingListItem, 'name' | 'is_checked'>[]): boolean {
  const key = name.toLowerCase().trim();
  return listItems.some((i) => !i.is_checked && (i.name.toLowerCase().trim() === key || matchesAcrossLanguages(i.name, name)));
}

export function buildDishPlan(
  ingredients: readonly RawIngredient[],
  opts: {
    baseServings?: number | null;
    servings: number;
    inventory: readonly InventoryItem[];
    listItems?: readonly Pick<ShoppingListItem, 'name' | 'is_checked'>[];
    alwaysHave?: readonly string[];
  },
): DishPlan {
  const alwaysHave = opts.alwaysHave ?? getAlwaysHaveProductNames();
  const factor = servingsMultiplier(opts.servings, opts.baseServings ?? opts.servings);
  const merged = mergeRecipeIngredients(
    ingredients.flatMap((ing) =>
      splitCompoundIngredient({
        name: String(ing.name ?? ''),
        quantity: typeof ing.quantity === 'number' ? ing.quantity : undefined,
        unit: ing.unit ?? undefined,
      }),
    ),
  );
  const toBuy: DishLine[] = [];
  const atHome: DishLine[] = [];
  const seen = new Set<string>();
  for (const ing of merged) {
    const name = cleanIngredientName(ing.name);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const line: DishLine = {
      name,
      quantity: scaleIngredientQuantity(ing.quantity, factor),
      unit: ing.unit || undefined,
    };
    if (isIngredientAtHome(name, opts.inventory, alwaysHave)) atHome.push(line);
    else toBuy.push({ ...line, onList: opts.listItems ? isOnList(name, opts.listItems) : false });
  }
  return { toBuy, atHome, total: toBuy.length + atHome.length };
}

// ---------------------------------------------------------------------------
// Network
// ---------------------------------------------------------------------------

/** Recipe-library title search (GET /api/recipes/search — no model, every plan). */
export async function searchDishRecipes(dish: string, token?: string): Promise<Recipe[]> {
  const found: Recipe[] = [];
  const ids = new Set<string>();
  for (const q of searchVariants(dish)) {
    const res = await apiClient.get<any[]>(`/api/recipes/search?q=${encodeURIComponent(q)}&limit=6`, token, true, 20000);
    if (!res.success || !Array.isArray(res.data)) continue;
    for (const raw of res.data) {
      if (!raw?.id || ids.has(String(raw.id))) continue;
      const recipe = normalizeRecipe({ ...raw });
      if (!recipe.ingredients?.length) continue;
      ids.add(String(raw.id));
      found.push(recipe);
    }
    if (found.length >= DISH_MAX_MATCHES) break;
  }
  return found.slice(0, DISH_MAX_MATCHES);
}

export interface AiDishResult {
  title: string;
  servings: number;
  ingredients: Array<{ name: string; quantity: number | null; unit: string | null; category: string }>;
  isDish: boolean;
}

export type AiDishOutcome =
  | { kind: 'ok'; result: AiDishResult }
  | { kind: 'none' }
  | { kind: 'refused' }
  | { kind: 'error' };

/** Premium only, after the library found nothing. Consent is checked by the API client. */
export async function fetchDishIngredients(dish: string, servings: number, token?: string): Promise<AiDishOutcome> {
  const res = await apiClient.post<AiDishResult>('/api/shopping-list/dish-ingredients', { dish, servings }, token, 45000);
  if (res.success && res.data) {
    return res.data.isDish && res.data.ingredients.length > 0 ? { kind: 'ok', result: res.data } : { kind: 'none' };
  }
  // Consent and plan/limit refusals are already surfaced by the API client
  // (consent screen, limit toast), so the caller stays quiet for them.
  if (res.code === 'AI_CONSENT_REQUIRED' || res.errorCode === 'AI_CONSENT_REQUIRED' || res.upgradeRequired || res.limitError) {
    return { kind: 'refused' };
  }
  return { kind: 'error' };
}
