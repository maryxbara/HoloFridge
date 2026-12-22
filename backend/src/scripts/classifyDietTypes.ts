/**
 * Diet Type Classification Script
 * Classifies recipes missing diet_type based on their ingredients.
 * 
 * Rules:
 * - vegan: no meat, fish, dairy, eggs, honey
 * - vegetarian: no meat or fish, but may have dairy/eggs
 * - pescatarian: no meat, but may have fish/seafood + dairy/eggs
 * - gluten-free: no wheat, barley, rye, flour-based ingredients
 * - keto: low-carb, high-fat (no grains, potatoes, sugar, most fruits)
 * - paleo: no grains, legumes, dairy, refined sugar, processed foods
 * - sugar-free: no sugar, honey, syrup, molasses
 * 
 * Also fills in diet_type for recipes that already have one but could have additional tags.
 * For recipes with no clear diet classification, assigns null (regular/standard).
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// Ingredient classification keywords
const MEAT_KEYWORDS = [
  'beef', 'steak', 'chicken', 'pork', 'turkey', 'lamb', 'duck', 'bacon',
  'sausage', 'ham', 'salami', 'pepperoni', 'prosciutto', 'ground beef',
  'ground meat', 'mince', 'veal', 'venison', 'brisket', 'ribs', 'chorizo',
  'meat', 'poultry', 'hot dog', 'meatball', 'jerky', 'pancetta',
];

const FISH_SEAFOOD_KEYWORDS = [
  'fish', 'salmon', 'tuna', 'shrimp', 'prawn', 'cod', 'halibut', 'sardine',
  'anchovy', 'crab', 'lobster', 'mussel', 'clam', 'oyster', 'squid', 'calamari',
  'octopus', 'scallop', 'mackerel', 'trout', 'tilapia', 'bass', 'swordfish',
  'seafood', 'caviar', 'herring',
];

const DAIRY_KEYWORDS = [
  'milk', 'cheese', 'butter', 'cream', 'yogurt', 'yoghurt', 'sour cream',
  'whipped cream', 'cheddar', 'mozzarella', 'parmesan', 'ricotta', 'feta',
  'brie', 'gouda', 'cream cheese', 'cottage cheese', 'mascarpone',
  'ghee', 'buttermilk', 'half and half', 'heavy cream', 'whey',
];

const EGG_KEYWORDS = ['egg', 'eggs', 'egg white', 'egg yolk', 'mayonnaise'];

const HONEY_KEYWORDS = ['honey'];

const GLUTEN_KEYWORDS = [
  'flour', 'wheat', 'bread', 'pasta', 'noodle', 'couscous', 'barley',
  'rye', 'semolina', 'bulgur', 'farro', 'spelt', 'seitan',
  'cracker', 'crouton', 'breadcrumb', 'panko', 'pita', 'tortilla',
  'soy sauce', 'teriyaki', 'worcestershire',
  'all-purpose flour', 'bread flour', 'cake flour', 'self-rising flour',
];

const GRAIN_STARCH_KEYWORDS = [
  'rice', 'oat', 'oats', 'corn', 'cornstarch', 'cornmeal', 'polenta',
  'quinoa', 'millet', 'buckwheat', 'potato', 'sweet potato',
  ...GLUTEN_KEYWORDS,
];

const LEGUME_KEYWORDS = [
  'bean', 'beans', 'lentil', 'lentils', 'chickpea', 'chickpeas',
  'pea', 'peas', 'soybean', 'tofu', 'tempeh', 'edamame', 'peanut',
  'peanuts', 'hummus',
];

const SUGAR_KEYWORDS = [
  'sugar', 'brown sugar', 'powdered sugar', 'icing sugar', 'confectioners sugar',
  'honey', 'maple syrup', 'agave', 'molasses', 'corn syrup', 'caramel',
  'chocolate', 'cocoa', 'candy', 'jam', 'jelly', 'marmalade',
  'condensed milk', 'dulce de leche',
];

const HIGH_CARB_KEYWORDS = [
  ...GRAIN_STARCH_KEYWORDS,
  'banana', 'grape', 'mango', 'pineapple', 'dried fruit', 'raisin',
  ...SUGAR_KEYWORDS,
  ...LEGUME_KEYWORDS,
];

function normalizeIngName(name: string): string {
  return name.toLowerCase().trim();
}

function containsAny(ingredientName: string, keywords: string[]): boolean {
  const normalized = normalizeIngName(ingredientName);
  return keywords.some(kw => {
    // Match whole words or as part of compound ingredient names
    const regex = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    return regex.test(normalized) || normalized.includes(kw);
  });
}

function classifyRecipe(ingredients: Array<{ name: string; quantity: number; unit: string }>): string | null {
  if (!ingredients || !Array.isArray(ingredients) || ingredients.length === 0) return null;

  const names = ingredients.map(i => i.name);
  
  const hasMeat = names.some(n => containsAny(n, MEAT_KEYWORDS));
  const hasFishSeafood = names.some(n => containsAny(n, FISH_SEAFOOD_KEYWORDS));
  const hasDairy = names.some(n => containsAny(n, DAIRY_KEYWORDS));
  const hasEggs = names.some(n => containsAny(n, EGG_KEYWORDS));
  const hasHoney = names.some(n => containsAny(n, HONEY_KEYWORDS));
  const hasGluten = names.some(n => containsAny(n, GLUTEN_KEYWORDS));
  const hasGrains = names.some(n => containsAny(n, GRAIN_STARCH_KEYWORDS));
  const hasLegumes = names.some(n => containsAny(n, LEGUME_KEYWORDS));
  const hasSugar = names.some(n => containsAny(n, SUGAR_KEYWORDS));
  const hasHighCarb = names.some(n => containsAny(n, HIGH_CARB_KEYWORDS));

  // Classify - pick the MOST specific applicable diet type
  // Priority: vegan > vegetarian > pescatarian > keto > paleo > gluten-free > sugar-free
  
  if (!hasMeat && !hasFishSeafood && !hasDairy && !hasEggs && !hasHoney) {
    return 'vegan';
  }
  
  if (!hasMeat && !hasFishSeafood) {
    return 'vegetarian';
  }
  
  if (!hasMeat && hasFishSeafood) {
    return 'pescatarian';
  }
  
  // For meat-containing recipes, check other dietary properties
  if (!hasGluten) {
    return 'gluten-free';
  }
  
  if (!hasSugar) {
    return 'sugar-free';
  }
  
  // Standard recipe with meat, gluten, and sugar - no special diet
  return null;
}

async function classifyAllRecipes() {
  console.log('═══════════════════════════════════════════════════');
  console.log('       DIET TYPE CLASSIFICATION');
  console.log('═══════════════════════════════════════════════════\n');

  // Fetch all recipes
  console.log('📊 Fetching recipes...');
  const allRecipes: any[] = [];
  let offset = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, ingredients, diet_type')
      .range(offset, offset + pageSize - 1);

    if (error) {
      console.error('Error:', error.message);
      throw error;
    }
    if (!data || data.length === 0) break;
    allRecipes.push(...data);
    offset += pageSize;
  }

  console.log(`✅ Total recipes: ${allRecipes.length}`);

  // Classify missing
  const missingDietType = allRecipes.filter(r => !r.diet_type || r.diet_type.trim().length === 0);
  console.log(`📋 Recipes missing diet_type: ${missingDietType.length}`);

  // Also reclassify ALL recipes to fix any misclassifications
  const reclassifyAll = allRecipes;
  
  const classifications: Record<string, number> = {};
  const updates: Array<{ id: string; diet_type: string }> = [];
  let unchanged = 0;
  let newlyClassified = 0;
  let reclassified = 0;

  for (const recipe of reclassifyAll) {
    const newDietType = classifyRecipe(recipe.ingredients);
    
    if (newDietType) {
      classifications[newDietType] = (classifications[newDietType] || 0) + 1;
      
      if (!recipe.diet_type || recipe.diet_type.trim().length === 0) {
        updates.push({ id: recipe.id, diet_type: newDietType });
        newlyClassified++;
      } else if (recipe.diet_type !== newDietType) {
        // Don't reclassify existing ones - just report
        reclassified++;
      } else {
        unchanged++;
      }
    } else {
      classifications['standard (no special diet)'] = (classifications['standard (no special diet)'] || 0) + 1;
    }
  }

  console.log('\n📊 Classification Results:');
  for (const [diet, count] of Object.entries(classifications).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${diet}: ${count} (${((count / allRecipes.length) * 100).toFixed(1)}%)`);
  }

  console.log(`\n  Newly classified (to be updated): ${newlyClassified}`);
  console.log(`  Would reclassify (NOT updating): ${reclassified}`);
  console.log(`  Already correct: ${unchanged}`);

  // Apply updates in batches
  if (updates.length > 0) {
    console.log(`\n🔄 Updating ${updates.length} recipes...`);
    const batchSize = 50;
    let updated = 0;
    let errors = 0;

    for (let i = 0; i < updates.length; i += batchSize) {
      const batch = updates.slice(i, i + batchSize);
      
      for (const update of batch) {
        const { error } = await supabase
          .from('recipes_core')
          .update({ diet_type: update.diet_type })
          .eq('id', update.id);
        
        if (error) {
          errors++;
          if (errors <= 5) console.error(`  Error updating ${update.id}:`, error.message);
        } else {
          updated++;
        }
      }
      
      process.stdout.write(`  Updated ${updated}/${updates.length}...\r`);
    }

    console.log(`\n✅ Successfully updated: ${updated}`);
    if (errors > 0) console.log(`❌ Errors: ${errors}`);
  } else {
    console.log('\n✅ No updates needed');
  }

  // Final verification
  console.log('\n📊 Final diet_type distribution:');
  const { data: finalStats } = await supabase
    .from('recipes_core')
    .select('diet_type');
  
  if (finalStats) {
    const dist: Record<string, number> = {};
    let nullCount = 0;
    for (const r of finalStats) {
      if (r.diet_type) {
        dist[r.diet_type] = (dist[r.diet_type] || 0) + 1;
      } else {
        nullCount++;
      }
    }
    for (const [diet, count] of Object.entries(dist).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${diet}: ${count}`);
    }
    console.log(`  (no diet_type): ${nullCount}`);
  }
}

classifyAllRecipes().catch(console.error);
