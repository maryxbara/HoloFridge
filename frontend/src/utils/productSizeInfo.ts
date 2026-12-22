/**
 * Everything the size editor needs about one product.
 *
 * The app describes "how much one of this is" in two different ways depending
 * on how the product is sold, and they live in separate catalog tables:
 *   - weight/volume products (yogurt, nuts) have a PACK size, e.g. 450 g
 *   - countable products (banana, egg) have a PIECE weight, e.g. 120 g
 *
 * Both are user-overridable through the same editor, so this resolves whichever
 * applies and reports the catalog default alongside the user's value.
 */

import {
  getProductById,
  getCatalogPackageEstimate,
  getCatalogAverageUnitInfoForKey,
  type PackageEstimate,
} from '@/data/manualAddSuggestions';
import { GENERIC_PRODUCT_EMOJI, resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import {
  customProductKey,
  getAlwaysHaveProductKeys,
  getProductNutritionOverride,
  getProductRule,
  getProductSizeOverride,
  isAlwaysHaveProduct,
  isCustomProductKey,
  type ProductNutritionOverride,
  type ProductSizeKind,
} from '@/utils/productSizeOverrides';

export type { ProductSizeKind };

export interface ProductSizeTarget {
  /** Catalog product id — the key overrides are stored under. */
  key: string;
  /** English fallback name; screens translate via `nameKey`. */
  name: string;
  nameKey: string;
  emoji: string;
  kind: ProductSizeKind;
  /** Unit the amount is expressed in. */
  unit: PackageEstimate['unit'];
  /** What the catalog assumes, or null when it has no opinion. */
  catalogAmount: number | null;
  /** What the user has saved, or null when they have not overridden it. */
  userAmount: number | null;
  /** The user's nutrition per 100 g for this product, or null when unset. */
  userNutrition: ProductNutritionOverride | null;
  /** The user marked this as always at home, so recipes never ask to buy it. */
  alwaysHave: boolean;
  /** True for products the user added themselves, which the catalog has no entry for. */
  isCustom: boolean;
}

/** Units offered when the user defines a product we know nothing about. */
export const CUSTOM_SIZE_UNITS: PackageEstimate['unit'][] = ['g', 'kg', 'ml', 'L'];

/**
 * Blank target for a product the user is about to name themselves.
 * The key is derived from the name on save, so it starts empty.
 */
export function createCustomProductSizeTarget(name = ''): ProductSizeTarget {
  return {
    key: '',
    name,
    nameKey: '',
    emoji: name ? resolveProductEmoji(name) : GENERIC_PRODUCT_EMOJI,
    kind: 'pack',
    unit: 'g',
    catalogAmount: null,
    userAmount: null,
    userNutrition: null,
    alwaysHave: false,
    isCustom: true,
  };
}

/**
 * Names of every product marked always-at-home, for the recipe matchers: the
 * catalog's English name for a known product (which is what inventory and
 * recipe names are matched in), the user's own wording for a custom one.
 */
export function getAlwaysHaveProductNames(): string[] {
  const names: string[] = [];
  for (const key of getAlwaysHaveProductKeys()) {
    if (isCustomProductKey(key)) {
      const name = getProductRule(key)?.name;
      if (name) names.push(name);
      continue;
    }
    const product = getProductById(key);
    if (product) names.push(product.defaultName);
  }
  return names;
}

/**
 * Resolve the editable size for a product key, which is either a catalog id or
 * a `custom:` key the user created. `fallbackName` lets callers holding only a
 * free-form name (an inventory item the catalog does not stock) find the custom
 * entry for it.
 */
export function getProductSizeTarget(
  key: string | null | undefined,
  fallbackName?: string | null,
): ProductSizeTarget | null {
  const customKey = key && isCustomProductKey(key)
    ? key
    : fallbackName
      ? customProductKey(fallbackName)
      : null;

  if (customKey) {
    // Only surface a custom target once the user has actually defined one;
    // otherwise every unknown product would sprout an empty row. A rule that
    // only sets nutrition, or only marks it always at home, counts as defined too.
    const custom = getProductRule(customKey);
    if (custom) {
      const name = custom.name || fallbackName || '';
      return {
        key: customKey,
        name,
        nameKey: '',
        emoji: resolveProductEmoji(name),
        kind: custom.kind ?? 'pack',
        unit: CUSTOM_SIZE_UNITS.includes(custom.unit as PackageEstimate['unit'])
          ? (custom.unit as PackageEstimate['unit'])
          : 'g',
        catalogAmount: null,
        userAmount: custom.amount ?? null,
        userNutrition: custom.nutrition ?? null,
        alwaysHave: custom.alwaysHave === true,
        isCustom: true,
      };
    }
  }

  if (!key) return null;
  const product = getProductById(key);
  if (!product) return null;

  const override = getProductSizeOverride(key);
  const base = {
    key,
    name: product.defaultName,
    nameKey: product.nameKey,
    emoji: product.emoji,
    userAmount: override?.amount ?? null,
    userNutrition: getProductNutritionOverride(key),
    alwaysHave: isAlwaysHaveProduct(key),
    isCustom: false,
  };

  if (product.defaultUnit === 'pcs') {
    const average = getCatalogAverageUnitInfoForKey(key);
    // Countable products are weighed in grams unless the catalog measures this
    // one by volume (drinks sold by the bottle).
    const byVolume = average?.weightG == null && average?.volumeMl != null;
    return {
      ...base,
      kind: 'piece',
      unit: byVolume ? 'ml' : 'g',
      catalogAmount: (byVolume ? average?.volumeMl : average?.weightG) ?? null,
      // An override saved in a different unit than the one we offer would render
      // a misleading number, so only surface it when the units agree.
      userAmount:
        override && override.unit.toLowerCase() === (byVolume ? 'ml' : 'g')
          ? override.amount
          : null,
    };
  }

  const estimate = getCatalogPackageEstimate(product);
  return {
    ...base,
    kind: 'pack',
    unit: estimate?.unit ?? product.defaultUnit,
    catalogAmount: estimate?.amount ?? null,
    userAmount:
      override && override.unit.toLowerCase() === (estimate?.unit ?? product.defaultUnit).toLowerCase()
        ? override.amount
        : null,
  };
}
