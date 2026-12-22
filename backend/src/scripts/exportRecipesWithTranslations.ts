/**
 * Export all 9536 good recipes with Russian translations
 * Run: npx ts-node src/scripts/exportRecipesWithTranslations.ts
 *
 * The 9536 in that first line is stale — `recipes_core` holds 5,023 rows today.
 * For a count read from the database rather than a comment, and for the
 * machine-readable export, see exportRecipesForBestTrainer.ts.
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

async function exportRecipesWithTranslations() {
  console.log('🚀 Начинаем экспорт всех рецептов с русскими переводами...\n');

  // Step 1: Get all good recipe IDs (not excluded)
  console.log('📥 Загружаем список хороших рецептов...');
  let goodRecipeIds: string[] = [];
  let offset = 0;
  
  while (true) {
    const { data: batch } = await supabase
      .from('recipes_core')
      .select('id')
      .neq('core_exclude', true)
      .range(offset, offset + 999);
    
    if (!batch || batch.length === 0) break;
    goodRecipeIds = goodRecipeIds.concat(batch.map(r => r.id));
    offset += 1000;
    if (batch.length < 1000) break;
  }
  
  console.log(`✅ Найдено ${goodRecipeIds.length} хороших рецептов\n`);

  // Step 2: Get Russian translations
  console.log('📥 Загружаем русские переводы...');
  const translationsMap = new Map<string, any>();
  offset = 0;
  
  while (true) {
    const { data: translations } = await supabase
      .from('recipes_core_translations')
      .select('*')
      .eq('language_code', 'ru')
      .range(offset, offset + 999);
    
    if (!translations || translations.length === 0) break;
    
    for (const t of translations) {
      translationsMap.set(t.recipe_id, t);
    }
    
    offset += 1000;
    console.log(`   Загружено ${translationsMap.size} переводов...`);
    if (translations.length < 1000) break;
  }
  
  console.log(`✅ Загружено ${translationsMap.size} русских переводов\n`);

  // Step 3: Get all recipe data
  console.log('📥 Загружаем данные рецептов...');
  const recipesMap = new Map<string, any>();
  offset = 0;
  
  while (true) {
    const { data: recipes } = await supabase
      .from('recipes_core')
      .select('*')
      .neq('core_exclude', true)
      .range(offset, offset + 999);
    
    if (!recipes || recipes.length === 0) break;
    
    for (const r of recipes) {
      recipesMap.set(r.id, r);
    }
    
    offset += 1000;
    console.log(`   Загружено ${recipesMap.size} рецептов...`);
    if (recipes.length < 1000) break;
  }
  
  console.log(`✅ Загружено ${recipesMap.size} рецептов\n`);

  // Step 4: Format output
  console.log('📝 Форматируем вывод...');
  
  let output = `ПОЛНЫЙ СПИСОК РЕЦЕПТОВ С РУССКИМИ ПЕРЕВОДАМИ\n`;
  output += `Дата экспорта: ${new Date().toLocaleString('ru-RU')}\n`;
  output += `Всего рецептов: ${goodRecipeIds.length}\n`;
  output += `${'='.repeat(100)}\n\n`;

  let processedCount = 0;
  
  for (const recipeId of goodRecipeIds) {
    const recipe = recipesMap.get(recipeId);
    if (!recipe) continue;
    
    const translation = translationsMap.get(recipeId);
    processedCount++;

    output += `${'─'.repeat(100)}\n`;
    output += `РЕЦЕПТ #${processedCount}\n`;
    output += `${'─'.repeat(100)}\n\n`;

    // Use translation if available, otherwise original
    const title = translation?.title || recipe.title;
    const description = translation?.description || recipe.description;
    const ingredients = translation?.ingredients || recipe.ingredients;
    const steps = translation?.steps || recipe.steps;

    output += `📋 ID: ${recipe.id}\n`;
    output += `📌 Название: ${title}\n`;
    output += `📝 Описание: ${description || 'Нет описания'}\n\n`;

    output += `⏱️ Время приготовления:\n`;
    output += `   • Подготовка: ${recipe.prep_time_minutes || 0} мин\n`;
    output += `   • Готовка: ${recipe.cook_time_minutes || 0} мин\n`;
    output += `   • Общее время: ${recipe.total_time_minutes || (recipe.prep_time_minutes || 0) + (recipe.cook_time_minutes || 0)} мин\n\n`;

    output += `👥 Порций: ${recipe.servings || 'Не указано'}\n\n`;

    output += `🍽️ Пищевая ценность (на порцию):\n`;
    output += `   • Калории: ${recipe.calories || 0} ккал\n`;
    output += `   • Белки: ${recipe.protein || 0} г\n`;
    output += `   • Углеводы: ${recipe.carbs || 0} г\n`;
    output += `   • Жиры: ${recipe.fats || 0} г\n\n`;

    output += `🏷️ Тип блюда: ${recipe.meal_type || 'Не указано'}\n`;
    output += `🥗 Тип диеты: ${recipe.diet_type || 'Не указано'}\n`;
    output += `🌍 Кухня: ${recipe.cuisine || 'Не указано'}\n`;
    output += `📊 Сложность: ${recipe.difficulty || 'Не указано'}\n`;
    output += `🔖 Теги: ${recipe.tags?.join(', ') || 'Нет тегов'}\n\n`;

    output += `🥘 ИНГРЕДИЕНТЫ:\n`;
    if (Array.isArray(ingredients)) {
      ingredients.forEach((ing: any, idx: number) => {
        if (typeof ing === 'object' && ing !== null) {
          const name = ing.name || ing.ingredient || '';
          const amount = ing.amount || ing.quantity || '';
          const unit = ing.unit || '';
          output += `   ${idx + 1}. ${name}${amount ? ` - ${amount}` : ''}${unit ? ` ${unit}` : ''}\n`;
        } else if (typeof ing === 'string') {
          output += `   ${idx + 1}. ${ing}\n`;
        }
      });
    } else if (ingredients) {
      output += `   ${JSON.stringify(ingredients)}\n`;
    } else {
      output += `   Ингредиенты не указаны\n`;
    }
    output += '\n';

    output += `📖 ШАГИ ПРИГОТОВЛЕНИЯ:\n`;
    if (Array.isArray(steps)) {
      steps.forEach((step: any, idx: number) => {
        if (typeof step === 'string') {
          output += `   Шаг ${idx + 1}: ${step}\n`;
        } else if (typeof step === 'object' && step !== null) {
          const stepText = step.instruction || step.description || step.text || step.step || JSON.stringify(step);
          output += `   Шаг ${idx + 1}: ${stepText}\n`;
        }
      });
    } else if (steps) {
      output += `   ${JSON.stringify(steps)}\n`;
    } else {
      output += `   Шаги не указаны\n`;
    }
    output += '\n\n';

    if (processedCount % 1000 === 0) {
      console.log(`   Обработано ${processedCount} из ${goodRecipeIds.length} рецептов...`);
    }
  }

  output += `${'='.repeat(100)}\n`;
  output += `КОНЕЦ СПИСКА РЕЦЕПТОВ\n`;
  output += `Всего: ${processedCount} рецептов\n`;
  output += `${'='.repeat(100)}\n`;

  // Save to file
  const outputPath = path.join(__dirname, '../../all_recipes_russian_translated.txt');
  fs.writeFileSync(outputPath, output, 'utf-8');

  console.log(`\n✅ Экспорт завершён!`);
  console.log(`📁 Файл сохранён: ${outputPath}`);
  console.log(`📊 Всего рецептов: ${processedCount}`);
  console.log(`📏 Размер файла: ${(fs.statSync(outputPath).size / 1024 / 1024).toFixed(2)} MB`);
}

exportRecipesWithTranslations().catch(console.error);
