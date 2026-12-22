/**
 * Google Gemini Service (client)
 *
 * SECURITY: This file used to call the Gemini REST API directly with an
 * EXPO_PUBLIC_GEMINI_API_KEY. That key was bundled into the IPA/AAB and was
 * trivially extractable. All Gemini calls now go through the backend proxy
 * at /api/gemini/* (see backend/src/routes/geminiProxyRoutes.ts).
 *
 * The exposed key MUST be rotated in Google AI Studio after deploying this
 * change.
 */

import type { Recipe } from '@/store/useRecipeStore';
import { apiClient } from './api';
import { useAuthStore } from '@/store/useAuthStore';
import i18n from '@/i18n';

/**
 * Generate a recipe via the backend Gemini proxy.
 */
export async function generateRecipeWithGemini(
  userIngredients: string[],
  query?: string,
  preferences?: {
    cuisine?: string;
    servings?: number;
    maxTime?: number;
    dietType?: string;
    language?: string;
  }
): Promise<Recipe | null> {
  try {
    const token = useAuthStore.getState().session?.access_token;
    if (!token) {
      console.log('[GEMINI] Not authenticated, skipping');
      return null;
    }

    console.log('[GEMINI] Generating recipe via backend proxy...');
    const response = await apiClient.post<{ text: string | null }>(
      '/api/gemini/generate-recipe',
      {
        ingredients: userIngredients,
        query,
        preferences,
      },
      token,
      60_000,
    );

    if (!response.success || !response.data?.text) {
      console.warn('[GEMINI] proxy returned no text:', response.message);
      return null;
    }

    const recipe = parseGeminiRecipe(response.data.text, userIngredients);
    if (!recipe) {
      console.warn('[GEMINI] Failed to parse recipe');
      return null;
    }

    console.log(`[GEMINI] ✅ Recipe generated: "${recipe.title}"`);

    const imageUrl = await generateRecipeImageWithGemini(recipe.title, recipe.description ?? '');
    if (imageUrl) {
      recipe.image_url = imageUrl;
    }
    return recipe;
  } catch (error) {
    console.error('[GEMINI] Error generating recipe:', error);
    return null;
  }
}

/**
 * Generate recipe image — placeholder. Gemini Imagen is not generally available
 * via the REST API yet. When enabled, this should also go through the backend
 * proxy. Until then we return null and the app shows the Holo chef.
 */
export async function generateRecipeImageWithGemini(
  recipeName: string,
  _description: string
): Promise<string | null> {
  console.log(`[GEMINI] Image generation not yet available for "${recipeName}", using fallback`);
  return null;
}

/**
 * Parse Gemini response into Recipe object
 * @param responseText - The raw text response from Gemini
 * @param userIngredients - The user's selected ingredients to mark as available
 */
function parseGeminiRecipe(responseText: string, userIngredients: string[] = []): Recipe | null {
  try {
    // Extract JSON from response (handle markdown code blocks)
    let jsonText = responseText.trim();
    
    // Remove markdown code blocks if present
    if (jsonText.startsWith('```json')) {
      jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    } else if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/```\n?/g, '');
    }

    const recipeData = JSON.parse(jsonText);

    // Generate unique ID
    const id = `gemini-recipe-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;

    // Process ingredients and mark user's ingredients as available
    const processedIngredients = (recipeData.ingredients || []).map((ing: any) => {
      const ingName = typeof ing === 'string' ? ing : (ing.name || '');
      const ingLower = ingName.toLowerCase();
      
      // Check if this ingredient matches any of the user's selected ingredients
      const isFromUserSelection = userIngredients.some(userIng => {
        const userIngLower = userIng.toLowerCase();
        return ingLower.includes(userIngLower) || 
               userIngLower.includes(ingLower) ||
               // Match partial words (e.g., "tomato" matches "tomatoes")
               ingLower.split(' ').some((word: string) => word.length > 3 && userIngLower.includes(word)) ||
               userIngLower.split(' ').some(word => word.length > 3 && ingLower.includes(word));
      });
      
      return {
        name: ingName,
        quantity: ing.quantity || 1,
        unit: ing.unit || 'serving',
        available: isFromUserSelection,
      };
    });

    // Build Recipe object
    const recipe: Recipe = {
      id,
      title: recipeData.title || i18n.t('social.untitledRecipe'),
      description: recipeData.description || '',
      image_url: '', // Will be filled by image generation
      prepTime: recipeData.prepTime || 15,
      cookTime: recipeData.cookTime || 30,
      servings: recipeData.servings || 4,
      // Nutrition never comes from the model; only the server computes it.
      calories: null,
      protein: null,
      carbs: null,
      fats: null,
      costPerServing: recipeData.costPerServing || 5.0,
      ingredients: processedIngredients,
      steps: recipeData.steps || [],
      tags: recipeData.tags || ['gemini-generated'],
      meal_type: recipeData.meal_type || 'Dinner',
      diet_type: recipeData.diet_type,
      created_at: new Date().toISOString(),
    };

    return recipe;

  } catch (error) {
    console.error('[GEMINI] Failed to parse recipe:', error);
    return null;
  }
}

/**
 * Check if Gemini API is available.
 *
 * Now that calls go through the backend proxy, availability is tied to the
 * user being authenticated rather than to an embedded key.
 */
export function isGeminiAvailable(): boolean {
  return !!useAuthStore.getState().session?.access_token;
}

