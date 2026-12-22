/**
 * Structure Repair Module for OCR-era Recipe Text
 * 
 * Handles common issues in historical cookbook OCR:
 * - Recipe boundary detection (separating recipes from TOC, menus, ads)
 * - Ingredients/steps splitting
 * - Unit normalization (old units to modern)
 * - Temperature conversion (F to C, gas marks)
 * - Time normalization
 * - Artifact removal (page numbers, headers, footers)
 */

import * as dotenv from 'dotenv';
dotenv.config();

// Common OCR artifacts to remove
const OCR_ARTIFACTS = [
  /^\d+\s*$/, // Page numbers
  /^page\s+\d+/i,
  /^chapter\s+\d+/i,
  /^section\s+\d+/i,
  /^table\s+of\s+contents/i,
  /^index$/i,
  /^copyright/i,
  /^\*+$/,
  /^-+$/,
  /^=+$/,
  /^\[.*\]$/, // Bracketed annotations
  /^advertisement/i,
  /^menu$/i,
  /^breakfast$/i,
  /^luncheon$/i,
  /^dinner$/i,
  /^supper$/i,
  /^see\s+page/i,
  /^continued\s+on/i,
  /^continued\s+from/i,
];

// Non-recipe section indicators
const NON_RECIPE_INDICATORS = [
  'table of contents',
  'index',
  'preface',
  'introduction',
  'foreword',
  'acknowledgments',
  'bibliography',
  'glossary',
  'appendix',
  'advertisement',
  'menu for',
  'suggested menus',
  'weekly menu',
  'daily menu',
  'marketing list',
  'shopping list',
  'household hints',
  'kitchen tips',
  'about the author',
];

// Recipe title patterns
const RECIPE_TITLE_PATTERNS = [
  /^([A-Z][A-Za-z\s'-]+(?:\s+(?:I{1,3}|IV|V|VI|VII|VIII|IX|X))?)\s*$/,
  /^([A-Z][A-Za-z\s'-]+)\s*\(.*\)\s*$/,
  /^([A-Z][A-Za-z\s'-]+)\s*[-–—]\s*\d+\s*servings?\s*$/i,
];

// Ingredient line patterns
const INGREDIENT_PATTERNS = [
  /^(\d+(?:\/\d+)?)\s*(cups?|tbsp?|tsp?|oz|lb|g|kg|ml|l|pt|qt|gal|stick|clove|head|bunch|can|pkg|package|jar|bottle)\s+(.+)/i,
  /^(\d+(?:\/\d+)?)\s+(.+)/,
  /^(one|two|three|four|five|six|seven|eight|nine|ten|a|an)\s+(.+)/i,
  /^(½|¼|¾|⅓|⅔|⅛)\s+(.+)/,
];

// Step/instruction patterns
const STEP_PATTERNS = [
  /^(\d+)\.\s+(.+)/,
  /^step\s+(\d+)[:.]\s*(.+)/i,
  /^(first|second|third|then|next|finally|lastly)[,:]?\s+(.+)/i,
];

// Old unit conversions
const UNIT_CONVERSIONS: Record<string, { unit: string; multiplier: number }> = {
  'gill': { unit: 'ml', multiplier: 118 },
  'peck': { unit: 'l', multiplier: 8.8 },
  'bushel': { unit: 'l', multiplier: 35.2 },
  'dram': { unit: 'g', multiplier: 1.77 },
  'scruple': { unit: 'g', multiplier: 1.3 },
  'saltspoon': { unit: 'ml', multiplier: 0.5 },
  'dessertspoon': { unit: 'ml', multiplier: 10 },
  'wineglass': { unit: 'ml', multiplier: 60 },
  'teacup': { unit: 'ml', multiplier: 180 },
  'coffeecup': { unit: 'ml', multiplier: 120 },
  'tumbler': { unit: 'ml', multiplier: 240 },
  'breakfast cup': { unit: 'ml', multiplier: 280 },
};

// Temperature patterns
const TEMP_PATTERNS = [
  /(\d+)\s*°?\s*F(?:ahrenheit)?/gi,
  /(\d+)\s*degrees?\s*F(?:ahrenheit)?/gi,
  /gas\s+mark\s+(\d+)/gi,
  /regulo\s+(\d+)/gi,
  /moderate\s+oven/gi,
  /hot\s+oven/gi,
  /slow\s+oven/gi,
  /very\s+hot\s+oven/gi,
];

// Gas mark to Celsius
const GAS_MARK_TO_C: Record<number, number> = {
  1: 140, 2: 150, 3: 170, 4: 180, 5: 190,
  6: 200, 7: 220, 8: 230, 9: 240, 10: 260,
};

// Descriptive temperatures
const DESCRIPTIVE_TEMPS: Record<string, number> = {
  'slow oven': 150,
  'moderate oven': 180,
  'hot oven': 200,
  'very hot oven': 230,
  'cool oven': 120,
  'warm oven': 100,
};

export interface RepairedRecipe {
  title: string;
  description: string;
  ingredients: Array<{ name: string; quantity: number; unit: string; raw: string }>;
  steps: Array<{ number: number; description: string }>;
  prepTime?: number;
  cookTime?: number;
  servings?: number;
  confidence: number; // 0-100 confidence in repair quality
  repairNotes: string[];
}

export interface RepairResult {
  recipes: RepairedRecipe[];
  skippedSections: number;
  totalSections: number;
  avgConfidence: number;
}

/**
 * Check if a line is an OCR artifact
 */
function isOcrArtifact(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0) return true;
  if (trimmed.length < 3) return true;
  
  return OCR_ARTIFACTS.some(pattern => pattern.test(trimmed));
}

/**
 * Check if a section is likely not a recipe
 */
function isNonRecipeSection(text: string): boolean {
  const lower = text.toLowerCase();
  return NON_RECIPE_INDICATORS.some(indicator => lower.includes(indicator));
}

/**
 * Check if a line looks like a recipe title
 */
function isRecipeTitle(line: string): boolean {
  const trimmed = line.trim();
  
  // Too short or too long
  if (trimmed.length < 3 || trimmed.length > 100) return false;
  
  // All caps or title case
  const isAllCaps = trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);
  const isTitleCase = /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*/.test(trimmed);
  
  // Check against patterns
  const matchesPattern = RECIPE_TITLE_PATTERNS.some(p => p.test(trimmed));
  
  // Contains common recipe words
  const hasRecipeWord = /\b(cake|pie|soup|salad|bread|roast|baked|fried|stew|sauce|pudding|cookies?|biscuits?)\b/i.test(trimmed);
  
  return (isAllCaps || isTitleCase || matchesPattern) && (matchesPattern || hasRecipeWord);
}

/**
 * Check if a line looks like an ingredient
 */
function isIngredientLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3) return false;
  
  return INGREDIENT_PATTERNS.some(p => p.test(trimmed));
}

/**
 * Check if a line looks like a step/instruction
 */
function isStepLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 10) return false;
  
  // Contains cooking verbs
  const hasCookingVerb = /\b(mix|stir|add|pour|bake|cook|heat|boil|simmer|fry|roast|blend|whisk|fold|knead|roll|spread|serve|garnish|chill|refrigerate|freeze|let|allow|place|put|remove|drain|strain|chop|dice|slice|mince|grate|peel|core|seed|trim|wash|rinse|dry|pat|season|salt|pepper|taste|adjust)\b/i.test(trimmed);
  
  return hasCookingVerb || STEP_PATTERNS.some(p => p.test(trimmed));
}

/**
 * Parse an ingredient line
 */
function parseIngredient(line: string): { name: string; quantity: number; unit: string; raw: string } | null {
  const trimmed = line.trim();
  
  for (const pattern of INGREDIENT_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) {
      let quantity = 1;
      let unit = '';
      let name = '';
      
      if (match.length === 4) {
        // Pattern with quantity, unit, name
        quantity = parseFraction(match[1]);
        unit = normalizeUnit(match[2]);
        name = match[3].trim();
      } else if (match.length === 3) {
        // Pattern with quantity, name (no unit)
        quantity = parseFraction(match[1]);
        name = match[2].trim();
      }
      
      if (name) {
        return { name, quantity, unit, raw: trimmed };
      }
    }
  }
  
  // Fallback: treat whole line as ingredient name
  return { name: trimmed, quantity: 1, unit: '', raw: trimmed };
}

/**
 * Parse fraction string to number
 */
function parseFraction(str: string): number {
  const fractionMap: Record<string, number> = {
    '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 0.33, '⅔': 0.67, '⅛': 0.125,
    'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
    'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10,
    'a': 1, 'an': 1,
  };
  
  const lower = str.toLowerCase().trim();
  if (fractionMap[lower] !== undefined) {
    return fractionMap[lower];
  }
  
  // Handle "1/2" style fractions
  if (str.includes('/')) {
    const [num, denom] = str.split('/').map(Number);
    if (!isNaN(num) && !isNaN(denom) && denom !== 0) {
      return num / denom;
    }
  }
  
  const parsed = parseFloat(str);
  return isNaN(parsed) ? 1 : parsed;
}

/**
 * Normalize unit to standard abbreviation
 */
function normalizeUnit(unit: string): string {
  const lower = unit.toLowerCase().trim();
  
  // Check for old unit conversions
  if (UNIT_CONVERSIONS[lower]) {
    return UNIT_CONVERSIONS[lower].unit;
  }
  
  // Standard normalizations
  const unitMap: Record<string, string> = {
    'cup': 'cup', 'cups': 'cup', 'c': 'cup',
    'tablespoon': 'tbsp', 'tablespoons': 'tbsp', 'tbsp': 'tbsp', 'tbs': 'tbsp', 't': 'tbsp',
    'teaspoon': 'tsp', 'teaspoons': 'tsp', 'tsp': 'tsp',
    'ounce': 'oz', 'ounces': 'oz', 'oz': 'oz',
    'pound': 'lb', 'pounds': 'lb', 'lb': 'lb', 'lbs': 'lb',
    'gram': 'g', 'grams': 'g', 'g': 'g',
    'kilogram': 'kg', 'kilograms': 'kg', 'kg': 'kg',
    'milliliter': 'ml', 'milliliters': 'ml', 'ml': 'ml',
    'liter': 'l', 'liters': 'l', 'l': 'l',
    'pint': 'pt', 'pints': 'pt', 'pt': 'pt',
    'quart': 'qt', 'quarts': 'qt', 'qt': 'qt',
    'gallon': 'gal', 'gallons': 'gal', 'gal': 'gal',
    'stick': 'stick', 'sticks': 'stick',
    'clove': 'clove', 'cloves': 'clove',
    'head': 'head', 'heads': 'head',
    'bunch': 'bunch', 'bunches': 'bunch',
    'can': 'can', 'cans': 'can',
    'package': 'pkg', 'packages': 'pkg', 'pkg': 'pkg',
    'jar': 'jar', 'jars': 'jar',
    'bottle': 'bottle', 'bottles': 'bottle',
  };
  
  return unitMap[lower] || lower;
}

/**
 * Convert temperature to Celsius
 */
function normalizeTemperature(text: string): string {
  let result = text;
  
  // Convert Fahrenheit to Celsius
  result = result.replace(/(\d+)\s*°?\s*F(?:ahrenheit)?/gi, (_, f) => {
    const c = Math.round((parseInt(f) - 32) * 5 / 9);
    return `${c}°C`;
  });
  
  result = result.replace(/(\d+)\s*degrees?\s*F(?:ahrenheit)?/gi, (_, f) => {
    const c = Math.round((parseInt(f) - 32) * 5 / 9);
    return `${c}°C`;
  });
  
  // Convert gas marks
  result = result.replace(/gas\s+mark\s+(\d+)/gi, (_, mark) => {
    const c = GAS_MARK_TO_C[parseInt(mark)] || 180;
    return `${c}°C`;
  });
  
  result = result.replace(/regulo\s+(\d+)/gi, (_, mark) => {
    const c = GAS_MARK_TO_C[parseInt(mark)] || 180;
    return `${c}°C`;
  });
  
  // Convert descriptive temperatures
  for (const [desc, temp] of Object.entries(DESCRIPTIVE_TEMPS)) {
    const regex = new RegExp(desc, 'gi');
    result = result.replace(regex, `${temp}°C`);
  }
  
  return result;
}

/**
 * Extract time from text
 */
function extractTime(text: string): { prepTime?: number; cookTime?: number } {
  const result: { prepTime?: number; cookTime?: number } = {};
  
  // Look for prep time
  const prepMatch = text.match(/prep(?:aration)?\s*(?:time)?[:\s]+(\d+)\s*(min(?:ute)?s?|hour?s?)/i);
  if (prepMatch) {
    let time = parseInt(prepMatch[1]);
    if (prepMatch[2].toLowerCase().startsWith('hour')) {
      time *= 60;
    }
    result.prepTime = time;
  }
  
  // Look for cook time
  const cookMatch = text.match(/cook(?:ing)?\s*(?:time)?[:\s]+(\d+)\s*(min(?:ute)?s?|hour?s?)/i);
  if (cookMatch) {
    let time = parseInt(cookMatch[1]);
    if (cookMatch[2].toLowerCase().startsWith('hour')) {
      time *= 60;
    }
    result.cookTime = time;
  }
  
  // Look for bake time
  const bakeMatch = text.match(/bake\s*(?:for)?\s*(\d+)\s*(min(?:ute)?s?|hour?s?)/i);
  if (bakeMatch && !result.cookTime) {
    let time = parseInt(bakeMatch[1]);
    if (bakeMatch[2].toLowerCase().startsWith('hour')) {
      time *= 60;
    }
    result.cookTime = time;
  }
  
  return result;
}

/**
 * Extract servings from text
 */
function extractServings(text: string): number | undefined {
  const match = text.match(/(?:serves?|servings?|makes?|yields?)[:\s]+(\d+)/i);
  if (match) {
    return parseInt(match[1]);
  }
  return undefined;
}

/**
 * Repair a single recipe section
 */
function repairRecipeSection(text: string): RepairedRecipe | null {
  const lines = text.split('\n').map(l => l.trim()).filter(l => !isOcrArtifact(l));
  
  if (lines.length < 3) return null;
  if (isNonRecipeSection(text)) return null;
  
  const repairNotes: string[] = [];
  let confidence = 100;
  
  // Find title
  let title = '';
  let titleIndex = -1;
  
  for (let i = 0; i < Math.min(5, lines.length); i++) {
    if (isRecipeTitle(lines[i])) {
      title = lines[i];
      titleIndex = i;
      break;
    }
  }
  
  if (!title) {
    // Use first non-empty line as title
    title = lines[0];
    titleIndex = 0;
    repairNotes.push('Title guessed from first line');
    confidence -= 20;
  }
  
  // Separate ingredients and steps
  const ingredients: Array<{ name: string; quantity: number; unit: string; raw: string }> = [];
  const steps: Array<{ number: number; description: string }> = [];
  let description = '';
  
  let inIngredients = false;
  let inSteps = false;
  let stepNumber = 1;
  
  for (let i = titleIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    
    // Check for section headers
    if (/^ingredients?[:\s]*$/i.test(line)) {
      inIngredients = true;
      inSteps = false;
      continue;
    }
    
    if (/^(?:method|directions?|instructions?|steps?)[:\s]*$/i.test(line)) {
      inIngredients = false;
      inSteps = true;
      continue;
    }
    
    // Parse based on content
    if (isIngredientLine(line) && !inSteps) {
      inIngredients = true;
      const parsed = parseIngredient(line);
      if (parsed) {
        ingredients.push(parsed);
      }
    } else if (isStepLine(line) || inSteps) {
      inSteps = true;
      inIngredients = false;
      
      // Clean and normalize the step
      let stepText = normalizeTemperature(line);
      
      // Remove step numbers if present
      stepText = stepText.replace(/^(\d+)\.\s+/, '');
      stepText = stepText.replace(/^step\s+\d+[:.]\s*/i, '');
      
      if (stepText.length > 10) {
        steps.push({ number: stepNumber++, description: stepText });
      }
    } else if (!inIngredients && !inSteps && i < titleIndex + 3) {
      // Might be description
      if (line.length > 20 && !isIngredientLine(line)) {
        description = line;
      }
    }
  }
  
  // Validate
  if (ingredients.length < 2) {
    repairNotes.push('Few ingredients detected');
    confidence -= 30;
  }
  
  if (steps.length < 1) {
    repairNotes.push('No steps detected');
    confidence -= 40;
  }
  
  // Extract times and servings
  const times = extractTime(text);
  const servings = extractServings(text);
  
  // Too low confidence
  if (confidence < 30) {
    return null;
  }
  
  return {
    title: title.replace(/\s+/g, ' ').trim(),
    description,
    ingredients,
    steps,
    prepTime: times.prepTime,
    cookTime: times.cookTime,
    servings,
    confidence,
    repairNotes,
  };
}

/**
 * Detect recipe boundaries in a document
 */
function detectRecipeBoundaries(text: string): string[] {
  const sections: string[] = [];
  const lines = text.split('\n');
  
  let currentSection: string[] = [];
  let lastTitleIndex = -1;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // Skip artifacts
    if (isOcrArtifact(line)) {
      continue;
    }
    
    // Check if this looks like a new recipe title
    if (isRecipeTitle(line) && i > lastTitleIndex + 3) {
      // Save previous section if it has content
      if (currentSection.length > 3) {
        sections.push(currentSection.join('\n'));
      }
      currentSection = [line];
      lastTitleIndex = i;
    } else {
      currentSection.push(line);
    }
  }
  
  // Don't forget the last section
  if (currentSection.length > 3) {
    sections.push(currentSection.join('\n'));
  }
  
  return sections;
}

/**
 * Main repair function for a document
 */
export function repairDocument(text: string): RepairResult {
  const sections = detectRecipeBoundaries(text);
  const recipes: RepairedRecipe[] = [];
  let skippedSections = 0;
  
  for (const section of sections) {
    const repaired = repairRecipeSection(section);
    if (repaired) {
      recipes.push(repaired);
    } else {
      skippedSections++;
    }
  }
  
  const avgConfidence = recipes.length > 0
    ? recipes.reduce((sum, r) => sum + r.confidence, 0) / recipes.length
    : 0;
  
  return {
    recipes,
    skippedSections,
    totalSections: sections.length,
    avgConfidence: Math.round(avgConfidence),
  };
}

/**
 * Repair a single recipe text
 */
export function repairRecipe(text: string): RepairedRecipe | null {
  return repairRecipeSection(text);
}

// Export utilities for testing
export {
  isOcrArtifact,
  isNonRecipeSection,
  isRecipeTitle,
  isIngredientLine,
  isStepLine,
  parseIngredient,
  normalizeUnit,
  normalizeTemperature,
  extractTime,
  extractServings,
};
