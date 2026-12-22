/**
 * Export all recipes from recipes_core table to a text file in English
 * Run: npx ts-node src/scripts/exportRecipesEnglish.ts
 */

import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

interface RecipeCore {
  id: string;
  title: string;
  description: string;
  prep_time_minutes: number;
  cook_time_minutes: number;
  total_time_minutes: number;
  servings: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  ingredients: any;
  steps: any;
  tags: string[];
  meal_type: string;
  diet_type: string;
  cuisine: string;
  difficulty: string;
  source: string;
  created_at: string;
  core_exclude: boolean;
}

async function exportRecipesEnglish() {
  console.log('Starting export of all recipes in English...\n');

  const PAGE_SIZE = 1000;
  let allRecipes: RecipeCore[] = [];
  let page = 0;
  let hasMore = true;

  // Fetch all non-excluded recipes in batches
  while (hasMore) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    console.log(`Loading recipes ${from + 1} - ${to + 1}...`);

    const { data, error } = await supabase
      .from('recipes_core')
      .select('*')
      .neq('core_exclude', true)
      .order('created_at', { ascending: true })
      .range(from, to);

    if (error) {
      console.error('Error loading recipes:', error);
      throw error;
    }

    if (data && data.length > 0) {
      allRecipes = allRecipes.concat(data);
      console.log(`Loaded ${data.length} recipes (total: ${allRecipes.length})`);
      
      if (data.length < PAGE_SIZE) {
        hasMore = false;
      } else {
        page++;
      }
    } else {
      hasMore = false;
    }
  }

  console.log(`\nTotal recipes loaded: ${allRecipes.length}\n`);

  // Format recipes as English text
  let output = `=============================================================================\n`;
  output += `COMPLETE RECIPE DATABASE EXPORT (ENGLISH)\n`;
  output += `=============================================================================\n`;
  output += `Export Date: ${new Date().toISOString()}\n`;
  output += `Total Recipes: ${allRecipes.length}\n`;
  output += `=============================================================================\n\n`;

  for (let i = 0; i < allRecipes.length; i++) {
    const recipe = allRecipes[i];
    const recipeNumber = i + 1;

    output += `-----------------------------------------------------------------------------\n`;
    output += `RECIPE #${recipeNumber}\n`;
    output += `-----------------------------------------------------------------------------\n\n`;

    output += `TITLE: ${recipe.title}\n\n`;
    
    if (recipe.description) {
      output += `DESCRIPTION: ${recipe.description}\n\n`;
    }

    // Time information
    const prepTime = recipe.prep_time_minutes || 0;
    const cookTime = recipe.cook_time_minutes || 0;
    const totalTime = recipe.total_time_minutes || (prepTime + cookTime);
    
    output += `TIME:\n`;
    output += `  - Prep Time: ${prepTime} minutes\n`;
    output += `  - Cook Time: ${cookTime} minutes\n`;
    output += `  - Total Time: ${totalTime} minutes\n\n`;

    output += `SERVINGS: ${recipe.servings || 'Not specified'}\n\n`;

    // Nutrition
    output += `NUTRITION (per serving):\n`;
    output += `  - Calories: ${recipe.calories || 0} kcal\n`;
    output += `  - Protein: ${recipe.protein || 0}g\n`;
    output += `  - Carbohydrates: ${recipe.carbs || 0}g\n`;
    output += `  - Fat: ${recipe.fats || 0}g\n\n`;

    // Categories
    if (recipe.meal_type) output += `MEAL TYPE: ${recipe.meal_type}\n`;
    if (recipe.diet_type) output += `DIET TYPE: ${recipe.diet_type}\n`;
    if (recipe.cuisine) output += `CUISINE: ${recipe.cuisine}\n`;
    if (recipe.difficulty) output += `DIFFICULTY: ${recipe.difficulty}\n`;
    if (recipe.tags && recipe.tags.length > 0) output += `TAGS: ${recipe.tags.join(', ')}\n`;
    output += '\n';

    // Ingredients
    output += `INGREDIENTS:\n`;
    if (Array.isArray(recipe.ingredients)) {
      recipe.ingredients.forEach((ing: any, idx: number) => {
        if (typeof ing === 'object' && ing !== null) {
          const name = ing.name || ing.ingredient || '';
          const amount = ing.amount || ing.quantity || '';
          const unit = ing.unit || '';
          
          let ingredientLine = `  ${idx + 1}. ${name}`;
          if (amount) ingredientLine += ` - ${amount}`;
          if (unit) ingredientLine += ` ${unit}`;
          output += ingredientLine + '\n';
        } else if (typeof ing === 'string') {
          output += `  ${idx + 1}. ${ing}\n`;
        }
      });
    } else if (recipe.ingredients) {
      output += `  ${JSON.stringify(recipe.ingredients, null, 2)}\n`;
    } else {
      output += `  No ingredients listed\n`;
    }
    output += '\n';

    // Steps
    output += `INSTRUCTIONS:\n`;
    if (Array.isArray(recipe.steps)) {
      recipe.steps.forEach((step: any, idx: number) => {
        let stepText = '';
        if (typeof step === 'string') {
          stepText = step;
        } else if (typeof step === 'object' && step !== null) {
          stepText = step.instruction || step.description || step.text || step.step || JSON.stringify(step);
        }
        output += `  Step ${idx + 1}: ${stepText}\n`;
      });
    } else if (recipe.steps) {
      output += `  ${JSON.stringify(recipe.steps, null, 2)}\n`;
    } else {
      output += `  No instructions listed\n`;
    }
    output += '\n\n';

    // Progress indicator every 1000 recipes
    if (recipeNumber % 1000 === 0) {
      console.log(`Processed ${recipeNumber} of ${allRecipes.length} recipes...`);
    }
  }

  output += `=============================================================================\n`;
  output += `END OF RECIPE LIST\n`;
  output += `Total: ${allRecipes.length} recipes\n`;
  output += `=============================================================================\n`;

  // Save to file
  const outputPath = path.join(__dirname, '../../all_recipes_english_full.txt');
  fs.writeFileSync(outputPath, output, 'utf-8');

  console.log(`\nExport complete!`);
  console.log(`File saved: ${outputPath}`);
  console.log(`Total recipes: ${allRecipes.length}`);
  console.log(`File size: ${(fs.statSync(outputPath).size / 1024 / 1024).toFixed(2)} MB`);
}

exportRecipesEnglish().catch(console.error);
