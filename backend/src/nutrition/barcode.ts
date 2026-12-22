/**
 * GTIN handling for the grounding service.
 *
 * FatSecret wants GTIN-13 (UPC-A and EAN-8 padded with leading zeros); Open
 * Food Facts stores codes as scanned. `normalizeBarcode` returns both forms, or
 * null for anything that is not a plausible GTIN: wrong length, non-digits, or
 * a failing mod-10 check digit (a misread the scanner should not have passed).
 */

export interface NormalizedBarcode {
  /** Digits exactly as given, whitespace removed. What OFF is asked for. */
  raw: string;
  /** 13-digit form for FatSecret; 14-digit GTIN-14 keeps its length. */
  gtin13: string;
}

const VALID_LENGTHS = new Set([8, 12, 13, 14]);

export function gtinCheckDigitValid(digits: string): boolean {
  const body = digits.slice(0, -1);
  const check = Number(digits[digits.length - 1]);
  let sum = 0;
  // Weights 3,1,3,1… counted from the right-most body digit.
  for (let i = 0; i < body.length; i++) {
    const d = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10 === check;
}

export function normalizeBarcode(input: string | null | undefined): NormalizedBarcode | null {
  if (typeof input !== 'string') return null;
  const raw = input.replace(/\s+/g, '');
  if (!/^\d+$/.test(raw) || !VALID_LENGTHS.has(raw.length)) return null;
  if (!gtinCheckDigitValid(raw)) return null;
  const gtin13 = raw.length === 14 ? (raw.startsWith('0') ? raw.slice(1) : raw) : raw.padStart(13, '0');
  return { raw, gtin13 };
}
