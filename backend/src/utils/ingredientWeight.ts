/**
 * How much an ingredient line weighs, in grams.
 *
 * The cooked batch weight is what puts a recipe's macros on a per-100 g footing,
 * and it is only ever as good as this conversion: a batch summed as if "2 tbsp
 * olive oil" weighed 2 g comes out light, which reads back as a dish far more
 * energy-dense than it is.
 *
 * Two things make a line hard to weigh, and both are handled here:
 *
 *   - The unit is not a weight. Volumes convert at cooking densities (≈1 g/ml
 *     for the watery things recipes measure this way), and countable units need
 *     a per-item weight, which depends on what the item is — an egg is 50 g and
 *     a potato is 150 g.
 *   - There is no quantity at all, because the amount was written into the name:
 *     "Cooked potatoes, cubes - 1200 g (42.33 oz)". Thousands of imported rows
 *     look like this, and a sum that reads only the quantity field misses the
 *     bulk of the dish.
 */

/** An ingredient as the recipe rows store it. */
export interface WeighableIngredient {
  name?: string | null;
  quantity?: number | string | null;
  unit?: string | null;
}

/**
 * Grams named inside an ingredient's text.
 *
 * A trailing parenthesised unit is the imperial restatement of the amount just
 * given ("900 g (31.75 oz)"), so those are skipped rather than added on top.
 */
export function gramsInName(name: string): number {
  let total = 0;
  const re = /(\d+(?:\.\d+)?)\s*(g|kg|ml|l)\b(?!\s*\))/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(name)) !== null) {
    const value = parseFloat(match[1]);
    if (!Number.isFinite(value)) continue;
    const unit = match[2].toLowerCase();
    total += unit === 'kg' || unit === 'l' ? value * 1000 : value;
  }
  return total;
}

/** Per-item weights for things recipes count rather than weigh. */
const PIECE_WEIGHT_BY_NAME: Array<[string, number]> = [
  ['garlic clove', 5],
  ['clove of garlic', 5],
  ['chicken breast', 170],
  ['chicken thigh', 120],
  ['chicken leg', 200],
  ['egg', 50],
  ['garlic', 5],
  ['onion', 110],
  ['shallot', 30],
  ['potato', 150],
  ['tomato', 100],
  ['apple', 150],
  ['pear', 150],
  ['peach', 150],
  ['banana', 100],
  ['orange', 80],
  ['lemon', 80],
  ['lime', 80],
  ['carrot', 70],
  ['bell', 120],
  ['pepper', 120],
  ['tortilla', 40],
  ['bread', 30],
  ['mushroom', 15],
  ['sausage', 100],
  ['zucchini', 200],
  ['cucumber', 200],
  ['avocado', 150],
  ['celery', 60],
];

/** Units that are a weight, or convert to one at cooking densities. */
const GRAMS_PER_UNIT: Record<string, number> = {
  g: 1, gram: 1, grams: 1,
  kg: 1000, kilogram: 1000, kilograms: 1000,
  oz: 28.35, ounce: 28.35, ounces: 28.35,
  lb: 453.6, pound: 453.6, pounds: 453.6,
  ml: 1, milliliter: 1, milliliters: 1,
  l: 1000, liter: 1000, litre: 1000, liters: 1000,
  cup: 240, cups: 240,
  tbsp: 15, tablespoon: 15, tablespoons: 15,
  tsp: 5, teaspoon: 5, teaspoons: 5,
  pinch: 0.5, dash: 0.5,
  bunch: 50,
  can: 400, cans: 400,
  clove: 5, cloves: 5,
  sprig: 2, sprigs: 2,
  leaf: 1, leaves: 1,
  slice: 25, slices: 25,
  fillet: 170, fillets: 170,
  stick: 113, sticks: 113,
  head: 300,
  stalk: 60, stalks: 60,
  strip: 15, strips: 15,
  handful: 30,
  splash: 5,
  drizzle: 5,
};

/** Units meaning "this many of them", where the weight comes from the name. */
const COUNTING_UNITS = new Set(['', 'piece', 'pieces', 'pcs', 'unit', 'units', 'whole']);

/** A per-item weight for a counted ingredient, by what the ingredient is. */
function pieceWeightG(name: string): number | null {
  const lower = name.toLowerCase();
  for (const [needle, grams] of PIECE_WEIGHT_BY_NAME) {
    if (lower.includes(needle)) return grams;
  }
  return null;
}

/**
 * The same per-item weights, matched on whole words (plural allowed), for a
 * name a person typed: "egg" and "eggs" weigh 50 g, "eggplant" weighs nothing
 * here rather than an egg's 50 g.
 */
export function pieceWeightForName(name: string): number | null {
  const lower = name.toLowerCase();
  for (const [needle, grams] of PIECE_WEIGHT_BY_NAME) {
    if (new RegExp(`(?<![\\p{L}])${needle}(?:e?s)?(?![\\p{L}])`, 'u').test(lower)) return grams;
  }
  return null;
}

/** A quantity that can be counted on, or null. */
function usableQuantity(quantity: unknown): number | null {
  const value = typeof quantity === 'number' ? quantity : parseFloat(String(quantity ?? ''));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * What one ingredient line contributes to the batch, or 0 when it cannot be
 * weighed at all. Salt "to taste" genuinely has no weight, so 0 is an answer
 * here rather than a failure.
 */
export function ingredientGrams(ingredient: WeighableIngredient): number {
  const name = String(ingredient?.name ?? '');
  const quantity = usableQuantity(ingredient?.quantity);

  // No quantity field: the amount, if there is one, is in the name.
  if (quantity === null) return gramsInName(name);

  const unit = String(ingredient?.unit ?? '').toLowerCase().trim();
  const perUnit = GRAMS_PER_UNIT[unit];
  if (perUnit !== undefined) return quantity * perUnit;

  if (COUNTING_UNITS.has(unit)) {
    const piece = pieceWeightG(name);
    if (piece !== null) return quantity * piece;
    // A count in the dozens is not a count of vegetables; those rows carry a
    // gram amount that lost its unit somewhere upstream.
    if (quantity > 10) return quantity;
    return quantity * 50;
  }

  // An unrecognised unit is still a count of something.
  const piece = pieceWeightG(name);
  return quantity * (piece ?? 50);
}

/** What the finished batch weighs, summed over its ingredients. */
export function batchWeightG(ingredients: WeighableIngredient[]): number {
  if (!Array.isArray(ingredients)) return 0;
  return ingredients.reduce((total, ingredient) => total + ingredientGrams(ingredient), 0);
}
