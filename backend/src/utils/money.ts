/**
 * Money utilities — minor-unit (integer) arithmetic.
 * All monetary amounts are stored as integers in the currency's smallest unit
 * (cents for USD/EUR, kopeks for UAH, etc.).
 */

export interface Money {
  amount: number; // integer, minor units
  currency: string; // ISO 4217
}

const CURRENCY_DECIMALS: Record<string, number> = {
  USD: 2, EUR: 2, UAH: 2, PLN: 2, RON: 2, GBP: 2,
  RUB: 0,
};

const CURRENCY_SYMBOLS: Record<string, { symbol: string; position: 'before' | 'after'; space: boolean }> = {
  USD: { symbol: '$', position: 'before', space: false },
  EUR: { symbol: '€', position: 'after', space: false },
  UAH: { symbol: '₴', position: 'after', space: false },
  PLN: { symbol: 'zł', position: 'after', space: true },
  RON: { symbol: 'lei', position: 'after', space: true },
  RUB: { symbol: '₽', position: 'after', space: true },
  GBP: { symbol: '£', position: 'before', space: false },
};

export function decimalsFor(currency: string): number {
  return CURRENCY_DECIMALS[currency] ?? 2;
}

function minorFactor(currency: string): number {
  return Math.pow(10, decimalsFor(currency));
}

export function roundHalfUp(n: number): number {
  return Math.round(n);
}

/** Convert a float major-unit amount to integer minor units. */
export function toMinor(major: number, currency: string): number {
  return roundHalfUp(major * minorFactor(currency));
}

/** Convert integer minor units to a float major-unit amount. */
export function fromMinor(minor: number, currency: string): number {
  return minor / minorFactor(currency);
}

export function money(amount: number, currency: string): Money {
  return { amount: roundHalfUp(amount), currency };
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Cannot add ${a.currency} and ${b.currency}`);
  }
  return money(a.amount + b.amount, a.currency);
}

/** Multiply minor-unit amount by a float quantity, rounding result. */
export function multiplyMoney(m: Money, qty: number): Money {
  return money(roundHalfUp(m.amount * qty), m.currency);
}

/** Convert between currencies using a rate (quote/base). */
export function convertMoney(m: Money, toCurrency: string, rate: number): Money {
  const fromDecimals = decimalsFor(m.currency);
  const toDecimals = decimalsFor(toCurrency);
  const majorFrom = m.amount / Math.pow(10, fromDecimals);
  const majorTo = majorFrom * rate;
  return money(roundHalfUp(majorTo * Math.pow(10, toDecimals)), toCurrency);
}

/** Format a Money value for display. */
export function formatMoney(m: Money): string {
  const dec = decimalsFor(m.currency);
  const major = (m.amount / Math.pow(10, dec)).toFixed(dec);
  const info = CURRENCY_SYMBOLS[m.currency];
  if (!info) return `${major} ${m.currency}`;
  const sp = info.space ? ' ' : '';
  return info.position === 'before'
    ? `${info.symbol}${sp}${major}`
    : `${major}${sp}${info.symbol}`;
}

export const ZERO = (currency: string): Money => money(0, currency);
