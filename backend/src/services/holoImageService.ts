/**
 * HOLO Image Service
 * AI-powered recipe image generation using DALL-E 3 (OpenAI).
 *
 * Generates ultra-clean, premium, isolated food images (PNG with transparent background)
 * for professional product-style food photography. xAI Grok was the primary
 * until 12 Oct 2026, when OpenAI became the only AI provider (Mariia).
 */

import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { billRawCall, releaseReservation } from '../utils/aiBilling.js';
import { guardRawCall } from '../utils/paidCallGuard.js';
import { estimateImageCostEur } from '../utils/aiCostEstimator.js';
import type { SpendReservation } from '../utils/aiSpendLedger.js';

/** What image generation spend is attributed to in the ledger. */
const IMAGE_FEATURE_KEY = 'recipe.image_generate';

// ============================================
// TYPES & INTERFACES
// ============================================

export interface RecipeImageRequest {
  recipeId: string;
  recipeName: string;
  description?: string;
  ingredients: Array<{ name: string; quantity?: number; unit?: string }>;
  mealType?: string;
  variationId?: number; // For regeneration with different variation
}

export interface RecipeImageResponse {
  imageUrl: string;
  cached: boolean;
  variationId: number;
  generatedAt: string;
}

// ============================================
// CONSTANTS
// ============================================

const IMAGE_TIMEOUT = 60000; // 60 seconds for HD image generation

// In-memory cache for generated images (supplement to database cache)
const imageCache = new Map<string, { url: string; timestamp: number; variationId: number }>();
const MEMORY_CACHE_TTL = 30 * 60 * 1000; // 30 minutes

// ============================================
// NEGATIVE PROMPT (MANDATORY)
// ============================================

const NEGATIVE_PROMPT = `background,
wall,
table,
kitchen,
surface,
props,
cutlery,
hands,
text,
logo,
watermark,
extra ingredients,
multiple plates,
messy food,
cartoon,
illustration,
3d character,
plastic look,
blur,
soft edges,
halo,
fake cutout`;

// ============================================
// PROMPT BUILDER
// ============================================

/**
 * Build the HOLO FOOD LUX prompt for recipe image generation
 */
function buildHoloFoodPrompt(
  recipeName: string,
  description: string,
  ingredients: Array<{ name: string; quantity?: number; unit?: string }>,
  mealType?: string
): string {
  // Extract main food components from recipe name and description
  const mainFood = extractMainFood(recipeName, description);
  const toppings = extractToppings(ingredients);
  const sauce = extractSauce(ingredients);
  const ingredientList = ingredients.slice(0, 8).map(i => i.name).join(', ');

  return `Ultra-premium HOLO food style. Clean, modern, minimal, Apple-level quality. Photorealistic food render with soft studio lighting. Natural colors, no oversaturation. Crisp edges, realistic textures, subtle highlights. Designed to be placed over app UI backgrounds. Isolated food subject, no background, transparent PNG.

Dish: ${recipeName}.

${mainFood ? `${mainFood}` : `A beautifully prepared ${recipeName}`}${toppings.length > 0 ? `, topped with ${toppings.join(', ')}` : ''}${sauce ? `, finished with ${sauce}` : ''}.

Ingredients strictly limited to: ${ingredientList}.

Single plate only. Centered composition. 45-degree camera angle. Soft diffused studio light from top-left. Gentle rim light for separation. Shallow depth of field. Natural shadows under the plate only (very soft contact shadow).

The food must look REAL, appetizing, and perfectly cut out. Professional commercial food photography quality. Like high-end grocery product images or Apple product cutouts.

DO NOT include: ${NEGATIVE_PROMPT}`;
}

/**
 * Extract main food element from recipe name and description
 */
function extractMainFood(recipeName: string, description: string): string {
  const nameLower = recipeName.toLowerCase();
  
  // Common main food patterns
  const patterns: Record<string, string> = {
    'pancake': 'A tall stack of fluffy golden pancakes',
    'waffle': 'Crispy golden Belgian waffles',
    'salad': 'A fresh colorful salad arrangement',
    'pasta': 'Perfectly twirled pasta on a fork and plate',
    'pizza': 'A perfectly baked pizza with crispy crust',
    'burger': 'A towering gourmet burger with fresh ingredients',
    'sandwich': 'A stacked artisan sandwich cut diagonally',
    'soup': 'A steaming bowl of creamy soup',
    'steak': 'A perfectly seared medium-rare steak',
    'chicken': 'Golden crispy roasted chicken',
    'fish': 'Perfectly cooked fillet with crispy skin',
    'salmon': 'Seared salmon with crispy skin',
    'sushi': 'Elegant sushi rolls arranged artistically',
    'curry': 'Rich aromatic curry with steam rising',
    'rice': 'Fluffy steamed rice as a side',
    'cake': 'A slice of layered cake with frosting',
    'pie': 'A golden-crusted pie slice with filling visible',
    'cookie': 'Fresh-baked cookies with melty chocolate',
    'ice cream': 'Scoops of creamy ice cream',
    'smoothie': 'A thick colorful smoothie in a glass',
    'toast': 'Crispy toast with golden edges',
    'eggs': 'Perfectly cooked eggs with runny yolks',
    'omelette': 'A fluffy folded omelette',
    'tacos': 'Authentic tacos with fresh toppings',
    'bowl': 'A colorful arranged buddha bowl',
  };

  for (const [key, value] of Object.entries(patterns)) {
    if (nameLower.includes(key)) {
      return value;
    }
  }

  // Default to recipe name
  return `A beautifully plated ${recipeName}`;
}

/**
 * Extract toppings from ingredients
 */
function extractToppings(ingredients: Array<{ name: string }>): string[] {
  const toppingKeywords = [
    'cheese', 'herb', 'basil', 'parsley', 'cilantro', 'mint', 'dill',
    'sesame', 'nuts', 'almonds', 'walnuts', 'seeds', 'sprouts',
    'avocado', 'tomato', 'onion', 'scallion', 'green onion',
    'bacon', 'egg', 'cream', 'sour cream', 'croutons',
    'fruit', 'berries', 'banana', 'strawberry', 'blueberry',
    'chocolate', 'whipped cream', 'caramel', 'powdered sugar'
  ];

  const toppings: string[] = [];
  for (const ingredient of ingredients) {
    const nameLower = ingredient.name.toLowerCase();
    for (const keyword of toppingKeywords) {
      if (nameLower.includes(keyword) && !toppings.includes(ingredient.name)) {
        toppings.push(ingredient.name);
        break;
      }
    }
    if (toppings.length >= 3) break;
  }

  return toppings;
}

/**
 * Extract sauce/drizzle from ingredients
 */
function extractSauce(ingredients: Array<{ name: string }>): string | null {
  const sauceKeywords = [
    'sauce', 'syrup', 'maple', 'honey', 'dressing', 'drizzle',
    'gravy', 'glaze', 'reduction', 'aioli', 'mayo', 'ketchup',
    'mustard', 'pesto', 'salsa', 'vinaigrette', 'olive oil', 'butter'
  ];

  for (const ingredient of ingredients) {
    const nameLower = ingredient.name.toLowerCase();
    for (const keyword of sauceKeywords) {
      if (nameLower.includes(keyword)) {
        return `glossy ${ingredient.name} dripping elegantly`;
      }
    }
  }

  return null;
}

// ============================================
// CACHE MANAGEMENT
// ============================================

/**
 * Generate cache key for recipe image
 */
function getCacheKey(recipeId: string, variationId: number = 0): string {
  return `holo_image_${recipeId}_v${variationId}`;
}

/**
 * Get cached image from memory
 */
function getMemoryCache(cacheKey: string): string | null {
  const cached = imageCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < MEMORY_CACHE_TTL) {
    return cached.url;
  }
  return null;
}

/**
 * Set memory cache
 */
function setMemoryCache(cacheKey: string, url: string, variationId: number): void {
  imageCache.set(cacheKey, {
    url,
    timestamp: Date.now(),
    variationId
  });
}

/**
 * Get cached image from database
 */
async function getDatabaseCache(recipeId: string, variationId: number): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from('recipe_image_cache')
      .select('image_url')
      .eq('recipe_id', recipeId)
      .eq('variation_id', variationId)
      .single();

    if (error || !data) {
      return null;
    }

    return data.image_url;
  } catch (error) {
    console.warn('[HOLO IMAGE] Database cache lookup failed:', error);
    return null;
  }
}

/**
 * Save image to database cache
 */
async function saveDatabaseCache(
  recipeId: string,
  imageUrl: string,
  variationId: number,
  recipeName: string
): Promise<void> {
  try {
    await supabase
      .from('recipe_image_cache')
      .upsert({
        recipe_id: recipeId,
        image_url: imageUrl,
        variation_id: variationId,
        recipe_name: recipeName,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'recipe_id,variation_id'
      });
  } catch (error) {
    console.warn('[HOLO IMAGE] Failed to save to database cache:', error);
  }
}

// ============================================
// IMAGE GENERATION
// ============================================

/**
 * Generate with DALL-E 3 (if OpenAI available)
 */
async function generateWithDALLE3(prompt: string, reservation?: SpendReservation): Promise<string | null> {
  if (!env.OPENAI_API_KEY) {
    console.log('[HOLO IMAGE] OPENAI_API_KEY not configured, skipping DALL-E 3');
    releaseReservation('dall-e-3', reservation);
    return null;
  }

  let billed = false;
  try {
    console.log('[HOLO IMAGE] Generating with DALL-E 3...');
    
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), IMAGE_TIMEOUT);

    const response = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'dall-e-3',
        prompt: prompt,
        n: 1,
        size: '1024x1024',
        quality: 'hd',
        style: 'natural',
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error('[HOLO IMAGE] DALL-E 3 API error:', response.status, errorData);
      return null;
    }

    const data: any = await response.json();
    const imageUrl = data.data?.[0]?.url;

    if (imageUrl) {
      console.log('[HOLO IMAGE] ✅ DALL-E 3 generated image successfully');
      // 'hd' above doubles the price per image; the estimator knows that.
      billRawCall({ model: 'dall-e-3', images: data.data?.length ?? 1, quality: 'hd', reservation });
      billed = true;
      return imageUrl;
    }

    return null;
  } catch (error: any) {
    if (error.name === 'AbortError') {
      console.error('[HOLO IMAGE] DALL-E 3 timeout');
    } else {
      console.error('[HOLO IMAGE] DALL-E 3 error:', error.message);
    }
    return null;
  } finally {
    if (!billed) releaseReservation('dall-e-3', reservation);
  }
}

// ============================================
// MAIN EXPORT FUNCTIONS
// ============================================

/**
 * Generate HOLO-style recipe image
 * 
 * Uses DALL-E 3 (OpenAI), with a stock image when it cannot be reached.
 * Caches results by recipe_id + variation_id
 * 
 * @param request - Recipe image request details
 * @returns RecipeImageResponse with image URL
 */
export async function generateHoloRecipeImage(
  request: RecipeImageRequest
): Promise<RecipeImageResponse> {
  const {
    recipeId,
    recipeName,
    description = '',
    ingredients,
    mealType,
    variationId = 0
  } = request;

  const cacheKey = getCacheKey(recipeId, variationId);

  // Check memory cache first (fastest)
  const memoryCached = getMemoryCache(cacheKey);
  if (memoryCached) {
    console.log(`[HOLO IMAGE] ⚡ Memory cache hit for "${recipeName}" (v${variationId})`);
    return {
      imageUrl: memoryCached,
      cached: true,
      variationId,
      generatedAt: new Date().toISOString()
    };
  }

  // Check database cache
  const dbCached = await getDatabaseCache(recipeId, variationId);
  if (dbCached) {
    console.log(`[HOLO IMAGE] 💾 Database cache hit for "${recipeName}" (v${variationId})`);
    setMemoryCache(cacheKey, dbCached, variationId);
    return {
      imageUrl: dbCached,
      cached: true,
      variationId,
      generatedAt: new Date().toISOString()
    };
  }

  // Generate new image
  console.log(`[HOLO IMAGE] 🎨 Generating new image for "${recipeName}" (v${variationId})`);
  
  // Build the HOLO FOOD LUX prompt
  const prompt = buildHoloFoodPrompt(recipeName, description, ingredients, mealType);

  // Asked here rather than inside the provider: it is a `fetch` call that bills
  // itself, and a refusal applies to the caller, not to a vendor. Placed after
  // both caches so a cached image stays free for everyone, and a refusal lands
  // on the stock image rather than an error — an image is decoration here.
  let imageUrl: string | null = null;
  let mayGenerate = false;
  let reservation: SpendReservation | undefined;
  try {
    reservation = await guardRawCall({
      model: 'dall-e-3',
      featureKey: IMAGE_FEATURE_KEY,
      reserveEur: estimateImageCostEur('dall-e-3', 1, 'hd'),
    });
    mayGenerate = true;
  } catch {
    // Refused, or the guard could not decide: either way, no paid image.
  }
  if (mayGenerate) {
    imageUrl = await generateWithDALLE3(prompt, reservation);
  } else {
    console.log('[HOLO IMAGE] Paid image generation not available for this caller, using stock fallback');
  }

  // If generation failed, use fallback stock image
  if (!imageUrl) {
    console.log(`[HOLO IMAGE] ⚠️ DALL-E 3 failed, using stock fallback`);
    imageUrl = getStockFallbackImage(recipeName, mealType);
  }

  // Cache the result
  setMemoryCache(cacheKey, imageUrl, variationId);
  await saveDatabaseCache(recipeId, imageUrl, variationId, recipeName);

  console.log(`[HOLO IMAGE] ✅ Image ready for "${recipeName}" (v${variationId})`);

  return {
    imageUrl,
    cached: false,
    variationId,
    generatedAt: new Date().toISOString()
  };
}

/**
 * Regenerate recipe image with new variation
 * 
 * Creates a new image with incremented variation_id
 * Useful for "Another photo" feature
 */
export async function regenerateRecipeImage(
  request: RecipeImageRequest
): Promise<RecipeImageResponse> {
  // Determine next variation ID
  const nextVariationId = (request.variationId || 0) + 1;
  
  return generateHoloRecipeImage({
    ...request,
    variationId: nextVariationId
  });
}

/**
 * Get existing recipe image (cache only, no generation)
 */
export async function getExistingRecipeImage(
  recipeId: string,
  variationId: number = 0
): Promise<string | null> {
  const cacheKey = getCacheKey(recipeId, variationId);
  
  // Check memory cache
  const memoryCached = getMemoryCache(cacheKey);
  if (memoryCached) {
    return memoryCached;
  }

  // Check database cache
  const dbCached = await getDatabaseCache(recipeId, variationId);
  if (dbCached) {
    setMemoryCache(cacheKey, dbCached, variationId);
    return dbCached;
  }

  return null;
}

/**
 * Clear image cache for a recipe
 */
export async function clearRecipeImageCache(recipeId: string): Promise<void> {
  // Clear memory cache entries for this recipe
  for (const [key] of imageCache) {
    if (key.startsWith(`holo_image_${recipeId}_`)) {
      imageCache.delete(key);
    }
  }

  // Clear database cache
  try {
    await supabase
      .from('recipe_image_cache')
      .delete()
      .eq('recipe_id', recipeId);
  } catch (error) {
    console.warn('[HOLO IMAGE] Failed to clear database cache:', error);
  }
}

// ============================================
// FALLBACK STOCK IMAGES
// ============================================

/**
 * Get a high-quality stock fallback image when AI generation fails
 */
function getStockFallbackImage(recipeName: string, mealType?: string): string {
  const nameLower = recipeName.toLowerCase();
  const mealTypeLower = (mealType || '').toLowerCase();

  // Hash for consistent but varied selection
  const hash = (str: string): number => {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h) + str.charCodeAt(i);
      h = h & h;
    }
    return Math.abs(h);
  };

  // Premium stock images organized by category (clean, appetizing shots)
  const stockImages: Record<string, string[]> = {
    breakfast: [
      'https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1484723091739-30a097e8f929?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1525351484163-7529414344d8?w=1024&h=1024&fit=crop&q=95',
    ],
    lunch: [
      'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=1024&h=1024&fit=crop&q=95',
    ],
    dinner: [
      'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1493770348161-369560ae357d?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=1024&h=1024&fit=crop&q=95',
    ],
    dessert: [
      'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1606890737304-57a1ca8a5b62?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=1024&h=1024&fit=crop&q=95',
    ],
    default: [
      'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1493770348161-369560ae357d?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1476224203421-9ac39bcb3327?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=1024&h=1024&fit=crop&q=95',
      'https://images.unsplash.com/photo-1498837167922-ddd27525d352?w=1024&h=1024&fit=crop&q=95',
    ],
  };

  const titleHash = hash(recipeName);

  // Check meal type
  if (mealTypeLower && stockImages[mealTypeLower]) {
    const images = stockImages[mealTypeLower];
    return images[titleHash % images.length];
  }

  // Check recipe name for hints
  if (nameLower.includes('breakfast') || nameLower.includes('pancake') || nameLower.includes('waffle') || nameLower.includes('egg')) {
    const images = stockImages.breakfast;
    return images[titleHash % images.length];
  }
  if (nameLower.includes('dessert') || nameLower.includes('cake') || nameLower.includes('cookie') || nameLower.includes('chocolate')) {
    const images = stockImages.dessert;
    return images[titleHash % images.length];
  }
  if (nameLower.includes('lunch') || nameLower.includes('salad') || nameLower.includes('sandwich')) {
    const images = stockImages.lunch;
    return images[titleHash % images.length];
  }

  // Default fallback
  const defaultImages = stockImages.default;
  return defaultImages[titleHash % defaultImages.length];
}

/**
 * Check if HOLO image generation is available
 */
export function isHoloImageGenerationAvailable(): boolean {
  return !!env.OPENAI_API_KEY;
}

/**
 * Get image generation provider info.
 *
 * `fallback` is kept in the shape for the app, which already reads it; there
 * is no second provider behind DALL-E 3 any more, only the stock image.
 */
export function getImageGenerationProviderInfo(): {
  primary: string | null;
  fallback: string | null;
  available: boolean;
} {
  return {
    primary: env.OPENAI_API_KEY ? 'dall-e-3' : null,
    fallback: null,
    available: isHoloImageGenerationAvailable()
  };
}

