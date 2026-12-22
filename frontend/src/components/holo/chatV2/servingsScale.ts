/**
 * Servings scaling for the recipe chat (mockup `ctx-03-recipe-servings`,
 * 9 Oct). "Make it for 4." is arithmetic on the recipe's own ingredient lines,
 * so no model is asked: the request is recognised here, every amount is
 * multiplied, and the one thing the fridge cannot cover is named.
 *
 * Pure functions; the card that draws the result lives in ServingsScaleCard.
 */
import { parseIngredientAmount } from '@/utils/ingredientAmount';

export interface ScaledRow {
  name: string;
  /** The recipe's amount as written ("430 g"). */
  from: string;
  /** The scaled amount ("860 g"). */
  to: string;
  toQuantity: number;
  unit: string;
}

export interface ServingsScale {
  from: number;
  to: number;
  rows: ScaledRow[];
  /** Lines with no amount to scale ("salt", "olive oil to taste"). */
  unscaled: string[];
}

const MAX_SERVINGS = 24;

/** "860 g", "1.5 kg", "4" — whole numbers stay whole, the rest keep one decimal. */
export function formatAmount(quantity: number, unit: string): string {
  const rounded = Math.round(quantity * 10) / 10;
  const num = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return unit ? `${num} ${unit}` : num;
}

export function scaleIngredients(lines: readonly string[], from: number, to: number): ServingsScale {
  const rows: ScaledRow[] = [];
  const unscaled: string[] = [];
  const factor = from > 0 ? to / from : 1;
  for (const line of lines) {
    const parsed = parseIngredientAmount(line);
    if (!parsed.name || !(parsed.quantity > 0)) {
      if (line.trim()) unscaled.push(line.trim());
      continue;
    }
    const toQuantity = parsed.quantity * factor;
    rows.push({
      name: parsed.name,
      from: formatAmount(parsed.quantity, parsed.unit),
      to: formatAmount(toQuantity, parsed.unit),
      toQuantity,
      unit: parsed.unit,
    });
  }
  return { from, to, rows, unscaled };
}

/* A number that is an amount, not a servings count: "for 20 minutes", "for 200 g". */
const AMOUNT_AFTER = /^\s*(?:min|minutes?|mins?|хв|хвилин[иа]?|sec|seconds?|g|gr|grams?|kg|ml|l|г|кг|мл|л)\b/i;

// No lookbehind: Hermes on older RN builds does not support it.
const PATTERNS: RegExp[] = [
  // "for 4", "make it for 4", "serves 4", "servings 4", "на 4", "для 4"
  /(?:^|[^a-zа-яіїє])(?:for|serves?|servings?|portions?|people|на|для)\s+(\d{1,2})(?!\d)/i,
  // "4 servings", "4 people", "4 portions", "4 порції", "4 персони", "4 особи"
  /(?:^|[^\d])(\d{1,2})\s*(?:servings?|people|persons?|portions?|порці[їйя]|персон[иа]?|осіб|особи|людей|чоловік)(?![a-zа-яіїє])/i,
];

/**
 * The servings the message asks for, or null when it is not a servings request.
 * `current` is the recipe's servings; asking for the same number is not a
 * request. "2x servings", "double" and "half" are relative to it.
 */
export function detectServingsRequest(text: string, current: number | null | undefined): number | null {
  const message = text.trim();
  if (!message || message.length > 80) return null;
  const cur = current && current > 0 ? current : null;

  let target: number | null = null;
  const times = message.match(/(?:^|[^\d])(\d{1,2})\s*[x×](?![a-zа-я0-9])/i);
  if (times && cur) target = cur * Number(times[1]);
  else if (/\b(?:double|twice|подво[їй]|удвічі|вдвічі)/i.test(message) && cur) target = cur * 2;
  else if (/\b(?:half|halve|наполовину|удвічі менше|вдвічі менше)\b/i.test(message) && cur && cur % 2 === 0) target = cur / 2;
  else {
    for (const re of PATTERNS) {
      const m = re.exec(message);
      if (!m) continue;
      const rest = message.slice(m.index + m[0].length);
      if (AMOUNT_AFTER.test(rest)) continue;
      target = Number(m[1]);
      break;
    }
  }
  if (target == null || !Number.isFinite(target) || target < 1 || target > MAX_SERVINGS) return null;
  if (cur != null && target === cur) return null;
  return Math.round(target);
}

export interface StockLike {
  name: string;
  quantity?: number | null;
  unit?: string | null;
}

export interface Shortfall {
  name: string;
  /** How much more is needed than the fridge holds ("200 g"); the whole amount when none is at home. */
  amount: string;
  /** True when the product is not in the fridge at all. */
  missing: boolean;
}

function sameUnit(a: string, b: string): boolean {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (x === y) return true;
  const pcs = new Set(['', 'pc', 'pcs', 'piece', 'pieces', 'шт']);
  return pcs.has(x) && pcs.has(y);
}

/**
 * The first scaled ingredient the fridge cannot cover, for the opening sentence
 * and the "Add <item>" button. A product that is at home in another unit is
 * taken as covered: guessing a conversion would invent a number.
 */
export function servingsShortfall(scale: ServingsScale, stock: readonly StockLike[], sameProduct: (a: string, b: string) => boolean): Shortfall | null {
  for (const row of scale.rows) {
    const have = stock.filter((s) => sameProduct(s.name, row.name));
    if (have.length === 0) return { name: row.name, amount: row.to, missing: true };
    const comparable = have.filter((s) => typeof s.quantity === 'number' && sameUnit(s.unit ?? '', row.unit));
    if (comparable.length === 0) continue;
    const total = comparable.reduce((sum, s) => sum + (s.quantity ?? 0), 0);
    if (total < row.toQuantity) {
      return { name: row.name, amount: formatAmount(row.toQuantity - total, row.unit), missing: false };
    }
  }
  return null;
}
