/**
 * Recipe localization
 *
 * A recipe reaches a screen carrying the text it was written with, and some of
 * the places it comes from keep it long after that language stopped being the
 * one the app is in. A cooking-plan entry is the clearest case: it stores the
 * whole recipe, so a plan a family member added in their language is still in
 * their language when somebody else opens it — title, steps and all, while the
 * ingredient names resolve through the product catalog into the reader's
 * language and nothing else does. The result reads as two languages at once.
 *
 * This asks the backend for the same recipe in the reader's language and hands
 * back a copy with the text replaced. Quantities, units, images and everything
 * numeric are the caller's own; only words come from the answer, and only where
 * the answer lines up with what was sent.
 *
 * Recipes are keyed by their text rather than by their id, so the same dish
 * planned twice is one request, and an id that belongs to no table (a Holo
 * recipe) is no different from any other.
 */

import { apiClient } from './api';
import type { Recipe } from '@/store/useRecipeStore';

/** Mirrors the caps the endpoint applies, so what we send back maps 1:1. */
const MAX_INGREDIENTS = 60;
const MAX_STEPS = 40;
const MAX_PER_REQUEST = 12;

interface LocalizedText {
  title: string;
  description: string | null;
  ingredients: Array<{ name: string }>;
  steps: Array<{ description: string }>;
}

/**
 * The parts of a recipe that carry language, plus where each came from. The
 * positions are what let the answer be written back onto the right ingredient
 * and the right step, after empty entries and the caps above have been applied.
 */
interface LocalizableRecipe {
  key: string;
  text: LocalizedText;
  ingredientIndices: number[];
  stepIndices: number[];
  /** Steps live under one of two names, and only one of them is rendered. */
  stepField: 'instructions' | 'steps' | null;
}

/** Resolved text by `${language}:${key}`. Recipe text is immutable, so this never staleness-checks. */
const localizedCache = new Map<string, LocalizedText>();
/** In-flight requests by cache key, so two screens asking at once ask once. */
const pending = new Map<string, Promise<void>>();

function stepText(step: unknown): string {
  if (typeof step === 'string') return step;
  const s = step as { description?: unknown; text?: unknown; instruction?: unknown } | null;
  for (const candidate of [s?.description, s?.text, s?.instruction]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate;
  }
  return '';
}

/** A stable digest of the recipe's text — 32-bit FNV-1a, hex. */
function fingerprint(text: LocalizedText): string {
  const blob = JSON.stringify([
    text.title,
    text.description,
    text.ingredients.map((i) => i.name),
    text.steps.map((s) => s.description),
  ]);
  let hash = 0x811c9dc5;
  for (let i = 0; i < blob.length; i++) {
    hash ^= blob.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

function readLocalizable(recipe: Recipe): LocalizableRecipe | null {
  const ingredientIndices: number[] = [];
  const ingredients: Array<{ name: string }> = [];
  const sourceIngredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  for (let i = 0; i < sourceIngredients.length && ingredients.length < MAX_INGREDIENTS; i++) {
    const name = typeof sourceIngredients[i]?.name === 'string' ? sourceIngredients[i].name.trim() : '';
    if (!name) continue;
    ingredientIndices.push(i);
    ingredients.push({ name });
  }

  // `instructions` is what the detail screen renders when a recipe has it, so
  // that is the list to translate; `steps` is the one every other recipe uses.
  const usesInstructions = Array.isArray(recipe.instructions) && recipe.instructions.length > 0;
  const sourceSteps: unknown[] = usesInstructions
    ? (recipe.instructions as unknown[])
    : Array.isArray(recipe.steps)
      ? recipe.steps
      : [];
  const stepIndices: number[] = [];
  const steps: Array<{ description: string }> = [];
  for (let i = 0; i < sourceSteps.length && steps.length < MAX_STEPS; i++) {
    const description = stepText(sourceSteps[i]).trim();
    if (!description) continue;
    stepIndices.push(i);
    steps.push({ description });
  }

  const title = typeof recipe.title === 'string' ? recipe.title.trim() : '';
  if (!title && ingredients.length === 0 && steps.length === 0) return null;

  const description = typeof recipe.description === 'string' ? recipe.description.trim() : '';
  const text: LocalizedText = { title, description: description || null, ingredients, steps };
  return {
    key: fingerprint(text),
    text,
    ingredientIndices,
    stepIndices,
    stepField: steps.length > 0 ? (usesInstructions ? 'instructions' : 'steps') : null,
  };
}

/**
 * A copy of the recipe reading in the resolved language. Anything the answer
 * did not cover keeps the text it arrived with, so a partial answer reads as a
 * partly translated recipe rather than a recipe missing a step.
 *
 * A recipe that was already in the reader's language comes back as the very
 * object that went in. Callers hold this in state and re-run on it, so an
 * unchanged recipe has to be recognisable as unchanged.
 */
function applyLocalizedText(recipe: Recipe, source: LocalizableRecipe, resolved: LocalizedText): Recipe {
  const next: Recipe = { ...recipe };
  let changed = false;

  if (resolved.title && resolved.title !== recipe.title) {
    next.title = resolved.title;
    changed = true;
  }
  if (resolved.description && resolved.description !== recipe.description) {
    next.description = resolved.description;
    changed = true;
  }

  if (resolved.ingredients.length === source.ingredientIndices.length && Array.isArray(recipe.ingredients)) {
    const ingredients = [...recipe.ingredients];
    let ingredientsChanged = false;
    source.ingredientIndices.forEach((target, idx) => {
      const name = resolved.ingredients[idx]?.name;
      if (!name || name === ingredients[target]?.name) return;
      ingredients[target] = { ...ingredients[target], name };
      ingredientsChanged = true;
    });
    if (ingredientsChanged) {
      next.ingredients = ingredients;
      changed = true;
    }
  }

  if (resolved.steps.length === source.stepIndices.length && source.stepField === 'instructions') {
    const instructions = [...(recipe.instructions as string[])];
    let instructionsChanged = false;
    source.stepIndices.forEach((target, idx) => {
      const description = resolved.steps[idx]?.description;
      if (!description || description === instructions[target]) return;
      instructions[target] = description;
      instructionsChanged = true;
    });
    if (instructionsChanged) {
      next.instructions = instructions;
      changed = true;
    }
  } else if (resolved.steps.length === source.stepIndices.length && source.stepField === 'steps') {
    const steps = [...recipe.steps];
    let stepsChanged = false;
    source.stepIndices.forEach((target, idx) => {
      const description = resolved.steps[idx]?.description;
      if (!description) return;
      const original = steps[target] as any;
      if (typeof original !== 'string' && original?.description === description) return;
      steps[target] =
        typeof original === 'string'
          ? ({ number: target + 1, description } as Recipe['steps'][number])
          : { ...original, description };
      stepsChanged = true;
    });
    if (stepsChanged) {
      next.steps = steps;
      changed = true;
    }
  }

  return changed ? next : recipe;
}

/**
 * The recipe as the given language reads it, or the recipe unchanged when its
 * text has not been resolved yet. Synchronous on purpose: a screen renders the
 * stored text first and the resolved text when it arrives, never a blank card.
 */
export function getLocalizedRecipe(recipe: Recipe, language: string): Recipe {
  const source = readLocalizable(recipe);
  if (!source) return recipe;
  const resolved = localizedCache.get(`${language}:${source.key}`);
  return resolved ? applyLocalizedText(recipe, source, resolved) : recipe;
}

/**
 * Resolve the given recipes into `language`, filling the cache that
 * `getLocalizedRecipe` reads. Resolves to whether anything new arrived, so a
 * caller can re-render only when there is something to re-render.
 */
export async function localizeRecipes(
  recipes: Recipe[],
  language: string,
  token?: string,
): Promise<boolean> {
  if (!token || recipes.length === 0) return false;

  const wanted = new Map<string, LocalizableRecipe>();
  for (const recipe of recipes) {
    const source = readLocalizable(recipe);
    if (!source) continue;
    if (localizedCache.has(`${language}:${source.key}`)) continue;
    wanted.set(source.key, source);
  }
  if (wanted.size === 0) return false;

  const batches: LocalizableRecipe[][] = [];
  const all = Array.from(wanted.values());
  for (let i = 0; i < all.length; i += MAX_PER_REQUEST) {
    batches.push(all.slice(i, i + MAX_PER_REQUEST));
  }

  let resolvedAny = false;
  await Promise.all(
    batches.map(async (batch) => {
      const batchKey = `${language}:${batch.map((r) => r.key).join(',')}`;
      const existing = pending.get(batchKey);
      if (existing) {
        await existing;
        if (batch.some((r) => localizedCache.has(`${language}:${r.key}`))) resolvedAny = true;
        return;
      }

      const request = (async () => {
        try {
          const response = await apiClient.post<{
            recipes: Array<{ id: string; localized?: boolean } & LocalizedText>;
          }>(
            '/api/recipes/localize',
            {
              targetLanguage: language,
              recipes: batch.map((r) => ({ id: r.key, ...r.text })),
            },
            token,
            45_000,
          );
          for (const entry of response.data?.recipes ?? []) {
            if (!entry?.id) continue;
            // Only text that came back in the asked-for language is kept. The
            // answer also carries recipes it could not translate, as the text
            // that was sent, and caching those would be caching a failure: the
            // recipe would read in the wrong language for as long as the app
            // stayed open, long after whatever caused the failure had passed.
            if (!entry.localized) continue;
            localizedCache.set(`${language}:${entry.id}`, {
              title: entry.title,
              description: entry.description ?? null,
              ingredients: Array.isArray(entry.ingredients) ? entry.ingredients : [],
              steps: Array.isArray(entry.steps) ? entry.steps : [],
            });
          }
        } catch {
          // The stored text stays on screen; it is only in the wrong language.
        } finally {
          pending.delete(batchKey);
        }
      })();

      pending.set(batchKey, request);
      await request;
      if (batch.some((r) => localizedCache.has(`${language}:${r.key}`))) resolvedAny = true;
    }),
  );

  return resolvedAny;
}

/**
 * One recipe, in `language`. Returns the recipe it was given, unchanged and
 * identical, when it was already in that language or could not be resolved.
 */
export async function localizeRecipe(
  recipe: Recipe,
  language: string,
  token?: string,
): Promise<Recipe> {
  await localizeRecipes([recipe], language, token);
  return getLocalizedRecipe(recipe, language);
}
