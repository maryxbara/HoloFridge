/**
 * Populate English Translations
 * Copies recipe content from recipes_core to recipes_core_translations for English
 * This is the base content that will be translated to other languages
 * 
 * Usage:
 *   npx tsx src/scripts/populateEnglishTranslations.ts
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

async function populateEnglishTranslations(): Promise<void> {
  console.log('=== POPULATING ENGLISH TRANSLATIONS ===\n');

  // Get total count
  const { count: totalCount } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });

  console.log(`Total recipes in core: ${totalCount}`);

  // Get existing English translations count
  const { count: existingCount } = await supabase
    .from('recipes_core_translations')
    .select('id', { count: 'exact', head: true })
    .eq('language_code', 'en');

  console.log(`Existing English translations: ${existingCount}`);

  const batchSize = 100;
  let offset = 0;
  let inserted = 0;
  let skipped = 0;
  let errors = 0;

  while (true) {
    // Fetch batch of recipes
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title, description, ingredients, steps, tags')
      .range(offset, offset + batchSize - 1)
      .order('id');

    if (error) {
      console.error('Error fetching recipes:', error);
      break;
    }

    if (!recipes || recipes.length === 0) {
      break;
    }

    // Check which already have English translations
    const { data: existing } = await supabase
      .from('recipes_core_translations')
      .select('recipe_id')
      .eq('language_code', 'en')
      .in('recipe_id', recipes.map(r => r.id));

    const existingIds = new Set((existing || []).map(e => e.recipe_id));

    // Prepare translations for recipes that don't have them
    const toInsert = recipes
      .filter(r => !existingIds.has(r.id))
      .map(recipe => ({
        recipe_id: recipe.id,
        language_code: 'en',
        title: recipe.title,
        description: recipe.description || '',
        ingredients: recipe.ingredients || [],
        steps: recipe.steps || [],
        tags: recipe.tags || [],
      }));

    skipped += existingIds.size;

    if (toInsert.length > 0) {
      const { error: insertError } = await supabase
        .from('recipes_core_translations')
        .insert(toInsert);

      if (insertError) {
        console.error(`Error inserting batch at offset ${offset}:`, insertError.message);
        errors += toInsert.length;
      } else {
        inserted += toInsert.length;
      }
    }

    offset += batchSize;

    // Progress update
    const progress = Math.min(100, Math.round((offset / (totalCount || 1)) * 100));
    process.stdout.write(`\rProgress: ${progress}% | Inserted: ${inserted} | Skipped: ${skipped} | Errors: ${errors}`);
  }

  console.log('\n\n=== COMPLETE ===');
  console.log(`Inserted: ${inserted}`);
  console.log(`Skipped (already existed): ${skipped}`);
  console.log(`Errors: ${errors}`);

  // Verify final count
  const { count: finalCount } = await supabase
    .from('recipes_core_translations')
    .select('id', { count: 'exact', head: true })
    .eq('language_code', 'en');

  console.log(`\nFinal English translations: ${finalCount}`);
}

populateEnglishTranslations().catch(console.error);
