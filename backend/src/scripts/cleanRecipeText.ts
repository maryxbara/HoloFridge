/**
 * Clean Recipe Text Script
 * Polishes recipe titles and descriptions for Apple-style luxury presentation
 *
 * Run from backend dir: npm run clean:recipe-text
 * Or from project root: cd backend && npx tsx src/scripts/cleanRecipeText.ts
 *
 * Issues to fix:
 * - __NOTOC__ markers
 * - | pipe separators with category info
 * - [Illustration: ...] markers
 * - [http://...] links and attribution text
 * - Ingredient lists as descriptions
 * - Empty or very short descriptions
 * - Incomplete sentences with _ markers
 * - Raw recipe instructions as descriptions
 * - Roman numerals in titles (Ii, Iii, etc.)
 */

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';

dotenv.config();

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

/**
 * Clean and polish a recipe title
 */
function cleanTitle(title: string): string {
  let cleaned = title;
  
  // Fix Roman numerals at end (Ii -> II, Iii -> III)
  cleaned = cleaned.replace(/\s+Ii$/i, ' II');
  cleaned = cleaned.replace(/\s+Iii$/i, ' III');
  cleaned = cleaned.replace(/\s+Iv$/i, ' IV');
  cleaned = cleaned.replace(/\s+Vi$/i, ' VI');
  cleaned = cleaned.replace(/\s+Vii$/i, ' VII');
  cleaned = cleaned.replace(/\s+Viii$/i, ' VIII');
  
  // Remove trailing numbers that look like versions
  cleaned = cleaned.replace(/\s+\d+$/, '');
  
  // Proper title case for common words
  cleaned = cleaned
    .split(' ')
    .map((word, index) => {
      const lower = word.toLowerCase();
      // Keep prepositions/articles lowercase unless first word
      if (index > 0 && ['a', 'an', 'the', 'and', 'or', 'of', 'with', 'in', 'on', 'for', 'to', 'na', 'de', 'la', 'le', 'du', 'des', 'au', 'aux'].includes(lower)) {
        return lower;
      }
      // Capitalize first letter
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
  
  // Clean up extra spaces
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  
  return cleaned;
}

/**
 * Check if text looks like an ingredient list or instructions
 */
function looksLikeIngredients(text: string): boolean {
  const ingredientPatterns = [
    /^\d+[\s\-\/]*(cup|oz|ounce|pound|lb|tbsp|tsp|tablespoon|teaspoon|package|can|block|square|stick)/i,
    /^[\d½¼¾⅓⅔⅛⅜⅝⅞]+\s*(cup|oz|ounce|pound|lb|tbsp|tsp)/i,
    /^\d+\s+egg/i,
    /^[\d½¼¾]+\s+cup/i,
    /GRANDMA'S|HERSHEY'S|BAKER'S/i,
    /^\d+\s*-\s*oz\./i,
    /^Grease\s+\d/i,
    /^Make\s+topping/i,
    /^\d+\s+No\.\s+\d/i,  // "1 No. 1 flat can"
    /package.*pudding/i,
    /^The chocolate sauce/i,
    /Pictured on inside/i,
  ];
  
  return ingredientPatterns.some(pattern => pattern.test(text.trim()));
}

/**
 * Clean and polish a recipe description
 */
function cleanDescription(description: string | null, title: string, cuisine: string | null, mealType: string | null): string {
  if (!description || description.trim().length === 0) {
    return generateDescription(title, cuisine, mealType);
  }
  
  let cleaned = description;
  
  // Remove wiki magic words (various underscore patterns)
  cleaned = cleaned.replace(/_{1,2}(TOC|NOTOC|NOEDITSECTION|FORCETOC)_{1,2}/gi, '');
  
  // Remove | category markers at the start
  cleaned = cleaned.replace(/^\s*\|[^|]*(\|[^|]*)*\s*/g, '');
  
  // Remove [Illustration: ...] markers (English and other languages, e.g. Ukrainian "Ілюстрація: без підпису")
  cleaned = cleaned.replace(/\[Illustration:[^\]]*\]/gi, '');
  cleaned = cleaned.replace(/\[Ілюстрація:[^\]]*\]/gi, '');
  cleaned = cleaned.replace(/\[[^\]]*illustration[^\]]*\]/gi, '');
  cleaned = cleaned.replace(/\s*\[[^\]]*:\s*no caption\]\s*/gi, '');
  cleaned = cleaned.replace(/\s*\[[^\]]*:\s*без підпису\]\s*/gi, '');
  
  // Remove [http://...] links and attribution
  cleaned = cleaned.replace(/\[http[^\]]*\]/gi, '');
  cleaned = cleaned.replace(/Originally posted to \w+[^.]*\./gi, '');
  cleaned = cleaned.replace(/\w+ recipes are released under[^.]*\./gi, '');
  cleaned = cleaned.replace(/CC-BY license/gi, '');
  
  // Remove _ markers (italics in wiki format)
  cleaned = cleaned.replace(/_([^_]+)_/g, '$1');
  cleaned = cleaned.replace(/^_|_$/g, '');
  
  // Clean up parenthetical asides that are incomplete
  cleaned = cleaned.replace(/\(Pictured[^)]*\)/gi, '');
  cleaned = cleaned.replace(/\(The exce$/gi, '');
  
  // Remove Yiddish/foreign language pronunciation guides
  cleaned = cleaned.replace(/\([^)]*pronounced[^)]*\)/gi, '');
  cleaned = cleaned.replace(/\(Yiddish:[^)]*\)/gi, '');
  
  // Clean up extra whitespace
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  
  // If it looks like ingredients or instructions, generate a new description
  if (looksLikeIngredients(cleaned)) {
    return generateDescription(title, cuisine, mealType);
  }
  
  // If description is too short or just category info, generate a new one
  if (cleaned.length < 25 || /^(Dessert|Breakfast|Lunch|Dinner|Snack|Sauce|Soup|Salad|Bread|Cake|Cookie|Pie|Pasta|Rice|Meat|Fish|Vegetable|Fruit)s?\.?$/i.test(cleaned)) {
    return generateDescription(title, cuisine, mealType);
  }
  
  // Ensure description ends with proper punctuation
  if (cleaned.length > 0 && !/[.!?]$/.test(cleaned)) {
    cleaned += '.';
  }
  
  // Capitalize first letter
  cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  
  return cleaned;
}

/**
 * Generate a polished description based on recipe metadata
 */
function generateDescription(title: string, cuisine: string | null, mealType: string | null): string {
  const cleanedTitle = title.toLowerCase()
    .replace(/\s+(i{1,3}|iv|v|vi{0,3}|ix|x)$/i, '')
    .replace(/\s+\d+$/, '');
  
  // Detect dish type from title - order matters (more specific first)
  const dishTypes: [RegExp, string][] = [
    [/pancake/i, 'Light and fluffy pancakes'],
    [/waffle/i, 'Crispy golden waffles'],
    [/crepe/i, 'Delicate French crêpes'],
    [/soup/i, 'A warming and comforting soup'],
    [/salad/i, 'A fresh and vibrant salad'],
    [/pie/i, 'A delicious homemade pie'],
    [/tart/i, 'An elegant and delicious tart'],
    [/galette/i, 'A rustic and beautiful galette'],
    [/bread/i, 'Freshly baked bread'],
    [/cookie/i, 'Delicious homemade cookies'],
    [/muffin/i, 'Freshly baked muffins'],
    [/brownie/i, 'Rich and fudgy brownies'],
    [/pudding/i, 'A rich and creamy pudding'],
    [/cream/i, 'A luscious and creamy dessert'],
    [/cake/i, 'A delightful cake'],
    [/sauce/i, 'A flavorful sauce'],
    [/syrup/i, 'A sweet and flavorful syrup'],
    [/stew/i, 'A hearty and satisfying stew'],
    [/casserole/i, 'A comforting baked casserole'],
    [/pasta|penne|spaghetti|linguine|fettuccine/i, 'A satisfying pasta dish'],
    [/rice|risotto|pilaf/i, 'A flavorful rice dish'],
    [/chicken/i, 'Tender and flavorful chicken'],
    [/beef|steak/i, 'Savory and satisfying beef'],
    [/pork|bacon|ham/i, 'Delicious and tender pork'],
    [/fish|salmon|tuna|cod/i, 'Fresh and flavorful fish'],
    [/shrimp|prawn|lobster|crab|oyster/i, 'Fresh seafood prepared to perfection'],
    [/toast/i, 'A classic breakfast favorite'],
    [/omelette|omelet/i, 'A fluffy and flavorful omelette'],
    [/egg/i, 'A classic egg dish'],
    [/sandwich/i, 'A satisfying sandwich'],
    [/burger/i, 'A juicy and flavorful burger'],
    [/roast/i, 'A perfectly roasted dish'],
    [/grill/i, 'Perfectly grilled to perfection'],
    [/fried/i, 'Crispy and golden'],
    [/baked/i, 'Freshly baked'],
  ];
  
  // Find matching dish type
  let baseDescription = 'A delicious homemade recipe';
  for (const [pattern, desc] of dishTypes) {
    if (pattern.test(cleanedTitle)) {
      baseDescription = desc;
      break;
    }
  }
  
  // Add cuisine context
  const cuisineDescriptions: Record<string, string> = {
    'italian': 'with authentic Italian flavors',
    'french': 'with classic French technique',
    'mexican': 'with vibrant Mexican spices',
    'chinese': 'with traditional Chinese flavors',
    'japanese': 'with delicate Japanese flavors',
    'indian': 'with aromatic Indian spices',
    'thai': 'with bold Thai flavors',
    'greek': 'with Mediterranean flair',
    'mediterranean': 'with Mediterranean ingredients',
    'american': 'with classic American comfort',
    'southern': 'with Southern charm',
    'cajun': 'with bold Cajun spices',
    'asian': 'with Asian-inspired flavors',
    'african': 'with rich African flavors',
    'middle eastern': 'with Middle Eastern spices',
    'german': 'with hearty German tradition',
    'british': 'with British culinary heritage',
    'irish': 'with Irish tradition',
    'spanish': 'with Spanish flair',
    'korean': 'with Korean flavors',
    'vietnamese': 'with fresh Vietnamese ingredients',
  };
  
  let cuisineContext = '';
  if (cuisine) {
    const cuisineLower = cuisine.toLowerCase();
    for (const [key, desc] of Object.entries(cuisineDescriptions)) {
      if (cuisineLower.includes(key)) {
        cuisineContext = ' ' + desc;
        break;
      }
    }
  }
  
  // Add meal type context
  let mealContext = '';
  if (mealType) {
    const mealLower = mealType.toLowerCase();
    if (mealLower === 'breakfast') {
      mealContext = ' perfect for starting your day';
    } else if (mealLower === 'lunch') {
      mealContext = ' ideal for a satisfying midday meal';
    } else if (mealLower === 'dinner') {
      mealContext = ' perfect for a memorable dinner';
    } else if (mealLower === 'snack' || mealLower === 'dessert') {
      mealContext = ' to satisfy your cravings';
    }
  }
  
  return `${baseDescription}${cuisineContext}${mealContext}.`;
}

async function cleanRecipesCoreBase() {
  console.log('🧹 Cleaning recipes_core base (title, description)...');
  const { data: rows, error } = await supabase
    .from('recipes_core')
    .select('id, title, description, cuisine, meal_type');
  if (error || !rows?.length) {
    if (error) console.error('Error fetching recipes_core:', error);
    return;
  }
  let updated = 0;
  for (const row of rows) {
    const cleanedTitle = cleanTitle(row.title || '');
    const cleanedDesc = cleanDescription(row.description, cleanedTitle, row.cuisine, row.meal_type);
    if (cleanedTitle === (row.title || '') && cleanedDesc === (row.description ?? '')) continue;
    const { error: updateErr } = await supabase
      .from('recipes_core')
      .update({ title: cleanedTitle, description: cleanedDesc })
      .eq('id', row.id);
    if (!updateErr) updated++;
  }
  console.log(`   recipes_core base: updated ${updated} rows.\n`);
}

async function cleanAllRecipes() {
  console.log('🧹 Starting recipe text cleanup (all languages)...\n');

  await cleanRecipesCoreBase();

  const LANGUAGES = ['en', 'de', 'es', 'fr', 'it', 'lt', 'pl', 'ro', 'ru', 'ua'];
  let totalUpdated = 0;
  let totalSkipped = 0;

  for (const lang of LANGUAGES) {
    const { data: translations, error } = await supabase
      .from('recipes_core_translations')
      .select(`
        id,
        recipe_id,
        title,
        description,
        recipes_core!inner (
          cuisine,
          meal_type
        )
      `)
      .eq('language_code', lang);

    if (error) {
      console.error(`Error fetching ${lang}:`, error);
      continue;
    }

    let updatedCount = 0;
    let skippedCount = 0;

    for (const trans of translations || []) {
      const recipe = (trans as any).recipes_core;
      const originalTitle = trans.title;
      const originalDesc = trans.description;

      const cleanedTitle = cleanTitle(originalTitle);
      const cleanedDesc = cleanDescription(originalDesc, cleanedTitle, recipe?.cuisine, recipe?.meal_type);

      if (cleanedTitle === originalTitle && cleanedDesc === originalDesc) {
        skippedCount++;
        continue;
      }

      const { error: updateError } = await supabase
        .from('recipes_core_translations')
        .update({
          title: cleanedTitle,
          description: cleanedDesc,
        })
        .eq('id', trans.id);

      if (updateError) {
        console.error(`Error updating [${lang}] ${originalTitle}:`, updateError);
        continue;
      }

      updatedCount++;
      if (totalUpdated + updatedCount <= 25) {
        console.log(`[${lang}] ✅ ${originalTitle?.slice(0, 50)}`);
      }
    }

    totalUpdated += updatedCount;
    totalSkipped += skippedCount;
    console.log(`  ${lang}: updated ${updatedCount}, skipped ${skippedCount}`);
  }

  console.log('\n📊 Summary:');
  console.log(`   Updated: ${totalUpdated} translation rows`);
  console.log(`   Skipped: ${totalSkipped} (no changes needed)`);
  console.log('\n✨ Recipe text cleanup complete (all languages)!');
}

// Run the cleanup
cleanAllRecipes().catch(console.error);
