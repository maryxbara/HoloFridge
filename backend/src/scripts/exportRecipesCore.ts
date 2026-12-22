/**
 * Export all recipes from recipes_core table to a text file in Russian
 * Run: npx ts-node src/scripts/exportRecipesCore.ts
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
  prep_time: number;
  cook_time: number;
  total_time: number;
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
}

async function exportRecipesCore() {
  console.log('🚀 Начинаем экспорт всех рецептов из recipes_core...\n');

  const PAGE_SIZE = 1000;
  let allRecipes: RecipeCore[] = [];
  let page = 0;
  let hasMore = true;

  // Fetch all recipes in batches
  while (hasMore) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    console.log(`📥 Загружаем рецепты ${from + 1} - ${to + 1}...`);

    const { data, error } = await supabase
      .from('recipes_core')
      .select('*')
      .order('created_at', { ascending: true })
      .range(from, to);

    if (error) {
      console.error('❌ Ошибка при загрузке рецептов:', error);
      throw error;
    }

    if (data && data.length > 0) {
      allRecipes = allRecipes.concat(data);
      console.log(`✅ Загружено ${data.length} рецептов (всего: ${allRecipes.length})`);
      
      if (data.length < PAGE_SIZE) {
        hasMore = false;
      } else {
        page++;
      }
    } else {
      hasMore = false;
    }
  }

  console.log(`\n📊 Всего загружено рецептов: ${allRecipes.length}\n`);

  // Format recipes as Russian text
  let output = `ПОЛНЫЙ СПИСОК РЕЦЕПТОВ ИЗ БАЗЫ ДАННЫХ (recipes_core)\n`;
  output += `Дата экспорта: ${new Date().toLocaleString('ru-RU')}\n`;
  output += `Всего рецептов: ${allRecipes.length}\n`;
  output += `${'='.repeat(100)}\n\n`;

  for (let i = 0; i < allRecipes.length; i++) {
    const recipe = allRecipes[i];
    const recipeNumber = i + 1;

    output += `${'─'.repeat(100)}\n`;
    output += `РЕЦЕПТ #${recipeNumber}\n`;
    output += `${'─'.repeat(100)}\n\n`;

    output += `📋 ID: ${recipe.id}\n`;
    output += `📌 Название: ${recipe.title}\n`;
    output += `📝 Описание: ${recipe.description || 'Нет описания'}\n\n`;

    output += `⏱️ Время приготовления:\n`;
    output += `   • Подготовка: ${recipe.prep_time || 0} мин\n`;
    output += `   • Готовка: ${recipe.cook_time || 0} мин\n`;
    output += `   • Общее время: ${recipe.total_time || (recipe.prep_time || 0) + (recipe.cook_time || 0)} мин\n\n`;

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
    output += `📖 Источник: ${recipe.source || 'Не указано'}\n`;
    output += `🔖 Теги: ${recipe.tags?.join(', ') || 'Нет тегов'}\n\n`;

    output += `🥘 ИНГРЕДИЕНТЫ:\n`;
    if (Array.isArray(recipe.ingredients)) {
      recipe.ingredients.forEach((ing: any, idx: number) => {
        if (typeof ing === 'object' && ing !== null) {
          const name = ing.name || ing.ingredient || '';
          const amount = ing.amount || ing.quantity || '';
          const unit = ing.unit || '';
          output += `   ${idx + 1}. ${name}${amount ? ` - ${amount}` : ''}${unit ? ` ${unit}` : ''}\n`;
        } else if (typeof ing === 'string') {
          output += `   ${idx + 1}. ${ing}\n`;
        }
      });
    } else if (recipe.ingredients) {
      output += `   ${JSON.stringify(recipe.ingredients, null, 2)}\n`;
    } else {
      output += `   Ингредиенты не указаны\n`;
    }
    output += '\n';

    output += `📖 ШАГИ ПРИГОТОВЛЕНИЯ:\n`;
    if (Array.isArray(recipe.steps)) {
      recipe.steps.forEach((step: any, idx: number) => {
        if (typeof step === 'string') {
          output += `   Шаг ${idx + 1}: ${step}\n`;
        } else if (typeof step === 'object' && step !== null) {
          const stepText = step.instruction || step.description || step.text || step.step || JSON.stringify(step);
          output += `   Шаг ${idx + 1}: ${stepText}\n`;
        }
      });
    } else if (recipe.steps) {
      output += `   ${JSON.stringify(recipe.steps, null, 2)}\n`;
    } else {
      output += `   Шаги не указаны\n`;
    }
    output += '\n';

    output += `📅 Создано: ${recipe.created_at ? new Date(recipe.created_at).toLocaleString('ru-RU') : 'Не указано'}\n`;
    output += '\n\n';

    // Progress indicator every 1000 recipes
    if (recipeNumber % 1000 === 0) {
      console.log(`📝 Обработано ${recipeNumber} из ${allRecipes.length} рецептов...`);
    }
  }

  output += `${'='.repeat(100)}\n`;
  output += `КОНЕЦ СПИСКА РЕЦЕПТОВ\n`;
  output += `Всего: ${allRecipes.length} рецептов\n`;
  output += `${'='.repeat(100)}\n`;

  // Save to file
  const outputPath = path.join(__dirname, '../../all_recipes_core_russian.txt');
  fs.writeFileSync(outputPath, output, 'utf-8');

  console.log(`\n✅ Экспорт завершён!`);
  console.log(`📁 Файл сохранён: ${outputPath}`);
  console.log(`📊 Всего рецептов: ${allRecipes.length}`);
  console.log(`📏 Размер файла: ${(fs.statSync(outputPath).size / 1024 / 1024).toFixed(2)} MB`);
}

exportRecipesCore().catch(console.error);
