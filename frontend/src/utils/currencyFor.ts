/**
 * Which currency the app shows money in (light module: no i18n, no stores).
 * Profile's choice, else the country's own, else the app language's.
 */

const LANGUAGE_CURRENCY: Record<string, string> = { ua: 'UAH', en: 'USD', ro: 'RON', pl: 'PLN', de: 'EUR', es: 'EUR', it: 'EUR', fr: 'EUR', ru: 'EUR', lt: 'EUR', nl: 'EUR', pt: 'EUR', fi: 'EUR', sv: 'SEK', da: 'DKK' };

/**
 * The country's own currency (17 Nov 2026, Mariia: "one currency from
 * country"): a Ukrainian-speaking user in Lithuania pays in euro. Bulgaria
 * uses the euro from 1 January 2026.
 */
const COUNTRY_CURRENCY: Record<string, string> = {
  AT: 'EUR', BE: 'EUR', BG: 'EUR', CY: 'EUR', DE: 'EUR', EE: 'EUR', ES: 'EUR', FI: 'EUR', FR: 'EUR', GR: 'EUR', HR: 'EUR', IE: 'EUR', IT: 'EUR', LT: 'EUR', LU: 'EUR', LV: 'EUR', MT: 'EUR', NL: 'EUR', PT: 'EUR', SI: 'EUR', SK: 'EUR',
  PL: 'PLN', RO: 'RON', UA: 'UAH', SE: 'SEK', DK: 'DKK', NO: 'NOK', GB: 'GBP', US: 'USD', CH: 'CHF', CZ: 'CZK', HU: 'HUF', CA: 'CAD', AU: 'AUD', MD: 'MDL', GE: 'GEL', TR: 'TRY', IL: 'ILS', KZ: 'KZT', RS: 'RSD', IS: 'ISK',
};

export function currencyForCountry(country: string | null | undefined): string | null {
  return country ? COUNTRY_CURRENCY[country.toUpperCase()] ?? null : null;
}

export function currencyFor(settingsCode: string | null | undefined, language: string | null | undefined, country?: string | null): string {
  if (settingsCode) return settingsCode;
  const fromCountry = currencyForCountry(country);
  if (fromCountry) return fromCountry;
  const lang = (language ?? 'en').slice(0, 2).toLowerCase();
  return LANGUAGE_CURRENCY[lang] ?? LANGUAGE_CURRENCY.en;
}
