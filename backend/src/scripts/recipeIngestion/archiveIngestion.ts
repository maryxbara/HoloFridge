/**
 * Internet Archive Cookbook Ingestion Script
 * 
 * Imports recipes from public domain cookbooks on Internet Archive
 * Uses the Archive.org Metadata API to discover and fetch cookbooks
 * 
 * License: Public Domain only
 * 
 * API Documentation:
 * - Search: https://archive.org/advancedsearch.php
 * - Metadata: https://archive.org/metadata/{identifier}
 * - Text files: https://archive.org/download/{identifier}/{filename}
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { env } from '../../config/env.js';
import { fileURLToPath } from 'url';
import { logImport, type ImportStatus } from '../../services/recipeImportLogger.js';
import { repairDocument, type RepairedRecipe } from './structureRepair.js';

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
const SOURCE_NAME = 'archive';
const LICENSE_ID = 'PD';
const PARSER_VERSION = '1.0';
const ARCHIVE_SEARCH_API = 'https://archive.org/advancedsearch.php';
const ARCHIVE_METADATA_API = 'https://archive.org/metadata';
const ARCHIVE_DOWNLOAD_BASE = 'https://archive.org/download';
const USER_AGENT = 'HOLO-Fridge-RecipeIngestion/1.0 (contact: holo-fridge)';

// Types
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
  servings: number | null;
  cuisine: string | null;
  mealType: string | null;
}

interface ArchiveItem {
  identifier: string;
  title: string;
  creator?: string;
  date?: string;
  description?: string;
  subject?: string[];
  licenseurl?: string;
}

interface ArchiveMetadata {
  files: Array<{
    name: string;
    format: string;
    size?: string;
  }>;
  metadata: {
    identifier: string;
    title: string;
    creator?: string | string[];
    date?: string;
    description?: string | string[];
    subject?: string | string[];
    licenseurl?: string;
    rights?: string;
    possible_copyright_status?: string;
  };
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
 * Fetch JSON with retry and exponential backoff
 */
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
      if (!res.ok) {
        if (res.status === 429 || res.status === 503) {
          throw new Error(`HTTP ${res.status} (retryable)`);
        }
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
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
 * Fetch text with retry
 */
async function fetchTextWithRetry(url: string, maxAttempts: number = 3): Promise<string | null> {
  let lastErr: any = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
        },
      });
      if (!res.ok) {
        if (res.status === 429 || res.status === 503) {
          throw new Error(`HTTP ${res.status} (retryable)`);
        }
        if (res.status === 404) {
          return null;
        }
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      return await res.text();
    } catch (e: any) {
      lastErr = e;
      const backoffMs = Math.min(8000, 500 * Math.pow(2, attempt - 1));
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
  console.error(`[ARCHIVE] Failed to fetch ${url}:`, lastErr);
  return null;
}

/**
 * Search Internet Archive for public domain cookbooks
 */
async function discoverCookbooks(maxBooks: number): Promise<ArchiveItem[]> {
  const found: ArchiveItem[] = [];
  
  // Search queries for cookbooks - only public domain
  const queries = [
    'subject:(cookbook OR cookery OR recipes) AND mediatype:texts AND (rights:pd OR licenseurl:*publicdomain*)',
    'title:(cookbook OR "cook book" OR cookery) AND mediatype:texts AND (rights:pd OR licenseurl:*publicdomain*)',
    'subject:(cooking OR culinary OR baking) AND mediatype:texts AND (rights:pd OR licenseurl:*publicdomain*)',
    'title:(recipes OR "household management") AND mediatype:texts AND (rights:pd OR licenseurl:*publicdomain*)',
  ];
  
  for (const query of queries) {
    if (found.length >= maxBooks) break;
    
    let page = 1;
    const pageSize = 100;
    
    while (found.length < maxBooks) {
      const params = new URLSearchParams({
        q: query,
        fl: 'identifier,title,creator,date,description,subject,licenseurl',
        sort: 'downloads desc',
        output: 'json',
        rows: String(pageSize),
        page: String(page),
      });
      
      try {
        const url = `${ARCHIVE_SEARCH_API}?${params}`;
        console.log(`[ARCHIVE] Searching: ${query.substring(0, 50)}... (page ${page})`);
        const data = await fetchJsonWithRetry(url);
        
        const docs = data?.response?.docs || [];
        if (docs.length === 0) break;
        
        for (const doc of docs) {
          if (found.length >= maxBooks) break;
          
          // Skip if already found
          if (found.some(f => f.identifier === doc.identifier)) continue;
          
          // Validate it looks like a cookbook
          const titleLower = (doc.title || '').toLowerCase();
          const subjectText = Array.isArray(doc.subject) ? doc.subject.join(' ').toLowerCase() : (doc.subject || '').toLowerCase();
          const descText = Array.isArray(doc.description) ? doc.description.join(' ').toLowerCase() : (doc.description || '').toLowerCase();
          
          const isCookbook = 
            titleLower.includes('cook') ||
            titleLower.includes('recipe') ||
            titleLower.includes('culinary') ||
            titleLower.includes('kitchen') ||
            titleLower.includes('baking') ||
            subjectText.includes('cook') ||
            subjectText.includes('recipe') ||
            descText.includes('cookbook') ||
            descText.includes('recipes');
          
          if (!isCookbook) continue;
          
          found.push({
            identifier: doc.identifier,
            title: doc.title || doc.identifier,
            creator: Array.isArray(doc.creator) ? doc.creator[0] : doc.creator,
            date: doc.date,
            description: Array.isArray(doc.description) ? doc.description[0] : doc.description,
            subject: Array.isArray(doc.subject) ? doc.subject : doc.subject ? [doc.subject] : [],
            licenseurl: doc.licenseurl,
          });
        }
        
        if (docs.length < pageSize) break;
        page++;
        
        // Rate limiting
        await new Promise(r => setTimeout(r, 300));
      } catch (error) {
        console.error(`[ARCHIVE] Search error:`, error);
        break;
      }
    }
  }
  
  console.log(`[ARCHIVE] Discovered ${found.length} cookbooks`);
  return found.slice(0, maxBooks);
}

/**
 * Get the best text file URL from an Archive item
 */
async function getTextFileUrl(identifier: string): Promise<string | null> {
  try {
    const metadataUrl = `${ARCHIVE_METADATA_API}/${identifier}`;
    const metadata: ArchiveMetadata = await fetchJsonWithRetry(metadataUrl);
    
    if (!metadata?.files) return null;
    
    // Priority: plain text > DjVu text > OCR text
    const textFiles = metadata.files.filter(f => {
      const name = f.name.toLowerCase();
      return (
        name.endsWith('.txt') ||
        name.endsWith('_djvu.txt') ||
        f.format === 'DjVuTXT' ||
        f.format === 'Text'
      );
    });
    
    // Prefer non-DjVu plain text if available
    const plainText = textFiles.find(f => 
      f.name.toLowerCase().endsWith('.txt') && 
      !f.name.toLowerCase().includes('_djvu')
    );
    
    if (plainText) {
      return `${ARCHIVE_DOWNLOAD_BASE}/${identifier}/${plainText.name}`;
    }
    
    // Fall back to DjVu text
    const djvuText = textFiles.find(f => 
      f.name.toLowerCase().includes('_djvu.txt') ||
      f.format === 'DjVuTXT'
    );
    
    if (djvuText) {
      return `${ARCHIVE_DOWNLOAD_BASE}/${identifier}/${djvuText.name}`;
    }
    
    // Any text file
    if (textFiles.length > 0) {
      return `${ARCHIVE_DOWNLOAD_BASE}/${identifier}/${textFiles[0].name}`;
    }
    
    return null;
  } catch (error) {
    console.error(`[ARCHIVE] Error getting text file for ${identifier}:`, error);
    return null;
  }
}

/**
 * Clean OCR artifacts from text
 */
function cleanOcrText(text: string): string {
  return text
    // Fix common OCR errors
    .replace(/\bl\b(?=\d)/g, '1')  // l before number -> 1
    .replace(/\bO\b(?=\d)/g, '0')  // O before number -> 0
    .replace(/(\d)l/g, '$11')      // digit followed by l -> digit 1
    .replace(/(\d)O/g, '$10')      // digit followed by O -> digit 0
    // Remove page numbers and headers
    .replace(/^\s*\d+\s*$/gm, '')
    .replace(/^\s*-\s*\d+\s*-\s*$/gm, '')
    // Remove excessive whitespace
    .replace(/\n{4,}/g, '\n\n\n')
    .replace(/[ \t]+/g, ' ')
    // Fix broken words at line ends
    .replace(/(\w)-\n(\w)/g, '$1$2')
    .trim();
}

/**
 * Parse ingredient line from text
 */
function parseIngredientLine(line: string): { name: string; quantity: number | null; unit: string | null; notes: string | null } | null {
  let cleaned = line.trim();
  if (!cleaned || cleaned.length < 3) return null;
  
  // Common patterns: "2 cups flour", "1/2 tsp salt", "3 large eggs"
  const quantityMatch = cleaned.match(/^([\d\/\.\s]+)\s*(cups?|tbsp?|tsp?|oz|g|kg|ml|l|lb|pounds?|ounces?|tablespoons?|teaspoons?|pieces?|cloves?|slices?|medium|large|small|quarts?|pints?|gallons?|gills?|drams?)?\s*(.+)/i);
  
  if (quantityMatch) {
    let quantity: number | null = null;
    const quantityStr = quantityMatch[1].trim();
    
    // Handle fractions
    if (quantityStr.includes('/')) {
      const parts = quantityStr.split('/');
      if (parts.length === 2) {
        const num = parseFloat(parts[0]);
        const denom = parseFloat(parts[1]);
        if (!isNaN(num) && !isNaN(denom) && denom !== 0) {
          quantity = num / denom;
        }
      }
    } else {
      quantity = parseFloat(quantityStr);
    }
    
    if (isNaN(quantity as number)) quantity = null;
    
    return {
      name: quantityMatch[3].trim().replace(/[,;.]$/, ''),
      quantity,
      unit: quantityMatch[2]?.toLowerCase() || null,
      notes: null,
    };
  }
  
  return {
    name: cleaned.replace(/[,;.]$/, ''),
    quantity: null,
    unit: null,
    notes: null,
  };
}

/**
 * Detect meal type from recipe title and content
 */
function detectMealType(title: string, content: string): string {
  const text = (title + ' ' + content).toLowerCase();
  
  if (/breakfast|pancake|waffle|omelet|eggs?\s+benedict|cereal|muffin|toast|porridge/i.test(text)) {
    return 'breakfast';
  }
  if (/soup|salad|sandwich|lunch/i.test(text)) {
    return 'lunch';
  }
  if (/cake|cookie|pie|pudding|ice\s*cream|dessert|sweet|candy|chocolate|pastry|tart|custard/i.test(text)) {
    return 'dessert';
  }
  if (/appetizer|snack|dip|hors\s*d/i.test(text)) {
    return 'snack';
  }
  
  return 'dinner';
}

/**
 * Detect cuisine from recipe content
 */
function detectCuisine(title: string, content: string): string {
  const text = (title + ' ' + content).toLowerCase();
  
  const cuisinePatterns: Record<string, RegExp> = {
    french: /french|croissant|souffle|crepe|quiche|ratatouille|bechamel|hollandaise|bouillabaisse/i,
    italian: /italian|pasta|risotto|pizza|lasagna|spaghetti|marinara|parmesan|bolognese/i,
    british: /english|british|yorkshire|shepherd|bangers|fish\s*and\s*chips|scone|trifle/i,
    american: /american|burger|bbq|barbecue|mac\s*and\s*cheese|cornbread|chowder/i,
    german: /german|schnitzel|sauerkraut|bratwurst|strudel|pretzel/i,
    indian: /indian|curry|masala|tandoori|biryani|dal|naan|chapati/i,
    chinese: /chinese|stir.?fry|wok|dim\s*sum|chow\s*mein|kung\s*pao/i,
  };
  
  for (const [cuisine, pattern] of Object.entries(cuisinePatterns)) {
    if (pattern.test(text)) {
      return cuisine;
    }
  }
  
  return 'american'; // Default for Archive cookbooks (mostly American/British historical)
}

/**
 * Parse a recipe section from cookbook text
 */
function parseRecipeSection(section: string, itemInfo: ArchiveItem): ParsedRecipe | null {
  const lines = section.split('\n').map(l => l.trim()).filter(l => l);
  if (lines.length < 5) return null;
  
  // First non-empty line is usually the title
  let title = lines[0].replace(/^\d+\.\s*/, '').replace(/^[IVXLCDM]+\.\s*/i, '').trim();
  
  // Skip if title looks like a chapter heading or is too short/long
  if (title.length < 3 || title.length > 100) return null;
  if (/^chapter|^part|^section|^index|^contents|^preface|^introduction/i.test(title)) return null;
  
  // Find ingredients section (usually starts with quantities)
  const ingredients: ParsedRecipe['ingredients'] = [];
  const steps: ParsedRecipe['steps'] = [];
  let inIngredients = false;
  let inSteps = false;
  let stepNum = 1;
  let description = '';
  
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    
    // Detect ingredient lines (start with numbers or common measurements)
    if (/^[\d\/]+\s*(cup|tbsp|tsp|oz|lb|pound|quart|pint|gallon|teaspoon|tablespoon|gill)/i.test(line)) {
      inIngredients = true;
      inSteps = false;
      const parsed = parseIngredientLine(line);
      if (parsed && parsed.name.length >= 2) ingredients.push(parsed);
      continue;
    }
    
    // Also detect ingredient lines that start with "a" or "an" + measurement
    if (/^(a|an)\s+(cup|pinch|dash|sprig|bunch|handful)/i.test(line)) {
      inIngredients = true;
      inSteps = false;
      const parsed = parseIngredientLine(line.replace(/^(a|an)\s+/, '1 '));
      if (parsed && parsed.name.length >= 2) ingredients.push(parsed);
      continue;
    }
    
    // Detect step-like content (longer sentences with cooking verbs)
    if (line.length > 30 && /\b(mix|stir|add|bake|cook|heat|boil|simmer|fry|roast|combine|pour|place|remove|serve|let|allow|beat|whisk|fold|knead|roll|spread|cover|drain|strain|cool|chill|refrigerate)\b/i.test(line)) {
      inSteps = true;
      inIngredients = false;
      steps.push({
        number: stepNum++,
        description: line,
      });
      continue;
    }
    
    // Collect description from early lines
    if (!inIngredients && !inSteps && i < 5 && line.length > 20) {
      description += (description ? ' ' : '') + line;
    }
  }
  
  // Validate recipe has enough content
  if (ingredients.length < 2 || steps.length < 1) {
    return null;
  }
  
  // Extract servings if mentioned
  const servingsMatch = section.match(/serves?\s*(\d+)|(\d+)\s*servings?|yield[:\s]*(\d+)|for\s+(\d+)\s+person/i);
  const servings = servingsMatch ? parseInt(servingsMatch[1] || servingsMatch[2] || servingsMatch[3] || servingsMatch[4]) : null;
  
  return {
    title,
    description: description.substring(0, 300),
    ingredients,
    steps,
    servings,
    cuisine: detectCuisine(title, section),
    mealType: detectMealType(title, section),
  };
}

/**
 * Split cookbook text into recipe sections
 */
function splitIntoRecipes(text: string): string[] {
  // Clean OCR artifacts first
  text = cleanOcrText(text);
  
  const sections: string[] = [];
  
  // Pattern 1: Numbered recipes (e.g., "123. RECIPE NAME" or "No. 45.--RECIPE NAME")
  const numberedPattern = /\n\s*(?:No\.?\s*)?(\d+)[\.\-\s]+([A-Z][A-Z\s,\-']+)\n/g;
  let lastIndex = 0;
  let match;
  
  while ((match = numberedPattern.exec(text)) !== null) {
    if (match.index > lastIndex + 100) {
      sections.push(text.substring(lastIndex, match.index));
    }
    lastIndex = match.index;
  }
  
  if (lastIndex < text.length - 100) {
    sections.push(text.substring(lastIndex));
  }
  
  // If no numbered recipes found, try splitting by ALL CAPS lines
  if (sections.length < 10) {
    sections.length = 0;
    const capsPattern = /\n\s*([A-Z][A-Z\s,\-']{5,50})\n/g;
    lastIndex = 0;
    
    while ((match = capsPattern.exec(text)) !== null) {
      if (match.index > lastIndex + 100) {
        sections.push(text.substring(lastIndex, match.index));
      }
      lastIndex = match.index;
    }
    
    if (lastIndex < text.length - 100) {
      sections.push(text.substring(lastIndex));
    }
  }
  
  // Pattern 3: Try splitting by double newlines followed by title-case words
  if (sections.length < 10) {
    sections.length = 0;
    const titlePattern = /\n\n+([A-Z][a-z]+(?:\s+[A-Za-z]+){0,5})\n/g;
    lastIndex = 0;
    
    while ((match = titlePattern.exec(text)) !== null) {
      if (match.index > lastIndex + 100) {
        sections.push(text.substring(lastIndex, match.index));
      }
      lastIndex = match.index;
    }
    
    if (lastIndex < text.length - 100) {
      sections.push(text.substring(lastIndex));
    }
  }
  
  return sections.filter(s => s.length > 100 && s.length < 5000);
}

/**
 * Import recipes from a single Archive item
 */
async function importArchiveItem(item: ArchiveItem, dryRun: boolean): Promise<{ imported: number; skipped: number; duplicates: number; errors: number }> {
  const supabase = getSupabase();
  console.log(`[ARCHIVE] Processing: ${item.title} (${item.identifier})`);
  
  const textUrl = await getTextFileUrl(item.identifier);
  if (!textUrl) {
    console.log(`[ARCHIVE] No text file found for ${item.identifier}`);
    if (!dryRun) {
      await logImport({
        source_name: SOURCE_NAME,
        source_item_id: `archive-${item.identifier}`,
        import_status: 'skipped',
        error_log: 'No text file found',
      });
    }
    return { imported: 0, skipped: 1, duplicates: 0, errors: 0 };
  }
  
  const text = await fetchTextWithRetry(textUrl);
  if (!text) {
    console.error(`[ARCHIVE] Failed to fetch text for ${item.title}`);
    if (!dryRun) {
      await logImport({
        source_name: SOURCE_NAME,
        source_item_id: `archive-${item.identifier}`,
        import_status: 'error',
        error_log: 'Failed to fetch text content',
      });
    }
    return { imported: 0, skipped: 0, duplicates: 0, errors: 1 };
  }
  
  const sections = splitIntoRecipes(text);
  console.log(`[ARCHIVE] Found ${sections.length} potential recipe sections`);
  
  let imported = 0;
  let skipped = 0;
  let duplicates = 0;
  let errors = 0;
  
  const author = item.creator || 'Unknown';
  const year = item.date ? parseInt(item.date.substring(0, 4)) || 1900 : 1900;
  
  let recipeIndex = 0;
  for (const section of sections) {
    recipeIndex++;
    const parsed = parseRecipeSection(section, item);
    if (!parsed) {
      skipped++;
      continue;
    }
    
    // Safety guards
    if (parsed.ingredients.length < 2) {
      skipped++;
      continue;
    }
    if (parsed.steps.length < 1) {
      skipped++;
      continue;
    }
    
    const sourceRecipeId = `archive-${item.identifier}-${generateContentHash(parsed.title, [], []).substring(0, 8)}`;
    // Note: We don't include "Internet Archive" trademark in attribution per their terms
    const attributionText = `Recipe from "${item.title}" by ${author} (${year}). Public Domain.`;
    const contentHash = generateContentHash(parsed.title, parsed.ingredients, parsed.steps);
    
    if (dryRun) {
      console.log(`[ARCHIVE] Would import: ${parsed.title} (${parsed.ingredients.length} ingredients, ${parsed.steps.length} steps)`);
      imported++;
      continue;
    }
    
    try {
      const { data, error } = await supabase
        .from('recipes_raw')
        .upsert({
          source_name: SOURCE_NAME,
          source_recipe_id: sourceRecipeId,
          source_url: `https://archive.org/details/${item.identifier}`,
          license_id: LICENSE_ID,
          attribution_text: attributionText,
          raw_source_payload: { item: { identifier: item.identifier, title: item.title }, section: section.substring(0, 2000) },
          parser_version: PARSER_VERSION,
          title: parsed.title,
          description: parsed.description || null,
          canonical_language: 'en',
          prep_time_minutes: null,
          cook_time_minutes: null,
          total_time_minutes: null,
          servings: parsed.servings,
          ingredients: parsed.ingredients,
          steps: parsed.steps,
          cuisine: parsed.cuisine,
          meal_type: parsed.mealType,
          diet_type: null,
          tags: [author, `${year}`, 'classic', 'vintage', 'historical'],
          content_hash: contentHash,
          import_status: 'imported',
        }, {
          onConflict: 'source_name,source_recipe_id',
          ignoreDuplicates: false,
        })
        .select('id')
        .single();
      
      let status: ImportStatus = 'success';
      let errorLog: string | undefined;
      
      if (error) {
        if (error.code === '23505') {
          console.log(`[ARCHIVE] Duplicate: ${parsed.title}`);
          duplicates++;
          status = 'duplicate';
          errorLog = 'Duplicate content hash';
        } else {
          console.error(`[ARCHIVE] Error importing ${parsed.title}:`, error);
          errors++;
          status = 'error';
          errorLog = error.message;
        }
      } else {
        console.log(`[ARCHIVE] Imported: ${parsed.title}`);
        imported++;
      }
      
      // Log the import
      await logImport({
        source_name: SOURCE_NAME,
        source_item_id: sourceRecipeId,
        import_status: status,
        error_log: errorLog,
        recipe_id: data?.id,
      });
    } catch (error: any) {
      console.error(`[ARCHIVE] Error importing ${parsed.title}:`, error);
      errors++;
      
      await logImport({
        source_name: SOURCE_NAME,
        source_item_id: sourceRecipeId,
        import_status: 'error',
        error_log: error?.message || 'Unknown error',
      });
    }
  }
  
  return { imported, skipped, duplicates, errors };
}

/**
 * Import recipes from a single Archive item using enhanced structure repair
 */
async function importArchiveItemWithRepair(item: ArchiveItem, dryRun: boolean): Promise<{ imported: number; skipped: number; duplicates: number; errors: number; avgConfidence: number }> {
  const supabase = getSupabase();
  console.log(`[ARCHIVE-REPAIR] Processing: ${item.title} (${item.identifier})`);
  
  const textUrl = await getTextFileUrl(item.identifier);
  if (!textUrl) {
    console.log(`[ARCHIVE-REPAIR] No text file found for ${item.identifier}`);
    return { imported: 0, skipped: 1, duplicates: 0, errors: 0, avgConfidence: 0 };
  }
  
  const text = await fetchTextWithRetry(textUrl);
  if (!text) {
    console.error(`[ARCHIVE-REPAIR] Failed to fetch text for ${item.title}`);
    return { imported: 0, skipped: 0, duplicates: 0, errors: 1, avgConfidence: 0 };
  }
  
  // Use enhanced structure repair
  const repairResult = repairDocument(text);
  console.log(`[ARCHIVE-REPAIR] Repair found ${repairResult.recipes.length} recipes (${repairResult.skippedSections} skipped, avg confidence: ${repairResult.avgConfidence}%)`);
  
  let imported = 0;
  let skipped = 0;
  let duplicates = 0;
  let errors = 0;
  
  const author = item.creator || 'Unknown';
  const year = item.date ? parseInt(item.date.substring(0, 4)) || 1900 : 1900;
  
  for (const recipe of repairResult.recipes) {
    // Skip low confidence recipes
    if (recipe.confidence < 50) {
      console.log(`[ARCHIVE-REPAIR] Skipping low confidence recipe: ${recipe.title} (${recipe.confidence}%)`);
      skipped++;
      continue;
    }
    
    // Safety guards
    if (recipe.ingredients.length < 2) {
      skipped++;
      continue;
    }
    if (recipe.steps.length < 1) {
      skipped++;
      continue;
    }
    
    const contentHash = generateContentHash(
      recipe.title, 
      recipe.ingredients.map(i => ({ name: i.name })), 
      recipe.steps
    );
    const sourceRecipeId = `archive-${item.identifier}-${contentHash.substring(0, 8)}`;
    const attributionText = `Recipe from "${item.title}" by ${author} (${year}). Public Domain.`;
    
    if (dryRun) {
      console.log(`[ARCHIVE-REPAIR] Would import: ${recipe.title} (${recipe.ingredients.length} ingredients, ${recipe.steps.length} steps, confidence: ${recipe.confidence}%)`);
      imported++;
      continue;
    }
    
    try {
      // Convert repaired ingredients to the expected format
      const ingredients = recipe.ingredients.map(i => ({
        name: i.name,
        quantity: i.quantity || null,
        unit: i.unit || null,
        notes: null,
      }));
      
      const { data, error } = await supabase
        .from('recipes_raw')
        .upsert({
          source_name: SOURCE_NAME,
          source_recipe_id: sourceRecipeId,
          source_url: `https://archive.org/details/${item.identifier}`,
          license_id: LICENSE_ID,
          attribution_text: attributionText,
          raw_source_payload: { 
            item: { identifier: item.identifier, title: item.title },
            repairNotes: recipe.repairNotes,
            confidence: recipe.confidence,
          },
          parser_version: PARSER_VERSION + '-repair',
          title: recipe.title,
          description: recipe.description || null,
          canonical_language: 'en',
          prep_time_minutes: recipe.prepTime || null,
          cook_time_minutes: recipe.cookTime || null,
          total_time_minutes: (recipe.prepTime || 0) + (recipe.cookTime || 0) || null,
          servings: recipe.servings || null,
          ingredients,
          steps: recipe.steps,
          cuisine: detectCuisine(recipe.title, recipe.description || ''),
          meal_type: detectMealType(recipe.title, recipe.description || ''),
          diet_type: null,
          tags: [author, `${year}`, 'classic', 'vintage', 'historical', 'repaired'],
          content_hash: contentHash,
          import_status: 'imported',
        }, {
          onConflict: 'source_name,source_recipe_id',
          ignoreDuplicates: false,
        })
        .select('id')
        .single();
      
      if (error) {
        if (error.code === '23505') {
          console.log(`[ARCHIVE-REPAIR] Duplicate: ${recipe.title}`);
          duplicates++;
        } else {
          console.error(`[ARCHIVE-REPAIR] Error importing ${recipe.title}:`, error);
          errors++;
        }
      } else {
        console.log(`[ARCHIVE-REPAIR] Imported: ${recipe.title} (confidence: ${recipe.confidence}%)`);
        imported++;
      }
    } catch (error: any) {
      console.error(`[ARCHIVE-REPAIR] Error importing ${recipe.title}:`, error);
      errors++;
    }
  }
  
  return { imported, skipped, duplicates, errors, avgConfidence: repairResult.avgConfidence };
}

/**
 * Main ingestion function
 */
export async function ingestArchive(options: { limit?: number; dryRun?: boolean; maxBooks?: number; useRepair?: boolean } = {}): Promise<{ imported: number; skipped: number; errors: number; duplicates: number; avgConfidence?: number }> {
  const { limit = 5000, dryRun = false, maxBooks = 100, useRepair = false } = options;
  // Validate env early to fail fast
  getSupabase();
  
  const mode = useRepair ? 'REPAIR' : 'STANDARD';
  console.log(`[ARCHIVE] Starting ingestion (mode: ${mode}, limit: ${limit}, dryRun: ${dryRun}, maxBooks: ${maxBooks})`);
  
  const stats: { imported: number; skipped: number; errors: number; duplicates: number; avgConfidence: number; totalConfidence: number; booksWithConfidence: number } = { 
    imported: 0, 
    skipped: 0, 
    errors: 0, 
    duplicates: 0,
    avgConfidence: 0,
    totalConfidence: 0,
    booksWithConfidence: 0,
  };
  
  // Discover cookbooks
  const items = await discoverCookbooks(maxBooks);
  console.log(`[ARCHIVE] Processing ${items.length} cookbooks`);
  
  let booksProcessed = 0;
  for (const item of items) {
    if (stats.imported >= limit) break;
    
    booksProcessed++;
    console.log(`[ARCHIVE] Processing book ${booksProcessed}/${items.length}: ${item.title}`);
    
    try {
      if (useRepair) {
        const result = await importArchiveItemWithRepair(item, dryRun);
        stats.imported += result.imported;
        stats.skipped += result.skipped;
        stats.duplicates += result.duplicates;
        stats.errors += result.errors;
        if (result.avgConfidence > 0) {
          stats.totalConfidence += result.avgConfidence;
          stats.booksWithConfidence++;
        }
        console.log(`[ARCHIVE-REPAIR] Book complete: ${result.imported} imported, ${result.skipped} skipped, confidence: ${result.avgConfidence}% (total: ${stats.imported})`);
      } else {
        const result = await importArchiveItem(item, dryRun);
        stats.imported += result.imported;
        stats.skipped += result.skipped;
        stats.duplicates += result.duplicates;
        stats.errors += result.errors;
        console.log(`[ARCHIVE] Book complete: ${result.imported} imported, ${result.skipped} skipped (total: ${stats.imported})`);
      }
    } catch (error) {
      console.error(`[ARCHIVE] Error processing ${item.title}:`, error);
      stats.errors++;
    }
    
    // Rate limiting between items
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  // Calculate average confidence
  if (stats.booksWithConfidence > 0) {
    stats.avgConfidence = Math.round(stats.totalConfidence / stats.booksWithConfidence);
  }
  
  console.log(`[ARCHIVE] Ingestion complete: ${stats.imported} imported, ${stats.skipped} skipped, ${stats.duplicates} duplicates, ${stats.errors} errors${useRepair ? `, avg confidence: ${stats.avgConfidence}%` : ''}`);
  return { imported: stats.imported, skipped: stats.skipped, errors: stats.errors, duplicates: stats.duplicates, avgConfidence: stats.avgConfidence };
}

// CLI entry point (ESM-safe)
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const limit = parseInt(args.find(a => a.startsWith('--limit='))?.split('=')[1] || '5000');
  const maxBooks = parseInt(args.find(a => a.startsWith('--max-books='))?.split('=')[1] || '100');
  const dryRun = args.includes('--dry-run');
  const useRepair = args.includes('--repair');
  
  console.log('Options:', { limit, maxBooks, dryRun, useRepair });
  
  ingestArchive({ limit, dryRun, maxBooks, useRepair })
    .then(stats => {
      console.log('Final stats:', stats);
      process.exit(0);
    })
    .catch(error => {
      console.error('Ingestion failed:', error);
      process.exit(1);
    });
}
