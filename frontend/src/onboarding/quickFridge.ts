/**
 * "What's in your fridge?" (QuickFridgeScreen): 24 everyday products from the
 * manual-add catalog, tapped instead of typed, saved through the inventory
 * store's `addItem` with the defaults manual add uses, then "You can cook N
 * recipes right now" from the For-you fridge pool (`recipes/rotation.ts`).
 * No model call anywhere: the catalog is bundled, the save is the inventory
 * insert, the count is the library match re-scored on the device.
 */

import type { ProductSuggestion } from '@/data/manualAddSuggestions';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { isInventoryLimitError, type InventoryLimitError } from '@/features/subscription/inventoryLimit';
import { cookableFromPool, fetchForYou, localDate, type ForYouItem } from '@/recipes/rotation';
import type { DietGoal } from '@/recipes/diets';
import type { AddItemOptions, AddItemResult, InventoryItem } from '@/store/useInventoryStore';

export { QUICK_FRIDGE_IDS, quickFridgeProducts } from './kitchenProducts';
import { quickFridgeProducts } from './kitchenProducts';

export type QuickFridgeItem = Omit<InventoryItem, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'use_first_score'>;

/**
 * One tapped product as manual add saves it: "1 pcs", the catalog's category
 * and location (placed by the storage rules, `locationSource: 'auto'`), the
 * emoji through the shared resolver, no expiry so the store estimates one.
 */
export function toQuickFridgeItem(product: ProductSuggestion): QuickFridgeItem {
  return {
    name: product.defaultName,
    category: product.defaultCategory,
    location: product.defaultLocation,
    quantity: product.defaultQuantity ?? 1,
    unit: 'pcs',
    is_open: false,
    expiration_date: null,
    price_per_unit: null,
    emoji: resolveProductEmoji(product.defaultName, product.defaultCategory, product.emoji),
    calories_per_100g: null,
    protein_per_100g: null,
    fat_per_100g: null,
    carbs_per_100g: null,
    nutrition_source: null,
  };
}

export const QUICK_FRIDGE_ADD_OPTIONS: AddItemOptions = { locationSource: 'auto' };

export type QuickFridgeAdd = (item: QuickFridgeItem, opts: AddItemOptions) => Promise<AddItemResult>;

export interface QuickFridgeSaveResult {
  /** Ids saved by this saver so far, in the order they were saved. */
  savedIds: string[];
  /** The plan's product limit stopped the save; the ids before it are saved. */
  limitError: InventoryLimitError | null;
}

/**
 * `addItem` merges a repeat into the existing row by adding its quantity, so
 * the grid must never send a product twice. Calls while a save runs share it;
 * a finished save answers every later call without adding anything; after a
 * failure or the limit, a retry sends only the products not saved yet.
 */
export function createQuickFridgeSaver(add: QuickFridgeAdd): (ids: readonly string[]) => Promise<QuickFridgeSaveResult> {
  const byId = new Map(quickFridgeProducts().map((p) => [p.id, p]));
  const saved: string[] = [];
  let running: Promise<QuickFridgeSaveResult> | null = null;
  let finished: QuickFridgeSaveResult | null = null;

  const run = async (ids: readonly string[]): Promise<QuickFridgeSaveResult> => {
    for (const id of ids) {
      if (saved.includes(id)) continue;
      const product = byId.get(id);
      if (!product) continue;
      try {
        await add(toQuickFridgeItem(product), QUICK_FRIDGE_ADD_OPTIONS);
      } catch (error) {
        if (isInventoryLimitError(error)) return { savedIds: [...saved], limitError: error };
        throw error;
      }
      saved.push(id);
    }
    return { savedIds: [...saved], limitError: null };
  };

  return (ids) => {
    if (finished) return Promise.resolve(finished);
    if (running) return running;
    const promise = run(ids).then(
      (result) => {
        running = null;
        if (!result.limitError) finished = result;
        return result;
      },
      (error) => {
        running = null;
        throw error;
      },
    );
    running = promise;
    return promise;
  };
}

export const REVEAL_RECIPES = 3;

export interface QuickFridgeReveal {
  /** Pool recipes the fridge covers within FRIDGE_MAX_MISSING, as the Recipes entry card counts them. */
  count: number;
  /** The most complete of them, for the cards under the count. */
  recipes: ForYouItem[];
}

export function revealFromPool(pool: readonly ForYouItem[], fridgeNames: readonly string[]): QuickFridgeReveal {
  const cookable = cookableFromPool(pool, fridgeNames);
  const ranked = cookable
    .map((item, index) => ({ item, index, missing: item.total - item.matched }))
    .sort((a, b) => a.missing - b.missing || a.index - b.index)
    .map((r) => r.item);
  return { count: cookable.length, recipes: ranked.slice(0, REVEAL_RECIPES) };
}

/** A failed read is a count of 0: the reveal then shows its calm line and still lets the user go on. */
export async function loadQuickFridgeReveal(
  fridgeNames: readonly string[],
  goals: readonly DietGoal[],
  lang?: string,
): Promise<QuickFridgeReveal> {
  try {
    const state = await fetchForYou(localDate(), goals, lang);
    if (state.status !== 'ready') return { count: 0, recipes: [] };
    return revealFromPool(state.pool ?? [], fridgeNames);
  } catch {
    return { count: 0, recipes: [] };
  }
}

export interface QuickFridgeCardInputs {
  userId: string | null;
  /** The account whose inventory last finished loading; until it is this one, empty means "not known yet". */
  loadedFor: string | null;
  ownCount: number;
  /** Family products shown on Home; 0 when the family toggle is off. */
  familyCount: number;
}

/** Home's "Fill your fridge in 20 seconds": only for an empty fridge that has actually loaded. */
export function quickFridgeCardVisible(s: QuickFridgeCardInputs): boolean {
  return !!s.userId && s.loadedFor === s.userId && s.ownCount === 0 && s.familyCount === 0;
}
