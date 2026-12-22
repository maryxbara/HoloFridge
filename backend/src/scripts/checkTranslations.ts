/**
 * Check translations and recipe counts
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function check() {
  console.log('🔍 Проверяем все таблицы с рецептами...\n');

  // Check main tables
  const tables = ['recipes', 'recipes_core', 'recipe_translations', 'recipes_raw'];
  
  for (const table of tables) {
    const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true });
    if (!error && count !== null) {
      console.log(`✅ ${table}: ${count} записей`);
    } else if (error) {
      console.log(`❌ ${table}: ${error.message}`);
    }
  }

  // Check recipe_translations by language
  console.log('\n📊 Переводы по языкам:');
  const languages = ['ru', 'en', 'ua', 'de', 'fr', 'es', 'it', 'pl', 'lt', 'ro'];
  
  for (const lang of languages) {
    const { count } = await supabase
      .from('recipe_translations')
      .select('*', { count: 'exact', head: true })
      .eq('language', lang);
    
    if (count !== null && count > 0) {
      console.log(`   ${lang}: ${count} переводов`);
    }
  }

  // Check if recipes_core has translations embedded
  console.log('\n📊 Проверяем структуру recipes_core:');
  const { data: sample } = await supabase
    .from('recipes_core')
    .select('*')
    .limit(1)
    .single();
  
  if (sample) {
    console.log('   Поля:', Object.keys(sample).join(', '));
    
    // Check for translation fields
    if (sample.title_ru || sample.translations) {
      console.log('   ✅ Найдены поля с переводами!');
    }
  }

  // Get sample recipe to see structure
  console.log('\n📋 Пример рецепта:');
  const { data: sampleRecipe } = await supabase
    .from('recipes_core')
    .select('id, title, description')
    .limit(3);
  
  if (sampleRecipe) {
    sampleRecipe.forEach((r, i) => {
      console.log(`   ${i + 1}. ${r.title}`);
    });
  }
}

check().catch(console.error);
