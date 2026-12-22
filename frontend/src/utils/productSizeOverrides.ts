/**
 * The user's own rules for a product: how much one pack or one piece of it is,
 * and what its nutrition per 100 g is.
 *
 * The app guesses both from shared data (a pot of yogurt ~450 g, a banana
 * ~120 g; nutrition from the products database or a barcode). A user can
 * correct either guess for the products they actually buy, and their numbers
 * are then used everywhere: the Just Used deduction, package prefills,
 * piece-count hints, and the nutrition shown and totalled for meals.
 *
 * The two halves of a rule are independent — a rule may set only the size,
 * only the nutrition, or both.
 *
 * This module deliberately imports nothing. `manualAddSuggestions` and
 * `amountSystem` both read from it, and `productDetection` already imports
 * `manualAddSuggestions` — any import here would close that loop. Lookups are
 * therefore keyed by catalog product id only; callers holding a free-form name
 * resolve the key themselves with `getCanonicalProductKey`.
 *
 * The map mirrors `user_settings.product_sizes` and is pushed in by
 * `useUserStore` whenever settings are set, fetched or rehydrated.
 */

/** Whether an amount describes a pack the user buys or a single piece of it. */
export type ProductSizeKind = 'pack' | 'piece';

export interface ProductSizeOverride {
  /** How much one pack (or one piece, for countable products) is. */
  amount: number;
  /** Unit the amount is expressed in: the product's own g / kg / ml / L. */
  unit: string;
  /**
   * Display name, stored only for custom products the catalog does not know —
   * there is no `nameKey` to translate, so the user's own wording is kept.
   */
  name?: string;
  /**
   * How the user described the amount, stored only for custom products: the
   * catalog already says which of the two a known product uses. It labels the
   * entry; lookups treat both the same, since a product we do not stock has no
   * pack-conversion path of its own.
   */
  kind?: ProductSizeKind;
}

/** The four values a nutrition rule can set, per 100 g. Any of them may be unset. */
export interface ProductNutritionOverride {
  kcal?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
}

export type ProductNutritionField = 'kcal' | 'protein' | 'carbs' | 'fat';

export const PRODUCT_NUTRITION_FIELDS: ProductNutritionField[] = ['kcal', 'protein', 'carbs', 'fat'];

/**
 * One product's stored rule. Every part is optional, so an entry may carry a
 * size, a nutrition override, an always-at-home mark, or any mix — which is
 * why nothing here is required. `getProductSizeOverride` narrows it to the
 * size half for the conversion utils.
 */
export interface ProductRule {
  amount?: number;
  unit?: string;
  name?: string;
  kind?: ProductSizeKind;
  nutrition?: ProductNutritionOverride;
  /**
   * The user always has this at home (water, salt, oil) without keeping it in
   * the fridge list. Recipes count it as in the kitchen and never ask to buy it.
   */
  alwaysHave?: boolean;
}

/** The whole map, as stored in `user_settings.product_sizes`. */
export type ProductSizeOverrides = Record<string, ProductRule>;

/** Marks keys the user invented, so they cannot collide with a catalog id. */
const CUSTOM_PREFIX = 'custom:';

/**
 * Key for a product that is not in the catalog. Derived from the name so the
 * same entry is found again from anywhere, without a separate id to track.
 */
export function customProductKey(name: string): string {
  return CUSTOM_PREFIX + name.toLowerCase().trim().replace(/\s+/g, ' ');
}

export function isCustomProductKey(key: string): boolean {
  return key.startsWith(CUSTOM_PREFIX);
}

/**
 * Bounds per unit, so a stray keypress cannot poison every estimate. The floor
 * matters as much as the ceiling: sizes are divided by to get piece counts, so
 * a near-zero one turns every count into a number nothing can render.
 */
const SIZE_LIMITS: Record<string, { min: number; max: number }> = {
  g: { min: 1, max: 10000 },
  ml: { min: 1, max: 10000 },
  kg: { min: 0.01, max: 100 },
  l: { min: 0.01, max: 100 },
};

const DEFAULT_SIZE_LIMITS = { min: 1, max: 10000 };

/** What the editor is allowed to accept for a given unit. */
export function getProductSizeLimits(unit: string): { min: number; max: number } {
  return SIZE_LIMITS[unit.toLowerCase()] ?? DEFAULT_SIZE_LIMITS;
}

/**
 * Clamp a user-entered size to something physically plausible.
 * Returns null when the value is unusable (empty, zero, negative or NaN), which
 * callers treat as "no override". The editor range-checks before calling this,
 * so clamping here is the guard for values arriving from storage.
 */
export function clampProductSize(amount: number, unit: string): number | null {
  if (typeof amount !== 'number' || !isFinite(amount) || amount <= 0) return null;
  const { min, max } = getProductSizeLimits(unit);
  return Math.min(Math.max(amount, min), max);
}

/**
 * Bounds per nutrition field, per 100 g. Zero is a real answer here (water has
 * no calories, egg white no fat), so unlike sizes the floor is 0; the ceilings
 * are the physical maximums — pure fat is ~900 kcal, and no macro can exceed
 * the 100 g the value is measured against.
 */
const NUTRITION_LIMITS: Record<ProductNutritionField, { min: number; max: number }> = {
  kcal: { min: 0, max: 1000 },
  protein: { min: 0, max: 100 },
  carbs: { min: 0, max: 100 },
  fat: { min: 0, max: 100 },
};

/** What the editor is allowed to accept for one nutrition field. */
export function getNutritionLimits(field: ProductNutritionField): { min: number; max: number } {
  return NUTRITION_LIMITS[field];
}

/** Clamp one stored nutrition value; null when it is unusable (empty, NaN). */
export function clampNutritionValue(
  field: ProductNutritionField,
  value: unknown,
): number | null {
  const amount = Number(value);
  if (value == null || value === '' || !isFinite(amount)) return null;
  const { min, max } = NUTRITION_LIMITS[field];
  return Math.min(Math.max(amount, min), max);
}

/**
 * Keep only the fields that carry a usable number. Returns null when nothing
 * does, which callers treat as "no nutrition rule".
 */
export function sanitizeProductNutrition(
  value: ProductNutritionOverride | null | undefined,
): ProductNutritionOverride | null {
  if (!value || typeof value !== 'object') return null;
  const clean: ProductNutritionOverride = {};
  let hasAny = false;
  for (const field of PRODUCT_NUTRITION_FIELDS) {
    const amount = clampNutritionValue(field, value[field]);
    if (amount == null) continue;
    clean[field] = amount;
    hasAny = true;
  }
  return hasAny ? clean : null;
}

let rules: ProductSizeOverrides = {};

/** Drop anything unusable, so a half-written entry cannot reach the resolvers. */
function sanitizeRule(value: unknown): ProductRule | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as ProductRule;
  const rule: ProductRule = {};

  const unit = String(raw.unit || '');
  const amount = unit ? clampProductSize(Number(raw.amount), unit) : null;
  if (amount != null && unit) {
    rule.amount = amount;
    rule.unit = unit;
  }

  const nutrition = sanitizeProductNutrition(raw.nutrition);
  if (nutrition) rule.nutrition = nutrition;

  // Strictly `true`: anything else from storage means "not marked".
  if (raw.alwaysHave === true) rule.alwaysHave = true;

  // An entry that sets nothing is not a rule.
  if (rule.amount == null && !rule.nutrition && !rule.alwaysHave) return null;

  if (raw.name) rule.name = String(raw.name);
  if (raw.kind === 'pack' || raw.kind === 'piece') rule.kind = raw.kind;
  return rule;
}

/**
 * Replace the whole rule map. Entries that fail validation are dropped
 * rather than rejected wholesale, since this data round-trips through a JSONB
 * column and an older client could have written anything into it.
 */
export function setProductSizeOverrides(next: ProductSizeOverrides | null | undefined): void {
  const clean: ProductSizeOverrides = {};
  if (next && typeof next === 'object') {
    for (const [key, value] of Object.entries(next)) {
      if (!key) continue;
      const rule = sanitizeRule(value);
      if (rule) clean[key] = rule;
    }
  }
  rules = clean;
}

/** The user's size for a catalog product, or null when they have not set one. */
export function getProductSizeOverride(catalogId: string | null | undefined): ProductSizeOverride | null {
  const rule = catalogId ? rules[catalogId] : null;
  if (!rule || rule.amount == null || !rule.unit) return null;
  const entry: ProductSizeOverride = { amount: rule.amount, unit: rule.unit };
  if (rule.name) entry.name = rule.name;
  if (rule.kind) entry.kind = rule.kind;
  return entry;
}

/** The user's nutrition per 100 g for a product, or null when they set none. */
export function getProductNutritionOverride(
  catalogId: string | null | undefined,
): ProductNutritionOverride | null {
  const rule = catalogId ? rules[catalogId] : null;
  return rule?.nutrition ?? null;
}

/** Same lookup, falling back to a custom entry keyed by the product's name. */
export function getProductNutritionOverrideByName(
  catalogId: string | null | undefined,
  name: string | null | undefined,
): ProductNutritionOverride | null {
  const byId = getProductNutritionOverride(catalogId);
  if (byId) return byId;
  if (!name) return null;
  return getProductNutritionOverride(customProductKey(name));
}

/** The whole stored rule, for the editor and the rules list. */
export function getProductRule(key: string | null | undefined): ProductRule | null {
  if (!key) return null;
  return rules[key] ?? null;
}

/** Whether the user marked this product as always at home. */
export function isAlwaysHaveProduct(key: string | null | undefined): boolean {
  return !!key && rules[key]?.alwaysHave === true;
}

/**
 * Keys of every product marked always-at-home. Callers that match recipe
 * ingredients turn these into names themselves (`getAlwaysHaveProductNames`
 * in productSizeInfo), since this module cannot read the catalog.
 */
export function getAlwaysHaveProductKeys(): string[] {
  return Object.keys(rules).filter((key) => rules[key]?.alwaysHave === true);
}

/**
 * Same lookup, but falling back to a custom entry keyed by the product's name.
 * Used on paths that carry a free-form name, so a size the user set for a
 * product we do not stock still applies.
 */
export function getProductSizeOverrideByName(
  catalogId: string | null | undefined,
  name: string | null | undefined,
): ProductSizeOverride | null {
  const byId = getProductSizeOverride(catalogId);
  if (byId) return byId;
  if (!name) return null;
  return getProductSizeOverride(customProductKey(name));
}

/** Current map, for screens that list what the user has set. */
export function getAllProductSizeOverrides(): ProductSizeOverrides {
  return rules;
}
