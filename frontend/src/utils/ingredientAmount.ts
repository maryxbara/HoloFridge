/**
 * Parsing of the ingredient strings that recipe cards carry.
 *
 * The card schema stores ingredients as plain strings, so the amount travels
 * inside the string. The canonical shape the backend emits is a trailing
 * parenthetical — `Chickpeas (400 g)`, `Eggs (3)` — see
 * backend/src/utils/ingredientAmount.ts. Models sometimes still produce the older
 * leading form (`400 g chickpeas`), so both are accepted.
 *
 * A missing amount stays missing: `quantity` is 0, never a fabricated 1. Callers
 * that genuinely need a number (adding to a shopping list, for instance) should
 * apply their own `|| 1`, and display code should treat 0 as "no amount to show".
 *
 * An imperial amount is converted here, on the way in. The parsed object is what
 * gets written to the plan's recipe snapshot, so this is the last point at which
 * a stray "23 oz" can be stopped from becoming stored data — and storing metric
 * is the invariant the rest of the app is built on (design/AmountSystem.md).
 */
import { normalizeUnit, toMetricBase } from '@/utils/amountSystem';

export interface ParsedIngredient {
  name: string;
  /** 0 when the string carries no amount. */
  quantity: number;
  /** '' when the string carries no amount or the amount is a bare count. */
  unit: string;
}

const LEADING_AMOUNT =
  /^([\d.,]+(?:\/\d+)?)\s*(g|kg|ml|l|L|tbsp|tsp|cup|cups|pcs|pieces?|bunch|can|cans|oz|lb|clove|cloves|slice|slices|sprig|sprigs|handful|pinch)?\s+(.*)$/i;
const TRAILING_AMOUNT = /^(.*?)\s*\(([^()]*)\)\s*$/;
const AMOUNT_BODY = /^([\d.,]+(?:\/\d+)?)\s*(.*)$/;

/**
 * The imperial units an amount has to leave behind to be stored.
 *
 * Spoon and cup measures are absent on purpose. `toMetricBase` can turn a cup
 * into millilitres, but a recipe asking for a cup of rice is asking for a cup,
 * and those stay as the recipe wrote them.
 */
const IMPERIAL_UNITS = new Set(['oz', 'lb', 'fl oz', 'gal']);

/**
 * The same amount in the metric base the app stores in (g or ml), or unchanged
 * when it was never imperial to begin with.
 *
 * Only the unit decides this, so a unit the parser has never heard of — and the
 * exact casing it was written in — survives untouched. Two decimals is the
 * precision the rest of the pipeline already carries; rounding to something a
 * person would say is the display formatter's job, and it turns this 652.04 g
 * into "650 g".
 */
function toStoredAmount(quantity: number, unit: string): { quantity: number; unit: string } {
  if (quantity <= 0 || !unit) return { quantity, unit };

  const canonical = normalizeUnit(unit);
  if (!IMPERIAL_UNITS.has(canonical)) return { quantity, unit };

  const base = toMetricBase(quantity, canonical);
  if (!base) return { quantity, unit };

  return { quantity: Math.round(base.value * 100) / 100, unit: base.baseUnit };
}

function toNumber(raw: string): number {
  const cleaned = raw.replace(',', '.');
  const fraction = cleaned.match(/^(\d+)\/(\d+)$/);
  if (fraction) {
    const denominator = parseFloat(fraction[2]);
    if (denominator > 0) return parseFloat(fraction[1]) / denominator;
    return 0;
  }
  const value = parseFloat(cleaned);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function parseIngredientAmount(ingredient: string): ParsedIngredient {
  const input = (ingredient || '').trim();
  if (!input) return { name: '', quantity: 0, unit: '' };

  const trailing = input.match(TRAILING_AMOUNT);
  if (trailing) {
    const body = trailing[2].trim().match(AMOUNT_BODY);
    // Only treat the parenthetical as an amount when it starts with a number, so
    // notes like "Parmesan (optional)" keep their text instead of losing it.
    if (body && trailing[1].trim()) {
      return {
        name: trailing[1].trim(),
        ...toStoredAmount(toNumber(body[1]), body[2].trim()),
      };
    }
  }

  const leading = input.match(LEADING_AMOUNT);
  if (leading && leading[3]?.trim()) {
    return {
      name: leading[3].trim(),
      ...toStoredAmount(toNumber(leading[1]), (leading[2] || '').trim()),
    };
  }

  return { name: input, quantity: 0, unit: '' };
}

/**
 * The ingredient's name with any amount stripped off — what to feed a product
 * name translator, which has no entry for "Chickpeas (400 g)".
 */
export function ingredientName(ingredient: string): string {
  return parseIngredientAmount(ingredient).name;
}

/** The `(400 g)` part of an ingredient string, or '' when it has no amount. */
export function ingredientAmountLabel(ingredient: string): string {
  const { quantity, unit } = parseIngredientAmount(ingredient);
  if (quantity <= 0) return '';
  const rounded = Math.round(quantity * 100) / 100;
  return unit ? `${rounded} ${unit}` : String(rounded);
}
