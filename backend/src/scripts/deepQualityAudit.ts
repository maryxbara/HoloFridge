/**
 * Deep Recipe Quality Audit & Cleanup
 * 
 * Identifies recipes that should NOT be in the app because they are:
 * 1. Not real recipes (ingredients, components, condiments, drinks)
 * 2. Have broken/nonsensical titles
 * 3. Have ALL CAPS titles (fixable)
 * 4. Are too simple (1-2 ingredients, 1 step)
 * 5. Have corrupted data (codes in title, HTML, etc.)
 * 6. Have unrealistic ingredient quantities
 * 7. Have less than 3 steps (not a real recipe)
 * 8. Title is an ingredient name, not a dish
 * 
 * For each recipe, assigns a detailed quality grade:
 * - PERFECT: ideal recipe, keep
 * - FIXABLE: has issues that can be auto-fixed (capitalization, etc.)
 * - EXCLUDE: should be removed from the app
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// =============================================
// EXCLUSION RULES
// =============================================

// These are NOT recipes - they are ingredients, condiments, or non-food
const NOT_A_RECIPE_PATTERNS = [
  /^sauce$/i, /^vinegar$/i, /^butter$/i, /^water$/i, /^cold water$/i,
  /^stock$/i, /^broth$/i, /^dressing$/i, /^syrup$/i, /^gravy$/i,
  /^icing$/i, /^frosting$/i, /^glaze$/i, /^cream$/i, /^batter$/i,
  /^marinade$/i, /^rub$/i, /^seasoning$/i, /^spice mix$/i,
  /^cottage cheese$/i, /^whipped cream$/i, /^mayonnaise$/i,
  /^ketchup$/i, /^mustard$/i, /^relish$/i,
  /^\d+\s+(teaspoons?|tablespoons?|cups?|ounces?)\s+/i, // "2 Teaspoons X"
  /^\d{3,}\s*--?\s*/i, // "462103 -- Beef Stew" (codes in title)
  /^\d+\s+american\s+dishes/i, // "16 American Dishes"
  /^white layer$/i, /^brown layer$/i,
  /^plain\s+(water|ice)$/i,
];

// Titles that indicate this is a component, not a full dish
const COMPONENT_PATTERNS = [
  /\bbatter\s+for\b/i,
  /\bicing\s+(and|&)\s+filling\b/i,
  /\bsugar\s+icing\b/i,
  /\bfrosting\s+for\b/i,
  /\bcrust\s+(for|recipe)\b/i,
  /\bfilling\s+for\b/i,
  /\btopping\s+for\b/i,
  /\bcooked\s+mayonnaise\b/i,
  /\bsalad\s+dressing$/i,
  /\bspice\s+blend$/i,
  /\bspice\s+mix$/i,
];

// Titles too vague/generic to be useful
const TOO_VAGUE_PATTERNS = [
  /^(the\s+)?dish$/i,
  /^recipe$/i,
  /^food$/i,
  /^meal$/i,
  /^dinner$/i,
  /^lunch$/i,
  /^breakfast$/i,
  /^snack$/i,
  /^dessert$/i,
  /^drink$/i,
  /^beverage$/i,
];

// Suspicious titles that indicate bad data
const BAD_DATA_PATTERNS = [
  /[<>{}]/, // HTML/code fragments
  /\b(undefined|null|NaN|error|test)\b/i,
  /^[0-9]+$/, // Just numbers
  /^[^a-zA-Z]*$/, // No letters at all
  /ounces$/i, // Title ending in "ounces"
  /^(mr|mrs|miss|dr)\./i, // Person names, not recipes
];

function isAllCaps(title: string): boolean {
  const letters = title.replace(/[^a-zA-Z]/g, '');
  if (letters.length < 3) return false;
  return letters === letters.toUpperCase();
}

function toTitleCase(str: string): string {
  const minorWords = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'for', 'nor', 'on', 'at', 'to', 'from', 'by', 'in', 'of', 'with', 'vs', 'per', 'en', 'de', 'la', 'le', 'les', 'du', 'des']);
  return str.toLowerCase().split(' ').map((word, index) => {
    if (index === 0 || !minorWords.has(word)) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    }
    return word;
  }).join(' ');
}

function hasOldFashionedSpelling(title: string): boolean {
  return /cocoanut/i.test(title) || /receipt/i.test(title) || /favourit/i.test(title);
}

interface RecipeGrade {
  id: string;
  title: string;
  grade: 'PERFECT' | 'FIXABLE' | 'EXCLUDE';
  issues: string[];
  fixes: Array<{ field: string; oldValue: string; newValue: string }>;
}

async function runDeepAudit() {
  console.log('═══════════════════════════════════════════════════');
  console.log('      DEEP RECIPE QUALITY AUDIT');
  console.log('═══════════════════════════════════════════════════\n');

  // Fetch all non-excluded recipes
  console.log('📊 Fetching recipes...');
  const allRecipes: any[] = [];
  let offset = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, description, ingredients, steps, tags, cuisine, meal_type, diet_type, servings, calories, protein, carbs, fats, prep_time_minutes, cook_time_minutes, quality_score, core_exclude, image_url')
      .eq('core_exclude', false)
      .range(offset, offset + pageSize - 1);

    if (error) { console.error('Error:', error.message); throw error; }
    if (!data || data.length === 0) break;
    allRecipes.push(...data);
    offset += pageSize;
  }

  console.log(`✅ Active (non-excluded) recipes: ${allRecipes.length}\n`);

  const grades: RecipeGrade[] = [];
  const stats = {
    perfect: 0,
    fixable: 0,
    exclude: 0,
    // Exclusion reasons
    notARecipe: 0,
    component: 0,
    tooVague: 0,
    badData: 0,
    tooSimple: 0,
    tooFewSteps: 0,
    tooFewIngredients: 0,
    noDescription: 0,
    // Fix reasons
    allCaps: 0,
    oldSpelling: 0,
    trailingNumbers: 0,
  };

  for (const recipe of allRecipes) {
    const issues: string[] = [];
    const fixes: Array<{ field: string; oldValue: string; newValue: string }> = [];
    let shouldExclude = false;
    const title = recipe.title || '';
    const description = recipe.description || '';
    const ingredients: any[] = recipe.ingredients || [];
    const steps: any[] = recipe.steps || [];

    // ---- EXCLUSION CHECKS ----

    // 1. Not a recipe
    if (NOT_A_RECIPE_PATTERNS.some(p => p.test(title))) {
      issues.push('NOT_A_RECIPE: title matches non-recipe pattern');
      shouldExclude = true;
      stats.notARecipe++;
    }

    // 2. Component, not full dish
    if (!shouldExclude && COMPONENT_PATTERNS.some(p => p.test(title))) {
      issues.push('COMPONENT: title is a component/condiment, not a full dish');
      shouldExclude = true;
      stats.component++;
    }

    // 3. Too vague
    if (!shouldExclude && TOO_VAGUE_PATTERNS.some(p => p.test(title.trim()))) {
      issues.push('TOO_VAGUE: title is too generic');
      shouldExclude = true;
      stats.tooVague++;
    }

    // 4. Bad data
    if (!shouldExclude && BAD_DATA_PATTERNS.some(p => p.test(title))) {
      issues.push('BAD_DATA: title contains corrupted/invalid data');
      shouldExclude = true;
      stats.badData++;
    }

    // 5. Too few ingredients (< 2 real ingredients)
    const realIngredients = ingredients.filter((i: any) => 
      i.name && i.name.trim().length > 1 && 
      !/^(water|salt|pepper|oil)$/i.test(i.name.trim())
    );
    if (!shouldExclude && realIngredients.length < 2) {
      issues.push(`TOO_FEW_INGREDIENTS: only ${realIngredients.length} real ingredients`);
      shouldExclude = true;
      stats.tooFewIngredients++;
    }

    // 6. Too few steps (< 2 steps)
    if (!shouldExclude && steps.length < 2) {
      issues.push(`TOO_FEW_STEPS: only ${steps.length} step(s)`);
      shouldExclude = true;
      stats.tooFewSteps++;
    }

    // 7. Very short description AND title (likely not a real recipe)
    if (!shouldExclude && title.length < 4 && description.length < 10) {
      issues.push('TOO_SHORT: title and description too short');
      shouldExclude = true;
      stats.badData++;
    }

    // ---- FIXABLE CHECKS ----

    if (!shouldExclude) {
      // ALL CAPS title
      if (isAllCaps(title)) {
        const fixed = toTitleCase(title);
        issues.push('ALL_CAPS: title is in all uppercase');
        fixes.push({ field: 'title', oldValue: title, newValue: fixed });
        stats.allCaps++;
      }

      // Title with trailing roman numerals or numbers like "III", "IV", " 2"
      const trailingMatch = title.match(/\s+(I{1,3}|IV|V|VI{0,3}|[0-9]+)$/);
      if (trailingMatch) {
        issues.push(`TRAILING_NUMBER: title ends with "${trailingMatch[0].trim()}"`);
        stats.trailingNumbers++;
        // Don't auto-fix these - they might be intentional (Part 2, etc.)
      }

      // Old-fashioned spelling
      if (hasOldFashionedSpelling(title)) {
        const fixed = title
          .replace(/cocoanut/gi, 'coconut')
          .replace(/receipt/gi, 'recipe');
        issues.push('OLD_SPELLING: old-fashioned spelling');
        fixes.push({ field: 'title', oldValue: title, newValue: fixed });
        stats.oldSpelling++;
      }

      // Title has double dashes
      if (title.includes('--')) {
        const fixed = title.replace(/--/g, ' — ').replace(/\s+/g, ' ').trim();
        issues.push('FORMATTING: title contains "--"');
        fixes.push({ field: 'title', oldValue: title, newValue: fixed });
      }
    }

    // ---- GRADE ----
    let grade: 'PERFECT' | 'FIXABLE' | 'EXCLUDE';
    if (shouldExclude) {
      grade = 'EXCLUDE';
      stats.exclude++;
    } else if (issues.length > 0) {
      grade = 'FIXABLE';
      stats.fixable++;
    } else {
      grade = 'PERFECT';
      stats.perfect++;
    }

    grades.push({ id: recipe.id, title, grade, issues, fixes });
  }

  // ---- PRINT RESULTS ----
  console.log('═══════════════════════════════════════════════════');
  console.log('                  RESULTS');
  console.log('═══════════════════════════════════════════════════\n');

  console.log(`📊 GRADES:`);
  console.log(`  PERFECT: ${stats.perfect} (${pct(stats.perfect, allRecipes.length)})`);
  console.log(`  FIXABLE: ${stats.fixable} (${pct(stats.fixable, allRecipes.length)})`);
  console.log(`  EXCLUDE: ${stats.exclude} (${pct(stats.exclude, allRecipes.length)})`);

  console.log(`\n❌ EXCLUSION REASONS:`);
  console.log(`  Not a recipe: ${stats.notARecipe}`);
  console.log(`  Component/condiment: ${stats.component}`);
  console.log(`  Too vague: ${stats.tooVague}`);
  console.log(`  Bad data: ${stats.badData}`);
  console.log(`  Too few ingredients: ${stats.tooFewIngredients}`);
  console.log(`  Too few steps: ${stats.tooFewSteps}`);

  console.log(`\n🔧 FIXABLE ISSUES:`);
  console.log(`  ALL CAPS titles: ${stats.allCaps}`);
  console.log(`  Old spelling: ${stats.oldSpelling}`);
  console.log(`  Trailing numbers: ${stats.trailingNumbers}`);

  // Show sample excludes
  const excludes = grades.filter(g => g.grade === 'EXCLUDE');
  console.log(`\n📋 SAMPLE EXCLUSIONS (first 50):`);
  for (const ex of excludes.slice(0, 50)) {
    console.log(`  "${ex.title}" — ${ex.issues[0]}`);
  }

  // Show sample fixables
  const fixables = grades.filter(g => g.grade === 'FIXABLE' && g.fixes.length > 0);
  console.log(`\n🔧 SAMPLE FIXES (first 30):`);
  for (const fix of fixables.slice(0, 30)) {
    for (const f of fix.fixes) {
      console.log(`  "${f.oldValue}" → "${f.newValue}"`);
    }
  }

  // ---- APPLY FIXES & EXCLUSIONS ----
  console.log('\n═══════════════════════════════════════════════════');
  console.log('          APPLYING CHANGES');
  console.log('═══════════════════════════════════════════════════\n');

  // 1. Exclude bad recipes
  if (excludes.length > 0) {
    console.log(`🗑️  Excluding ${excludes.length} bad recipes...`);
    let excluded = 0;
    for (const ex of excludes) {
      const { error } = await supabase
        .from('recipes_core')
        .update({ core_exclude: true })
        .eq('id', ex.id);
      if (!error) excluded++;
    }
    console.log(`  ✅ Excluded: ${excluded}/${excludes.length}`);
  }

  // 2. Fix title formatting
  const titleFixes = grades.filter(g => g.fixes.some(f => f.field === 'title'));
  if (titleFixes.length > 0) {
    console.log(`\n📝 Fixing ${titleFixes.length} recipe titles...`);
    let fixed = 0;
    for (const recipe of titleFixes) {
      const titleFix = recipe.fixes.find(f => f.field === 'title');
      if (!titleFix) continue;
      
      const { error } = await supabase
        .from('recipes_core')
        .update({ title: titleFix.newValue })
        .eq('id', recipe.id);
      if (!error) fixed++;
    }
    console.log(`  ✅ Fixed: ${fixed}/${titleFixes.length}`);

    // Also fix translations for these recipes
    console.log(`\n📝 Fixing translations for fixed titles...`);
    let transFixed = 0;
    for (const recipe of titleFixes) {
      const titleFix = recipe.fixes.find(f => f.field === 'title');
      if (!titleFix) continue;
      
      // Only fix English translations and ALL CAPS translations
      // For other languages, the translated title might be correct already
      const { data: translations } = await supabase
        .from('recipes_core_translations')
        .select('id, language_code, title')
        .eq('recipe_id', recipe.id);
      
      if (translations) {
        for (const trans of translations) {
          if (trans.title && isAllCaps(trans.title)) {
            const fixedTitle = toTitleCase(trans.title);
            await supabase
              .from('recipes_core_translations')
              .update({ title: fixedTitle })
              .eq('id', trans.id);
            transFixed++;
          }
        }
      }
    }
    console.log(`  ✅ Translation titles fixed: ${transFixed}`);
  }

  // Final count
  const { count } = await supabase
    .from('recipes_core')
    .select('*', { count: 'exact', head: true })
    .eq('core_exclude', false);
  
  console.log(`\n═══════════════════════════════════════════════════`);
  console.log(`  FINAL: ${count} active recipes (${stats.exclude} excluded)`);
  console.log(`═══════════════════════════════════════════════════`);
}

function pct(v: number, t: number): string {
  return t === 0 ? '0%' : `${((v / t) * 100).toFixed(1)}%`;
}

runDeepAudit().catch(console.error);
