/**
 * Fix Recipe Translation Quality Script
 * 
 * Comprehensive fix for all 9161 recipes across all languages:
 * 1. Re-translates recipes with proper quality (no mixed languages)
 * 2. Fixes ingredient names (removes "Of", "Ful of" prefixes, extracts translations)
 * 3. Fixes step text (complete sentences, no mid-sentence breaks, no mixed languages)
 * 4. Generates proper descriptions (not ingredient lists)
 * 5. Ensures all text is 100% in the target language
 * 
 * Usage:
 *   npx tsx src/scripts/fixRecipeTranslationQuality.ts --lang=uk [--batch=50] [--start=0] [--dry-run]
 *   npx tsx src/scripts/fixRecipeTranslationQuality.ts --lang=all [--batch=50]
 * 
 * Options:
 *   --lang=XX     Target language (uk, ru, de, es, fr, it, lt, pl, ro) or 'all'
 *   --batch=N     Batch size (default: 50)
 *   --start=N     Starting offset (default: 0)
 *   --dry-run     Preview changes without writing to DB
 *   --audit-only  Only audit and report quality issues, don't fix
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import { callGemini } from '../services/aiService.js';
import { 
  SUPPORTED_LANGUAGES, 
  SupportedLanguageCode, 
  getLanguageName, 
  normalizeRecipeLanguageCode 
} from '../utils/languageDetection.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Languages to fix (exclude English and 'ua' alias)
const TARGET_LANGUAGES = Object.keys(SUPPORTED_LANGUAGES).filter(
  (lang) => lang !== 'en' && lang !== 'ua'
) as SupportedLanguageCode[];

// Rate limiting — optimized for speed
const DELAY_BETWEEN_TRANSLATIONS_MS = 1500; // 1.5 seconds (Gemini Flash handles this well)
const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 30000; // 30s retry (was 60s)

interface QualityIssue {
  type: 'mixed_language' | 'bad_ingredient' | 'broken_step' | 'bad_description' | 'english_only';
  field: string;
  detail: string;
}

interface RecipeWithTranslation {
  recipe_id: string;
  // Base English data
  base_title: string;
  base_description: string | null;
  base_ingredients: any[];
  base_steps: any[];
  base_tags: string[];
  // Current translation
  trans_id: string;
  trans_title: string;
  trans_description: string | null;
  trans_ingredients: any[];
  trans_steps: any[];
  trans_tags: string[];
  translation_version: number;
}

// ========================
// Quality Audit Functions
// ========================

function hasEnglishMixed(text: string, targetLang: string): boolean {
  if (!text || targetLang === 'en') return false;
  
  // Check for common English words mixed into non-Latin script text
  const hasCyrillic = /[\u0400-\u04FF]/.test(text);
  const hasLatin = /[a-zA-Z]{3,}/.test(text);
  
  if (hasCyrillic && hasLatin) {
    // Check if Latin words are actual English (not proper nouns or units)
    const latinWords = text.match(/[a-zA-Z]{3,}/g) || [];
    const commonEnglish = /^(the|and|or|with|for|in|on|at|to|of|is|are|was|were|be|been|have|has|had|do|does|did|will|would|could|should|can|may|might|add|mix|stir|cook|bake|heat|put|let|set|cut|make|take|use|cup|cups|tsp|tbsp|pint|quart|gallon|ounce|pound|ml|mg|kg|oz|lb|min|minutes|hour|hours|degree|degrees|fahrenheit|celsius|inch|inches|cm)$/i;
    const englishWords = latinWords.filter(w => !commonEnglish.test(w) && w.length > 3);
    return englishWords.length > 0;
  }
  
  // For Latin-script languages, harder to detect
  return false;
}

function hasBadIngredientPrefix(name: string): boolean {
  return /^(Fuls?\s+of|Of)\s+/i.test(name);
}

function hasMergedIngredients(name: string): boolean {
  // Check for period followed by more text (merged ingredients/instructions)
  return /\.\s+[A-Za-z\u0400-\u04FF]/.test(name);
}

function hasParenthetical(name: string): boolean {
  return /\([^)]+\)/.test(name);
}

function isBadDescription(description: string | null): boolean {
  if (!description) return false;
  // Check if description is just an ingredient list (comma-separated, ends with comma)
  if (description.endsWith(',')) return true;
  // Check if it's too short
  if (description.length < 20) return true;
  // Check for common bad patterns
  if (/^\d/.test(description)) return true; // Starts with number
  const commaCount = (description.match(/,/g) || []).length;
  const wordCount = description.split(/\s+/).length;
  // If mostly commas relative to words, it's likely an ingredient list
  if (commaCount > 3 && commaCount / wordCount > 0.3) return true;
  return false;
}

function auditRecipe(recipe: RecipeWithTranslation, targetLang: string): QualityIssue[] {
  const issues: QualityIssue[] = [];

  // Check title
  if (hasEnglishMixed(recipe.trans_title, targetLang)) {
    issues.push({ type: 'mixed_language', field: 'title', detail: recipe.trans_title.substring(0, 80) });
  }

  // Check description
  if (isBadDescription(recipe.trans_description)) {
    issues.push({ type: 'bad_description', field: 'description', detail: (recipe.trans_description || '').substring(0, 80) });
  }
  if (recipe.trans_description && hasEnglishMixed(recipe.trans_description, targetLang)) {
    issues.push({ type: 'mixed_language', field: 'description', detail: recipe.trans_description.substring(0, 80) });
  }

  // Check ingredients
  const ingredients = recipe.trans_ingredients || [];
  for (let i = 0; i < Math.min(ingredients.length, 5); i++) {
    const ing = ingredients[i];
    const name = typeof ing === 'string' ? ing : (ing?.name || '');
    if (hasBadIngredientPrefix(name)) {
      issues.push({ type: 'bad_ingredient', field: `ingredient[${i}]`, detail: name.substring(0, 80) });
    }
    if (hasMergedIngredients(name)) {
      issues.push({ type: 'bad_ingredient', field: `ingredient[${i}]`, detail: name.substring(0, 80) });
    }
    if (hasParenthetical(name)) {
      issues.push({ type: 'bad_ingredient', field: `ingredient[${i}]`, detail: name.substring(0, 80) });
    }
    if (hasEnglishMixed(name, targetLang)) {
      issues.push({ type: 'mixed_language', field: `ingredient[${i}]`, detail: name.substring(0, 80) });
    }
  }

  // Check steps
  const steps = recipe.trans_steps || [];
  for (let i = 0; i < Math.min(steps.length, 5); i++) {
    const step = steps[i];
    const desc = typeof step === 'string' ? step : (step?.description || '');
    if (hasEnglishMixed(desc, targetLang)) {
      issues.push({ type: 'mixed_language', field: `step[${i}]`, detail: desc.substring(0, 100) });
    }
    if (hasParenthetical(desc)) {
      issues.push({ type: 'broken_step', field: `step[${i}]`, detail: desc.substring(0, 100) });
    }
  }

  return issues;
}

// ========================
// Translation Functions
// ========================

function stripCodeFences(text: string): string {
  let t = text.trim();
  if (t.startsWith('```json')) {
    t = t.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  } else if (t.startsWith('```')) {
    t = t.replace(/```\n?/g, '');
  }
  return t.trim();
}

function tryParseJson<T = any>(text: string): T {
  const raw = stripCodeFences(text);
  try {
    return JSON.parse(raw) as T;
  } catch {
    const repaired = raw
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/\\([^"\\/bfnrtu])/g, '\\\\$1')
      .replace(/[\u0000-\u001F\u007F]/g, '');
    return JSON.parse(repaired) as T;
  }
}

/**
 * Premium translation prompt - produces polished, native-quality translations
 */
function buildTranslationPrompt(
  recipe: RecipeWithTranslation,
  targetLang: SupportedLanguageCode
): string {
  const languageName = getLanguageName(targetLang);
  
  // Clean up source ingredients for better translation
  const cleanedIngredients = recipe.base_ingredients.map((ing) => {
    let name = typeof ing === 'string' ? ing : (ing?.name || '');
    // Strip "Of ", "Ful of " etc. from English source
    name = name.replace(/^(?:Cupfuls?\s+of|Fuls?\s+of|Of)\s+/i, '');
    // Remove merged text after period
    const periodIdx = name.indexOf('. ');
    if (periodIdx > 0) name = name.substring(0, periodIdx);
    // Clean trailing punctuation
    name = name.replace(/[,.\s]+$/, '').trim();
    
    const qty = typeof ing === 'object' ? ing.quantity : undefined;
    const unit = typeof ing === 'object' ? ing.unit : undefined;
    
    return { name, quantity: qty, unit };
  }).filter(ing => ing.name.length > 1);

  // Clean up source steps
  const cleanedSteps = recipe.base_steps.map((s) => {
    const desc = typeof s === 'string' ? s : (s?.description || '');
    return desc;
  }).filter(s => s.length > 2);

  const sourcePayload = {
    title: recipe.base_title,
    description: recipe.base_description,
    ingredients: cleanedIngredients.map(i => i.name),
    steps: cleanedSteps,
    tags: recipe.base_tags,
  };

  return `You are a professional recipe translator creating premium-quality content for a luxury cooking app.

Translate this recipe to ${languageName}. 

CRITICAL RULES:
1. OUTPUT MUST BE 100% IN ${languageName.toUpperCase()} — absolutely NO English words mixed in (except universal terms like proper food names).
2. Return ONLY valid JSON (no markdown fences, no explanations).
3. The "title" should be a natural, appetizing ${languageName} recipe title (2-6 words).
4. The "description" MUST be a proper 1-2 sentence description of the dish — what it is, how it tastes, what makes it special. NEVER just list ingredients. Write it like a premium cookbook.
5. Each ingredient name must be a clean, single ingredient in ${languageName}. NO "Of flour", "Ful of sugar" — just the ingredient name (e.g., "Борошно", "Цукор", "Mehl", "Harina").
6. Each step must be a COMPLETE, well-formed sentence in ${languageName}. Steps should flow naturally. If the original step is incomplete or fragmented, rewrite it as a proper instruction.
7. Preserve the EXACT number of ingredients (${cleanedIngredients.length}) and steps (${cleanedSteps.length}).
8. Keep all quantities and units unchanged.
9. Tags should be 3-5 relevant food category tags in ${languageName}.

JSON schema:
{
  "title": "string",
  "description": "string (1-2 sentences, appetizing, premium quality)",
  "ingredients": ["string", ...] (exactly ${cleanedIngredients.length} items — ingredient names only),
  "steps": ["string", ...] (exactly ${cleanedSteps.length} items — complete sentences),
  "tags": ["string", ...]
}

Source recipe:
${JSON.stringify(sourcePayload, null, 2)}`;
}

async function translateRecipeWithQuality(
  recipe: RecipeWithTranslation,
  targetLang: SupportedLanguageCode
): Promise<{
  title: string;
  description: string;
  ingredients: any[];
  steps: any[];
  tags: string[];
} | null> {
  const prompt = buildTranslationPrompt(recipe, targetLang);

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const result = await callGemini(prompt, {
        temperature: 0.3,
        maxTokens: 4096,
        jsonMode: true,
      });

      const translated = tryParseJson<any>(result);

      if (!translated || typeof translated !== 'object') {
        throw new Error('Model returned non-object JSON');
      }
      if (!translated.title || typeof translated.title !== 'string') {
        throw new Error('Missing or invalid title');
      }
      if (!Array.isArray(translated.ingredients)) {
        throw new Error('Missing ingredients array');
      }
      if (!Array.isArray(translated.steps)) {
        throw new Error('Missing steps array');
      }

      // Reconstruct full ingredients with translated names + original quantities/units
      const baseIngredients = recipe.base_ingredients.map((ing) => {
        if (typeof ing === 'string') return { name: ing, quantity: undefined, unit: undefined };
        return { name: ing.name || '', quantity: ing.quantity, unit: ing.unit };
      }).filter(i => i.name.length > 1);

      const translatedIngredients = baseIngredients.map((ing, idx) => {
        const translatedName = translated.ingredients[idx] || ing.name;
        return {
          ...ing,
          name: typeof translatedName === 'string' ? translatedName : String(translatedName),
        };
      });

      // Reconstruct steps
      const translatedSteps = recipe.base_steps.map((step, idx) => {
        const translatedDesc = translated.steps[idx] || (typeof step === 'string' ? step : step.description);
        if (typeof step === 'string') {
          return translatedDesc;
        }
        return {
          ...step,
          description: translatedDesc,
        };
      });

      return {
        title: translated.title,
        description: translated.description || '',
        ingredients: translatedIngredients,
        steps: translatedSteps,
        tags: translated.tags || recipe.base_tags,
      };
    } catch (error: any) {
      const isRateLimit = error.message?.includes('circuit breaker') ||
                          error.message?.includes('rate limit') ||
                          error.message?.includes('429');
      
      if (isRateLimit && attempt < MAX_RETRIES) {
        console.log(`  (rate limited, waiting ${RETRY_DELAY_MS / 1000}s, attempt ${attempt}/${MAX_RETRIES})`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
        continue;
      }
      
      if (attempt < MAX_RETRIES) {
        console.log(`  (error: ${error.message}, retrying ${attempt}/${MAX_RETRIES})`);
        await new Promise(resolve => setTimeout(resolve, 5000));
        continue;
      }

      console.error(`  Translation failed for ${recipe.recipe_id}:`, error.message);
      return null;
    }
  }
  return null;
}

// ========================
// Database Functions
// ========================

async function fetchRecipesWithTranslations(
  language: string,
  limit: number,
  offset: number
): Promise<RecipeWithTranslation[]> {
  const dbLang = normalizeRecipeLanguageCode(language);
  
  // Fetch translations with their base recipe data
  // Step 1: Get the polished recipe IDs (core_exclude=false) in deterministic order
  // We join through recipes_core to only process the 9,161 polished recipes
  const CHUNK_SIZE = 100; // Smaller chunks for reliability
  
  // First, get polished recipe IDs for this page
  const { data: polishedIds, error: idErr } = await supabase
    .from('recipes_core')
    .select('id')
    .eq('core_exclude', false)
    .order('id')
    .range(offset, offset + limit - 1);

  if (idErr || !polishedIds || polishedIds.length === 0) {
    if (idErr) console.error('Error fetching recipe IDs:', idErr.message);
    return [];
  }

  const recipeIds = polishedIds.map(r => r.id);

  // Step 2: Fetch translations for these specific recipe IDs
  const allTranslations: any[] = [];
  for (let i = 0; i < recipeIds.length; i += CHUNK_SIZE) {
    const chunk = recipeIds.slice(i, i + CHUNK_SIZE);
    const { data: trans, error: transErr } = await supabase
      .from('recipes_core_translations')
      .select('id, recipe_id, title, description, ingredients, steps, tags, translation_version')
      .eq('language_code', dbLang)
      .in('recipe_id', chunk);

    if (transErr) {
      console.error('Error fetching translations chunk:', transErr.message);
      continue;
    }
    if (trans) allTranslations.push(...trans);
  }

  if (allTranslations.length === 0) {
    console.error('No translations found for this batch');
    return [];
  }

  // Step 3: Fetch base English data for these recipes
  const allBaseRecipes: any[] = [];
  for (let i = 0; i < recipeIds.length; i += CHUNK_SIZE) {
    const chunk = recipeIds.slice(i, i + CHUNK_SIZE);
    const { data: baseRecipes, error: baseErr } = await supabase
      .from('recipes_core')
      .select('id, title, description, ingredients, steps, tags')
      .in('id', chunk);

    if (baseErr) {
      console.error('Error fetching base recipes:', baseErr?.message);
      continue;
    }
    if (baseRecipes) allBaseRecipes.push(...baseRecipes);
  }

  if (allBaseRecipes.length === 0) {
    console.error('Error fetching base recipes: no results');
    return [];
  }

  const baseMap = new Map(allBaseRecipes.map(r => [r.id, r]));
  const transMap = new Map(allTranslations.map(t => [t.recipe_id, t]));

  return recipeIds.map(id => {
    const base = baseMap.get(id);
    const t = transMap.get(id);
    if (!base || !t) return null;
    return {
      recipe_id: id,
      base_title: base.title || '',
      base_description: base.description || null,
      base_ingredients: base.ingredients || [],
      base_steps: base.steps || [],
      base_tags: base.tags || [],
      trans_id: t.id,
      trans_title: t.title,
      trans_description: t.description,
      trans_ingredients: t.ingredients || [],
      trans_steps: t.steps || [],
      trans_tags: t.tags || [],
      translation_version: t.translation_version || 0,
    };
  }).filter((r): r is RecipeWithTranslation => r !== null && r.base_title.length > 0);
}

async function updateTranslation(
  recipeId: string,
  language: string,
  translation: {
    title: string;
    description: string;
    ingredients: any[];
    steps: any[];
    tags: string[];
  }
): Promise<boolean> {
  const dbLang = normalizeRecipeLanguageCode(language);
  const { error } = await supabase
    .from('recipes_core_translations')
    .update({
      title: translation.title,
      description: translation.description,
      ingredients: translation.ingredients,
      steps: translation.steps,
      tags: translation.tags,
      translated_at: new Date().toISOString(),
      translation_version: 2, // Version 2 = quality-fixed translation
    })
    .eq('recipe_id', recipeId)
    .eq('language_code', dbLang);

  if (error) {
    console.error(`  DB update error for ${recipeId}:`, error.message);
    return false;
  }
  return true;
}

async function countPolishedRecipes(): Promise<number> {
  const { count, error } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('core_exclude', false);

  if (error) {
    console.error('Error counting polished recipes:', error?.message);
    return 0;
  }
  return count || 0;
}

// ========================
// Main Script
// ========================

async function main() {
  const args = process.argv.slice(2);
  const langArg = args.find(a => a.startsWith('--lang='))?.split('=')[1] || '';
  const batchSize = parseInt(args.find(a => a.startsWith('--batch='))?.split('=')[1] || '50');
  const startOffset = parseInt(args.find(a => a.startsWith('--start='))?.split('=')[1] || '0');
  const dryRun = args.includes('--dry-run');
  const auditOnly = args.includes('--audit-only');

  if (!langArg) {
    console.error('Usage: npx tsx src/scripts/fixRecipeTranslationQuality.ts --lang=uk [--batch=50] [--start=0] [--dry-run] [--audit-only]');
    process.exit(1);
  }

  const languages = langArg === 'all' 
    ? TARGET_LANGUAGES 
    : [langArg as SupportedLanguageCode];

  console.log('='.repeat(70));
  console.log('Recipe Translation Quality Fix');
  console.log(`Languages: ${languages.join(', ')}`);
  console.log(`Batch size: ${batchSize}, Start: ${startOffset}`);
  console.log(`Mode: ${auditOnly ? 'AUDIT ONLY' : dryRun ? 'DRY RUN' : 'LIVE (writing to DB)'}`);
  console.log('='.repeat(70));

  const totalPolished = await countPolishedRecipes();

  for (const lang of languages) {
    const languageName = getLanguageName(lang);
    console.log(`\n${'='.repeat(50)}`);
    console.log(`Processing ${languageName} (${lang}) — ${totalPolished} polished recipes (core_exclude=false)`);
    console.log(`${'='.repeat(50)}`);

    let offset = startOffset;
    let processed = 0;
    let fixed = 0;
    let skippedV2 = 0;
    let errored = 0;
    let issuesByType: Record<string, number> = {};
    let consecutiveEmpty = 0; // Track empty batches for reliable stopping

    while (true) {
      const recipes = await fetchRecipesWithTranslations(lang, batchSize, offset);
      if (recipes.length === 0) {
        consecutiveEmpty++;
        if (consecutiveEmpty >= 3) break; // Only stop after 3 consecutive empty batches
        offset += batchSize; // Skip this batch and try next
        continue;
      }
      consecutiveEmpty = 0; // Reset counter on success

      console.log(`\nBatch ${Math.floor(offset / batchSize) + 1}: recipes ${offset + 1}-${offset + recipes.length}`);

      for (const recipe of recipes) {
        processed++;

        // Skip already-fixed recipes (version 2)
        if (recipe.translation_version >= 2) {
          skippedV2++;
          continue;
        }
        
        // Audit quality
        const issues = auditRecipe(recipe, lang);
        
        if (issues.length === 0) {
          // No issues, skip
          continue;
        }

        // Track issue types
        for (const issue of issues) {
          issuesByType[issue.type] = (issuesByType[issue.type] || 0) + 1;
        }

        if (auditOnly) {
          console.log(`  [${processed}] ${recipe.base_title.substring(0, 40)} — ${issues.length} issues:`);
          for (const issue of issues.slice(0, 3)) {
            console.log(`    ${issue.type}: ${issue.field} = "${issue.detail}"`);
          }
          continue;
        }

        // Re-translate
        console.log(`  [${offset + processed}/${totalPolished}] (batch ${Math.floor(offset / batchSize) + 1}/~${Math.ceil(totalPolished / batchSize)}) Fixing "${recipe.base_title.substring(0, 40)}" (${issues.length} issues)...`);
        
        if (dryRun) {
          console.log(`    [DRY RUN] Would re-translate. Issues: ${issues.map(i => i.type).join(', ')}`);
          fixed++;
          continue;
        }

        const translation = await translateRecipeWithQuality(recipe, lang);
        if (translation) {
          const success = await updateTranslation(recipe.recipe_id, lang, translation);
          if (success) {
            fixed++;
            console.log(`    ✓ Fixed: "${translation.title.substring(0, 50)}"`);
          } else {
            errored++;
          }
        } else {
          errored++;
        }

        // Rate limiting
        await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_TRANSLATIONS_MS));
      }

      offset += batchSize; // Always advance by batchSize for consistent pagination
      
      // Stop when we've gone past the total polished count
      if (offset >= totalPolished) break;
    }

    console.log(`\n${languageName} summary:`);
    console.log(`  Total processed: ${processed}`);
    console.log(`  Already fixed (v2): ${skippedV2}`);
    console.log(`  Fixed this run: ${fixed}`);
    console.log(`  Errors: ${errored}`);
    console.log(`  Issues by type:`);
    for (const [type, count] of Object.entries(issuesByType)) {
      console.log(`    ${type}: ${count}`);
    }
    console.log(`  Last offset: ${offset}`);
  }

  console.log('\n' + '='.repeat(70));
  console.log('Done!');
  console.log('='.repeat(70));
}

main().catch(console.error);
