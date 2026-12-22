/**
 * FX Rate Service
 * Reads exchange rates from the fx_rates table (base = USD).
 * Provides conversion helpers with safe fallbacks.
 */

import { supabase } from '../config/supabase.js';
import { money, convertMoney, type Money, decimalsFor, roundHalfUp } from '../utils/money.js';

interface RateRow {
  currency: string;
  rate: number;
  updated_at: string;
}

const FALLBACK_RATES: Record<string, number> = {
  USD: 1.0, EUR: 0.92, UAH: 41.5, PLN: 4.05,
  RON: 4.70, RUB: 96.0, GBP: 0.80,
};

let cachedRates: Record<string, number> | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

async function loadRates(): Promise<Record<string, number>> {
  const now = Date.now();
  if (cachedRates && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedRates;
  }

  try {
    const { data, error } = await supabase
      .from('fx_rates')
      .select('currency, rate');

    if (error || !data || data.length === 0) {
      console.warn('[FxRateService] Failed to load rates, using fallback:', error?.message);
      return FALLBACK_RATES;
    }

    const rates: Record<string, number> = {};
    for (const row of data as RateRow[]) {
      rates[row.currency] = Number(row.rate);
    }
    cachedRates = rates;
    cacheTimestamp = now;
    return rates;
  } catch (err) {
    console.warn('[FxRateService] Exception loading rates, using fallback');
    return FALLBACK_RATES;
  }
}

/**
 * Get the exchange rate from one currency to another.
 * All rates are stored as "1 USD = X target", so:
 *   rate(USD, EUR) = 0.92
 *   rate(EUR, UAH) = UAH_rate / EUR_rate = 41.5 / 0.92
 */
export async function getRate(from: string, to: string): Promise<number> {
  if (from === to) return 1;
  const rates = await loadRates();
  const fromRate = rates[from] ?? FALLBACK_RATES[from] ?? 1;
  const toRate = rates[to] ?? FALLBACK_RATES[to] ?? 1;
  return toRate / fromRate;
}

/**
 * Convert a Money value from one currency to another using DB rates.
 */
export async function convert(m: Money, toCurrency: string): Promise<Money> {
  const rate = await getRate(m.currency, toCurrency);
  return convertMoney(m, toCurrency, rate);
}

/**
 * Convert minor-unit amount between currencies.
 * Returns minor-unit integer in the target currency.
 */
export async function convertMinor(
  amountMinor: number,
  fromCurrency: string,
  toCurrency: string,
): Promise<number> {
  if (fromCurrency === toCurrency) return amountMinor;
  const rate = await getRate(fromCurrency, toCurrency);
  const fromDec = decimalsFor(fromCurrency);
  const toDec = decimalsFor(toCurrency);
  const major = amountMinor / Math.pow(10, fromDec);
  return roundHalfUp(major * rate * Math.pow(10, toDec));
}

export function invalidateCache(): void {
  cachedRates = null;
  cacheTimestamp = 0;
}
