/**
 * Recipe Library Controller
 * Handles all operations for the local recipe database (Welmi-style)
 * No AI recipe generation - only search, rank, and translate from DB
 */

import { Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { recipeLibraryService, RecipeLibraryItem } from '../services/recipeLibraryService.js';
import { calculateCostFromIngredients } from '../services/costCalculationService.js';
import { supabase } from '../config/supabase.js';
import { firstAllergenConflict, profileAllergens, recipeIngredientNames } from '../utils/allergenFilter.js';
import { resolveLanguage } from './scanLang.js';
import { isSupportedLanguage, SupportedLanguageCode } from '../utils/languageDetection.js';
import { getPrimaryRecipeImage } from '../services/localRecipePhotosService.js';
import { cached } from '../services/cacheService.js';
import { checkServable, isOpenable, isServable } from '../recipes/servable.js';
import { RANK_RECIPE_RECORDS } from '../recipes/rankRecipeRecords.js';
import { STREAK_RECIPES } from '../recipes/streakRecipes.js';
import { mapLimit } from '../utils/mapLimit.js';

const BY_IDS_CONCURRENCY = 8;

/** Hand-written recipes whose ingredient names keep their case (German nouns, brands). */
const EDITORIAL_RECIPE_IDS: ReadonlySet<string> = new Set([...STREAK_RECIPES, ...RANK_RECIPE_RECORDS].map((r) => r.id));

/**
 * Clean text from wiki markup and other artifacts
 */
function cleanText(text: string | undefined | null): string {
  if (!text) return '';
  
  let cleaned = text;
  
  // Strip leading numeric ID and " -- " (e.g. "461741 -- Upside-down apricot pie" -> "Upside-down apricot pie")
  cleaned = cleaned.replace(/^\s*\d+\s*--\s*/i, '').trim();
  
  // Remove wiki magic words (various underscore patterns)
  cleaned = cleaned.replace(/_{1,2}(TOC|NOTOC|NOEDITSECTION|FORCETOC)_{1,2}/gi, '');
  
  // Remove category/cuisine markers like "| Irish cuisine | Vegetarian"
  cleaned = cleaned.replace(/^\s*\|[^|]+(\|[^|]+)*\s*/g, '');
  cleaned = cleaned.replace(/\s*\|[^|]+(\|[^|]+)*\s*$/g, '');
  
  // Remove wiki templates like {{...}}
  cleaned = cleaned.replace(/\{\{[^}]*\}\}/g, '');
  
  // Remove wiki links [[...]] but keep the text
  cleaned = cleaned.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  
  // Remove external links [http...] but keep the text
  cleaned = cleaned.replace(/\[https?:\/\/[^\s\]]+\s*([^\]]*)\]/gi, '$1');
  
  // Remove HTML tags
  cleaned = cleaned.replace(/<[^>]+>/g, '');
  
  // Remove ref tags and their content
  cleaned = cleaned.replace(/<ref[^>]*>.*?<\/ref>/gi, '');
  cleaned = cleaned.replace(/<ref[^>]*\/>/gi, '');
  
  // Remove category links
  cleaned = cleaned.replace(/\[\[Category:[^\]]+\]\]/gi, '');
  
  // Remove file/image links
  cleaned = cleaned.replace(/\[\[(File|Image):[^\]]+\]\]/gi, '');
  
  // Remove wiki table markers
  cleaned = cleaned.replace(/^\s*\|+\s*/gm, '');
  cleaned = cleaned.replace(/\s*\|+\s*$/gm, '');
  cleaned = cleaned.replace(/\{\|[^}]*\|\}/g, '');
  
  // Remove lines that are just table/formatting markers
  cleaned = cleaned.replace(/^[\|\!\-\+\=]+$/gm, '');
  
  // Remove common wiki artifacts at start of text
  cleaned = cleaned.replace(/^[\|\!\:\*\#]+\s*/g, '');
  
  // Clean up multiple spaces and newlines
  cleaned = cleaned.replace(/\s+/g, ' ');
  // Remove trailing junk (e.g. " а", " }}")
  cleaned = cleaned.replace(/\s+[аa]\s*$/i, '');
  cleaned = cleaned.replace(/\s*\}\}\s*$/, '');
  // Remove leading/trailing whitespace
  cleaned = cleaned.trim();
  return cleaned;
}

/**
 * Truncate description to max length with ellipsis
 */
function truncateDescription(description: string | undefined, maxLength: number): string {
  if (!description) return '';
  const cleaned = cleanText(description);
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.substring(0, maxLength - 3).trim() + '...';
}

/**
 * Normalize display text (capitalize first letter, clean whitespace and wiki markup)
 */
function normalizeDisplayText(text: string | undefined | null, keepCase = false): string {
  if (!text) return '';
  // Clean wiki markup first
  let cleaned = cleanText(text);
  // Remove quantity words that might be embedded in ingredient names
  // These patterns match common quantity prefixes in various languages
  cleaned = cleaned.replace(/^(grams?|g|kilograms?|kg|milliliters?|ml|liters?|l|cups?|tablespoons?|tbsp|teaspoons?|tsp|ounces?|oz|pounds?|lb|pieces?|pcs?|packets?|packages?|cans?|jars?|bottles?|bunches?|sprigs?|cloves?|slices?|pinch(es)?)\s+(of\s+)?/gi, '');
  // Normalize whitespace and lowercase
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  if (!keepCase) cleaned = cleaned.toLowerCase();
  // Capitalize first letter
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Normalize unit to standard format
 */
function normalizeUnit(unit: string | undefined): string {
  if (!unit) return '';
  const unitMap: Record<string, string> = {
    'gram': 'g', 'grams': 'g', 'gr': 'g',
    'kilogram': 'kg', 'kilograms': 'kg',
    'milliliter': 'ml', 'milliliters': 'ml', 'millilitre': 'ml',
    'liter': 'l', 'liters': 'l', 'litre': 'l',
    'teaspoon': 'tsp', 'teaspoons': 'tsp',
    'tablespoon': 'tbsp', 'tablespoons': 'tbsp',
    'cup': 'cup', 'cups': 'cup',
    'ounce': 'oz', 'ounces': 'oz',
    'pound': 'lb', 'pounds': 'lb',
    'piece': 'pc', 'pieces': 'pc',
    'pinch': 'pinch', 'pinches': 'pinch',
    'clove': 'clove', 'cloves': 'clove',
    'stalk': 'stalk', 'stalks': 'stalk',
    'package': 'package', 'packages': 'package',
    'can': 'can', 'cans': 'can',
  };
  const normalized = unit.toLowerCase().trim();
  return unitMap[normalized] || normalized;
}

/**
 * Infer display unit when unit is missing (e.g. "1" celery -> "1 stalk")
 * So ingredient amounts are real and readable per recipe.
 */
function inferIngredientUnit(itemName: string, quantity: string | number): string {
  if (!itemName) return 'pc';
  const name = itemName.toLowerCase();
  const q = typeof quantity === 'number' ? quantity : parseFloat(String(quantity));
  if (isNaN(q) || q === 0) return 'pc';
  if (name.includes('celery')) return 'stalk';
  if (name.includes('garlic')) return 'clove';
  if (name.includes('egg')) return 'piece';
  if (name.includes('onion') || name.includes('цибул') || name.includes('лук')) return 'piece';
  if (name.includes('potato') || name.includes('картопл') || name.includes('potato')) return 'piece';
  if (name.includes('carrot') || name.includes('моркв')) return 'piece';
  if (name.includes('bell pepper') || name.includes('перець') || name.includes('pepper') && !name.includes('black') && !name.includes('black pepper')) return 'piece';
  if (name.includes('lemon') || name.includes('лимон') || name.includes('lime') || name.includes('лайм')) return 'piece';
  if (name.includes('chicken breast') || name.includes('куряч') && name.includes('груд')) return 'piece';
  if (name.includes('package') || name.includes('упаков') || name.includes('packet')) return 'package';
  if (name.includes('can ') || name.includes('банк')) return 'can';
  if (name.includes('bunch') || name.includes('пучок')) return 'bunch';
  if (name.includes('sprig')) return 'sprig';
  if (name.includes('slice')) return 'slice';
  return 'pc';
}

/**
 * Normalize ingredients to strict schema
 * Prefers original_quantity and original_unit for display (more readable)
 */
function normalizeIngredients(ingredients: any[], keepCase = false): Array<{ quantity: string; unit: string; item: string; note?: string }> {
  if (!ingredients || !Array.isArray(ingredients)) return [];
  
  return ingredients.map((ing, index) => {
    if (typeof ing === 'string') {
      // Parse string ingredient
      const parsed = parseIngredientString(ing);
      return {
        quantity: parsed.quantity || '',
        unit: normalizeUnit(parsed.unit),
        item: normalizeDisplayText(parsed.item, keepCase),
        note: parsed.note,
      };
    }
    
    // Handle object ingredient
    const name = ing.name || ing.item || ing.ingredient || '';
    const itemDisplay = normalizeDisplayText(name, keepCase);
    
    // Prefer original_quantity and original_unit for display (more readable)
    // These are the human-friendly values before metric conversion
    const hasOriginalQuantity = ing.original_quantity !== undefined && ing.original_quantity !== null;
    const hasOriginalUnit = ing.original_unit !== undefined && ing.original_unit !== null;
    const hasQuantity = ing.quantity !== undefined && ing.quantity !== null && ing.quantity !== '';
    const hasUnit = ing.unit !== undefined && ing.unit !== null && ing.unit !== '';
    
    // Use original values if available, otherwise fall back to converted values
    const quantity = hasOriginalQuantity ? ing.original_quantity : (hasQuantity ? ing.quantity : '');
    const unit = hasOriginalUnit ? ing.original_unit : (hasUnit ? ing.unit : '');
    
    // If object has name but no quantity/unit at all, parse the name as a string
    if (name && !hasQuantity && !hasUnit && !hasOriginalQuantity && !hasOriginalUnit) {
      const parsed = parseIngredientString(name);
      return {
        quantity: parsed.quantity || '',
        unit: normalizeUnit(parsed.unit),
        item: normalizeDisplayText(parsed.item, keepCase),
        note: parsed.note || ing.note || ing.notes || undefined,
      };
    }
    
    // Format quantity nicely (remove trailing zeros, handle fractions)
    let formattedQuantity = String(quantity || '');
    const normalizedUnit = normalizeUnit(unit);
    
    if (formattedQuantity && !isNaN(Number(formattedQuantity))) {
      const num = Number(formattedQuantity);
      
      // Validate quantity is realistic based on unit
      const maxQuantities: Record<string, number> = {
        'g': 2000,      // Max 2kg in grams
        'kg': 5,        // Max 5kg
        'ml': 2000,     // Max 2L in ml
        'l': 5,         // Max 5L
        'cup': 10,      // Max 10 cups
        'cups': 10,
        'tbsp': 20,     // Max 20 tablespoons
        'tsp': 30,      // Max 30 teaspoons
        'oz': 64,       // Max 4 pounds in oz
        'lb': 5,        // Max 5 pounds
        'pc': 50,       // Max 50 pieces
        'pcs': 50,
        'piece': 50,
        'pieces': 50,
        'clove': 20,    // Max 20 cloves
        'cloves': 20,
        'slice': 20,    // Max 20 slices
        'slices': 20,
        'pinch': 5,     // Max 5 pinches
        'bunch': 5,     // Max 5 bunches
        'can': 10,      // Max 10 cans
        'cans': 10,
        'sprig': 10,    // Max 10 sprigs
        'sprigs': 10,
        'stalk': 10,    // Max 10 stalks (e.g. celery)
        'stalks': 10,
        'package': 10,
        'packages': 10,
      };
      
      const unitForMax = normalizedUnit || inferIngredientUnit(itemDisplay, formattedQuantity);
      const maxQty = maxQuantities[unitForMax.toLowerCase()] || 1000;
      if (num > maxQty) {
        // Quantity is unrealistic, clear it
        formattedQuantity = '';
      } else {
        // Convert common decimals to fractions for display
        if (num === 0.25) formattedQuantity = '1/4';
        else if (num === 0.33 || num === 0.333) formattedQuantity = '1/3';
        else if (num === 0.5) formattedQuantity = '1/2';
        else if (num === 0.67 || num === 0.666) formattedQuantity = '2/3';
        else if (num === 0.75) formattedQuantity = '3/4';
        else if (Number.isInteger(num)) formattedQuantity = String(num);
        else formattedQuantity = num.toFixed(1).replace(/\.0$/, '');
      }
    }
    
    const finalUnit = formattedQuantity
      ? (normalizedUnit && normalizedUnit !== 'pc' && normalizedUnit !== 'pcs' && normalizedUnit !== 'piece'
          ? normalizedUnit
          : inferIngredientUnit(itemDisplay, formattedQuantity))
      : '';
    return {
      quantity: formattedQuantity,
      unit: finalUnit,
      item: itemDisplay,
      note: ing.note || ing.notes || undefined,
    };
  }).filter(ing => ing.item);
}

/**
 * Parse ingredient string into components
 */
function parseIngredientString(str: string): { quantity?: string; unit?: string; item: string; note?: string } {
  // Clean wiki markup first
  let cleaned = cleanText(str);
  
  // Unicode fraction map
  const fractionMap: Record<string, string> = {
    '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4',
    '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5',
    '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8',
  };
  
  // Replace Unicode fractions with ASCII equivalents
  for (const [unicode, ascii] of Object.entries(fractionMap)) {
    cleaned = cleaned.replace(new RegExp(unicode, 'g'), ascii);
  }
  
  // Try to extract quantity (including fractions) and unit from start
  // Pattern: number or fraction, optionally followed by unit
  const quantityUnitPattern = /^([\d./]+(?:\s*-\s*[\d./]+)?)\s*(g|kg|ml|l|tsp|tbsp|cup|cups|oz|lb|pc|piece|pieces|clove|cloves|pinch|teaspoon|teaspoons|tablespoon|tablespoons|gram|grams|pound|pounds|ounce|ounces|liter|liters|litre|litres|milliliter|milliliters|can|cans|bunch|bunches|head|heads|slice|slices|stick|sticks|sprig|sprigs|dash|dashes|drop|drops|handful|handfuls)?\s+/i;
  const match = cleaned.match(quantityUnitPattern);
  
  let remaining = cleaned;
  let quantity: string | undefined;
  let unit: string | undefined;
  
  if (match) {
    quantity = match[1];
    unit = match[2];
    remaining = cleaned.substring(match[0].length);
  }
  
  // If no match, try just quantity without unit
  if (!quantity) {
    const quantityOnlyMatch = cleaned.match(/^([\d./]+(?:\s*-\s*[\d./]+)?)\s+/);
    if (quantityOnlyMatch) {
      quantity = quantityOnlyMatch[1];
      remaining = cleaned.substring(quantityOnlyMatch[0].length);
    }
  }
  
  // Check for note in parentheses
  const noteMatch = remaining.match(/\(([^)]+)\)\s*$/);
  let note: string | undefined;
  
  if (noteMatch) {
    note = noteMatch[1].trim();
    remaining = remaining.substring(0, remaining.length - noteMatch[0].length).trim();
  }
  
  // Also check for notes after comma
  const commaMatch = remaining.match(/,\s*(.+)$/);
  if (commaMatch && !note) {
    note = commaMatch[1].trim();
    remaining = remaining.substring(0, remaining.length - commaMatch[0].length).trim();
  }
  
  return { quantity, unit, item: remaining, note };
}

/**
 * Normalize steps to strict schema
 */
function normalizeSteps(steps: any[]): Array<{ index: number; text: string }> {
  if (!steps || !Array.isArray(steps)) return [];
  
  return steps.map((step, index) => {
    let text = '';
    
    if (typeof step === 'string') {
      text = step;
    } else if (step.description) {
      text = step.description;
    } else if (step.text) {
      text = step.text;
    } else if (step.instruction) {
      text = step.instruction;
    }
    
    // Clean wiki markup and artifacts
    text = cleanText(text);
    
    // Remove leading numbers like "1. " or "2) "
    text = text.replace(/^\d+[\.\)]\s*/, '');
    
    // Remove meta/boilerplate instruction lines (e.g. "Gather these tools:", "You will need:", "Зберіть ці інструменти:")
    const metaPatterns = [
      /^gather\s+(these\s+)?(tools|ingredients|equipment)[:.]?\s*$/i,
      /^you\s+will\s+need[:.]?\s*$/i,
      /^ingredients\s+needed[:.]?\s*$/i,
      /^equipment\s+needed[:.]?\s*$/i,
      /^зберіть\s+ці\s+інструменти[:.]?\s*$/i,
      /^інструменти[:.]?\s*$/i,
    ];
    for (const p of metaPatterns) {
      text = text.replace(p, '').trim();
    }
    
    // Ensure proper capitalization
    if (text.length > 0) {
      text = text.charAt(0).toUpperCase() + text.slice(1);
    }
    
    // Ensure ends with period
    if (text.length > 0 && !text.match(/[.!?]$/)) {
      text += '.';
    }
    
    return {
      index: step.number || step.index || index + 1,
      text,
    };
  }).filter(step => step.text).map((step, i) => ({ index: i + 1, text: step.text }));
}

/**
 * Extract tips from tags
 */
function extractTips(tags: string[] | undefined): string[] {
  if (!tags || !Array.isArray(tags)) return [];
  
  // Filter tags that look like tips (longer phrases)
  const tips = tags
    .filter(tag => tag.length > 20 || tag.includes('tip:'))
    .map(tag => tag.replace(/^tip:\s*/i, '').trim())
    .slice(0, 3);
  
  return tips;
}

const ALLERGEN_LABELS: Record<string, string> = {
  dairy: 'Dairy', eggs: 'Eggs', peanuts: 'Peanuts', tree_nuts: 'Tree Nuts', gluten: 'Gluten', soy: 'Soy',
  fish: 'Fish', shellfish: 'Shellfish', sesame: 'Sesame', mustard: 'Mustard', sulfites: 'Sulfites',
};

/**
 * The recipe's stored allergen list, in the labels extractAllergens uses.
 * The keyword guess below reads English words only, so it misses whey, calls
 * peanut butter dairy and finds nothing in a translated ingredient list; a
 * stored list wins whenever there is one. An empty list only counts as "none"
 * for a `reviewed` recipe; elsewhere it usually means nobody filled it in.
 */
export function storedAllergens(list: unknown, reviewed = false): string[] | null {
  if (!Array.isArray(list)) return null;
  const labels = list
    .map((a) => String(a ?? '').trim().toLowerCase())
    .filter(Boolean)
    .map((key) => ALLERGEN_LABELS[key] ?? key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
  if (labels.length) return [...new Set(labels)];
  return reviewed ? [] : null;
}

/**
 * Extract allergens from ingredients and tags
 *
 * Uses word-boundary matching to avoid false positives like eggplant→egg.
 * Excludes plant-based alternatives and GF grains from allergen detection.
 */
function extractAllergens(ingredients: any[], tags: string[] | undefined): string[] {
  const foundAllergens = new Set<string>();

  // Word-boundary matching: matches whole words, tolerates trailing 's'
  function containsWord(text: string, term: string): boolean {
    const escaped = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!escaped) return false;
    return new RegExp(`(?:^|[^a-z])${escaped}s?(?:[^a-z]|$)`, 'i').test(text);
  }

  // Gluten-free exclusion terms - if present, skip gluten detection
  const GF_EXCLUSIONS = [
    'gluten-free', 'gluten free', '(gf)', ' gf ', ' gf,', ' gf)', 'gf ',
    'buckwheat', 'oat flour', 'oats', 'oat', 'rice', 'almond flour',
    'chickpea flour', 'quinoa', 'millet', 'corn', 'cassava', 'tapioca', 'lentil flour',
  ];

  // Plant prefixes that negate dairy when followed by dairy words
  const PLANT_PREFIXES = ['coconut', 'almond', 'oat', 'soy', 'soya', 'rice', 'cashew', 'hemp', 'pea', 'plant', 'vegan'];
  const DAIRY_WORDS = ['milk', 'cream', 'butter', 'cheese', 'yogurt', 'ghee', 'margarine'];

  // Remove plant-qualified dairy terms from text
  function stripPlantDairy(text: string): string {
    const prefixPattern = PLANT_PREFIXES.join('|');
    const dairyPattern = DAIRY_WORDS.join('|');
    return text.replace(new RegExp(`\\b(${prefixPattern})[\\s-]+(${dairyPattern})s?\\b`, 'gi'), ' ');
  }

  // Allergen keyword definitions
  const ALLERGEN_KEYWORDS: Record<string, { keywords: string[]; normalize: string }> = {
    eggs: { keywords: ['egg', 'mayonnaise', 'mayo', 'aioli', 'meringue', 'albumen'], normalize: 'Eggs' },
    dairy: {
      keywords: [
        'milk', 'cheese', 'butter', 'cream', 'yogurt', 'yoghurt', 'ghee', 'margarine',
        'buttermilk', 'casein', 'whey', 'lactose', 'custard', 'mozzarella', 'parmesan',
        'feta', 'ricotta', 'mascarpone', 'halloumi', 'paneer', 'cheddar', 'gouda', 'brie',
        'gruyere', 'pecorino', 'provolone', 'manchego', 'burrata', 'dairy',
        'skyr', 'quark', 'kefir', 'labneh',
      ],
      normalize: 'Dairy',
    },
    peanuts: { keywords: ['peanut', 'groundnut'], normalize: 'Peanuts' },
    tree_nuts: {
      keywords: [
        'almond', 'walnut', 'cashew', 'pistachio', 'hazelnut', 'pecan', 'brazil nut',
        'macadamia', 'pine nut', 'pine nuts', 'chestnut', 'praline', 'marzipan', 'nutella',
        'frangipane', 'amaretto',
      ],
      normalize: 'Tree Nuts',
    },
    gluten: {
      keywords: [
        'wheat', 'flour', 'bread', 'breadcrumbs', 'panko', 'pasta', 'noodles', 'couscous',
        'semolina', 'bulgur', 'farro', 'spelt', 'barley', 'rye', 'malt', 'seitan',
        'cracker', 'phyllo', 'filo', 'puff pastry', 'soy sauce', 'orzo', 'gluten', 'miso',
      ],
      normalize: 'Gluten',
    },
    soy: {
      keywords: ['soy', 'soya', 'soybean', 'tofu', 'tempeh', 'edamame', 'miso', 'tamari', 'hoisin', 'teriyaki', 'natto'],
      normalize: 'Soy',
    },
    fish: {
      keywords: [
        'anchovy', 'anchovies', 'sardine', 'tuna', 'salmon', 'cod', 'haddock', 'mackerel',
        'herring', 'trout', 'halibut', 'tilapia', 'sea bass', 'pollock', 'fish sauce',
        'worcestershire', 'surimi', 'caviar', 'roe', 'fish',
      ],
      normalize: 'Fish',
    },
    shellfish: {
      keywords: [
        'shrimp', 'prawn', 'crab', 'lobster', 'crayfish', 'langoustine', 'mussel',
        'clam', 'oyster', 'scallop', 'squid', 'calamari', 'octopus', 'krill', 'shellfish', 'mollusc',
      ],
      normalize: 'Shellfish',
    },
    sesame: { keywords: ['sesame', 'tahini', 'halva', 'benne', 'gomashio'], normalize: 'Sesame' },
    mustard: { keywords: ['mustard', 'dijon'], normalize: 'Mustard' },
    sulfites: { keywords: ['sulfite', 'sulphite', 'wine'], normalize: 'Sulfites' },
  };

  // Check ingredients
  if (ingredients && Array.isArray(ingredients)) {
    for (const ing of ingredients) {
      const rawName = typeof ing === 'string' ? ing : (ing.name || '');
      const name = rawName.toLowerCase();

      for (const [allergenKey, { keywords, normalize }] of Object.entries(ALLERGEN_KEYWORDS)) {
        // EGGS: exclude eggplant/aubergine
        if (allergenKey === 'eggs') {
          const withoutEggplant = name.replace(/eggplants?/gi, ' ').replace(/aubergines?/gi, ' ');
          for (const kw of keywords) {
            if (containsWord(withoutEggplant, kw)) {
              foundAllergens.add(normalize);
              break;
            }
          }
          continue;
        }

        // DAIRY: exclude plant-based alternatives and butternut
        if (allergenKey === 'dairy') {
          const stripped = stripPlantDairy(name);
          const withoutButternut = stripped.replace(/butternuts?/gi, ' ').replace(/butterfl(y|ied)/gi, ' ');
          for (const kw of keywords) {
            if (containsWord(withoutButternut, kw)) {
              foundAllergens.add(normalize);
              break;
            }
          }
          continue;
        }

        // TREE NUTS: exclude water chestnut and peanut
        if (allergenKey === 'tree_nuts') {
          const withoutWaterChestnut = name.replace(/water\s+chestnuts?/gi, ' ');
          // Skip if only peanuts (peanuts are legumes, not tree nuts)
          if (containsWord(name, 'peanut')) continue;
          for (const kw of keywords) {
            if (containsWord(withoutWaterChestnut, kw)) {
              foundAllergens.add(normalize);
              break;
            }
          }
          continue;
        }

        // GLUTEN: exclude GF markers, buckwheat, and handle miso/tamari specially
        if (allergenKey === 'gluten') {
          // Skip if GF exclusion term is present
          const hasGFMarker = GF_EXCLUSIONS.some((excl) => name.includes(excl));
          if (hasGFMarker) continue;
          // Skip tamari (traditionally GF) unless explicitly marked with wheat
          if (name.includes('tamari') && !name.includes('wheat')) continue;
          // Remove buckwheat before checking wheat
          const withoutBuckwheat = name.replace(/buckwheats?/gi, ' ');
          for (const kw of keywords) {
            if (containsWord(withoutBuckwheat, kw)) {
              foundAllergens.add(normalize);
              break;
            }
          }
          continue;
        }

        // Default: word-boundary matching
        for (const kw of keywords) {
          if (containsWord(name, kw)) {
            foundAllergens.add(normalize);
            break;
          }
        }
      }
    }
  }

  // Check tags
  if (tags && Array.isArray(tags)) {
    for (const tag of tags) {
      const tagLower = tag.toLowerCase();
      if (tagLower.includes('contains:') || tagLower.includes('allergen:')) {
        const allergen = tag.split(':')[1]?.trim();
        if (allergen) foundAllergens.add(normalizeDisplayText(allergen));
      }
    }
  }

  return Array.from(foundAllergens);
}

/**
 * Add real price-per-serving from ingredients (so all recipes show truthful cost)
 */
async function addCostToRecipe(formatted: any): Promise<any> {
  try {
    const ingredients = (formatted.ingredients || []).map((i: any) => ({
      name: String(i.name || ''),
      quantity: typeof i.quantity === 'number' ? i.quantity : parseFloat(String(i.quantity)) || 1,
      unit: String(i.unit || 'pcs'),
    }));
    const servings = formatted.servings || 4;
    const { costPerServing } = await calculateCostFromIngredients(ingredients, servings);
    return { ...formatted, cost_per_serving: costPerServing, costPerServing };
  } catch (err: any) {
    return formatted;
  }
}

/**
 * Format recipe library item for frontend consumption.
 * Uses real per-recipe time, servings, nutrition; estimates time from steps when DB has 0/0.
 */
function formatRecipeForFrontend(recipe: RecipeLibraryItem): any {
  // Normalize ingredients - handle both string and object formats
  const normalizedIngredients = normalizeIngredients(recipe.ingredients, EDITORIAL_RECIPE_IDS.has(recipe.id));
  
  // Normalize steps - clean text and ensure proper formatting
  const normalizedSteps = normalizeSteps(recipe.steps);
  
  // Real servings per recipe; default 4 only when 0 or null
  const servings = (recipe.servings && recipe.servings > 0) ? recipe.servings : 4;
  
  // Real prep/cook time per recipe; when both 0, estimate from step count so not same for everything
  let prepTime = recipe.prep_time_minutes ?? 0;
  let cookTime = recipe.cook_time_minutes ?? 0;
  if (prepTime === 0 && cookTime === 0 && normalizedSteps.length > 0) {
    const stepCount = normalizedSteps.length;
    prepTime = Math.min(60, Math.max(5, stepCount * 2));
    cookTime = Math.min(120, Math.max(10, stepCount * 4));
  }
  
  return {
    id: recipe.id,
    title: cleanText(recipe.title),
    description: cleanText(recipe.description),
    image_url: recipe.image_url,
    prep_time: prepTime,
    prepTime: prepTime,
    cook_time: cookTime,
    cookTime: cookTime,
    servings,
    calories: recipe.calories,
    protein: recipe.protein,
    carbs: recipe.carbs,
    fats: recipe.fats,
    total_weight_g: recipe.total_weight_g ?? null,
    calories_per_100g: recipe.calories_per_100g ?? null,
    protein_per_100g: recipe.protein_per_100g ?? null,
    carbs_per_100g: recipe.carbs_per_100g ?? null,
    fats_per_100g: recipe.fats_per_100g ?? null,
    cost_per_serving: 0,
    costPerServing: 0,
    ingredients: normalizedIngredients.map(ing => ({
      name: ing.item,
      quantity: ing.quantity,
      unit: ing.unit,
      available: false, // Will be updated by frontend
    })),
    // Carried so the allergen gate can run per member on a response that is
    // cached across members, and stripped again before the response is sent.
    base_ingredients: recipe.base_ingredients ?? null,
    steps: normalizedSteps.map(step => ({
      number: step.index,
      description: step.text,
    })),
    tags: recipe.tags,
    meal_type: recipe.meal_type,
    diet_type: recipe.diet_type,
    cuisine: recipe.cuisine,
    equipment: Array.isArray((recipe as any).equipment) ? (recipe as any).equipment : undefined,
    license_type: recipe.license_type,
    attribution_text: recipe.attribution_text,
    source_url: recipe.source_url,
    match_count: recipe.match_count,
    match_percentage: recipe.match_percentage,
    quality_score: recipe.quality_score,
    is_translated: recipe.is_translated,
    ai_provider: 'Library', // Indicate this is from local DB, not AI
    created_at: new Date().toISOString(),
  };
}

/**
 * The recipes among these that are safe for this member to be shown.
 *
 * Applied to already-formatted, already-cached recipes: the cache is keyed by
 * the search, not by who asked, so the gate cannot live inside it. The English
 * base names ride along on `base_ingredients` purely to make this possible and
 * are dropped here, before anything reaches the client.
 */
async function withoutAllergenConflicts(userId: string | undefined, recipes: any[]): Promise<any[]> {
  return (await allergenGate(userId, recipes)).recipes;
}

/**
 * The same gate, also saying how many were held back and for which allergies, so the
 * app can explain an empty page instead of showing nothing (27 Nov 2026, Mariia: the
 * waffle-maker filter looked broken while every waffle was held back for dairy).
 */
async function allergenGate(userId: string | undefined, recipes: any[]): Promise<{ recipes: any[]; withheld: number; allergens: string[] }> {
  if (!Array.isArray(recipes) || recipes.length === 0) return { recipes: [], withheld: 0, allergens: [] };

  let allergens: string[] = [];
  if (userId) {
    const { data } = await supabase
      .from('user_settings')
      .select('allergies')
      .eq('user_id', userId)
      .maybeSingle();
    allergens = profileAllergens(data?.allergies);
  }

  const strip = (recipe: any) => {
    const { base_ingredients: _unused, ...rest } = recipe;
    return rest;
  };

  if (allergens.length === 0) return { recipes: recipes.map(strip), withheld: 0, allergens };

  const safe: any[] = [];
  for (const recipe of recipes) {
    if (firstAllergenConflict(recipeIngredientNames(recipe), allergens)) continue;
    safe.push(strip(recipe));
  }
  const withheld = recipes.length - safe.length;
  if (withheld > 0) {
    console.log(`[RECIPE LIBRARY] Withheld ${withheld} recipes for allergens: ${allergens.join(', ')}`);
  }
  return { recipes: safe, withheld, allergens };
}

export const recipeLibraryController = {
  /**
   * Get available filter options
   * GET /api/recipes/library/filters
   * Returns all unique cuisines, meal types, and diet types from the database
   */
  getFilters: async (req: AuthRequest, res: Response) => {
    try {
      const startTime = Date.now();

      const filters = await cached(
        'recipe:filters',
        300,
        () => recipeLibraryService.getFilterOptions(),
      );

      const queryTime = Date.now() - startTime;

      res.json({
        success: true,
        data: filters,
        meta: {
          queryTimeMs: queryTime,
        },
      });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] Filters error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get filter options',
      });
    }
  },

  /**
   * Search recipes by ingredients
   * GET /api/recipes/library/search
   * Query params:
   *   - ingredients: comma-separated list of ingredients
   *   - cuisine: filter by cuisine type
   *   - meal_type: filter by meal type
   *   - diet_type: filter by diet type
   *   - max_time: maximum total cooking time in minutes
   *   - limit: number of results (default 50)
   *   - cursor: pagination cursor (base64 encoded)
   *   - lang: language code for translations (default 'en')
   */
  searchRecipes: async (req: AuthRequest, res: Response) => {
    try {
      const startTime = Date.now();
      const {
        ingredients,
        cuisine,
        meal_type,
        diet_type,
        max_time,
        servings_min,
        servings_max,
        equipment,
        limit = '50',
        cursor,
        tier = 'core',
        include_extended = 'false',
        lang,
      } = req.query;

      // Parse ingredients from comma-separated string
      const ingredientList = ingredients
        ? String(ingredients).split(',').map(i => i.trim()).filter(Boolean)
        : [];

      // Resolve language from user settings or query param
      let language: SupportedLanguageCode;
      if (lang && isSupportedLanguage(String(lang))) {
        language = String(lang) as SupportedLanguageCode;
      } else {
        const resolved = await resolveLanguage(req);
        language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      }
      // Parse tier parameter
      const tierValue = String(tier) as 'core' | 'extended' | 'all';
      const includeExtended = String(include_extended) === 'true';
      const limitNum = Math.min(parseInt(String(limit)) || 50, 100);

      // Parse cursor if provided
      let cursorData: { score: number; id: string } | { offset: number } | undefined;
      if (cursor) {
        try {
          const decoded = Buffer.from(String(cursor), 'base64').toString('utf-8');
          const parsed = JSON.parse(decoded);
          cursorData = typeof parsed?.offset === 'number' ? { offset: parsed.offset } : parsed;
        } catch (e) {
          console.warn('[RECIPE LIBRARY] Invalid cursor:', cursor);
        }
      }

      const equipmentValue = equipment && /^[a-z_]{2,20}$/.test(String(equipment)) ? String(equipment) : '';

      console.log(`[RECIPE LIBRARY] Search request: ${ingredientList.length} ingredients, lang=${language}, tier=${tierValue}, cursor=${cursor ? 'yes' : 'no'}`);

      // Cache the fully-formatted response. Recipe library data is effectively
      // static, cost/nutrition enrichment is deterministic, and identical
      // searches are extremely common (browse, popular ingredient combos), so a
      // short TTL collapses the heaviest endpoint's DB + CPU work to ~zero on hits.
      const cacheKey = `recipes:search:${JSON.stringify({
        i: [...ingredientList].map(s => s.toLowerCase()).sort(),
        c: cuisine ? String(cuisine).toLowerCase().trim() : '',
        m: meal_type ? String(meal_type).toLowerCase().trim() : '',
        d: diet_type ? String(diet_type).toLowerCase().trim() : '',
        t: max_time ? parseInt(String(max_time)) : 0,
        smin: servings_min != null ? parseInt(String(servings_min)) : null,
        smax: servings_max != null ? parseInt(String(servings_max)) : null,
        eq: equipmentValue,
        l: limitNum,
        cur: cursor ? String(cursor) : '',
        tier: tierValue,
        ext: includeExtended,
        lang: language,
      })}`;

      const data = await cached(cacheKey, 300, async () => {
        // Search recipes with cursor pagination
        const result = await recipeLibraryService.searchWithCursor({
          ingredients: ingredientList,
          language,
          cuisine: cuisine ? String(cuisine).toLowerCase().trim() : undefined,
          meal_type: meal_type ? String(meal_type).toLowerCase().trim() : undefined,
          diet_type: diet_type ? String(diet_type).toLowerCase().trim() : undefined,
          max_time: max_time ? parseInt(String(max_time)) : undefined,
          servings_min: servings_min != null ? parseInt(String(servings_min)) : undefined,
          servings_max: servings_max != null ? parseInt(String(servings_max)) : undefined,
          equipment: equipmentValue || undefined,
          limit: limitNum,
          cursor: cursorData,
          tier: tierValue,
          includeExtended,
        });

        // Format recipes for frontend and validate they have truthful data
        const formatted = result.recipes
          .filter((recipe: RecipeLibraryItem) => {
            const hasValidTitle = recipe.title &&
              recipe.title.length >= 5 &&
              recipe.title !== 'Untitled Recipe' &&
              !recipe.title.toLowerCase().includes('placeholder');
            const hasValidIngredients = Array.isArray(recipe.ingredients) &&
              recipe.ingredients.length >= 3;
            const hasValidSteps = Array.isArray(recipe.steps) &&
              recipe.steps.length >= 3;
            return hasValidTitle && hasValidIngredients && hasValidSteps;
          })
          .map(formatRecipeForFrontend);
        const formattedRecipes = await Promise.all(formatted.map((r: any) => addCostToRecipe(r)));

        // Generate next cursor if there are more results
        let nextCursor: string | null = null;
        if (result.nextOffset != null) {
          // Ingredient search: the next page of the ranking of every match.
          nextCursor = Buffer.from(JSON.stringify({ offset: result.nextOffset })).toString('base64');
        } else if (result.hasMore) {
          // Browsing pages in database order: anchor on the page's last database
          // row, not the last returned recipe. The diet filter may have reordered
          // the page or emptied it, and the member still has to reach the next one.
          const browsingAnchor = ingredientList.length === 0 ? result.pageEnd : null;
          const lastRecipe = result.recipes[result.recipes.length - 1];
          const anchor = browsingAnchor
            ?? (lastRecipe ? { quality_score: lastRecipe.quality_score, id: lastRecipe.id } : null);
          if (anchor) {
            nextCursor = Buffer.from(JSON.stringify({
              score: anchor.quality_score,
              id: anchor.id,
            })).toString('base64');
          }
        }

        return {
          recipes: formattedRecipes,
          total: result.totalCount,
          totalCount: result.totalCount,
          returnedCount: formattedRecipes.length,
          hasMore: result.hasMore,
          nextCursor,
          hasExtended: result.hasExtended,
          extendedCount: result.extendedCount,
          searchType: 'library',
          ingredientCount: ingredientList.length,
          tier: tierValue,
          language,
        };
      });

      const queryTime = Date.now() - startTime;
      console.log(`[RECIPE LIBRARY] Search completed: ${data.returnedCount} recipes, total=${data.totalCount}, queryTime=${queryTime}ms`);

      // The allergen gate runs here, outside the cache, because the cache is
      // shared between members while an allergy is not. Filtering inside it
      // would serve one member's restrictions to everyone else.
      const gate = await allergenGate(req.user?.id, data.recipes);
      const safeRecipes = gate.recipes;

      // Fire-and-forget: backfill missing translations for the returned recipes so
      // the list progressively shows in the user's language on subsequent loads.
      // Capped + cached (skips already-translated) so cost stays bounded, and it
      // never blocks or affects this response.
      if (language !== 'en' && safeRecipes.length > 0) {
        recipeLibraryService
          .backfillTranslations(safeRecipes.map((r: any) => r.id), language, 6)
          .catch(() => {});
      }

      res.json({
        success: true,
        data: {
          ...data,
          recipes: safeRecipes,
          returnedCount: safeRecipes.length,
          withheldForAllergens: gate.withheld,
          withheldAllergens: gate.withheld > 0 ? gate.allergens : [],
          queryTimeMs: queryTime,
        },
      });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] Search error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to search recipes',
      });
    }
  },

  /**
   * Get recipe suggestions based on pantry items
   * GET /api/recipes/library/suggestions
   * Query params:
   *   - limit: number of suggestions (default 5)
   *   - exclude: comma-separated list of recipe IDs to exclude
   */
  getSuggestions: async (req: AuthRequest, res: Response) => {
    try {
      const { limit = '5', exclude } = req.query;

      // Parse exclude IDs
      const excludeIds = exclude
        ? String(exclude).split(',').map(id => id.trim()).filter(Boolean)
        : [];

      // Resolve language from user settings
      const resolved = await resolveLanguage(req);
      const language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;

      // Get user's pantry items if authenticated
      let pantryItems: string[] = [];
      if (req.user?.id) {
        try {
          const { data: inventory } = await supabase
            .from('inventory_items')
            .select('name')
            .eq('user_id', req.user.id)
            .limit(50);

          if (inventory) {
            pantryItems = inventory.map(item => item.name);
          }
        } catch (invError) {
          console.warn('[RECIPE LIBRARY] Failed to fetch inventory:', invError);
        }
      }

      console.log(`[RECIPE LIBRARY] Suggestions request: ${pantryItems.length} pantry items, lang=${language}`);

      // Short-TTL cache: absorbs screen remounts / client retries that fire the
      // same suggestions request in quick succession, without freezing variety
      // for long (the "another suggestion" flow grows excludeIds, busting the key).
      const suggestionsKey = `recipes:suggest:${JSON.stringify({
        p: [...pantryItems].map(s => s.toLowerCase()).sort(),
        x: [...excludeIds].sort(),
        l: parseInt(String(limit)),
        lang: language,
      })}`;

      const formattedRecipes = await cached(suggestionsKey, 60, async () => {
        // Get suggestions
        const suggestions = await recipeLibraryService.getSuggestions(
          pantryItems,
          language,
          excludeIds,
          parseInt(String(limit))
        );

        // Format recipes for frontend and validate they have truthful data
        const formatted = suggestions
          .filter((recipe: RecipeLibraryItem) => {
            const hasValidTitle = recipe.title &&
              recipe.title.length >= 5 &&
              recipe.title !== 'Untitled Recipe' &&
              !recipe.title.toLowerCase().includes('placeholder');
            const hasValidIngredients = Array.isArray(recipe.ingredients) &&
              recipe.ingredients.length >= 3;
            const hasValidSteps = Array.isArray(recipe.steps) &&
              recipe.steps.length >= 3;
            return hasValidTitle && hasValidIngredients && hasValidSteps;
          })
          .map(formatRecipeForFrontend);
        return Promise.all(formatted.map((r: any) => addCostToRecipe(r)));
      });

      res.json({
        success: true,
        data: {
          recipes: formattedRecipes,
          pantryItemCount: pantryItems.length,
          excludedCount: excludeIds.length,
          searchType: 'library-suggestions',
        },
      });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] Suggestions error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get suggestions',
      });
    }
  },

  /**
   * Get a single recipe by ID with strict schema
   * GET /api/recipes/library/:id
   * Query params:
   *   - lang: language code for translations (default 'en')
   * 
   * Returns strict schema:
   *   - title (string)
   *   - shortDescription (string, max ~240 chars)
   *   - meta: prepTimeMin, cookTimeMin, totalTimeMin, servings, cuisine, mealType, dietTags
   *   - ingredients: array of { quantity, unit, item, note? }
   *   - steps: array of { index, text }
   *   - tips: string[] optional (max 3)
   *   - allergens: string[] optional
   */
  getRecipeById: async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { lang } = req.query;

      // Resolve language from query param or user settings
      let language: SupportedLanguageCode;
      if (lang && isSupportedLanguage(String(lang))) {
        language = String(lang) as SupportedLanguageCode;
      } else {
        const resolved = await resolveLanguage(req);
        language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      }
      console.log(`[RECIPE LIBRARY] Get recipe ${id} in ${language}`);

      let recipe = await cached(
        `recipe:${id}:${language}`,
        600,
        () => recipeLibraryService.getRecipeById(id, language),
      );

      if (!recipe) {
        return res.status(404).json({
          success: false,
          message: 'Recipe not found',
        });
      }

      // Validate recipe has truthful, real data (not placeholders)
      const check = checkServable(recipe);
      if (isOpenable(check) && !isServable(check)) {
        // Real recipe, doubtful figures: open it without the figures (3 Dec 2026).
        console.warn(`[RECIPE LIBRARY] Recipe ${id} served without figures:`, check);
        if (!check.hasValidNutrition) {
          recipe = { ...recipe, calories: null, protein: null, carbs: null, fats: null, calories_per_100g: null, protein_per_100g: null, carbs_per_100g: null, fats_per_100g: null } as typeof recipe;
        }
      } else if (!isServable(check)) {
        console.warn(`[RECIPE LIBRARY] Recipe ${id} failed validation:`, check);
        return res.status(404).json({
          success: false,
          message: 'Recipe data is incomplete or invalid',
        });
      }

      // Format for frontend with strict schema and real price per serving
      const formattedRecipe = await addCostToRecipe(formatRecipeForFrontend(recipe));
      
      // Add strict schema fields
      const strictRecipe = {
        ...formattedRecipe,
        // Strict schema fields
        shortDescription: truncateDescription(recipe.description, 240),
        meta: {
          prepTimeMin: recipe.prep_time_minutes || 0,
          cookTimeMin: recipe.cook_time_minutes || 0,
          totalTimeMin: (recipe.prep_time_minutes || 0) + (recipe.cook_time_minutes || 0),
          servings: recipe.servings || 4,
          cuisine: normalizeDisplayText(recipe.cuisine),
          mealType: normalizeDisplayText(recipe.meal_type),
          dietTags: recipe.diet_type ? [normalizeDisplayText(recipe.diet_type)] : [],
        },
        // Normalized ingredients
        ingredients: normalizeIngredients(recipe.ingredients, EDITORIAL_RECIPE_IDS.has(recipe.id)),
        // Normalized steps
        steps: normalizeSteps(recipe.steps),
        // Optional fields
        tips: extractTips(recipe.tags),
        allergens: storedAllergens(recipe.allergens, EDITORIAL_RECIPE_IDS.has(recipe.id)) ?? extractAllergens(recipe.ingredients, recipe.tags),
        // Language info
        language,
        isTranslated: recipe.is_translated,
      };

      res.json({
        success: true,
        data: strictRecipe,
      });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] Get recipe error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get recipe',
      });
    }
  },

  /**
   * Get recipe count for statistics
   * GET /api/recipes/library/count
   */
  getRecipeCount: async (_req: AuthRequest, res: Response) => {
    try {
      const count = await recipeLibraryService.getRecipeCount();

      res.json({
        success: true,
        data: { count },
      });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] Count error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get recipe count',
      });
    }
  },

  /**
   * Get cluster variants for a recipe
   * GET /api/recipes/library/:id/variants
   * Returns other variations of the same dish
   */
  getClusterVariants: async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { limit = '10' } = req.query;

      console.log(`[RECIPE LIBRARY] Get cluster variants for recipe ${id}`);

      const result = await recipeLibraryService.getClusterVariants(
        id,
        parseInt(String(limit))
      );

      res.json({
        success: true,
        data: result,
      });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] Cluster variants error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get cluster variants',
      });
    }
  },

  /**
   * Get tier statistics for dashboard
   * GET /api/recipes/library/stats
   */
  getTierStats: async (_req: AuthRequest, res: Response) => {
    try {
      const stats = await recipeLibraryService.getTierStats();

      res.json({
        success: true,
        data: stats,
      });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] Stats error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get tier stats',
      });
    }
  },

  /**
   * Which of these recipes the member may be shown, by the same allergen gate as search.
   * GET /api/recipes/library/allergen-safe?ids=id1,id2
   * Collections read recipes straight from the database, so they ask here (27 Nov 2026).
   */
  getAllergenSafeIds: async (req: AuthRequest, res: Response) => {
    try {
      const ids = String(req.query.ids ?? '')
        .split(',')
        .map((id) => id.trim())
        .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
        .slice(0, 200);
      if (ids.length === 0) return res.json({ success: true, data: { safe: [], withheld: 0, allergens: [] } });
      const { data, error } = await supabase.from('recipes_core').select('id, ingredients').in('id', ids);
      if (error) throw error;
      const gate = await allergenGate(req.user?.id, (data ?? []).map((r: any) => ({ id: r.id, ingredients: r.ingredients })));
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, data: { safe: gate.recipes.map((r: any) => r.id), withheld: gate.withheld, allergens: gate.allergens } });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] allergen-safe failed:', error?.message);
      return res.status(500).json({ success: false, message: 'Failed to check allergens' });
    }
  },

  /**
   * Get multiple recipes by IDs
   * GET /api/recipes/library/by-ids?ids=id1,id2,id3&lang=en
   * Used for loading favorite recipes
   */
  getRecipesByIds: async (req: AuthRequest, res: Response) => {
    try {
      const startTime = Date.now();
      const { ids, lang } = req.query;

      if (!ids || typeof ids !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Missing required parameter: ids',
        });
      }

      const recipeIds = ids.split(',').map(id => id.trim()).filter(Boolean);
      
      if (recipeIds.length === 0) {
        return res.json({
          success: true,
          data: { recipes: [] },
        });
      }

      // Limit to 100 recipes per request
      const limitedIds = recipeIds.slice(0, 100);

      // Resolve language from query param or user settings. i18next reports
      // Ukrainian as ISO 'uk'; the library's own code for it is 'ua' (8 Oct).
      const requestedLang = lang === 'uk' ? 'ua' : lang;
      let language: SupportedLanguageCode;
      if (requestedLang && isSupportedLanguage(String(requestedLang))) {
        language = String(requestedLang) as SupportedLanguageCode;
      } else {
        const resolved = await resolveLanguage(req);
        language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      }

      console.log(`[RECIPE LIBRARY] Get ${limitedIds.length} recipes by IDs in ${language}`);

      // One at a time this was 16 × ~200 ms on every app start. Capped so a
      // 100-id request cannot take every pooled connection at once.
      const fetched = await mapLimit(limitedIds, BY_IDS_CONCURRENCY, async (id) => {
        try {
          return await recipeLibraryService.getRecipeById(id, language);
        } catch (err) {
          console.warn(`[RECIPE LIBRARY] Failed to fetch recipe ${id}:`, err);
          return null;
        }
      });
      const recipes: any[] = fetched.filter(Boolean);

      // Format recipes for frontend
      const formatted = recipes
        .filter((recipe: RecipeLibraryItem) => {
          const hasValidTitle = recipe.title && 
            recipe.title.length >= 5 && 
            recipe.title !== 'Untitled Recipe' &&
            !recipe.title.toLowerCase().includes('placeholder');
          const hasValidIngredients = Array.isArray(recipe.ingredients) && 
            recipe.ingredients.length >= 3;
          // Same reason as the single-recipe route: a two-step recipe is real,
          // and dropping it here leaves the caller with a stale name.
          const hasValidSteps = Array.isArray(recipe.steps) && 
            recipe.steps.length >= 1;
          return hasValidTitle && hasValidIngredients && hasValidSteps;
        })
        .map(formatRecipeForFrontend);
      const formattedRecipes = await Promise.all(formatted.map((r: any) => addCostToRecipe(r)));

      const queryTime = Date.now() - startTime;
      console.log(`[RECIPE LIBRARY] Fetched ${formattedRecipes.length} recipes by IDs in ${queryTime}ms`);

      res.json({
        success: true,
        data: {
          recipes: formattedRecipes,
          requestedCount: limitedIds.length,
          returnedCount: formattedRecipes.length,
          language,
        },
      });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] Get recipes by IDs error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get recipes by IDs',
      });
    }
  },

  /**
   * Quality sample for auditing: title + primary image URL + description snippet (lux / Apple 2026 style check)
   * GET /api/recipes/library/quality-sample?n=20
   */
  getQualitySample: async (req: AuthRequest, res: Response) => {
    try {
      const n = Math.min(parseInt(String(req.query.n || '20')) || 20, 100);
      const { data: recipes } = await supabase
        .from('recipes_core')
        .select('id, title, description, meal_type, cuisine, image_url, matched_image_id')
        .order('quality_score', { ascending: false })
        .limit(n);

      if (!recipes?.length) {
        return res.json({ success: true, data: [] });
      }

      const matchedIds = recipes.map((r: any) => r.matched_image_id).filter(Boolean);
      let matchedMap: Record<string, { url_full: string; match_score?: number; author_name?: string; source_url?: string; license_type?: string; attribution_required?: boolean }> = {};
      if (matchedIds.length > 0) {
        const { data: imgs } = await supabase
          .from('recipe_images_matched')
          .select('id, url_full, match_score, author_name, source_url, license_type, attribution_required')
          .in('id', matchedIds)
          .gte('match_score', 45);
        if (imgs) {
          matchedMap = imgs.reduce((acc: any, img: any) => {
            acc[img.id] = img;
            return acc;
          }, {});
        }
      }

      const snippetLen = 120;
      const sample = recipes.map((r: any) => {
        const matched = r.matched_image_id ? matchedMap[r.matched_image_id] : null;
        const primary = getPrimaryRecipeImage({
          recipeId: r.id,
          title: r.title || '',
          meal_type: r.meal_type,
          cuisine: r.cuisine,
          matchedImage: matched || undefined,
          recipeImageUrl: r.image_url,
        });
        return {
          id: r.id,
          title: cleanText(r.title),
          description_snippet: truncateDescription(r.description, snippetLen),
          image_url: primary.url,
        };
      });

      res.json({ success: true, data: sample });
    } catch (error: any) {
      console.error('[RECIPE LIBRARY] Quality sample error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get quality sample',
      });
    }
  },
};
