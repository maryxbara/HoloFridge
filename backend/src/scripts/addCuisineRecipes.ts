/**
 * Add underrepresented cuisine recipes to core
 * 
 * This script adds valid recipes from specific cuisines to reach 100 per cuisine
 */

import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';
import { env } from '../config/env.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Target cuisines and their minimum count
const CUISINE_TARGETS: Record<string, number> = {
  mexican: 100,
  german: 100,
  mediterranean: 100,
  japanese: 100,
  thai: 100,
  korean: 100,
};

interface RecipeToAdd {
  id: string;
  canonical_hash: string;
  quality_score: number;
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
  cuisine: string;
  meal_type: string;
  diet_type: string;
  difficulty: string;
  tags: string[];
  allergens: string[];
  source_name: string;
  license_id: string;
  attribution_text: string;
  source_url: string;
  is_vegan: boolean;
  is_vegetarian: boolean;
  is_gluten_free: boolean;
  is_sugar_free: boolean;
}

async function getValidRecipesForCuisine(cuisine: string, limit: number): Promise<RecipeToAdd[]> {
  // Get all valid recipes for this cuisine that are not yet in core
  const allRecipes: RecipeToAdd[] = [];
  let offset = 0;
  const pageSize = 1000;
  
  // Get existing core canonical hashes for this cuisine
  const { data: coreHashes } = await supabase
    .from('recipes_core')
    .select('canonical_hash')
    .eq('cuisine', cuisine);
  
  const existingHashes = new Set((coreHashes || []).map(r => r.canonical_hash));
  
  while (allRecipes.length < limit) {
    const { data, error } = await supabase
      .from('recipe_quality')
      .select(`
        quality_score,
        recipes_raw!recipe_quality_recipe_id_fkey (
          id,
          canonical_hash,
          title,
          description,
          prep_time_minutes,
          cook_time_minutes,
          total_time_minutes,
          servings,
          calories,
          protein,
          carbs,
          fats,
          ingredients,
          steps,
          cuisine,
          meal_type,
          diet_type,
          difficulty,
          tags,
          allergens,
          source_name,
          license_id,
          attribution_text,
          source_url,
          is_vegan,
          is_vegetarian,
          is_gluten_free,
          is_sugar_free
        )
      `)
      .eq('is_valid', true)
      .gte('quality_score', 30)
      .order('quality_score', { ascending: false })
      .range(offset, offset + pageSize - 1);
    
    if (error || !data || data.length === 0) break;
    
    for (const row of data) {
      const raw = row.recipes_raw as any;
      if (!raw || raw.cuisine !== cuisine) continue;
      if (existingHashes.has(raw.canonical_hash)) continue;
      
      allRecipes.push({
        id: raw.id,
        canonical_hash: raw.canonical_hash,
        quality_score: row.quality_score,
        title: raw.title,
        description: raw.description,
        prep_time_minutes: raw.prep_time_minutes || 15,
        cook_time_minutes: raw.cook_time_minutes || 30,
        total_time_minutes: raw.total_time_minutes || 45,
        servings: raw.servings || 4,
        calories: raw.calories || 300,
        protein: raw.protein || 20,
        carbs: raw.carbs || 30,
        fats: raw.fats || 15,
        ingredients: raw.ingredients || [],
        steps: raw.steps || [],
        cuisine: raw.cuisine,
        meal_type: raw.meal_type || 'dinner',
        diet_type: raw.diet_type || 'regular',
        difficulty: raw.difficulty || 'medium',
        tags: raw.tags || [],
        allergens: raw.allergens || [],
        source_name: raw.source_name,
        license_id: raw.license_id,
        attribution_text: raw.attribution_text,
        source_url: raw.source_url,
        is_vegan: raw.is_vegan || false,
        is_vegetarian: raw.is_vegetarian || false,
        is_gluten_free: raw.is_gluten_free || false,
        is_sugar_free: raw.is_sugar_free || false,
      });
      
      if (allRecipes.length >= limit) break;
    }
    
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  
  return allRecipes;
}

async function addRecipeToCore(recipe: RecipeToAdd): Promise<boolean> {
  const selectionVersion = Math.floor(Date.now() / 1000);
  
  const { error } = await supabase
    .from('recipes_core')
    .upsert({
      canonical_hash: recipe.canonical_hash,
      raw_recipe_id: recipe.id,
      title: recipe.title,
      description: recipe.description,
      prep_time_minutes: recipe.prep_time_minutes,
      cook_time_minutes: recipe.cook_time_minutes,
      total_time_minutes: recipe.total_time_minutes,
      servings: recipe.servings,
      calories: recipe.calories,
      protein: recipe.protein,
      carbs: recipe.carbs,
      fats: recipe.fats,
      ingredients: recipe.ingredients,
      steps: recipe.steps,
      cuisine: recipe.cuisine,
      meal_type: recipe.meal_type,
      diet_type: recipe.diet_type,
      difficulty: recipe.difficulty,
      tags: recipe.tags,
      allergens: recipe.allergens,
      source_name: recipe.source_name,
      license_id: recipe.license_id,
      attribution_text: recipe.attribution_text,
      source_url: recipe.source_url,
      quality_score: recipe.quality_score,
      is_vegan: recipe.is_vegan,
      is_vegetarian: recipe.is_vegetarian,
      is_gluten_free: recipe.is_gluten_free,
      is_sugar_free: recipe.is_sugar_free,
      title_fingerprint: recipe.title.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 50),
      ingredients_fingerprint: '',
      normalized_title: recipe.title.toLowerCase(),
      tier: 'core',
      selection_version: selectionVersion,
      selected_at: new Date().toISOString(),
      image_status: 'pending',
    }, {
      onConflict: 'canonical_hash',
    });
  
  if (error) {
    console.error(`[ERROR] Failed to add ${recipe.title}:`, error.message);
    return false;
  }
  
  return true;
}

async function addCuisineRecipes(): Promise<void> {
  console.log('=== ADDING UNDERREPRESENTED CUISINE RECIPES ===\n');
  
  for (const [cuisine, target] of Object.entries(CUISINE_TARGETS)) {
    // Get current count
    const { count: currentCount } = await supabase
      .from('recipes_core')
      .select('*', { count: 'exact', head: true })
      .eq('cuisine', cuisine);
    
    const gap = target - (currentCount || 0);
    
    if (gap <= 0) {
      console.log(`[${cuisine.toUpperCase()}] Already at target (${currentCount}/${target})`);
      continue;
    }
    
    console.log(`[${cuisine.toUpperCase()}] Need ${gap} more recipes (current: ${currentCount})`);
    
    // Get valid recipes not yet in core
    const recipesToAdd = await getValidRecipesForCuisine(cuisine, gap);
    
    if (recipesToAdd.length === 0) {
      console.log(`[${cuisine.toUpperCase()}] No more valid recipes available`);
      continue;
    }
    
    console.log(`[${cuisine.toUpperCase()}] Found ${recipesToAdd.length} recipes to add`);
    
    let added = 0;
    for (const recipe of recipesToAdd) {
      const success = await addRecipeToCore(recipe);
      if (success) {
        added++;
        console.log(`[${cuisine.toUpperCase()}] Added: ${recipe.title} (${added}/${recipesToAdd.length})`);
      }
    }
    
    console.log(`[${cuisine.toUpperCase()}] Complete: ${added} added\n`);
  }
  
  // Print final counts
  console.log('=== FINAL CUISINE COUNTS ===');
  for (const cuisine of Object.keys(CUISINE_TARGETS)) {
    const { count } = await supabase
      .from('recipes_core')
      .select('*', { count: 'exact', head: true })
      .eq('cuisine', cuisine);
    
    console.log(`${cuisine}: ${count}/100`);
  }
}

// CLI entry point
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  addCuisineRecipes()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Failed:', error);
      process.exit(1);
    });
}
