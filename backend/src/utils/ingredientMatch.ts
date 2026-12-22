/**
 * Shared ingredient name matching and amount resolution.
 *
 * Nutrition and cost both have to answer the same two questions about an
 * ingredient row — "which known food is this?" and "how many grams of it?" —
 * and they used to answer them with two independent copies of the logic. The
 * copies drifted, so the cost side still billed 2.4 kg of "Water/broth" at the
 * unknown-food rate while the nutrition side had already learned to read it as
 * water. Both now share this module.
 */

/**
 * Lowercase, and turn punctuation into a separator rather than deleting it.
 *
 * Deleting it collapsed "Water/broth" into "waterbroth", which matches neither
 * word and fell through to whatever default the caller had.
 */
export function normalizeIngredientName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "leeks" -> "leek", so a plural spelling still finds its entry. */
export function singularize(normalized: string): string {
  return normalized
    .split(' ')
    .map((word) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word))
    .join(' ');
}

/** Whole-word containment: "boiling water" must not match "oil". */
export function containsPhrase(haystack: string, phrase: string): boolean {
  return ` ${haystack} `.includes(` ${phrase} `);
}

/** Where a whole-word phrase starts in the name, or -1. */
export function phrasePosition(haystack: string, phrase: string): number {
  const index = ` ${haystack} `.indexOf(` ${phrase} `);
  return index < 0 ? -1 : index;
}

/**
 * The best key for a name: the one that starts earliest, and among those the
 * longest.
 *
 * An ingredient name leads with the food and qualifies it afterwards, so the
 * earliest match is the food itself — "Tuna (in water)" is tuna, not water.
 * Longest-at-that-position then settles "Green beans" against "beans".
 */
export function bestKeyFor(haystack: string, keys: string[]): string | null {
  let best: string | null = null;
  let bestPos = Number.MAX_SAFE_INTEGER;
  for (const key of keys) {
    const pos = phrasePosition(haystack, key);
    if (pos < 0) continue;
    if (pos < bestPos || (pos === bestPos && best !== null && key.length > best.length)) {
      best = key;
      bestPos = pos;
    }
  }
  return best;
}

/**
 * Look a name up in a table of known foods: exact, then singular, then the best
 * whole-word key. Returns null when nothing is known, so the caller can report
 * its coverage instead of inventing a value.
 */
export function lookupIngredient<T>(
  ingredientName: string,
  table: Record<string, T>,
  keys: string[] = Object.keys(table),
): T | null {
  const normalized = normalizeIngredientName(ingredientName);
  if (!normalized) return null;
  if (table[normalized]) return table[normalized];

  const singular = singularize(normalized);
  if (table[singular]) return table[singular];

  const key = bestKeyFor(normalized, keys) ?? bestKeyFor(singular, keys);
  return key ? table[key] : null;
}

/**
 * The amount an ingredient states inside its own name, in grams, or null.
 *
 * The generator sometimes writes the amount into the name and leaves quantity
 * null — "Chickpeas, drained - 1200 g (42.33 oz)" with quantity null. 16% of
 * stored ingredients look like this and they are frequently the main one (650 g
 * of chicken, 1200 g of cabbage), so reading the quantity alone lost an average
 * of 378 g of food per recipe.
 */
export function gramsStatedInName(ingredientName: string): number | null {
  // Metric only: an "(42.33 oz)" restatement follows the grams and must not be
  // read as a second amount.
  const match = ingredientName.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/i);
  if (!match) return null;
  const value = parseFloat(match[1].replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = match[2].toLowerCase();
  return unit === 'kg' || unit === 'l' ? value * 1000 : value;
}

/**
 * Grams for a quantity in some unit. `density` (g/ml) is supplied by the caller
 * for volume units; 1 is water.
 */
export function convertToGrams(
  quantity: number,
  unit: string,
  ingredientName: string,
  density = 1,
): number {
  const unitLower = unit.toLowerCase().trim();

  if (unitLower === 'g' || unitLower === 'gram' || unitLower === 'grams') return quantity;
  if (unitLower === 'kg' || unitLower === 'kilogram' || unitLower === 'kilograms') return quantity * 1000;
  if (unitLower === 'ml' || unitLower === 'milliliter' || unitLower === 'milliliters') return quantity * density;
  if (unitLower === 'l' || unitLower === 'liter' || unitLower === 'liters') return quantity * 1000 * density;
  if (unitLower === 'tbsp' || unitLower === 'tablespoon' || unitLower === 'tablespoons') return quantity * 15 * density;
  if (unitLower === 'tsp' || unitLower === 'teaspoon' || unitLower === 'teaspoons') return quantity * 5 * density;
  if (unitLower === 'cup' || unitLower === 'cups') return quantity * 240 * density;

  // Fixed-weight units. Without these a "1 large" egg was read as one gram and
  // a clove of garlic as a whole head.
  if (unitLower === 'clove' || unitLower === 'cloves') return quantity * 3;
  if (unitLower === 'slice' || unitLower === 'slices') return quantity * 25;
  if (unitLower === 'can' || unitLower === 'cans' || unitLower === 'tin' || unitLower === 'tins') return quantity * 400;
  if (unitLower === 'bunch' || unitLower === 'bunches' || unitLower === 'handful') return quantity * 30;
  if (unitLower === 'head' || unitLower === 'heads') return quantity * 500;
  if (unitLower === 'fillet' || unitLower === 'fillets') return quantity * 150;

  // Countable units, including the size words a recipe writer uses instead of a
  // unit ("1 large" egg).
  if (
    unitLower === 'pcs' || unitLower === 'piece' || unitLower === 'pieces' ||
    unitLower === 'large' || unitLower === 'medium' || unitLower === 'small' ||
    unitLower === '' || unitLower === 'whole'
  ) {
    const nameLower = ingredientName.toLowerCase();
    if (nameLower.includes('egg')) return quantity * 55;
    if (nameLower.includes('tomato')) return quantity * 150;
    if (nameLower.includes('onion')) return quantity * 100;
    if (nameLower.includes('potato')) return quantity * 200;
    if (nameLower.includes('garlic')) return quantity * 3; // a clove, not a head
    if (nameLower.includes('lemon') || nameLower.includes('lime')) return quantity * 60;
    if (nameLower.includes('carrot')) return quantity * 70;
    if (nameLower.includes('avocado')) return quantity * 200;
    return quantity * 100;
  }

  return quantity;
}

/**
 * Grams for one ingredient row, preferring its own quantity and falling back to
 * an amount buried in its name.
 */
export function ingredientGrams(
  ingredient: { name: string; quantity: number; unit: string },
  density = 1,
): number {
  const quantity = Number(ingredient.quantity);
  if (Number.isFinite(quantity) && quantity > 1) {
    return convertToGrams(quantity, ingredient.unit, ingredient.name, density);
  }
  const stated = gramsStatedInName(ingredient.name);
  if (stated != null) return stated;
  return convertToGrams(Number.isFinite(quantity) ? quantity : 0, ingredient.unit, ingredient.name, density);
}
