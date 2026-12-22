/**
 * Insight Event Tracker
 * 
 * Lightweight service that emits insight events from existing app flows.
 * All calls are fire-and-forget: errors are logged but never thrown.
 * 
 * Integration points:
 *  - Inventory: addItem -> purchase_added / inventory_added
 *  - Inventory: updateItem (quantity decrease) -> inventory_consumed
 *  - Inventory: deleteItem/deleteBatch -> item_discarded / item_expired_removed
 *  - Recipe: cook now -> recipe_cooked
 *  - Recipe: open detail -> recipe_opened
 *  - Expiry: check expiring items -> expiry_check
 *
 * Product events carry `metadata.qty` / `metadata.unit` — the amount as the
 * user sees it — so Analytics can say "4.2 L" or "18 pcs" rather than only
 * the gram estimate.
 */

import { useInsightsStore, type InsightEvent } from '@/store/useInsightsStore';
import { useUserStore } from '@/store/useUserStore';
import { useAuthStore } from '@/store/useAuthStore';
import type { InventoryItem } from '@/store/useInventoryStore';
import { resolveNutritionPer100g } from '@/utils/productNutrition';
import { currencyFor } from '@/utils/currencyFor';
import { daysBeforeExpiry, RESCUE_WINDOW_DAYS } from '@/savings/savings';

// --------------- Helpers ---------------

function getUserId(): string | null {
  const authState = useAuthStore.getState();
  if (!authState.user?.id) return null;
  return authState.user.id;
}

function getUserCountry(): string | undefined {
  return useUserStore.getState().settings?.country;
}

function getUserCurrency(): string | undefined {
  return useUserStore.getState().settings?.currency?.code;
}

/** Check if an item is near expiry (within 2 days) */
function isNearExpiry(expirationDate: string | null | undefined): boolean {
  if (!expirationDate) return false;
  const exp = new Date(expirationDate);
  const now = new Date();
  const diffDays = (exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays <= 2 && diffDays >= -7; // within 2 days or recently expired (up to 7 days ago)
}

/** Check if an item is expired */
function isExpired(expirationDate: string | null | undefined): boolean {
  if (!expirationDate) return false;
  return new Date(expirationDate) < new Date();
}

/** Estimate grams from quantity and unit */
function estimateGrams(quantity: number, unit: string): number {
  const u = (unit || '').toLowerCase().trim();
  if (['g', 'grams', 'gram'].includes(u)) return quantity;
  if (['kg', 'kilograms', 'kilogram'].includes(u)) return quantity * 1000;
  if (['ml', 'milliliters', 'milliliter'].includes(u)) return quantity; // ~1g per ml for water-like
  if (['l', 'liters', 'liter', 'litres', 'litre'].includes(u)) return quantity * 1000;
  if (['oz', 'ounces', 'ounce'].includes(u)) return quantity * 28.35;
  if (['lb', 'lbs', 'pounds', 'pound'].includes(u)) return quantity * 453.6;
  if (['pcs', 'pieces', 'piece', 'units', 'unit', 'items', 'item'].includes(u)) {
    return quantity * 200; // rough estimate: 200g per piece
  }
  // Default: assume grams if unit unknown
  return quantity * 200;
}

function amountMetadata(quantity: number, unit: string): Record<string, unknown> {
  return { qty: Math.round(quantity * 100) / 100, unit: (unit || '').trim() || 'pcs' };
}

/** Estimate kcal from item nutrition and grams, honouring the user's product rule */
function estimateKcal(item: InventoryItem, grams: number): number | undefined {
  const { calories } = resolveNutritionPer100g(item);
  if (calories && grams > 0) {
    return (calories / 100) * grams;
  }
  return undefined;
}

/**
 * What Home's savings need to judge this use later (savings/savings.ts): the
 * item's date, its own price per unit in the app currency, and its category
 * for the typical-price estimate when it has no price.
 */
function savingsMetadata(item: InventoryItem): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (item.expiration_date) out.exp = item.expiration_date.slice(0, 10);
  const price = Number(item.price_per_unit);
  if (price > 0) {
    out.price = Math.round(price * 10000) / 10000;
    try {
      const settings = useUserStore.getState().settings;
      out.cur = currencyFor(settings?.currency?.code, settings?.language, settings?.country);
    } catch {}
  }
  if (item.category) out.category = item.category;
  return out;
}

/** Used today, on or before its date, with RESCUE_WINDOW_DAYS or fewer left. */
function isRescueUse(expirationDate: string | null | undefined): boolean {
  const days = daysBeforeExpiry(new Date().toISOString(), expirationDate);
  return days !== null && days >= 0 && days <= RESCUE_WINDOW_DAYS;
}

// --------------- Public API ---------------

/**
 * Track when a user adds an item to inventory.
 * If item has a price, also emits purchase_added.
 */
export function trackInventoryAdded(item: InventoryItem, opts?: { source?: 'shopping_list' }): void {
  const userId = getUserId();
  if (!userId) return;

  const grams = estimateGrams(item.quantity, item.unit);
  const kcal = estimateKcal(item, grams);
  const country = getUserCountry();
  const currency = getUserCurrency();

  const baseEvent: Partial<InsightEvent> = {
    user_id: userId,
    country_code: country,
    currency,
    product_id: item.id,
    product_name: item.name,
    quantity_g: grams,
    energy_kcal: kcal,
    confidence: item.price_per_unit ? 70 : 40,
    // `source` on every add from now on, so Analytics can tell "none from the list" from "not recorded yet".
    metadata: { ...amountMetadata(item.quantity, item.unit), source: opts?.source ?? 'other' },
  };

  // Track inventory_added
  useInsightsStore.getState().trackEvent({
    ...baseEvent,
    event_type: 'inventory_added',
  } as InsightEvent);

  // If item has price, also track purchase
  if (item.price_per_unit && item.price_per_unit > 0) {
    const totalPrice = item.price_per_unit * item.quantity;
    useInsightsStore.getState().trackEvent({
      ...baseEvent,
      event_type: 'purchase_added',
      amount_original: totalPrice,
      confidence: 80,
    } as InsightEvent);
  }
}

/**
 * Track when inventory quantity decreases (consumption).
 * Call with the item BEFORE update and the new quantity.
 */
export function trackInventoryConsumed(
  item: InventoryItem,
  previousQuantity: number,
  newQuantity: number,
): void {
  const userId = getUserId();
  if (!userId) return;

  const quantityUsed = previousQuantity - newQuantity;
  if (quantityUsed <= 0) return; // quantity increased, not consumption

  const gramsUsed = estimateGrams(quantityUsed, item.unit);
  const kcal = estimateKcal(item, gramsUsed);
  const nearExpiry = isNearExpiry(item.expiration_date);

  useInsightsStore.getState().trackEvent({
    user_id: userId,
    event_type: 'inventory_consumed',
    country_code: getUserCountry(),
    currency: getUserCurrency(),
    product_id: item.id,
    product_name: item.name,
    quantity_g: gramsUsed,
    energy_kcal: kcal,
    near_expiry: nearExpiry,
    confidence: 60,
    metadata: { ...amountMetadata(quantityUsed, item.unit), ...savingsMetadata(item) },
  });
  // Used on or before its date while it was ending soon: a saving moment (Home's savings, the store rating).
  try {
    if (isRescueUse(item.expiration_date)) {
      const { onSavingMoment } = require('@/savings/moment') as typeof import('@/savings/moment');
      onSavingMoment();
    }
  } catch {}
}

/**
 * Track when an item is deleted (discarded or expired-removed).
 * Determines event type based on expiration date.
 */
export function trackItemRemoved(item: InventoryItem): void {
  const userId = getUserId();
  if (!userId) return;

  const grams = estimateGrams(item.quantity, item.unit);
  const expired = isExpired(item.expiration_date);
  const kcal = estimateKcal(item, grams);

  useInsightsStore.getState().trackEvent({
    user_id: userId,
    event_type: expired ? 'item_expired_removed' : 'item_discarded',
    country_code: getUserCountry(),
    currency: getUserCurrency(),
    product_id: item.id,
    product_name: item.name,
    quantity_g: grams,
    energy_kcal: kcal,
    near_expiry: false,
    confidence: 50,
    metadata: amountMetadata(item.quantity, item.unit),
  });
}

/**
 * Track when items are deleted in batch.
 * Each item gets an individual event.
 */
export function trackBatchRemoved(items: InventoryItem[]): void {
  for (const item of items) {
    trackItemRemoved(item);
  }
}

/**
 * Track when a recipe is cooked.
 * Called from RecipeDetailScreen handleCookNow.
 */
export function trackRecipeCooked(params: {
  recipeId: string;
  recipeName: string;
  servings?: number;
  totalKcal?: number;
  ingredientCostUSD?: number;
  /**
   * Macros in grams for the amount actually logged, i.e. on the same basis as
   * `totalKcal`. Callers that log one portion pass one portion; callers that
   * log several pass the sum.
   */
  macrosLogged?: { protein: number; fat: number; carbs: number };
  /** True when ingredients without nutrition data were skipped in the calculation. */
  isEstimate?: boolean;
  /**
   * Analytics "from fridge": the Recipes cards' rule at cook time (`isFromFridge(fridgeMatch(…))`
   * before anything is deducted); the Make My Recipe flows cook from fridge products by definition.
   */
  fromFridge?: boolean;
}): void {
  const userId = getUserId();
  if (!userId) return;

  const metadata: Record<string, any> = {};
  if (params.macrosLogged) {
    metadata.protein_g = params.macrosLogged.protein;
    metadata.fat_g = params.macrosLogged.fat;
    metadata.carbs_g = params.macrosLogged.carbs;
  }
  if (params.isEstimate !== undefined) {
    metadata.isEstimate = params.isEstimate;
  }
  metadata.from_fridge = params.fromFridge === true;

  useInsightsStore.getState().trackEvent({
    user_id: userId,
    event_type: 'recipe_cooked',
    country_code: getUserCountry(),
    currency: getUserCurrency(),
    recipe_id: params.recipeId,
    recipe_name: params.recipeName,
    servings: params.servings ?? 2,
    energy_kcal: params.totalKcal,
    amount_base: params.ingredientCostUSD,
    confidence: params.totalKcal ? 70 : 40,
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
  });
}

/**
 * Track when a recipe detail screen is opened.
 * Used for the recipe_explorer achievement.
 */
export function trackRecipeOpened(params: {
  recipeId: string;
  recipeName: string;
}): void {
  const userId = getUserId();
  if (!userId) return;

  useInsightsStore.getState().trackEvent({
    user_id: userId,
    event_type: 'recipe_opened',
    country_code: getUserCountry(),
    recipe_id: params.recipeId,
    recipe_name: params.recipeName,
    confidence: 90,
  } as InsightEvent);
}

/**
 * Track when a user checks expiring items.
 * Used for the fresh_mind achievement.
 */
export function trackExpiryCheck(): void {
  const userId = getUserId();
  if (!userId) return;

  useInsightsStore.getState().trackEvent({
    user_id: userId,
    event_type: 'expiry_check',
    country_code: getUserCountry(),
    confidence: 90,
  } as InsightEvent);
}

/**
 * Measuring (14 Dec 2026, Mariia): one row per tap on the new retention
 * features, so their use can be counted before the next upgrade. Fire and
 * forget, like every event here; nothing personal beyond the user's own row.
 *
 *   cook_now:     open · another · cook · add_missing · decide · chip_quick · chip_no_oven
 *   fridge_check: open · done (kept, used, gone) · undo
 *   buy_less:     set · keep
 *   checkin_dish: yes · no
 *   coach_invite: shared · dismissed
 */
export type MeasuredFeature = 'cook_now' | 'fridge_check' | 'buy_less' | 'checkin_dish' | 'coach_invite';

export function trackFeature(feature: MeasuredFeature, action: string, extra?: Record<string, string | number | boolean>): void {
  const userId = getUserId();
  if (!userId) return;
  useInsightsStore.getState().trackEvent({
    user_id: userId,
    event_type: 'feature_used',
    country_code: getUserCountry(),
    confidence: 100,
    metadata: { f: feature, a: action, ...(extra ?? {}) },
  } as InsightEvent);
}
