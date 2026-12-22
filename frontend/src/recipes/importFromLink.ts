/**
 * The draft POST /api/recipes/import-url answers (backend
 * services/recipeImportService.ts), turned into the app's Recipe so it can be
 * saved to My recipes and opened like any of the person's own recipes.
 */
import type { Recipe } from '@/store/useRecipeStore';

export interface ImportedRecipe {
  title: string;
  description: string | null;
  image_url: string | null;
  servings: number | null;
  prep_time: number | null;
  cook_time: number | null;
  calories: number | null;
  ingredients: { name: string; quantity: number; unit: string; original: string }[];
  steps: { number: number; description: string }[];
  cuisine: string | null;
  source_url: string;
  source_host: string;
  method: 'schema' | 'caption' | 'ai';
}

export function importedToRecipe(d: ImportedRecipe): Recipe {
  return {
    id: `import-${Date.now()}`,
    title: d.title,
    description: d.description ?? undefined,
    image_url: d.image_url ?? undefined,
    prep_time: d.prep_time ?? undefined,
    cook_time: d.cook_time ?? undefined,
    servings: d.servings ?? 2,
    calories: d.calories,
    protein: null,
    carbs: null,
    fats: null,
    ingredients: d.ingredients.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })),
    steps: d.steps,
    tags: ['imported'],
    cuisine: d.cuisine ?? undefined,
    source_url: d.source_url,
  };
}

/** i18n key for a refusal code from the server. */
export function importErrorKey(code: string | undefined): string {
  switch (code) {
    case 'INVALID_URL':
    case 'BLOCKED_HOST':
      return 'importRecipe.err_url';
    case 'NOT_A_RECIPE':
      return 'importRecipe.err_not_recipe';
    case 'AI_CONSENT_REQUIRED':
      return 'importRecipe.err_consent';
    default:
      return 'importRecipe.err_fetch';
  }
}
