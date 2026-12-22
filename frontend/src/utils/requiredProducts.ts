/**
 * The selected-products invariant: a recipe produced from products the user
 * hand-picked in the fridge must actually contain every one of them.
 *
 * The user selects products, but a recipe comes back as text in their own
 * language, so the check is by product identity rather than by string:
 * `isSameOrVariantProduct` resolves both names to the same catalog product
 * first, which pairs "Sūris" with "Cheese" and "Chicken" with "Chicken breast".
 * A word-form fallback then catches the inflected spellings a recipe writes but
 * the catalog does not list ("sūrio" for "Sūris").
 *
 * Regression it exists for: selecting cheese and tapping "Sukurti receptą"
 * returned egg muffins with no cheese in them.
 */

import { isSameOrVariantProduct } from './productDetection';
import { ingredientName } from './ingredientAmount';

/** Recipe ingredients reach us as plain strings or as parsed objects. */
type RecipeIngredient =
  | string
  | { name?: string | null; ingredient?: string | null }
  | null
  | undefined;

export interface RecipeWithIngredients {
  ingredients?: RecipeIngredient[] | null;
}

/** The bare product name, without the amount the recipe states alongside it. */
function nameOf(ingredient: RecipeIngredient): string {
  if (typeof ingredient === 'string') return ingredientName(ingredient);
  if (!ingredient) return '';
  return ingredientName(String(ingredient.name ?? ingredient.ingredient ?? ''));
}

/** Lowercased words without diacritics, so "Sūris" and "surio" are comparable. */
function foldWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3);
}

/**
 * Whether two words are the same word in different grammatical forms.
 *
 * A long shared prefix AND comparable lengths are both required, so "suris" and
 * "surio" pair up while "kiausiniai" and "kiauliena" (eggs / pork), which happen
 * to share four leading letters, stay apart.
 */
function isSameWordForm(a: string, b: string): boolean {
  if (a === b) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length / longer.length < 0.6) return false;

  let common = 0;
  while (common < shorter.length && a[common] === b[common]) common++;
  return common >= 4 && common >= Math.min(5, shorter.length - 1);
}

/**
 * The names a recipe ingredient can be resolved by: the line as written, and
 * each comma-separated part of it.
 *
 * A recipe states the product and how to prepare it in one line ("Болгарський
 * перець, нарізаний"), and the catalog resolves the product but not the whole
 * phrase — so a selected product was reported missing from a recipe that lists
 * it plainly, and the screen answered "no recipes with these ingredients".
 * Every part is offered, not just the first, because a line can name two
 * ("Salt, pepper").
 */
function nameCandidates(name: string): string[] {
  const parts = name.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
  return parts.length > 1 ? [name, ...parts] : [name];
}

function recipeContainsProduct(ingredientNames: string[], product: string): boolean {
  if (
    ingredientNames.some((name) =>
      nameCandidates(name).some((candidate) => isSameOrVariantProduct(product, candidate))
    )
  ) {
    return true;
  }

  const productWords = foldWords(product);
  if (productWords.length === 0) return false;
  return ingredientNames.some((name) => {
    const words = foldWords(name);
    return productWords.every((productWord) =>
      words.some((word) => isSameWordForm(productWord, word))
    );
  });
}

/**
 * The selected products the recipe does not use, in the order they were picked.
 * A recipe listing no ingredients at all proves nothing, so it misses all of them.
 */
export function missingSelectedProducts(
  recipe: RecipeWithIngredients | null | undefined,
  selected: string[]
): string[] {
  const products = selected.map((name) => String(name ?? '').trim()).filter(Boolean);
  if (products.length === 0) return [];

  const ingredientNames = (recipe?.ingredients || [])
    .map(nameOf)
    .filter((name) => name.length > 0);
  if (ingredientNames.length === 0) return products;

  return products.filter((product) => !recipeContainsProduct(ingredientNames, product));
}

/**
 * The selected products a generated recipe declared it left out, because they
 * are not culinary ingredients (an energy drink, a medicine, a cleaning
 * product).
 *
 * `omitted` is the recipe's own wording, `selected` is what the user tapped.
 * The answer is stated in the user's wording: the note they read should name a
 * product they recognise selecting, not whatever the model called it. Anything
 * declared that was never selected is ignored.
 */
export function declaredUnusedProducts(omitted: string[], selected: string[]): string[] {
  const declared = omitted.map((name) => String(name ?? '').trim()).filter(Boolean);
  if (declared.length === 0) return [];

  const recipe: RecipeWithIngredients = { ingredients: declared };
  return selected
    .map((name) => String(name ?? '').trim())
    .filter((product) => product.length > 0 && missingSelectedProducts(recipe, [product]).length === 0);
}

/** True when every selected product is genuinely among the recipe's ingredients. */
export function recipeUsesAllSelectedProducts(
  recipe: RecipeWithIngredients | null | undefined,
  selected: string[]
): boolean {
  return missingSelectedProducts(recipe, selected).length === 0;
}
