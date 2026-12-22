/**
 * Recipe Patch Service (Backend)
 * 
 * Deterministic recipe patching — same logic as frontend/src/utils/recipePatch.ts.
 * Server-side is the source of truth when saving to DB.
 * Zero AI calls. Pure functions only.
 */

// ─── Types (mirrored from frontend) ─────────────────────────────────────────

export interface RecipeDiffReplaced {
  from: string;
  to: string;
  match_mode?: 'exact' | 'contains';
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
  step: number;
  text: string;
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
  [key: string]: any;
}

export interface PatchResult {
  recipe: PatchableRecipe;
  warnings: string[];
}

// ─── Unicode-aware word boundary matching ────────────────────────────────────

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildIngredientRegex(name: string, caseInsensitive = true): RegExp {
  const escaped = escapeRegex(name.trim());
  const pattern = `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`;
  return new RegExp(pattern, caseInsensitive ? 'giu' : 'gu');
}

function basicPluralForm(name: string): string | null {
  const trimmed = name.trim();
  if (/s$/i.test(trimmed)) return null;
  if (!/^[\p{Script=Latin}\s\-']+$/u.test(trimmed)) return null;
  return trimmed + 's';
}

// ─── Step text cleanup ───────────────────────────────────────────────────────

function cleanupStepText(text: string): string {
  let result = text;
  result = result.replace(/\s{2,}/g, ' ');
  result = result.replace(/,(\s*,)+/g, ',');
  result = result.replace(/,\s*,/g, ',');
  result = result.replace(/^\s*,\s*/g, '');
  result = result.replace(/,\s*\./g, '.');
  result = result.replace(/\.{2,}/g, '.');
  result = result.trim();
  return result;
}

function isNearEmptyStep(text: string): boolean {
  const stripped = text.replace(/[\s.,;:!?\-—–()[\]{}'"]/g, '').trim();
  return stripped.length <= 2;
}

// ─── Core patch functions ────────────────────────────────────────────────────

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
      const plural = basicPluralForm(from);
      const pluralRegex = plural ? buildIngredientRegex(plural) : null;
      const toPlural = plural && basicPluralForm(to);

      for (const step of patchedSteps) {
        step.description = step.description.replace(regex, to);
        if (pluralRegex && toPlural) {
          step.description = step.description.replace(pluralRegex, toPlural);
        }
      }
    }
  }

  return { steps: patchedSteps, warnings };
}

function applyRemovals(
  steps: RecipeStep[],
  removals: RecipeDiffRemoved[],
): { steps: RecipeStep[]; warnings: string[] } {
  const warnings: string[] = [];
  const patchedSteps = steps.map(step => ({ ...step }));

  for (const { name } of removals) {
    const regex = buildIngredientRegex(name);
    const plural = basicPluralForm(name);
    const pluralRegex = plural ? buildIngredientRegex(plural) : null;

    for (const step of patchedSteps) {
      const beforeText = step.description;
      
      step.description = step.description.replace(regex, '');
      if (pluralRegex) {
        step.description = step.description.replace(pluralRegex, '');
      }
      
      step.description = cleanupStepText(step.description);
      
      if (beforeText !== step.description && isNearEmptyStep(step.description)) {
        warnings.push(`Step ${step.number} may need review (ingredient "${name}" removed)`);
      }
    }
  }

  return { steps: patchedSteps, warnings };
}

function applyStepInsertions(
  steps: RecipeStep[],
  insertions: RecipeDiffStepInsertion[],
): RecipeStep[] {
  if (insertions.length === 0) return steps;

  const sorted = [...insertions].sort((a, b) => b.step - a.step);
  let result = steps.map(s => ({ ...s }));

  for (const insertion of sorted) {
    const insertIdx = Math.min(insertion.step - 1, result.length);
    const newStep: RecipeStep = {
      number: insertIdx + 1,
      description: insertion.text,
    };
    result.splice(insertIdx, 0, newStep);
  }

  result = result.map((step, idx) => ({
    ...step,
    number: idx + 1,
  }));

  return result;
}

// ─── Main patch function ─────────────────────────────────────────────────────

export function applyRecipePatch(
  recipe: PatchableRecipe,
  diff: RecipeDiff,
): PatchResult {
  const warnings: string[] = [];

  // 1. Patch ingredients list
  let patchedIngredients = [...recipe.ingredients.map(ing => ({ ...ing }))];

  for (const removed of diff.removed) {
    patchedIngredients = patchedIngredients.filter(
      ing => ing.name.toLowerCase() !== removed.name.toLowerCase()
    );
  }

  for (const replaced of diff.replaced) {
    patchedIngredients = patchedIngredients.map(ing => {
      if (ing.name.toLowerCase() === replaced.from.toLowerCase()) {
        return { ...ing, name: replaced.to };
      }
      return ing;
    });
  }

  for (const added of diff.added) {
    patchedIngredients.push({
      name: added.name,
      quantity: added.quantity,
      unit: added.unit,
    });
  }

  // 2. Normalize steps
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

  // 3. Apply replacements
  const replacementResult = applyReplacements(originalSteps, diff.replaced);
  let patchedSteps = replacementResult.steps;
  warnings.push(...replacementResult.warnings);

  // 4. Apply removals (conservative)
  const removalResult = applyRemovals(patchedSteps, diff.removed);
  patchedSteps = removalResult.steps;
  warnings.push(...removalResult.warnings);

  // 5. Apply step insertions
  patchedSteps = applyStepInsertions(patchedSteps, diff.step_insertions);

  // 6. Build patched recipe
  const patchedRecipe: PatchableRecipe = {
    ...recipe,
    ingredients: patchedIngredients,
    steps: patchedSteps,
    instructions: patchedSteps.map(s => s.description),
  };

  return {
    recipe: patchedRecipe,
    warnings,
  };
}
