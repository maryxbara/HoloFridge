/**
 * Generate Comprehensive Holo Responses Database
 * 
 * This script uses GPT to generate a huge base of interactive Holo responses
 * for all languages, personalities, and topics.
 * 
 * Usage: npm run generate-holo-responses
 */

import { OpenAI } from 'openai';
import { supabase } from '../config/supabase.js';
import { env } from '../config/env.js';

const openai = new OpenAI({
  apiKey: env.OPENAI_API_KEY,
});

const LANGUAGES = ['en', 'ua', 'ro', 'pl', 'de', 'es', 'it', 'fr', 'ru', 'lt'] as const;
const PERSONALITIES = ['happy', 'caring', 'funny', 'serious', 'inspired'] as const;

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  ua: 'Ukrainian',
  ro: 'Romanian',
  pl: 'Polish',
  de: 'German',
  es: 'Spanish',
  it: 'Italian',
  fr: 'French',
  ru: 'Russian',
  lt: 'Lithuanian',
};

const INTENT_CATEGORIES = [
  'recipe',
  'expiring',
  'shopping',
  'storage',
  'cooking',
  'nutrition',
  'meal_planning',
  'waste',
  'greeting',
  'help',
  'general',
] as const;

// Comprehensive question templates for each category
const QUESTION_TEMPLATES: Record<string, string[]> = {
  recipe: [
    'what can i cook',
    'recipe',
    'what should i make',
    'cooking ideas',
    'meal suggestions',
    'what to cook',
    'dinner ideas',
    'lunch ideas',
    'breakfast ideas',
    'snack ideas',
    'make with',
    'cook with',
    'recipe for',
    'how to make',
    'cooking recipe',
  ],
  expiring: [
    'what expires',
    'expiring soon',
    'expires soon',
    'going bad',
    'use first',
    'expiry',
    'expiration',
    'about to expire',
    'expiring items',
    'what expires today',
    'what expires tomorrow',
    'expiring food',
  ],
  shopping: [
    'shopping list',
    'what to buy',
    'grocery list',
    'shopping',
    'need to buy',
    'what should i buy',
    'groceries',
    'add to shopping',
    'shopping suggestions',
  ],
  storage: [
    'how to store',
    'storage',
    'where to keep',
    'fridge',
    'freezer',
    'pantry',
    'how long',
    'preserve',
    'keep fresh',
    'storage tips',
  ],
  cooking: [
    'how to cook',
    'cooking technique',
    'how to bake',
    'how to fry',
    'how to roast',
    'cooking method',
    'cooking tips',
    'cooking advice',
  ],
  nutrition: [
    'nutrition',
    'healthy',
    'calories',
    'protein',
    'vitamins',
    'diet',
    'allergy',
    'allergies',
    'dietary',
  ],
  meal_planning: [
    'meal plan',
    'plan meals',
    'weekly plan',
    'meal prep',
    'planning',
    'weekly meals',
  ],
  waste: [
    'reduce waste',
    'food waste',
    'leftovers',
    'save food',
    'waste reduction',
    'throw away',
  ],
  greeting: [
    'hello',
    'hi',
    'hey',
    'good morning',
    'good afternoon',
    'good evening',
    'greetings',
  ],
  help: [
    'help',
    'what can you do',
    'capabilities',
    'features',
    'how do you work',
    'what can you help',
  ],
  general: [
    'thanks',
    'thank you',
    'appreciate',
    'okay',
    'ok',
    'yes',
    'no',
    'maybe',
  ],
};

interface GeneratedResponse {
  question_patterns: string[];
  intent_category: string;
  response_text: string;
  suggestions?: Array<{ text: string; action: string }>;
  quick_actions?: Array<{ label: string; type: string }>;
  follow_up_questions?: Array<{ question: string; category: string }>;
  priority: number;
  requires_inventory: boolean;
  requires_expiring: boolean;
}

async function generateResponseForCategory(
  category: string,
  language: string,
  personality: string,
  questions: string[]
): Promise<GeneratedResponse[]> {
  const languageName = LANGUAGE_NAMES[language];
  
  const personalityPrompts: Record<string, string> = {
    happy: 'Be calm, positive, and encouraging. Use a pleasant, professional tone.',
    caring: 'Be supportive, thoughtful, and gentle. Show quiet care for the user\'s needs.',
    funny: 'Be witty and clever with subtle humor. Keep it engaging but not silly.',
    serious: 'Be efficient, professional, and direct. Provide clear, actionable guidance.',
    inspired: 'Be creative and motivational. Help users discover culinary possibilities with calm confidence.',
  };

  const systemPrompt = `You are Holo, a calm and intelligent kitchen assistant. Generate INTERACTIVE and USEFUL responses in ${languageName} with a ${personality} personality.

${personalityPrompts[personality]}

CRITICAL REQUIREMENTS:
1. Responses must be INTERACTIVE - include actionable suggestions and follow-up questions
2. Make responses USEFUL - provide practical, actionable information
3. Keep responses CONCISE - 2-4 sentences maximum
4. Use emojis SPARINGLY - maximum 1-2 per response, only when relevant
5. Include CONTEXTUAL suggestions based on the category
6. Make follow-up questions ENGAGING and RELEVANT

For each question pattern, create:
1. A helpful, concise response (2-4 sentences) that directly answers the question
2. 2-3 suggested follow-up actions (e.g., "Show recipes", "Check inventory", "View shopping list")
3. 2-3 quick action buttons with clear labels (e.g., "View Recipes", "Check Expiring Items", "Add to Shopping List")
4. 2-3 contextual follow-up questions that help the user continue the conversation

INTERACTIVE ELEMENTS:
- Suggestions should be actionable (e.g., "Show recipes using your ingredients")
- Quick actions should be clear and specific (e.g., "View Inventory" not just "Inventory")
- Follow-up questions should be natural and help guide the conversation

Category: ${category}
Language: ${languageName}
Personality: ${personality}

Return JSON object with "responses" array containing this structure:
{
  "responses": [
    {
      "question_patterns": ["pattern1", "pattern2", "pattern3"],
      "response_text": "Main response text here - make it interactive and useful!",
      "suggestions": [
        {"text": "Show recipes", "action": "recipes"},
        {"text": "Check inventory", "action": "inventory"}
      ],
      "quick_actions": [
        {"label": "View Recipes", "type": "recipes"},
        {"label": "Check Expiring Items", "type": "expiring"}
      ],
      "follow_up_questions": [
        {"question": "What expires soon?", "category": "expiring"},
        {"question": "What can I cook?", "category": "recipe"}
      ],
      "priority": 10,
      "requires_inventory": false,
      "requires_expiring": false
    }
  ]
}`;

  const userPrompt = `Generate responses for these question patterns:\n${questions.map(q => `- ${q}`).join('\n')}`;

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.7,
      response_format: { type: 'json_object' },
      max_tokens: 2000,
    });

    const content = completion.choices[0].message.content;
    if (!content) {
      throw new Error('Empty response from GPT');
    }

    // Parse JSON response
    const parsed = JSON.parse(content);
    
    // Handle different response formats
    let responses: any[] = [];
    if (Array.isArray(parsed)) {
      responses = parsed;
    } else if (parsed.responses && Array.isArray(parsed.responses)) {
      responses = parsed.responses;
    } else if (parsed.response) {
      responses = [parsed.response];
    } else {
      responses = [parsed];
    }
    
    return responses.map((r: any) => ({
      question_patterns: Array.isArray(r.question_patterns) ? r.question_patterns : [r.question_patterns || ''],
      intent_category: category,
      response_text: r.response_text || r.response || '',
      suggestions: r.suggestions || [],
      quick_actions: r.quick_actions || [],
      follow_up_questions: r.follow_up_questions || [],
      priority: r.priority || 5,
      requires_inventory: r.requires_inventory || false,
      requires_expiring: r.requires_expiring || false,
    }));
  } catch (error) {
    console.error(`Error generating responses for ${category}/${language}/${personality}:`, error);
    return [];
  }
}

async function insertResponses(responses: GeneratedResponse[], language: string, personality: string) {
  const inserts = responses.map(r => ({
    question_patterns: r.question_patterns,
    intent_category: r.intent_category,
    response_text: r.response_text,
    language,
    personality,
    suggestions: r.suggestions || null,
    quick_actions: r.quick_actions || null,
    follow_up_questions: r.follow_up_questions || null,
    priority: r.priority,
    requires_inventory: r.requires_inventory,
    requires_expiring: r.requires_expiring,
  }));

  const { error } = await supabase
    .from('holo_responses')
    .insert(inserts);

  if (error) {
    console.error(`Error inserting responses for ${language}/${personality}:`, error);
    throw error;
  }

  console.log(`✅ Inserted ${inserts.length} responses for ${language}/${personality}`);
}

async function generateAllResponses() {
  console.log('🚀 Starting Holo response generation...\n');

  let totalGenerated = 0;
  const batchSize = 3; // Process 3 categories at a time to avoid rate limits

  for (const language of LANGUAGES) {
    console.log(`\n📝 Generating responses for ${LANGUAGE_NAMES[language]}...`);
    
    for (const personality of PERSONALITIES) {
      console.log(`  Personality: ${personality}`);
      
      // Process categories in batches
      for (let i = 0; i < INTENT_CATEGORIES.length; i += batchSize) {
        const batch = INTENT_CATEGORIES.slice(i, i + batchSize);
        
        await Promise.all(
          batch.map(async (category) => {
            const questions = QUESTION_TEMPLATES[category] || [];
            if (questions.length === 0) {
              console.log(`    ⚠️  No questions for category: ${category}`);
              return;
            }

            console.log(`    Generating ${category}...`);
            const responses = await generateResponseForCategory(
              category,
              language,
              personality,
              questions
            );

            if (responses.length > 0) {
              await insertResponses(responses, language, personality);
              totalGenerated += responses.length;
            }

            // Rate limiting: wait between batches
            await new Promise(resolve => setTimeout(resolve, 2000));
          })
        );
      }
    }
  }

  console.log(`\n✅ Generation complete! Total responses: ${totalGenerated}`);
  console.log(`\n📊 Breakdown:`);
  console.log(`   Languages: ${LANGUAGES.length}`);
  console.log(`   Personalities: ${PERSONALITIES.length}`);
  console.log(`   Categories: ${INTENT_CATEGORIES.length}`);
  console.log(`   Total combinations: ${LANGUAGES.length * PERSONALITIES.length * INTENT_CATEGORIES.length}`);
}

// Run if executed directly
if (require.main === module) {
  generateAllResponses()
    .then(() => {
      console.log('\n✨ Done!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n❌ Error:', error);
      process.exit(1);
    });
}

export { generateAllResponses };

