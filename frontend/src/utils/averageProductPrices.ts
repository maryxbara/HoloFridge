/**
 * Average Product Prices (USD base) — offline / guest fallback.
 * Authenticated users get prices from the backend API (priceResolverService).
 * This module is kept for offline/guest scenarios.
 *
 * Internally uses money.ts minor-unit helpers for precision.
 */

import { toMinor, fromMinor, roundHalfUp as moneyRound } from './money';

type BaseUnit = 'kg' | 'liter' | 'piece';

interface ProductPrice {
  priceUSD: number;
  per: BaseUnit;
}

const AVERAGE_PRICES: Record<string, ProductPrice> = {
  // Vegetables & Fruits
  tomatoes: { priceUSD: 2.50, per: 'kg' },
  tomato: { priceUSD: 2.50, per: 'kg' },
  potatoes: { priceUSD: 1.20, per: 'kg' },
  potato: { priceUSD: 1.20, per: 'kg' },
  onions: { priceUSD: 1.30, per: 'kg' },
  onion: { priceUSD: 1.30, per: 'kg' },
  carrots: { priceUSD: 1.50, per: 'kg' },
  carrot: { priceUSD: 1.50, per: 'kg' },
  garlic: { priceUSD: 0.50, per: 'piece' },
  broccoli: { priceUSD: 2.50, per: 'kg' },
  spinach: { priceUSD: 3.00, per: 'kg' },
  lettuce: { priceUSD: 1.50, per: 'piece' },
  cucumber: { priceUSD: 0.80, per: 'piece' },
  cucumbers: { priceUSD: 0.80, per: 'piece' },
  peppers: { priceUSD: 3.00, per: 'kg' },
  pepper: { priceUSD: 3.00, per: 'kg' },
  cabbage: { priceUSD: 1.00, per: 'piece' },
  mushrooms: { priceUSD: 4.00, per: 'kg' },
  mushroom: { priceUSD: 4.00, per: 'kg' },
  zucchini: { priceUSD: 2.00, per: 'kg' },
  eggplant: { priceUSD: 2.50, per: 'kg' },
  celery: { priceUSD: 1.50, per: 'piece' },
  corn: { priceUSD: 0.60, per: 'piece' },
  peas: { priceUSD: 2.50, per: 'kg' },
  beans: { priceUSD: 2.00, per: 'kg' },
  avocado: { priceUSD: 1.50, per: 'piece' },
  apples: { priceUSD: 2.50, per: 'kg' },
  apple: { priceUSD: 2.50, per: 'kg' },
  bananas: { priceUSD: 1.20, per: 'kg' },
  banana: { priceUSD: 1.20, per: 'kg' },
  oranges: { priceUSD: 2.50, per: 'kg' },
  orange: { priceUSD: 2.50, per: 'kg' },
  lemon: { priceUSD: 0.50, per: 'piece' },
  lemons: { priceUSD: 0.50, per: 'piece' },
  lime: { priceUSD: 0.40, per: 'piece' },
  grapes: { priceUSD: 3.50, per: 'kg' },
  strawberries: { priceUSD: 5.00, per: 'kg' },
  strawberry: { priceUSD: 5.00, per: 'kg' },
  blueberries: { priceUSD: 8.00, per: 'kg' },
  raspberries: { priceUSD: 9.00, per: 'kg' },
  watermelon: { priceUSD: 4.00, per: 'piece' },
  melon: { priceUSD: 3.00, per: 'piece' },
  pineapple: { priceUSD: 2.50, per: 'piece' },
  mango: { priceUSD: 1.50, per: 'piece' },
  peach: { priceUSD: 3.00, per: 'kg' },
  peaches: { priceUSD: 3.00, per: 'kg' },
  pear: { priceUSD: 2.50, per: 'kg' },
  pears: { priceUSD: 2.50, per: 'kg' },
  plum: { priceUSD: 3.00, per: 'kg' },
  plums: { priceUSD: 3.00, per: 'kg' },
  cherries: { priceUSD: 6.00, per: 'kg' },
  kiwi: { priceUSD: 0.50, per: 'piece' },
  ginger: { priceUSD: 5.00, per: 'kg' },
  beet: { priceUSD: 1.80, per: 'kg' },
  beets: { priceUSD: 1.80, per: 'kg' },
  radish: { priceUSD: 1.50, per: 'kg' },

  // Dairy & Eggs
  milk: { priceUSD: 1.50, per: 'liter' },
  eggs: { priceUSD: 0.30, per: 'piece' },
  egg: { priceUSD: 0.30, per: 'piece' },
  cheese: { priceUSD: 8.00, per: 'kg' },
  butter: { priceUSD: 4.00, per: 'kg' },
  yogurt: { priceUSD: 1.20, per: 'piece' },
  yoghurt: { priceUSD: 1.20, per: 'piece' },
  cream: { priceUSD: 2.50, per: 'liter' },
  'sour cream': { priceUSD: 1.50, per: 'piece' },
  'cottage cheese': { priceUSD: 2.50, per: 'piece' },
  kefir: { priceUSD: 1.80, per: 'liter' },
  'cream cheese': { priceUSD: 2.50, per: 'piece' },
  mozzarella: { priceUSD: 4.00, per: 'piece' },
  parmesan: { priceUSD: 12.00, per: 'kg' },

  // Meat & Fish & Protein
  chicken: { priceUSD: 6.00, per: 'kg' },
  'chicken breast': { priceUSD: 8.00, per: 'kg' },
  'chicken thighs': { priceUSD: 5.50, per: 'kg' },
  beef: { priceUSD: 12.00, per: 'kg' },
  pork: { priceUSD: 7.00, per: 'kg' },
  fish: { priceUSD: 10.00, per: 'kg' },
  salmon: { priceUSD: 15.00, per: 'kg' },
  tuna: { priceUSD: 2.00, per: 'piece' },
  shrimp: { priceUSD: 14.00, per: 'kg' },
  turkey: { priceUSD: 7.00, per: 'kg' },
  sausage: { priceUSD: 5.00, per: 'kg' },
  sausages: { priceUSD: 5.00, per: 'kg' },
  bacon: { priceUSD: 8.00, per: 'kg' },
  ham: { priceUSD: 7.00, per: 'kg' },
  tofu: { priceUSD: 2.50, per: 'piece' },
  'ground beef': { priceUSD: 9.00, per: 'kg' },
  'minced meat': { priceUSD: 8.00, per: 'kg' },

  // Grains & Bakery
  bread: { priceUSD: 2.50, per: 'piece' },
  rice: { priceUSD: 2.00, per: 'kg' },
  pasta: { priceUSD: 1.50, per: 'kg' },
  noodles: { priceUSD: 1.80, per: 'piece' },
  oats: { priceUSD: 2.50, per: 'kg' },
  cereal: { priceUSD: 3.50, per: 'piece' },
  flour: { priceUSD: 1.20, per: 'kg' },
  tortillas: { priceUSD: 2.50, per: 'piece' },
  crackers: { priceUSD: 2.50, per: 'piece' },
  bagels: { priceUSD: 3.00, per: 'piece' },

  // Oils, Sauces & Condiments
  oil: { priceUSD: 4.00, per: 'liter' },
  'olive oil': { priceUSD: 7.00, per: 'liter' },
  'sunflower oil': { priceUSD: 3.00, per: 'liter' },
  vinegar: { priceUSD: 2.50, per: 'liter' },
  'soy sauce': { priceUSD: 2.50, per: 'piece' },
  ketchup: { priceUSD: 2.00, per: 'piece' },
  mustard: { priceUSD: 1.80, per: 'piece' },
  mayonnaise: { priceUSD: 2.50, per: 'piece' },
  'tomato sauce': { priceUSD: 1.80, per: 'piece' },
  'tomato paste': { priceUSD: 1.20, per: 'piece' },

  // Spices & Seasonings
  salt: { priceUSD: 1.00, per: 'kg' },
  sugar: { priceUSD: 1.50, per: 'kg' },
  'black pepper': { priceUSD: 3.00, per: 'piece' },
  cinnamon: { priceUSD: 3.00, per: 'piece' },
  paprika: { priceUSD: 2.50, per: 'piece' },
  cumin: { priceUSD: 3.00, per: 'piece' },
  oregano: { priceUSD: 2.00, per: 'piece' },
  basil: { priceUSD: 2.00, per: 'piece' },
  parsley: { priceUSD: 1.00, per: 'piece' },
  dill: { priceUSD: 1.00, per: 'piece' },
  bay: { priceUSD: 2.00, per: 'piece' },

  // Canned & Jarred
  'canned beans': { priceUSD: 1.20, per: 'piece' },
  'canned tomatoes': { priceUSD: 1.50, per: 'piece' },
  'canned corn': { priceUSD: 1.20, per: 'piece' },
  'canned tuna': { priceUSD: 2.00, per: 'piece' },
  'canned peas': { priceUSD: 1.00, per: 'piece' },
  olives: { priceUSD: 2.50, per: 'piece' },
  pickles: { priceUSD: 2.00, per: 'piece' },
  jam: { priceUSD: 3.00, per: 'piece' },

  // Drinks
  water: { priceUSD: 0.80, per: 'liter' },
  juice: { priceUSD: 2.50, per: 'liter' },
  soda: { priceUSD: 1.50, per: 'liter' },
  coffee: { priceUSD: 6.00, per: 'kg' },
  tea: { priceUSD: 3.00, per: 'piece' },
  beer: { priceUSD: 1.50, per: 'piece' },
  wine: { priceUSD: 8.00, per: 'piece' },

  // Baking
  'baking powder': { priceUSD: 1.50, per: 'piece' },
  'baking soda': { priceUSD: 1.00, per: 'piece' },
  yeast: { priceUSD: 1.00, per: 'piece' },
  'vanilla extract': { priceUSD: 3.00, per: 'piece' },
  'cocoa powder': { priceUSD: 3.50, per: 'piece' },

  // Additional Vegetables
  cauliflower: { priceUSD: 2.50, per: 'kg' },
  'brussels sprouts': { priceUSD: 3.50, per: 'kg' },
  kale: { priceUSD: 3.00, per: 'kg' },
  'sweet potato': { priceUSD: 2.00, per: 'kg' },
  asparagus: { priceUSD: 5.00, per: 'kg' },
  artichoke: { priceUSD: 2.00, per: 'piece' },
  leek: { priceUSD: 1.50, per: 'piece' },
  fennel: { priceUSD: 2.00, per: 'piece' },

  // Spices & Herbs (generic)
  spices: { priceUSD: 3.00, per: 'piece' },
  herbs: { priceUSD: 1.50, per: 'piece' },
  seasoning: { priceUSD: 3.00, per: 'piece' },
  'curry powder': { priceUSD: 3.00, per: 'piece' },
  turmeric: { priceUSD: 3.00, per: 'piece' },
  thyme: { priceUSD: 2.00, per: 'piece' },
  rosemary: { priceUSD: 2.00, per: 'piece' },

  // Cheese varieties
  paneer: { priceUSD: 8.00, per: 'kg' },
  feta: { priceUSD: 6.00, per: 'kg' },
  gouda: { priceUSD: 8.00, per: 'kg' },
  brie: { priceUSD: 10.00, per: 'kg' },
  ricotta: { priceUSD: 4.00, per: 'piece' },

  // Snacks & Sweets
  chocolate: { priceUSD: 2.50, per: 'piece' },
  chips: { priceUSD: 3.00, per: 'piece' },
  cookies: { priceUSD: 3.00, per: 'piece' },
  nuts: { priceUSD: 10.00, per: 'kg' },
  almonds: { priceUSD: 12.00, per: 'kg' },
  peanuts: { priceUSD: 6.00, per: 'kg' },
  walnuts: { priceUSD: 12.00, per: 'kg' },
  honey: { priceUSD: 8.00, per: 'kg' },
  candy: { priceUSD: 3.00, per: 'piece' },
  'ice cream': { priceUSD: 4.00, per: 'piece' },

  // Legumes
  lentils: { priceUSD: 2.50, per: 'kg' },
  chickpeas: { priceUSD: 2.00, per: 'kg' },

  // Household essentials (non-food: personal care & cleaning supplies).
  // Without dedicated pricing these fall through to the $2/piece default, which
  // multiplies by raw ml/g quantities (e.g. "250 ml shampoo" → $500). Prices are
  // USD base, set on the higher end of typical retail ranges (better to
  // overestimate than underestimate), then currency-converted by the caller.
  // Kept in sync with ESSENTIALS_PRICES in backend priceResolverService.ts.
  shampoo: { priceUSD: 16.00, per: 'liter' },
  conditioner: { priceUSD: 16.00, per: 'liter' },
  'hair conditioner': { priceUSD: 16.00, per: 'liter' },
  'shower gel': { priceUSD: 12.00, per: 'liter' },
  'body wash': { priceUSD: 12.00, per: 'liter' },
  'hand soap': { priceUSD: 10.00, per: 'liter' },
  'liquid soap': { priceUSD: 10.00, per: 'liter' },
  soap: { priceUSD: 2.50, per: 'piece' },
  'bar soap': { priceUSD: 2.50, per: 'piece' },
  toothpaste: { priceUSD: 4.00, per: 'piece' },
  toothbrush: { priceUSD: 3.50, per: 'piece' },
  deodorant: { priceUSD: 6.00, per: 'piece' },
  razors: { priceUSD: 9.00, per: 'piece' },
  razor: { priceUSD: 9.00, per: 'piece' },
  'cotton pads': { priceUSD: 3.50, per: 'piece' },
  'cotton wool': { priceUSD: 3.50, per: 'piece' },
  'sanitary pads': { priceUSD: 7.00, per: 'piece' },
  tampons: { priceUSD: 7.00, per: 'piece' },
  diapers: { priceUSD: 14.00, per: 'piece' },
  nappies: { priceUSD: 14.00, per: 'piece' },
  pampers: { priceUSD: 14.00, per: 'piece' },
  'baby wipes': { priceUSD: 4.50, per: 'piece' },
  'wet wipes': { priceUSD: 4.50, per: 'piece' },
  wipes: { priceUSD: 4.50, per: 'piece' },
  'dish soap': { priceUSD: 8.00, per: 'liter' },
  'dishwashing liquid': { priceUSD: 8.00, per: 'liter' },
  'washing up liquid': { priceUSD: 8.00, per: 'liter' },
  'laundry detergent': { priceUSD: 10.00, per: 'liter' },
  'laundry liquid': { priceUSD: 10.00, per: 'liter' },
  'washing powder': { priceUSD: 10.00, per: 'liter' },
  detergent: { priceUSD: 10.00, per: 'liter' },
  'fabric softener': { priceUSD: 6.00, per: 'liter' },
  'fabric conditioner': { priceUSD: 6.00, per: 'liter' },
  'all-purpose cleaner': { priceUSD: 6.00, per: 'liter' },
  'all purpose cleaner': { priceUSD: 6.00, per: 'liter' },
  'surface cleaner': { priceUSD: 6.00, per: 'liter' },
  'cleaning spray': { priceUSD: 6.00, per: 'liter' },
  bleach: { priceUSD: 3.50, per: 'liter' },
  'dishwasher tablets': { priceUSD: 12.00, per: 'piece' },
  'dishwasher pods': { priceUSD: 12.00, per: 'piece' },
  'dishwasher tabs': { priceUSD: 12.00, per: 'piece' },
  sponges: { priceUSD: 3.00, per: 'piece' },
  sponge: { priceUSD: 3.00, per: 'piece' },
  scourer: { priceUSD: 3.00, per: 'piece' },
  'toilet paper': { priceUSD: 9.00, per: 'piece' },
  'toilet roll': { priceUSD: 9.00, per: 'piece' },
  'paper towels': { priceUSD: 7.00, per: 'piece' },
  'kitchen roll': { priceUSD: 7.00, per: 'piece' },
  napkins: { priceUSD: 3.50, per: 'piece' },
  serviettes: { priceUSD: 3.50, per: 'piece' },
  tissues: { priceUSD: 3.00, per: 'piece' },
  'trash bags': { priceUSD: 7.00, per: 'piece' },
  'garbage bags': { priceUSD: 7.00, per: 'piece' },
  'bin bags': { priceUSD: 7.00, per: 'piece' },
  'aluminum foil': { priceUSD: 4.50, per: 'piece' },
  'aluminium foil': { priceUSD: 4.50, per: 'piece' },
  'tin foil': { priceUSD: 4.50, per: 'piece' },
  'cling film': { priceUSD: 4.00, per: 'piece' },
  'plastic wrap': { priceUSD: 4.00, per: 'piece' },
  'baking paper': { priceUSD: 4.00, per: 'piece' },
  'parchment paper': { priceUSD: 4.00, per: 'piece' },
  'ziplock bags': { priceUSD: 5.00, per: 'piece' },
  'freezer bags': { priceUSD: 5.00, per: 'piece' },
  batteries: { priceUSD: 9.00, per: 'piece' },
  battery: { priceUSD: 9.00, per: 'piece' },
  'light bulbs': { priceUSD: 6.00, per: 'piece' },
  'light bulb': { priceUSD: 6.00, per: 'piece' },
  'air freshener': { priceUSD: 5.00, per: 'piece' },
};

const DEFAULT_PRICE_PER_PIECE_USD = 2.00;

/**
 * Country grocery/goods price level relative to the US (US = 1.0).
 * Product prices differ by country, so the USD base estimate is scaled to the
 * user's country before currency conversion. Values sit on the HIGH end of
 * real-world ranges and unknown countries default to US level, so estimates are
 * never too low. Kept in sync with COUNTRY_PRICE_MULTIPLIER in the backend
 * priceResolverService.ts.
 */
export const COUNTRY_PRICE_MULTIPLIER: Record<string, number> = {
  US: 1.0, GB: 1.0, FR: 1.0, DE: 1.0, IT: 1.0, ES: 1.0,
  LT: 0.95, PL: 0.9, RO: 0.9, UA: 0.85, RU: 0.85,
};
export const DEFAULT_COUNTRY_MULTIPLIER = 1.0;

/**
 * Upward safety margin so users see a high estimate rather than a low one and
 * never underestimate their shopping cost. Kept in sync with the backend
 * PRICE_SAFETY_MARGIN.
 */
export const PRICE_SAFETY_MARGIN = 2.0;

export function getCountryPriceMultiplier(countryCode?: string): number {
  if (!countryCode) return DEFAULT_COUNTRY_MULTIPLIER;
  return COUNTRY_PRICE_MULTIPLIER[countryCode.toUpperCase()] ?? DEFAULT_COUNTRY_MULTIPLIER;
}

/**
 * Normalize any localized / variant unit string to a canonical English key.
 * Covers Ukrainian, Russian, German, French, Spanish, Italian, Polish,
 * Lithuanian, Romanian variants the app may store or display.
 */
const UNIT_ALIASES: Record<string, string> = {
  // weight – metric
  'kg': 'kg', 'кг': 'kg',
  'g': 'g', 'г': 'g', 'гр': 'g', 'грам': 'g',
  // weight – imperial
  'lb': 'lb', 'lbs': 'lb', 'фунт': 'lb', 'фунти': 'lb', 'фунтов': 'lb', 'фунтів': 'lb',
  'oz': 'oz', 'ounce': 'oz', 'ounces': 'oz',
  'унц': 'oz', 'унція': 'oz', 'унції': 'oz', 'унция': 'oz', 'унции': 'oz', 'унцій': 'oz',
  // volume – metric
  'l': 'l', 'л': 'l', 'літр': 'l', 'літри': 'l', 'литр': 'l', 'литры': 'l',
  'ml': 'ml', 'мл': 'ml',
  // volume – imperial
  'fl oz': 'fl oz', 'floz': 'fl oz',
  // cups / spoons
  'cup': 'cup', 'cups': 'cup',
  'чашка': 'cup', 'чашки': 'cup', 'чашок': 'cup',
  'tbsp': 'tbsp', 'ст.л': 'tbsp', 'ст.л.': 'tbsp', 'ст л': 'tbsp',
  'tsp': 'tsp', 'ч.л': 'tsp', 'ч.л.': 'tsp', 'ч л': 'tsp',
  // pieces / count
  'pcs': 'pcs', 'pc': 'pcs', 'piece': 'pcs', 'pieces': 'pcs',
  'шт': 'pcs', 'шт.': 'pcs', 'штук': 'pcs', 'штуки': 'pcs', 'штука': 'pcs',
  'vnt': 'pcs', 'vnt.': 'pcs', 'szt': 'pcs', 'szt.': 'pcs', 'buc': 'pcs', 'buc.': 'pcs',
  'stk': 'pcs', 'stk.': 'pcs', 'stück': 'pcs', 'pz': 'pcs', 'pzs': 'pcs',
  // descriptive units → treat as pieces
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
  const key = raw.toLowerCase().trim();
  return UNIT_ALIASES[key] || key;
}

/**
 * Convert the item's quantity+unit into the product's base unit amount.
 */
function convertToBaseUnit(quantity: number, unit: string, baseUnit: BaseUnit): number {
  const q = Math.max(quantity, 0);
  if (q === 0) return 0;

  const u = normalizeUnit(unit);

  if (baseUnit === 'kg') {
    switch (u) {
      case 'kg':       return q;
      case 'g':        return q / 1000;
      case 'lb':       return q * 0.4536;
      case 'oz':       return q * 0.02835;
      case 'pcs':      return q * 0.2;
      case 'cup':      return q * 0.15;
      case 'tbsp':     return q * 0.015;
      case 'tsp':      return q * 0.005;
      default:         return q * 0.2; // unknown → treat as pieces
    }
  }

  if (baseUnit === 'liter') {
    switch (u) {
      case 'l':        return q;
      case 'ml':       return q / 1000;
      case 'fl oz':    return q * 0.02957;
      case 'cup':      return q * 0.2366;
      case 'tbsp':     return q * 0.01479;
      case 'tsp':      return q * 0.00493;
      case 'pcs':      return q * 0.5;
      case 'g':        return q / 1000;
      case 'kg':       return q;
      default:         return q * 0.5; // unknown → treat as pieces (~0.5L each)
    }
  }

  // baseUnit === 'piece'
  switch (u) {
    case 'kg':       return q * 5;
    case 'g':        return q / 200;
    case 'lb':       return q * 2.2;
    case 'oz':       return q / 90; // ~90g per piece avg
    case 'l':        return q * 2;
    case 'ml':       return q / 500;
    default:         return q;
  }
}

function preprocessProductName(name: string): string {
  let n = name;
  n = n.replace(/\s*\([^)]*\)/g, '');
  n = n.replace(/\s*\[[^\]]*\]/g, '');
  const commaIdx = n.indexOf(',');
  if (commaIdx > 0) n = n.substring(0, commaIdx);
  n = n.replace(/\s*\d+\s*[xхXХ×]\s*[\d.,]+\s*\S*/g, '');
  n = n.replace(/^\d+\s*[xхXХ×]\s*/g, '');
  n = n.replace(/\s+\d+[\s.,]*\d*\s*(кг|г|гр|грам|мл|л|шт|штук|штуки|штука|pcs|pc|pieces?|kg|g|ml|l|oz|lb|lbs|vnt|szt|buc|stk|stück|pz|pzs)\.?\s*$/gi, '');
  n = n.replace(/\s+/g, ' ').trim();
  return n;
}

const LOCALIZED_NAME_MAP = new Map<string, string>([
  // Ukrainian
  ['цвітна капуст', 'cauliflower'], ['цвітної капуст', 'cauliflower'], ['суцвіття', 'cauliflower'],
  ['брюссельська капуст', 'brussels sprouts'],
  ['помідор', 'tomatoes'], ['томат', 'tomatoes'], ['картопл', 'potatoes'], ['цибул', 'onions'],
  ['морков', 'carrots'], ['часник', 'garlic'], ['броколі', 'broccoli'], ['шпинат', 'spinach'],
  ['салат', 'lettuce'], ['огірок', 'cucumber'], ['огірк', 'cucumber'], ['перець', 'peppers'],
  ['капуст', 'cabbage'], ['авокадо', 'avocado'], ['яблук', 'apples'], ['банан', 'bananas'],
  ['апельсин', 'oranges'], ['лимон', 'lemon'], ['виноград', 'grapes'], ['полуниц', 'strawberries'],
  ['молок', 'milk'], ['яйц', 'eggs'], ['яєц', 'eggs'], ['сир', 'cheese'], ['масл', 'butter'],
  ['йогурт', 'yogurt'], ['вершк', 'cream'], ['сметан', 'sour cream'], ['кефір', 'kefir'],
  ['курк', 'chicken'], ['куряч', 'chicken'], ['яловичин', 'beef'], ['свинин', 'pork'],
  ['риб', 'fish'], ['лосос', 'salmon'], ['ковбас', 'sausage'], ['бекон', 'bacon'],
  ['хліб', 'bread'], ['рис', 'rice'], ['макарон', 'pasta'], ['паста', 'pasta'],
  ['борошн', 'flour'], ['олі', 'oil'], ['оливков', 'olive oil'], ['оцет', 'vinegar'],
  ['кетчуп', 'ketchup'], ['гірчиц', 'mustard'], ['майонез', 'mayonnaise'],
  ['сіль', 'salt'], ['цукор', 'sugar'], ['сік', 'juice'], ['чай', 'tea'],
  ['шоколад', 'chocolate'], ['горіх', 'nuts'], ['мед', 'honey'],
  ['сочевиц', 'lentils'], ['нут', 'chickpeas'], ['петрушк', 'parsley'], ['кріп', 'dill'],
  ['тофу', 'tofu'], ['кав', 'coffee'], ['вод', 'water'],
  ['кабачок', 'zucchini'], ['кабачк', 'zucchini'], ['баклажан', 'eggplant'],
  ['кукурудз', 'corn'], ['горох', 'peas'], ['квасол', 'beans'],
  ['спеції', 'spices'], ['приправ', 'spices'], ['панір', 'cheese'],
  ['селер', 'celery'], ['батат', 'sweet potato'], ['спарж', 'asparagus'],
  // Russian
  ['цветная капуст', 'cauliflower'], ['цветной капуст', 'cauliflower'],
  ['помидор', 'tomatoes'], ['картофел', 'potatoes'], ['картошк', 'potatoes'],
  ['лук', 'onions'], ['чеснок', 'garlic'], ['капуста', 'cabbage'],
  ['грибы', 'mushrooms'], ['гриб', 'mushrooms'], ['яблок', 'apples'],
  ['молоко', 'milk'], ['яйца', 'eggs'], ['сыр', 'cheese'], ['масло', 'butter'],
  ['курица', 'chicken'], ['куриц', 'chicken'], ['говядин', 'beef'],
  ['рыб', 'fish'], ['хлеб', 'bread'], ['мука', 'flour'],
  ['соль', 'salt'], ['сахар', 'sugar'], ['кофе', 'coffee'],
  ['специи', 'spices'], ['специ', 'spices'], ['панир', 'cheese'],
  // Lithuanian
  ['žiedinis kopūst', 'cauliflower'],
  ['pomidor', 'tomatoes'], ['bulv', 'potatoes'], ['svogūn', 'onions'],
  ['morkos', 'carrots'], ['česnak', 'garlic'], ['pien', 'milk'],
  ['kiaušin', 'eggs'], ['sūr', 'cheese'], ['sviest', 'butter'],
  ['višt', 'chicken'], ['žuv', 'fish'], ['duon', 'bread'],
  ['ryž', 'rice'], ['drusk', 'salt'], ['cukr', 'sugar'],
  ['kav', 'coffee'], ['arbat', 'tea'], ['prieskon', 'spices'],
  // Polish
  ['kalafior', 'cauliflower'],
  ['ziemniak', 'potatoes'], ['cebul', 'onions'], ['marchew', 'carrots'],
  ['czosnek', 'garlic'], ['mleko', 'milk'], ['jajk', 'eggs'],
  ['masło', 'butter'], ['kurczak', 'chicken'], ['chleb', 'bread'],
  ['mąka', 'flour'], ['sól', 'salt'], ['cukier', 'sugar'],
  ['kawa', 'coffee'], ['herbat', 'tea'], ['przypraw', 'spices'],
  // German
  ['blumenkohl', 'cauliflower'],
  ['kartoffel', 'potatoes'], ['zwiebel', 'onions'], ['knoblauch', 'garlic'],
  ['milch', 'milk'], ['eier', 'eggs'], ['käse', 'cheese'], ['butter', 'butter'],
  ['hähnchen', 'chicken'], ['brot', 'bread'], ['mehl', 'flour'],
  ['salz', 'salt'], ['zucker', 'sugar'], ['kaffee', 'coffee'], ['tee', 'tea'],
  ['gewürz', 'spices'],
  // French
  ['chou-fleur', 'cauliflower'], ['choufleur', 'cauliflower'],
  ['pomme de terre', 'potatoes'], ['oignon', 'onions'], ['ail', 'garlic'],
  ['lait', 'milk'], ['oeuf', 'eggs'], ['œuf', 'eggs'], ['fromage', 'cheese'],
  ['beurre', 'butter'], ['poulet', 'chicken'], ['pain', 'bread'],
  ['farine', 'flour'], ['sel', 'salt'], ['sucre', 'sugar'],
  ['café', 'coffee'], ['thé', 'tea'], ['épice', 'spices'],
  // Spanish
  ['coliflor', 'cauliflower'],
  ['patata', 'potatoes'], ['papa', 'potatoes'], ['cebolla', 'onions'],
  ['ajo', 'garlic'], ['leche', 'milk'], ['huevo', 'eggs'],
  ['queso', 'cheese'], ['pollo', 'chicken'], ['pan', 'bread'],
  ['harina', 'flour'], ['sal', 'salt'], ['azúcar', 'sugar'],
  ['especia', 'spices'],
  // Italian
  ['cavolfiore', 'cauliflower'],
  ['cipoll', 'onions'], ['aglio', 'garlic'], ['latte', 'milk'],
  ['uova', 'eggs'], ['formaggio', 'cheese'], ['burro', 'butter'],
  ['pane', 'bread'], ['farina', 'flour'], ['sale', 'salt'],
  ['zucchero', 'sugar'], ['caffè', 'coffee'], ['spezie', 'spices'],
  // English aliases
  ['cauliflower', 'cauliflower'], ['paneer', 'cheese'], ['panir', 'cheese'],
  ['spice', 'spices'], ['seasoning', 'spices'],
  ['chicken breast', 'chicken breast'], ['chicken thigh', 'chicken thighs'],
  ['ground beef', 'ground beef'], ['minced meat', 'minced meat'],
  ['bell pepper', 'peppers'], ['spring onion', 'onions'], ['green onion', 'onions'],
  ['cherry tomato', 'tomatoes'], ['baby spinach', 'spinach'],
  ['greek yogurt', 'yogurt'], ['olive oil', 'olive oil'],
  ['soy sauce', 'soy sauce'], ['tomato paste', 'tomato paste'],
]);

function resolveLocalizedName(nameNorm: string): string | null {
  const keys = [...LOCALIZED_NAME_MAP.keys()];
  const multiWord = keys.filter(k => k.includes(' ')).sort((a, b) => b.length - a.length);
  for (const fragment of multiWord) {
    if (nameNorm.includes(fragment)) return LOCALIZED_NAME_MAP.get(fragment)!;
  }
  const singleWord = keys.filter(k => !k.includes(' ')).sort((a, b) => b.length - a.length);
  for (const fragment of singleWord) {
    if (nameNorm.includes(fragment)) return LOCALIZED_NAME_MAP.get(fragment)!;
  }
  return null;
}

function findProductPrice(name: string): ProductPrice | null {
  const normalized = name.toLowerCase().trim();
  const cleaned = preprocessProductName(normalized);
  const variants = [normalized];
  if (cleaned !== normalized && cleaned.length > 0) variants.push(cleaned);

  // Exact match
  for (const v of variants) {
    if (AVERAGE_PRICES[v]) return AVERAGE_PRICES[v];
  }

  // Multi-word match (longest first)
  const multiWordKeys = Object.keys(AVERAGE_PRICES)
    .filter(k => k.includes(' '))
    .sort((a, b) => b.length - a.length);
  for (const key of multiWordKeys) {
    for (const v of variants) {
      if (v.includes(key)) return AVERAGE_PRICES[key];
    }
  }

  // Single-word substring match
  const singleWordKeys = Object.keys(AVERAGE_PRICES).filter(k => !k.includes(' '));
  for (const key of singleWordKeys) {
    for (const v of variants) {
      if (v.includes(key)) return AVERAGE_PRICES[key];
    }
  }

  // Localized name resolution
  for (const v of variants) {
    const englishKey = resolveLocalizedName(v);
    if (englishKey && AVERAGE_PRICES[englishKey]) return AVERAGE_PRICES[englishKey];
  }

  // Word-by-word fallback
  const allWords = variants.flatMap(v => v.split(/\s+/));
  const uniqueWords = [...new Set(allWords)].filter(w => w.length >= 3).sort((a, b) => b.length - a.length);
  for (const word of uniqueWords) {
    const englishKey = resolveLocalizedName(word);
    if (englishKey && AVERAGE_PRICES[englishKey]) return AVERAGE_PRICES[englishKey];
  }

  return null;
}

/**
 * Estimate the price of a shopping list item in USD.
 * Uses minor-unit arithmetic internally for precision.
 */
export function estimateItemPriceUSD(name: string, quantity: number, unit: string): number {
  const product = findProductPrice(name);

  if (!product) {
    const minorResult = moneyRound(toMinor(DEFAULT_PRICE_PER_PIECE_USD, 'USD') * Math.max(quantity, 1));
    return fromMinor(minorResult, 'USD');
  }

  const baseAmount = convertToBaseUnit(quantity, unit, product.per);
  const priceMinor = toMinor(product.priceUSD, 'USD');
  const lineMinor = moneyRound(priceMinor * Math.max(baseAmount, 0));
  return fromMinor(lineMinor, 'USD');
}

/**
 * Estimate total price of a shopping list in USD.
 */
export function estimateTotalPriceUSD(items: Array<{ name: string; quantity: number; unit: string }>): number {
  const totalMinor = items.reduce((sum, item) => {
    const product = findProductPrice(item.name);
    if (!product) {
      return sum + moneyRound(toMinor(DEFAULT_PRICE_PER_PIECE_USD, 'USD') * Math.max(item.quantity, 1));
    }
    const baseAmount = convertToBaseUnit(item.quantity, item.unit, product.per);
    return sum + moneyRound(toMinor(product.priceUSD, 'USD') * Math.max(baseAmount, 0));
  }, 0);
  return fromMinor(totalMinor, 'USD');
}

/**
 * Scale a USD base price to the user's country and bias it upward.
 *
 * Every price the app shows starts from a USD base, so this is the one place
 * that turns that base into a country-specific, deliberately-high figure. Use it
 * for recipe cost as well as shopping estimates, then convert to the user's
 * currency (e.g. via currencyConversion.convertPrice) — a currency conversion on
 * its own only restates the US price in local money, it does not make it a local
 * price.
 */
export function countryAdjustedPriceUSD(baseUSD: number, countryCode?: string): number {
  if (!Number.isFinite(baseUSD) || baseUSD <= 0) return 0;
  return baseUSD * getCountryPriceMultiplier(countryCode) * PRICE_SAFETY_MARGIN;
}

/**
 * Estimate the total price of a shopping list as a country-adjusted USD value.
 * Convert to the user's currency afterwards.
 */
export function estimateTotalPriceUSDForCountry(
  items: Array<{ name: string; quantity: number; unit: string }>,
  countryCode?: string,
): number {
  return countryAdjustedPriceUSD(estimateTotalPriceUSD(items), countryCode);
}
