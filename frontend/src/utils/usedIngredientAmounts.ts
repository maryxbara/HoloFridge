/**
 * Amount controls of the Update inventory preview: "N servings" multiplies
 * every used amount (1 carrot × 5 servings = 5 carrots), and each row offers
 * quick picks around the amount it showed when opened — ±25 % for weights and
 * volumes like "Your meal", ±1 for pieces. Stock is never consulted here; the
 * consume body caps each amount at what the fridge holds.
 */

const COUNT_UNITS = new Set(['pcs', 'pc', 'piece', 'pieces']);
const WHOLE_UNITS = new Set(['g', 'ml']);

export const MIN_SERVINGS = 1;
export const MAX_SERVINGS = 20;

export function isCountUnit(unit: string | undefined | null): boolean {
  return COUNT_UNITS.has((unit ?? '').trim().toLowerCase());
}

/** Grams and millilitres to whole numbers, everything else to two decimals. */
export function roundAmount(n: number, unit: string | undefined | null): number {
  if (WHOLE_UNITS.has((unit ?? '').trim().toLowerCase())) return Math.max(1, Math.round(n));
  return Math.round(n * 100) / 100;
}

interface ScalableRow {
  recipeQuantity?: number;
  recipeUnit?: string;
  inventoryItem: { unit: string };
}

/** Rescales every row that carries a used amount from `from` servings to `to`. */
export function scaleRows<T extends ScalableRow>(rows: T[], from: number, to: number): T[] {
  if (from === to || from <= 0) return rows;
  return rows.map((r) =>
    r.recipeQuantity != null && r.recipeQuantity > 0
      ? { ...r, recipeQuantity: roundAmount((r.recipeQuantity * to) / from, r.recipeUnit ?? r.inventoryItem.unit) }
      : r,
  );
}

export interface AmountPick {
  key: 'less' | 'used' | 'more';
  amount: number;
}

/** Less · Used · More around `base`; "less" is left out when it would be nothing. */
export function amountPicks(base: number, unit: string): AmountPick[] {
  const count = isCountUnit(unit);
  const less = count ? base - 1 : roundAmount(base * 0.75, unit);
  const more = count ? base + 1 : roundAmount(base * 1.25, unit);
  return [
    ...(less > 0 && less < base ? [{ key: 'less' as const, amount: less }] : []),
    { key: 'used' as const, amount: base },
    { key: 'more' as const, amount: more },
  ];
}

/** "2,5" and "2.5" both read; anything not above zero is no amount. */
export function parseAmount(txt: string): number | null {
  const n = Number(txt.replace(',', '.').trim());
  return Number.isFinite(n) && n > 0 && n <= 100000 ? n : null;
}
