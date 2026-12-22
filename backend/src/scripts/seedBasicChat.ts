/**
 * Seed Script for Holo Basic Chat (No AI)
 * Upserts intents, patterns, responses, lexicon, and fallbacks for all 10 locales
 * 
 * Run with: npx tsx src/scripts/seedBasicChat.ts
 */

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { KITCHEN_REDIRECT_RESPONSES } from './kitchenRedirectData.js';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Supported locales
const LOCALES = ['en', 'uk', 'lt', 'pl', 'ro', 'de', 'es', 'it', 'fr', 'ru'] as const;
type Locale = (typeof LOCALES)[number];

// ============================================================================
// INTENT DEFINITIONS
// ============================================================================

interface IntentDef {
  intent_key: string;
  category: string;
  priority: number;
  action_type: string;
  action_payload?: Record<string, unknown>;
}

const INTENTS: IntentDef[] = [
  { intent_key: 'greeting', category: 'general', priority: 100, action_type: 'greeting' },
  { intent_key: 'help', category: 'general', priority: 95, action_type: 'help' },
  { intent_key: 'set_language', category: 'general', priority: 90, action_type: 'set_language' },
  { intent_key: 'today_suggest', category: 'recipes', priority: 81, action_type: 'search_recipes', action_payload: { mode: 'today' } },
  { intent_key: 'search_by_ingredients', category: 'recipes', priority: 80, action_type: 'search_recipes', action_payload: { mode: 'ingredients' } },
  { intent_key: 'search_by_name', category: 'recipes', priority: 75, action_type: 'search_recipes', action_payload: { mode: 'name' } },
  { intent_key: 'apply_filters', category: 'recipes', priority: 70, action_type: 'show_filters' },
  { intent_key: 'open_recipe', category: 'recipes', priority: 85, action_type: 'open_recipe' },
  { intent_key: 'show_steps', category: 'recipes', priority: 82, action_type: 'show_steps' },
  { intent_key: 'set_servings', category: 'recipes', priority: 65, action_type: 'set_servings' },
  { intent_key: 'pantry_add', category: 'pantry', priority: 70, action_type: 'pantry_add' },
  { intent_key: 'pantry_remove', category: 'pantry', priority: 70, action_type: 'pantry_remove' },
  { intent_key: 'shopping_add', category: 'shopping', priority: 70, action_type: 'shopping_add' },
  { intent_key: 'shopping_remove', category: 'shopping', priority: 70, action_type: 'shopping_remove' },
  { intent_key: 'substitution', category: 'info', priority: 60, action_type: 'substitution' },
  { intent_key: 'storage_tips', category: 'info', priority: 60, action_type: 'storage_tips' },
  { intent_key: 'nutrition_lookup', category: 'info', priority: 60, action_type: 'nutrition_lookup' },
  { intent_key: 'unit_convert', category: 'info', priority: 55, action_type: 'unit_convert' },
  { intent_key: 'upgrade_required', category: 'premium', priority: 50, action_type: 'upgrade_required' },
  { intent_key: 'off_topic_redirect', category: 'system', priority: 1, action_type: 'none' },
  { intent_key: 'fallback', category: 'general', priority: 0, action_type: 'fallback' },
];

// ============================================================================
// PATTERNS PER LOCALE
// ============================================================================

interface PatternDef {
  intent_key: string;
  locale: Locale;
  match_type: 'keyword' | 'phrase' | 'regex' | 'heuristic';
  pattern: string;
  weight: number;
}

const PATTERNS: PatternDef[] = [
  // GREETING
  { intent_key: 'greeting', locale: 'en', match_type: 'keyword', pattern: 'hello', weight: 10 },
  { intent_key: 'greeting', locale: 'en', match_type: 'keyword', pattern: 'hi', weight: 10 },
  { intent_key: 'greeting', locale: 'en', match_type: 'keyword', pattern: 'hey', weight: 10 },
  { intent_key: 'greeting', locale: 'en', match_type: 'phrase', pattern: 'good morning', weight: 10 },
  { intent_key: 'greeting', locale: 'uk', match_type: 'keyword', pattern: 'привіт', weight: 10 },
  { intent_key: 'greeting', locale: 'uk', match_type: 'phrase', pattern: 'добрий день', weight: 10 },
  { intent_key: 'greeting', locale: 'ru', match_type: 'keyword', pattern: 'привет', weight: 10 },
  { intent_key: 'greeting', locale: 'ru', match_type: 'phrase', pattern: 'добрый день', weight: 10 },
  { intent_key: 'greeting', locale: 'lt', match_type: 'keyword', pattern: 'labas', weight: 10 },
  { intent_key: 'greeting', locale: 'pl', match_type: 'keyword', pattern: 'cześć', weight: 10 },
  { intent_key: 'greeting', locale: 'pl', match_type: 'phrase', pattern: 'dzień dobry', weight: 10 },
  { intent_key: 'greeting', locale: 'ro', match_type: 'keyword', pattern: 'salut', weight: 10 },
  { intent_key: 'greeting', locale: 'ro', match_type: 'phrase', pattern: 'bună ziua', weight: 10 },
  { intent_key: 'greeting', locale: 'de', match_type: 'keyword', pattern: 'hallo', weight: 10 },
  { intent_key: 'greeting', locale: 'de', match_type: 'phrase', pattern: 'guten tag', weight: 10 },
  { intent_key: 'greeting', locale: 'es', match_type: 'keyword', pattern: 'hola', weight: 10 },
  { intent_key: 'greeting', locale: 'it', match_type: 'keyword', pattern: 'ciao', weight: 10 },
  { intent_key: 'greeting', locale: 'fr', match_type: 'keyword', pattern: 'bonjour', weight: 10 },
  { intent_key: 'greeting', locale: 'fr', match_type: 'keyword', pattern: 'salut', weight: 10 },

  // HELP
  { intent_key: 'help', locale: 'en', match_type: 'keyword', pattern: 'help', weight: 10 },
  { intent_key: 'help', locale: 'en', match_type: 'phrase', pattern: 'what can you do', weight: 10 },
  { intent_key: 'help', locale: 'uk', match_type: 'keyword', pattern: 'допомога', weight: 10 },
  { intent_key: 'help', locale: 'ru', match_type: 'keyword', pattern: 'помощь', weight: 10 },
  { intent_key: 'help', locale: 'lt', match_type: 'keyword', pattern: 'pagalba', weight: 10 },
  { intent_key: 'help', locale: 'pl', match_type: 'keyword', pattern: 'pomoc', weight: 10 },
  { intent_key: 'help', locale: 'ro', match_type: 'keyword', pattern: 'ajutor', weight: 10 },
  { intent_key: 'help', locale: 'de', match_type: 'keyword', pattern: 'hilfe', weight: 10 },
  { intent_key: 'help', locale: 'es', match_type: 'keyword', pattern: 'ayuda', weight: 10 },
  { intent_key: 'help', locale: 'it', match_type: 'keyword', pattern: 'aiuto', weight: 10 },
  { intent_key: 'help', locale: 'fr', match_type: 'keyword', pattern: 'aide', weight: 10 },

  // SEARCH BY INGREDIENTS
  { intent_key: 'search_by_ingredients', locale: 'en', match_type: 'phrase', pattern: 'what can i make with', weight: 15 },
  { intent_key: 'search_by_ingredients', locale: 'en', match_type: 'phrase', pattern: 'recipes with', weight: 12 },
  { intent_key: 'search_by_ingredients', locale: 'en', match_type: 'phrase', pattern: 'cook with', weight: 10 },
  { intent_key: 'search_by_ingredients', locale: 'en', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },
  { intent_key: 'search_by_ingredients', locale: 'uk', match_type: 'phrase', pattern: 'що приготувати з', weight: 15 },
  { intent_key: 'search_by_ingredients', locale: 'uk', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },
  { intent_key: 'search_by_ingredients', locale: 'ru', match_type: 'phrase', pattern: 'что приготовить из', weight: 15 },
  { intent_key: 'search_by_ingredients', locale: 'ru', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },
  { intent_key: 'search_by_ingredients', locale: 'lt', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },
  { intent_key: 'search_by_ingredients', locale: 'pl', match_type: 'phrase', pattern: 'co mogę zrobić z', weight: 15 },
  { intent_key: 'search_by_ingredients', locale: 'pl', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },
  { intent_key: 'search_by_ingredients', locale: 'ro', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },
  { intent_key: 'search_by_ingredients', locale: 'de', match_type: 'phrase', pattern: 'rezepte mit', weight: 12 },
  { intent_key: 'search_by_ingredients', locale: 'de', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },
  { intent_key: 'search_by_ingredients', locale: 'es', match_type: 'phrase', pattern: 'recetas con', weight: 12 },
  { intent_key: 'search_by_ingredients', locale: 'es', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },
  { intent_key: 'search_by_ingredients', locale: 'it', match_type: 'phrase', pattern: 'ricette con', weight: 12 },
  { intent_key: 'search_by_ingredients', locale: 'it', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },
  { intent_key: 'search_by_ingredients', locale: 'fr', match_type: 'phrase', pattern: 'recettes avec', weight: 12 },
  { intent_key: 'search_by_ingredients', locale: 'fr', match_type: 'heuristic', pattern: 'INGREDIENT_LIST>=2', weight: 20 },

  // SEARCH BY NAME
  { intent_key: 'search_by_name', locale: 'en', match_type: 'phrase', pattern: 'find recipe', weight: 15 },
  { intent_key: 'search_by_name', locale: 'en', match_type: 'phrase', pattern: 'how to make', weight: 10 },
  { intent_key: 'search_by_name', locale: 'en', match_type: 'heuristic', pattern: 'RECIPE_NAME_QUERY', weight: 15 },
  { intent_key: 'search_by_name', locale: 'uk', match_type: 'phrase', pattern: 'знайди рецепт', weight: 15 },
  { intent_key: 'search_by_name', locale: 'uk', match_type: 'phrase', pattern: 'як приготувати', weight: 10 },
  { intent_key: 'search_by_name', locale: 'ru', match_type: 'phrase', pattern: 'найди рецепт', weight: 15 },
  { intent_key: 'search_by_name', locale: 'ru', match_type: 'phrase', pattern: 'как приготовить', weight: 10 },
  { intent_key: 'search_by_name', locale: 'pl', match_type: 'phrase', pattern: 'znajdź przepis', weight: 15 },
  { intent_key: 'search_by_name', locale: 'de', match_type: 'phrase', pattern: 'finde rezept', weight: 15 },
  { intent_key: 'search_by_name', locale: 'es', match_type: 'phrase', pattern: 'buscar receta', weight: 15 },
  { intent_key: 'search_by_name', locale: 'it', match_type: 'phrase', pattern: 'trova ricetta', weight: 15 },
  { intent_key: 'search_by_name', locale: 'fr', match_type: 'phrase', pattern: 'trouver recette', weight: 15 },

  // OPEN RECIPE
  { intent_key: 'open_recipe', locale: 'en', match_type: 'phrase', pattern: 'open first', weight: 15 },
  { intent_key: 'open_recipe', locale: 'en', match_type: 'phrase', pattern: 'open top', weight: 15 },
  { intent_key: 'open_recipe', locale: 'en', match_type: 'phrase', pattern: 'show me the first', weight: 12 },
  { intent_key: 'open_recipe', locale: 'en', match_type: 'heuristic', pattern: 'OPEN_RECIPE_FROM_UI', weight: 25 },
  { intent_key: 'open_recipe', locale: 'uk', match_type: 'phrase', pattern: 'відкрий перший', weight: 15 },
  { intent_key: 'open_recipe', locale: 'uk', match_type: 'heuristic', pattern: 'OPEN_RECIPE_FROM_UI', weight: 25 },
  { intent_key: 'open_recipe', locale: 'ru', match_type: 'phrase', pattern: 'открой первый', weight: 15 },
  { intent_key: 'open_recipe', locale: 'ru', match_type: 'heuristic', pattern: 'OPEN_RECIPE_FROM_UI', weight: 25 },
  { intent_key: 'open_recipe', locale: 'pl', match_type: 'phrase', pattern: 'otwórz pierwszy', weight: 15 },
  { intent_key: 'open_recipe', locale: 'de', match_type: 'phrase', pattern: 'öffne das erste', weight: 15 },

  // SHOW STEPS
  { intent_key: 'show_steps', locale: 'en', match_type: 'keyword', pattern: 'steps', weight: 15 },
  { intent_key: 'show_steps', locale: 'en', match_type: 'keyword', pattern: 'instructions', weight: 12 },
  { intent_key: 'show_steps', locale: 'en', match_type: 'heuristic', pattern: 'SHOW_STEPS_FROM_UI', weight: 25 },
  { intent_key: 'show_steps', locale: 'uk', match_type: 'keyword', pattern: 'кроки', weight: 15 },
  { intent_key: 'show_steps', locale: 'ru', match_type: 'keyword', pattern: 'шаги', weight: 15 },
  { intent_key: 'show_steps', locale: 'pl', match_type: 'keyword', pattern: 'kroki', weight: 15 },
  { intent_key: 'show_steps', locale: 'de', match_type: 'keyword', pattern: 'schritte', weight: 15 },
  { intent_key: 'show_steps', locale: 'es', match_type: 'keyword', pattern: 'pasos', weight: 15 },
  { intent_key: 'show_steps', locale: 'it', match_type: 'keyword', pattern: 'passaggi', weight: 15 },
  { intent_key: 'show_steps', locale: 'fr', match_type: 'keyword', pattern: 'étapes', weight: 15 },

  // SET SERVINGS
  { intent_key: 'set_servings', locale: 'en', match_type: 'regex', pattern: '(\\\\d+)\\\\s*(servings?|portions?|people)', weight: 15 },
  { intent_key: 'set_servings', locale: 'uk', match_type: 'regex', pattern: '(\\\\d+)\\\\s*(порц|людей|осіб)', weight: 15 },
  { intent_key: 'set_servings', locale: 'ru', match_type: 'regex', pattern: '(\\\\d+)\\\\s*(порц|человек|людей)', weight: 15 },
  { intent_key: 'set_servings', locale: 'de', match_type: 'regex', pattern: '(\\\\d+)\\\\s*(portionen?|personen?)', weight: 15 },
  { intent_key: 'set_servings', locale: 'pl', match_type: 'regex', pattern: '(\\\\d+)\\\\s*(porcj|osób)', weight: 15 },

  // PANTRY ADD
  { intent_key: 'pantry_add', locale: 'en', match_type: 'phrase', pattern: 'add to pantry', weight: 15 },
  { intent_key: 'pantry_add', locale: 'en', match_type: 'phrase', pattern: 'add to fridge', weight: 15 },
  { intent_key: 'pantry_add', locale: 'en', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },
  { intent_key: 'pantry_add', locale: 'uk', match_type: 'phrase', pattern: 'додай до холодильника', weight: 15 },
  { intent_key: 'pantry_add', locale: 'uk', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },
  { intent_key: 'pantry_add', locale: 'ru', match_type: 'phrase', pattern: 'добавь в холодильник', weight: 15 },
  { intent_key: 'pantry_add', locale: 'ru', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },
  { intent_key: 'pantry_add', locale: 'lt', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },
  { intent_key: 'pantry_add', locale: 'pl', match_type: 'phrase', pattern: 'dodaj do lodówki', weight: 15 },
  { intent_key: 'pantry_add', locale: 'pl', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },
  { intent_key: 'pantry_add', locale: 'ro', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },
  { intent_key: 'pantry_add', locale: 'de', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },
  { intent_key: 'pantry_add', locale: 'es', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },
  { intent_key: 'pantry_add', locale: 'it', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },
  { intent_key: 'pantry_add', locale: 'fr', match_type: 'heuristic', pattern: 'ADD_ITEM', weight: 20 },

  // PANTRY REMOVE
  { intent_key: 'pantry_remove', locale: 'en', match_type: 'phrase', pattern: 'remove from pantry', weight: 15 },
  { intent_key: 'pantry_remove', locale: 'en', match_type: 'phrase', pattern: 'remove from fridge', weight: 15 },
  { intent_key: 'pantry_remove', locale: 'en', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },
  { intent_key: 'pantry_remove', locale: 'uk', match_type: 'phrase', pattern: 'видали з холодильника', weight: 15 },
  { intent_key: 'pantry_remove', locale: 'uk', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },
  { intent_key: 'pantry_remove', locale: 'ru', match_type: 'phrase', pattern: 'удали из холодильника', weight: 15 },
  { intent_key: 'pantry_remove', locale: 'ru', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },
  { intent_key: 'pantry_remove', locale: 'lt', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },
  { intent_key: 'pantry_remove', locale: 'pl', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },
  { intent_key: 'pantry_remove', locale: 'ro', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },
  { intent_key: 'pantry_remove', locale: 'de', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },
  { intent_key: 'pantry_remove', locale: 'es', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },
  { intent_key: 'pantry_remove', locale: 'it', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },
  { intent_key: 'pantry_remove', locale: 'fr', match_type: 'heuristic', pattern: 'REMOVE_ITEM', weight: 20 },

  // SHOPPING ADD
  { intent_key: 'shopping_add', locale: 'en', match_type: 'phrase', pattern: 'add to shopping', weight: 15 },
  { intent_key: 'shopping_add', locale: 'en', match_type: 'phrase', pattern: 'buy', weight: 10 },
  { intent_key: 'shopping_add', locale: 'en', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },
  { intent_key: 'shopping_add', locale: 'uk', match_type: 'phrase', pattern: 'додай до покупок', weight: 15 },
  { intent_key: 'shopping_add', locale: 'uk', match_type: 'phrase', pattern: 'купити', weight: 10 },
  { intent_key: 'shopping_add', locale: 'uk', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },
  { intent_key: 'shopping_add', locale: 'ru', match_type: 'phrase', pattern: 'добавь в покупки', weight: 15 },
  { intent_key: 'shopping_add', locale: 'ru', match_type: 'phrase', pattern: 'купить', weight: 10 },
  { intent_key: 'shopping_add', locale: 'ru', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },
  { intent_key: 'shopping_add', locale: 'lt', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },
  { intent_key: 'shopping_add', locale: 'pl', match_type: 'phrase', pattern: 'dodaj do zakupów', weight: 15 },
  { intent_key: 'shopping_add', locale: 'pl', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },
  { intent_key: 'shopping_add', locale: 'ro', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },
  { intent_key: 'shopping_add', locale: 'de', match_type: 'phrase', pattern: 'zur einkaufsliste', weight: 15 },
  { intent_key: 'shopping_add', locale: 'de', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },
  { intent_key: 'shopping_add', locale: 'es', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },
  { intent_key: 'shopping_add', locale: 'it', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },
  { intent_key: 'shopping_add', locale: 'fr', match_type: 'heuristic', pattern: 'ADD_SHOPPING', weight: 20 },

  // SHOPPING REMOVE
  { intent_key: 'shopping_remove', locale: 'en', match_type: 'phrase', pattern: 'remove from shopping', weight: 15 },
  { intent_key: 'shopping_remove', locale: 'en', match_type: 'heuristic', pattern: 'REMOVE_SHOPPING', weight: 20 },
  { intent_key: 'shopping_remove', locale: 'uk', match_type: 'heuristic', pattern: 'REMOVE_SHOPPING', weight: 20 },
  { intent_key: 'shopping_remove', locale: 'ru', match_type: 'heuristic', pattern: 'REMOVE_SHOPPING', weight: 20 },

  // APPLY FILTERS
  { intent_key: 'apply_filters', locale: 'en', match_type: 'keyword', pattern: 'vegan', weight: 12 },
  { intent_key: 'apply_filters', locale: 'en', match_type: 'keyword', pattern: 'vegetarian', weight: 12 },
  { intent_key: 'apply_filters', locale: 'en', match_type: 'keyword', pattern: 'gluten-free', weight: 12 },
  { intent_key: 'apply_filters', locale: 'en', match_type: 'phrase', pattern: 'show filters', weight: 15 },
  { intent_key: 'apply_filters', locale: 'uk', match_type: 'keyword', pattern: 'веганськ', weight: 12 },
  { intent_key: 'apply_filters', locale: 'uk', match_type: 'keyword', pattern: 'без глютену', weight: 12 },
  { intent_key: 'apply_filters', locale: 'ru', match_type: 'keyword', pattern: 'веганск', weight: 12 },
  { intent_key: 'apply_filters', locale: 'ru', match_type: 'keyword', pattern: 'без глютена', weight: 12 },
  { intent_key: 'apply_filters', locale: 'de', match_type: 'keyword', pattern: 'vegan', weight: 12 },
  { intent_key: 'apply_filters', locale: 'de', match_type: 'keyword', pattern: 'glutenfrei', weight: 12 },
  { intent_key: 'apply_filters', locale: 'pl', match_type: 'keyword', pattern: 'wegańsk', weight: 12 },
  { intent_key: 'apply_filters', locale: 'es', match_type: 'keyword', pattern: 'vegano', weight: 12 },
  { intent_key: 'apply_filters', locale: 'es', match_type: 'keyword', pattern: 'sin gluten', weight: 12 },
  { intent_key: 'apply_filters', locale: 'fr', match_type: 'keyword', pattern: 'végétalien', weight: 12 },
  { intent_key: 'apply_filters', locale: 'fr', match_type: 'keyword', pattern: 'sans gluten', weight: 12 },
  { intent_key: 'apply_filters', locale: 'it', match_type: 'keyword', pattern: 'vegano', weight: 12 },
  { intent_key: 'apply_filters', locale: 'it', match_type: 'keyword', pattern: 'senza glutine', weight: 12 },

  // SUBSTITUTION
  { intent_key: 'substitution', locale: 'en', match_type: 'phrase', pattern: 'substitute for', weight: 15 },
  { intent_key: 'substitution', locale: 'en', match_type: 'phrase', pattern: 'replace with', weight: 12 },
  { intent_key: 'substitution', locale: 'uk', match_type: 'phrase', pattern: 'чим замінити', weight: 15 },
  { intent_key: 'substitution', locale: 'ru', match_type: 'phrase', pattern: 'чем заменить', weight: 15 },
  { intent_key: 'substitution', locale: 'de', match_type: 'phrase', pattern: 'ersatz für', weight: 15 },
  { intent_key: 'substitution', locale: 'pl', match_type: 'phrase', pattern: 'czym zastąpić', weight: 15 },

  // STORAGE TIPS
  { intent_key: 'storage_tips', locale: 'en', match_type: 'phrase', pattern: 'how to store', weight: 15 },
  { intent_key: 'storage_tips', locale: 'en', match_type: 'phrase', pattern: 'storage tips', weight: 15 },
  { intent_key: 'storage_tips', locale: 'en', match_type: 'phrase', pattern: 'best way to store', weight: 15 },
  { intent_key: 'storage_tips', locale: 'en', match_type: 'keyword', pattern: 'store', weight: 8 },
  { intent_key: 'storage_tips', locale: 'en', match_type: 'phrase', pattern: 'storage tips', weight: 12 },
  { intent_key: 'storage_tips', locale: 'uk', match_type: 'phrase', pattern: 'як зберігати', weight: 15 },
  { intent_key: 'storage_tips', locale: 'uk', match_type: 'phrase', pattern: 'поради зберігання', weight: 15 },
  { intent_key: 'storage_tips', locale: 'uk', match_type: 'keyword', pattern: 'зберігати', weight: 10 },
  { intent_key: 'storage_tips', locale: 'ru', match_type: 'phrase', pattern: 'как хранить', weight: 15 },
  { intent_key: 'storage_tips', locale: 'ru', match_type: 'phrase', pattern: 'советы по хранению', weight: 15 },
  { intent_key: 'storage_tips', locale: 'ru', match_type: 'keyword', pattern: 'хранить', weight: 10 },
  { intent_key: 'storage_tips', locale: 'lt', match_type: 'phrase', pattern: 'kaip laikyti', weight: 15 },
  { intent_key: 'storage_tips', locale: 'lt', match_type: 'keyword', pattern: 'laikyti', weight: 10 },
  { intent_key: 'storage_tips', locale: 'pl', match_type: 'phrase', pattern: 'jak przechowywać', weight: 15 },
  { intent_key: 'storage_tips', locale: 'pl', match_type: 'keyword', pattern: 'przechowywać', weight: 10 },
  { intent_key: 'storage_tips', locale: 'ro', match_type: 'phrase', pattern: 'cum să păstrez', weight: 15 },
  { intent_key: 'storage_tips', locale: 'ro', match_type: 'keyword', pattern: 'păstrez', weight: 10 },
  { intent_key: 'storage_tips', locale: 'de', match_type: 'phrase', pattern: 'wie lagern', weight: 15 },
  { intent_key: 'storage_tips', locale: 'de', match_type: 'phrase', pattern: 'wie aufbewahren', weight: 15 },
  { intent_key: 'storage_tips', locale: 'de', match_type: 'keyword', pattern: 'lagern', weight: 10 },
  { intent_key: 'storage_tips', locale: 'es', match_type: 'phrase', pattern: 'cómo guardar', weight: 15 },
  { intent_key: 'storage_tips', locale: 'es', match_type: 'phrase', pattern: 'cómo conservar', weight: 15 },
  { intent_key: 'storage_tips', locale: 'es', match_type: 'keyword', pattern: 'conservar', weight: 10 },
  { intent_key: 'storage_tips', locale: 'it', match_type: 'phrase', pattern: 'come conservare', weight: 15 },
  { intent_key: 'storage_tips', locale: 'it', match_type: 'keyword', pattern: 'conservare', weight: 10 },
  { intent_key: 'storage_tips', locale: 'fr', match_type: 'phrase', pattern: 'comment conserver', weight: 15 },
  { intent_key: 'storage_tips', locale: 'fr', match_type: 'keyword', pattern: 'conserver', weight: 10 },

  // NUTRITION LOOKUP
  { intent_key: 'nutrition_lookup', locale: 'en', match_type: 'keyword', pattern: 'calories', weight: 12 },
  { intent_key: 'nutrition_lookup', locale: 'en', match_type: 'keyword', pattern: 'nutrition', weight: 12 },
  { intent_key: 'nutrition_lookup', locale: 'uk', match_type: 'keyword', pattern: 'калорії', weight: 12 },
  { intent_key: 'nutrition_lookup', locale: 'ru', match_type: 'keyword', pattern: 'калории', weight: 12 },
  { intent_key: 'nutrition_lookup', locale: 'de', match_type: 'keyword', pattern: 'kalorien', weight: 12 },
  { intent_key: 'nutrition_lookup', locale: 'pl', match_type: 'keyword', pattern: 'kalorie', weight: 12 },

  // UNIT CONVERT
  { intent_key: 'unit_convert', locale: 'en', match_type: 'phrase', pattern: 'convert', weight: 12 },
  { intent_key: 'unit_convert', locale: 'uk', match_type: 'phrase', pattern: 'конвертувати', weight: 12 },
  { intent_key: 'unit_convert', locale: 'ru', match_type: 'phrase', pattern: 'конвертировать', weight: 12 },

  // UPGRADE REQUIRED
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'meal plan', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'weekly menu', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'generate recipe', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'create my own recipe', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'analyze my diet', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'personalized plan', weight: 15 },
  // Button phrases - "What's running out soon?" / expiring
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'running out', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'expiring soon', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'what expires', weight: 18 },
  // Button phrases - "Create shopping list for this week"
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'shopping list for', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'create shopping list', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'make shopping list', weight: 18 },
  // Button phrases - "Suggest recipes from my ingredients"
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'from my ingredients', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'suggest recipes from my', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'recipes from my pantry', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'recipes from my fridge', weight: 18 },
  // Ukrainian button phrases
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'план харчування', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'меню на тиждень', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'створи рецепт', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'що скоро закінчується', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'скоро закінчується', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'що закінчується', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'склади список покупок', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'список покупок на', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'запропонуй рецепти з моїх', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'рецепти з моїх інгредієнтів', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'з моїх інгредієнтів', weight: 18 },
  // Russian button phrases
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'план питания', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'меню на неделю', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'создай рецепт', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'что скоро заканчивается', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'скоро заканчивается', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'что заканчивается', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'составь список покупок', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'список покупок на', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'предложи рецепты из моих', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'рецепты из моих ингредиентов', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'из моих ингредиентов', weight: 18 },
  // Lithuanian button phrases
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'maitinimo planas', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'kas greitai baigiasi', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'greitai baigiasi', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'sudaryti pirkinių sąrašą', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'pirkinių sąrašą šiai', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'receptus iš mano', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'iš mano ingredientų', weight: 18 },
  // Polish button phrases
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'plan posiłków', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'stwórz przepis', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'co się kończy', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'kończy się', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'stwórz listę zakupów', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'lista zakupów na', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'przepisy z moich', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'z moich składników', weight: 18 },
  // Romanian button phrases
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'plan de mese', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'ce se termină', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'se termină curând', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'creează lista de cumpărături', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'lista de cumpărături pentru', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'rețete din ingredientele mele', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'din ingredientele mele', weight: 18 },
  // German button phrases
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'essensplan', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'rezept erstellen', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'was geht aus', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'läuft bald ab', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'einkaufsliste erstellen', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'einkaufsliste für', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'rezepte aus meinen', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'aus meinen zutaten', weight: 18 },
  // Spanish button phrases
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'plan de comidas', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'crear receta', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'qué se acaba', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'se acaba pronto', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'crear lista de compras', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'lista de compras para', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'recetas con mis', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'de mis ingredientes', weight: 18 },
  // Italian button phrases
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'piano pasti', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'crea ricetta', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'cosa sta finendo', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'sta per finire', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'crea lista della spesa', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'lista della spesa per', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'ricette con i miei', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'dai miei ingredienti', weight: 18 },
  // French button phrases
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'plan de repas', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'créer recette', weight: 15 },
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'qu\'est-ce qui se termine', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'bientôt périmé', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'créer liste de courses', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'liste de courses pour', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'recettes avec mes', weight: 18 },
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'de mes ingrédients', weight: 18 },

  // =========================================================================
  // EXACT BUTTON PHRASE PATTERNS - HIGH PRIORITY (weight: 25)
  // These match the exact i18n button texts from the app
  // =========================================================================
  
  // English (en) - exact button texts
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'what expires soon', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'suggest recipes for my ingredients', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'en', match_type: 'phrase', pattern: 'make a shopping list for this week', weight: 25 },
  { intent_key: 'storage_tips', locale: 'en', match_type: 'phrase', pattern: 'how should i store', weight: 25 },

  // Ukrainian (uk) - exact button texts
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'що скоро закінчується', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'запропонуй рецепти з моїх інгредієнтів', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'uk', match_type: 'phrase', pattern: 'склади список покупок на цей тиждень', weight: 25 },
  { intent_key: 'storage_tips', locale: 'uk', match_type: 'phrase', pattern: 'як зберігати', weight: 25 },

  // Russian (ru) - exact button texts
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'что скоро истекает', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'предложи рецепты из моих ингредиентов', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'ru', match_type: 'phrase', pattern: 'составь список покупок на эту неделю', weight: 25 },
  { intent_key: 'storage_tips', locale: 'ru', match_type: 'phrase', pattern: 'как хранить', weight: 25 },

  // Lithuanian (lt) - exact button texts
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'kas greitai baigsis', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'pasiūlyk receptus iš mano ingredientų', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'lt', match_type: 'phrase', pattern: 'sukurk pirkinių sąrašą šiai savaitei', weight: 25 },
  { intent_key: 'storage_tips', locale: 'lt', match_type: 'phrase', pattern: 'kaip laikyti', weight: 25 },

  // Polish (pl) - exact button texts
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'co wkrótce się przeterminuje', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'zaproponuj przepisy z moich składników', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'pl', match_type: 'phrase', pattern: 'zrób listę zakupów na ten tydzień', weight: 25 },
  { intent_key: 'storage_tips', locale: 'pl', match_type: 'phrase', pattern: 'jak przechowywać', weight: 25 },

  // Romanian (ro) - exact button texts
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'ce expiră în curând', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'sugerează rețete din ingredientele mele', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'ro', match_type: 'phrase', pattern: 'fă o listă de cumpărături pentru această săptămână', weight: 25 },
  { intent_key: 'storage_tips', locale: 'ro', match_type: 'phrase', pattern: 'cum să depozitez', weight: 25 },

  // German (de) - exact button texts
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'was läuft bald ab', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'rezepte mit meinen zutaten vorschlagen', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'de', match_type: 'phrase', pattern: 'erstelle eine einkaufsliste für diese woche', weight: 25 },
  { intent_key: 'storage_tips', locale: 'de', match_type: 'phrase', pattern: 'wie sollte ich', weight: 25 },
  { intent_key: 'storage_tips', locale: 'de', match_type: 'phrase', pattern: 'tomaten lagern', weight: 25 },

  // Spanish (es) - exact button texts
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'qué caduca pronto', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'sugerir recetas con mis ingredientes', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'es', match_type: 'phrase', pattern: 'haz una lista de compras para esta semana', weight: 25 },
  { intent_key: 'storage_tips', locale: 'es', match_type: 'phrase', pattern: 'cómo almacenar', weight: 25 },

  // Italian (it) - exact button texts
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'cosa scade presto', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'suggerisci ricette con i miei ingredienti', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'it', match_type: 'phrase', pattern: 'fai una lista della spesa per questa settimana', weight: 25 },
  { intent_key: 'storage_tips', locale: 'it', match_type: 'phrase', pattern: 'come conservare', weight: 25 },

  // French (fr) - exact button texts
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'qu\'est-ce qui expire bientôt', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'suggérer des recettes avec mes ingrédients', weight: 25 },
  { intent_key: 'upgrade_required', locale: 'fr', match_type: 'phrase', pattern: 'fais une liste de courses pour cette semaine', weight: 25 },
  { intent_key: 'storage_tips', locale: 'fr', match_type: 'phrase', pattern: 'comment conserver', weight: 25 },

  // =========================================================================
  // TODAY_SUGGEST patterns - "What to cook today?" flow
  // =========================================================================
  // English
  { intent_key: 'today_suggest', locale: 'en', match_type: 'phrase', pattern: 'what should i cook today', weight: 20 },
  { intent_key: 'today_suggest', locale: 'en', match_type: 'phrase', pattern: 'what to cook today', weight: 20 },
  { intent_key: 'today_suggest', locale: 'en', match_type: 'phrase', pattern: 'what to make today', weight: 20 },
  { intent_key: 'today_suggest', locale: 'en', match_type: 'phrase', pattern: 'dinner ideas', weight: 15 },
  { intent_key: 'today_suggest', locale: 'en', match_type: 'phrase', pattern: 'lunch ideas', weight: 15 },
  { intent_key: 'today_suggest', locale: 'en', match_type: 'phrase', pattern: 'breakfast ideas', weight: 15 },
  { intent_key: 'today_suggest', locale: 'en', match_type: 'phrase', pattern: 'surprise me', weight: 18 },
  { intent_key: 'today_suggest', locale: 'en', match_type: 'phrase', pattern: 'what should i eat', weight: 15 },
  { intent_key: 'today_suggest', locale: 'en', match_type: 'regex', pattern: '^(suggest|recommend) (a )?(recipe|dish)', weight: 18 },
  // Ukrainian
  { intent_key: 'today_suggest', locale: 'uk', match_type: 'phrase', pattern: 'що приготувати сьогодні', weight: 20 },
  { intent_key: 'today_suggest', locale: 'uk', match_type: 'phrase', pattern: 'що зготувати сьогодні', weight: 20 },
  { intent_key: 'today_suggest', locale: 'uk', match_type: 'phrase', pattern: 'що зробити на вечерю', weight: 18 },
  { intent_key: 'today_suggest', locale: 'uk', match_type: 'phrase', pattern: 'ідеї на вечерю', weight: 15 },
  { intent_key: 'today_suggest', locale: 'uk', match_type: 'phrase', pattern: 'ідеї на обід', weight: 15 },
  { intent_key: 'today_suggest', locale: 'uk', match_type: 'phrase', pattern: 'ідеї на сніданок', weight: 15 },
  { intent_key: 'today_suggest', locale: 'uk', match_type: 'phrase', pattern: 'здивуй мене', weight: 18 },
  // Russian
  { intent_key: 'today_suggest', locale: 'ru', match_type: 'phrase', pattern: 'что приготовить сегодня', weight: 20 },
  { intent_key: 'today_suggest', locale: 'ru', match_type: 'phrase', pattern: 'что готовить сегодня', weight: 20 },
  { intent_key: 'today_suggest', locale: 'ru', match_type: 'phrase', pattern: 'что сделать на ужин', weight: 18 },
  { intent_key: 'today_suggest', locale: 'ru', match_type: 'phrase', pattern: 'идеи на ужин', weight: 15 },
  { intent_key: 'today_suggest', locale: 'ru', match_type: 'phrase', pattern: 'идеи на обед', weight: 15 },
  { intent_key: 'today_suggest', locale: 'ru', match_type: 'phrase', pattern: 'идеи на завтрак', weight: 15 },
  { intent_key: 'today_suggest', locale: 'ru', match_type: 'phrase', pattern: 'удиви меня', weight: 18 },
  // Lithuanian
  { intent_key: 'today_suggest', locale: 'lt', match_type: 'phrase', pattern: 'ką gaminti šiandien', weight: 20 },
  { intent_key: 'today_suggest', locale: 'lt', match_type: 'phrase', pattern: 'ką pagaminti šiandien', weight: 20 },
  { intent_key: 'today_suggest', locale: 'lt', match_type: 'phrase', pattern: 'idėjos vakarienei', weight: 15 },
  { intent_key: 'today_suggest', locale: 'lt', match_type: 'phrase', pattern: 'idėjos pietums', weight: 15 },
  { intent_key: 'today_suggest', locale: 'lt', match_type: 'phrase', pattern: 'idėjos pusryčiams', weight: 15 },
  { intent_key: 'today_suggest', locale: 'lt', match_type: 'phrase', pattern: 'nustebink mane', weight: 18 },
  // Polish
  { intent_key: 'today_suggest', locale: 'pl', match_type: 'phrase', pattern: 'co ugotować dzisiaj', weight: 20 },
  { intent_key: 'today_suggest', locale: 'pl', match_type: 'phrase', pattern: 'co zrobić dzisiaj', weight: 20 },
  { intent_key: 'today_suggest', locale: 'pl', match_type: 'phrase', pattern: 'pomysły na kolację', weight: 15 },
  { intent_key: 'today_suggest', locale: 'pl', match_type: 'phrase', pattern: 'pomysły na obiad', weight: 15 },
  { intent_key: 'today_suggest', locale: 'pl', match_type: 'phrase', pattern: 'pomysły na śniadanie', weight: 15 },
  { intent_key: 'today_suggest', locale: 'pl', match_type: 'phrase', pattern: 'zaskocz mnie', weight: 18 },
  // Romanian
  { intent_key: 'today_suggest', locale: 'ro', match_type: 'phrase', pattern: 'ce să gătesc azi', weight: 20 },
  { intent_key: 'today_suggest', locale: 'ro', match_type: 'phrase', pattern: 'ce gătesc azi', weight: 20 },
  { intent_key: 'today_suggest', locale: 'ro', match_type: 'phrase', pattern: 'idei de cină', weight: 15 },
  { intent_key: 'today_suggest', locale: 'ro', match_type: 'phrase', pattern: 'idei de prânz', weight: 15 },
  { intent_key: 'today_suggest', locale: 'ro', match_type: 'phrase', pattern: 'idei de mic dejun', weight: 15 },
  { intent_key: 'today_suggest', locale: 'ro', match_type: 'phrase', pattern: 'surprinde-mă', weight: 18 },
  // German
  { intent_key: 'today_suggest', locale: 'de', match_type: 'phrase', pattern: 'was soll ich heute kochen', weight: 20 },
  { intent_key: 'today_suggest', locale: 'de', match_type: 'phrase', pattern: 'was kann ich heute kochen', weight: 20 },
  { intent_key: 'today_suggest', locale: 'de', match_type: 'phrase', pattern: 'ideen fürs abendessen', weight: 15 },
  { intent_key: 'today_suggest', locale: 'de', match_type: 'phrase', pattern: 'ideen fürs mittagessen', weight: 15 },
  { intent_key: 'today_suggest', locale: 'de', match_type: 'phrase', pattern: 'ideen fürs frühstück', weight: 15 },
  { intent_key: 'today_suggest', locale: 'de', match_type: 'phrase', pattern: 'überrasche mich', weight: 18 },
  // Spanish
  { intent_key: 'today_suggest', locale: 'es', match_type: 'phrase', pattern: 'qué cocinar hoy', weight: 20 },
  { intent_key: 'today_suggest', locale: 'es', match_type: 'phrase', pattern: 'qué puedo cocinar hoy', weight: 20 },
  { intent_key: 'today_suggest', locale: 'es', match_type: 'phrase', pattern: 'ideas para la cena', weight: 15 },
  { intent_key: 'today_suggest', locale: 'es', match_type: 'phrase', pattern: 'ideas para el almuerzo', weight: 15 },
  { intent_key: 'today_suggest', locale: 'es', match_type: 'phrase', pattern: 'ideas para el desayuno', weight: 15 },
  { intent_key: 'today_suggest', locale: 'es', match_type: 'phrase', pattern: 'sorpréndeme', weight: 18 },
  // Italian
  { intent_key: 'today_suggest', locale: 'it', match_type: 'phrase', pattern: 'cosa cucinare oggi', weight: 20 },
  { intent_key: 'today_suggest', locale: 'it', match_type: 'phrase', pattern: 'cosa posso cucinare oggi', weight: 20 },
  { intent_key: 'today_suggest', locale: 'it', match_type: 'phrase', pattern: 'idee per cena', weight: 15 },
  { intent_key: 'today_suggest', locale: 'it', match_type: 'phrase', pattern: 'idee per pranzo', weight: 15 },
  { intent_key: 'today_suggest', locale: 'it', match_type: 'phrase', pattern: 'idee per colazione', weight: 15 },
  { intent_key: 'today_suggest', locale: 'it', match_type: 'phrase', pattern: 'sorprendimi', weight: 18 },
  // French
  { intent_key: 'today_suggest', locale: 'fr', match_type: 'phrase', pattern: 'quoi cuisiner aujourd\'hui', weight: 20 },
  { intent_key: 'today_suggest', locale: 'fr', match_type: 'phrase', pattern: 'que cuisiner aujourd\'hui', weight: 20 },
  { intent_key: 'today_suggest', locale: 'fr', match_type: 'phrase', pattern: 'idées de dîner', weight: 15 },
  { intent_key: 'today_suggest', locale: 'fr', match_type: 'phrase', pattern: 'idées de déjeuner', weight: 15 },
  { intent_key: 'today_suggest', locale: 'fr', match_type: 'phrase', pattern: 'idées de petit-déjeuner', weight: 15 },
  { intent_key: 'today_suggest', locale: 'fr', match_type: 'phrase', pattern: 'surprends-moi', weight: 18 },

  // =========================================================================
  // OFF_TOPIC_REDIRECT patterns - Kitchen redirect for non-cooking questions
  // =========================================================================
  // English
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'keyword', pattern: 'joke', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'phrase', pattern: 'tell me a joke', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'phrase', pattern: 'how are you', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'phrase', pattern: 'what\'s up', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'phrase', pattern: 'who are you', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'keyword', pattern: 'homework', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'keyword', pattern: 'weather', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'keyword', pattern: 'news', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'keyword', pattern: 'translate', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'phrase', pattern: 'what is the meaning of life', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'en', match_type: 'phrase', pattern: 'tell me a story', weight: 12 },
  // Ukrainian
  { intent_key: 'off_topic_redirect', locale: 'uk', match_type: 'keyword', pattern: 'жарт', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'uk', match_type: 'phrase', pattern: 'розкажи жарт', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'uk', match_type: 'phrase', pattern: 'як ти', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'uk', match_type: 'phrase', pattern: 'що нового', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'uk', match_type: 'phrase', pattern: 'хто ти', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'uk', match_type: 'keyword', pattern: 'погода', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'uk', match_type: 'keyword', pattern: 'новини', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'uk', match_type: 'keyword', pattern: 'переклади', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'uk', match_type: 'keyword', pattern: 'домашнє', weight: 12 },
  // Russian
  { intent_key: 'off_topic_redirect', locale: 'ru', match_type: 'keyword', pattern: 'шутка', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ru', match_type: 'phrase', pattern: 'расскажи шутку', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'ru', match_type: 'phrase', pattern: 'как ты', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ru', match_type: 'phrase', pattern: 'что нового', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ru', match_type: 'phrase', pattern: 'кто ты', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ru', match_type: 'keyword', pattern: 'погода', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ru', match_type: 'keyword', pattern: 'новости', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ru', match_type: 'keyword', pattern: 'переведи', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ru', match_type: 'keyword', pattern: 'домашка', weight: 12 },
  // Lithuanian
  { intent_key: 'off_topic_redirect', locale: 'lt', match_type: 'keyword', pattern: 'juok', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'lt', match_type: 'phrase', pattern: 'pasakyk juoką', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'lt', match_type: 'phrase', pattern: 'kaip sekasi', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'lt', match_type: 'phrase', pattern: 'kas naujo', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'lt', match_type: 'phrase', pattern: 'kas tu', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'lt', match_type: 'keyword', pattern: 'oras', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'lt', match_type: 'keyword', pattern: 'naujien', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'lt', match_type: 'keyword', pattern: 'išversk', weight: 12 },
  // Polish
  { intent_key: 'off_topic_redirect', locale: 'pl', match_type: 'keyword', pattern: 'żart', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'pl', match_type: 'phrase', pattern: 'opowiedz żart', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'pl', match_type: 'phrase', pattern: 'jak się masz', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'pl', match_type: 'phrase', pattern: 'co tam', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'pl', match_type: 'phrase', pattern: 'kim jesteś', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'pl', match_type: 'keyword', pattern: 'pogoda', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'pl', match_type: 'keyword', pattern: 'wiadomości', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'pl', match_type: 'keyword', pattern: 'przetłumacz', weight: 12 },
  // Romanian
  { intent_key: 'off_topic_redirect', locale: 'ro', match_type: 'keyword', pattern: 'glum', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ro', match_type: 'phrase', pattern: 'spune o glumă', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'ro', match_type: 'phrase', pattern: 'ce mai faci', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ro', match_type: 'phrase', pattern: 'ce e nou', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ro', match_type: 'phrase', pattern: 'cine ești', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ro', match_type: 'keyword', pattern: 'vremea', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ro', match_type: 'keyword', pattern: 'știri', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'ro', match_type: 'keyword', pattern: 'tradu', weight: 12 },
  // German
  { intent_key: 'off_topic_redirect', locale: 'de', match_type: 'keyword', pattern: 'witz', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'de', match_type: 'phrase', pattern: 'erzähl einen witz', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'de', match_type: 'phrase', pattern: 'wie geht\'s', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'de', match_type: 'phrase', pattern: 'was geht', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'de', match_type: 'phrase', pattern: 'wer bist du', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'de', match_type: 'keyword', pattern: 'wetter', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'de', match_type: 'keyword', pattern: 'nachrichten', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'de', match_type: 'keyword', pattern: 'übersetz', weight: 12 },
  // Spanish
  { intent_key: 'off_topic_redirect', locale: 'es', match_type: 'keyword', pattern: 'broma', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'es', match_type: 'phrase', pattern: 'cuenta un chiste', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'es', match_type: 'phrase', pattern: 'cómo estás', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'es', match_type: 'phrase', pattern: 'qué tal', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'es', match_type: 'phrase', pattern: 'quién eres', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'es', match_type: 'keyword', pattern: 'clima', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'es', match_type: 'keyword', pattern: 'noticias', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'es', match_type: 'keyword', pattern: 'traduce', weight: 12 },
  // Italian
  { intent_key: 'off_topic_redirect', locale: 'it', match_type: 'keyword', pattern: 'barzelletta', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'it', match_type: 'phrase', pattern: 'dimmi una barzelletta', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'it', match_type: 'phrase', pattern: 'come stai', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'it', match_type: 'phrase', pattern: 'che succede', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'it', match_type: 'phrase', pattern: 'chi sei', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'it', match_type: 'keyword', pattern: 'meteo', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'it', match_type: 'keyword', pattern: 'notizie', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'it', match_type: 'keyword', pattern: 'traduci', weight: 12 },
  // French
  { intent_key: 'off_topic_redirect', locale: 'fr', match_type: 'keyword', pattern: 'blague', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'fr', match_type: 'phrase', pattern: 'raconte une blague', weight: 15 },
  { intent_key: 'off_topic_redirect', locale: 'fr', match_type: 'phrase', pattern: 'comment ça va', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'fr', match_type: 'phrase', pattern: 'quoi de neuf', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'fr', match_type: 'phrase', pattern: 'qui es-tu', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'fr', match_type: 'keyword', pattern: 'météo', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'fr', match_type: 'keyword', pattern: 'infos', weight: 12 },
  { intent_key: 'off_topic_redirect', locale: 'fr', match_type: 'keyword', pattern: 'traduis', weight: 12 },
];

// ============================================================================
// RESPONSES PER LOCALE
// ============================================================================

interface ResponseDef {
  intent_key: string;
  locale: Locale;
  variant: number;
  response_type: 'text' | 'quick_replies' | 'cards';
  text_template: string;
  payload?: Record<string, unknown>;
}

const RESPONSES: ResponseDef[] = [
  // GREETING
  { intent_key: 'greeting', locale: 'en', variant: 1, response_type: 'text', text_template: "Hello! I'm Holo, your kitchen assistant. How can I help you today?", payload: { quick_replies: ['Find recipes', 'Add to pantry', 'Help'] } },
  { intent_key: 'greeting', locale: 'uk', variant: 1, response_type: 'text', text_template: "Привіт! Я Холо, твій кухонний помічник. Чим можу допомогти?", payload: { quick_replies: ['Знайти рецепти', 'Додати до холодильника', 'Допомога'] } },
  { intent_key: 'greeting', locale: 'ru', variant: 1, response_type: 'text', text_template: "Привет! Я Холо, твой кухонный помощник. Чем могу помочь?", payload: { quick_replies: ['Найти рецепты', 'Добавить в холодильник', 'Помощь'] } },
  { intent_key: 'greeting', locale: 'lt', variant: 1, response_type: 'text', text_template: "Labas! Aš Holo, tavo virtuvės padėjėjas. Kuo galiu padėti?", payload: { quick_replies: ['Rasti receptus', 'Pridėti į šaldytuvą', 'Pagalba'] } },
  { intent_key: 'greeting', locale: 'pl', variant: 1, response_type: 'text', text_template: "Cześć! Jestem Holo, twój kuchenny asystent. Jak mogę pomóc?", payload: { quick_replies: ['Znajdź przepisy', 'Dodaj do lodówki', 'Pomoc'] } },
  { intent_key: 'greeting', locale: 'ro', variant: 1, response_type: 'text', text_template: "Salut! Sunt Holo, asistentul tău de bucătărie. Cu ce te pot ajuta?", payload: { quick_replies: ['Găsește rețete', 'Adaugă în frigider', 'Ajutor'] } },
  { intent_key: 'greeting', locale: 'de', variant: 1, response_type: 'text', text_template: "Hallo! Ich bin Holo, dein Küchenassistent. Wie kann ich dir helfen?", payload: { quick_replies: ['Rezepte finden', 'Zum Kühlschrank hinzufügen', 'Hilfe'] } },
  { intent_key: 'greeting', locale: 'es', variant: 1, response_type: 'text', text_template: "¡Hola! Soy Holo, tu asistente de cocina. ¿En qué puedo ayudarte?", payload: { quick_replies: ['Buscar recetas', 'Añadir a la nevera', 'Ayuda'] } },
  { intent_key: 'greeting', locale: 'it', variant: 1, response_type: 'text', text_template: "Ciao! Sono Holo, il tuo assistente di cucina. Come posso aiutarti?", payload: { quick_replies: ['Trova ricette', 'Aggiungi al frigo', 'Aiuto'] } },
  { intent_key: 'greeting', locale: 'fr', variant: 1, response_type: 'text', text_template: "Bonjour! Je suis Holo, ton assistant cuisine. Comment puis-je t'aider?", payload: { quick_replies: ['Trouver des recettes', 'Ajouter au frigo', 'Aide'] } },

  // HELP
  { intent_key: 'help', locale: 'en', variant: 1, response_type: 'text', text_template: "I can help you with:\n• Finding recipes by ingredients\n• Managing your pantry\n• Creating shopping lists\n• Storage tips\n\nJust tell me what you need!", payload: { quick_replies: ['Find recipes', 'Add to pantry', 'Shopping list'] } },
  { intent_key: 'help', locale: 'uk', variant: 1, response_type: 'text', text_template: "Я можу допомогти з:\n• Пошуком рецептів за інгредієнтами\n• Керуванням холодильником\n• Створенням списку покупок\n• Порадами зберігання", payload: { quick_replies: ['Знайти рецепти', 'Додати до холодильника', 'Список покупок'] } },
  { intent_key: 'help', locale: 'ru', variant: 1, response_type: 'text', text_template: "Я могу помочь с:\n• Поиском рецептов по ингредиентам\n• Управлением холодильником\n• Созданием списка покупок\n• Советами по хранению", payload: { quick_replies: ['Найти рецепты', 'Добавить в холодильник', 'Список покупок'] } },
  { intent_key: 'help', locale: 'lt', variant: 1, response_type: 'text', text_template: "Galiu padėti su:\n• Receptų paieška pagal ingredientus\n• Šaldytuvo valdymu\n• Pirkinių sąrašo kūrimu", payload: { quick_replies: ['Rasti receptus', 'Pridėti į šaldytuvą', 'Pirkinių sąrašas'] } },
  { intent_key: 'help', locale: 'pl', variant: 1, response_type: 'text', text_template: "Mogę pomóc z:\n• Szukaniem przepisów według składników\n• Zarządzaniem lodówką\n• Tworzeniem listy zakupów", payload: { quick_replies: ['Znajdź przepisy', 'Dodaj do lodówki', 'Lista zakupów'] } },
  { intent_key: 'help', locale: 'ro', variant: 1, response_type: 'text', text_template: "Te pot ajuta cu:\n• Căutarea rețetelor după ingrediente\n• Gestionarea frigiderului\n• Crearea listei de cumpărături", payload: { quick_replies: ['Găsește rețete', 'Adaugă în frigider', 'Lista de cumpărături'] } },
  { intent_key: 'help', locale: 'de', variant: 1, response_type: 'text', text_template: "Ich kann dir helfen mit:\n• Rezepte nach Zutaten finden\n• Kühlschrank verwalten\n• Einkaufsliste erstellen", payload: { quick_replies: ['Rezepte finden', 'Zum Kühlschrank', 'Einkaufsliste'] } },
  { intent_key: 'help', locale: 'es', variant: 1, response_type: 'text', text_template: "Puedo ayudarte con:\n• Buscar recetas por ingredientes\n• Gestionar tu nevera\n• Crear listas de compras", payload: { quick_replies: ['Buscar recetas', 'Añadir a nevera', 'Lista de compras'] } },
  { intent_key: 'help', locale: 'it', variant: 1, response_type: 'text', text_template: "Posso aiutarti con:\n• Trovare ricette per ingredienti\n• Gestire il frigo\n• Creare liste della spesa", payload: { quick_replies: ['Trova ricette', 'Aggiungi al frigo', 'Lista della spesa'] } },
  { intent_key: 'help', locale: 'fr', variant: 1, response_type: 'text', text_template: "Je peux t'aider avec:\n• Trouver des recettes par ingrédients\n• Gérer ton frigo\n• Créer des listes de courses", payload: { quick_replies: ['Trouver recettes', 'Ajouter au frigo', 'Liste de courses'] } },

  // SEARCH BY INGREDIENTS
  { intent_key: 'search_by_ingredients', locale: 'en', variant: 1, response_type: 'text', text_template: "Looking for recipes with {ingredients}...", payload: { quick_replies: ['Show filters', 'More results'] } },
  { intent_key: 'search_by_ingredients', locale: 'uk', variant: 1, response_type: 'text', text_template: "Шукаю рецепти з {ingredients}...", payload: { quick_replies: ['Показати фільтри', 'Більше результатів'] } },
  { intent_key: 'search_by_ingredients', locale: 'ru', variant: 1, response_type: 'text', text_template: "Ищу рецепты с {ingredients}...", payload: { quick_replies: ['Показать фильтры', 'Больше результатов'] } },
  { intent_key: 'search_by_ingredients', locale: 'lt', variant: 1, response_type: 'text', text_template: "Ieškau receptų su {ingredients}...", payload: { quick_replies: ['Rodyti filtrus', 'Daugiau rezultatų'] } },
  { intent_key: 'search_by_ingredients', locale: 'pl', variant: 1, response_type: 'text', text_template: "Szukam przepisów z {ingredients}...", payload: { quick_replies: ['Pokaż filtry', 'Więcej wyników'] } },
  { intent_key: 'search_by_ingredients', locale: 'ro', variant: 1, response_type: 'text', text_template: "Caut rețete cu {ingredients}...", payload: { quick_replies: ['Arată filtre', 'Mai multe rezultate'] } },
  { intent_key: 'search_by_ingredients', locale: 'de', variant: 1, response_type: 'text', text_template: "Suche Rezepte mit {ingredients}...", payload: { quick_replies: ['Filter anzeigen', 'Mehr Ergebnisse'] } },
  { intent_key: 'search_by_ingredients', locale: 'es', variant: 1, response_type: 'text', text_template: "Buscando recetas con {ingredients}...", payload: { quick_replies: ['Mostrar filtros', 'Más resultados'] } },
  { intent_key: 'search_by_ingredients', locale: 'it', variant: 1, response_type: 'text', text_template: "Cerco ricette con {ingredients}...", payload: { quick_replies: ['Mostra filtri', 'Altri risultati'] } },
  { intent_key: 'search_by_ingredients', locale: 'fr', variant: 1, response_type: 'text', text_template: "Je cherche des recettes avec {ingredients}...", payload: { quick_replies: ['Afficher filtres', 'Plus de résultats'] } },

  // SEARCH BY NAME
  { intent_key: 'search_by_name', locale: 'en', variant: 1, response_type: 'text', text_template: 'Searching for "{query}"...', payload: { quick_replies: ['Show filters', 'More results'] } },
  { intent_key: 'search_by_name', locale: 'uk', variant: 1, response_type: 'text', text_template: 'Шукаю "{query}"...', payload: { quick_replies: ['Показати фільтри', 'Більше результатів'] } },
  { intent_key: 'search_by_name', locale: 'ru', variant: 1, response_type: 'text', text_template: 'Ищу "{query}"...', payload: { quick_replies: ['Показать фильтры', 'Больше результатов'] } },
  { intent_key: 'search_by_name', locale: 'lt', variant: 1, response_type: 'text', text_template: 'Ieškau "{query}"...', payload: { quick_replies: ['Rodyti filtrus', 'Daugiau rezultatų'] } },
  { intent_key: 'search_by_name', locale: 'pl', variant: 1, response_type: 'text', text_template: 'Szukam "{query}"...', payload: { quick_replies: ['Pokaż filtry', 'Więcej wyników'] } },
  { intent_key: 'search_by_name', locale: 'ro', variant: 1, response_type: 'text', text_template: 'Caut "{query}"...', payload: { quick_replies: ['Arată filtre', 'Mai multe rezultate'] } },
  { intent_key: 'search_by_name', locale: 'de', variant: 1, response_type: 'text', text_template: 'Suche nach "{query}"...', payload: { quick_replies: ['Filter anzeigen', 'Mehr Ergebnisse'] } },
  { intent_key: 'search_by_name', locale: 'es', variant: 1, response_type: 'text', text_template: 'Buscando "{query}"...', payload: { quick_replies: ['Mostrar filtros', 'Más resultados'] } },
  { intent_key: 'search_by_name', locale: 'it', variant: 1, response_type: 'text', text_template: 'Cerco "{query}"...', payload: { quick_replies: ['Mostra filtri', 'Altri risultati'] } },
  { intent_key: 'search_by_name', locale: 'fr', variant: 1, response_type: 'text', text_template: 'Je cherche "{query}"...', payload: { quick_replies: ['Afficher filtres', 'Plus de résultats'] } },

  // OPEN RECIPE
  { intent_key: 'open_recipe', locale: 'en', variant: 1, response_type: 'text', text_template: "Opening {recipeTitle}...", payload: { quick_replies: ['Show steps', 'Ingredients', 'Nutrition'] } },
  { intent_key: 'open_recipe', locale: 'uk', variant: 1, response_type: 'text', text_template: "Відкриваю {recipeTitle}...", payload: { quick_replies: ['Показати кроки', 'Інгредієнти', 'Калорії'] } },
  { intent_key: 'open_recipe', locale: 'ru', variant: 1, response_type: 'text', text_template: "Открываю {recipeTitle}...", payload: { quick_replies: ['Показать шаги', 'Ингредиенты', 'Калории'] } },
  { intent_key: 'open_recipe', locale: 'lt', variant: 1, response_type: 'text', text_template: "Atidarau {recipeTitle}...", payload: { quick_replies: ['Rodyti žingsnius', 'Ingredientai', 'Maistingumas'] } },
  { intent_key: 'open_recipe', locale: 'pl', variant: 1, response_type: 'text', text_template: "Otwieram {recipeTitle}...", payload: { quick_replies: ['Pokaż kroki', 'Składniki', 'Wartości odżywcze'] } },
  { intent_key: 'open_recipe', locale: 'ro', variant: 1, response_type: 'text', text_template: "Deschid {recipeTitle}...", payload: { quick_replies: ['Arată pașii', 'Ingrediente', 'Nutriție'] } },
  { intent_key: 'open_recipe', locale: 'de', variant: 1, response_type: 'text', text_template: "Öffne {recipeTitle}...", payload: { quick_replies: ['Schritte zeigen', 'Zutaten', 'Nährwerte'] } },
  { intent_key: 'open_recipe', locale: 'es', variant: 1, response_type: 'text', text_template: "Abriendo {recipeTitle}...", payload: { quick_replies: ['Mostrar pasos', 'Ingredientes', 'Nutrición'] } },
  { intent_key: 'open_recipe', locale: 'it', variant: 1, response_type: 'text', text_template: "Apro {recipeTitle}...", payload: { quick_replies: ['Mostra passaggi', 'Ingredienti', 'Nutrizione'] } },
  { intent_key: 'open_recipe', locale: 'fr', variant: 1, response_type: 'text', text_template: "J'ouvre {recipeTitle}...", payload: { quick_replies: ['Voir les étapes', 'Ingrédients', 'Nutrition'] } },

  // SHOW STEPS
  { intent_key: 'show_steps', locale: 'en', variant: 1, response_type: 'text', text_template: "Here are the cooking steps for {recipeTitle}:", payload: { quick_replies: ['Start cooking', 'Adjust servings'] } },
  { intent_key: 'show_steps', locale: 'uk', variant: 1, response_type: 'text', text_template: "Ось кроки приготування {recipeTitle}:", payload: { quick_replies: ['Почати готувати', 'Змінити порції'] } },
  { intent_key: 'show_steps', locale: 'ru', variant: 1, response_type: 'text', text_template: "Вот шаги приготовления {recipeTitle}:", payload: { quick_replies: ['Начать готовить', 'Изменить порции'] } },
  { intent_key: 'show_steps', locale: 'lt', variant: 1, response_type: 'text', text_template: "Štai gaminimo žingsniai {recipeTitle}:", payload: { quick_replies: ['Pradėti gaminti', 'Keisti porcijas'] } },
  { intent_key: 'show_steps', locale: 'pl', variant: 1, response_type: 'text', text_template: "Oto kroki przygotowania {recipeTitle}:", payload: { quick_replies: ['Zacznij gotować', 'Zmień porcje'] } },
  { intent_key: 'show_steps', locale: 'ro', variant: 1, response_type: 'text', text_template: "Iată pașii de gătit pentru {recipeTitle}:", payload: { quick_replies: ['Începe să gătești', 'Ajustează porțiile'] } },
  { intent_key: 'show_steps', locale: 'de', variant: 1, response_type: 'text', text_template: "Hier sind die Kochschritte für {recipeTitle}:", payload: { quick_replies: ['Kochen starten', 'Portionen anpassen'] } },
  { intent_key: 'show_steps', locale: 'es', variant: 1, response_type: 'text', text_template: "Aquí están los pasos para cocinar {recipeTitle}:", payload: { quick_replies: ['Empezar a cocinar', 'Ajustar porciones'] } },
  { intent_key: 'show_steps', locale: 'it', variant: 1, response_type: 'text', text_template: "Ecco i passaggi per cucinare {recipeTitle}:", payload: { quick_replies: ['Inizia a cucinare', 'Regola porzioni'] } },
  { intent_key: 'show_steps', locale: 'fr', variant: 1, response_type: 'text', text_template: "Voici les étapes pour cuisiner {recipeTitle}:", payload: { quick_replies: ['Commencer à cuisiner', 'Ajuster portions'] } },

  // PANTRY ADD
  { intent_key: 'pantry_add', locale: 'en', variant: 1, response_type: 'text', text_template: "Added {qty} {unit} of {item} to your pantry!", payload: { quick_replies: ['Add more', 'View pantry', 'Find recipes'] } },
  { intent_key: 'pantry_add', locale: 'uk', variant: 1, response_type: 'text', text_template: "Додано {qty} {unit} {item} до холодильника!", payload: { quick_replies: ['Додати ще', 'Переглянути холодильник', 'Знайти рецепти'] } },
  { intent_key: 'pantry_add', locale: 'ru', variant: 1, response_type: 'text', text_template: "Добавлено {qty} {unit} {item} в холодильник!", payload: { quick_replies: ['Добавить ещё', 'Посмотреть холодильник', 'Найти рецепты'] } },
  { intent_key: 'pantry_add', locale: 'lt', variant: 1, response_type: 'text', text_template: "Pridėta {qty} {unit} {item} į šaldytuvą!", payload: { quick_replies: ['Pridėti daugiau', 'Peržiūrėti šaldytuvą', 'Rasti receptus'] } },
  { intent_key: 'pantry_add', locale: 'pl', variant: 1, response_type: 'text', text_template: "Dodano {qty} {unit} {item} do lodówki!", payload: { quick_replies: ['Dodaj więcej', 'Zobacz lodówkę', 'Znajdź przepisy'] } },
  { intent_key: 'pantry_add', locale: 'ro', variant: 1, response_type: 'text', text_template: "Am adăugat {qty} {unit} de {item} în frigider!", payload: { quick_replies: ['Adaugă mai mult', 'Vezi frigiderul', 'Găsește rețete'] } },
  { intent_key: 'pantry_add', locale: 'de', variant: 1, response_type: 'text', text_template: "{qty} {unit} {item} zum Kühlschrank hinzugefügt!", payload: { quick_replies: ['Mehr hinzufügen', 'Kühlschrank ansehen', 'Rezepte finden'] } },
  { intent_key: 'pantry_add', locale: 'es', variant: 1, response_type: 'text', text_template: "¡Añadido {qty} {unit} de {item} a la nevera!", payload: { quick_replies: ['Añadir más', 'Ver nevera', 'Buscar recetas'] } },
  { intent_key: 'pantry_add', locale: 'it', variant: 1, response_type: 'text', text_template: "Aggiunto {qty} {unit} di {item} al frigo!", payload: { quick_replies: ['Aggiungi altro', 'Vedi frigo', 'Trova ricette'] } },
  { intent_key: 'pantry_add', locale: 'fr', variant: 1, response_type: 'text', text_template: "Ajouté {qty} {unit} de {item} au frigo!", payload: { quick_replies: ['Ajouter plus', 'Voir frigo', 'Trouver recettes'] } },

  // PANTRY REMOVE
  { intent_key: 'pantry_remove', locale: 'en', variant: 1, response_type: 'text', text_template: "Removed {item} from your pantry.", payload: { quick_replies: ['View pantry', 'Add items'] } },
  { intent_key: 'pantry_remove', locale: 'uk', variant: 1, response_type: 'text', text_template: "Видалено {item} з холодильника.", payload: { quick_replies: ['Переглянути холодильник', 'Додати продукти'] } },
  { intent_key: 'pantry_remove', locale: 'ru', variant: 1, response_type: 'text', text_template: "Удалено {item} из холодильника.", payload: { quick_replies: ['Посмотреть холодильник', 'Добавить продукты'] } },
  { intent_key: 'pantry_remove', locale: 'lt', variant: 1, response_type: 'text', text_template: "Pašalinta {item} iš šaldytuvo.", payload: { quick_replies: ['Peržiūrėti šaldytuvą', 'Pridėti produktų'] } },
  { intent_key: 'pantry_remove', locale: 'pl', variant: 1, response_type: 'text', text_template: "Usunięto {item} z lodówki.", payload: { quick_replies: ['Zobacz lodówkę', 'Dodaj produkty'] } },
  { intent_key: 'pantry_remove', locale: 'ro', variant: 1, response_type: 'text', text_template: "Am șters {item} din frigider.", payload: { quick_replies: ['Vezi frigiderul', 'Adaugă produse'] } },
  { intent_key: 'pantry_remove', locale: 'de', variant: 1, response_type: 'text', text_template: "{item} aus dem Kühlschrank entfernt.", payload: { quick_replies: ['Kühlschrank ansehen', 'Produkte hinzufügen'] } },
  { intent_key: 'pantry_remove', locale: 'es', variant: 1, response_type: 'text', text_template: "Eliminado {item} de la nevera.", payload: { quick_replies: ['Ver nevera', 'Añadir productos'] } },
  { intent_key: 'pantry_remove', locale: 'it', variant: 1, response_type: 'text', text_template: "Rimosso {item} dal frigo.", payload: { quick_replies: ['Vedi frigo', 'Aggiungi prodotti'] } },
  { intent_key: 'pantry_remove', locale: 'fr', variant: 1, response_type: 'text', text_template: "Supprimé {item} du frigo.", payload: { quick_replies: ['Voir frigo', 'Ajouter produits'] } },

  // SHOPPING ADD
  { intent_key: 'shopping_add', locale: 'en', variant: 1, response_type: 'text', text_template: "Added {item} to your shopping list!", payload: { quick_replies: ['Add more', 'View list', 'Find recipes'] } },
  { intent_key: 'shopping_add', locale: 'uk', variant: 1, response_type: 'text', text_template: "Додано {item} до списку покупок!", payload: { quick_replies: ['Додати ще', 'Переглянути список', 'Знайти рецепти'] } },
  { intent_key: 'shopping_add', locale: 'ru', variant: 1, response_type: 'text', text_template: "Добавлено {item} в список покупок!", payload: { quick_replies: ['Добавить ещё', 'Посмотреть список', 'Найти рецепты'] } },
  { intent_key: 'shopping_add', locale: 'lt', variant: 1, response_type: 'text', text_template: "Pridėta {item} į pirkinių sąrašą!", payload: { quick_replies: ['Pridėti daugiau', 'Peržiūrėti sąrašą', 'Rasti receptus'] } },
  { intent_key: 'shopping_add', locale: 'pl', variant: 1, response_type: 'text', text_template: "Dodano {item} do listy zakupów!", payload: { quick_replies: ['Dodaj więcej', 'Zobacz listę', 'Znajdź przepisy'] } },
  { intent_key: 'shopping_add', locale: 'ro', variant: 1, response_type: 'text', text_template: "Am adăugat {item} la lista de cumpărături!", payload: { quick_replies: ['Adaugă mai mult', 'Vezi lista', 'Găsește rețete'] } },
  { intent_key: 'shopping_add', locale: 'de', variant: 1, response_type: 'text', text_template: "{item} zur Einkaufsliste hinzugefügt!", payload: { quick_replies: ['Mehr hinzufügen', 'Liste ansehen', 'Rezepte finden'] } },
  { intent_key: 'shopping_add', locale: 'es', variant: 1, response_type: 'text', text_template: "¡Añadido {item} a la lista de compras!", payload: { quick_replies: ['Añadir más', 'Ver lista', 'Buscar recetas'] } },
  { intent_key: 'shopping_add', locale: 'it', variant: 1, response_type: 'text', text_template: "Aggiunto {item} alla lista della spesa!", payload: { quick_replies: ['Aggiungi altro', 'Vedi lista', 'Trova ricette'] } },
  { intent_key: 'shopping_add', locale: 'fr', variant: 1, response_type: 'text', text_template: "Ajouté {item} à la liste de courses!", payload: { quick_replies: ['Ajouter plus', 'Voir liste', 'Trouver recettes'] } },

  // SHOPPING REMOVE
  { intent_key: 'shopping_remove', locale: 'en', variant: 1, response_type: 'text', text_template: "Removed {item} from your shopping list.", payload: { quick_replies: ['View list', 'Add items'] } },
  { intent_key: 'shopping_remove', locale: 'uk', variant: 1, response_type: 'text', text_template: "Видалено {item} зі списку покупок.", payload: { quick_replies: ['Переглянути список', 'Додати продукти'] } },
  { intent_key: 'shopping_remove', locale: 'ru', variant: 1, response_type: 'text', text_template: "Удалено {item} из списка покупок.", payload: { quick_replies: ['Посмотреть список', 'Добавить продукты'] } },

  // APPLY FILTERS
  { intent_key: 'apply_filters', locale: 'en', variant: 1, response_type: 'text', text_template: "Here are the available filters:", payload: { quick_replies: ['Vegan', 'Vegetarian', 'Gluten-free', 'Quick meals'] } },
  { intent_key: 'apply_filters', locale: 'uk', variant: 1, response_type: 'text', text_template: "Ось доступні фільтри:", payload: { quick_replies: ['Веганське', 'Вегетаріанське', 'Без глютену', 'Швидкі страви'] } },
  { intent_key: 'apply_filters', locale: 'ru', variant: 1, response_type: 'text', text_template: "Вот доступные фильтры:", payload: { quick_replies: ['Веганское', 'Вегетарианское', 'Без глютена', 'Быстрые блюда'] } },
  { intent_key: 'apply_filters', locale: 'lt', variant: 1, response_type: 'text', text_template: "Štai galimi filtrai:", payload: { quick_replies: ['Veganiška', 'Vegetariška', 'Be glitimo', 'Greiti patiekalai'] } },
  { intent_key: 'apply_filters', locale: 'pl', variant: 1, response_type: 'text', text_template: "Oto dostępne filtry:", payload: { quick_replies: ['Wegańskie', 'Wegetariańskie', 'Bezglutenowe', 'Szybkie dania'] } },
  { intent_key: 'apply_filters', locale: 'ro', variant: 1, response_type: 'text', text_template: "Iată filtrele disponibile:", payload: { quick_replies: ['Vegan', 'Vegetarian', 'Fără gluten', 'Mese rapide'] } },
  { intent_key: 'apply_filters', locale: 'de', variant: 1, response_type: 'text', text_template: "Hier sind die verfügbaren Filter:", payload: { quick_replies: ['Vegan', 'Vegetarisch', 'Glutenfrei', 'Schnelle Gerichte'] } },
  { intent_key: 'apply_filters', locale: 'es', variant: 1, response_type: 'text', text_template: "Aquí están los filtros disponibles:", payload: { quick_replies: ['Vegano', 'Vegetariano', 'Sin gluten', 'Comidas rápidas'] } },
  { intent_key: 'apply_filters', locale: 'it', variant: 1, response_type: 'text', text_template: "Ecco i filtri disponibili:", payload: { quick_replies: ['Vegano', 'Vegetariano', 'Senza glutine', 'Piatti veloci'] } },
  { intent_key: 'apply_filters', locale: 'fr', variant: 1, response_type: 'text', text_template: "Voici les filtres disponibles:", payload: { quick_replies: ['Végétalien', 'Végétarien', 'Sans gluten', 'Repas rapides'] } },

  // UPGRADE REQUIRED
  { intent_key: 'upgrade_required', locale: 'en', variant: 1, response_type: 'text', text_template: "This feature is available in Premium! Upgrade to unlock AI chat, meal planning, and personalized recommendations.", payload: { quick_replies: ['Upgrade', 'Find recipes', 'Help'] } },
  { intent_key: 'upgrade_required', locale: 'uk', variant: 1, response_type: 'text', text_template: "Ця функція доступна в Premium! Оновіться, щоб розблокувати AI-чат, планування харчування та персоналізовані рекомендації.", payload: { quick_replies: ['Оновити', 'Знайти рецепти', 'Допомога'] } },
  { intent_key: 'upgrade_required', locale: 'ru', variant: 1, response_type: 'text', text_template: "Эта функция доступна в Premium! Обновитесь, чтобы разблокировать AI-чат, планирование питания и персонализированные рекомендации.", payload: { quick_replies: ['Обновить', 'Найти рецепты', 'Помощь'] } },
  { intent_key: 'upgrade_required', locale: 'lt', variant: 1, response_type: 'text', text_template: "Ši funkcija prieinama Premium versijoje! Atnaujinkite, kad atrakintumėte AI pokalbius ir maitinimo planavimą.", payload: { quick_replies: ['Atnaujinti', 'Rasti receptus', 'Pagalba'] } },
  { intent_key: 'upgrade_required', locale: 'pl', variant: 1, response_type: 'text', text_template: "Ta funkcja jest dostępna w Premium! Ulepsz, aby odblokować czat AI i planowanie posiłków.", payload: { quick_replies: ['Ulepsz', 'Znajdź przepisy', 'Pomoc'] } },
  { intent_key: 'upgrade_required', locale: 'ro', variant: 1, response_type: 'text', text_template: "Această funcție este disponibilă în Premium! Fă upgrade pentru a debloca chat-ul AI și planificarea meselor.", payload: { quick_replies: ['Upgrade', 'Găsește rețete', 'Ajutor'] } },
  { intent_key: 'upgrade_required', locale: 'de', variant: 1, response_type: 'text', text_template: "Diese Funktion ist in Premium verfügbar! Upgrade, um AI-Chat und Essensplanung freizuschalten.", payload: { quick_replies: ['Upgrade', 'Rezepte finden', 'Hilfe'] } },
  { intent_key: 'upgrade_required', locale: 'es', variant: 1, response_type: 'text', text_template: "¡Esta función está disponible en Premium! Actualiza para desbloquear chat con IA y planificación de comidas.", payload: { quick_replies: ['Actualizar', 'Buscar recetas', 'Ayuda'] } },
  { intent_key: 'upgrade_required', locale: 'it', variant: 1, response_type: 'text', text_template: "Questa funzione è disponibile in Premium! Aggiorna per sbloccare chat AI e pianificazione pasti.", payload: { quick_replies: ['Aggiorna', 'Trova ricette', 'Aiuto'] } },
  { intent_key: 'upgrade_required', locale: 'fr', variant: 1, response_type: 'text', text_template: "Cette fonctionnalité est disponible en Premium! Mettez à niveau pour débloquer le chat IA et la planification des repas.", payload: { quick_replies: ['Mettre à niveau', 'Trouver recettes', 'Aide'] } },

  // FALLBACK
  { intent_key: 'fallback', locale: 'en', variant: 1, response_type: 'text', text_template: "I'm not sure I understand. Try asking me to find recipes, add items to your pantry, or get cooking tips!", payload: { quick_replies: ['Find recipes', 'Add to pantry', 'Help'] } },
  { intent_key: 'fallback', locale: 'uk', variant: 1, response_type: 'text', text_template: "Не зовсім розумію. Спробуй попросити мене знайти рецепти, додати продукти до холодильника або отримати поради!", payload: { quick_replies: ['Знайти рецепти', 'Додати до холодильника', 'Допомога'] } },
  { intent_key: 'fallback', locale: 'ru', variant: 1, response_type: 'text', text_template: "Не совсем понимаю. Попробуй попросить меня найти рецепты, добавить продукты в холодильник или получить советы!", payload: { quick_replies: ['Найти рецепты', 'Добавить в холодильник', 'Помощь'] } },
  { intent_key: 'fallback', locale: 'lt', variant: 1, response_type: 'text', text_template: "Nelabai suprantu. Pabandyk paprašyti manęs rasti receptus arba pridėti produktų į šaldytuvą!", payload: { quick_replies: ['Rasti receptus', 'Pridėti į šaldytuvą', 'Pagalba'] } },
  { intent_key: 'fallback', locale: 'pl', variant: 1, response_type: 'text', text_template: "Nie do końca rozumiem. Spróbuj poprosić mnie o znalezienie przepisów lub dodanie produktów do lodówki!", payload: { quick_replies: ['Znajdź przepisy', 'Dodaj do lodówki', 'Pomoc'] } },
  { intent_key: 'fallback', locale: 'ro', variant: 1, response_type: 'text', text_template: "Nu sunt sigur că înțeleg. Încearcă să mă rogi să găsesc rețete sau să adaug produse în frigider!", payload: { quick_replies: ['Găsește rețete', 'Adaugă în frigider', 'Ajutor'] } },
  { intent_key: 'fallback', locale: 'de', variant: 1, response_type: 'text', text_template: "Ich bin mir nicht sicher, ob ich verstehe. Frag mich nach Rezepten oder füge Produkte zum Kühlschrank hinzu!", payload: { quick_replies: ['Rezepte finden', 'Zum Kühlschrank', 'Hilfe'] } },
  { intent_key: 'fallback', locale: 'es', variant: 1, response_type: 'text', text_template: "No estoy seguro de entender. ¡Intenta pedirme que busque recetas o añada productos a la nevera!", payload: { quick_replies: ['Buscar recetas', 'Añadir a nevera', 'Ayuda'] } },
  { intent_key: 'fallback', locale: 'it', variant: 1, response_type: 'text', text_template: "Non sono sicuro di capire. Prova a chiedermi di trovare ricette o aggiungere prodotti al frigo!", payload: { quick_replies: ['Trova ricette', 'Aggiungi al frigo', 'Aiuto'] } },
  { intent_key: 'fallback', locale: 'fr', variant: 1, response_type: 'text', text_template: "Je ne suis pas sûr de comprendre. Essaie de me demander de trouver des recettes ou d'ajouter des produits au frigo!", payload: { quick_replies: ['Trouver recettes', 'Ajouter au frigo', 'Aide'] } },

  // SET SERVINGS
  { intent_key: 'set_servings', locale: 'en', variant: 1, response_type: 'text', text_template: "Updated to {qty} servings. Ingredients have been adjusted.", payload: { quick_replies: ['Show ingredients', 'Start cooking'] } },
  { intent_key: 'set_servings', locale: 'uk', variant: 1, response_type: 'text', text_template: "Оновлено до {qty} порцій. Інгредієнти скориговано.", payload: { quick_replies: ['Показати інгредієнти', 'Почати готувати'] } },
  { intent_key: 'set_servings', locale: 'ru', variant: 1, response_type: 'text', text_template: "Обновлено до {qty} порций. Ингредиенты скорректированы.", payload: { quick_replies: ['Показать ингредиенты', 'Начать готовить'] } },

  // SUBSTITUTION
  { intent_key: 'substitution', locale: 'en', variant: 1, response_type: 'text', text_template: "Looking for substitutes... This feature works best with Premium for AI-powered suggestions.", payload: { quick_replies: ['Upgrade', 'Find recipes', 'Help'] } },
  { intent_key: 'substitution', locale: 'uk', variant: 1, response_type: 'text', text_template: "Шукаю заміни... Ця функція найкраще працює з Premium для AI-рекомендацій.", payload: { quick_replies: ['Оновити', 'Знайти рецепти', 'Допомога'] } },
  { intent_key: 'substitution', locale: 'ru', variant: 1, response_type: 'text', text_template: "Ищу замены... Эта функция лучше работает с Premium для AI-рекомендаций.", payload: { quick_replies: ['Обновить', 'Найти рецепты', 'Помощь'] } },

  // STORAGE TIPS
  { intent_key: 'storage_tips', locale: 'en', variant: 1, response_type: 'text', text_template: "Here are some storage tips for {item}. For personalized advice, try Premium!", payload: { quick_replies: ['Upgrade', 'Find recipes', 'Help'] } },
  { intent_key: 'storage_tips', locale: 'uk', variant: 1, response_type: 'text', text_template: "Ось поради зберігання для {item}. Для персоналізованих порад спробуй Premium!", payload: { quick_replies: ['Оновити', 'Знайти рецепти', 'Допомога'] } },
  { intent_key: 'storage_tips', locale: 'ru', variant: 1, response_type: 'text', text_template: "Вот советы по хранению для {item}. Для персонализированных советов попробуй Premium!", payload: { quick_replies: ['Обновить', 'Найти рецепты', 'Помощь'] } },
  { intent_key: 'storage_tips', locale: 'lt', variant: 1, response_type: 'text', text_template: "Štai laikymo patarimai {item}. Daugiau patarimų - Premium!", payload: { quick_replies: ['Atnaujinti', 'Rasti receptus', 'Pagalba'] } },
  { intent_key: 'storage_tips', locale: 'pl', variant: 1, response_type: 'text', text_template: "Oto porady dotyczące przechowywania {item}. Więcej porad w Premium!", payload: { quick_replies: ['Ulepsz', 'Znajdź przepisy', 'Pomoc'] } },
  { intent_key: 'storage_tips', locale: 'ro', variant: 1, response_type: 'text', text_template: "Iată sfaturi de păstrare pentru {item}. Pentru sfaturi personalizate, încearcă Premium!", payload: { quick_replies: ['Upgrade', 'Găsește rețete', 'Ajutor'] } },
  { intent_key: 'storage_tips', locale: 'de', variant: 1, response_type: 'text', text_template: "Hier sind Lagerungstipps für {item}. Für personalisierte Tipps, probiere Premium!", payload: { quick_replies: ['Upgrade', 'Rezepte finden', 'Hilfe'] } },
  { intent_key: 'storage_tips', locale: 'es', variant: 1, response_type: 'text', text_template: "Aquí tienes consejos de almacenamiento para {item}. Para consejos personalizados, prueba Premium!", payload: { quick_replies: ['Actualizar', 'Buscar recetas', 'Ayuda'] } },
  { intent_key: 'storage_tips', locale: 'it', variant: 1, response_type: 'text', text_template: "Ecco i consigli di conservazione per {item}. Per consigli personalizzati, prova Premium!", payload: { quick_replies: ['Aggiorna', 'Trova ricette', 'Aiuto'] } },
  { intent_key: 'storage_tips', locale: 'fr', variant: 1, response_type: 'text', text_template: "Voici des conseils de conservation pour {item}. Pour des conseils personnalisés, essaie Premium!", payload: { quick_replies: ['Mettre à niveau', 'Trouver recettes', 'Aide'] } },

  // NUTRITION LOOKUP
  { intent_key: 'nutrition_lookup', locale: 'en', variant: 1, response_type: 'text', text_template: "Nutrition info for {item}. For detailed analysis, upgrade to Premium!", payload: { quick_replies: ['Upgrade', 'Find recipes', 'Help'] } },
  { intent_key: 'nutrition_lookup', locale: 'uk', variant: 1, response_type: 'text', text_template: "Інформація про калорійність {item}. Для детального аналізу оновіться до Premium!", payload: { quick_replies: ['Оновити', 'Знайти рецепти', 'Допомога'] } },
  { intent_key: 'nutrition_lookup', locale: 'ru', variant: 1, response_type: 'text', text_template: "Информация о калорийности {item}. Для детального анализа обновитесь до Premium!", payload: { quick_replies: ['Обновить', 'Найти рецепты', 'Помощь'] } },

  // UNIT CONVERT
  { intent_key: 'unit_convert', locale: 'en', variant: 1, response_type: 'text', text_template: "Converting {qty} {unit}...", payload: { quick_replies: ['Find recipes', 'Help'] } },
  { intent_key: 'unit_convert', locale: 'uk', variant: 1, response_type: 'text', text_template: "Конвертую {qty} {unit}...", payload: { quick_replies: ['Знайти рецепти', 'Допомога'] } },
  { intent_key: 'unit_convert', locale: 'ru', variant: 1, response_type: 'text', text_template: "Конвертирую {qty} {unit}...", payload: { quick_replies: ['Найти рецепты', 'Помощь'] } },
];

// ============================================================================
// LEXICON (units, verbs, diet terms)
// ============================================================================

interface LexiconDef {
  locale: Locale;
  term_type: string;
  canonical: string;
  aliases: string[];
  meta?: Record<string, unknown>;
}

const LEXICON: LexiconDef[] = [
  // UNITS - English
  { locale: 'en', term_type: 'unit', canonical: 'g', aliases: ['gram', 'grams'] },
  { locale: 'en', term_type: 'unit', canonical: 'kg', aliases: ['kilogram', 'kilograms', 'kilo'] },
  { locale: 'en', term_type: 'unit', canonical: 'ml', aliases: ['milliliter', 'milliliters', 'millilitre'] },
  { locale: 'en', term_type: 'unit', canonical: 'l', aliases: ['liter', 'liters', 'litre', 'litres'] },
  { locale: 'en', term_type: 'unit', canonical: 'tbsp', aliases: ['tablespoon', 'tablespoons', 'tbs'] },
  { locale: 'en', term_type: 'unit', canonical: 'tsp', aliases: ['teaspoon', 'teaspoons'] },
  { locale: 'en', term_type: 'unit', canonical: 'cup', aliases: ['cups'] },
  { locale: 'en', term_type: 'unit', canonical: 'pcs', aliases: ['piece', 'pieces', 'pc', 'item', 'items'] },

  // UNITS - Ukrainian
  { locale: 'uk', term_type: 'unit', canonical: 'г', aliases: ['грам', 'грами', 'грамів'] },
  { locale: 'uk', term_type: 'unit', canonical: 'кг', aliases: ['кілограм', 'кілограми', 'кілограмів', 'кіло'] },
  { locale: 'uk', term_type: 'unit', canonical: 'мл', aliases: ['мілілітр', 'мілілітри', 'мілілітрів'] },
  { locale: 'uk', term_type: 'unit', canonical: 'л', aliases: ['літр', 'літри', 'літрів'] },
  { locale: 'uk', term_type: 'unit', canonical: 'ст.л.', aliases: ['столова ложка', 'столових ложок'] },
  { locale: 'uk', term_type: 'unit', canonical: 'ч.л.', aliases: ['чайна ложка', 'чайних ложок'] },
  { locale: 'uk', term_type: 'unit', canonical: 'шт', aliases: ['штука', 'штуки', 'штук'] },

  // UNITS - Russian
  { locale: 'ru', term_type: 'unit', canonical: 'г', aliases: ['грамм', 'граммы', 'граммов'] },
  { locale: 'ru', term_type: 'unit', canonical: 'кг', aliases: ['килограмм', 'килограммы', 'килограммов', 'кило'] },
  { locale: 'ru', term_type: 'unit', canonical: 'мл', aliases: ['миллилитр', 'миллилитры', 'миллилитров'] },
  { locale: 'ru', term_type: 'unit', canonical: 'л', aliases: ['литр', 'литры', 'литров'] },
  { locale: 'ru', term_type: 'unit', canonical: 'ст.л.', aliases: ['столовая ложка', 'столовых ложек'] },
  { locale: 'ru', term_type: 'unit', canonical: 'ч.л.', aliases: ['чайная ложка', 'чайных ложек'] },
  { locale: 'ru', term_type: 'unit', canonical: 'шт', aliases: ['штука', 'штуки', 'штук'] },

  // UNITS - German
  { locale: 'de', term_type: 'unit', canonical: 'g', aliases: ['gramm'] },
  { locale: 'de', term_type: 'unit', canonical: 'kg', aliases: ['kilogramm', 'kilo'] },
  { locale: 'de', term_type: 'unit', canonical: 'ml', aliases: ['milliliter'] },
  { locale: 'de', term_type: 'unit', canonical: 'l', aliases: ['liter'] },
  { locale: 'de', term_type: 'unit', canonical: 'EL', aliases: ['esslöffel'] },
  { locale: 'de', term_type: 'unit', canonical: 'TL', aliases: ['teelöffel'] },
  { locale: 'de', term_type: 'unit', canonical: 'stk', aliases: ['stück', 'stücke'] },

  // UNITS - Polish
  { locale: 'pl', term_type: 'unit', canonical: 'g', aliases: ['gram', 'gramy', 'gramów'] },
  { locale: 'pl', term_type: 'unit', canonical: 'kg', aliases: ['kilogram', 'kilogramy', 'kilogramów'] },
  { locale: 'pl', term_type: 'unit', canonical: 'ml', aliases: ['mililitr', 'mililitry', 'mililitrów'] },
  { locale: 'pl', term_type: 'unit', canonical: 'l', aliases: ['litr', 'litry', 'litrów'] },
  { locale: 'pl', term_type: 'unit', canonical: 'szt', aliases: ['sztuka', 'sztuki', 'sztuk'] },

  // UNITS - Spanish
  { locale: 'es', term_type: 'unit', canonical: 'g', aliases: ['gramo', 'gramos'] },
  { locale: 'es', term_type: 'unit', canonical: 'kg', aliases: ['kilogramo', 'kilogramos', 'kilo'] },
  { locale: 'es', term_type: 'unit', canonical: 'ml', aliases: ['mililitro', 'mililitros'] },
  { locale: 'es', term_type: 'unit', canonical: 'l', aliases: ['litro', 'litros'] },
  { locale: 'es', term_type: 'unit', canonical: 'cda', aliases: ['cucharada', 'cucharadas'] },
  { locale: 'es', term_type: 'unit', canonical: 'cdta', aliases: ['cucharadita', 'cucharaditas'] },
  { locale: 'es', term_type: 'unit', canonical: 'ud', aliases: ['unidad', 'unidades'] },

  // UNITS - French
  { locale: 'fr', term_type: 'unit', canonical: 'g', aliases: ['gramme', 'grammes'] },
  { locale: 'fr', term_type: 'unit', canonical: 'kg', aliases: ['kilogramme', 'kilogrammes', 'kilo'] },
  { locale: 'fr', term_type: 'unit', canonical: 'ml', aliases: ['millilitre', 'millilitres'] },
  { locale: 'fr', term_type: 'unit', canonical: 'l', aliases: ['litre', 'litres'] },
  { locale: 'fr', term_type: 'unit', canonical: 'c.s.', aliases: ['cuillère à soupe', 'cuillères à soupe'] },
  { locale: 'fr', term_type: 'unit', canonical: 'c.c.', aliases: ['cuillère à café', 'cuillères à café'] },
  { locale: 'fr', term_type: 'unit', canonical: 'pce', aliases: ['pièce', 'pièces'] },

  // UNITS - Italian
  { locale: 'it', term_type: 'unit', canonical: 'g', aliases: ['grammo', 'grammi'] },
  { locale: 'it', term_type: 'unit', canonical: 'kg', aliases: ['chilogrammo', 'chilogrammi', 'chilo'] },
  { locale: 'it', term_type: 'unit', canonical: 'ml', aliases: ['millilitro', 'millilitri'] },
  { locale: 'it', term_type: 'unit', canonical: 'l', aliases: ['litro', 'litri'] },
  { locale: 'it', term_type: 'unit', canonical: 'pz', aliases: ['pezzo', 'pezzi'] },

  // VERB_ADD - multilingual
  { locale: 'en', term_type: 'verb_add', canonical: 'add', aliases: ['put', 'insert', 'include'] },
  { locale: 'uk', term_type: 'verb_add', canonical: 'додай', aliases: ['додати', 'додаю', 'поклади', 'покласти'] },
  { locale: 'ru', term_type: 'verb_add', canonical: 'добавь', aliases: ['добавить', 'добавляю', 'положи', 'положить'] },
  { locale: 'lt', term_type: 'verb_add', canonical: 'pridėk', aliases: ['pridėti', 'įdėk', 'įdėti'] },
  { locale: 'pl', term_type: 'verb_add', canonical: 'dodaj', aliases: ['dodać', 'włóż', 'włożyć'] },
  { locale: 'ro', term_type: 'verb_add', canonical: 'adaugă', aliases: ['adăuga', 'pune', 'punere'] },
  { locale: 'de', term_type: 'verb_add', canonical: 'füge', aliases: ['hinzufügen', 'hinzu', 'lege'] },
  { locale: 'es', term_type: 'verb_add', canonical: 'añade', aliases: ['añadir', 'agrega', 'agregar', 'pon', 'poner'] },
  { locale: 'it', term_type: 'verb_add', canonical: 'aggiungi', aliases: ['aggiungere', 'metti', 'mettere'] },
  { locale: 'fr', term_type: 'verb_add', canonical: 'ajoute', aliases: ['ajouter', 'mets', 'mettre'] },

  // VERB_REMOVE - multilingual
  { locale: 'en', term_type: 'verb_remove', canonical: 'remove', aliases: ['delete', 'take out', 'take away'] },
  { locale: 'uk', term_type: 'verb_remove', canonical: 'видали', aliases: ['видалити', 'прибери', 'прибрати', 'забери'] },
  { locale: 'ru', term_type: 'verb_remove', canonical: 'удали', aliases: ['удалить', 'убери', 'убрать', 'забери'] },
  { locale: 'lt', term_type: 'verb_remove', canonical: 'pašalink', aliases: ['pašalinti', 'išimk', 'išimti'] },
  { locale: 'pl', term_type: 'verb_remove', canonical: 'usuń', aliases: ['usunąć', 'wyjmij', 'wyjąć'] },
  { locale: 'ro', term_type: 'verb_remove', canonical: 'șterge', aliases: ['șterge', 'elimină', 'scoate'] },
  { locale: 'de', term_type: 'verb_remove', canonical: 'entferne', aliases: ['entfernen', 'lösche', 'löschen'] },
  { locale: 'es', term_type: 'verb_remove', canonical: 'elimina', aliases: ['eliminar', 'quita', 'quitar', 'borra'] },
  { locale: 'it', term_type: 'verb_remove', canonical: 'rimuovi', aliases: ['rimuovere', 'togli', 'togliere', 'elimina'] },
  { locale: 'fr', term_type: 'verb_remove', canonical: 'supprime', aliases: ['supprimer', 'enlève', 'enlever', 'retire'] },

  // VERB_BUY - multilingual
  { locale: 'en', term_type: 'verb_buy', canonical: 'buy', aliases: ['purchase', 'get', 'need'] },
  { locale: 'uk', term_type: 'verb_buy', canonical: 'купи', aliases: ['купити', 'придбай', 'придбати'] },
  { locale: 'ru', term_type: 'verb_buy', canonical: 'купи', aliases: ['купить', 'приобрети', 'приобрести'] },
  { locale: 'lt', term_type: 'verb_buy', canonical: 'pirk', aliases: ['pirkti', 'nupirk'] },
  { locale: 'pl', term_type: 'verb_buy', canonical: 'kup', aliases: ['kupić', 'zakup'] },
  { locale: 'ro', term_type: 'verb_buy', canonical: 'cumpără', aliases: ['cumpăra'] },
  { locale: 'de', term_type: 'verb_buy', canonical: 'kaufe', aliases: ['kaufen', 'besorge'] },
  { locale: 'es', term_type: 'verb_buy', canonical: 'compra', aliases: ['comprar'] },
  { locale: 'it', term_type: 'verb_buy', canonical: 'compra', aliases: ['comprare', 'acquista'] },
  { locale: 'fr', term_type: 'verb_buy', canonical: 'achète', aliases: ['acheter'] },

  // DIET terms - English
  { locale: 'en', term_type: 'diet', canonical: 'vegan', aliases: ['plant-based', 'plant based'] },
  { locale: 'en', term_type: 'diet', canonical: 'vegetarian', aliases: ['veggie'] },
  { locale: 'en', term_type: 'diet', canonical: 'gluten-free', aliases: ['gluten free', 'no gluten', 'celiac'] },
  { locale: 'en', term_type: 'diet', canonical: 'dairy-free', aliases: ['dairy free', 'no dairy', 'lactose-free'] },
  { locale: 'en', term_type: 'diet', canonical: 'keto', aliases: ['ketogenic', 'low-carb', 'low carb'] },

  // DIET terms - Ukrainian
  { locale: 'uk', term_type: 'diet', canonical: 'веганське', aliases: ['веган', 'рослинне'] },
  { locale: 'uk', term_type: 'diet', canonical: 'вегетаріанське', aliases: ['вегетаріан'] },
  { locale: 'uk', term_type: 'diet', canonical: 'без глютену', aliases: ['безглютенове'] },
  { locale: 'uk', term_type: 'diet', canonical: 'без лактози', aliases: ['безлактозне'] },

  // DIET terms - Russian
  { locale: 'ru', term_type: 'diet', canonical: 'веганское', aliases: ['веган', 'растительное'] },
  { locale: 'ru', term_type: 'diet', canonical: 'вегетарианское', aliases: ['вегетарианец'] },
  { locale: 'ru', term_type: 'diet', canonical: 'без глютена', aliases: ['безглютеновое'] },
  { locale: 'ru', term_type: 'diet', canonical: 'без лактозы', aliases: ['безлактозное'] },

  // DIET terms - German
  { locale: 'de', term_type: 'diet', canonical: 'vegan', aliases: ['pflanzlich'] },
  { locale: 'de', term_type: 'diet', canonical: 'vegetarisch', aliases: ['veggie'] },
  { locale: 'de', term_type: 'diet', canonical: 'glutenfrei', aliases: ['ohne gluten'] },
  { locale: 'de', term_type: 'diet', canonical: 'laktosefrei', aliases: ['ohne laktose'] },

  // DIET terms - Polish
  { locale: 'pl', term_type: 'diet', canonical: 'wegańskie', aliases: ['wegan'] },
  { locale: 'pl', term_type: 'diet', canonical: 'wegetariańskie', aliases: ['wegetariańsk'] },
  { locale: 'pl', term_type: 'diet', canonical: 'bezglutenowe', aliases: ['bez glutenu'] },

  // DIET terms - Spanish
  { locale: 'es', term_type: 'diet', canonical: 'vegano', aliases: ['vegana'] },
  { locale: 'es', term_type: 'diet', canonical: 'vegetariano', aliases: ['vegetariana'] },
  { locale: 'es', term_type: 'diet', canonical: 'sin gluten', aliases: ['libre de gluten'] },

  // DIET terms - French
  { locale: 'fr', term_type: 'diet', canonical: 'végétalien', aliases: ['vegan', 'végane'] },
  { locale: 'fr', term_type: 'diet', canonical: 'végétarien', aliases: ['végétarienne'] },
  { locale: 'fr', term_type: 'diet', canonical: 'sans gluten', aliases: ['libre de gluten'] },

  // DIET terms - Italian
  { locale: 'it', term_type: 'diet', canonical: 'vegano', aliases: ['vegana'] },
  { locale: 'it', term_type: 'diet', canonical: 'vegetariano', aliases: ['vegetariana'] },
  { locale: 'it', term_type: 'diet', canonical: 'senza glutine', aliases: ['gluten free'] },
];

// ============================================================================
// FALLBACKS
// ============================================================================

interface FallbackDef {
  locale: Locale;
  text_template: string;
  quick_replies: string[];
}

const FALLBACKS: FallbackDef[] = [
  { locale: 'en', text_template: "I'm not sure I understand. Try asking me to find recipes, add items to your pantry, or get cooking tips!", quick_replies: ['Find recipes', 'Add to pantry', 'Help'] },
  { locale: 'uk', text_template: "Не зовсім розумію. Спробуй попросити мене знайти рецепти, додати продукти до холодильника або отримати поради!", quick_replies: ['Знайти рецепти', 'Додати до холодильника', 'Допомога'] },
  { locale: 'ru', text_template: "Не совсем понимаю. Попробуй попросить меня найти рецепты, добавить продукты в холодильник или получить советы!", quick_replies: ['Найти рецепты', 'Добавить в холодильник', 'Помощь'] },
  { locale: 'lt', text_template: "Nelabai suprantu. Pabandyk paprašyti manęs rasti receptus arba pridėti produktų į šaldytuvą!", quick_replies: ['Rasti receptus', 'Pridėti į šaldytuvą', 'Pagalba'] },
  { locale: 'pl', text_template: "Nie do końca rozumiem. Spróbuj poprosić mnie o znalezienie przepisów lub dodanie produktów do lodówki!", quick_replies: ['Znajdź przepisy', 'Dodaj do lodówki', 'Pomoc'] },
  { locale: 'ro', text_template: "Nu sunt sigur că înțeleg. Încearcă să mă rogi să găsesc rețete sau să adaug produse în frigider!", quick_replies: ['Găsește rețete', 'Adaugă în frigider', 'Ajutor'] },
  { locale: 'de', text_template: "Ich bin mir nicht sicher, ob ich verstehe. Frag mich nach Rezepten oder füge Produkte zum Kühlschrank hinzu!", quick_replies: ['Rezepte finden', 'Zum Kühlschrank', 'Hilfe'] },
  { locale: 'es', text_template: "No estoy seguro de entender. ¡Intenta pedirme que busque recetas o añada productos a la nevera!", quick_replies: ['Buscar recetas', 'Añadir a nevera', 'Ayuda'] },
  { locale: 'it', text_template: "Non sono sicuro di capire. Prova a chiedermi di trovare ricette o aggiungere prodotti al frigo!", quick_replies: ['Trova ricette', 'Aggiungi al frigo', 'Aiuto'] },
  { locale: 'fr', text_template: "Je ne suis pas sûr de comprendre. Essaie de me demander de trouver des recettes ou d'ajouter des produits au frigo!", quick_replies: ['Trouver recettes', 'Ajouter au frigo', 'Aide'] },
];

// ============================================================================
// MAIN SEED FUNCTION
// ============================================================================

async function seedIntents(): Promise<Map<string, string>> {
  console.log('Seeding intents...');
  const intentIdMap = new Map<string, string>();

  for (const intent of INTENTS) {
    const { data, error } = await supabase
      .from('holo_chat_intents')
      .upsert(
        {
          intent_key: intent.intent_key,
          category: intent.category,
          priority: intent.priority,
          action_type: intent.action_type,
          action_payload: intent.action_payload || {},
          is_enabled: true,
        },
        { onConflict: 'intent_key' }
      )
      .select('id, intent_key')
      .single();

    if (error) {
      console.error(`Error upserting intent ${intent.intent_key}:`, error.message);
    } else if (data) {
      intentIdMap.set(data.intent_key, data.id);
    }
  }

  console.log(`Seeded ${intentIdMap.size} intents`);
  return intentIdMap;
}

async function seedPatterns(intentIdMap: Map<string, string>): Promise<void> {
  console.log('Seeding patterns...');
  let count = 0;

  for (const pattern of PATTERNS) {
    const intentId = intentIdMap.get(pattern.intent_key);
    if (!intentId) {
      console.warn(`Intent not found for pattern: ${pattern.intent_key}`);
      continue;
    }

    const { error } = await supabase.from('holo_chat_patterns').upsert(
      {
        intent_id: intentId,
        locale: pattern.locale,
        match_type: pattern.match_type,
        pattern: pattern.pattern,
        weight: pattern.weight,
        is_case_sensitive: false,
        is_enabled: true,
      },
      { onConflict: 'intent_id,locale,match_type,pattern' }
    );

    if (error) {
      console.error(`Error upserting pattern ${pattern.pattern}:`, error.message);
    } else {
      count++;
    }
  }

  console.log(`Seeded ${count} patterns`);
}

async function seedResponses(intentIdMap: Map<string, string>): Promise<void> {
  console.log('Seeding responses...');
  let count = 0;

  // Combine base responses with kitchen redirect responses
  const allResponses = [...RESPONSES, ...KITCHEN_REDIRECT_RESPONSES];

  for (const response of allResponses) {
    const intentId = intentIdMap.get(response.intent_key);
    if (!intentId) {
      console.warn(`Intent not found for response: ${response.intent_key}`);
      continue;
    }

    const { error } = await supabase.from('holo_chat_responses').upsert(
      {
        intent_id: intentId,
        locale: response.locale,
        variant: response.variant,
        response_type: response.response_type,
        text_template: response.text_template,
        payload: response.payload || {},
        is_enabled: true,
      },
      { onConflict: 'intent_id,locale,variant' }
    );

    if (error) {
      console.error(`Error upserting response for ${response.intent_key}/${response.locale}:`, error.message);
    } else {
      count++;
    }
  }

  console.log(`Seeded ${count} responses`);
}

async function seedLexicon(): Promise<void> {
  console.log('Seeding lexicon...');
  let count = 0;

  for (const entry of LEXICON) {
    const { error } = await supabase.from('holo_chat_lexicon').upsert(
      {
        locale: entry.locale,
        term_type: entry.term_type,
        canonical: entry.canonical,
        aliases: entry.aliases,
        meta: entry.meta || {},
        is_enabled: true,
      },
      { onConflict: 'locale,term_type,canonical' }
    );

    if (error) {
      console.error(`Error upserting lexicon ${entry.canonical}:`, error.message);
    } else {
      count++;
    }
  }

  console.log(`Seeded ${count} lexicon entries`);
}

async function seedFallbacks(): Promise<void> {
  console.log('Seeding fallbacks...');
  let count = 0;

  for (const fallback of FALLBACKS) {
    const { error } = await supabase.from('holo_chat_fallbacks').upsert(
      {
        locale: fallback.locale,
        text_template: fallback.text_template,
        quick_replies: fallback.quick_replies,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'locale' }
    );

    if (error) {
      console.error(`Error upserting fallback for ${fallback.locale}:`, error.message);
    } else {
      count++;
    }
  }

  console.log(`Seeded ${count} fallbacks`);
}

async function syncIngredientsFromDB(): Promise<void> {
  console.log('Syncing ingredients from existing tables...');

  // Try to sync from ingredients table if it exists
  const { data: ingredients, error } = await supabase
    .from('ingredients')
    .select('name, name_en')
    .limit(500);

  if (error) {
    console.log('No ingredients table found or error:', error.message);
    return;
  }

  if (!ingredients || ingredients.length === 0) {
    console.log('No ingredients to sync');
    return;
  }

  let count = 0;
  for (const ing of ingredients) {
    const name = ing.name_en || ing.name;
    if (!name) continue;

    const { error: upsertError } = await supabase.from('holo_chat_lexicon').upsert(
      {
        locale: 'en',
        term_type: 'ingredient',
        canonical: name.toLowerCase(),
        aliases: [],
        meta: {},
        is_enabled: true,
      },
      { onConflict: 'locale,term_type,canonical', ignoreDuplicates: true }
    );

    if (!upsertError) count++;
  }

  console.log(`Synced ${count} ingredients from DB`);
}

async function main(): Promise<void> {
  console.log('='.repeat(60));
  console.log('HOLO BASIC CHAT SEED SCRIPT');
  console.log('='.repeat(60));

  try {
    const intentIdMap = await seedIntents();
    await seedPatterns(intentIdMap);
    await seedResponses(intentIdMap);
    await seedLexicon();
    await seedFallbacks();
    await syncIngredientsFromDB();

    console.log('='.repeat(60));
    console.log('SEED COMPLETE!');
    console.log('='.repeat(60));
  } catch (error) {
    console.error('Seed failed:', error);
    process.exit(1);
  }
}

main();
