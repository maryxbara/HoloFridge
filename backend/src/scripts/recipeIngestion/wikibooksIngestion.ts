/**
 * Wikibooks Cookbook Ingestion Script
 * 
 * Imports recipes from Wikibooks Cookbook (CC BY-SA 4.0)
 * Primary source for the HOLO recipe database
 * 
 * Source: https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents
 * License: CC BY-SA 4.0 (attribution required)
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { env } from '../../config/env.js';
import { fileURLToPath } from 'url';
import { logImport, type ImportStatus } from '../../services/recipeImportLogger.js';

function getSupabase(): SupabaseClient {
  const supabaseUrl = process.env.SUPABASE_URL || env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// Constants
const SOURCE_NAME = 'wikibooks';
const LICENSE_ID = 'CC-BY-SA-4.0';
const PARSER_VERSION = '1.0';
const WIKIBOOKS_API = 'https://en.wikibooks.org/w/api.php';
const USER_AGENT = 'HOLO-Fridge-RecipeIngestion/1.0 (contact: holo-fridge)';

// Types
interface WikibooksPage {
  pageid: number;
  title: string;
  revisions?: Array<{
    content: string;
  }>;
}

interface ParsedRecipe {
  title: string;
  description: string;
  ingredients: Array<{
    name: string;
    quantity: number | null;
    unit: string | null;
    notes: string | null;
  }>;
  steps: Array<{
    number: number;
    description: string;
  }>;
  prepTime: number | null;
  cookTime: number | null;
  servings: number | null;
  cuisine: string | null;
  mealType: string | null;
  dietType: string | null;
  categories: string[];
}

interface RawRecipe {
  source_name: string;
  source_recipe_id: string;
  source_url: string;
  license_id: string;
  attribution_text: string;
  raw_source_payload: any;
  parser_version: string;
  title: string;
  description: string | null;
  canonical_language: string;
  prep_time_minutes: number | null;
  cook_time_minutes: number | null;
  total_time_minutes: number | null;
  servings: number | null;
  ingredients: any[];
  steps: any[];
  cuisine: string | null;
  meal_type: string | null;
  diet_type: string | null;
  tags: string[];
  content_hash: string;
  import_status: string;
}

/**
 * Generate content hash for deduplication
 */
function generateContentHash(title: string, ingredients: any[], steps: any[]): string {
  const content = JSON.stringify({
    title: title.toLowerCase().trim(),
    ingredients: ingredients.map(i => i.name?.toLowerCase().trim()).sort(),
    steps: steps.map(s => s.description?.toLowerCase().trim().substring(0, 100)),
  });
  return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Fetch list of cookbook recipe pages from Wikibooks
 */
async function fetchCookbookPages(limit: number = 500): Promise<string[]> {
  const pages: string[] = [];
  let continueToken: string | undefined;
  
  console.log('[WIKIBOOKS] Fetching cookbook page list...');
  
  while (pages.length < limit) {
    const params = new URLSearchParams({
      action: 'query',
      list: 'categorymembers',
      cmtitle: 'Category:Recipes',
      cmlimit: '500',
      cmtype: 'page',
      format: 'json',
    });
    
    if (continueToken) {
      params.append('cmcontinue', continueToken);
    }
    
    try {
      const url = `${WIKIBOOKS_API}?${params}`;
      const data = await fetchJsonWithRetry(url);
      
      if (data.query?.categorymembers) {
        for (const member of data.query.categorymembers) {
          if (member.title.startsWith('Cookbook:') && !member.title.includes('/')) {
            pages.push(member.title);
          }
        }
      }
      
      if (data.continue?.cmcontinue) {
        continueToken = data.continue.cmcontinue;
      } else {
        break;
      }
    } catch (error) {
      console.error('[WIKIBOOKS] Error fetching page list:', error);
      break;
    }
  }
  
  console.log(`[WIKIBOOKS] Found ${pages.length} recipe pages`);
  return pages.slice(0, limit);
}

/**
 * Fetch page content from Wikibooks
 */
async function fetchPageContent(title: string): Promise<WikibooksPage | null> {
  const params = new URLSearchParams({
    action: 'query',
    titles: title,
    prop: 'revisions',
    rvprop: 'content',
    rvslots: 'main',
    format: 'json',
  });
  
  try {
    // extra guard: avoid hammering the API
    await new Promise((r) => setTimeout(r, 120));
    const url = `${WIKIBOOKS_API}?${params}`;
    const data = await fetchJsonWithRetry(url);
    
    const pages = data.query?.pages;
    if (!pages) return null;
    
    const pageId = Object.keys(pages)[0];
    if (pageId === '-1') return null;
    
    const page = pages[pageId];
    const content = page.revisions?.[0]?.slots?.main?.['*'] || page.revisions?.[0]?.['*'];
    
    return {
      pageid: parseInt(pageId),
      title: page.title,
      revisions: content ? [{ content }] : undefined,
    };
  } catch (error) {
    console.error(`[WIKIBOOKS] Error fetching page ${title}:`, error);
    return null;
  }
}

async function fetchJsonWithRetry(url: string, maxAttempts: number = 5): Promise<any> {
  let lastErr: any = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept': 'application/json',
        },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        // handle rate limiting / transient upstream issues
        if (res.status === 429 || res.status === 503) {
          throw new Error(`HTTP ${res.status} (retryable)`);
        }
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      if (!contentType.toLowerCase().includes('application/json')) {
        const text = await res.text();
        throw new Error(`Non-JSON response (content-type=${contentType}): ${text.slice(0, 120)}`);
      }
      return await res.json();
    } catch (e: any) {
      lastErr = e;
      const backoffMs = Math.min(8000, 250 * Math.pow(2, attempt - 1));
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
  throw lastErr || new Error('Failed to fetch JSON');
}

/**
 * Parse ingredient line from wikitext
 */
function parseIngredientLine(line: string): { name: string; quantity: number | null; unit: string | null; notes: string | null } | null {
  // Clean up the line
  let cleaned = line
    .replace(/^\*\s*/, '')
    .replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, link, text) => text || link)
    .replace(/'''?/g, '')
    .replace(/{{[^}]+}}/g, '')
    .trim();
  
  if (!cleaned || cleaned.length < 2) return null;
  
  // Common patterns: "2 cups flour", "1/2 tsp salt", "3 large eggs"
  const quantityMatch = cleaned.match(/^([\d\/\.\s]+)\s*(cups?|tbsp?|tsp?|oz|g|kg|ml|l|lb|pound|ounce|tablespoons?|teaspoons?|pieces?|cloves?|slices?|medium|large|small)?\s*(.+)/i);
  
  if (quantityMatch) {
    let quantity: number | null = null;
    const quantityStr = quantityMatch[1].trim();
    
    // Handle fractions
    if (quantityStr.includes('/')) {
      const parts = quantityStr.split('/');
      if (parts.length === 2) {
        quantity = parseFloat(parts[0]) / parseFloat(parts[1]);
      }
    } else {
      quantity = parseFloat(quantityStr);
    }
    
    if (isNaN(quantity as number)) quantity = null;
    
    return {
      name: quantityMatch[3].trim(),
      quantity,
      unit: quantityMatch[2]?.toLowerCase() || null,
      notes: null,
    };
  }
  
  return {
    name: cleaned,
    quantity: null,
    unit: null,
    notes: null,
  };
}

/**
 * Parse step from wikitext
 */
function parseStep(line: string, number: number): { number: number; description: string } | null {
  let cleaned = line
    .replace(/^#\s*/, '')
    .replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, link, text) => text || link)
    .replace(/'''?/g, '')
    .replace(/{{[^}]+}}/g, '')
    .trim();
  
  if (!cleaned || cleaned.length < 10) return null;
  
  return {
    number,
    description: cleaned,
  };
}

/**
 * Extract time from text (e.g., "30 minutes", "1 hour")
 */
function extractTime(text: string): number | null {
  const hourMatch = text.match(/(\d+)\s*hours?/i);
  const minMatch = text.match(/(\d+)\s*min(ute)?s?/i);
  
  let minutes = 0;
  if (hourMatch) minutes += parseInt(hourMatch[1]) * 60;
  if (minMatch) minutes += parseInt(minMatch[1]);
  
  return minutes > 0 ? minutes : null;
}

/**
 * Detect cuisine from categories and content
 */
function detectCuisine(categories: string[], title: string, content: string): string | null {
  const cuisineKeywords: Record<string, string[]> = {
    italian: ['italian', 'pasta', 'risotto', 'pizza', 'lasagna', 'spaghetti', 'penne', 'ravioli'],
    mexican: ['mexican', 'taco', 'burrito', 'enchilada', 'salsa', 'guacamole', 'quesadilla'],
    chinese: ['chinese', 'stir-fry', 'wok', 'dim sum', 'fried rice', 'chow mein'],
    japanese: ['japanese', 'sushi', 'ramen', 'teriyaki', 'miso', 'tempura'],
    indian: ['indian', 'curry', 'masala', 'tandoori', 'biryani', 'naan', 'dal'],
    french: ['french', 'croissant', 'souffle', 'crepe', 'quiche', 'ratatouille'],
    american: ['american', 'burger', 'bbq', 'barbecue', 'mac and cheese'],
    mediterranean: ['mediterranean', 'greek', 'hummus', 'falafel', 'tzatziki'],
    thai: ['thai', 'pad thai', 'green curry', 'tom yum', 'satay'],
    korean: ['korean', 'kimchi', 'bibimbap', 'bulgogi', 'gochujang'],
  };
  
  const searchText = [...categories, title, content.substring(0, 500)].join(' ').toLowerCase();
  
  for (const [cuisine, keywords] of Object.entries(cuisineKeywords)) {
    if (keywords.some(kw => searchText.includes(kw))) {
      return cuisine;
    }
  }
  
  return 'international';
}

/**
 * Detect meal type from categories and content
 */
function detectMealType(categories: string[], title: string): string | null {
  const mealKeywords: Record<string, string[]> = {
    breakfast: ['breakfast', 'pancake', 'waffle', 'omelet', 'omelette', 'eggs', 'cereal', 'muffin'],
    lunch: ['lunch', 'sandwich', 'salad', 'wrap', 'soup'],
    dinner: ['dinner', 'roast', 'steak', 'casserole', 'main course', 'entree'],
    dessert: ['dessert', 'cake', 'cookie', 'pie', 'pudding', 'ice cream', 'chocolate', 'sweet'],
    snack: ['snack', 'appetizer', 'dip', 'chips', 'nuts'],
  };
  
  const searchText = [...categories, title].join(' ').toLowerCase();
  
  for (const [mealType, keywords] of Object.entries(mealKeywords)) {
    if (keywords.some(kw => searchText.includes(kw))) {
      return mealType;
    }
  }
  
  return 'dinner';
}

/**
 * Detect diet type from ingredients and categories
 */
function detectDietType(ingredients: any[], categories: string[]): string | null {
  const ingredientNames = ingredients.map(i => i.name?.toLowerCase() || '').join(' ');
  const categoryText = categories.join(' ').toLowerCase();
  
  const meatKeywords = ['chicken', 'beef', 'pork', 'lamb', 'bacon', 'ham', 'turkey', 'duck', 'fish', 'salmon', 'tuna', 'shrimp', 'crab', 'lobster'];
  const dairyKeywords = ['milk', 'cheese', 'butter', 'cream', 'yogurt', 'egg'];
  
  const hasMeat = meatKeywords.some(kw => ingredientNames.includes(kw));
  const hasDairy = dairyKeywords.some(kw => ingredientNames.includes(kw));
  
  if (categoryText.includes('vegan') || (!hasMeat && !hasDairy)) {
    return 'vegan';
  }
  if (categoryText.includes('vegetarian') || !hasMeat) {
    return 'vegetarian';
  }
  if (categoryText.includes('gluten-free') || categoryText.includes('gluten free')) {
    return 'gluten-free';
  }
  
  return null;
}

/**
 * Parse wikitext content into structured recipe
 */
function parseWikitext(content: string, title: string): ParsedRecipe | null {
  // Extract clean title (remove "Cookbook:" prefix)
  const cleanTitle = title.replace(/^Cookbook:/, '').trim();
  
  // Find sections
  const ingredientSection = content.match(/==\s*Ingredients?\s*==\s*([\s\S]*?)(?===|$)/i);
  const procedureSection = content.match(/==\s*(?:Procedure|Method|Directions?|Instructions?|Steps?)\s*==\s*([\s\S]*?)(?===|$)/i);
  const introSection = content.match(/^([\s\S]*?)(?===)/);
  
  // Parse ingredients
  const ingredients: ParsedRecipe['ingredients'] = [];
  if (ingredientSection) {
    const lines = ingredientSection[1].split('\n');
    for (const line of lines) {
      if (line.trim().startsWith('*')) {
        const parsed = parseIngredientLine(line);
        if (parsed) {
          ingredients.push(parsed);
        }
      }
    }
  }
  
  // Parse steps
  const steps: ParsedRecipe['steps'] = [];
  if (procedureSection) {
    const lines = procedureSection[1].split('\n');
    let stepNum = 1;
    for (const line of lines) {
      if (line.trim().startsWith('#')) {
        const parsed = parseStep(line, stepNum);
        if (parsed) {
          steps.push(parsed);
          stepNum++;
        }
      }
    }
  }
  
  // Skip if no ingredients or steps
  if (ingredients.length < 2 || steps.length < 2) {
    return null;
  }
  
  // Extract description from intro
  let description = '';
  if (introSection) {
    description = introSection[1]
      .replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, link, text) => text || link)
      .replace(/'''?/g, '')
      .replace(/{{[^}]+}}/g, '')
      .replace(/\n+/g, ' ')
      .trim()
      .substring(0, 500);
  }
  
  // Extract categories
  const categoryMatches = content.matchAll(/\[\[Category:([^\]]+)\]\]/gi);
  const categories = Array.from(categoryMatches).map(m => m[1].trim());
  
  // Extract times
  const prepTime = extractTime(content.match(/prep(?:aration)?\s*(?:time)?[:\s]*([^.\n]+)/i)?.[1] || '');
  const cookTime = extractTime(content.match(/cook(?:ing)?\s*(?:time)?[:\s]*([^.\n]+)/i)?.[1] || '');
  
  // Extract servings
  const servingsMatch = content.match(/(?:serves?|servings?|yield)[:\s]*(\d+)/i);
  const servings = servingsMatch ? parseInt(servingsMatch[1]) : null;
  
  return {
    title: cleanTitle,
    description,
    ingredients,
    steps,
    prepTime,
    cookTime,
    servings,
    cuisine: detectCuisine(categories, cleanTitle, content),
    mealType: detectMealType(categories, cleanTitle),
    dietType: detectDietType(ingredients, categories),
    categories,
  };
}

/**
 * Import a single recipe to the database
 * Returns import status for logging
 */
async function importRecipe(page: WikibooksPage): Promise<{ success: boolean; status: ImportStatus; recipeId?: string; error?: string }> {
  const supabase = getSupabase();
  const content = page.revisions?.[0]?.content;
  const sourceItemId = `wikibooks-${page.pageid}`;
  
  if (!content) {
    return { success: false, status: 'skipped', error: 'No content' };
  }
  
  const parsed = parseWikitext(content, page.title);
  if (!parsed) {
    console.log(`[WIKIBOOKS] Skipping ${page.title} - could not parse`);
    return { success: false, status: 'skipped', error: 'Could not parse wikitext' };
  }
  
  // Safety guard: reject if missing required fields
  if (!parsed.ingredients || parsed.ingredients.length < 2) {
    return { success: false, status: 'skipped', error: 'Too few ingredients' };
  }
  if (!parsed.steps || parsed.steps.length < 2) {
    return { success: false, status: 'skipped', error: 'Too few steps' };
  }
  
  const sourceRecipeId = sourceItemId;
  const sourceUrl = `https://en.wikibooks.org/wiki/${encodeURIComponent(page.title)}`;
  const attributionText = `Recipe from Wikibooks Cookbook. Licensed under CC BY-SA 4.0.`;
  
  const contentHash = generateContentHash(parsed.title, parsed.ingredients, parsed.steps);
  
  const recipe: RawRecipe = {
    source_name: SOURCE_NAME,
    source_recipe_id: sourceRecipeId,
    source_url: sourceUrl,
    license_id: LICENSE_ID,
    attribution_text: attributionText,
    raw_source_payload: { pageid: page.pageid, title: page.title, content },
    parser_version: PARSER_VERSION,
    title: parsed.title,
    description: parsed.description || null,
    canonical_language: 'en',
    prep_time_minutes: parsed.prepTime,
    cook_time_minutes: parsed.cookTime,
    total_time_minutes: (parsed.prepTime || 0) + (parsed.cookTime || 0) || null,
    servings: parsed.servings,
    ingredients: parsed.ingredients,
    steps: parsed.steps,
    cuisine: parsed.cuisine,
    meal_type: parsed.mealType,
    diet_type: parsed.dietType,
    tags: parsed.categories.slice(0, 10),
    content_hash: contentHash,
    import_status: 'imported',
  };
  
  try {
    const { data, error } = await supabase
      .from('recipes_raw')
      .upsert(recipe, {
        onConflict: 'source_name,source_recipe_id',
        ignoreDuplicates: false,
      })
      .select('id')
      .single();
    
    if (error) {
      if (error.code === '23505') {
        console.log(`[WIKIBOOKS] Duplicate: ${parsed.title}`);
        return { success: false, status: 'duplicate', error: 'Duplicate content hash' };
      }
      console.error(`[WIKIBOOKS] Error importing ${parsed.title}:`, error);
      return { success: false, status: 'error', error: error.message };
    }
    
    console.log(`[WIKIBOOKS] Imported: ${parsed.title}`);
    return { success: true, status: 'success', recipeId: data?.id };
  } catch (error: any) {
    console.error(`[WIKIBOOKS] Error importing ${parsed.title}:`, error);
    return { success: false, status: 'error', error: error?.message || 'Unknown error' };
  }
}

/**
 * Main ingestion function
 */
export async function ingestWikibooks(options: { limit?: number; dryRun?: boolean } = {}): Promise<{ imported: number; skipped: number; errors: number; duplicates: number }> {
  const { limit = 2500, dryRun = false } = options;
  getSupabase(); // Validate env early
  
  console.log(`[WIKIBOOKS] Starting ingestion (limit: ${limit}, dryRun: ${dryRun})`);
  
  const stats = { imported: 0, skipped: 0, errors: 0, duplicates: 0 };
  
  // Fetch page list
  const pages = await fetchCookbookPages(limit);
  
  // Process each page
  for (let i = 0; i < pages.length; i++) {
    const pageTitle = pages[i];
    console.log(`[WIKIBOOKS] Processing ${i + 1}/${pages.length}: ${pageTitle}`);
    
    // Rate limiting
    await new Promise(resolve => setTimeout(resolve, 100));
    
    const page = await fetchPageContent(pageTitle);
    if (!page) {
      stats.skipped++;
      if (!dryRun) {
        await logImport({
          source_name: SOURCE_NAME,
          source_item_id: `wikibooks-unknown-${i}`,
          import_status: 'skipped',
          error_log: 'Could not fetch page content',
        });
      }
      continue;
    }
    
    const sourceItemId = `wikibooks-${page.pageid}`;
    
    if (dryRun) {
      const content = page.revisions?.[0]?.content;
      if (content) {
        const parsed = parseWikitext(content, page.title);
        if (parsed) {
          console.log(`[WIKIBOOKS] Would import: ${parsed.title} (${parsed.ingredients.length} ingredients, ${parsed.steps.length} steps)`);
          stats.imported++;
        } else {
          stats.skipped++;
        }
      }
      continue;
    }
    
    const result = await importRecipe(page);
    
    // Log the import attempt
    await logImport({
      source_name: SOURCE_NAME,
      source_item_id: sourceItemId,
      import_status: result.status,
      error_log: result.error,
      recipe_id: result.recipeId,
    });
    
    if (result.success) {
      stats.imported++;
    } else if (result.status === 'duplicate') {
      stats.duplicates++;
    } else if (result.status === 'error') {
      stats.errors++;
    } else {
      stats.skipped++;
    }
  }
  
  console.log(`[WIKIBOOKS] Ingestion complete: ${stats.imported} imported, ${stats.skipped} skipped, ${stats.duplicates} duplicates, ${stats.errors} errors`);
  return stats;
}

// CLI entry point (ESM-safe)
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const limit = parseInt(args.find(a => a.startsWith('--limit='))?.split('=')[1] || '500');
  const dryRun = args.includes('--dry-run');
  
  ingestWikibooks({ limit, dryRun })
    .then(stats => {
      console.log('Final stats:', stats);
      process.exit(0);
    })
    .catch(error => {
      console.error('Ingestion failed:', error);
      process.exit(1);
    });
}
