/**
 * Deterministic ingredient normalization (NO AI).
 *
 * Produces stable objects for search + dedupe + quality scoring.
 */

import { cleanWikiText } from './wikiCleanup.js';

export interface NormalizedIngredient {
  raw: string;
  qty: number | null;
  unit: string | null;
  item: string;
  notes: string | null;
}

const FRACTION_MAP: Record<string, number> = {
  '½': 0.5,
  '¼': 0.25,
  '¾': 0.75,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
};

const UNIT_ALIASES: Array<{ re: RegExp; unit: string }> = [
  { re: /^(g|gram|grams)\b/i, unit: 'g' },
  { re: /^(kg|kilogram|kilograms)\b/i, unit: 'kg' },
  { re: /^(ml|milliliter|milliliters)\b/i, unit: 'ml' },
  { re: /^(l|liter|liters|litre|litres)\b/i, unit: 'l' },
  { re: /^(tsp|teaspoon|teaspoons)\b/i, unit: 'tsp' },
  { re: /^(tbsp|tablespoon|tablespoons)\b/i, unit: 'tbsp' },
  { re: /^(cup|cups)\b/i, unit: 'cup' },
  // Accept common non-target units as-is (kept deterministic)
  { re: /^(oz|ounce|ounces)\b/i, unit: 'oz' },
  { re: /^(lb|lbs|pound|pounds)\b/i, unit: 'lb' },
  { re: /^(pinch|pinches)\b/i, unit: 'pinch' },
  { re: /^(dash|dashes)\b/i, unit: 'dash' },
  { re: /^(clove|cloves)\b/i, unit: 'clove' },
  { re: /^(slice|slices)\b/i, unit: 'slice' },
  { re: /^(can|cans)\b/i, unit: 'can' },
  { re: /^(package|packages|pkg)\b/i, unit: 'package' },
  { re: /^(bunch|bunches)\b/i, unit: 'bunch' },
  { re: /^(piece|pieces)\b/i, unit: 'piece' },
];

function normalizeSpaces(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function parseAsciiFractionToken(token: string): number | null {
  // "1/2"
  if (!/^\d+\s*\/\s*\d+$/.test(token)) return null;
  const [n, d] = token.split('/').map(x => parseFloat(x.trim()));
  if (!isFinite(n) || !isFinite(d) || d === 0) return null;
  return n / d;
}

function parseQuantity(rawQty: string): number | null {
  const s = normalizeSpaces(rawQty);
  if (!s) return null;

  // "1-2" range => null (keep in notes upstream)
  if (/^\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?$/.test(s)) return null;

  // Single unicode fraction
  if (FRACTION_MAP[s] != null) return FRACTION_MAP[s];

  // Mixed number: "1 1/2"
  const parts = s.split(' ');
  if (parts.length === 2) {
    const whole = parseFloat(parts[0]);
    const frac = parseAsciiFractionToken(parts[1]) ?? (FRACTION_MAP[parts[1]] ?? null);
    if (isFinite(whole) && frac != null) return whole + frac;
  }

  // Simple fraction "1/2"
  const fracOnly = parseAsciiFractionToken(s);
  if (fracOnly != null) return fracOnly;

  // Decimal/integer
  const n = parseFloat(s);
  if (isFinite(n)) return n;

  return null;
}

function normalizeUnit(rawUnit: string | undefined): string | null {
  if (!rawUnit) return null;
  const u = rawUnit.trim().replace(/\.$/, '');
  if (!u) return null;
  for (const { re, unit } of UNIT_ALIASES) {
    if (re.test(u)) return unit;
  }
  return u.toLowerCase();
}

function stripBullets(line: string): string {
  return line.replace(/^\s*[\*\#\-\u2022]+\s*/, '');
}

function splitNotes(s: string): { main: string; notes: string | null } {
  let main = s;
  const notes: string[] = [];

  // Parenthetical note "(optional)"
  main = main.replace(/\(([^)]+)\)/g, (_m, inner) => {
    const cleaned = normalizeSpaces(String(inner));
    if (cleaned) notes.push(cleaned);
    return '';
  });

  // Trailing note after comma
  const commaIdx = main.indexOf(',');
  if (commaIdx !== -1) {
    const after = normalizeSpaces(main.slice(commaIdx + 1));
    main = normalizeSpaces(main.slice(0, commaIdx));
    if (after) notes.push(after);
  }

  // "to taste" / "as needed"
  const tasteMatch = main.match(/\b(to taste|as needed)\b/i);
  if (tasteMatch) {
    notes.push(tasteMatch[1].toLowerCase());
    main = normalizeSpaces(main.replace(tasteMatch[0], ''));
  }

  const outNotes = notes.length ? normalizeSpaces(notes.join('; ')) : null;
  return { main, notes: outNotes };
}

/**
 * Normalize one ingredient line into a stable object.
 * If parsing fails, it still returns a valid object with qty/unit = null.
 */
export function normalizeIngredientLine(line: string): NormalizedIngredient | null {
  const rawOriginal = (line || '').trim();
  if (!rawOriginal) return null;

  // Clean wiki artifacts but keep readable line
  const cleaned = cleanWikiText(rawOriginal).cleanedText;
  let s = normalizeSpaces(stripBullets(cleaned));
  if (!s) return null;

  const { main, notes } = splitNotes(s);
  s = main;

  // Common formats:
  // "1 cup sugar"
  // "1 1/2 cups flour"
  // "½ tsp salt"
  // "2-3 cloves garlic" (range -> qty null, keep range in notes)
  const qtyUnitItem = s.match(
    /^([\d]+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+|[½¼¾⅓⅔⅛⅜⅝⅞])(?:\s*-\s*([\d]+(?:\.\d+)?))?\s*([A-Za-z][A-Za-z\.\-]*)?\s*(?:of\s+)?(.+)$/
  );

  if (qtyUnitItem) {
    const qtyRaw = qtyUnitItem[1];
    const rangeEnd = qtyUnitItem[2];
    const unitRaw = qtyUnitItem[3];
    const itemRaw = qtyUnitItem[4] || '';

    const qty = parseQuantity(qtyRaw);
    const unit = normalizeUnit(unitRaw);
    let item = normalizeSpaces(itemRaw);

    // If we captured something that is actually part of item (e.g., "1 large onion")
    // treat unknown unit as part of item.
    if (unitRaw && unit == null) {
      item = normalizeSpaces(`${unitRaw} ${item}`);
    }

    // Range quantities: keep qty null and store range in notes for traceability
    let finalNotes = notes;
    if (rangeEnd) {
      finalNotes = normalizeSpaces([finalNotes, `${qtyRaw}-${rangeEnd}`].filter(Boolean).join('; ')) || null;
      return {
        raw: rawOriginal,
        qty: null,
        unit,
        item: item.toLowerCase(),
        notes: finalNotes,
      };
    }

    return {
      raw: rawOriginal,
      qty,
      unit,
      item: item.toLowerCase(),
      notes: finalNotes,
    };
  }

  // Fallback: no qty/unit at start
  const fallbackItem = normalizeSpaces(s);
  if (!fallbackItem) return null;

  return {
    raw: rawOriginal,
    qty: null,
    unit: null,
    item: fallbackItem.toLowerCase(),
    notes,
  };
}

export function normalizeIngredients(lines: string[]): NormalizedIngredient[] {
  const out: NormalizedIngredient[] = [];
  for (const line of lines || []) {
    const parsed = normalizeIngredientLine(line);
    if (parsed) out.push(parsed);
  }
  return out;
}


