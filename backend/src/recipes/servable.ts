/**
 * Whether a library recipe has real data to show on its detail page.
 *
 * The cards (`/library/by-ids`) and the page (`/library/:id`) read the same
 * row, so a recipe the cards show must open: a card the page then refuses is
 * "Recipe not found" right after the user tapped it. No-cook dishes (chia
 * pudding, overnight oats) have 0 cooking minutes, and a real step can be as
 * short as "Top feta."; neither is filler.
 */

const FILLER_STEPS = new Set(['Prepare all ingredients.', 'Follow cooking instructions.', 'Serve and enjoy!']);

export interface ServableRecipe {
  title?: string | null;
  ingredients?: unknown;
  steps?: unknown;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fats?: number | null;
  prep_time_minutes?: number | null;
  cook_time_minutes?: number | null;
  servings?: number | null;
  total_weight_g?: number | null;
}

export interface ServableCheck {
  hasValidTitle: boolean;
  hasValidIngredients: boolean;
  hasValidSteps: boolean;
  hasValidNutrition: boolean;
  hasValidTimes: boolean;
}

function text(entry: any, key: 'name' | 'description'): string {
  return typeof entry === 'string' ? entry : String(entry?.[key] ?? '');
}

export function checkServable(recipe: ServableRecipe): ServableCheck {
  const title = recipe.title ?? '';
  const hasValidTitle = title.length >= 5 && title !== 'Untitled Recipe' && !title.toLowerCase().includes('placeholder');

  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  const hasValidIngredients =
    ingredients.length >= 2 &&
    !ingredients.some((ing) => {
      const name = text(ing, 'name').toLowerCase();
      return !name || name.includes('placeholder') || (name.includes('ingredient') && name.length < 10);
    });

  const steps = Array.isArray(recipe.steps) ? recipe.steps : [];
  const hasValidSteps =
    steps.length >= 1 &&
    !steps.some((step) => {
      const desc = text(step, 'description').trim();
      return desc.length < 3 || desc.toLowerCase().includes('placeholder') || FILLER_STEPS.has(desc);
    });

  const calories = Number(recipe.calories);
  const protein = Number(recipe.protein);
  const carbs = Number(recipe.carbs);
  const fats = Number(recipe.fats);
  // A roast goose or a whole salted cod is a heavy portion, so the per-serving
  // figures can pass 100 g of fat or protein while the dish itself is ordinary.
  // When the batch weight is known, the sanity check reads per 100 g instead
  // (2 Dec 2026: Bacalhau, roast duck and goose opened as "Recipe not found").
  const servings = Number(recipe.servings);
  const weight = Number(recipe.total_weight_g);
  const per100 = servings > 0 && weight > 0 ? (v: number) => (v * servings * 100) / weight : null;
  const hasValidNutrition = per100
    ? calories > 0 &&
      // 3 Dec 2026: a clear broth or egg-drop soup is 10–20 kcal per 100 g.
      per100(calories) >= 5 && per100(calories) <= 900 &&
      protein >= 0 && per100(protein) <= 100 &&
      carbs >= 0 && per100(carbs) <= 100 &&
      fats >= 0 && per100(fats) <= 100
    : calories >= 50 && calories <= 2000 &&
      protein >= 0 && protein <= 100 &&
      carbs >= 0 && carbs <= 200 &&
      fats >= 0 && fats <= 100;

  const prep = Number(recipe.prep_time_minutes);
  const cook = Number(recipe.cook_time_minutes ?? 0);
  const hasValidTimes = prep >= 1 && prep <= 180 && cook >= 0 && cook <= 480;

  return { hasValidTitle, hasValidIngredients, hasValidSteps, hasValidNutrition, hasValidTimes };
}

/**
 * 3 Dec 2026 (Mariia: "recipes must always open"): the page opens whenever the
 * recipe itself is real (title, ingredients, steps). Figures that fail the
 * sanity check are left out of the page instead of refusing the whole recipe.
 */
export function isOpenable(check: ServableCheck): boolean {
  return check.hasValidTitle && check.hasValidIngredients && check.hasValidSteps;
}

export function isServable(check: ServableCheck): boolean {
  return check.hasValidTitle && check.hasValidIngredients && check.hasValidSteps && check.hasValidNutrition && check.hasValidTimes;
}
