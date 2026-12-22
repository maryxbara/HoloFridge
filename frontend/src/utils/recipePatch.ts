/**
 * Deterministic Recipe Patch Engine
 * 
 * Pure functions for patching recipe steps based on ingredient changes.
 * Zero AI calls. Same logic runs on both client (instant preview) and server (source of truth).
 *
 * Rules:
 * - Replace: whole-word Unicode-aware replacement in step text
 * - Remove: strip ingredient mentions from steps, clean up whitespace/punctuation, never delete steps
 * - Add: insert user-provided text at specified step number
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export interface RecipeDiffReplaced {
  from: string;
  to: string;
  match_mode?: 'exact' | 'contains'; // default: 'exact'
}

export interface RecipeDiffAdded {
  name: string;
  quantity: number;
  unit: string;
}

export interface RecipeDiffRemoved {
  name: string;
}

export interface RecipeDiffStepInsertion {
  step: number;   // 1-based step number to insert BEFORE (or at end if > steps.length)
  text: string;   // fully resolved text, e.g. "Add cucumbers."
}

export interface RecipeDiff {
  replaced: RecipeDiffReplaced[];
  added: RecipeDiffAdded[];
  removed: RecipeDiffRemoved[];
  step_insertions: RecipeDiffStepInsertion[];
}

export interface RecipeIngredient {
  name: string;
  quantity: number;
  unit: string;
  available?: boolean;
}

export interface RecipeStep {
  number: number;
  description: string;
}

export interface PatchableRecipe {
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  instructions?: string[];
  [key: string]: any; // pass-through for all other fields
}

export interface PatchResult {
  recipe: PatchableRecipe;
  warnings: string[];
}

// ─── Unicode-aware word boundary matching ────────────────────────────────────

/**
 * Escape special regex characters in a string.
 */
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a Unicode-aware "whole word" regex for an ingredient name.
 * 
 * Unlike \b, this works correctly for:
 * - Cyrillic (Russian, Ukrainian)
 * - Accented Latin characters (French, German, Romanian)
 * - Hyphenated words
 * - Apostrophes in ingredient names
 * 
 * Matches `name` only when the character before and after is NOT a Unicode letter or digit.
 */
function buildIngredientRegex(name: string, caseInsensitive = true): RegExp {
  const escaped = escapeRegex(name.trim());
  // Lookbehind: not preceded by a Unicode letter/digit
  // Lookahead: not followed by a Unicode letter/digit
  const pattern = `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`;
  return new RegExp(pattern, caseInsensitive ? 'giu' : 'gu');
}

/**
 * Build a "prefix" regex for an ingredient word that also matches
 * Slavic declension forms (e.g., нут → нуту, нутом, нутів).
 * Matches the word at a word boundary start, followed by 0-4 optional letters.
 */
function buildIngredientPrefixRegex(name: string, caseInsensitive = true): RegExp {
  const escaped = escapeRegex(name.trim());
  // Match word at start boundary, allow 0-4 trailing letters for declension suffixes
  const pattern = `(?<![\\p{L}\\p{N}])${escaped}[\\p{L}]{0,4}(?![\\p{L}\\p{N}])`;
  return new RegExp(pattern, caseInsensitive ? 'giu' : 'gu');
}

/**
 * Try to build a basic plural form for Latin-script languages.
 * Returns null if already ends with 's' or if the name uses non-Latin script.
 */
function basicPluralForm(name: string): string | null {
  const trimmed = name.trim();
  // Skip if already ends with 's', or if name is non-Latin (Cyrillic, etc.)
  if (/s$/i.test(trimmed)) return null;
  // Only attempt plural for Latin-script names
  if (!/^[\p{Script=Latin}\s\-']+$/u.test(trimmed)) return null;
  return trimmed + 's';
}

// ─── Step text cleanup ───────────────────────────────────────────────────────

/**
 * Clean up step text after ingredient removal:
 * - Collapse multiple spaces into one
 * - Remove orphaned commas (", ," or leading/trailing commas in lists)
 * - Remove orphaned "and" / "und" / "и" / "і" / "et" / "y" / "e" / "ir" / "oraz" / "si" at word boundaries
 * - Trim whitespace
 */
function cleanupStepText(text: string): string {
  let result = text;
  
  // Collapse multiple spaces
  result = result.replace(/\s{2,}/g, ' ');
  
  // Remove orphaned commas: ", ," -> ","  or  ",,," -> ","
  result = result.replace(/,(\s*,)+/g, ',');
  
  // Remove leading comma after sentence starters (e.g., "Add , salt" -> "Add salt")
  result = result.replace(/,\s*,/g, ',');
  
  // Remove comma at start of text or after common step starters
  result = result.replace(/^\s*,\s*/g, '');
  
  // Remove trailing comma before period
  result = result.replace(/,\s*\./g, '.');
  
  // Remove double periods
  result = result.replace(/\.{2,}/g, '.');
  
  // Trim
  result = result.trim();
  
  return result;
}

/**
 * Check if a step has become "near-empty" after cleanup.
 * A step is near-empty if it contains only whitespace, punctuation, or very short conjunctions.
 */
function isNearEmptyStep(text: string): boolean {
  // Remove all punctuation and whitespace, see what's left
  const stripped = text.replace(/[\s.,;:!?\-—–()[\]{}'"]/g, '').trim();
  // If 2 chars or fewer remain, it's near-empty
  return stripped.length <= 2;
}

// ─── Core patch functions ────────────────────────────────────────────────────

/**
 * Apply replacements to step descriptions.
 * For each replaced ingredient, find whole-word matches and substitute.
 */
function applyReplacements(
  steps: RecipeStep[],
  replacements: RecipeDiffReplaced[],
): { steps: RecipeStep[]; warnings: string[] } {
  const warnings: string[] = [];
  const patchedSteps = steps.map(step => ({ ...step }));

  for (const { from, to, match_mode } of replacements) {
    const mode = match_mode || 'exact';
    
    if (mode === 'exact') {
      const regex = buildIngredientRegex(from);
      const prefixRegex = buildIngredientPrefixRegex(from);
      const plural = basicPluralForm(from);
      const pluralRegex = plural ? buildIngredientRegex(plural) : null;
      const toPlural = plural && basicPluralForm(to);

      let anyMatched = false;
      for (const step of patchedSteps) {
        const before = step.description;
        // Replace exact name first
        step.description = step.description.replace(regex, to);
        // Then try prefix match for declension forms (нут→нуту, нутом, etc.)
        if (step.description === before) {
          step.description = step.description.replace(prefixRegex, to);
        }
        // Replace plural form if applicable
        if (pluralRegex && toPlural) {
          step.description = step.description.replace(pluralRegex, toPlural);
        }
        if (step.description !== before) anyMatched = true;
      }

      // Fallback: if full name didn't match and ingredient has multiple words,
      // try matching individual significant words (>= 3 chars) from the name.
      // This handles cases like "Сухий нут" where steps only say "нут"/"нуту".
      if (!anyMatched) {
        const words = from.split(/\s+/).filter(w => w.length >= 3);
        for (const word of words) {
          const wordRegex = buildIngredientRegex(word);
          const wordPrefixRegex = buildIngredientPrefixRegex(word);
          const wordPlural = basicPluralForm(word);
          const wordPluralRegex = wordPlural ? buildIngredientRegex(wordPlural) : null;
          for (const step of patchedSteps) {
            const before = step.description;
            // Try exact word match first
            step.description = step.description.replace(wordRegex, to);
            // Then try prefix match for declension forms
            if (step.description === before) {
              step.description = step.description.replace(wordPrefixRegex, to);
            }
            if (wordPluralRegex && toPlural) {
              step.description = step.description.replace(wordPluralRegex, toPlural || to);
            }
          }
        }
      }
    }
    // 'contains' mode reserved for future use
  }

  return { steps: patchedSteps, warnings };
}

/**
 * Apply removals to step descriptions.
 * Conservative: never delete steps, only strip mentions and clean up text.
 */
function applyRemovals(
  steps: RecipeStep[],
  removals: RecipeDiffRemoved[],
): { steps: RecipeStep[]; warnings: string[] } {
  const warnings: string[] = [];
  const patchedSteps = steps.map(step => ({ ...step }));

  for (const { name } of removals) {
    const regex = buildIngredientRegex(name);
    const prefixRegex = buildIngredientPrefixRegex(name);
    const plural = basicPluralForm(name);
    const pluralRegex = plural ? buildIngredientRegex(plural) : null;

    for (const step of patchedSteps) {
      const beforeText = step.description;
      
      // Remove exact mentions
      step.description = step.description.replace(regex, '');
      // Also remove declension forms (prefix match)
      step.description = step.description.replace(prefixRegex, '');
      if (pluralRegex) {
        step.description = step.description.replace(pluralRegex, '');
      }
      
      // Clean up resulting text
      step.description = cleanupStepText(step.description);
      
      // Check if step became near-empty
      if (beforeText !== step.description && isNearEmptyStep(step.description)) {
        warnings.push(`Step ${step.number} may need review (ingredient "${name}" removed)`);
      }
    }
  }

  return { steps: patchedSteps, warnings };
}

/**
 * Apply step insertions for added ingredients.
 * Inserts new steps at specified positions, shifts subsequent step numbers.
 */
function applyStepInsertions(
  steps: RecipeStep[],
  insertions: RecipeDiffStepInsertion[],
): RecipeStep[] {
  if (insertions.length === 0) return steps;

  // Sort insertions by step number descending so we insert from bottom to top
  // (avoids index shifting issues)
  const sorted = [...insertions].sort((a, b) => b.step - a.step);

  let result = steps.map(s => ({ ...s }));

  for (const insertion of sorted) {
    const insertIdx = Math.min(insertion.step - 1, result.length); // 0-based index
    const newStep: RecipeStep = {
      number: insertIdx + 1,
      description: insertion.text,
    };
    result.splice(insertIdx, 0, newStep);
  }

  // Re-number all steps sequentially
  result = result.map((step, idx) => ({
    ...step,
    number: idx + 1,
  }));

  return result;
}

// ─── Main patch function ─────────────────────────────────────────────────────

/**
 * Apply a complete recipe patch.
 * 
 * @param recipe - The original recipe to patch
 * @param diff - The diff describing ingredient changes
 * @returns PatchResult with the patched recipe and any warnings
 */
export function applyRecipePatch(
  recipe: PatchableRecipe,
  diff: RecipeDiff,
): PatchResult {
  const warnings: string[] = [];

  // 1. Patch ingredients list
  let patchedIngredients = [...recipe.ingredients.map(ing => ({ ...ing }))];

  // Remove ingredients
  for (const removed of diff.removed) {
    patchedIngredients = patchedIngredients.filter(
      ing => ing.name.toLowerCase() !== removed.name.toLowerCase()
    );
  }

  // Replace ingredients
  for (const replaced of diff.replaced) {
    patchedIngredients = patchedIngredients.map(ing => {
      if (ing.name.toLowerCase() === replaced.from.toLowerCase()) {
        return { ...ing, name: replaced.to };
      }
      return ing;
    });
  }

  // Add ingredients
  for (const added of diff.added) {
    patchedIngredients.push({
      name: added.name,
      quantity: added.quantity,
      unit: added.unit,
    });
  }

  // 2. Normalize steps from either format
  let originalSteps: RecipeStep[] = [];
  if (recipe.steps && Array.isArray(recipe.steps)) {
    originalSteps = recipe.steps.map((s: any, idx: number) => ({
      number: s.number || idx + 1,
      description: typeof s === 'string' ? s : (s.description || String(s)),
    }));
  } else if (recipe.instructions && Array.isArray(recipe.instructions)) {
    originalSteps = recipe.instructions.map((text: string, idx: number) => ({
      number: idx + 1,
      description: text,
    }));
  }

  // 3. Apply replacements to steps
  const replacementResult = applyReplacements(originalSteps, diff.replaced);
  let patchedSteps = replacementResult.steps;
  warnings.push(...replacementResult.warnings);

  // 4. Apply removals to steps (conservative)
  const removalResult = applyRemovals(patchedSteps, diff.removed);
  patchedSteps = removalResult.steps;
  warnings.push(...removalResult.warnings);

  // 5. Apply step insertions for added ingredients
  patchedSteps = applyStepInsertions(patchedSteps, diff.step_insertions);

  // 6. Recalculate nutrition from patched ingredients
  const nutrition = recalculateNutritionPer100g(patchedIngredients);

  // 7. Build patched recipe (copy all fields as-is, only change ingredients + steps + nutrition)
  const patchedRecipe: PatchableRecipe = {
    ...recipe,
    ingredients: patchedIngredients,
    steps: patchedSteps,
    // Also update instructions array for compatibility with RecipeDetailScreen
    instructions: patchedSteps.map(s => s.description),
    // Update nutrition if we could calculate it
    ...(nutrition.calories_per_100g != null ? nutrition : {}),
  };

  return {
    recipe: patchedRecipe,
    warnings,
  };
}

/**
 * Compute a diff from original and edited ingredient lists.
 * Returns the replaced/added/removed arrays (step_insertions left empty for user to fill).
 */
export function computeIngredientDiff(
  original: RecipeIngredient[],
  edited: RecipeIngredient[],
): Pick<RecipeDiff, 'replaced' | 'added' | 'removed'> {
  const replaced: RecipeDiffReplaced[] = [];
  const added: RecipeDiffAdded[] = [];
  const removed: RecipeDiffRemoved[] = [];

  const originalNames = new Set(original.map(i => i.name.toLowerCase()));
  const editedNames = new Set(edited.map(i => i.name.toLowerCase()));

  // Track which originals were matched to edits (for replacement detection)
  const matchedOriginals = new Set<string>();
  const matchedEdits = new Set<string>();

  // Find replacements: originals that were explicitly replaced (same index, different name)
  for (let i = 0; i < original.length && i < edited.length; i++) {
    const origName = original[i].name.toLowerCase();
    const editName = edited[i].name.toLowerCase();
    
    if (origName !== editName && !editedNames.has(origName)) {
      // This original ingredient was replaced by a different one at the same position
      replaced.push({ from: original[i].name, to: edited[i].name });
      matchedOriginals.add(origName);
      matchedEdits.add(editName);
    }
  }

  // Find removed: in original but not in edited and not already matched as replaced
  for (const orig of original) {
    const name = orig.name.toLowerCase();
    if (!editedNames.has(name) && !matchedOriginals.has(name)) {
      removed.push({ name: orig.name });
    }
  }

  // Find added: in edited but not in original and not already matched as replaced
  for (const edit of edited) {
    const name = edit.name.toLowerCase();
    if (!originalNames.has(name) && !matchedEdits.has(name)) {
      added.push({ name: edit.name, quantity: edit.quantity, unit: edit.unit });
    }
  }

  return { replaced, added, removed };
}

/**
 * Create an empty diff object.
 */
export function emptyDiff(): RecipeDiff {
  return {
    replaced: [],
    added: [],
    removed: [],
    step_insertions: [],
  };
}

// ─── Client-side Nutrition Calculator ─────────────────────────────────────────

const NUTRITION_DB: Record<string, { cal: number; prot: number; carb: number; fat: number; density?: number }> = {
  'chicken breast': { cal: 165, prot: 31, carb: 0, fat: 3.6 },
  'chicken': { cal: 165, prot: 31, carb: 0, fat: 3.6 },
  'beef': { cal: 250, prot: 26, carb: 0, fat: 17 },
  'pork': { cal: 242, prot: 27, carb: 0, fat: 14 },
  'salmon': { cal: 208, prot: 20, carb: 0, fat: 12 },
  'fish': { cal: 206, prot: 22, carb: 0, fat: 12 },
  'eggs': { cal: 155, prot: 13, carb: 1.1, fat: 11 },
  'egg': { cal: 155, prot: 13, carb: 1.1, fat: 11 },
  'tofu': { cal: 76, prot: 8, carb: 1.9, fat: 4.8 },
  'tomato': { cal: 18, prot: 0.9, carb: 3.9, fat: 0.2 },
  'tomatoes': { cal: 18, prot: 0.9, carb: 3.9, fat: 0.2 },
  'onion': { cal: 40, prot: 1.1, carb: 9.3, fat: 0.1 },
  'garlic': { cal: 149, prot: 6.4, carb: 33, fat: 0.5 },
  'carrot': { cal: 41, prot: 0.9, carb: 10, fat: 0.2 },
  'potato': { cal: 77, prot: 2, carb: 17, fat: 0.1 },
  'potatoes': { cal: 77, prot: 2, carb: 17, fat: 0.1 },
  'spinach': { cal: 23, prot: 2.9, carb: 3.6, fat: 0.4 },
  'broccoli': { cal: 34, prot: 2.8, carb: 7, fat: 0.4 },
  'pepper': { cal: 31, prot: 1, carb: 7, fat: 0.3 },
  'mushrooms': { cal: 22, prot: 3.1, carb: 3.3, fat: 0.3 },
  'zucchini': { cal: 17, prot: 1.2, carb: 3.4, fat: 0.3 },
  'rice': { cal: 130, prot: 2.7, carb: 28, fat: 0.3 },
  'pasta': { cal: 131, prot: 5, carb: 25, fat: 1.1 },
  'bread': { cal: 265, prot: 9, carb: 49, fat: 3.2 },
  'oats': { cal: 389, prot: 17, carb: 66, fat: 6.9 },
  'flour': { cal: 364, prot: 10, carb: 76, fat: 1 },
  'milk': { cal: 42, prot: 3.4, carb: 5, fat: 1, density: 1.03 },
  'cream': { cal: 195, prot: 2.8, carb: 3.6, fat: 19, density: 1.0 },
  'butter': { cal: 717, prot: 0.9, carb: 0.1, fat: 81 },
  'cheese': { cal: 402, prot: 25, carb: 1.3, fat: 33 },
  'yogurt': { cal: 59, prot: 10, carb: 3.6, fat: 0.4, density: 1.03 },
  'olive oil': { cal: 884, prot: 0, carb: 0, fat: 100, density: 0.92 },
  'oil': { cal: 884, prot: 0, carb: 0, fat: 100, density: 0.92 },
  'sugar': { cal: 387, prot: 0, carb: 100, fat: 0 },
  'honey': { cal: 304, prot: 0.3, carb: 82, fat: 0, density: 1.42 },
  'salt': { cal: 0, prot: 0, carb: 0, fat: 0 },
  'water': { cal: 0, prot: 0, carb: 0, fat: 0, density: 1.0 },
  'lemon juice': { cal: 22, prot: 0.4, carb: 6.9, fat: 0.2, density: 1.03 },
  'lemon': { cal: 29, prot: 1.1, carb: 9.3, fat: 0.3 },
  'chickpeas': { cal: 164, prot: 8.9, carb: 27, fat: 2.6 },
  'chickpea': { cal: 164, prot: 8.9, carb: 27, fat: 2.6 },
  'lentils': { cal: 116, prot: 9, carb: 20, fat: 0.4 },
  'beans': { cal: 127, prot: 8.7, carb: 22, fat: 0.5 },
  'tahini': { cal: 595, prot: 17, carb: 21, fat: 54 },
  'nuts': { cal: 607, prot: 20, carb: 20, fat: 54 },
  'avocado': { cal: 160, prot: 2, carb: 9, fat: 15 },
  'banana': { cal: 89, prot: 1.1, carb: 23, fat: 0.3 },
  'apple': { cal: 52, prot: 0.3, carb: 14, fat: 0.2 },
  'cucumber': { cal: 15, prot: 0.7, carb: 3.6, fat: 0.1 },
  'lettuce': { cal: 15, prot: 1.4, carb: 2.9, fat: 0.2 },
  'corn': { cal: 86, prot: 3.3, carb: 19, fat: 1.4 },
  'peanut butter': { cal: 588, prot: 25, carb: 20, fat: 50 },
  'nutella': { cal: 539, prot: 6.3, carb: 57, fat: 31 },
  'chocolate': { cal: 546, prot: 5, carb: 60, fat: 31 },
  'sour cream': { cal: 193, prot: 2.4, carb: 4.6, fat: 19, density: 1.0 },
  'pineapple': { cal: 50, prot: 0.5, carb: 13, fat: 0.1 },
  'sweet potato': { cal: 86, prot: 1.6, carb: 20, fat: 0.1 },
  'black pepper': { cal: 251, prot: 10, carb: 64, fat: 3.3 },
};

function findNutrition(name: string) {
  const lower = name.toLowerCase().trim();
  if (NUTRITION_DB[lower]) return NUTRITION_DB[lower];
  for (const [key, val] of Object.entries(NUTRITION_DB)) {
    if (lower.includes(key) || key.includes(lower)) return val;
  }
  return null;
}

function toGrams(qty: number, unit: string, name: string): number {
  const u = unit.toLowerCase().trim();
  const density = findNutrition(name)?.density || 1;
  if (!u || u === 'g' || u === 'gram' || u === 'grams') return qty;
  if (u === 'kg' || u === 'kilogram') return qty * 1000;
  if (u === 'ml' || u === 'milliliter' || u === 'milliliters') return qty * density;
  if (u === 'l' || u === 'liter' || u === 'liters') return qty * 1000 * density;
  if (u === 'tbsp' || u === 'tablespoon') return qty * 15 * density;
  if (u === 'tsp' || u === 'teaspoon') return qty * 5 * density;
  if (u === 'cup' || u === 'cups') return qty * 240 * density;
  if (u === 'oz' || u === 'ounce' || u === 'ounces') return qty * 28.35;
  if (u === 'lb' || u === 'pound' || u === 'pounds') return qty * 453.6;
  if (u === 'pcs' || u === 'piece' || u === 'pieces') {
    const n = name.toLowerCase();
    if (n.includes('egg')) return qty * 50;
    if (n.includes('tomato')) return qty * 150;
    if (n.includes('onion')) return qty * 100;
    if (n.includes('potato')) return qty * 200;
    if (n.includes('lemon')) return qty * 60;
    if (n.includes('banana')) return qty * 120;
    if (n.includes('apple')) return qty * 180;
    return qty * 100;
  }
  return qty;
}

/**
 * Recalculate per-100g nutrition from a patched ingredient list.
 * Returns null values if nothing could be calculated.
 */
export function recalculateNutritionPer100g(
  ingredients: RecipeIngredient[],
): { calories_per_100g: number | null; protein_per_100g: number | null; carbs_per_100g: number | null; fats_per_100g: number | null } {
  let totalCal = 0, totalProt = 0, totalCarb = 0, totalFat = 0, totalWeight = 0;
  let matched = 0;

  for (const ing of ingredients) {
    const nutr = findNutrition(ing.name);
    const grams = toGrams(ing.quantity || 0, ing.unit || '', ing.name);
    totalWeight += grams;
    if (!nutr) continue;
    matched++;
    const factor = grams / 100;
    totalCal += nutr.cal * factor;
    totalProt += nutr.prot * factor;
    totalCarb += nutr.carb * factor;
    totalFat += nutr.fat * factor;
  }

  if (matched === 0 || totalWeight <= 0) {
    return { calories_per_100g: null, protein_per_100g: null, carbs_per_100g: null, fats_per_100g: null };
  }

  let cal100 = (totalCal / totalWeight) * 100;
  let prot100 = (totalProt / totalWeight) * 100;
  let carb100 = (totalCarb / totalWeight) * 100;
  let fat100 = (totalFat / totalWeight) * 100;

  // Cap at 500 kcal/100g for mixed dishes
  if (cal100 > 500) {
    const scale = 500 / cal100;
    cal100 = 500;
    prot100 *= scale;
    carb100 *= scale;
    fat100 *= scale;
  }

  const r = (n: number) => Math.round(n * 100) / 100;
  return { calories_per_100g: r(cal100), protein_per_100g: r(prot100), carbs_per_100g: r(carb100), fats_per_100g: r(fat100) };
}
