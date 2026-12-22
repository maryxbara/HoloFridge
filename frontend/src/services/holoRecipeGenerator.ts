/**
 * Holo Recipe Generator
 *
 * Shared logic for generating a recipe from ONLY the products the user selected
 * (the hologram "generate for me" action). Used by Home/Category screens to create
 * the initial recipe, and by Recipe Detail so "Another recipe" can produce a new
 * Holo-generated recipe from the same ingredients/filters.
 */

import { chatService } from './chatService';
import { parseIngredientAmount } from '@/utils/ingredientAmount';
import { declaredUnusedProducts, missingSelectedProducts } from '@/utils/requiredProducts';
import { useHoloStore } from '@/store/useHoloStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import type { Recipe } from '@/store/useRecipeStore';

function buildHoloRecipePrompt(ingredientNames: string, language?: string): string {
  const promptMap: Record<string, string> = {
    en: `Create a recipe using only these ingredients from my fridge: ${ingredientNames}. Use only what I have, do not add extra ingredients.`,
    ru: `Создай рецепт, используя только эти продукты из моего холодильника: ${ingredientNames}. Используй только то, что есть, не добавляй дополнительные ингредиенты.`,
    ua: `Створи рецепт, використовуючи тільки ці продукти з мого холодильника: ${ingredientNames}. Використовуй тільки те, що є, не додавай додаткові інгредієнти.`,
    lt: `Sukurk receptą naudodamas tik šiuos produktus iš mano šaldytuvo: ${ingredientNames}. Naudok tik tai, ką turiu, nepridėk papildomų ingredientų.`,
    pl: `Stwórz przepis używając tylko tych produktów z mojej lodówki: ${ingredientNames}. Użyj tylko tego, co mam, nie dodawaj dodatkowych składników.`,
    de: `Erstelle ein Rezept nur mit diesen Zutaten aus meinem Kühlschrank: ${ingredientNames}. Verwende nur das, was ich habe, füge keine zusätzlichen Zutaten hinzu.`,
    fr: `Crée une recette en utilisant uniquement ces ingrédients de mon réfrigérateur : ${ingredientNames}. Utilise uniquement ce que j'ai, n'ajoute pas d'ingrédients supplémentaires.`,
    es: `Crea una receta usando solo estos ingredientes de mi refrigerador: ${ingredientNames}. Usa solo lo que tengo, no agregues ingredientes adicionales.`,
    it: `Crea una ricetta usando solo questi ingredienti dal mio frigorifero: ${ingredientNames}. Usa solo quello che ho, non aggiungere ingredienti extra.`,
    ro: `Creează o rețetă folosind doar aceste ingrediente din frigiderul meu: ${ingredientNames}. Folosește doar ce am, nu adăuga ingrediente suplimentare.`,
    nl: `Maak een recept met alleen deze ingrediënten uit mijn koelkast: ${ingredientNames}. Gebruik alleen wat ik heb, voeg geen extra ingrediënten toe.`,
    sv: `Skapa ett recept med endast dessa ingredienser från mitt kylskåp: ${ingredientNames}. Använd bara det jag har, lägg inte till extra ingredienser.`,
    da: `Lav en opskrift med kun disse ingredienser fra mit køleskab: ${ingredientNames}. Brug kun det, jeg har, og tilføj ikke ekstra ingredienser.`,
    fi: `Luo resepti käyttäen vain näitä jääkaappini aineksia: ${ingredientNames}. Käytä vain sitä, mitä minulla on, äläkä lisää ylimääräisiä aineksia.`,
    pt: `Crie uma receita usando apenas estes ingredientes da minha geladeira: ${ingredientNames}. Use apenas o que tenho, não adicione ingredientes extras.`,
  };
  return promptMap[language || 'en'] || promptMap['en'];
}

/**
 * Raised when the selection cannot become a recipe at all — every product the
 * user picked is something nobody cooks with (an energy drink, a medicine, a
 * cleaning product), so Holo answered without a recipe card.
 *
 * Fabricating a recipe from those products is the bug this replaces, and so is
 * fabricating one from Holo's prose. `message` carries Holo's own sentence when
 * there is one, already in the user's language; callers fall back to their own
 * localized copy when it is empty.
 */
export class HoloRecipeNotPossibleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HoloRecipeNotPossibleError';
  }
}

export interface HoloRecipeResult {
  recipe: Recipe;
  /**
   * Products the user picked that the recipe deliberately left out, in their own
   * wording. Shown as a quiet note beside the ingredients, never as a warning.
   */
  unusedProducts: string[];
}

/**
 * Generate a recipe from the given (already-translated) ingredient names using Holo.
 * Always returns a recipe whose id is prefixed with `holo_` so the rest of the app
 * can recognise it as an AI-generated recipe.
 *
 * Throws `HoloRecipeNotPossibleError` when nothing in the selection can be cooked.
 */
export async function generateHoloRecipeFromIngredients(
  ingredientNames: string[],
  options?: {
    /** Spend the account's one-time welcome recipe (onboarding/wow.ts). */
    welcome?: boolean;
  }
): Promise<HoloRecipeResult> {
  const personality = useHoloStore.getState().personality;
  const selectedLanguage = (useLanguageStore.getState() as any).selectedLanguage;
  const joined = ingredientNames.join(', ');
  const prompt = buildHoloRecipePrompt(joined, selectedLanguage);

  const response = await chatService.sendMessage(
    {
      message: prompt,
      personality,
      screenContext: { screen: 'holo' },
      // Pass the exact products the user picked so the backend builds the recipe
      // around THESE and doesn't swap them for another protein from the fridge.
      focusIngredients: ingredientNames,
      ...(options?.welcome ? { welcome: 'recipe' as const } : {}),
    },
    () => {}
  );

  if (response.structuredData?.type === 'recipe_suggestions' && response.structuredData.data?.recipe) {
    const holoRecipe = response.structuredData.data.recipe;
    const ingredientsHave = holoRecipe.ingredients_have || [];
    const ingredientsNeed = holoRecipe.ingredients_need_to_buy || [];
    const stepsShort = holoRecipe.steps_short || [];

    const recipe = {
      id: `holo_${Date.now()}`,
      title: holoRecipe.title || 'Holo Recipe',
      description: holoRecipe.why_this || '',
      image_url: '',
      servings: holoRecipe.servings || 2,
      calories: holoRecipe.calories || 0,
      protein: holoRecipe.protein || 0,
      carbs: holoRecipe.carbs || 0,
      fats: holoRecipe.fats || 0,
      prep_time: holoRecipe.time_min || 0,
      cook_time: 0,
      // quantity 0 when the card gave no amount, so nothing downstream shows a
      // fabricated "(1)" beside an ingredient the recipe never quantified.
      ingredients: [...ingredientsHave, ...ingredientsNeed].map((ing: string) =>
        parseIngredientAmount(ing)
      ),
      steps: stepsShort.map((desc: string, idx: number) => ({ number: idx + 1, description: desc })),
      instructions: stepsShort,
      tags: [],
    } as Recipe;

    // Products the recipe declared it left out because they are not culinary
    // ingredients. They are exempt from the invariant below — skipping the
    // energy drink the user happened to select is the right answer.
    const unusedProducts = declaredUnusedProducts(
      Array.isArray(holoRecipe.ingredients_omitted) ? holoRecipe.ingredients_omitted : [],
      ingredientNames
    );

    // A card that leaves out the whole selection has nothing left to cook with,
    // whatever it put in its steps. That is the case the recipe is refused for.
    if (unusedProducts.length >= ingredientNames.length) {
      throw new HoloRecipeNotPossibleError('');
    }

    // Last line of defence for the selected-products invariant. The backend
    // states them as REQUIRED and regenerates once when the card comes back
    // without one; if even that recipe misses a product, showing it would tell
    // the user we cooked with something they never picked.
    //
    // The message is deliberately empty: every caller falls back to its own
    // localized failure copy, and a string thrown from here would reach the
    // user untranslated. The detail belongs in the log instead.
    const unused = new Set(unusedProducts);
    const enforced = ingredientNames.filter((name) => !unused.has(String(name ?? '').trim()));
    const missing = missingSelectedProducts(recipe, enforced);
    if (missing.length > 0) {
      console.warn('[HoloRecipe] Generated recipe is missing selected products:', missing);
      throw new Error('');
    }

    return { recipe, unusedProducts };
  }

  // No recipe card. Either nothing in the selection is cookable, or Holo
  // answered with prose; both used to be dressed up as a recipe whose only step
  // was that prose. Say we cannot make one instead of inventing it.
  throw new HoloRecipeNotPossibleError(response.assistantMessage?.content?.trim() || '');
}
