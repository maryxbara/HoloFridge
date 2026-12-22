/**
 * Price Resolver Service
 * Resolves the estimated price for a shopping list item using a 6-level priority chain.
 *
 * Priority (first non-null wins):
 *   1. user_product_overrides (price_override by name match)
 *   2. price_book (user's recent entries)
 *   3. product_catalog (barcode-learned prices)
 *   4. product_prices (country-level seed averages)
 *   5. country_takeout_cost category fallback
 *   6. global fallback ($2 USD per piece)
 */

import { supabase } from '../config/supabase.js';
import { money, toMinor, roundHalfUp, type Money } from '../utils/money.js';
import { convertMinor } from './fxRateService.js';

// ── Unit normalization (same map as frontend averageProductPrices.ts) ──

const UNIT_ALIASES: Record<string, string> = {
  'kg': 'kg', 'кг': 'kg',
  'g': 'g', 'г': 'g', 'гр': 'g', 'грам': 'g',
  'lb': 'lb', 'lbs': 'lb', 'фунт': 'lb', 'фунти': 'lb', 'фунтов': 'lb', 'фунтів': 'lb',
  'oz': 'oz', 'ounce': 'oz', 'ounces': 'oz',
  'унц': 'oz', 'унція': 'oz', 'унції': 'oz', 'унция': 'oz', 'унции': 'oz', 'унцій': 'oz',
  'l': 'l', 'л': 'l', 'літр': 'l', 'літри': 'l', 'литр': 'l', 'литры': 'l',
  'ml': 'ml', 'мл': 'ml',
  'fl oz': 'fl oz', 'floz': 'fl oz',
  'cup': 'cup', 'cups': 'cup', 'чашка': 'cup', 'чашки': 'cup',
  'tbsp': 'tbsp', 'ст.л': 'tbsp', 'ст.л.': 'tbsp',
  'tsp': 'tsp', 'ч.л': 'tsp', 'ч.л.': 'tsp',
  'pcs': 'pcs', 'pc': 'pcs', 'piece': 'pcs', 'pieces': 'pcs',
  'шт': 'pcs', 'шт.': 'pcs', 'штук': 'pcs', 'штуки': 'pcs', 'штука': 'pcs',
  'vnt': 'pcs', 'vnt.': 'pcs', 'szt': 'pcs', 'szt.': 'pcs', 'buc': 'pcs', 'buc.': 'pcs',
  'stk': 'pcs', 'stk.': 'pcs', 'stück': 'pcs', 'pz': 'pcs', 'pzs': 'pcs',
  'small': 'pcs', 'medium': 'pcs', 'large': 'pcs',
  'bunch': 'pcs', 'clove': 'pcs', 'cloves': 'pcs',
  'slice': 'pcs', 'slices': 'pcs', 'head': 'pcs',
  'can': 'pcs', 'jar': 'pcs', 'bottle': 'pcs',
  'pack': 'pcs', 'package': 'pcs', 'packet': 'pcs',
  'pinch': 'tsp', 'handful': 'cup',
  'sprig': 'pcs', 'sprigs': 'pcs', 'stalk': 'pcs', 'stalks': 'pcs',
  'leaf': 'pcs', 'leaves': 'pcs',
};

function normalizeUnit(raw: string): string {
  return UNIT_ALIASES[raw.toLowerCase().trim()] || raw.toLowerCase().trim();
}

/**
 * Strip descriptors, pack formats, embedded quantities, and noise from a product name
 * to improve matching against known product keys.
 */
function preprocessProductName(name: string): string {
  let n = name;
  // Remove text in parentheses/brackets: "Молоко (2.5%)" → "Молоко"
  n = n.replace(/\s*\([^)]*\)/g, '');
  n = n.replace(/\s*\[[^\]]*\]/g, '');
  // Strip after comma: "Панір, кубики" → "Панір"
  const commaIdx = n.indexOf(',');
  if (commaIdx > 0) n = n.substring(0, commaIdx);
  // Remove pack format: "6x1.5л", "2x500мл", "3х200г"
  n = n.replace(/\s*\d+\s*[xхXХ×]\s*[\d.,]+\s*\S*/g, '');
  // Remove leading multiplier: "2 x Молоко" → "Молоко"
  n = n.replace(/^\d+\s*[xхXХ×]\s*/g, '');
  // Remove trailing quantity+unit: "Хліб 500г", "Молоко 1л", "Яйця 10 шт"
  n = n.replace(/\s+\d+[\s.,]*\d*\s*(кг|г|гр|грам|мл|л|шт|штук|штуки|штука|pcs|pc|pieces?|kg|g|ml|l|oz|lb|lbs|vnt|szt|buc|stk|stück|pz|pzs)\.?\s*$/gi, '');
  // Remove trailing "#N" or "No.N" style suffixes
  n = n.replace(/\s*#\d+\s*$/, '');
  // Normalize whitespace
  n = n.replace(/\s+/g, ' ').trim();
  return n;
}

type BaseUnit = 'kg' | 'liter' | 'piece';

function convertToBaseUnit(quantity: number, unit: string, baseUnit: BaseUnit): number {
  const q = Math.max(quantity, 0);
  if (q === 0) return 0;
  const u = normalizeUnit(unit);

  if (baseUnit === 'kg') {
    switch (u) {
      case 'kg':   return q;
      case 'g':    return q / 1000;
      case 'lb':   return q * 0.4536;
      case 'oz':   return q * 0.02835;
      case 'pcs':  return q * 0.2;
      case 'cup':  return q * 0.15;
      case 'tbsp': return q * 0.015;
      case 'tsp':  return q * 0.005;
      default:     return q * 0.2;
    }
  }
  if (baseUnit === 'liter') {
    switch (u) {
      case 'l':      return q;
      case 'ml':     return q / 1000;
      case 'fl oz':  return q * 0.02957;
      case 'cup':    return q * 0.2366;
      case 'tbsp':   return q * 0.01479;
      case 'tsp':    return q * 0.00493;
      case 'pcs':    return q * 0.5;
      case 'g':      return q / 1000;
      case 'kg':     return q;
      default:       return q * 0.5;
    }
  }
  // piece
  switch (u) {
    case 'kg':  return q * 5;
    case 'g':   return q / 200;
    case 'lb':  return q * 2.2;
    case 'oz':  return q / 90;
    case 'l':   return q * 2;
    case 'ml':  return q / 500;
    default:    return q;
  }
}

// ── Country → default currency mapping ──

const COUNTRY_CURRENCY: Record<string, string> = {
  US: 'USD', GB: 'GBP', DE: 'EUR', FR: 'EUR', ES: 'EUR',
  IT: 'EUR', PL: 'PLN', UA: 'UAH', RO: 'RON', RU: 'RUB', LT: 'EUR',
};

function currencyForCountry(country: string): string {
  return COUNTRY_CURRENCY[country] || 'USD';
}

/**
 * Country grocery/goods price level relative to the US (US = 1.0).
 *
 * Applied to any price computed from a USD base that isn't already stored
 * per-country (essentials and the global fallback), so estimates become
 * country-specific. Values are set on the HIGH end of real-world ranges — and
 * unknown countries default to US level — so we never underestimate. Combined
 * with PRICE_SAFETY_MARGIN this keeps every country/currency biased upward.
 */
const COUNTRY_PRICE_MULTIPLIER: Record<string, number> = {
  US: 1.0, GB: 1.0, FR: 1.0, DE: 1.0, IT: 1.0, ES: 1.0,
  LT: 0.95, PL: 0.9, RO: 0.9, UA: 0.85, RU: 0.85,
};
const DEFAULT_COUNTRY_MULTIPLIER = 1.0;

function countryPriceMultiplier(country: string): number {
  return COUNTRY_PRICE_MULTIPLIER[(country || '').toUpperCase()] ?? DEFAULT_COUNTRY_MULTIPLIER;
}

/**
 * Upward safety margin applied to every resolved line total. Users are better
 * served by a high estimate than a low one, so they don't underestimate their
 * shopping cost. Applied uniformly across all price sources and countries.
 */
const PRICE_SAFETY_MARGIN = 2.0;

// ── Types ──

export interface EstimateItemInput {
  name: string;
  quantity: number;
  unit: string;
}

export type PriceSource =
  | 'user_override'
  | 'price_book'
  | 'catalog'
  | 'country_avg'
  | 'essentials'
  | 'category_fallback'
  | 'global_fallback';

export interface EstimateLineResult {
  name: string;
  lineTotalMinor: number;
  currency: string;
  source: PriceSource;
  hasPriceData: boolean;
}

export interface EstimateResult {
  totalMinor: number;
  currency: string;
  itemCount: number;
  missingPriceCount: number;
  lines: EstimateLineResult[];
}

// Global fallback: $2.00 per piece
const GLOBAL_FALLBACK_MINOR_USD = 200;

/**
 * Household essentials (non-food: personal care & cleaning supplies).
 * These have no rows in product_prices and, without dedicated pricing, fall
 * through to the food-per-kg or $2/piece fallbacks, which produce wildly
 * unrealistic estimates (e.g. "250 ml shampoo" → 50 kg × food-cost).
 *
 * Prices are USD base, deliberately set on the higher end of typical retail
 * ranges so we overestimate rather than underestimate. They are adjusted to the
 * country's price level (countryPriceMultiplier) and then FX-converted to the
 * user's currency, so essentials are country-specific like every other product.
 */
const ESSENTIALS_PRICES: Record<string, { priceUSD: number; per: BaseUnit }> = {
  // Personal care — liquids (priced per liter; a typical bottle ≈ 0.5 L)
  shampoo: { priceUSD: 16.0, per: 'liter' },
  conditioner: { priceUSD: 16.0, per: 'liter' },
  'hair conditioner': { priceUSD: 16.0, per: 'liter' },
  'shower gel': { priceUSD: 12.0, per: 'liter' },
  'body wash': { priceUSD: 12.0, per: 'liter' },
  'hand soap': { priceUSD: 10.0, per: 'liter' },
  'liquid soap': { priceUSD: 10.0, per: 'liter' },
  // Personal care — pieces
  soap: { priceUSD: 2.5, per: 'piece' },
  'bar soap': { priceUSD: 2.5, per: 'piece' },
  toothpaste: { priceUSD: 4.0, per: 'piece' },
  toothbrush: { priceUSD: 3.5, per: 'piece' },
  deodorant: { priceUSD: 6.0, per: 'piece' },
  razors: { priceUSD: 9.0, per: 'piece' },
  razor: { priceUSD: 9.0, per: 'piece' },
  'cotton pads': { priceUSD: 3.5, per: 'piece' },
  'cotton wool': { priceUSD: 3.5, per: 'piece' },
  'sanitary pads': { priceUSD: 7.0, per: 'piece' },
  tampons: { priceUSD: 7.0, per: 'piece' },
  diapers: { priceUSD: 14.0, per: 'piece' },
  nappies: { priceUSD: 14.0, per: 'piece' },
  pampers: { priceUSD: 14.0, per: 'piece' },
  'baby wipes': { priceUSD: 4.5, per: 'piece' },
  'wet wipes': { priceUSD: 4.5, per: 'piece' },
  wipes: { priceUSD: 4.5, per: 'piece' },
  // Cleaning — liquids (per liter)
  'dish soap': { priceUSD: 8.0, per: 'liter' },
  'dishwashing liquid': { priceUSD: 8.0, per: 'liter' },
  'washing up liquid': { priceUSD: 8.0, per: 'liter' },
  'laundry detergent': { priceUSD: 10.0, per: 'liter' },
  'laundry liquid': { priceUSD: 10.0, per: 'liter' },
  'washing powder': { priceUSD: 10.0, per: 'liter' },
  detergent: { priceUSD: 10.0, per: 'liter' },
  'fabric softener': { priceUSD: 6.0, per: 'liter' },
  'fabric conditioner': { priceUSD: 6.0, per: 'liter' },
  'all-purpose cleaner': { priceUSD: 6.0, per: 'liter' },
  'all purpose cleaner': { priceUSD: 6.0, per: 'liter' },
  'surface cleaner': { priceUSD: 6.0, per: 'liter' },
  'cleaning spray': { priceUSD: 6.0, per: 'liter' },
  bleach: { priceUSD: 3.5, per: 'liter' },
  // Cleaning & paper — pieces
  'dishwasher tablets': { priceUSD: 12.0, per: 'piece' },
  'dishwasher pods': { priceUSD: 12.0, per: 'piece' },
  'dishwasher tabs': { priceUSD: 12.0, per: 'piece' },
  sponges: { priceUSD: 3.0, per: 'piece' },
  sponge: { priceUSD: 3.0, per: 'piece' },
  scourer: { priceUSD: 3.0, per: 'piece' },
  'toilet paper': { priceUSD: 9.0, per: 'piece' },
  'toilet roll': { priceUSD: 9.0, per: 'piece' },
  'paper towels': { priceUSD: 7.0, per: 'piece' },
  'kitchen roll': { priceUSD: 7.0, per: 'piece' },
  napkins: { priceUSD: 3.5, per: 'piece' },
  serviettes: { priceUSD: 3.5, per: 'piece' },
  tissues: { priceUSD: 3.0, per: 'piece' },
  'trash bags': { priceUSD: 7.0, per: 'piece' },
  'garbage bags': { priceUSD: 7.0, per: 'piece' },
  'bin bags': { priceUSD: 7.0, per: 'piece' },
  'aluminum foil': { priceUSD: 4.5, per: 'piece' },
  'aluminium foil': { priceUSD: 4.5, per: 'piece' },
  'tin foil': { priceUSD: 4.5, per: 'piece' },
  'cling film': { priceUSD: 4.0, per: 'piece' },
  'plastic wrap': { priceUSD: 4.0, per: 'piece' },
  'baking paper': { priceUSD: 4.0, per: 'piece' },
  'parchment paper': { priceUSD: 4.0, per: 'piece' },
  'ziplock bags': { priceUSD: 5.0, per: 'piece' },
  'freezer bags': { priceUSD: 5.0, per: 'piece' },
  batteries: { priceUSD: 9.0, per: 'piece' },
  battery: { priceUSD: 9.0, per: 'piece' },
  'light bulbs': { priceUSD: 6.0, per: 'piece' },
  'light bulb': { priceUSD: 6.0, per: 'piece' },
  'air freshener': { priceUSD: 5.0, per: 'piece' },
};

// ── Resolver ──

export async function estimateShoppingList(
  items: EstimateItemInput[],
  country: string,
  currency: string,
  userId?: string,
): Promise<EstimateResult> {
  const lines: EstimateLineResult[] = [];
  let totalMinor = 0;
  let missingPriceCount = 0;

  // Batch-load country prices for all items (include preprocessed and localized keys)
  const productKeys = items.map(i => i.name.toLowerCase().trim());
  const cleanedKeys = productKeys.map(k => preprocessProductName(k)).filter(k => k.length > 0);
  const allNameKeys = [...new Set([...productKeys, ...cleanedKeys])];
  const resolvedKeys = allNameKeys
    .map(k => resolveLocalizedName(k))
    .filter((k): k is string => k !== null);
  const allKeys = [...new Set([...allNameKeys, ...resolvedKeys])];
  const countryPricesMap = await loadCountryPrices(allKeys, country);

  // Load category fallback cost for this country
  const categoryFallbackPerKg = await loadCategoryFallback(country, currency);

  for (const item of items) {
    const result = await resolveItemPrice(
      item,
      country,
      currency,
      userId,
      countryPricesMap,
      categoryFallbackPerKg,
    );
    // Bias every estimate upward so users don't underestimate cost.
    result.lineTotalMinor = roundHalfUp(result.lineTotalMinor * PRICE_SAFETY_MARGIN);
    lines.push(result);
    totalMinor += result.lineTotalMinor;
    if (!result.hasPriceData) missingPriceCount++;
  }

  return {
    totalMinor,
    currency,
    itemCount: items.length,
    missingPriceCount,
    lines,
  };
}

async function resolveItemPrice(
  item: EstimateItemInput,
  country: string,
  targetCurrency: string,
  userId: string | undefined,
  countryPricesMap: Map<string, { price_minor: number; currency_code: string; unit_type: BaseUnit }>,
  categoryFallbackPerKgMinor: number,
): Promise<EstimateLineResult> {
  const nameNorm = item.name.toLowerCase().trim();

  // 1. User override (price_override in user_product_overrides)
  if (userId) {
    const override = await queryUserOverride(userId, nameNorm);
    if (override !== null) {
      const converted = await convertMinor(
        roundHalfUp(override * Math.max(item.quantity, 1)),
        'USD', targetCurrency,
      );
      return { name: item.name, lineTotalMinor: converted, currency: targetCurrency, source: 'user_override', hasPriceData: true };
    }
  }

  // 2. Price book
  if (userId) {
    const pbPrice = await queryPriceBook(userId, nameNorm);
    if (pbPrice !== null) {
      const lineMinor = roundHalfUp(pbPrice.priceMinor * Math.max(item.quantity, 1));
      const converted = await convertMinor(lineMinor, pbPrice.currency, targetCurrency);
      return { name: item.name, lineTotalMinor: converted, currency: targetCurrency, source: 'price_book', hasPriceData: true };
    }
  }

  // 3. Product catalog
  const catalogPrice = await queryCatalog(nameNorm);
  if (catalogPrice !== null) {
    const lineMinor = roundHalfUp(catalogPrice.priceMinor * Math.max(item.quantity, 1));
    const converted = await convertMinor(lineMinor, catalogPrice.currency, targetCurrency);
    return { name: item.name, lineTotalMinor: converted, currency: targetCurrency, source: 'catalog', hasPriceData: true };
  }

  // 4. Country average (product_prices table)
  const countryPrice = findCountryPrice(nameNorm, countryPricesMap);
  if (countryPrice) {
    const baseAmount = convertToBaseUnit(item.quantity, item.unit, countryPrice.unit_type);
    const lineMinor = roundHalfUp(countryPrice.price_minor * baseAmount);
    const converted = await convertMinor(lineMinor, countryPrice.currency_code, targetCurrency);
    return { name: item.name, lineTotalMinor: converted, currency: targetCurrency, source: 'country_avg', hasPriceData: true };
  }

  // 5. Household essentials (non-food: shampoo, detergent, etc.).
  // No country pricing exists for these; use dedicated USD base prices so we
  // don't fall through to the food-per-kg fallback (which badly overshoots for
  // volume/weight units) or the flat $2/piece fallback (which badly undershoots).
  const essentialsPrice = findEssentialsPrice(nameNorm);
  if (essentialsPrice) {
    const baseAmount = convertToBaseUnit(item.quantity, item.unit, essentialsPrice.per);
    if (baseAmount > 0) {
      // USD base price, adjusted to the country's price level, then FX-converted.
      const lineMinorUSD = roundHalfUp(
        toMinor(essentialsPrice.priceUSD, 'USD') * baseAmount * countryPriceMultiplier(country),
      );
      const converted = await convertMinor(lineMinorUSD, 'USD', targetCurrency);
      return { name: item.name, lineTotalMinor: converted, currency: targetCurrency, source: 'essentials', hasPriceData: true };
    }
  }

  // 6. Category fallback (avg cost per kg for this country)
  if (categoryFallbackPerKgMinor > 0) {
    const kgAmount = convertToBaseUnit(item.quantity, item.unit, 'kg');
    if (kgAmount > 0) {
      const lineMinor = roundHalfUp(categoryFallbackPerKgMinor * kgAmount);
      return { name: item.name, lineTotalMinor: lineMinor, currency: targetCurrency, source: 'category_fallback', hasPriceData: false };
    }
  }

  // 7. Global fallback (country-adjusted so it varies by country too)
  const fallbackUSD = roundHalfUp(
    GLOBAL_FALLBACK_MINOR_USD * Math.max(item.quantity, 1) * countryPriceMultiplier(country),
  );
  const fallbackMinor = await convertMinor(fallbackUSD, 'USD', targetCurrency);
  return { name: item.name, lineTotalMinor: fallbackMinor, currency: targetCurrency, source: 'global_fallback', hasPriceData: false };
}

// ── DB queries ──

async function loadCountryPrices(
  keys: string[],
  country: string,
): Promise<Map<string, { price_minor: number; currency_code: string; unit_type: BaseUnit }>> {
  const map = new Map<string, { price_minor: number; currency_code: string; unit_type: BaseUnit }>();
  if (keys.length === 0) return map;

  const uniqueKeys = [...new Set(keys)];
  const { data } = await supabase
    .from('product_prices')
    .select('product_key, price_minor, currency_code, unit_type')
    .eq('country_code', country)
    .in('product_key', uniqueKeys);

  if (data) {
    for (const row of data) {
      map.set(row.product_key, {
        price_minor: Number(row.price_minor),
        currency_code: row.currency_code,
        unit_type: row.unit_type as BaseUnit,
      });
    }
  }
  return map;
}

/**
 * Localized product name fragments → English product_key.
 * Covers Ukrainian, Russian, Lithuanian, Polish, Romanian,
 * German, French, Spanish, Italian.
 * Built as a Map to avoid duplicate-key issues across languages.
 */
const LOCALIZED_PRODUCT_MAP = new Map<string, string>([
  // ── Ukrainian (ua) ──
  ['цвітна капуст', 'cauliflower'], ['цвітної капуст', 'cauliflower'], ['цвітну капуст', 'cauliflower'],
  ['суцвіття цвітної', 'cauliflower'], ['суцвіття', 'cauliflower'],
  ['брюссельська капуст', 'brussels sprouts'], ['брюссельськ капуст', 'brussels sprouts'],
  ['пекінська капуст', 'chinese cabbage'], ['пекінськ капуст', 'chinese cabbage'],
  ['червона капуст', 'red cabbage'], ['червоної капуст', 'red cabbage'],
  ['морська капуст', 'seaweed'],
  ['панір', 'cheese'], ['бринз', 'cheese'],
  ['спеції', 'spices'], ['спеціі', 'spices'], ['приправ', 'spices'], ['пряност', 'spices'],
  ['кейл', 'kale'], ['кале', 'kale'],
  ['помідор', 'tomatoes'], ['томат', 'tomatoes'], ['картопл', 'potatoes'], ['цибул', 'onions'],
  ['морков', 'carrots'], ['часник', 'garlic'], ['броколі', 'broccoli'], ['шпинат', 'spinach'],
  ['салат', 'lettuce'], ['огірок', 'cucumber'], ['огірк', 'cucumber'], ['перець', 'peppers'],
  ['капуст', 'cabbage'], ['авокадо', 'avocado'], ['яблук', 'apples'],
  ['банан', 'bananas'], ['апельсин', 'oranges'], ['лимон', 'lemon'], ['виноград', 'grapes'],
  ['полуниц', 'strawberries'], ['молок', 'milk'], ['яйц', 'eggs'], ['яєц', 'eggs'],
  ['сир', 'cheese'], ['масл', 'butter'], ['йогурт', 'yogurt'], ['вершк', 'cream'],
  ['сметан', 'sour cream'], ['кефір', 'kefir'], ['курк', 'chicken'], ['куряч', 'chicken'],
  ['яловичин', 'beef'], ['свинин', 'pork'], ['риб', 'fish'], ['лосос', 'salmon'],
  ['ковбас', 'sausage'], ['бекон', 'bacon'], ['хліб', 'bread'],
  ['макарон', 'pasta'], ['паста', 'pasta'], ['борошн', 'flour'],
  ['вівс', 'oats'], ['олі', 'oil'], ['оливков', 'olive oil'], ['оцет', 'vinegar'],
  ['кетчуп', 'ketchup'], ['гірчиц', 'mustard'], ['майонез', 'mayonnaise'],
  ['сіль', 'salt'], ['цукор', 'sugar'], ['сік', 'juice'],
  ['чай', 'tea'], ['шоколад', 'chocolate'], ['горіх', 'nuts'],
  ['мед', 'honey'], ['сочевиц', 'lentils'], ['нут', 'chickpeas'],
  ['петрушк', 'parsley'], ['кріп', 'dill'], ['тофу', 'tofu'],
  ['консерв', 'canned beans'], ['оливк', 'olives'], ['джем', 'jam'],
  ['солодощ', 'candy'], ['вод', 'water'], ['селер', 'celery'],
  ['рис', 'rice'], ['кав', 'coffee'],
  ['кабачок', 'zucchini'], ['кабачк', 'zucchini'], ['баклажан', 'eggplant'],
  ['кукурудз', 'corn'], ['горох', 'peas'], ['квасол', 'beans'], ['лайм', 'lime'],
  ['чорниц', 'blueberries'], ['малин', 'raspberries'], ['кавун', 'watermelon'],
  ['диня', 'melon'], ['ананас', 'pineapple'], ['манго', 'mango'],
  ['персик', 'peach'], ['груш', 'pear'], ['слив', 'plum'], ['вишн', 'cherries'],
  ['ківі', 'kiwi'], ['імбир', 'ginger'], ['буряк', 'beet'], ['редис', 'radish'],
  ['спарж', 'asparagus'], ['артишок', 'artichoke'], ['стручков', 'green beans'],
  ['батат', 'sweet potato'], ['ріпа', 'turnip'], ['порей', 'leek'],
  ['фенхель', 'fennel'], ['бамія', 'okra'], ['пастернак', 'parsnip'],
  ['гранат', 'pomegranate'], ['кокос', 'coconut'], ['інжир', 'fig'],
  ['фінік', 'date'], ['журавлин', 'cranberries'], ['аґрус', 'gooseberry'],
  ['абрикос', 'apricot'], ['нектарин', 'nectarine'], ['мандарин', 'tangerine'],
  ['грейпфрут', 'grapefruit'], ['папай', 'papaya'], ['маракуй', 'passion fruit'],
  ['пітахай', 'dragon fruit'], ['лічі', 'lychee'], ['хурм', 'persimmon'],
  ['сирок', 'cottage cheese'], ['вершков', 'cream cheese'],
  ['моцарел', 'mozzarella'], ['пармезан', 'parmesan'], ['рікот', 'ricotta'],
  ['фета', 'feta'], ['гауда', 'gouda'], ['брі', 'brie'],
  ['збит', 'whipped cream'], ['згущен', 'condensed milk'],
  ['куряч стегн', 'chicken thighs'], ['куряч крил', 'chicken wings'],
  ['фарш', 'ground beef'], ['баранин', 'lamb'], ['телятин', 'veal'],
  ['качк', 'duck'], ['індич', 'turkey'], ['шинк', 'ham'],
  ['креветк', 'shrimp'], ['тріск', 'cod'], ['тилапі', 'tilapia'],
  ['сардин', 'sardines'], ['скумбрі', 'mackerel'], ['кальмар', 'squid'],
  ['краб', 'crab'], ['омар', 'lobster'], ['мідії', 'mussels'],
  ['анчоус', 'anchovies'], ['прошут', 'prosciutto'], ['салямі', 'salami'],
  ['пепероні', 'pepperoni'], ['тунець', 'tuna'],
  ['локшин', 'noodles'], ['пластівц', 'cereal'], ['тортил', 'tortillas'],
  ['крекер', 'crackers'], ['бейгл', 'bagels'], ['круасан', 'croissant'],
  ['піта', 'pita'], ['кускус', 'couscous'], ['кіноа', 'quinoa'],
  ['гречк', 'buckwheat'], ['кукурудзян', 'cornmeal'], ['манк', 'semolina'],
  ['житній', 'rye bread'], ['закваск', 'sourdough'], ['бріош', 'brioche'],
  ['гранол', 'granola'], ['мюслі', 'muesli'],
  ['соняшников', 'sunflower oil'], ['кокосов олі', 'coconut oil'],
  ['кунжутн', 'sesame oil'], ['гостр соус', 'hot sauce'],
  ['соус барбекю', 'bbq sauce'], ['рибн соус', 'fish sauce'],
  ['тахін', 'tahini'], ['песто', 'pesto'], ['хумус', 'hummus'],
  ['сальс', 'salsa'], ['чатні', 'chutney'],
  ['кленов сироп', 'maple syrup'], ['агав', 'agave'],
  ['чорн перець', 'black pepper'], ['кориц', 'cinnamon'], ['паприк', 'paprika'],
  ['кмин', 'cumin'], ['орегано', 'oregano'], ['базилік', 'basil'],
  ['чебрець', 'thyme'], ['розмарин', 'rosemary'], ['куркум', 'turmeric'],
  ['чілі', 'chili flakes'], ['карі', 'curry powder'], ['мускатн', 'nutmeg'],
  ['гвоздик', 'cloves'], ['кардамон', 'cardamom'], ['шафран', 'saffron'],
  ['коріандр', 'coriander'], ['м\'ята', 'mint'], ['шавлі', 'sage'],
  ['естрагон', 'tarragon'], ['ваніл', 'vanilla'],
  ['консервован кукурудз', 'canned corn'], ['консервован тунець', 'canned tuna'],
  ['консервован горох', 'canned peas'], ['консервован сардин', 'canned sardines'],
  ['кокосов молок', 'canned coconut milk'],
  ['огірки мариновані', 'pickles'], ['каперс', 'capers'],
  ['в\'ялен томат', 'sun dried tomatoes'],
  ['арахісов паст', 'peanut butter'], ['мигдалев паст', 'almond butter'],
  ['нутел', 'nutella'],
  ['газован', 'soda'], ['пиво', 'beer'], ['вино', 'wine'],
  ['газован вод', 'sparkling water'], ['кокосов вод', 'coconut water'],
  ['енергетик', 'energy drink'], ['комбуч', 'kombucha'],
  ['мигдалев молок', 'almond milk'], ['вівсян молок', 'oat milk'],
  ['соєв молок', 'soy milk'],
  ['сод', 'baking soda'], ['дріжд', 'yeast'], ['ваніль', 'vanilla extract'],
  ['какао', 'cocoa powder'], ['желатин', 'gelatin'], ['крохмаль', 'cornstarch'],
  ['цукров пудр', 'powdered sugar'], ['коричнев цукор', 'brown sugar'],
  ['чіпс', 'chips'], ['печив', 'cookies'], ['мигдаль', 'almonds'],
  ['арахіс', 'peanuts'], ['волоськ', 'walnuts'], ['кеш\'ю', 'cashews'],
  ['фісташк', 'pistachios'], ['соняшников насін', 'sunflower seeds'],
  ['гарбузов насін', 'pumpkin seeds'], ['чіа', 'chia seeds'],
  ['льняне', 'flax seeds'], ['кунжут', 'sesame seeds'],
  ['цукерк', 'candy'], ['морозив', 'ice cream'], ['маршмелоу', 'marshmallows'],
  ['сухофрукт', 'dried fruit'], ['родзинк', 'raisins'], ['крендел', 'pretzels'],
  ['попкорн', 'popcorn'], ['протеїнов батончик', 'protein bar'],
  ['заморожен овоч', 'frozen vegetables'], ['заморожен ягод', 'frozen berries'],
  ['заморожен піц', 'frozen pizza'], ['заморожен риб', 'frozen fish'],
  // ── Russian (ru) ──
  ['цветная капуст', 'cauliflower'], ['цветной капуст', 'cauliflower'],
  ['брюссельская капуст', 'brussels sprouts'], ['брюссельск капуст', 'brussels sprouts'],
  ['пекинская капуст', 'chinese cabbage'], ['пекинск капуст', 'chinese cabbage'],
  ['красная капуст', 'red cabbage'],
  ['панир', 'cheese'], ['панер', 'cheese'],
  ['специи', 'spices'], ['специ', 'spices'], ['приправ', 'spices'], ['пряност', 'spices'],
  ['помидор', 'tomatoes'], ['картофел', 'potatoes'], ['картошк', 'potatoes'],
  ['лук', 'onions'], ['чеснок', 'garlic'], ['капуста', 'cabbage'],
  ['грибы', 'mushrooms'], ['гриб', 'mushrooms'], ['яблок', 'apples'],
  ['молоко', 'milk'], ['яйца', 'eggs'], ['сыр', 'cheese'], ['масло', 'butter'],
  ['курица', 'chicken'], ['куриц', 'chicken'], ['говядин', 'beef'],
  ['рыб', 'fish'], ['хлеб', 'bread'], ['мука', 'flour'],
  ['соль', 'salt'], ['сахар', 'sugar'], ['кофе', 'coffee'],
  ['петрушка', 'parsley'], ['укроп', 'dill'],
  ['кабачок', 'zucchini'], ['баклажан', 'eggplant'], ['кукуруз', 'corn'],
  ['горох', 'peas'], ['фасоль', 'beans'], ['лайм', 'lime'],
  ['черник', 'blueberries'], ['малин', 'raspberries'], ['арбуз', 'watermelon'],
  ['дыня', 'melon'], ['ананас', 'pineapple'], ['манго', 'mango'],
  ['персик', 'peach'], ['груша', 'pear'], ['слива', 'plum'], ['вишня', 'cherries'],
  ['киви', 'kiwi'], ['имбирь', 'ginger'], ['свекла', 'beet'], ['редис', 'radish'],
  ['спаржа', 'asparagus'], ['сельдерей', 'celery'], ['батат', 'sweet potato'],
  ['гранат', 'pomegranate'], ['кокос', 'coconut'], ['инжир', 'fig'],
  ['финик', 'date'], ['клюква', 'cranberries'], ['абрикос', 'apricot'],
  ['нектарин', 'nectarine'], ['мандарин', 'tangerine'], ['грейпфрут', 'grapefruit'],
  ['сметана', 'sour cream'], ['творог', 'cottage cheese'],
  ['моцарелл', 'mozzarella'], ['пармезан', 'parmesan'],
  ['фарш', 'ground beef'], ['баранин', 'lamb'], ['телятин', 'veal'],
  ['утка', 'duck'], ['индейк', 'turkey'], ['ветчин', 'ham'],
  ['креветк', 'shrimp'], ['треск', 'cod'], ['сардин', 'sardines'],
  ['скумбри', 'mackerel'], ['кальмар', 'squid'], ['краб', 'crab'],
  ['тунец', 'tuna'], ['лапша', 'noodles'], ['хлопья', 'cereal'],
  ['гречк', 'buckwheat'], ['кускус', 'couscous'], ['киноа', 'quinoa'],
  ['подсолнечн', 'sunflower oil'], ['кокосов масл', 'coconut oil'],
  ['кунжутн', 'sesame oil'], ['тахини', 'tahini'], ['песто', 'pesto'],
  ['хумус', 'hummus'], ['сальса', 'salsa'],
  ['черн перец', 'black pepper'], ['корица', 'cinnamon'], ['паприка', 'paprika'],
  ['тмин', 'cumin'], ['орегано', 'oregano'], ['базилик', 'basil'],
  ['тимьян', 'thyme'], ['розмарин', 'rosemary'], ['куркума', 'turmeric'],
  ['кориандр', 'coriander'], ['мята', 'mint'], ['шалфей', 'sage'],
  ['ваниль', 'vanilla'], ['какао', 'cocoa powder'],
  ['чипсы', 'chips'], ['печенье', 'cookies'], ['миндаль', 'almonds'],
  ['арахис', 'peanuts'], ['грецк', 'walnuts'], ['кешью', 'cashews'],
  ['фисташк', 'pistachios'], ['конфет', 'candy'], ['мороженое', 'ice cream'],
  ['изюм', 'raisins'], ['попкорн', 'popcorn'],
  ['пиво', 'beer'], ['вино', 'wine'], ['газировк', 'soda'],
  ['дрожжи', 'yeast'], ['крахмал', 'cornstarch'], ['желатин', 'gelatin'],
  // ── Lithuanian (lt) ──
  ['žiedinis kopūst', 'cauliflower'], ['žiediniai kopūst', 'cauliflower'], ['žiedin kopūst', 'cauliflower'],
  ['briuselinis kopūst', 'brussels sprouts'],
  ['prieskon', 'spices'], ['prieskoniai', 'spices'],
  ['pomidor', 'tomatoes'], ['bulv', 'potatoes'], ['svogūn', 'onions'],
  ['morkos', 'carrots'], ['morka', 'carrots'], ['česnak', 'garlic'],
  ['špinat', 'spinach'], ['agurk', 'cucumber'], ['pipir', 'peppers'],
  ['kopūst', 'cabbage'], ['gryb', 'mushrooms'], ['avokad', 'avocado'],
  ['obuol', 'apples'], ['apelsin', 'oranges'],
  ['citrin', 'lemon'], ['vynuog', 'grapes'], ['braškės', 'strawberries'],
  ['pien', 'milk'], ['kiaušin', 'eggs'], ['sūr', 'cheese'],
  ['sviest', 'butter'], ['jogurt', 'yogurt'], ['grietin', 'cream'],
  ['kefyr', 'kefir'], ['višt', 'chicken'], ['jautien', 'beef'],
  ['kiaulien', 'pork'], ['žuv', 'fish'], ['lašiš', 'salmon'],
  ['dešr', 'sausage'], ['duon', 'bread'], ['ryž', 'rice'],
  ['milt', 'flour'], ['avižos', 'oats'],
  ['aliej', 'oil'], ['alyvuog', 'olive oil'],
  ['kečup', 'ketchup'], ['garstyč', 'mustard'],
  ['drusk', 'salt'], ['cukr', 'sugar'], ['vand', 'water'], ['sult', 'juice'],
  ['kav', 'coffee'], ['arbat', 'tea'], ['šokolad', 'chocolate'],
  ['riešut', 'nuts'], ['lęš', 'lentils'], ['avinž', 'chickpeas'],
  ['petražol', 'parsley'], ['krap', 'dill'],
  ['salot', 'lettuce'], ['želatin', 'gelatin'],
  ['act', 'vinegar'], ['majonez', 'mayonnaise'],
  ['salier', 'celery'], ['marinara', 'tomato sauce'],
  ['cukinij', 'zucchini'], ['baklažan', 'eggplant'], ['kukurūz', 'corn'],
  ['žirn', 'peas'], ['pupel', 'beans'], ['mėlyn', 'blueberries'],
  ['aviet', 'raspberries'], ['arbūz', 'watermelon'], ['meliun', 'melon'],
  ['ananasas', 'pineapple'], ['persik', 'peach'], ['kriauš', 'pear'],
  ['slyv', 'plum'], ['vyšn', 'cherries'], ['imbier', 'ginger'],
  ['burok', 'beet'], ['ridik', 'radish'], ['smidrin', 'asparagus'],
  ['batatas', 'sweet potato'], ['rop', 'turnip'], ['por', 'leek'],
  ['granatas', 'pomegranate'], ['kokos', 'coconut'],
  ['abrikas', 'apricot'], ['mandarinas', 'tangerine'], ['greipfrut', 'grapefruit'],
  ['varškė', 'cottage cheese'], ['mocarela', 'mozzarella'],
  ['malta kiaušin', 'ground beef'], ['aviena', 'lamb'], ['veršien', 'veal'],
  ['antien', 'duck'], ['kalakutien', 'turkey'], ['kumpi', 'ham'],
  ['krevetė', 'shrimp'], ['menkė', 'cod'], ['sardin', 'sardines'],
  ['skumbr', 'mackerel'], ['kalmar', 'squid'],
  ['tunos', 'tuna'], ['makaronai', 'noodles'], ['dribsn', 'cereal'],
  ['grikiai', 'buckwheat'], ['kuskus', 'couscous'], ['kinva', 'quinoa'],
  ['saulėgrąž', 'sunflower oil'], ['kokos aliej', 'coconut oil'],
  ['sezam', 'sesame oil'], ['tachini', 'tahini'], ['pesto', 'pesto'],
  ['humus', 'hummus'], ['salsa', 'salsa'],
  ['juod pipir', 'black pepper'], ['cinamonas', 'cinnamon'],
  ['kmyn', 'cumin'], ['raudonėl', 'oregano'], ['bazilika', 'basil'],
  ['čiobrel', 'thyme'], ['rozmarinas', 'rosemary'], ['ciberžol', 'turmeric'],
  ['čili', 'chili flakes'], ['karis', 'curry powder'],
  ['koriandras', 'coriander'], ['mėta', 'mint'],
  ['traškuč', 'chips'], ['sausain', 'cookies'], ['migdol', 'almonds'],
  ['žemės riešut', 'peanuts'], ['graikin', 'walnuts'], ['kešu', 'cashews'],
  ['pistacij', 'pistachios'], ['saldain', 'candy'], ['ledai', 'ice cream'],
  ['razin', 'raisins'], ['spragint', 'popcorn'],
  ['alus', 'beer'], ['vynas', 'wine'], ['gazuot', 'soda'],
  ['miel', 'yeast'], ['krakmol', 'cornstarch'],
  // ── Polish (pl) ──
  ['kalafior', 'cauliflower'], ['brukselk', 'brussels sprouts'],
  ['przypraw', 'spices'], ['przyprawa', 'spices'],
  ['ziemniak', 'potatoes'], ['cebul', 'onions'],
  ['marchew', 'carrots'], ['czosnek', 'garlic'], ['szpinak', 'spinach'],
  ['ogórek', 'cucumber'], ['ogórk', 'cucumber'], ['papryka', 'peppers'],
  ['grzyb', 'mushrooms'], ['jabłk', 'apples'],
  ['mleko', 'milk'], ['jajk', 'eggs'],
  ['masło', 'butter'], ['kurczak', 'chicken'], ['wołowin', 'beef'],
  ['wieprzow', 'pork'], ['ryba', 'fish'], ['łosoś', 'salmon'],
  ['kiełbas', 'sausage'], ['chleb', 'bread'],
  ['mąka', 'flour'], ['olej', 'oil'], ['oliw', 'olive oil'],
  ['ocet', 'vinegar'], ['musztard', 'mustard'],
  ['sól', 'salt'], ['cukier', 'sugar'], ['woda', 'water'], ['sok', 'juice'],
  ['kawa', 'coffee'], ['herbat', 'tea'], ['czekol', 'chocolate'],
  ['orzech', 'nuts'], ['miód', 'honey'], ['soczewic', 'lentils'],
  ['ciecierzyc', 'chickpeas'], ['pietruszk', 'parsley'], ['koper', 'dill'],
  ['cukin', 'zucchini'], ['bakłażan', 'eggplant'], ['kukurydz', 'corn'],
  ['groch', 'peas'], ['fasol', 'beans'], ['limona', 'lime'],
  ['borówk', 'blueberries'], ['malin', 'raspberries'], ['arbuz', 'watermelon'],
  ['melon', 'melon'], ['ananas', 'pineapple'], ['brzoskwin', 'peach'],
  ['gruszk', 'pear'], ['śliwk', 'plum'], ['wiśni', 'cherries'],
  ['imbir', 'ginger'], ['burak', 'beet'], ['rzodkiew', 'radish'],
  ['szparag', 'asparagus'], ['seler', 'celery'], ['batat', 'sweet potato'],
  ['granat', 'pomegranate'], ['kokos', 'coconut'],
  ['morela', 'apricot'], ['mandarynk', 'tangerine'], ['grejpfrut', 'grapefruit'],
  ['śmietan', 'sour cream'], ['twaróg', 'cottage cheese'],
  ['mozzarell', 'mozzarella'], ['parmezan', 'parmesan'],
  ['mięso mielon', 'ground beef'], ['baranin', 'lamb'], ['cielęcin', 'veal'],
  ['kaczk', 'duck'], ['indyk', 'turkey'], ['szynk', 'ham'],
  ['krewetk', 'shrimp'], ['dorsz', 'cod'], ['sardynk', 'sardines'],
  ['makrela', 'mackerel'], ['kałamarnic', 'squid'],
  ['tuńczyk', 'tuna'], ['makaron', 'noodles'], ['płatk', 'cereal'],
  ['gryczana', 'buckwheat'], ['kuskus', 'couscous'], ['komosa', 'quinoa'],
  ['słonecznik', 'sunflower oil'], ['kokosow', 'coconut oil'],
  ['sezamow', 'sesame oil'], ['tahini', 'tahini'],
  ['czarn pieprz', 'black pepper'], ['cynamon', 'cinnamon'],
  ['kmin', 'cumin'], ['oregano', 'oregano'], ['bazylia', 'basil'],
  ['tymianek', 'thyme'], ['rozmaryn', 'rosemary'], ['kurkuma', 'turmeric'],
  ['kolendra', 'coriander'], ['mięta', 'mint'],
  ['chipsy', 'chips'], ['ciastk', 'cookies'], ['migdał', 'almonds'],
  ['orzeszk ziemn', 'peanuts'], ['włosk', 'walnuts'], ['nerkowc', 'cashews'],
  ['pistacj', 'pistachios'], ['cukierk', 'candy'], ['lody', 'ice cream'],
  ['rodzynk', 'raisins'], ['popcorn', 'popcorn'],
  ['piwo', 'beer'], ['wino', 'wine'],
  ['drożdż', 'yeast'], ['skrobi', 'cornstarch'], ['żelatyn', 'gelatin'],
  // ── Romanian (ro) ──
  ['conopid', 'cauliflower'], ['varză de bruxelles', 'brussels sprouts'],
  ['condiment', 'spices'], ['condimente', 'spices'], ['mirodenii', 'spices'],
  ['roși', 'tomatoes'], ['cartof', 'potatoes'], ['ceap', 'onions'],
  ['morkov', 'carrots'], ['usturoi', 'garlic'], ['spanac', 'spinach'],
  ['castrave', 'cucumber'], ['ardei', 'peppers'], ['varz', 'cabbage'],
  ['ciuperc', 'mushrooms'], ['mere', 'apples'], ['lapte', 'milk'],
  ['ouă', 'eggs'], ['brânz', 'cheese'], ['unt', 'butter'],
  ['pui', 'chicken'], ['vit', 'beef'],
  ['pește', 'fish'], ['pâine', 'bread'], ['orez', 'rice'],
  ['făin', 'flour'], ['ulei', 'oil'], ['oțet', 'vinegar'],
  ['sare', 'salt'], ['zahăr', 'sugar'], ['apă', 'water'], ['suc', 'juice'],
  ['cafea', 'coffee'], ['ceai', 'tea'], ['ciocolat', 'chocolate'],
  ['nuc', 'nuts'], ['miere', 'honey'], ['linte', 'lentils'],
  ['năut', 'chickpeas'], ['pătrunjel', 'parsley'], ['mărar', 'dill'],
  ['dovlecel', 'zucchini'], ['vânăt', 'eggplant'], ['porumb', 'corn'],
  ['mazăr', 'peas'], ['fasole', 'beans'],
  ['afin', 'blueberries'], ['zmeură', 'raspberries'], ['pepene verde', 'watermelon'],
  ['pepene galben', 'melon'], ['piersic', 'peach'], ['par', 'pear'],
  ['prun', 'plum'], ['cireș', 'cherries'], ['ghimbir', 'ginger'],
  ['sfecl', 'beet'], ['ridich', 'radish'], ['sparanghel', 'asparagus'],
  ['țelin', 'celery'], ['cartof dulce', 'sweet potato'],
  ['rodie', 'pomegranate'], ['nucă de cocos', 'coconut'],
  ['cais', 'apricot'], ['mandarină', 'tangerine'], ['grepfrut', 'grapefruit'],
  ['smântân', 'sour cream'], ['brânz de vaci', 'cottage cheese'],
  ['carne tocată', 'ground beef'], ['miel', 'lamb'], ['rață', 'duck'],
  ['curcan', 'turkey'], ['șuncă', 'ham'], ['crevetă', 'shrimp'],
  ['ton', 'tuna'], ['sardin', 'sardines'], ['calmar', 'squid'],
  ['tăiței', 'noodles'], ['cereale', 'cereal'], ['hrișcă', 'buckwheat'],
  ['ulei de floarea soarelui', 'sunflower oil'],
  ['piper negru', 'black pepper'], ['scorțișoar', 'cinnamon'],
  ['chimion', 'cumin'], ['busuioc', 'basil'], ['cimbru', 'thyme'],
  ['rozmarin', 'rosemary'], ['turmeric', 'turmeric'],
  ['coriandru', 'coriander'], ['mentă', 'mint'],
  ['chips', 'chips'], ['biscuiți', 'cookies'], ['migdale', 'almonds'],
  ['arahide', 'peanuts'], ['caju', 'cashews'], ['fistic', 'pistachios'],
  ['bomboan', 'candy'], ['înghețat', 'ice cream'], ['stafide', 'raisins'],
  ['bere', 'beer'], ['vin', 'wine'], ['drojdie', 'yeast'],
  // ── German (de) ──
  ['blumenkohl', 'cauliflower'], ['karfiol', 'cauliflower'],
  ['rosenkohl', 'brussels sprouts'],
  ['gewürz', 'spices'], ['gewürze', 'spices'],
  ['tomate', 'tomatoes'], ['kartoffel', 'potatoes'], ['zwiebel', 'onions'],
  ['karotte', 'carrots'], ['möhre', 'carrots'], ['knoblauch', 'garlic'],
  ['gurke', 'cucumber'], ['kohl', 'cabbage'], ['pilz', 'mushrooms'],
  ['apfel', 'apples'], ['milch', 'milk'], ['eier', 'eggs'],
  ['käse', 'cheese'], ['butter', 'butter'], ['hähnchen', 'chicken'],
  ['huhn', 'chicken'], ['rindfleisch', 'beef'], ['schweinefleisch', 'pork'],
  ['fisch', 'fish'], ['lachs', 'salmon'], ['wurst', 'sausage'],
  ['brot', 'bread'], ['reis', 'rice'], ['nudel', 'pasta'], ['mehl', 'flour'],
  ['öl', 'oil'], ['olivenöl', 'olive oil'], ['essig', 'vinegar'],
  ['senf', 'mustard'], ['salz', 'salt'], ['zucker', 'sugar'],
  ['wasser', 'water'], ['saft', 'juice'], ['kaffee', 'coffee'], ['tee', 'tea'],
  ['schokolade', 'chocolate'], ['nüsse', 'nuts'], ['honig', 'honey'],
  ['linsen', 'lentils'], ['kichererbsen', 'chickpeas'], ['petersilie', 'parsley'],
  ['zucchini', 'zucchini'], ['aubergine', 'eggplant'], ['mais', 'corn'],
  ['erbsen', 'peas'], ['bohnen', 'beans'], ['limette', 'lime'],
  ['heidelbeeren', 'blueberries'], ['himbeeren', 'raspberries'],
  ['wassermelone', 'watermelon'], ['melone', 'melon'], ['ananas', 'pineapple'],
  ['pfirsich', 'peach'], ['birne', 'pear'], ['pflaume', 'plum'],
  ['kirschen', 'cherries'], ['ingwer', 'ginger'], ['rote bete', 'beet'],
  ['rettich', 'radish'], ['spargel', 'asparagus'], ['sellerie', 'celery'],
  ['süßkartoffel', 'sweet potato'], ['lauch', 'leek'], ['fenchel', 'fennel'],
  ['granatapfel', 'pomegranate'], ['kokosnuss', 'coconut'],
  ['aprikose', 'apricot'], ['mandarine', 'tangerine'], ['grapefruit', 'grapefruit'],
  ['sauerrahm', 'sour cream'], ['quark', 'cottage cheese'],
  ['hackfleisch', 'ground beef'], ['lamm', 'lamb'], ['kalb', 'veal'],
  ['ente', 'duck'], ['truthahn', 'turkey'], ['schinken', 'ham'],
  ['garnele', 'shrimp'], ['kabeljau', 'cod'], ['sardine', 'sardines'],
  ['makrele', 'mackerel'], ['tintenfisch', 'squid'], ['thunfisch', 'tuna'],
  ['müsli', 'muesli'], ['croissant', 'croissant'],
  ['buchweizen', 'buckwheat'], ['couscous', 'couscous'], ['quinoa', 'quinoa'],
  ['sonnenblumenöl', 'sunflower oil'], ['kokosöl', 'coconut oil'],
  ['sesamöl', 'sesame oil'], ['tahini', 'tahini'],
  ['schwarzer pfeffer', 'black pepper'], ['zimt', 'cinnamon'],
  ['kreuzkümmel', 'cumin'], ['oregano', 'oregano'], ['basilikum', 'basil'],
  ['thymian', 'thyme'], ['rosmarin', 'rosemary'], ['kurkuma', 'turmeric'],
  ['koriander', 'coriander'], ['minze', 'mint'], ['salbei', 'sage'],
  ['vanille', 'vanilla'], ['kakao', 'cocoa powder'],
  ['chips', 'chips'], ['kekse', 'cookies'], ['mandeln', 'almonds'],
  ['erdnüsse', 'peanuts'], ['walnüsse', 'walnuts'], ['cashew', 'cashews'],
  ['pistazie', 'pistachios'], ['bonbon', 'candy'], ['eis', 'ice cream'],
  ['rosinen', 'raisins'], ['bier', 'beer'], ['wein', 'wine'],
  ['hefe', 'yeast'], ['stärke', 'cornstarch'], ['gelatine', 'gelatin'],
  // ── French (fr) ──
  ['chou-fleur', 'cauliflower'], ['choufleur', 'cauliflower'], ['chou fleur', 'cauliflower'],
  ['choux de bruxelles', 'brussels sprouts'], ['chou de bruxelles', 'brussels sprouts'],
  ['épice', 'spices'], ['épices', 'spices'],
  ['pomme de terre', 'potatoes'], ['oignon', 'onions'],
  ['carotte', 'carrots'], ['ail', 'garlic'], ['épinard', 'spinach'],
  ['concombre', 'cucumber'], ['poivron', 'peppers'], ['chou', 'cabbage'],
  ['champignon', 'mushrooms'], ['pomme', 'apples'], ['lait', 'milk'],
  ['oeuf', 'eggs'], ['œuf', 'eggs'], ['fromage', 'cheese'], ['beurre', 'butter'],
  ['poulet', 'chicken'], ['boeuf', 'beef'], ['bœuf', 'beef'], ['porc', 'pork'],
  ['poisson', 'fish'], ['saumon', 'salmon'], ['saucisse', 'sausage'],
  ['pain', 'bread'], ['riz', 'rice'], ['pâtes', 'pasta'], ['farine', 'flour'],
  ['huile', 'oil'], ["huile d'olive", 'olive oil'], ['vinaigre', 'vinegar'],
  ['moutarde', 'mustard'], ['sel', 'salt'], ['sucre', 'sugar'],
  ['eau', 'water'], ['jus', 'juice'], ['café', 'coffee'], ['thé', 'tea'],
  ['chocolat', 'chocolate'], ['noix', 'nuts'], ['miel', 'honey'],
  ['lentilles', 'lentils'], ['pois chiches', 'chickpeas'], ['persil', 'parsley'],
  ['courgette', 'zucchini'], ['aubergine', 'eggplant'], ['maïs', 'corn'],
  ['petits pois', 'peas'], ['haricot', 'beans'], ['citron vert', 'lime'],
  ['myrtille', 'blueberries'], ['framboise', 'raspberries'],
  ['pastèque', 'watermelon'], ['melon', 'melon'], ['ananas', 'pineapple'],
  ['mangue', 'mango'], ['pêche', 'peach'], ['poire', 'pear'],
  ['prune', 'plum'], ['cerise', 'cherries'], ['gingembre', 'ginger'],
  ['betterave', 'beet'], ['radis', 'radish'], ['asperge', 'asparagus'],
  ['céleri', 'celery'], ['patate douce', 'sweet potato'], ['poireau', 'leek'],
  ['fenouil', 'fennel'], ['grenade', 'pomegranate'], ['noix de coco', 'coconut'],
  ['abricot', 'apricot'], ['mandarine', 'tangerine'],
  ['pamplemousse', 'grapefruit'], ['papaye', 'papaya'],
  ['crème fraîche', 'sour cream'], ['fromage blanc', 'cottage cheese'],
  ['viande hachée', 'ground beef'], ['agneau', 'lamb'], ['veau', 'veal'],
  ['canard', 'duck'], ['dinde', 'turkey'], ['jambon', 'ham'],
  ['crevette', 'shrimp'], ['cabillaud', 'cod'], ['sardine', 'sardines'],
  ['maquereau', 'mackerel'], ['calamar', 'squid'], ['thon', 'tuna'],
  ['nouille', 'noodles'], ['céréale', 'cereal'],
  ['sarrasin', 'buckwheat'], ['semoule', 'semolina'], ['quinoa', 'quinoa'],
  ['huile de tournesol', 'sunflower oil'], ['huile de coco', 'coconut oil'],
  ['huile de sésame', 'sesame oil'], ['tahini', 'tahini'], ['pesto', 'pesto'],
  ['poivre noir', 'black pepper'], ['cannelle', 'cinnamon'],
  ['cumin', 'cumin'], ['origan', 'oregano'], ['basilic', 'basil'],
  ['thym', 'thyme'], ['romarin', 'rosemary'], ['curcuma', 'turmeric'],
  ['coriandre', 'coriander'], ['menthe', 'mint'], ['sauge', 'sage'],
  ['vanille', 'vanilla'], ['cacao', 'cocoa powder'],
  ['chips', 'chips'], ['biscuit', 'cookies'], ['amande', 'almonds'],
  ['cacahuète', 'peanuts'], ['noix de cajou', 'cashews'],
  ['pistache', 'pistachios'], ['bonbon', 'candy'], ['glace', 'ice cream'],
  ['raisin sec', 'raisins'], ['bière', 'beer'], ['vin', 'wine'],
  ['levure', 'yeast'], ['fécule', 'cornstarch'], ['gélatine', 'gelatin'],
  // ── Spanish (es) ──
  ['coliflor', 'cauliflower'],
  ['coles de bruselas', 'brussels sprouts'], ['col de bruselas', 'brussels sprouts'],
  ['especia', 'spices'], ['especias', 'spices'], ['condimento', 'spices'],
  ['patata', 'potatoes'], ['papa', 'potatoes'],
  ['cebolla', 'onions'], ['zanahoria', 'carrots'], ['ajo', 'garlic'],
  ['espinaca', 'spinach'], ['pepino', 'cucumber'], ['pimiento', 'peppers'],
  ['repollo', 'cabbage'], ['champiñón', 'mushrooms'], ['seta', 'mushrooms'],
  ['manzana', 'apples'], ['leche', 'milk'], ['huevo', 'eggs'],
  ['queso', 'cheese'], ['mantequilla', 'butter'], ['pollo', 'chicken'],
  ['carne de res', 'beef'], ['cerdo', 'pork'], ['pescado', 'fish'],
  ['salmón', 'salmon'], ['salchicha', 'sausage'], ['pan', 'bread'],
  ['arroz', 'rice'], ['harina', 'flour'], ['aceite', 'oil'],
  ['aceite de oliva', 'olive oil'], ['vinagre', 'vinegar'],
  ['mostaza', 'mustard'], ['sal', 'salt'], ['azúcar', 'sugar'],
  ['agua', 'water'], ['jugo', 'juice'], ['zumo', 'juice'],
  ['té', 'tea'], ['chocolate', 'chocolate'],
  ['nueces', 'nuts'], ['lentejas', 'lentils'],
  ['garbanzos', 'chickpeas'], ['perejil', 'parsley'],
  ['calabacín', 'zucchini'], ['berenjena', 'eggplant'], ['maíz', 'corn'],
  ['guisante', 'peas'], ['judía', 'beans'], ['frijol', 'beans'],
  ['lima', 'lime'], ['arándano', 'blueberries'], ['frambuesa', 'raspberries'],
  ['sandía', 'watermelon'], ['melón', 'melon'], ['piña', 'pineapple'],
  ['melocotón', 'peach'], ['durazno', 'peach'], ['pera', 'pear'],
  ['ciruela', 'plum'], ['cereza', 'cherries'], ['jengibre', 'ginger'],
  ['remolacha', 'beet'], ['rábano', 'radish'], ['espárrago', 'asparagus'],
  ['apio', 'celery'], ['boniato', 'sweet potato'], ['puerro', 'leek'],
  ['granada', 'pomegranate'], ['coco', 'coconut'],
  ['albaricoque', 'apricot'], ['mandarina', 'tangerine'], ['pomelo', 'grapefruit'],
  ['nata agria', 'sour cream'], ['requesón', 'cottage cheese'],
  ['carne molida', 'ground beef'], ['cordero', 'lamb'], ['ternera', 'veal'],
  ['pato', 'duck'], ['pavo', 'turkey'], ['jamón', 'ham'],
  ['camarón', 'shrimp'], ['gamba', 'shrimp'], ['bacalao', 'cod'],
  ['sardina', 'sardines'], ['caballa', 'mackerel'], ['calamar', 'squid'],
  ['atún', 'tuna'], ['fideo', 'noodles'], ['cereal', 'cereal'],
  ['trigo sarraceno', 'buckwheat'], ['quinoa', 'quinoa'],
  ['aceite de girasol', 'sunflower oil'], ['aceite de coco', 'coconut oil'],
  ['aceite de sésamo', 'sesame oil'], ['tahini', 'tahini'],
  ['pimienta negra', 'black pepper'], ['canela', 'cinnamon'],
  ['comino', 'cumin'], ['orégano', 'oregano'], ['albahaca', 'basil'],
  ['tomillo', 'thyme'], ['romero', 'rosemary'], ['cúrcuma', 'turmeric'],
  ['cilantro', 'coriander'], ['menta', 'mint'], ['salvia', 'sage'],
  ['vainilla', 'vanilla'], ['cacao', 'cocoa powder'],
  ['patatas fritas', 'chips'], ['galleta', 'cookies'], ['almendra', 'almonds'],
  ['cacahuete', 'peanuts'], ['anacardo', 'cashews'], ['pistacho', 'pistachios'],
  ['caramelo', 'candy'], ['helado', 'ice cream'], ['pasa', 'raisins'],
  ['cerveza', 'beer'], ['vino', 'wine'],
  ['levadura', 'yeast'], ['maicena', 'cornstarch'], ['gelatina', 'gelatin'],
  // ── Italian (it) ──
  ['cavolfiore', 'cauliflower'],
  ['cavolini di bruxelles', 'brussels sprouts'], ['cavoletti di bruxelles', 'brussels sprouts'],
  ['spezie', 'spices'], ['spezia', 'spices'], ['condimento', 'spices'],
  ['pomodor', 'tomatoes'], ['patat', 'potatoes'], ['cipoll', 'onions'],
  ['carot', 'carrots'], ['aglio', 'garlic'], ['spinaci', 'spinach'],
  ['cetriolo', 'cucumber'], ['peperone', 'peppers'], ['cavolo', 'cabbage'],
  ['fungh', 'mushrooms'], ['mela', 'apples'], ['latte', 'milk'],
  ['uova', 'eggs'], ['uovo', 'eggs'], ['formaggio', 'cheese'], ['burro', 'butter'],
  ['manzo', 'beef'], ['maiale', 'pork'],
  ['pesce', 'fish'], ['salmone', 'salmon'], ['salsiccia', 'sausage'],
  ['pane', 'bread'], ['riso', 'rice'], ['farina', 'flour'],
  ['olio', 'oil'], ["olio d'oliva", 'olive oil'], ['aceto', 'vinegar'],
  ['senape', 'mustard'], ['sale', 'salt'], ['zucchero', 'sugar'],
  ['acqua', 'water'], ['succo', 'juice'], ['caffè', 'coffee'], ['tè', 'tea'],
  ['cioccolat', 'chocolate'], ['noci', 'nuts'], ['miele', 'honey'],
  ['lenticchie', 'lentils'], ['ceci', 'chickpeas'], ['prezzemolo', 'parsley'],
  ['zucchin', 'zucchini'], ['melanzana', 'eggplant'], ['granturco', 'corn'],
  ['piselli', 'peas'], ['fagioli', 'beans'], ['lime', 'lime'],
  ['mirtill', 'blueberries'], ['lampone', 'raspberries'],
  ['anguria', 'watermelon'], ['cocomero', 'watermelon'], ['melone', 'melon'],
  ['ananas', 'pineapple'], ['pesca', 'peach'], ['pera', 'pear'],
  ['prugna', 'plum'], ['ciliegia', 'cherries'], ['zenzero', 'ginger'],
  ['barbabietola', 'beet'], ['ravanello', 'radish'], ['asparago', 'asparagus'],
  ['sedano', 'celery'], ['patata dolce', 'sweet potato'], ['porro', 'leek'],
  ['finocchio', 'fennel'], ['melograno', 'pomegranate'], ['cocco', 'coconut'],
  ['albicocca', 'apricot'], ['mandarino', 'tangerine'], ['pompelmo', 'grapefruit'],
  ['panna acida', 'sour cream'], ['ricotta', 'cottage cheese'],
  ['carne macinata', 'ground beef'], ['agnello', 'lamb'], ['vitello', 'veal'],
  ['anatra', 'duck'], ['tacchino', 'turkey'], ['prosciutto', 'ham'],
  ['gambero', 'shrimp'], ['merluzzo', 'cod'], ['sardina', 'sardines'],
  ['sgombro', 'mackerel'], ['calamaro', 'squid'], ['tonno', 'tuna'],
  ['tagliatelle', 'noodles'], ['cereali', 'cereal'],
  ['grano saraceno', 'buckwheat'], ['cuscus', 'couscous'], ['quinoa', 'quinoa'],
  ['olio di girasole', 'sunflower oil'], ['olio di cocco', 'coconut oil'],
  ['olio di sesamo', 'sesame oil'], ['tahina', 'tahini'],
  ['pepe nero', 'black pepper'], ['cannella', 'cinnamon'],
  ['cumino', 'cumin'], ['origano', 'oregano'], ['basilico', 'basil'],
  ['timo', 'thyme'], ['rosmarino', 'rosemary'], ['curcuma', 'turmeric'],
  ['coriandolo', 'coriander'], ['menta', 'mint'], ['salvia', 'sage'],
  ['vaniglia', 'vanilla'], ['cacao', 'cocoa powder'],
  ['patatine', 'chips'], ['biscotti', 'cookies'], ['mandorle', 'almonds'],
  ['arachidi', 'peanuts'], ['anacardi', 'cashews'], ['pistacchi', 'pistachios'],
  ['caramella', 'candy'], ['gelato', 'ice cream'], ['uvetta', 'raisins'],
  ['birra', 'beer'], ['vino', 'wine'],
  ['lievito', 'yeast'], ['amido', 'cornstarch'], ['gelatina', 'gelatin'],
  // ── English aliases ──
  ['cauliflower', 'cauliflower'], ['cauliflower florets', 'cauliflower'],
  ['brussels sprout', 'brussels sprouts'], ['brussel sprout', 'brussels sprouts'],
  ['paneer', 'cheese'], ['panir', 'cheese'],
  ['spice', 'spices'], ['seasoning', 'spices'], ['seasonings', 'spices'],
  ['sea salt', 'salt'], ['kosher salt', 'salt'], ['marinara', 'tomato sauce'],
  ['herbs', 'parsley'], ['herb', 'parsley'],
  ['chicken breast', 'chicken breast'], ['chicken thigh', 'chicken thighs'],
  ['chicken wing', 'chicken wings'],
  ['ground turkey', 'turkey'], ['ground pork', 'pork'],
  ['heavy cream', 'cream'], ['half and half', 'cream'],
  ['cheddar', 'cheese'], ['swiss cheese', 'cheese'], ['goat cheese', 'cheese'],
  ['greek yogurt', 'yogurt'], ['plain yogurt', 'yogurt'],
  ['whole milk', 'milk'], ['skim milk', 'milk'],
  ['white rice', 'rice'], ['brown rice', 'rice'], ['jasmine rice', 'rice'],
  ['all purpose flour', 'flour'], ['bread flour', 'flour'], ['whole wheat flour', 'flour'],
  ['white sugar', 'sugar'], ['granulated sugar', 'sugar'],
  ['vegetable oil', 'oil'], ['canola oil', 'oil'], ['cooking oil', 'oil'],
  ['extra virgin olive oil', 'olive oil'],
  ['table salt', 'salt'], ['iodized salt', 'salt'],
  ['white vinegar', 'vinegar'], ['apple cider vinegar', 'vinegar'],
  ['balsamic vinegar', 'vinegar'], ['red wine vinegar', 'vinegar'],
  ['spring onion', 'onions'], ['green onion', 'onions'], ['scallion', 'onions'],
  ['bell pepper', 'peppers'], ['red pepper', 'peppers'], ['green pepper', 'peppers'],
  ['cherry tomato', 'tomatoes'], ['roma tomato', 'tomatoes'],
  ['baby spinach', 'spinach'], ['romaine', 'lettuce'], ['arugula', 'lettuce'],
  ['iceberg', 'lettuce'], ['mixed greens', 'lettuce'],
  ['red onion', 'onions'], ['yellow onion', 'onions'], ['white onion', 'onions'],
  ['russet potato', 'potatoes'], ['yukon gold', 'potatoes'],
]);

/**
 * Try to resolve a localized product name to an English product_key
 * by checking if any localized fragment appears in the name.
 */
function resolveLocalizedName(nameNorm: string): string | null {
  const keys = [...LOCALIZED_PRODUCT_MAP.keys()];
  const multiWord = keys.filter(k => k.includes(' ')).sort((a, b) => b.length - a.length);
  for (const fragment of multiWord) {
    if (nameNorm.includes(fragment)) return LOCALIZED_PRODUCT_MAP.get(fragment)!;
  }
  const singleWord = keys.filter(k => !k.includes(' ')).sort((a, b) => b.length - a.length);
  for (const fragment of singleWord) {
    if (nameNorm.includes(fragment)) return LOCALIZED_PRODUCT_MAP.get(fragment)!;
  }
  return null;
}

function findCountryPrice(
  nameNorm: string,
  pricesMap: Map<string, { price_minor: number; currency_code: string; unit_type: BaseUnit }>,
): { price_minor: number; currency_code: string; unit_type: BaseUnit } | null {
  const nameClean = preprocessProductName(nameNorm);
  const variants = [nameNorm];
  if (nameClean !== nameNorm && nameClean.length > 0) variants.push(nameClean);

  // Exact match
  for (const v of variants) {
    if (pricesMap.has(v)) return pricesMap.get(v)!;
  }

  // Substring match against English keys (multi-word keys first)
  const multiWord = [...pricesMap.keys()].filter(k => k.includes(' ')).sort((a, b) => b.length - a.length);
  for (const key of multiWord) {
    for (const v of variants) {
      if (v.includes(key)) return pricesMap.get(key)!;
    }
  }
  const singleWord = [...pricesMap.keys()].filter(k => !k.includes(' '));
  for (const key of singleWord) {
    for (const v of variants) {
      if (v.includes(key)) return pricesMap.get(key)!;
    }
  }

  // Localized name → English key resolution
  for (const v of variants) {
    const englishKey = resolveLocalizedName(v);
    if (englishKey && pricesMap.has(englishKey)) {
      return pricesMap.get(englishKey)!;
    }
  }

  // Word-by-word fallback: try individual words >= 3 chars (longest first)
  const allWords = variants.flatMap(v => v.split(/\s+/));
  const uniqueWords = [...new Set(allWords)].filter(w => w.length >= 3).sort((a, b) => b.length - a.length);
  for (const word of uniqueWords) {
    const englishKey = resolveLocalizedName(word);
    if (englishKey && pricesMap.has(englishKey)) {
      return pricesMap.get(englishKey)!;
    }
  }

  return null;
}

/**
 * Match a shopping item name against the household essentials price table.
 * Uses the same exact → multi-word substring → single-word substring order as
 * findCountryPrice so multi-word keys (e.g. "dish soap") win over generic ones
 * (e.g. "soap").
 */
function findEssentialsPrice(nameNorm: string): { priceUSD: number; per: BaseUnit } | null {
  const nameClean = preprocessProductName(nameNorm);
  const variants = [nameNorm];
  if (nameClean !== nameNorm && nameClean.length > 0) variants.push(nameClean);

  for (const v of variants) {
    if (ESSENTIALS_PRICES[v]) return ESSENTIALS_PRICES[v];
  }

  const multiWord = Object.keys(ESSENTIALS_PRICES)
    .filter(k => k.includes(' '))
    .sort((a, b) => b.length - a.length);
  for (const key of multiWord) {
    for (const v of variants) {
      if (v.includes(key)) return ESSENTIALS_PRICES[key];
    }
  }

  const singleWord = Object.keys(ESSENTIALS_PRICES)
    .filter(k => !k.includes(' '))
    .sort((a, b) => b.length - a.length);
  for (const key of singleWord) {
    for (const v of variants) {
      if (v.includes(key)) return ESSENTIALS_PRICES[key];
    }
  }

  return null;
}

async function loadCategoryFallback(country: string, targetCurrency: string): Promise<number> {
  try {
    const { data } = await supabase
      .from('country_takeout_cost')
      .select('avg_cost_per_kg_food_base')
      .eq('country_code', country)
      .maybeSingle();

    if (data?.avg_cost_per_kg_food_base) {
      const usdMinor = toMinor(Number(data.avg_cost_per_kg_food_base), 'USD');
      return await convertMinor(usdMinor, 'USD', targetCurrency);
    }
  } catch {}
  // Global fallback: $4/kg
  return await convertMinor(toMinor(4, 'USD'), 'USD', targetCurrency);
}

async function queryUserOverride(userId: string, nameNorm: string): Promise<number | null> {
  try {
    const { data } = await supabase
      .from('user_product_overrides')
      .select('price_override')
      .eq('user_id', userId)
      .not('price_override', 'is', null)
      .limit(50);

    if (data) {
      for (const row of data) {
        if (row.price_override != null) {
          return Number(row.price_override);
        }
      }
    }
  } catch {}
  return null;
}

async function queryPriceBook(
  userId: string,
  nameNorm: string,
): Promise<{ priceMinor: number; currency: string } | null> {
  try {
    const { data } = await supabase
      .from('price_book')
      .select('price, unit')
      .eq('user_id', userId)
      .ilike('product_name', `%${nameNorm}%`)
      .order('created_at', { ascending: false })
      .limit(1);

    if (data && data.length > 0) {
      return { priceMinor: toMinor(Number(data[0].price), 'USD'), currency: 'USD' };
    }
  } catch {}
  return null;
}

async function queryCatalog(
  nameNorm: string,
): Promise<{ priceMinor: number; currency: string } | null> {
  try {
    const { data } = await supabase
      .from('product_catalog')
      .select('price, currency')
      .not('price', 'is', null)
      .ilike('name', `%${nameNorm}%`)
      .order('last_scanned_at', { ascending: false })
      .limit(1);

    if (data && data.length > 0 && data[0].price != null) {
      const cur = data[0].currency || 'USD';
      return { priceMinor: toMinor(Number(data[0].price), cur), currency: cur };
    }
  } catch {}
  return null;
}
