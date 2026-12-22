/**
 * Unit Normalization Service for HOLO Scan
 * 
 * Converts any unit to UI-compatible units based on user's unit system preference:
 * - Metric: pcs | kg | ml | L
 * - Imperial: pcs | lb | oz | fl oz | gal
 */

export type MetricUnit = 'pcs' | 'kg' | 'ml' | 'L';
export type ImperialUnit = 'pcs' | 'lb' | 'oz' | 'fl oz' | 'gal';
export type UiUnit = MetricUnit | ImperialUnit;
export type UnitSystem = 'metric' | 'imperial';

/**
 * Round a number to specified decimal places
 */
function round(value: number, decimals: number): number {
  const p = Math.pow(10, decimals);
  return Math.round(value * p) / p;
}

/**
 * Normalize any unit to UI-compatible units based on unit system
 * 
 * Metric key conversions:
 * - grams → kg (divide by 1000)
 * - liters → L
 * - milliliters → ml
 * - anything else → pcs
 * 
 * Imperial key conversions:
 * - grams/kg → lb or oz
 * - liters/ml → fl oz or gal
 * - anything else → pcs
 */
export function normalizeToUiUnit(
  input: { value: number; unit: string },
  unitSystem: UnitSystem = 'metric'
): { value: number; unit: UiUnit } {
  const u = input.unit.toLowerCase().trim();
  
  // First, convert to a standard intermediate value (metric base)
  let valueInMetric: number;
  let metricType: 'weight' | 'volume' | 'count';
  
  // Gram variants
  if (u === 'g' || u === 'gram' || u === 'grams' || u === 'gr' || u === 'гр' || u === 'грам') {
    valueInMetric = input.value; // grams
    metricType = 'weight';
  }
  // Kilogram variants
  else if (u === 'kg' || u === 'kilogram' || u === 'kilograms' || u === 'кг' || u === 'кілограм') {
    valueInMetric = input.value * 1000; // convert to grams
    metricType = 'weight';
  }
  // Ounces (weight)
  else if (u === 'oz' || u === 'ounce' || u === 'ounces') {
    valueInMetric = input.value * 28.3495; // convert oz to grams
    metricType = 'weight';
  }
  // Pounds
  else if (u === 'lb' || u === 'lbs' || u === 'pound' || u === 'pounds') {
    valueInMetric = input.value * 453.592; // convert lb to grams
    metricType = 'weight';
  }
  // Liter variants
  else if (u === 'l' || u === 'lt' || u === 'liter' || u === 'liters' || u === 'litre' || u === 'litres' || u === 'л' || u === 'літр') {
    valueInMetric = input.value * 1000; // convert to ml
    metricType = 'volume';
  }
  // Milliliter variants
  else if (u === 'ml' || u === 'milliliter' || u === 'milliliters' || u === 'millilitre' || u === 'мл' || u === 'мілілітр') {
    valueInMetric = input.value; // ml
    metricType = 'volume';
  }
  // Fluid ounces
  else if (u === 'fl oz' || u === 'fl. oz' || u === 'fluid oz' || u === 'fluid ounce' || u === 'fluid ounces' || u === 'floz') {
    valueInMetric = input.value * 29.5735; // convert fl oz to ml
    metricType = 'volume';
  }
  // Gallons
  else if (u === 'gal' || u === 'gallon' || u === 'gallons') {
    valueInMetric = input.value * 3785.41; // convert gallon to ml
    metricType = 'volume';
  }
  // Cups
  else if (u === 'cup' || u === 'cups') {
    valueInMetric = input.value * 236.588; // convert cups to ml
    metricType = 'volume';
  }
  // Pieces/count variants
  else if (u === 'pcs' || u === 'pc' || u === 'piece' || u === 'pieces' || u === 'шт' || u === 'штук' || u === 'stk' || u === 'stück') {
    return { value: Math.max(1, Math.round(input.value)), unit: 'pcs' };
  }
  // Default: treat as pieces
  else {
    return { value: Math.max(1, Math.round(input.value)), unit: 'pcs' };
  }
  
  // Now convert from metric base to the target unit system
  if (unitSystem === 'imperial') {
    return convertToImperial(valueInMetric, metricType);
  } else {
    return convertToMetric(valueInMetric, metricType);
  }
}

/**
 * Convert metric base value to metric display units
 */
function convertToMetric(value: number, type: 'weight' | 'volume' | 'count'): { value: number; unit: MetricUnit } {
  if (type === 'weight') {
    // value is in grams
    if (value >= 1000) {
      return { value: round(value / 1000, 3), unit: 'kg' };
    }
    // For small weights, still use kg but with decimals
    return { value: round(value / 1000, 3), unit: 'kg' };
  }
  
  if (type === 'volume') {
    // value is in ml
    if (value >= 1000) {
      return { value: round(value / 1000, 3), unit: 'L' };
    }
    return { value: Math.round(value), unit: 'ml' };
  }
  
  return { value: Math.max(1, Math.round(value)), unit: 'pcs' };
}

/**
 * Convert metric base value to imperial display units
 */
function convertToImperial(value: number, type: 'weight' | 'volume' | 'count'): { value: number; unit: ImperialUnit } {
  if (type === 'weight') {
    // value is in grams
    const pounds = value / 453.592;
    
    // Use pounds for larger weights (>= 0.5 lb)
    if (pounds >= 0.5) {
      return { value: round(pounds, 2), unit: 'lb' };
    }
    // Use ounces for smaller weights
    const ounces = value / 28.3495;
    return { value: round(ounces, 1), unit: 'oz' };
  }
  
  if (type === 'volume') {
    // value is in ml
    const gallons = value / 3785.41;
    
    // Use gallons for large volumes (>= 0.5 gal)
    if (gallons >= 0.5) {
      return { value: round(gallons, 2), unit: 'gal' };
    }
    // Use fluid ounces for smaller volumes
    const flOz = value / 29.5735;
    return { value: round(flOz, 1), unit: 'fl oz' };
  }
  
  return { value: Math.max(1, Math.round(value)), unit: 'pcs' };
}

/**
 * Parse quantity string that might contain multipack info
 * e.g., "6 x 330 ml" → { qty: { value: 1980, unit: 'ml' } }
 * e.g., "250 g" → { qty: { value: 250, unit: 'g' } }
 */
export function parseMultipack(raw: string | null | undefined): { qty?: { value: number; unit: string } } {
  if (!raw) return {};
  
  const s = raw.replace(/\s+/g, ' ').trim();
  
  // Match multipack format: "N x VALUE UNIT" or "N × VALUE UNIT"
  const multipackMatch = s.match(/^(\d{1,3})\s*[x×]\s*([\d.,]+)\s*([a-zA-Zа-яА-Яіїє]+)$/i);
  if (multipackMatch) {
    const count = Number(multipackMatch[1]);
    const each = Number(multipackMatch[2].replace(',', '.'));
    const unit = multipackMatch[3];
    
    if (Number.isFinite(count) && Number.isFinite(each)) {
      return { qty: { value: count * each, unit } };
    }
  }
  
  // Match simple format: "VALUE UNIT"
  const simpleMatch = s.match(/([\d.,]+)\s*([a-zA-Zа-яА-Яіїє]+)$/i);
  if (simpleMatch) {
    const v = Number(simpleMatch[1].replace(',', '.'));
    const unit = simpleMatch[2];
    
    if (Number.isFinite(v)) {
      return { qty: { value: v, unit } };
    }
  }
  
  return {};
}

/**
 * Parse a raw quantity string and normalize to UI units
 * Combines parseMultipack + normalizeToUiUnit
 */
export function parseAndNormalizeQuantity(
  raw: string | null | undefined,
  unitSystem: UnitSystem = 'metric'
): { value: number; unit: UiUnit } | null {
  const parsed = parseMultipack(raw);
  
  if (!parsed.qty) {
    return null;
  }
  
  return normalizeToUiUnit(parsed.qty, unitSystem);
}

/**
 * Format quantity for display based on unit system
 */
export function formatQuantity(value: number, unit: UiUnit, unitSystem: UnitSystem = 'metric'): string {
  // Metric display formatting
  if (unitSystem === 'metric') {
    if (unit === 'kg' && value < 1) {
      // Show as grams for small kg values (but we still store as kg)
      return `${Math.round(value * 1000)} g`;
    }
    
    if (unit === 'L' && value < 1) {
      // Show as ml for small L values (but we still store as L)
      return `${Math.round(value * 1000)} ml`;
    }
  }
  
  // Imperial display formatting
  if (unitSystem === 'imperial') {
    if (unit === 'lb' && value < 0.5) {
      // Show as ounces for small lb values
      return `${round(value * 16, 1)} oz`;
    }
    
    if (unit === 'gal' && value < 0.5) {
      // Show as fluid ounces for small gallon values
      return `${round(value * 128, 1)} fl oz`;
    }
  }
  
  // For whole numbers, don't show decimals
  if (Number.isInteger(value)) {
    return `${value} ${unit}`;
  }
  
  // For decimals, show up to 2 decimal places
  return `${round(value, 2)} ${unit}`;
}

/**
 * Infer unit from product name if not explicitly provided
 */
export function inferUnitFromName(name: string): UiUnit {
  const lowerName = name.toLowerCase();
  
  // Liquids → L
  const liquidKeywords = [
    'milk', 'juice', 'water', 'wine', 'beer', 'soda', 'cola', 'drink',
    'молоко', 'сік', 'вода', 'вино', 'пиво', 'напій',
    'oil', 'олія', 'масло',
    'sauce', 'соус', 'ketchup', 'кетчуп', 'mayo', 'майонез',
  ];
  
  if (liquidKeywords.some(kw => lowerName.includes(kw))) {
    return 'L';
  }
  
  // Weight-based items → kg
  const weightKeywords = [
    'meat', 'chicken', 'beef', 'pork', 'fish', 'salmon', 'tuna', 'shrimp',
    'м\'ясо', 'курка', 'яловичина', 'свинина', 'риба', 'лосось', 'тунець',
    'cheese', 'сир', 'butter', 'масло',
    'flour', 'мука', 'борошно', 'sugar', 'цукор', 'rice', 'рис', 'pasta', 'макарони',
    'vegetables', 'овочі', 'fruits', 'фрукти',
    'tomato', 'помідор', 'potato', 'картопля', 'carrot', 'морква',
  ];
  
  if (weightKeywords.some(kw => lowerName.includes(kw))) {
    return 'kg';
  }
  
  // Default → pcs
  return 'pcs';
}

