/**
 * Recipe Translation Service
 * Handles translation caching for recipes
 * - List/suggestions: return cached translation only (no LLM calls)
 * - Details: generate translation on-demand if not cached, then cache
 */

import { supabase } from '../config/supabase.js';
import { executeWithFallback, callGemini, callOpenAI } from './aiService.js';
import { SupportedLanguageCode, getLanguageName } from '../utils/languageDetection.js';
import { Recipe } from './recipeService.js';
import { estimateTokens } from './holoScopedContext.js';
import { ACTION_TOKEN_LIMITS } from '../config/costGuard.js';
import { withOwnTokenAllowance } from '../utils/aiUsageContext.js';
import type { LocalizableRecipeText } from '../utils/recipeTextLanguage.js';

export interface RecipeTranslation {
  id: string;
  recipe_id: string;
  lang_code: string;
  title: string;
  description: string | null;
  ingredients: any[];
  steps: any[];
  tags: string[];
  meal_type: string | null;
  diet_type: string | null;
  created_at: string;
  updated_at: string;
}

export interface TranslatedRecipe extends Recipe {
  is_translated: boolean;
  translation_lang: string;
}

/**
 * Completion ceiling for a translated recipe payload.
 *
 * A translation is bounded by its input: the same recipe in another language,
 * with no new ingredients or steps. It asked for 2000 as a guess at that bound,
 * which the billing guard clamped to 1200 on every call — so 1200 is what these
 * requests have actually been sending.
 *
 * 438 recorded completions over 60 days say that was never a problem. A reply
 * stopped by `max_tokens` reports `completion_tokens` equal to the limit, and
 * the group holding these calls has none at 1200: the largest is 1044 and the
 * 95th percentile is 840. Truncation would be visible and is absent.
 *
 * So this is the effective value made explicit, not a new restriction. It is
 * stated here because a request for headroom nobody uses cost a warning on every
 * translation, and a warning that always fires is one nobody reads.
 */
const TRANSLATION_MAX_OUTPUT_TOKENS = 1200;

/**
 * What one part of a recipe sent by `translateRecipeWords` may hold, in
 * estimated tokens. A translation runs up to ~1.6× its source (English into
 * Ukrainian measured 1.57×) and the estimate can read 1.2× low, so a part's
 * answer stays inside the 1,500-token output limit.
 */
export const TRANSLATION_PART_TOKEN_BUDGET = 760;

type WordSlot = { key: 't' | 'd' | 'i' | 's'; index: number; text: string; cost: number };

/**
 * The recipe's words in reading order, as one part or two balanced ones; null
 * when they do not fit two, and the recipe stays in its own language.
 */
export function splitRecipeWords(content: LocalizableRecipeText): WordSlot[][] | null {
  const slot = (key: WordSlot['key'], index: number, text: string): WordSlot => ({ key, index, text, cost: estimateTokens(JSON.stringify(text)) + 1 });
  const slots = [
    slot('t', 0, content.title),
    ...(content.description ? [slot('d', 0, content.description)] : []),
    ...content.ingredients.map((ing, i) => slot('i', i, ing.name)),
    ...content.steps.map((step, i) => slot('s', i, step.description)),
  ];
  const total = slots.reduce((n, s) => n + s.cost, 0);
  if (total <= TRANSLATION_PART_TOKEN_BUDGET) return [slots];

  let best: { at: number; worst: number } | null = null;
  let head = 0;
  for (let at = 1; at < slots.length; at++) {
    head += slots[at - 1].cost;
    const worst = Math.max(head, total - head);
    if (worst <= TRANSLATION_PART_TOKEN_BUDGET && (!best || worst < best.worst)) best = { at, worst };
  }
  return best ? [slots.slice(0, best.at), slots.slice(best.at)] : null;
}

async function translateWordPart(part: WordSlot[], langCode: SupportedLanguageCode): Promise<WordSlot[] | null> {
  const payload: Record<string, string | string[]> = {};
  for (const s of part) {
    if (s.key === 't' || s.key === 'd') payload[s.key] = s.text;
    else ((payload[s.key] ??= []) as string[]).push(s.text);
  }
  const prompt = `Translate the recipe text below into ${getLanguageName(langCode)}. Return JSON with the same keys (t title, d description, i ingredient names, s steps), every list the same length and order. Keep every number, amount, unit and time exactly as written. Translate only; add or drop nothing. No markdown.

${JSON.stringify(payload)}`;

  const response = await executeWithFallback('translation', async (provider) => {
    const call = provider === 'gemini' ? callGemini : provider === 'openai' ? callOpenAI : null;
    if (!call) throw new Error(`Provider ${provider} not supported for translation`);
    const result = await call(prompt, { temperature: 0.3, maxTokens: ACTION_TOKEN_LIMITS.output, jsonMode: true });
    return JSON.parse(result.trim().replace(/^```(?:json)?\n?|```$/g, ''));
  });

  const lists: Record<string, unknown> = response ?? {};
  for (const key of ['i', 's'] as const) {
    if (payload[key] && (!Array.isArray(lists[key]) || (lists[key] as unknown[]).length !== payload[key].length)) return null;
  }
  const next = { i: 0, s: 0 };
  return part.map((s) => {
    const value = s.key === 't' || s.key === 'd' ? lists[s.key] : (lists[s.key] as unknown[])[next[s.key]++];
    return { ...s, text: typeof value === 'string' && value.trim() ? value.trim() : s.text };
  });
}

/**
 * Recipe Translation Service
 */
export const recipeTranslationService = {
  /**
   * Get cached translation for a recipe (no LLM call)
   * Used for list/suggestions endpoints
   */
  getCachedTranslation: async (
    recipeId: string,
    langCode: SupportedLanguageCode
  ): Promise<RecipeTranslation | null> => {
    const { data, error } = await supabase
      .from('recipe_translations')
      .select('*')
      .eq('recipe_id', recipeId)
      .eq('lang_code', langCode)
      .single();
    
    if (error || !data) {
      return null;
    }
    
    return data as RecipeTranslation;
  },

  /**
   * Get recipe with translation applied (cached only, no generation)
   * Used for list/suggestions endpoints
   */
  getRecipeWithCachedTranslation: async (
    recipe: Recipe,
    langCode: SupportedLanguageCode
  ): Promise<TranslatedRecipe> => {
    // If recipe is already in target language, return as-is
    if (langCode === 'en') {
      return {
        ...recipe,
        is_translated: false,
        translation_lang: 'en',
      };
    }
    
    const translation = await recipeTranslationService.getCachedTranslation(recipe.id, langCode);
    
    if (translation) {
      return {
        ...recipe,
        title: translation.title,
        description: translation.description || recipe.description,
        ingredients: translation.ingredients || recipe.ingredients,
        steps: translation.steps || recipe.steps,
        tags: translation.tags || recipe.tags,
        meal_type: translation.meal_type || recipe.meal_type,
        diet_type: translation.diet_type || recipe.diet_type,
        is_translated: true,
        translation_lang: langCode,
      };
    }
    
    // Return canonical (untranslated) recipe
    return {
      ...recipe,
      is_translated: false,
      translation_lang: 'en',
    };
  },

  /**
   * Get or generate translation for recipe details
   * Used for recipe detail endpoint (high intent = worth LLM cost)
   */
  getOrGenerateTranslation: async (
    recipe: Recipe,
    langCode: SupportedLanguageCode
  ): Promise<TranslatedRecipe> => {
    // If recipe is already in target language, return as-is
    if (langCode === 'en') {
      return {
        ...recipe,
        is_translated: false,
        translation_lang: 'en',
      };
    }
    
    // Check cache first
    const cached = await recipeTranslationService.getCachedTranslation(recipe.id, langCode);
    
    if (cached) {
      console.log(`[TRANSLATION] Cache hit for recipe ${recipe.id} in ${langCode}`);
      return {
        ...recipe,
        title: cached.title,
        description: cached.description || recipe.description,
        ingredients: cached.ingredients || recipe.ingredients,
        steps: cached.steps || recipe.steps,
        tags: cached.tags || recipe.tags,
        meal_type: cached.meal_type || recipe.meal_type,
        diet_type: cached.diet_type || recipe.diet_type,
        is_translated: true,
        translation_lang: langCode,
      };
    }
    
    console.log(`[TRANSLATION] Cache miss for recipe ${recipe.id} in ${langCode}, generating...`);
    
    // Generate translation
    const translation = await recipeTranslationService.generateTranslation(recipe, langCode);
    
    // Cache the translation (upsert to handle race conditions)
    await recipeTranslationService.cacheTranslation(recipe.id, langCode, translation);
    
    return {
      ...recipe,
      ...translation,
      is_translated: true,
      translation_lang: langCode,
    };
  },

  /**
   * Generate translation using AI
   * IMPORTANT: Preserves quantities, units, and times exactly
   */
  generateTranslation: async (
    recipe: Recipe,
    langCode: SupportedLanguageCode
  ): Promise<Partial<Recipe>> => {
    const languageName = getLanguageName(langCode);
    
    const prompt = `Translate this recipe to ${languageName} (${langCode}).

CRITICAL RULES:
1. PRESERVE all quantities, units, and times EXACTLY (e.g., "200g" stays "200g", "30 minutes" stays "30 minutes")
2. DO NOT invent or modify any ingredients or steps
3. Translate ONLY the text content (names, descriptions)
4. Keep the JSON structure exactly the same
5. Return ONLY valid JSON, no markdown

Recipe to translate:
${JSON.stringify({
  title: recipe.title,
  description: recipe.description,
  ingredients: recipe.ingredients,
  steps: recipe.steps,
  tags: recipe.tags,
  meal_type: recipe.meal_type,
  diet_type: recipe.diet_type,
})}

Return the translated recipe in the same JSON format.`;

    try {
      const response = await executeWithFallback(
        'translation',
        async (provider) => {
          let result: string;
          if (provider === 'gemini') {
            result = await callGemini(prompt, {
              temperature: 0.3, // Low temperature for accurate translation
              maxTokens: TRANSLATION_MAX_OUTPUT_TOKENS,
              jsonMode: true,
            });
          } else if (provider === 'openai') {
            result = await callOpenAI(prompt, {
              temperature: 0.3,
              maxTokens: TRANSLATION_MAX_OUTPUT_TOKENS,
              jsonMode: true,
            });
          } else {
            throw new Error(`Provider ${provider} not supported for translation`);
          }

          let jsonText = result.trim();
          if (jsonText.startsWith('```json')) {
            jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
          } else if (jsonText.startsWith('```')) {
            jsonText = jsonText.replace(/```\n?/g, '');
          }

          return JSON.parse(jsonText);
        }
      );
      
      return {
        title: response.title || recipe.title,
        description: response.description || recipe.description,
        ingredients: response.ingredients || recipe.ingredients,
        steps: response.steps || recipe.steps,
        tags: response.tags || recipe.tags,
        meal_type: response.meal_type || recipe.meal_type,
        diet_type: response.diet_type || recipe.diet_type,
      };
    } catch (error) {
      console.error(`[TRANSLATION] Failed to generate translation for ${recipe.id}:`, error);
      // Return original recipe on error
      return {
        title: recipe.title,
        description: recipe.description,
        ingredients: recipe.ingredients,
        steps: recipe.steps,
        tags: recipe.tags,
        meal_type: recipe.meal_type,
        diet_type: recipe.diet_type,
      };
    }
  },

  /**
   * A recipe's reader-facing words in another language: title, description,
   * ingredient names and step texts. Quantities, units and step numbers are
   * not sent; the caller keeps its own. A long recipe goes as two parts, each
   * its own call and its own action against the token limits. Null when the
   * recipe is longer than two parts or a part fails.
   */
  translateRecipeWords: async (
    content: LocalizableRecipeText,
    langCode: SupportedLanguageCode
  ): Promise<LocalizableRecipeText | null> => {
    const parts = splitRecipeWords(content);
    if (!parts) {
      console.warn('[TRANSLATION] Recipe too long to translate in two parts');
      return null;
    }
    try {
      const translated = await Promise.all(parts.map((part) => withOwnTokenAllowance(() => translateWordPart(part, langCode))));
      if (translated.some((part) => part === null)) return null;
      const out: LocalizableRecipeText = {
        ...content,
        ingredients: content.ingredients.map((ing) => ({ ...ing })),
        steps: content.steps.map((step) => ({ ...step })),
      };
      for (const s of translated.flat() as WordSlot[]) {
        if (s.key === 't') out.title = s.text;
        else if (s.key === 'd') out.description = s.text;
        else if (s.key === 'i') out.ingredients[s.index].name = s.text;
        else out.steps[s.index].description = s.text;
      }
      return out;
    } catch (error) {
      console.error(`[TRANSLATION] Failed to translate recipe words:`, error);
      return null;
    }
  },

  /**
   * Cache a translation (upsert)
   */
  cacheTranslation: async (
    recipeId: string,
    langCode: SupportedLanguageCode,
    translation: Partial<Recipe>
  ): Promise<void> => {
    const { error } = await supabase
      .from('recipe_translations')
      .upsert(
        {
          recipe_id: recipeId,
          lang_code: langCode,
          title: translation.title,
          description: translation.description,
          ingredients: translation.ingredients,
          steps: translation.steps,
          tags: translation.tags,
          meal_type: translation.meal_type,
          diet_type: translation.diet_type,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: 'recipe_id,lang_code',
        }
      );
    
    if (error) {
      console.error(`[TRANSLATION] Failed to cache translation for ${recipeId}:`, error);
    } else {
      console.log(`[TRANSLATION] Cached translation for ${recipeId} in ${langCode}`);
    }
  },

  /**
   * Batch get cached translations for multiple recipes
   * Used for list endpoints to minimize queries
   */
  batchGetCachedTranslations: async (
    recipeIds: string[],
    langCode: SupportedLanguageCode
  ): Promise<Map<string, RecipeTranslation>> => {
    if (recipeIds.length === 0 || langCode === 'en') {
      return new Map();
    }
    
    const { data, error } = await supabase
      .from('recipe_translations')
      .select('*')
      .in('recipe_id', recipeIds)
      .eq('lang_code', langCode);
    
    if (error || !data) {
      return new Map();
    }
    
    const translationMap = new Map<string, RecipeTranslation>();
    for (const translation of data) {
      translationMap.set(translation.recipe_id, translation as RecipeTranslation);
    }
    
    return translationMap;
  },

  /**
   * Apply cached translations to a list of recipes
   * Used for list/suggestions endpoints
   */
  applyBatchTranslations: async (
    recipes: Recipe[],
    langCode: SupportedLanguageCode
  ): Promise<TranslatedRecipe[]> => {
    if (langCode === 'en') {
      return recipes.map(r => ({
        ...r,
        is_translated: false,
        translation_lang: 'en',
      }));
    }
    
    const recipeIds = recipes.map(r => r.id);
    const translations = await recipeTranslationService.batchGetCachedTranslations(recipeIds, langCode);
    
    return recipes.map(recipe => {
      const translation = translations.get(recipe.id);
      
      if (translation) {
        return {
          ...recipe,
          title: translation.title,
          description: translation.description || recipe.description,
          ingredients: translation.ingredients || recipe.ingredients,
          steps: translation.steps || recipe.steps,
          tags: translation.tags || recipe.tags,
          meal_type: translation.meal_type || recipe.meal_type,
          diet_type: translation.diet_type || recipe.diet_type,
          is_translated: true,
          translation_lang: langCode,
        };
      }
      
      return {
        ...recipe,
        is_translated: false,
        translation_lang: 'en',
      };
    });
  },
};

/**
 * Translate recipe content for recipe library
 * Used for on-demand translation of recipe library items
 */
export async function translateRecipeContent(
  content: {
    title: string;
    description?: string | null;
    ingredients: Array<{ name: string; quantity: number; unit: string }>;
    steps: Array<{ number: number; description: string }>;
    tags: string[];
  },
  targetLanguage: SupportedLanguageCode
): Promise<{
  title: string;
  description: string | null;
  ingredients: Array<{ name: string; quantity: number; unit: string }>;
  steps: Array<{ number: number; description: string }>;
  tags: string[];
}> {
  if (targetLanguage === 'en') {
    return {
      title: content.title,
      description: content.description || null,
      ingredients: content.ingredients,
      steps: content.steps,
      tags: content.tags,
    };
  }

  const languageName = getLanguageName(targetLanguage);

  const prompt = `Translate this recipe content to ${languageName} (${targetLanguage}).

CRITICAL RULES:
1. PRESERVE all quantities, units, and times EXACTLY (e.g., "200g" stays "200g", "30 minutes" stays "30 minutes")
2. DO NOT invent or modify any ingredients or steps
3. Translate ONLY the text content (names, descriptions)
4. Keep the JSON structure exactly the same
5. Return ONLY valid JSON, no markdown
6. For ingredient names: translate ONLY the ingredient name itself, NOT quantity words
   - WRONG: "Грамів сиру" (Grams of cheese)
   - CORRECT: "Сир" (Cheese)
   - The quantity is stored separately, so ingredient names should be just the food item
7. Remove any quantity/measurement words from ingredient names (grams, cups, pieces, packets, etc.)
8. Make ingredient names natural and readable in ${languageName}

Content to translate:
${JSON.stringify(content, null, 2)}

Return the translated content in the same JSON format.`;

  try {
    const response = await executeWithFallback(
      'translation',
      async (provider) => {
        let result: string;
        if (provider === 'gemini') {
          result = await callGemini(prompt, {
            temperature: 0.3,
            maxTokens: TRANSLATION_MAX_OUTPUT_TOKENS,
            jsonMode: true,
          });
        } else if (provider === 'openai') {
          result = await callOpenAI(prompt, {
            temperature: 0.3,
            maxTokens: TRANSLATION_MAX_OUTPUT_TOKENS,
            jsonMode: true,
          });
        } else {
          throw new Error(`Provider ${provider} not supported for translation`);
        }

        let jsonText = result.trim();
        if (jsonText.startsWith('```json')) {
          jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
        } else if (jsonText.startsWith('```')) {
          jsonText = jsonText.replace(/```\n?/g, '');
        }

        return JSON.parse(jsonText);
      }
    );

    // Clean ingredient names to remove any quantity words that AI might have included
    const cleanedIngredients = (response.ingredients || content.ingredients).map((ing: any) => {
      if (typeof ing.name === 'string') {
        let cleanName = ing.name;
        // Remove quantity words at the start (various languages)
        cleanName = cleanName.replace(/^(grams?|g|kilograms?|kg|milliliters?|ml|liters?|l|cups?|tablespoons?|tbsp|teaspoons?|tsp|ounces?|oz|pounds?|lb|pieces?|pcs?|packets?|packages?|cans?|jars?|bottles?|bunches?|sprigs?|cloves?|slices?|pinch(es)?)\s+(of\s+)?/gi, '');
        // Ukrainian
        cleanName = cleanName.replace(/^(грам(ів)?|кілограм(ів)?|мілілітр(ів)?|літр(ів)?|чашк[иа]?|столов[иіа]х?\s*ложк[иа]?|чайн[иіа]х?\s*ложк[иа]?|унц[іи]й?|фунт(ів)?|штук[иа]?|пакет(ів)?|банк[иа]?|пляшк[иа]?|пучк(ів)?|зубчик(ів)?|скибк[иа]?|щіпк[иа]?|склянк[иа]?)\s+/gi, '');
        // Russian
        cleanName = cleanName.replace(/^(грамм(ов)?|килограмм(ов)?|миллилитр(ов)?|литр(ов)?|чашк[иа]?|столов[ыа]х?\s*ложк[иа]?|чайн[ыа]х?\s*ложк[иа]?|унци[йи]?|фунт(ов)?|штук[иа]?|пакет(ов)?|банк[иа]?|бутылк[иа]?|пучк(ов)?|зубчик(ов)?|ломтик(ов)?|щепотк[иа]?|стакан(ов)?)\s+/gi, '');
        // German
        cleanName = cleanName.replace(/^(gramm|kilogramm|milliliter|liter|tassen?|esslöffel|teelöffel|unzen?|pfund|stück[e]?|pakete?|dosen?|flaschen?|bund|zehen?|scheiben?|prisen?)\s+/gi, '');
        // Spanish
        cleanName = cleanName.replace(/^(gramos?|kilogramos?|mililitros?|litros?|tazas?|cucharadas?|cucharaditas?|onzas?|libras?|piezas?|paquetes?|latas?|botellas?|manojos?|dientes?|rebanadas?|pizcas?)\s+(de\s+)?/gi, '');
        // French
        cleanName = cleanName.replace(/^(grammes?|kilogrammes?|millilitres?|litres?|tasses?|cuillères?\s+à\s+soupe|cuillères?\s+à\s+café|onces?|livres?|pièces?|paquets?|boîtes?|bouteilles?|bouquets?|gousses?|tranches?|pincées?)\s+(de\s+)?/gi, '');
        // Italian
        cleanName = cleanName.replace(/^(grammi?|chilogrammi?|millilitri?|litri?|tazze?|cucchiai?|cucchiaini?|once?|libbre?|pezzi?|pacchetti?|lattine?|bottiglie?|mazzi?|spicchi?|fette?|pizzichi?)\s+(di\s+)?/gi, '');
        // Polish
        cleanName = cleanName.replace(/^(gram(ów)?|kilogram(ów)?|mililitr(ów)?|litr(ów)?|filiżank[ia]?|łyżk[ia]?\s+stołow[aey]ch?|łyżeczk[ia]?|uncj[ia]?|funt(ów)?|sztuk[ia]?|paczk[ia]?|puszk[ia]?|butelek?|pęczk(ów)?|ząbk(ów)?|plaster(ków)?|szczyp(ty)?)\s+/gi, '');
        // Romanian
        cleanName = cleanName.replace(/^(grame?|kilograme?|mililitri?|litri?|căni?|linguri?|lingurițe?|uncii?|livre?|bucăți?|pachete?|conserve?|sticle?|legături?|căței?|felii?|vârfuri?)\s+(de\s+)?/gi, '');
        // Lithuanian
        cleanName = cleanName.replace(/^(gram(ų)?|kilogram(ų)?|mililitr(ų)?|litr(ų)?|puodeliai?|šaukšt(ų)?|arbatiniai?\s+šaukšteliai?|uncij(ų)?|svar(ų)?|vienet(ų)?|paket(ų)?|skardin(ių)?|butel(ių)?|ryšul(ių)?|skiltel(ių)?|griežin(ių)?|žiupsn(ių)?)\s+/gi, '');
        
        // Capitalize first letter
        cleanName = cleanName.trim();
        if (cleanName.length > 0) {
          cleanName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
        }
        return { ...ing, name: cleanName };
      }
      return ing;
    });

    return {
      title: response.title || content.title,
      description: response.description || content.description || null,
      ingredients: cleanedIngredients,
      steps: response.steps || content.steps,
      tags: response.tags || content.tags,
    };
  } catch (error) {
    console.error(`[TRANSLATION] Failed to translate recipe content:`, error);
    // Re-throw the error so the caller knows translation failed
    // This allows the caller to decide whether to use English fallback or retry
    throw error;
  }
}
