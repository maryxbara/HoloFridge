/**
 * Free Recipe Generator - Gemini AI Edition
 * Uses Google Gemini AI for intelligent recipe generation with image generation
 * Falls back to smart templates if Gemini unavailable
 */

import type { Recipe } from '@/store/useRecipeStore';
// External image services removed — all recipe images from Supabase Storage only
import { generateRecipeWithGemini, isGeminiAvailable } from './geminiService';
import {
  RECIPE_TEMPLATES,
  INGREDIENT_VARIATIONS,
  COST_DATABASE,
  INGREDIENT_SYNONYMS,
  type RecipeTemplate,
} from '@/constants/recipeData';

/**
 * Generate a unique recipe ID
 */
function generateRecipeId(): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 11);
  return `free-recipe-${timestamp}-${random}`;
}

/**
 * Calculate cost based on ingredients with realistic pricing
 */
function calculateCost(ingredients: string[], servings: number): number {
  // Ensure servings is a valid positive number
  const safeServings = typeof servings === 'number' && servings > 0 ? servings : 4;
  
  let totalCost = 0;

  ingredients.forEach((ingredient) => {
    const ingredientLower = ingredient.toLowerCase();
    
    // Find matching cost data
    for (const [key, cost] of Object.entries(COST_DATABASE)) {
      if (ingredientLower.includes(key)) {
        totalCost += cost;
        break;
      }
    }
  });

  // Add base cost for seasonings, oils, etc.
  totalCost += 1.0;

  return Math.round((totalCost / safeServings) * 100) / 100;
}

/**
 * Generate detailed cooking instructions based on recipe type and cooking method
 */
function generateInstructions(
  recipeName: string,
  ingredients: string[],
  cookTime: number,
  cookingMethod?: string
): Array<{ number: number; description: string }> {
  const instructions: string[] = [];

  // Check ingredient types
  const hasProtein = ingredients.some(i => 
    ['chicken', 'beef', 'pork', 'tofu', 'shrimp', 'salmon', 'fish', 'turkey', 'lamb'].some(p => i.toLowerCase().includes(p))
  );
  const hasPasta = ingredients.some(i => i.toLowerCase().includes('pasta') || i.toLowerCase().includes('noodle'));
  const hasRice = ingredients.some(i => i.toLowerCase().includes('rice'));
  const hasVegetables = ingredients.some(i => 
    ['vegetable', 'broccoli', 'pepper', 'carrot', 'mushroom', 'zucchini', 'asparagus'].some(v => i.toLowerCase().includes(v))
  );

  // Prep step - always first
  instructions.push('Gather and prepare all ingredients. Wash and chop vegetables, measure spices, and bring ingredients to room temperature if needed.');

  // Protein preparation based on cooking method
  if (hasProtein) {
    const protein = ingredients.find(i => 
      ['chicken', 'beef', 'pork', 'tofu', 'shrimp', 'salmon', 'fish', 'turkey', 'lamb'].some(p => i.toLowerCase().includes(p))
    ) || 'protein';

    switch (cookingMethod) {
      case 'grilling':
        instructions.push(`Preheat grill to medium-high heat (375-400°F). Season ${protein} generously with salt, pepper, and desired spices.`);
        instructions.push(`Place ${protein} on grill and cook for ${Math.round(cookTime * 0.4)} minutes per side, or until internal temperature reaches safe levels and grill marks appear.`);
        break;
      case 'baking':
        instructions.push(`Preheat oven to 375°F (190°C). Season ${protein} with salt, pepper, and herbs. Place in a baking dish.`);
        instructions.push(`Bake for ${Math.round(cookTime * 0.6)} minutes, or until cooked through and golden brown.`);
        break;
      case 'frying':
        instructions.push(`Heat 2 tablespoons of oil in a large skillet over medium-high heat until shimmering.`);
        instructions.push(`Add seasoned ${protein} to the hot pan and cook for ${Math.round(cookTime * 0.4)} minutes per side until golden brown and cooked through.`);
        break;
      case 'sauteing':
        instructions.push(`Heat olive oil in a large pan over medium heat. Season ${protein} with salt and pepper.`);
        instructions.push(`Sauté ${protein} for ${Math.round(cookTime * 0.4)} minutes, stirring occasionally, until cooked through and lightly browned.`);
        break;
      default:
        instructions.push(`Season ${protein} with salt, pepper, and desired spices. Cook until golden brown and cooked through, about ${Math.round(cookTime * 0.4)} minutes.`);
    }
  }

  // Carb preparation
  if (hasPasta) {
    instructions.push('Bring a large pot of salted water to a rolling boil. Add pasta and cook according to package directions (usually 8-10 minutes) until al dente. Reserve 1 cup of pasta water before draining.');
  } else if (hasRice) {
    instructions.push('Rinse rice under cold water until water runs clear. Cook rice according to package directions, or use a 2:1 water-to-rice ratio. Fluff with a fork when done.');
  }

  // Vegetable cooking
  if (hasVegetables) {
    if (cookingMethod === 'steaming') {
      instructions.push('Steam vegetables in a steamer basket over boiling water for 5-7 minutes until tender-crisp and bright in color.');
    } else if (cookingMethod === 'grilling') {
      instructions.push('Toss vegetables with olive oil, salt, and pepper. Grill for 3-4 minutes per side until charred and tender.');
    } else {
      instructions.push('Heat 1 tablespoon olive oil in a pan over medium-high heat. Add vegetables and sauté for 5-7 minutes until tender-crisp, stirring frequently.');
    }
  }

  // Combining and finishing
  if (hasPasta || hasRice) {
    instructions.push('Combine all cooked components in a large pan or serving bowl. Toss gently to mix, adding reserved pasta water or a splash of stock if needed for moisture.');
  } else {
    instructions.push('Arrange all components on serving plates or in a large serving dish.');
  }

  // Seasoning and adjusting
  instructions.push('Taste and adjust seasoning with additional salt, pepper, and fresh herbs as desired. Add a squeeze of lemon or lime for brightness if appropriate.');

  // Plating and presentation
  instructions.push('Plate beautifully on warmed dishes. Garnish with fresh herbs, a drizzle of quality olive oil, or grated cheese. Serve immediately while hot.');

  return instructions.map((desc, index) => ({
    number: index + 1,
    description: desc,
  }));
}

/**
 * Match user ingredients to recipe requirements with smart matching
 */
function matchIngredients(
  recipeIngredients: string[],
  userIngredients: string[]
): {
  available: string[];
  missing: string[];
} {
  const available: string[] = [];
  const missing: string[] = [];

  recipeIngredients.forEach((recipeIng) => {
    const recipeIngLower = recipeIng.toLowerCase();
    let hasIngredient = false;

    // Direct match
    hasIngredient = userIngredients.some((userIng) => {
      const userIngLower = userIng.toLowerCase();
      return (
        recipeIngLower.includes(userIngLower) ||
        userIngLower.includes(recipeIngLower) ||
        recipeIngLower.split(' ').some(word => word.length > 3 && userIngLower.includes(word))
      );
    });

    // Synonym match
    if (!hasIngredient) {
      for (const [key, synonyms] of Object.entries(INGREDIENT_SYNONYMS)) {
        if (recipeIngLower.includes(key) || synonyms.some(syn => recipeIngLower.includes(syn))) {
          hasIngredient = userIngredients.some(userIng => {
            const userIngLower = userIng.toLowerCase();
            return userIngLower.includes(key) || synonyms.some(syn => userIngLower.includes(syn));
          });
          if (hasIngredient) break;
        }
      }
    }

    if (hasIngredient) {
      available.push(recipeIng);
    } else {
      missing.push(recipeIng);
    }
  });

  return { available, missing };
}

/**
 * Generate ingredient list with realistic quantities
 */
function generateIngredientList(
  template: RecipeTemplate,
  substitutions: Record<string, string>,
  servings: number
): Array<{ name: string; quantity: number; unit: string; available?: boolean }> {
  const ingredients: Array<{ name: string; quantity: number; unit: string }> = [];

  // Add template ingredients with realistic quantities
  template.ingredients.forEach((ingredient) => {
    let ingredientName = ingredient;
    
    // Apply substitutions
    Object.entries(substitutions).forEach(([key, value]) => {
      ingredientName = ingredientName.replace(`{${key}}`, value);
    });

    // Skip if still has placeholder
    if (ingredientName.includes('{')) return;

    // Determine quantity and unit based on ingredient type
    let quantity = servings;
    let unit = 'servings';

    const ingredientLower = ingredientName.toLowerCase();
    
    if (ingredientLower.includes('pasta') || ingredientLower.includes('noodle')) {
      quantity = servings * 3;
      unit = 'oz';
    } else if (ingredientLower.includes('rice')) {
      quantity = servings * 0.5;
      unit = 'cups';
    } else if (ingredientLower.includes('chicken') || ingredientLower.includes('beef') || ingredientLower.includes('pork')) {
      quantity = servings * 0.25;
      unit = 'lbs';
    } else if (ingredientLower.includes('fish') || ingredientLower.includes('shrimp')) {
      quantity = servings * 4;
      unit = 'oz';
    } else if (ingredientLower.includes('vegetable') || ingredientLower.includes('broccoli') || ingredientLower.includes('pepper')) {
      quantity = servings * 1;
      unit = 'cups';
    } else if (ingredientLower.includes('cheese')) {
      quantity = servings * 0.5;
      unit = 'cups';
    } else if (ingredientLower.includes('oil') || ingredientLower.includes('butter')) {
      quantity = 2;
      unit = 'tbsp';
    } else if (ingredientLower.includes('garlic')) {
      quantity = 2;
      unit = 'cloves';
    } else if (ingredientLower.includes('onion')) {
      quantity = 1;
      unit = 'medium';
    } else if (ingredientLower.includes('egg')) {
      quantity = servings;
      unit = 'large';
    } else if (ingredientLower.includes('stock') || ingredientLower.includes('broth')) {
      quantity = 2;
      unit = 'cups';
    } else if (ingredientLower.includes('cream') || ingredientLower.includes('milk')) {
      quantity = 1;
      unit = 'cup';
    } else if (ingredientLower.includes('herb') || ingredientLower.includes('spice')) {
      quantity = 1;
      unit = 'tsp';
    } else if (ingredientLower.includes('salt') || ingredientLower.includes('pepper')) {
      quantity = 0.5;
      unit = 'tsp';
    }

    ingredients.push({
      name: ingredientName.charAt(0).toUpperCase() + ingredientName.slice(1),
      quantity: Math.round(quantity * 10) / 10, // Round to 1 decimal
      unit,
    });
  });

  return ingredients;
}

/**
 * Validate recipe quality
 */
function validateRecipe(recipe: Recipe): { valid: boolean; issues: string[] } {
  const issues: string[] = [];

  // Check title
  if (!recipe.title || recipe.title.length < 5) {
    issues.push('Title too short');
  }

  // Check description
  if (!recipe.description || recipe.description.length < 30) {
    issues.push('Description too short');
  }

  // Check nutrition, when the recipe has any
  if (recipe.calories != null && (recipe.calories < 50 || recipe.calories > 2000)) {
    issues.push('Unrealistic calories');
  }
  if (recipe.protein != null && (recipe.protein < 0 || recipe.protein > 100)) {
    issues.push('Unrealistic protein');
  }

  // Check ingredients
  if (!recipe.ingredients || recipe.ingredients.length < 3) {
    issues.push('Too few ingredients');
  }

  // Check steps
  if (!recipe.steps || recipe.steps.length < 5) {
    issues.push('Too few cooking steps');
  }

  // Check cost
  const costPerServing = recipe.costPerServing ?? recipe.cost_per_serving ?? 0;
  if (costPerServing < 0.5 || costPerServing > 50) {
    issues.push('Unrealistic cost');
  }

  // Check times
  const prepTime = recipe.prepTime ?? recipe.prep_time ?? 0;
  const cookTime = recipe.cookTime ?? recipe.cook_time ?? 0;
  if (prepTime < 1 || cookTime < 1) {
    issues.push('Unrealistic cooking times');
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

/**
 * Generate a complete recipe using Gemini AI or templates
 * Tries Gemini first, falls back to templates if unavailable
 */
export async function generateFreeRecipe(
  userIngredients: string[],
  preferences?: {
    cuisine?: string;
    servings?: number;
    maxTime?: number;
    dietType?: string;
    language?: string;
  }
): Promise<Recipe> {
  // Try Gemini AI first if available
  if (isGeminiAvailable()) {
    console.log('[FREE RECIPE] Trying Gemini AI generation...');
    try {
      const geminiRecipe = await generateRecipeWithGemini(userIngredients, undefined, preferences);
      if (geminiRecipe) {
        console.log(`[FREE RECIPE] ✅ Gemini generated: "${geminiRecipe.title}"`);
        return geminiRecipe;
      }
    } catch (error) {
      console.warn('[FREE RECIPE] Gemini failed, falling back to templates:', error);
    }
  }

  // Fallback to template-based generation
  console.log('[FREE RECIPE] Using template-based generation...');
  return await generateTemplateRecipe(userIngredients, preferences);
}

/**
 * Generate recipe from templates (fallback method)
 * Prioritizes user's selected ingredients as the main focus of the recipe
 */
async function generateTemplateRecipe(
  userIngredients: string[],
  preferences?: {
    cuisine?: string;
    servings?: number;
    maxTime?: number;
    dietType?: string;
    language?: string;
  }
): Promise<Recipe> {
  // Select cuisine based on preferences or user ingredients
  const cuisines = Object.keys(RECIPE_TEMPLATES);
  const selectedCuisine = preferences?.cuisine || cuisines[Math.floor(Math.random() * cuisines.length)];
  
  // Get templates for selected cuisine
  const templates = RECIPE_TEMPLATES[selectedCuisine as keyof typeof RECIPE_TEMPLATES] || RECIPE_TEMPLATES.italian;
  const template = templates[Math.floor(Math.random() * templates.length)];

  // Generate recipe name with ingredient substitutions
  let recipeName = template.name;
  let recipeDescription = template.description;
  
  // Substitute placeholders with actual ingredients
  const substitutions: Record<string, string> = {};
  
  Object.keys(INGREDIENT_VARIATIONS).forEach((key) => {
    if (recipeName.includes(`{${key}}`)) {
      const variations = INGREDIENT_VARIATIONS[key as keyof typeof INGREDIENT_VARIATIONS];
      // Try to match user ingredients first
      let selected = variations.find(v => 
        userIngredients.some(ui => ui.toLowerCase().includes(v.toLowerCase()))
      );
      // Otherwise pick random
      if (!selected) {
        selected = variations[Math.floor(Math.random() * variations.length)];
      }
      substitutions[key] = selected;
      recipeName = recipeName.replace(`{${key}}`, selected);
      recipeDescription = recipeDescription.replace(new RegExp(`\\{${key}\\}`, 'g'), selected);
    }
  });

  // Generate ingredient list starting with user's selected ingredients
  const servings = preferences?.servings || 4;
  const templateIngredients = generateIngredientList(template, substitutions, servings);
  
  // Create ingredients array with user's selected ingredients as primary (marked available)
  const ingredients: Array<{ name: string; quantity: number; unit: string; available?: boolean }> = [];
  
  // Add user's selected ingredients first as the primary ingredients
  userIngredients.forEach((userIng, index) => {
    // Check if this ingredient is already in template
    const userIngLower = (userIng || '').toLowerCase();
    const existingIng = templateIngredients.find(ti => {
      const tiNameLower = (ti.name || '').toLowerCase();
      return tiNameLower.includes(userIngLower) ||
             userIngLower.includes(tiNameLower);
    });
    
    if (existingIng) {
      ingredients.push({ ...existingIng, available: true });
    } else {
      // Add user ingredient with reasonable defaults
      ingredients.push({
        name: userIng,
        quantity: index === 0 ? 2 : 1, // First ingredient gets more quantity
        unit: 'cups',
        available: true,
      });
    }
  });
  
  // Add remaining template ingredients that weren't in user selection (as supporting ingredients)
  templateIngredients.forEach((ti) => {
    const tiNameLower = (ti.name || '').toLowerCase();
    const alreadyAdded = ingredients.some(ing => {
      const ingNameLower = (ing.name || '').toLowerCase();
      return ingNameLower.includes(tiNameLower) ||
             tiNameLower.includes(ingNameLower);
    });
    if (!alreadyAdded) {
      ingredients.push({ ...ti, available: false });
    }
  });
  
  // Update recipe name to include user's main ingredient if not already present
  const mainUserIngredient = userIngredients[0];
  if (mainUserIngredient && !recipeName.toLowerCase().includes(mainUserIngredient.toLowerCase())) {
    recipeName = `${mainUserIngredient} ${recipeName}`;
    recipeDescription = `A delicious dish featuring ${userIngredients.join(', ')}. ${recipeDescription}`;
  }

  // Match with user ingredients
  const ingredientNames = ingredients.map(i => i.name);

  // Nutrition never comes from a template; only the server computes it.
  const costPerServing = calculateCost(ingredientNames, servings);

  // Generate cooking time
  const prepTime = template.baseTime.prep;
  const cookTime = template.baseTime.cook;

  // Generate instructions
  const steps = generateInstructions(recipeName, ingredientNames, cookTime, template.cookingMethod);

  // Create recipe object
  const recipe: Recipe = {
    id: generateRecipeId(),
    title: recipeName,
    description: recipeDescription,
    image_url: '',
    prepTime: prepTime,
    cookTime: cookTime,
    servings: servings,
    calories: null,
    protein: null,
    carbs: null,
    fats: null,
    costPerServing: costPerServing,
    ingredients: ingredients,
    steps: steps,
    tags: [...template.tags, 'generated', 'free'],
    meal_type: template.mealType || 'Dinner',
    created_at: new Date().toISOString(),
  };

  // Validate recipe
  const validation = validateRecipe(recipe);
  if (!validation.valid) {
    console.warn('[FREE RECIPE] Generated recipe has issues:', validation.issues);
  } else {
    console.log('[FREE RECIPE] ✅ Recipe is valid and complete');
  }

  return recipe;
}

/**
 * Generate multiple free recipes using Gemini AI or templates
 */
export async function generateMultipleFreeRecipes(
  userIngredients: string[],
  count: number = 5,
  preferences?: {
    cuisine?: string;
    servings?: number;
    maxTime?: number;
    dietType?: string;
    language?: string;
  }
): Promise<Recipe[]> {
  const recipes: Recipe[] = [];
  const cuisines = Object.keys(RECIPE_TEMPLATES);

  // If Gemini available, generate with AI
  if (isGeminiAvailable()) {
    console.log(`[FREE RECIPE] Generating ${count} recipes with Gemini AI...`);
    
    // Generate recipes in parallel for speed
    const recipePromises = [];
    
    for (let i = 0; i < count; i++) {
      // Vary cuisine for diversity
      const cuisine = cuisines[i % cuisines.length];
      const recipePromise = generateFreeRecipe(userIngredients, {
        ...preferences,
        cuisine,
      });
      recipePromises.push(recipePromise);
    }

    const generatedRecipes = await Promise.all(recipePromises);
    recipes.push(...generatedRecipes);
  } else {
    // Fallback to template-based generation
    console.log(`[FREE RECIPE] Generating ${count} recipes with templates...`);
    
    const recipePromises = [];
    for (let i = 0; i < count; i++) {
      const cuisine = cuisines[i % cuisines.length];
      const recipePromise = generateTemplateRecipe(userIngredients, {
        ...preferences,
        cuisine,
      });
      recipePromises.push(recipePromise);
    }

    const generatedRecipes = await Promise.all(recipePromises);
    recipes.push(...generatedRecipes);
  }

  console.log(`[FREE RECIPE] ✅ Generated ${recipes.length} recipes with images`);
  return recipes;
}

/**
 * Generate recipe from natural language query using Gemini AI or templates
 */
export async function generateFreeRecipeFromQuery(
  query: string,
  userIngredients: string[],
  preferences?: {
    servings?: number;
    maxTime?: number;
    dietType?: string;
    language?: string;
  }
): Promise<Recipe> {
  console.log(`[FREE RECIPE FROM QUERY] Generating recipe for: "${query}"`);

  // Try Gemini AI first if available (better at understanding natural language)
  if (isGeminiAvailable()) {
    console.log('[FREE RECIPE FROM QUERY] Using Gemini AI for query understanding...');
    try {
      const geminiRecipe = await generateRecipeWithGemini(userIngredients, query, preferences);
      if (geminiRecipe) {
        console.log(`[FREE RECIPE FROM QUERY] ✅ Gemini generated: "${geminiRecipe.title}"`);
        return geminiRecipe;
      }
    } catch (error) {
      console.warn('[FREE RECIPE FROM QUERY] Gemini failed, falling back to templates:', error);
    }
  }

  // Fallback to template-based generation with cuisine extraction
  console.log('[FREE RECIPE FROM QUERY] Using template-based generation...');
  
  const queryLower = query.toLowerCase();
  let cuisine: string | undefined;

  if (queryLower.includes('italian') || queryLower.includes('pasta')) {
    cuisine = 'italian';
  } else if (queryLower.includes('asian') || queryLower.includes('chinese') || queryLower.includes('stir')) {
    cuisine = 'asian';
  } else if (queryLower.includes('mexican') || queryLower.includes('taco') || queryLower.includes('burrito')) {
    cuisine = 'mexican';
  } else if (queryLower.includes('mediterranean') || queryLower.includes('greek')) {
    cuisine = 'mediterranean';
  } else if (queryLower.includes('american') || queryLower.includes('burger') || queryLower.includes('grill')) {
    cuisine = 'american';
  } else if (queryLower.includes('indian') || queryLower.includes('curry')) {
    cuisine = 'indian';
  } else if (queryLower.includes('thai')) {
    cuisine = 'thai';
  } else if (queryLower.includes('french')) {
    cuisine = 'french';
  }

  const recipe = await generateTemplateRecipe(userIngredients, {
    ...preferences,
    cuisine,
  });

  console.log(`[FREE RECIPE FROM QUERY] ✅ Generated: "${recipe.title}"`);
  return recipe;
}
