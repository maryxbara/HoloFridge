/**
 * Currency Conversion Utility
 * Converts recipe prices from USD base to user's selected currency
 * 
 * All recipe costs are stored in USD. This utility handles:
 * - Exchange rate conversion
 * - Currency formatting (symbol placement, decimals)
 * - Supported currencies list
 */

export interface CurrencyInfo {
  symbol: string;
  code: string;
  name: string;
  /** Symbol position: 'before' ($10) or 'after' (10€) */
  symbolPosition: 'before' | 'after';
  /** Number of decimal places to show */
  decimals: number;
  /** Space between symbol and number */
  symbolSpace: boolean;
}

/**
 * Approximate exchange rates from USD to target currency.
 * In production, these would come from a live API.
 * Rates are realistic averages as of early 2026.
 */
export const EXCHANGE_RATES: Record<string, number> = {
  USD: 1.0,
  EUR: 0.92,
  UAH: 41.5,
  PLN: 4.05,
  RON: 4.70,
  RUB: 96.0,
  GBP: 0.80,
};

/**
 * Full currency info for all supported currencies
 */
export const CURRENCIES: Record<string, CurrencyInfo> = {
  USD: { symbol: '$', code: 'USD', name: 'US Dollar', symbolPosition: 'before', decimals: 2, symbolSpace: false },
  EUR: { symbol: '€', code: 'EUR', name: 'Euro', symbolPosition: 'after', decimals: 2, symbolSpace: false },
  UAH: { symbol: '₴', code: 'UAH', name: 'Ukrainian Hryvnia', symbolPosition: 'after', decimals: 2, symbolSpace: false },
  PLN: { symbol: 'zł', code: 'PLN', name: 'Polish Zloty', symbolPosition: 'after', decimals: 2, symbolSpace: true },
  RON: { symbol: 'lei', code: 'RON', name: 'Romanian Leu', symbolPosition: 'after', decimals: 2, symbolSpace: true },
  RUB: { symbol: '₽', code: 'RUB', name: 'Russian Ruble', symbolPosition: 'after', decimals: 0, symbolSpace: true },
  GBP: { symbol: '£', code: 'GBP', name: 'British Pound', symbolPosition: 'before', decimals: 2, symbolSpace: false },
};

/**
 * Ordered list of currency codes for the picker UI
 */
export const CURRENCY_CODES_ORDERED = ['USD', 'EUR', 'GBP', 'UAH', 'PLN', 'RON'] as const;

/**
 * Convert a price from USD to the target currency
 */
export function convertPrice(priceUSD: number, toCurrencyCode: string): number {
  const rate = EXCHANGE_RATES[toCurrencyCode] ?? 1;
  return priceUSD * rate;
}

/**
 * Format a price with the correct currency symbol, position, and decimals
 */
export function formatPrice(price: number, currencyCode: string): string {
  const currency = CURRENCIES[currencyCode] || CURRENCIES.USD;
  const rounded = price.toFixed(currency.decimals);
  const space = currency.symbolSpace ? ' ' : '';

  if (currency.symbolPosition === 'before') {
    return `${currency.symbol}${space}${rounded}`;
  }
  return `${rounded}${space}${currency.symbol}`;
}

/**
 * Convert from USD and format in one call
 */
export function convertAndFormat(priceUSD: number, toCurrencyCode: string): string {
  const converted = convertPrice(priceUSD, toCurrencyCode);
  return formatPrice(converted, toCurrencyCode);
}

/**
 * Get the CurrencyInfo for a given code, falling back to USD
 */
export function getCurrencyInfo(code: string): CurrencyInfo {
  return CURRENCIES[code] || CURRENCIES.USD;
}
