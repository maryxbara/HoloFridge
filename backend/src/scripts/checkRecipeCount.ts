/**
 * Check recipe counts in all tables
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function checkCounts() {
  console.log('🔍 Проверяем количество рецептов в базе данных...\n');

  // Check recipes table
  const { count: recipesCount, error: recipesError } = await supabase
    .from('recipes')
    .select('*', { count: 'exact', head: true });
  
  console.log(`📊 Таблица 'recipes': ${recipesCount ?? 'ошибка'} записей`);
  if (recipesError) console.log('   Ошибка:', recipesError.message);

  // Check recipe_translations table
  const { count: translationsCount, error: translationsError } = await supabase
    .from('recipe_translations')
    .select('*', { count: 'exact', head: true });
  
  console.log(`📊 Таблица 'recipe_translations': ${translationsCount ?? 'ошибка'} записей`);
  if (translationsError) console.log('   Ошибка:', translationsError.message);

  // Check recipe_bookmarks table
  const { count: bookmarksCount, error: bookmarksError } = await supabase
    .from('recipe_bookmarks')
    .select('*', { count: 'exact', head: true });
  
  console.log(`📊 Таблица 'recipe_bookmarks': ${bookmarksCount ?? 'ошибка'} записей`);
  if (bookmarksError) console.log('   Ошибка:', bookmarksError.message);

  // Check recipe_images table
  const { count: imagesCount, error: imagesError } = await supabase
    .from('recipe_images')
    .select('*', { count: 'exact', head: true });
  
  console.log(`📊 Таблица 'recipe_images': ${imagesCount ?? 'ошибка'} записей`);
  if (imagesError) console.log('   Ошибка:', imagesError.message);

  // Try to find any other recipe-related tables
  console.log('\n🔎 Проверяем другие возможные таблицы...');
  
  const possibleTables = [
    'recipe_library',
    'recipes_backup',
    'recipes_archive',
    'public_recipes',
    'generated_recipes',
    'ai_recipes',
    'recipe_cache',
    'recipe_suggestions'
  ];

  for (const table of possibleTables) {
    const { count, error } = await supabase
      .from(table)
      .select('*', { count: 'exact', head: true });
    
    if (!error && count !== null) {
      console.log(`📊 Таблица '${table}': ${count} записей`);
    }
  }

  // Get sample of recent recipes to see date range
  console.log('\n📅 Диапазон дат рецептов:');
  const { data: oldest } = await supabase
    .from('recipes')
    .select('created_at')
    .order('created_at', { ascending: true })
    .limit(1)
    .single();
  
  const { data: newest } = await supabase
    .from('recipes')
    .select('created_at')
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  if (oldest) console.log(`   Самый старый: ${new Date(oldest.created_at).toLocaleString('ru-RU')}`);
  if (newest) console.log(`   Самый новый: ${new Date(newest.created_at).toLocaleString('ru-RU')}`);
}

checkCounts().catch(console.error);
