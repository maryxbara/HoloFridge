/**
 * Check all recipe-related tables
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function checkAllTables() {
  console.log('🔍 Проверяем ВСЕ таблицы с рецептами...\n');

  const tables = [
    'recipes',
    'recipes_core',
    'raw_recipes',
    'recipe_translations',
    'recipe_bookmarks',
    'recipe_images',
    'recipe_image_cache',
    'recipe_suggestions',
    'recipe_suggestion_sessions',
    'canonical_recipes',
    'recipe_raw',
    'recipes_raw',
    'ingested_recipes',
  ];

  for (const table of tables) {
    const { count, error } = await supabase
      .from(table)
      .select('*', { count: 'exact', head: true });
    
    if (!error && count !== null) {
      console.log(`✅ Таблица '${table}': ${count} записей`);
    } else if (error) {
      // Table doesn't exist or access denied
      if (!error.message.includes('does not exist')) {
        console.log(`❌ Таблица '${table}': ${error.message}`);
      }
    }
  }

  // Check recipes_core specifically
  console.log('\n📊 Детали таблицы recipes_core:');
  const { data: coreRecipes, error: coreError } = await supabase
    .from('recipes_core')
    .select('id, title')
    .limit(5);
  
  if (coreRecipes) {
    console.log(`   Примеры: ${coreRecipes.map(r => r.title).join(', ')}`);
  } else if (coreError) {
    console.log(`   Ошибка: ${coreError.message}`);
  }

  // Check raw_recipes specifically
  console.log('\n📊 Детали таблицы raw_recipes:');
  const { data: rawRecipes, error: rawError } = await supabase
    .from('raw_recipes')
    .select('id, title')
    .limit(5);
  
  if (rawRecipes) {
    console.log(`   Примеры: ${rawRecipes.map(r => r.title).join(', ')}`);
  } else if (rawError) {
    console.log(`   Ошибка: ${rawError.message}`);
  }
}

checkAllTables().catch(console.error);
