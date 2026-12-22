/**
 * Turn a recipe ingredient's amount into the whole-unit count the shopping list
 * stores.
 *
 * The list holds what you pick off a shelf — 2 packs of cheese, 4 beetroots —
 * not the grams a recipe asks for, so a weight or volume has to be divided by
 * how much comes in one of those. That divisor already lives in the product
 * catalog and is keyed by canonical product key, so it resolves from an
 * ingredient name written in any of the app's languages:
 *
 *   - countable products (beetroot, tomato) → average weight of one piece
 *   - packaged products (cheese, chia seeds) → typical package size
 *   - anything else → 1, unchanged from before
 *
 * Rounding is always up. A shopping list that sends you home with too little
 * defeats its purpose, and 2.5 packs of cheese is a trip for 3.
 *
 * Amounts arrive here already scaled to the servings the user chose, so this
 * only converts units — it never scales.
 */
import { INVENTORY_CATEGORIES } from '@/config/constants';
import { normalizeUnit } from '@/utils/amountSystem';
import { getCanonicalProductKey } from '@/utils/productDetection';
import {
  PRODUCT_SUGGESTIONS,
  getAverageUnitInfoForKey,
  getPackageEstimate,
} from '@/data/manualAddSuggestions';

export interface ShoppingQuantity {
  quantity: number;
  unit: string;
}

/** What the shopping list has always stored for "one of something". */
const PIECES_UNIT = 'pieces';

/**
 * Shopping rows are whole units, and `normalizeToShoppingPieces` reads anything
 * from 100 up as a weight that leaked through and flattens it to 1. Staying
 * below that keeps a converted count from being thrown away.
 */
const MAX_PIECES = 99;

const COUNT_UNITS = new Set(['pcs']);

/** Grams in one of each weight unit; the key is a canonical `normalizeUnit` value. */
const GRAMS_PER_UNIT: Record<string, number> = {
  g: 1,
  kg: 1000,
  oz: 28.349523125,
  lb: 453.59237,
};

/** Millilitres in one of each volume unit. */
const ML_PER_UNIT: Record<string, number> = {
  ml: 1,
  L: 1000,
  'fl oz': 29.5735295625,
  gal: 3785.411784,
};

/**
 * The catalog entry for a canonical product key.
 *
 * A catalog row is reachable by two different names and they do not always
 * agree: its `id` is singular ("tomato") while the key detection returns comes
 * from its `nameKey` and is usually plural ("tomatoes"). Dozens of products
 * differ that way, so matching on `id` alone quietly misses them — which for a
 * product sold by weight would mean falling back to a single item.
 */
function catalogProduct(key: string) {
  const nameKey = `products.${key}`;
  return PRODUCT_SUGGESTIONS.find((p) => p.id === key || p.nameKey === nameKey);
}

/** A whole count in the range the shopping list can actually hold. */
function clampToPieces(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.min(Math.ceil(value), MAX_PIECES);
}

/** The catalog's average size of one piece, in grams or millilitres. */
function perPieceAmount(key: string, weight: boolean): number | null {
  const average = getAverageUnitInfoForKey(key);
  const value = weight ? average?.weightG : average?.volumeMl;
  return value && value > 0 ? value : null;
}

/** The catalog's typical package size, converted to grams or millilitres. */
function perPackageAmount(
  product: ReturnType<typeof catalogProduct>,
  weight: boolean,
): number | null {
  const pack = product ? getPackageEstimate(product) : null;
  if (!pack) return null;
  const base = weight ? GRAMS_PER_UNIT[pack.unit] : ML_PER_UNIT[pack.unit];
  // A pack measured in ml tells us nothing about a recipe asking for grams.
  if (!base) return null;
  return pack.amount * base;
}

/**
 * How much of the product comes in the one thing the user buys, in grams when
 * `weight` is true and millilitres otherwise. Null when the catalog knows no
 * size for it, which is the honest answer for loose or unrecognised goods.
 *
 * Which "one thing" that is comes from the catalog's own `defaultUnit`: a
 * product sold in pieces means a single tomato, anything else means a pack or a
 * bag. Following that matters wherever both sizes exist — potatoes have an
 * average piece weight *and* a 1 kg bag, and 3 kg is 3 bags to buy rather than
 * 18 potatoes to count.
 */
function amountPerPurchasedUnit(
  productName: string,
  weight: boolean,
): number | null {
  const key = getCanonicalProductKey(productName);
  if (!key) return null;

  const product = catalogProduct(key);
  const countable = !product || product.defaultUnit === 'pcs';

  return countable
    ? perPieceAmount(key, weight) ?? perPackageAmount(product, weight)
    : perPackageAmount(product, weight) ?? perPieceAmount(key, weight);
}

/**
 * The quantity and unit to store for one ingredient of a recipe being added to
 * the shopping list.
 *
 * `category` is the aisle the item is being filed under; passing the value that
 * will be stored keeps the seasoning rule below in step with it.
 */
export function toShoppingQuantity(
  name: string,
  quantity: number | null | undefined,
  unit: string | null | undefined,
  category?: string | null,
): ShoppingQuantity {
  const single: ShoppingQuantity = { quantity: 1, unit: PIECES_UNIT };

  // Seasonings are bought by the jar no matter what the recipe asks for: a
  // pinch of salt and two teaspoons of it are the same shopping trip. This is
  // the explicit rule that keeps them at 1 rather than letting them land there
  // because nothing else matched.
  if (category === INVENTORY_CATEGORIES.SPICES_SEASONINGS) return single;

  const amount = Number(quantity);
  if (!Number.isFinite(amount) || amount <= 0) return single;

  const canonicalUnit = normalizeUnit(unit);

  // Already a count of things — keep it, just make it whole.
  if (COUNT_UNITS.has(canonicalUnit)) {
    return { quantity: clampToPieces(amount), unit: PIECES_UNIT };
  }

  const grams = GRAMS_PER_UNIT[canonicalUnit];
  const millilitres = ML_PER_UNIT[canonicalUnit];
  // Recipe units (tbsp, cloves, slices, a pinch) describe a portion of a
  // product rather than an amount of it, so there is nothing to divide.
  if (!grams && !millilitres) return single;

  const isWeight = Boolean(grams);
  const total = amount * (grams || millilitres);
  const perUnit = amountPerPurchasedUnit(name, isWeight);
  if (!perUnit) return single;

  return { quantity: clampToPieces(total / perUnit), unit: PIECES_UNIT };
}
