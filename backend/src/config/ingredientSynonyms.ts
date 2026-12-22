/**
 * Deterministic ingredient synonym normalization.
 *
 * Keep this small, explicit, and easy to edit. No runtime AI.
 */

export type IngredientSynonymMap = Record<string, string>;

// Keys and values must be lowercase.
export const INGREDIENT_SYNONYMS: IngredientSynonymMap = {
  // Lithuanian / Polish-ish examples (keep minimal)
  kapusta: 'cabbage',
  papryka: 'pepper',
  'papryka słodka': 'paprika',

  // English variants
  'bell pepper': 'pepper',
  'capsicum': 'pepper',
  'scallion': 'green onion',
  'spring onion': 'green onion',
  'garbanzo beans': 'chickpeas',
  'chick pea': 'chickpeas',
  'chick peas': 'chickpeas',
  'caster sugar': 'sugar',
  'confectioners sugar': 'powdered sugar',
  'icing sugar': 'powdered sugar',
};

function normalizeToken(s: string): string {
  return (s || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Normalize ingredient term to a canonical form via a simple synonym map.
 * - Returns normalized string even if no synonym mapping exists.
 */
export function normalizeIngredientTerm(term: string): string {
  const norm = normalizeToken(term);
  if (!norm) return '';
  return INGREDIENT_SYNONYMS[norm] || norm;
}


