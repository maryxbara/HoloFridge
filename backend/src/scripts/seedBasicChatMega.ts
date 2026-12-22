/**
 * MEGA Seed Script for Holo Basic Chat (No AI)
 * Comprehensive seed with 40+ intents, patterns, responses for all 10 locales
 * 
 * Run with: npx tsx src/scripts/seedBasicChatMega.ts
 */

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

const LOCALES = ['en', 'uk', 'lt', 'pl', 'ro', 'de', 'es', 'it', 'fr', 'ru'] as const;
type Locale = (typeof LOCALES)[number];

// ============================================================================
// INTENT DEFINITIONS (41 intents)
// ============================================================================

interface IntentDef {
  intent_key: string;
  category: string;
  priority: number;
  action_type: string;
  action_payload?: Record<string, unknown>;
  required_slots?: string[];
}

const INTENTS: IntentDef[] = [
  // SYSTEM (8)
  { intent_key: 'greeting', category: 'system', priority: 100, action_type: 'greeting' },
  { intent_key: 'help', category: 'system', priority: 95, action_type: 'help' },
  { intent_key: 'set_language', category: 'system', priority: 90, action_type: 'set_language' },
  { intent_key: 'show_filters', category: 'system', priority: 50, action_type: 'show_filters' },
  { intent_key: 'today_suggest', category: 'system', priority: 81, action_type: 'today_suggest' },
  { intent_key: 'off_topic_redirect', category: 'system', priority: 1, action_type: 'off_topic_redirect' },
  { intent_key: 'upgrade_required', category: 'system', priority: 2, action_type: 'upgrade_required' },
  { intent_key: 'fallback', category: 'system', priority: 0, action_type: 'fallback' },

  // PROFILE (7)
  { intent_key: 'show_profile', category: 'profile', priority: 40, action_type: 'show_profile' },
  { intent_key: 'set_servings', category: 'profile', priority: 60, action_type: 'update_profile_pref', required_slots: ['servings'] },
  { intent_key: 'set_diet_pref', category: 'profile', priority: 60, action_type: 'update_profile_pref', required_slots: ['diet'] },
  { intent_key: 'set_allergy', category: 'profile', priority: 60, action_type: 'update_profile_pref', required_slots: ['allergy'] },
  { intent_key: 'add_disliked', category: 'profile', priority: 60, action_type: 'update_profile_pref', required_slots: ['disliked'] },
  { intent_key: 'remove_disliked', category: 'profile', priority: 60, action_type: 'update_profile_pref', required_slots: ['disliked'] },
  { intent_key: 'set_cuisine_pref', category: 'profile', priority: 60, action_type: 'update_profile_pref', required_slots: ['cuisine'] },

  // INVENTORY (9)
  { intent_key: 'show_inventory', category: 'inventory', priority: 70, action_type: 'show_inventory' },
  { intent_key: 'show_expiring', category: 'inventory', priority: 72, action_type: 'show_expiring' },
  { intent_key: 'show_low_stock', category: 'inventory', priority: 71, action_type: 'show_low_stock' },
  { intent_key: 'pantry_add', category: 'inventory', priority: 85, action_type: 'pantry_add', required_slots: ['product'] },
  { intent_key: 'pantry_remove', category: 'inventory', priority: 84, action_type: 'pantry_remove', required_slots: ['product'] },
  { intent_key: 'pantry_update_qty', category: 'inventory', priority: 83, action_type: 'pantry_update_qty', required_slots: ['product'] },
  { intent_key: 'pantry_set_expiry', category: 'inventory', priority: 82, action_type: 'pantry_set_expiry', required_slots: ['product', 'date'] },
  { intent_key: 'pantry_move_location', category: 'inventory', priority: 81, action_type: 'pantry_move_location', required_slots: ['product', 'location'] },
  { intent_key: 'pantry_mark_used', category: 'inventory', priority: 80, action_type: 'pantry_mark_used', required_slots: ['product'] },

  // SHOPPING (6)
  { intent_key: 'show_shopping', category: 'shopping', priority: 70, action_type: 'show_shopping' },
  { intent_key: 'shopping_add', category: 'shopping', priority: 83, action_type: 'shopping_add', required_slots: ['product'] },
  { intent_key: 'shopping_remove', category: 'shopping', priority: 82, action_type: 'shopping_remove', required_slots: ['product'] },
  { intent_key: 'shopping_update_qty', category: 'shopping', priority: 81, action_type: 'shopping_update_qty', required_slots: ['product'] },
  { intent_key: 'shopping_mark_bought', category: 'shopping', priority: 80, action_type: 'shopping_mark_bought', required_slots: ['product'] },
  { intent_key: 'shopping_clear', category: 'shopping', priority: 60, action_type: 'shopping_clear' },

  // RECIPES (11)
  { intent_key: 'suggest_from_inventory', category: 'recipes', priority: 86, action_type: 'suggest_from_inventory' },
  { intent_key: 'suggest_expiring_recipes', category: 'recipes', priority: 87, action_type: 'suggest_expiring_recipes' },
  { intent_key: 'search_by_ingredients', category: 'recipes', priority: 80, action_type: 'search_recipes', action_payload: { mode: 'ingredients' }, required_slots: ['ingredients'] },
  { intent_key: 'search_by_name', category: 'recipes', priority: 79, action_type: 'search_recipes', action_payload: { mode: 'name' }, required_slots: ['query'] },
  { intent_key: 'open_recipe', category: 'recipes', priority: 75, action_type: 'open_recipe' },
  { intent_key: 'show_steps', category: 'recipes', priority: 74, action_type: 'show_steps' },
  { intent_key: 'show_ingredients', category: 'recipes', priority: 73, action_type: 'show_ingredients' },
  { intent_key: 'show_nutrition', category: 'recipes', priority: 72, action_type: 'show_nutrition' },
  { intent_key: 'set_servings_recipe', category: 'recipes', priority: 71, action_type: 'set_servings' },
  { intent_key: 'add_recipe_ingredients_to_shopping', category: 'recipes', priority: 70, action_type: 'add_recipe_ingredients_to_shopping' },
  { intent_key: 'add_missing_to_shopping', category: 'recipes', priority: 69, action_type: 'add_missing_to_shopping' },
];

// ============================================================================
// PATTERNS - imported from separate file for maintainability
// ============================================================================

import { PATTERNS } from './seedMegaPatterns.js';
import { RESPONSES } from './seedMegaResponses.js';
import { LEXICON } from './seedMegaLexicon.js';

// ============================================================================
// QUICK REPLIES PER LOCALE
// ============================================================================

const QUICK_REPLIES: Record<Locale, string[]> = {
  en: ['Find recipes', 'From my products', 'Expiring soon', 'Shopping list', 'Help'],
  uk: ['Знайти рецепти', 'З моїх продуктів', 'Скоро зіпсується', 'Список покупок', 'Допомога'],
  lt: ['Rasti receptus', 'Iš mano produktų', 'Greitai baigsis', 'Pirkinių sąrašas', 'Pagalba'],
  pl: ['Znajdź przepisy', 'Z moich produktów', 'Wkrótce się zepsuje', 'Lista zakupów', 'Pomoc'],
  ro: ['Găsește rețete', 'Din produsele mele', 'Expiră curând', 'Lista de cumpărături', 'Ajutor'],
  de: ['Rezepte finden', 'Aus meinen Produkten', 'Läuft bald ab', 'Einkaufsliste', 'Hilfe'],
  es: ['Buscar recetas', 'Con mis productos', 'Caduca pronto', 'Lista de compras', 'Ayuda'],
  it: ['Trova ricette', 'Dai miei prodotti', 'Scade presto', 'Lista della spesa', 'Aiuto'],
  fr: ['Trouver des recettes', 'Avec mes produits', 'Expire bientôt', 'Liste de courses', 'Aide'],
  ru: ['Найти рецепты', 'Из моих продуктов', 'Скоро испортится', 'Список покупок', 'Помощь'],
};

// ============================================================================
// FALLBACKS PER LOCALE
// ============================================================================

const FALLBACKS: Record<Locale, { text: string; quick_replies: string[] }> = {
  en: {
    text: "I didn't quite catch that. Try asking about recipes, your inventory, or shopping list!",
    quick_replies: QUICK_REPLIES.en,
  },
  uk: {
    text: 'Не зовсім зрозумів. Спробуй запитати про рецепти, твої продукти або список покупок!',
    quick_replies: QUICK_REPLIES.uk,
  },
  lt: {
    text: 'Nesupratau. Pabandyk paklausti apie receptus, savo produktus ar pirkinių sąrašą!',
    quick_replies: QUICK_REPLIES.lt,
  },
  pl: {
    text: 'Nie do końca zrozumiałem. Spróbuj zapytać o przepisy, swoje produkty lub listę zakupów!',
    quick_replies: QUICK_REPLIES.pl,
  },
  ro: {
    text: 'Nu am înțeles. Încearcă să întrebi despre rețete, produsele tale sau lista de cumpărături!',
    quick_replies: QUICK_REPLIES.ro,
  },
  de: {
    text: 'Das habe ich nicht verstanden. Frag nach Rezepten, deinen Produkten oder der Einkaufsliste!',
    quick_replies: QUICK_REPLIES.de,
  },
  es: {
    text: 'No entendí bien. ¡Pregunta sobre recetas, tus productos o la lista de compras!',
    quick_replies: QUICK_REPLIES.es,
  },
  it: {
    text: 'Non ho capito. Prova a chiedere di ricette, i tuoi prodotti o la lista della spesa!',
    quick_replies: QUICK_REPLIES.it,
  },
  fr: {
    text: "Je n'ai pas compris. Essaie de demander des recettes, tes produits ou la liste de courses!",
    quick_replies: QUICK_REPLIES.fr,
  },
  ru: {
    text: 'Не совсем понял. Попробуй спросить о рецептах, твоих продуктах или списке покупок!',
    quick_replies: QUICK_REPLIES.ru,
  },
};

// ============================================================================
// SEED FUNCTIONS
// ============================================================================

async function seedIntents(): Promise<Map<string, string>> {
  console.log('Seeding intents...');
  const intentIdMap = new Map<string, string>();

  for (const intent of INTENTS) {
    // Note: required_slots column may not exist yet - only include if migration has been run
    const intentData: Record<string, unknown> = {
      intent_key: intent.intent_key,
      category: intent.category,
      priority: intent.priority,
      action_type: intent.action_type,
      action_payload: intent.action_payload || {},
      is_enabled: true,
    };

    const { data, error } = await supabase
      .from('holo_chat_intents')
      .upsert(intentData, { onConflict: 'intent_key' })
      .select('id, intent_key')
      .single();

    if (error) {
      console.error(`Error seeding intent ${intent.intent_key}:`, error.message);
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
      console.error(`Error seeding pattern ${pattern.pattern}:`, error.message);
    } else {
      count++;
    }
  }

  console.log(`Seeded ${count} patterns`);
}

async function seedResponses(intentIdMap: Map<string, string>): Promise<void> {
  console.log('Seeding responses...');
  let count = 0;

  for (const response of RESPONSES) {
    const intentId = intentIdMap.get(response.intent_key);
    if (!intentId) {
      console.warn(`Intent not found for response: ${response.intent_key}`);
      continue;
    }

    const quickReplies = response.quick_replies || QUICK_REPLIES[response.locale as Locale] || QUICK_REPLIES.en;

    const { error } = await supabase.from('holo_chat_responses').upsert(
      {
        intent_id: intentId,
        locale: response.locale,
        variant: response.variant || 1,
        response_type: 'text',
        text_template: response.text,
        payload: { quick_replies: quickReplies },
        is_enabled: true,
      },
      { onConflict: 'intent_id,locale,variant' }
    );

    if (error) {
      console.error(`Error seeding response for ${response.intent_key}:`, error.message);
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
        aliases: entry.aliases || [],
        meta: entry.meta || {},
        is_enabled: true,
      },
      { onConflict: 'locale,term_type,canonical' }
    );

    if (error) {
      console.error(`Error seeding lexicon ${entry.canonical}:`, error.message);
    } else {
      count++;
    }
  }

  console.log(`Seeded ${count} lexicon entries`);
}

async function seedFallbacks(): Promise<void> {
  console.log('Seeding fallbacks...');

  for (const locale of LOCALES) {
    const fallback = FALLBACKS[locale];
    const { error } = await supabase.from('holo_chat_fallbacks').upsert(
      {
        locale,
        text_template: fallback.text,
        quick_replies: fallback.quick_replies,
      },
      { onConflict: 'locale' }
    );

    if (error) {
      console.error(`Error seeding fallback for ${locale}:`, error.message);
    }
  }

  console.log(`Seeded ${LOCALES.length} fallbacks`);
}

// ============================================================================
// MAIN
// ============================================================================

async function main(): Promise<void> {
  console.log('Starting MEGA seed...');
  console.log('='.repeat(50));

  try {
    const intentIdMap = await seedIntents();
    await seedPatterns(intentIdMap);
    await seedResponses(intentIdMap);
    await seedLexicon();
    await seedFallbacks();

    console.log('='.repeat(50));
    console.log('MEGA seed completed successfully!');
  } catch (error) {
    console.error('Seed failed:', error);
    process.exit(1);
  }
}

main();
