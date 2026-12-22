/**
 * The everyday products of "What's in your kitchen?" (onboarding setup) and the
 * "What's in your fridge?" tap grid (QuickFridgeScreen). Data only, so the
 * onboarding steps can show them without loading the recipe services.
 */
import { PRODUCT_SUGGESTIONS, type ProductSuggestion } from '@/data/manualAddSuggestions';

/** Catalog ids, in grid order. */
export const QUICK_FRIDGE_IDS = [
  'eggs',
  'milk',
  'butter',
  'cheese',
  'yogurt',
  'chicken',
  'tomato',
  'cucumber',
  'onion',
  'garlic',
  'potato',
  'carrot',
  'apple',
  'banana',
  'lemon',
  'bread',
  'rice',
  'pasta',
  'oats',
  'flour',
  'oliveoil',
  'sugar',
  'ham',
  'salmon',
] as const;

export function quickFridgeProducts(): ProductSuggestion[] {
  const byId = new Map(PRODUCT_SUGGESTIONS.map((p) => [p.id, p]));
  return QUICK_FRIDGE_IDS.map((id) => byId.get(id)).filter((p): p is ProductSuggestion => !!p);
}


/** The product's name in the app language, as the manual-add catalog names it. */
export function kitchenProductName(product: ProductSuggestion, translate: (key: string, fallback: string) => string): string {
  if (product.localizedName) return product.localizedName;
  return translate(product.nameKey, product.defaultName);
}
