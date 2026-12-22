/**
 * Shared shapes for the nutrition grounding service (B4.3).
 *
 * A `Food` is a database row we can do arithmetic on: per-100 g values plus an
 * optional serving weight. `db_source` + `db_ref` identify it for foods_cache
 * and meal_items. Values are numbers or null — null means the database did
 * not say, and "unknown is not zero" (A4): a null kcal_100g makes the food
 * unusable for the Kcal flow rather than a free zero-calorie item.
 */

/** 'catalog' = ingredient_catalog (USDA values, see catalog.ts); never written to foods_cache. */
export type DbSource = 'fatsecret' | 'off' | 'catalog';

export interface Food {
  db_source: DbSource;
  db_ref: string;
  name: string;
  brand: string | null;
  kcal_100g: number | null;
  protein_100g: number | null;
  carbs_100g: number | null;
  fat_100g: number | null;
  /** Grams in the database's default serving, when it reports one. */
  serving_g: number | null;
  /** Human-readable serving label from the database, when it reports one. */
  serving_label: string | null;
  /** Barcode the food was resolved from, when it was. */
  barcode: string | null;
}

/** A food we can compute with: every per-100 g macro present. */
export type GroundedFood = Food & {
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
};

export function isGrounded(food: Food | null | undefined): food is GroundedFood {
  return (
    !!food &&
    food.kcal_100g != null &&
    food.protein_100g != null &&
    food.carbs_100g != null &&
    food.fat_100g != null
  );
}

export interface GroundRequest {
  /** English or local-language name as typed or as identified. */
  name?: string | null;
  /** Visible or scanned barcode; any length 8–14, normalised to GTIN-13. */
  barcode?: string | null;
  /** FatSecret region / language hints (ISO codes). */
  region?: string | null;
  language?: string | null;
  /** The user on whose behalf the lookup runs, for the per-user OFF cap. */
  userId?: string | null;
}

export type GroundOutcome =
  | { status: 'matched'; food: GroundedFood; via: 'cache' | 'holo_db' | 'off' | 'fatsecret' | 'catalog' }
  | { status: 'unmatched'; reason: 'no_match' | 'no_nutrition' | 'provider_unavailable' | 'rate_limited' };

/** Attribution each source requires wherever its data is shown (A5). */
export const ATTRIBUTION: Record<DbSource, string> = {
  fatsecret: 'Powered by fatsecret Platform API',
  off: 'Data: Open Food Facts (ODbL)',
  catalog: 'Data: USDA FoodData Central',
};
