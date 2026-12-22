/**
 * Recipe Database Audit Script
 * Comprehensive audit of all ~10,800 recipes to identify issues
 * 
 * Run: npx tsx src/scripts/recipeAudit.ts
 * 
 * Checks:
 * 1. Titles - sentence case, CAPSLOCK, junk text, real recipe names
 * 2. Descriptions - placeholders, junk text, meaningful content
 * 3. Nutrition - per 100g values, zeros, invalid values
 * 4. Time/Portions - cook_time, prep_time, servings (no zeros/nonsense)
 * 5. Images - unique photos, duplicates detection
 * 6. Translations - completeness across all 10 languages
 * 7. Instructions - step structure, duplicates, proper endings
 * 8. Filters - required fields for filtering (meal_type, diet_type, cuisine, etc.)
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

dotenv.config();

const supabase: SupabaseClient = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BATCH_SIZE = 500;
const SUPPORTED_LANGUAGES = ['en', 'de', 'es', 'fr', 'it', 'lt', 'pl', 'ro', 'ru', 'uk'];

// ============================================================================
// ISSUE TRACKING
// ============================================================================

interface AuditIssue {
  recipe_id: string;
  title: string;
  issue_type: string;
  field: string;
  current_value: any;
  details: string;
}

interface AuditReport {
  timestamp: string;
  total_recipes: number;
  issues_by_category: {
    titles: AuditIssue[];
    descriptions: AuditIssue[];
    nutrition: AuditIssue[];
    time_portions: AuditIssue[];
    images: AuditIssue[];
    translations: AuditIssue[];
    instructions: AuditIssue[];
    filters: AuditIssue[];
  };
  summary: {
    total_issues: number;
    titles_issues: number;
    descriptions_issues: number;
    nutrition_issues: number;
    time_portions_issues: number;
    images_issues: number;
    translations_issues: number;
    instructions_issues: number;
    filters_issues: number;
    recipes_with_issues: number;
    recipes_clean: number;
  };
  examples: {
    [key: string]: AuditIssue[];
  };
}

const report: AuditReport = {
  timestamp: new Date().toISOString(),
  total_recipes: 0,
  issues_by_category: {
    titles: [],
    descriptions: [],
    nutrition: [],
    time_portions: [],
    images: [],
    translations: [],
    instructions: [],
    filters: [],
  },
  summary: {
    total_issues: 0,
    titles_issues: 0,
    descriptions_issues: 0,
    nutrition_issues: 0,
    time_portions_issues: 0,
    images_issues: 0,
    translations_issues: 0,
    instructions_issues: 0,
    filters_issues: 0,
    recipes_with_issues: 0,
    recipes_clean: 0,
  },
  examples: {},
};

const recipesWithIssues = new Set<string>();

function addIssue(category: keyof typeof report.issues_by_category, issue: AuditIssue): void {
  report.issues_by_category[category].push(issue);
  recipesWithIssues.add(issue.recipe_id);
  
  // Track examples (first 5 of each type)
  const key = `${category}_${issue.issue_type}`;
  if (!report.examples[key]) {
    report.examples[key] = [];
  }
  if (report.examples[key].length < 5) {
    report.examples[key].push(issue);
  }
}

// ============================================================================
// TITLE CHECKS
// ============================================================================

function isCapslock(text: string): boolean {
  const letters = text.replace(/[^a-zA-Z]/g, '');
  if (letters.length < 3) return false;
  const upperCount = (text.match(/[A-Z]/g) || []).length;
  const lowerCount = (text.match(/[a-z]/g) || []).length;
  return upperCount > lowerCount * 2 && upperCount > 5;
}

function isNotSentenceCase(text: string): boolean {
  // Sentence case: first word capitalized, rest lowercase (except proper nouns)
  const words = text.trim().split(/\s+/);
  if (words.length === 0) return false;
  
  // Check if ALL words are capitalized (Title Case instead of sentence case)
  let capitalizedWords = 0;
  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    if (word.length > 0 && /^[A-Z]/.test(word)) {
      // Exclude common proper nouns and abbreviations
      const isProperNoun = /^(Italian|French|Mexican|Chinese|Japanese|Indian|Thai|Greek|Mediterranean|American|Southern|Cajun|Asian|African|German|British|Irish|Spanish|Korean|Vietnamese|BBQ|II|III|IV|V|VI|VII|VIII|IX|X)$/i.test(word);
      if (!isProperNoun) {
        capitalizedWords++;
      }
    }
  }
  
  // If more than 30% of non-first words are capitalized, it's not sentence case
  return words.length > 2 && capitalizedWords > (words.length - 1) * 0.3;
}

function isJunkTitle(text: string): boolean {
  const junkPatterns = [
    /^(test|placeholder|recipe\s*\d+|untitled|no\s*title|NUMBER\s*\d+)/i,
    /^[0-9\s\-_]+$/,
    /^\s*$/,
    /^(null|undefined|none|n\/a)$/i,
    /__NOTOC__/i,
    /\[Illustration/i,
    /\[http/i,
    /^\|/,
  ];
  return junkPatterns.some(p => p.test(text));
}

function checkTitle(recipe: any): void {
  const title = recipe.title || '';
  
  if (!title || title.trim().length === 0) {
    addIssue('titles', {
      recipe_id: recipe.id,
      title: '[EMPTY]',
      issue_type: 'empty_title',
      field: 'title',
      current_value: title,
      details: 'Title is empty or missing',
    });
    return;
  }
  
  if (isCapslock(title)) {
    addIssue('titles', {
      recipe_id: recipe.id,
      title: title,
      issue_type: 'capslock_title',
      field: 'title',
      current_value: title,
      details: 'Title is in CAPSLOCK',
    });
  }
  
  if (isNotSentenceCase(title)) {
    addIssue('titles', {
      recipe_id: recipe.id,
      title: title,
      issue_type: 'not_sentence_case',
      field: 'title',
      current_value: title,
      details: 'Title is not in sentence case (first word capitalized, rest lowercase)',
    });
  }
  
  if (isJunkTitle(title)) {
    addIssue('titles', {
      recipe_id: recipe.id,
      title: title,
      issue_type: 'junk_title',
      field: 'title',
      current_value: title,
      details: 'Title contains junk text or placeholders',
    });
  }
  
  if (title.length < 3) {
    addIssue('titles', {
      recipe_id: recipe.id,
      title: title,
      issue_type: 'too_short_title',
      field: 'title',
      current_value: title,
      details: 'Title is too short (less than 3 characters)',
    });
  }
}

// ============================================================================
// DESCRIPTION CHECKS
// ============================================================================

function isJunkDescription(text: string | null): boolean {
  if (!text) return true;
  
  const junkPatterns = [
    /^(no illustration|NUMBER\s*\d+|placeholder|test|n\/a|none|null|undefined)/i,
    /^\s*$/,
    /^[0-9\s\-_]+$/,
    /\[Illustration:[^\]]*\]/i,
    /\[Ілюстрація:[^\]]*\]/i,
    /__NOTOC__/i,
    /\[http[^\]]*\]/i,
    /^\|/,
    /^Desserts?\.?$/i,
    /^Breakfast\.?$/i,
    /^Lunch\.?$/i,
    /^Dinner\.?$/i,
    /^Snack\.?$/i,
  ];
  
  return junkPatterns.some(p => p.test(text.trim()));
}

function checkDescription(recipe: any): void {
  const description = recipe.description;
  
  if (!description || description.trim().length === 0) {
    addIssue('descriptions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'empty_description',
      field: 'description',
      current_value: description,
      details: 'Description is empty or missing',
    });
    return;
  }
  
  if (isJunkDescription(description)) {
    addIssue('descriptions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'junk_description',
      field: 'description',
      current_value: description.substring(0, 100),
      details: 'Description contains junk text or placeholders',
    });
  }
  
  if (description.length < 20) {
    addIssue('descriptions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'too_short_description',
      field: 'description',
      current_value: description,
      details: 'Description is too short (less than 20 characters)',
    });
  }
}

// ============================================================================
// NUTRITION CHECKS
// ============================================================================

function checkNutrition(recipe: any): void {
  // Check per 100g values
  const per100gFields = ['calories_per_100g', 'protein_per_100g', 'carbs_per_100g', 'fats_per_100g'];
  
  for (const field of per100gFields) {
    const value = recipe[field];
    
    if (value === null || value === undefined) {
      addIssue('nutrition', {
        recipe_id: recipe.id,
        title: recipe.title,
        issue_type: 'missing_nutrition',
        field: field,
        current_value: value,
        details: `${field} is missing`,
      });
    } else if (value === 0) {
      addIssue('nutrition', {
        recipe_id: recipe.id,
        title: recipe.title,
        issue_type: 'zero_nutrition',
        field: field,
        current_value: value,
        details: `${field} is zero`,
      });
    } else if (value < 0) {
      addIssue('nutrition', {
        recipe_id: recipe.id,
        title: recipe.title,
        issue_type: 'negative_nutrition',
        field: field,
        current_value: value,
        details: `${field} is negative`,
      });
    }
  }
  
  // Sanity check: calories_per_100g should be reasonable (1-900 kcal)
  const calories = recipe.calories_per_100g;
  if (calories !== null && calories !== undefined && (calories > 900 || calories < 1)) {
    addIssue('nutrition', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'unrealistic_calories',
      field: 'calories_per_100g',
      current_value: calories,
      details: `Calories per 100g (${calories}) seems unrealistic (expected 1-900)`,
    });
  }
}

// ============================================================================
// TIME & PORTIONS CHECKS
// ============================================================================

function checkTimeAndPortions(recipe: any): void {
  // Check cook_time_minutes
  const cookTime = recipe.cook_time_minutes;
  if (cookTime === null || cookTime === undefined) {
    addIssue('time_portions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'missing_cook_time',
      field: 'cook_time_minutes',
      current_value: cookTime,
      details: 'Cook time is missing',
    });
  } else if (cookTime === 0) {
    addIssue('time_portions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'zero_cook_time',
      field: 'cook_time_minutes',
      current_value: cookTime,
      details: 'Cook time is zero',
    });
  } else if (cookTime < 0 || cookTime > 1440) {
    addIssue('time_portions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'unrealistic_cook_time',
      field: 'cook_time_minutes',
      current_value: cookTime,
      details: `Cook time (${cookTime} min) seems unrealistic`,
    });
  }
  
  // Check prep_time_minutes
  const prepTime = recipe.prep_time_minutes;
  if (prepTime === null || prepTime === undefined) {
    addIssue('time_portions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'missing_prep_time',
      field: 'prep_time_minutes',
      current_value: prepTime,
      details: 'Prep time is missing',
    });
  } else if (prepTime < 0 || prepTime > 1440) {
    addIssue('time_portions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'unrealistic_prep_time',
      field: 'prep_time_minutes',
      current_value: prepTime,
      details: `Prep time (${prepTime} min) seems unrealistic`,
    });
  }
  
  // Check servings
  const servings = recipe.servings;
  if (servings === null || servings === undefined) {
    addIssue('time_portions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'missing_servings',
      field: 'servings',
      current_value: servings,
      details: 'Servings is missing',
    });
  } else if (servings === 0) {
    addIssue('time_portions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'zero_servings',
      field: 'servings',
      current_value: servings,
      details: 'Servings is zero',
    });
  } else if (servings < 0 || servings > 100) {
    addIssue('time_portions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'unrealistic_servings',
      field: 'servings',
      current_value: servings,
      details: `Servings (${servings}) seems unrealistic`,
    });
  }
}

// ============================================================================
// IMAGE CHECKS
// ============================================================================

const imageHashes = new Map<string, string[]>(); // hash -> recipe_ids

function checkImage(recipe: any): void {
  const imageUrl = recipe.image_url;
  const matchedImageId = recipe.matched_image_id;
  
  // Check if recipe has any image
  if (!imageUrl && !matchedImageId) {
    addIssue('images', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'missing_image',
      field: 'image_url',
      current_value: null,
      details: 'Recipe has no image',
    });
    return;
  }
  
  // Track image hash for duplicate detection
  const url = imageUrl || '';
  if (url) {
    const hash = crypto.createHash('sha256').update(url.trim()).digest('hex');
    if (!imageHashes.has(hash)) {
      imageHashes.set(hash, []);
    }
    imageHashes.get(hash)!.push(recipe.id);
  }
}

function checkImageDuplicates(): void {
  for (const [hash, recipeIds] of imageHashes) {
    if (recipeIds.length > 1) {
      for (const recipeId of recipeIds) {
        addIssue('images', {
          recipe_id: recipeId,
          title: `[Recipe ${recipeId}]`,
          issue_type: 'duplicate_image',
          field: 'image_url',
          current_value: hash.substring(0, 16) + '...',
          details: `Image is shared with ${recipeIds.length - 1} other recipe(s): ${recipeIds.filter(id => id !== recipeId).slice(0, 3).join(', ')}`,
        });
      }
    }
  }
}

// ============================================================================
// FILTER FIELD CHECKS
// ============================================================================

function checkFilterFields(recipe: any): void {
  // Check meal_type
  const validMealTypes = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'];
  const mealType = recipe.meal_type?.toLowerCase();
  
  if (!mealType) {
    addIssue('filters', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'missing_meal_type',
      field: 'meal_type',
      current_value: recipe.meal_type,
      details: 'meal_type is missing (required for filtering)',
    });
  } else if (!validMealTypes.includes(mealType)) {
    addIssue('filters', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'invalid_meal_type',
      field: 'meal_type',
      current_value: recipe.meal_type,
      details: `meal_type "${recipe.meal_type}" is not valid (expected: ${validMealTypes.join(', ')})`,
    });
  }
  
  // Check diet_type (optional but should be valid if present)
  const validDietTypes = ['vegetarian', 'vegan', 'gluten-free', 'sugar-free', 'dairy-free', 'keto', 'paleo', null];
  const dietType = recipe.diet_type?.toLowerCase();
  
  if (dietType && !validDietTypes.includes(dietType)) {
    addIssue('filters', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'invalid_diet_type',
      field: 'diet_type',
      current_value: recipe.diet_type,
      details: `diet_type "${recipe.diet_type}" is not a recognized value`,
    });
  }
  
  // Check boolean diet flags consistency
  if (recipe.is_vegan && !recipe.is_vegetarian) {
    addIssue('filters', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'inconsistent_diet_flags',
      field: 'is_vegan/is_vegetarian',
      current_value: `vegan=${recipe.is_vegan}, vegetarian=${recipe.is_vegetarian}`,
      details: 'Recipe is marked vegan but not vegetarian (vegan implies vegetarian)',
    });
  }
}

// ============================================================================
// INSTRUCTIONS CHECKS
// ============================================================================

function checkInstructions(recipe: any): void {
  const steps = recipe.steps;
  
  if (!steps || !Array.isArray(steps)) {
    addIssue('instructions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'missing_steps',
      field: 'steps',
      current_value: steps,
      details: 'Recipe has no steps/instructions',
    });
    return;
  }
  
  if (steps.length === 0) {
    addIssue('instructions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'empty_steps',
      field: 'steps',
      current_value: steps,
      details: 'Recipe steps array is empty',
    });
    return;
  }
  
  // Check for duplicate steps
  const stepTexts = steps.map((s: any) => {
    const text = typeof s === 'string' ? s : (s.description || s.text || s.instruction || '');
    return text.toLowerCase().trim();
  });
  
  const uniqueSteps = new Set(stepTexts);
  if (uniqueSteps.size < stepTexts.length) {
    addIssue('instructions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'duplicate_steps',
      field: 'steps',
      current_value: `${stepTexts.length} steps, ${uniqueSteps.size} unique`,
      details: `Recipe has ${stepTexts.length - uniqueSteps.size} duplicate step(s)`,
    });
  }
  
  // Check for very short steps
  const shortSteps = stepTexts.filter((s: string) => s.length < 10 && s.length > 0);
  if (shortSteps.length > 0) {
    addIssue('instructions', {
      recipe_id: recipe.id,
      title: recipe.title,
      issue_type: 'short_steps',
      field: 'steps',
      current_value: shortSteps.slice(0, 3).join(', '),
      details: `Recipe has ${shortSteps.length} very short step(s)`,
    });
  }
}

// ============================================================================
// TRANSLATION CHECKS
// ============================================================================

async function checkTranslations(): Promise<void> {
  console.log('\n📚 Checking translations...');
  
  // Get all recipe IDs
  const allRecipeIds: string[] = [];
  let offset = 0;
  
  while (true) {
    const { data } = await supabase
      .from('recipes_core')
      .select('id')
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (!data || data.length === 0) break;
    allRecipeIds.push(...data.map(r => r.id));
    offset += BATCH_SIZE;
    if (data.length < BATCH_SIZE) break;
  }
  
  const totalRecipes = allRecipeIds.length;
  console.log(`   Total recipes: ${totalRecipes}`);
  
  // Check each language
  for (const lang of SUPPORTED_LANGUAGES) {
    const translatedIds = new Set<string>();
    offset = 0;
    
    while (true) {
      const { data } = await supabase
        .from('recipes_core_translations')
        .select('recipe_id')
        .eq('language_code', lang)
        .range(offset, offset + BATCH_SIZE - 1);
      
      if (!data || data.length === 0) break;
      data.forEach(t => translatedIds.add(t.recipe_id));
      offset += BATCH_SIZE;
      if (data.length < BATCH_SIZE) break;
    }
    
    const missingCount = totalRecipes - translatedIds.size;
    const percentage = ((translatedIds.size / totalRecipes) * 100).toFixed(1);
    
    console.log(`   ${lang.toUpperCase()}: ${translatedIds.size}/${totalRecipes} (${percentage}%) - ${missingCount} missing`);
    
    if (missingCount > 0) {
      // Find sample of missing recipe IDs
      const missingIds = allRecipeIds.filter(id => !translatedIds.has(id)).slice(0, 5);
      
      addIssue('translations', {
        recipe_id: `[${lang}]`,
        title: `Language: ${lang}`,
        issue_type: 'missing_translations',
        field: 'language_code',
        current_value: `${translatedIds.size}/${totalRecipes}`,
        details: `${missingCount} recipes missing ${lang} translation. Sample IDs: ${missingIds.join(', ')}`,
      });
    }
  }
}

// ============================================================================
// MAIN AUDIT FUNCTION
// ============================================================================

async function runAudit(): Promise<void> {
  console.log('='.repeat(60));
  console.log('RECIPE DATABASE AUDIT');
  console.log('='.repeat(60));
  console.log(`Started: ${report.timestamp}\n`);
  
  // Fetch all recipes in batches
  console.log('📊 Fetching recipes...');
  let offset = 0;
  let totalFetched = 0;
  
  while (true) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select(`
        id,
        title,
        description,
        image_url,
        matched_image_id,
        prep_time_minutes,
        cook_time_minutes,
        total_time_minutes,
        servings,
        calories,
        protein,
        carbs,
        fats,
        calories_per_100g,
        protein_per_100g,
        carbs_per_100g,
        fats_per_100g,
        meal_type,
        diet_type,
        cuisine,
        is_vegan,
        is_vegetarian,
        is_gluten_free,
        is_sugar_free,
        steps,
        ingredients,
        tags
      `)
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (error) {
      console.error('Error fetching recipes:', error);
      break;
    }
    
    if (!recipes || recipes.length === 0) break;
    
    totalFetched += recipes.length;
    process.stdout.write(`\r   Processed ${totalFetched} recipes...`);
    
    // Run checks on each recipe
    for (const recipe of recipes) {
      checkTitle(recipe);
      checkDescription(recipe);
      checkNutrition(recipe);
      checkTimeAndPortions(recipe);
      checkImage(recipe);
      checkFilterFields(recipe);
      checkInstructions(recipe);
    }
    
    offset += BATCH_SIZE;
    if (recipes.length < BATCH_SIZE) break;
  }
  
  console.log(`\n   Total recipes: ${totalFetched}`);
  report.total_recipes = totalFetched;
  
  // Check for duplicate images
  console.log('\n🖼️  Checking for duplicate images...');
  checkImageDuplicates();
  
  // Check translations
  await checkTranslations();
  
  // Calculate summary
  report.summary = {
    total_issues: Object.values(report.issues_by_category).reduce((sum, arr) => sum + arr.length, 0),
    titles_issues: report.issues_by_category.titles.length,
    descriptions_issues: report.issues_by_category.descriptions.length,
    nutrition_issues: report.issues_by_category.nutrition.length,
    time_portions_issues: report.issues_by_category.time_portions.length,
    images_issues: report.issues_by_category.images.length,
    translations_issues: report.issues_by_category.translations.length,
    instructions_issues: report.issues_by_category.instructions.length,
    filters_issues: report.issues_by_category.filters.length,
    recipes_with_issues: recipesWithIssues.size,
    recipes_clean: totalFetched - recipesWithIssues.size,
  };
  
  // Print summary
  console.log('\n' + '='.repeat(60));
  console.log('AUDIT SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total recipes: ${report.total_recipes}`);
  console.log(`Recipes with issues: ${report.summary.recipes_with_issues}`);
  console.log(`Clean recipes: ${report.summary.recipes_clean}`);
  console.log(`Total issues found: ${report.summary.total_issues}`);
  console.log('');
  console.log('Issues by category:');
  console.log(`  📝 Titles:        ${report.summary.titles_issues}`);
  console.log(`  📄 Descriptions:  ${report.summary.descriptions_issues}`);
  console.log(`  🥗 Nutrition:     ${report.summary.nutrition_issues}`);
  console.log(`  ⏱️  Time/Portions: ${report.summary.time_portions_issues}`);
  console.log(`  🖼️  Images:        ${report.summary.images_issues}`);
  console.log(`  🌍 Translations:  ${report.summary.translations_issues}`);
  console.log(`  📋 Instructions:  ${report.summary.instructions_issues}`);
  console.log(`  🔍 Filters:       ${report.summary.filters_issues}`);
  
  // Print examples
  console.log('\n' + '='.repeat(60));
  console.log('ISSUE EXAMPLES (first 3 of each type)');
  console.log('='.repeat(60));
  
  for (const [key, issues] of Object.entries(report.examples)) {
    if (issues.length > 0) {
      console.log(`\n${key}:`);
      for (const issue of issues.slice(0, 3)) {
        console.log(`  - ${issue.title?.substring(0, 40) || issue.recipe_id}: ${issue.details}`);
      }
    }
  }
  
  // Save report to file
  const reportPath = path.join(process.cwd(), 'recipe_audit_report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\n\n📁 Full report saved to: ${reportPath}`);
  
  // Save summary to markdown
  const summaryPath = path.join(process.cwd(), 'RECIPE_AUDIT_SUMMARY.md');
  const summaryMd = generateMarkdownSummary(report);
  fs.writeFileSync(summaryPath, summaryMd);
  console.log(`📁 Summary saved to: ${summaryPath}`);
}

function generateMarkdownSummary(report: AuditReport): string {
  let md = `# Recipe Database Audit Report\n\n`;
  md += `**Generated:** ${report.timestamp}\n\n`;
  md += `## Summary\n\n`;
  md += `| Metric | Count |\n`;
  md += `|--------|-------|\n`;
  md += `| Total Recipes | ${report.total_recipes} |\n`;
  md += `| Recipes with Issues | ${report.summary.recipes_with_issues} |\n`;
  md += `| Clean Recipes | ${report.summary.recipes_clean} |\n`;
  md += `| Total Issues | ${report.summary.total_issues} |\n\n`;
  
  md += `## Issues by Category\n\n`;
  md += `| Category | Count | Status |\n`;
  md += `|----------|-------|--------|\n`;
  md += `| Titles | ${report.summary.titles_issues} | ${report.summary.titles_issues === 0 ? '✅' : '❌'} |\n`;
  md += `| Descriptions | ${report.summary.descriptions_issues} | ${report.summary.descriptions_issues === 0 ? '✅' : '❌'} |\n`;
  md += `| Nutrition | ${report.summary.nutrition_issues} | ${report.summary.nutrition_issues === 0 ? '✅' : '❌'} |\n`;
  md += `| Time/Portions | ${report.summary.time_portions_issues} | ${report.summary.time_portions_issues === 0 ? '✅' : '❌'} |\n`;
  md += `| Images | ${report.summary.images_issues} | ${report.summary.images_issues === 0 ? '✅' : '❌'} |\n`;
  md += `| Translations | ${report.summary.translations_issues} | ${report.summary.translations_issues === 0 ? '✅' : '❌'} |\n`;
  md += `| Instructions | ${report.summary.instructions_issues} | ${report.summary.instructions_issues === 0 ? '✅' : '❌'} |\n`;
  md += `| Filters | ${report.summary.filters_issues} | ${report.summary.filters_issues === 0 ? '✅' : '❌'} |\n\n`;
  
  md += `## Issue Details\n\n`;
  
  for (const [key, issues] of Object.entries(report.examples)) {
    if (issues.length > 0) {
      md += `### ${key}\n\n`;
      md += `Found ${report.issues_by_category[key.split('_')[0] as keyof typeof report.issues_by_category]?.length || issues.length} issues.\n\n`;
      md += `**Examples:**\n`;
      for (const issue of issues.slice(0, 5)) {
        md += `- \`${issue.recipe_id}\`: ${issue.details}\n`;
      }
      md += `\n`;
    }
  }
  
  return md;
}

// Run the audit
runAudit().catch(console.error);
