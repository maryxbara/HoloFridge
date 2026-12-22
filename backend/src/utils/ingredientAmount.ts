/**
 * Ingredient amount formatting for recipe cards.
 *
 * The recipe card schema carries ingredients as plain strings, so the amount has
 * to travel inside the string. The agreed shape is `Name (quantity unit)`, with
 * the amount as a trailing parenthetical so clients can split the name off for
 * translation. Units that just mean "one of these" are dropped, giving
 * "Onions (2)" rather than "Onions (2 pcs)".
 *
 * frontend/src/utils/ingredientAmount.ts parses this shape. Keep the two in step.
 */

/** Units that carry no information beyond the number itself. */
const PIECE_UNITS = new Set([
  '',
  'pc',
  'pcs',
  'piece',
  'pieces',
  'item',
  'items',
  'unit',
  'units',
  'шт',
  'штук',
  'штука',
]);

function formatQuantity(quantity: number): string {
  const rounded = Math.round(quantity * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Render an ingredient as `Name (amount)`, or bare `Name` when the amount is
 * unknown. Never invents an amount: a missing quantity must stay missing rather
 * than becoming a misleading "(1)".
 */
export function formatIngredientWithAmount(
  name: string,
  quantity: number | null | undefined,
  unit: string | null | undefined
): string {
  const cleanName = (name || '').trim();
  if (!cleanName) return '';
  if (quantity == null || !Number.isFinite(quantity) || quantity <= 0) return cleanName;

  const cleanUnit = (unit || '').trim();
  const amount = PIECE_UNITS.has(cleanUnit.toLowerCase())
    ? formatQuantity(quantity)
    : `${formatQuantity(quantity)} ${cleanUnit}`;

  return `${cleanName} (${amount})`;
}

/**
 * Inverse of the above: the ingredient name without its trailing amount, for the
 * places that need to compare or display a bare product name.
 */
export function stripIngredientAmount(ingredient: string): string {
  const match = (ingredient || '').trim().match(/^(.*?)\s*\(\s*[\d.,]/);
  return match?.[1]?.trim() || (ingredient || '').trim();
}

/**
 * Imperial weight and volume units, and the factor taking one of them to the
 * metric base the app stores in: grams for weight, millilitres for volume.
 *
 * The factors are the ones frontend/src/utils/amountSystem.ts `toMetricBase`
 * already uses, so both sides of the wire agree to the digit.
 *
 * Only these four convert. Cooking measures (cup, tbsp, tsp) are things a person
 * does with a spoon rather than weights, and stay exactly as written.
 */
const IMPERIAL_TO_METRIC: Record<string, { factor: number; baseUnit: 'g' | 'ml' }> = {
  oz: { factor: 28.3495, baseUnit: 'g' },
  ounce: { factor: 28.3495, baseUnit: 'g' },
  ounces: { factor: 28.3495, baseUnit: 'g' },
  lb: { factor: 453.592, baseUnit: 'g' },
  lbs: { factor: 453.592, baseUnit: 'g' },
  pound: { factor: 453.592, baseUnit: 'g' },
  pounds: { factor: 453.592, baseUnit: 'g' },
  'fl oz': { factor: 29.5735, baseUnit: 'ml' },
  'fl. oz': { factor: 29.5735, baseUnit: 'ml' },
  floz: { factor: 29.5735, baseUnit: 'ml' },
  'fluid oz': { factor: 29.5735, baseUnit: 'ml' },
  'fluid ounce': { factor: 29.5735, baseUnit: 'ml' },
  'fluid ounces': { factor: 29.5735, baseUnit: 'ml' },
  gal: { factor: 3785.41, baseUnit: 'ml' },
  gallon: { factor: 3785.41, baseUnit: 'ml' },
  gallons: { factor: 3785.41, baseUnit: 'ml' },
};

/** The trailing `Name (quantity unit)` shape `formatIngredientWithAmount` emits. */
const TRAILING_AMOUNT = /^(.*?)\s*\(\s*([\d.,]+)\s*([^()]*?)\s*\)\s*$/;

/**
 * Rewrite an ingredient string whose amount is imperial into the metric base the
 * app stores in, leaving everything else byte-identical.
 *
 * The card schema carries amounts inside free text, so the unit is whatever the
 * model wrote. Told to use metric it mostly does, but individual lines drift —
 * one "Chicken (23 oz)" in an otherwise metric week is what this exists to
 * catch, so the reply is metric whatever the model does.
 *
 * The converted value is deliberately left unrounded beyond the 2 decimals the
 * wire format already carries: rounding it to something human belongs to the
 * client's formatter, which turns 652.04 g into "650 g" for a metric reader and
 * into pounds for an imperial one.
 */
export function normalizeIngredientAmountUnits(ingredient: string): string {
  const input = (ingredient || '').trim();
  if (!input) return '';

  const match = input.match(TRAILING_AMOUNT);
  if (!match) return input;

  const [, name, rawQuantity, rawUnit] = match;
  if (!name.trim() || !rawUnit) return input;

  const imperial = IMPERIAL_TO_METRIC[rawUnit.toLowerCase()];
  if (!imperial) return input;

  const quantity = parseFloat(rawQuantity.replace(',', '.'));
  if (!Number.isFinite(quantity) || quantity <= 0) return input;

  return formatIngredientWithAmount(
    name.trim(),
    quantity * imperial.factor,
    imperial.baseUnit
  );
}
