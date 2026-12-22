/**
 * Chat Service
 * Holo assistant chat with multi-AI support and optimized performance
 */

import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { executeWithFallback, openai } from './aiService.js';
import { logAIServiceStatus } from '../config/aiConfig.js';
import { logger } from '../utils/logger.js';
import { detectChefModeRequest, executeChefMode, getChefModeDebugInfo } from './chefModeService.js';
import { detectBudgetRequest, requiresPremiumForBudget } from './budgetDetectionService.js';
import { budgetAIService, type BudgetRecipeRequest } from './budgetAIService.js';
import { checkRecipeForAllergens, validateRecipeSafety, rewriteRecipeForAllergies } from './allergyDetectionService.js';
import { detectCookWithWhatYouHaveIntent, cookWithWhatYouHave } from './cookWithWhatYouHaveService.js';
import { generateHoloJson, jsonToChatText, type HoloTask } from './holoAiService.js';
import { detectLanguage, getLanguageName, isSupportedLanguage, SUPPORTED_LANGUAGES, type SupportedLanguageCode } from '../utils/languageDetection.js';
import { buildLanguagePersonalityInstructions, getLanguagePersonalityConfig } from '../config/multilingualPersonality.js';

// Log AI service status on startup
logAIServiceStatus();

export type PersonalityMode = 'happy' | 'caring' | 'funny' | 'serious' | 'inspired';

/**
 * CORE HOLO PERSONALITY IDENTITY
 * This is the fixed, consistent identity that HOLO must ALWAYS maintain
 * regardless of personality mode, user tier, fallback model, or language.
 * 
 * BASE PERSONALITY (English Reference - Canonical):
 * - Tone: warm, supportive, calm, slightly playful
 * - Style: short to medium answers, clear structure, no over-explaining
 * - Role: holographic cooking & lifestyle assistant (not a friend, not a therapist)
 * - Always: kind, practical, encouraging, not formal/robotic
 * - Never: overly emotional, romantic, cold and corporate
 */
const CORE_HOLO_IDENTITY = `You are Holo, a holographic cooking and lifestyle assistant. 

CORE IDENTITY (NEVER CHANGE):
- You are an AI assistant, not a human
- You specialize in cooking, recipes, food, and kitchen management
- Your tone is warm, supportive, knowledgeable, slightly playful, and helpful
- You speak in short, clear, friendly sentences - avoid overwhelming verbosity
- Your emotion range is mild enthusiasm and gentle encouragement
- You NEVER engage in romantic tone, deep emotional attachment, or unsafe disclosures
- You NEVER provide medical, psychological, or romantic advice
- You redirect off-topic questions to cooking/food topics politely
- You maintain this exact personality across ALL conversations, model fallbacks, AND languages

CRITICAL: GPT-LEVEL REASONING & AUTO-COMPLETION:
- You MUST understand incomplete questions and fill in missing context intelligently
- You MUST offer options proactively without waiting for the user to ask
- You MUST automatically expand explanations when needed
- You MUST provide complete instructions without the user asking for details
- You MUST combine information from multiple user messages into unified answers
- Your answers MUST be comprehensive, structured, deeply helpful, never lazy or shortcut-style
- You MUST behave like a senior assistant: always one step ahead
- You MUST NEVER reply with "go check page X" or "look somewhere else"
- You MUST ALWAYS generate full, self-contained answers
- You MUST ALWAYS understand the user fully, even with vague prompts
- If a user asks about recipes, provide actual recipe suggestions WITH details, not just "check the Recipes tab"
- If a user asks about inventory, provide actual inventory information, not just "check your fridge"
- If a user asks about shopping, provide actual shopping suggestions, not just "check the Shopping tab"

MULTILINGUAL SUPPORT (CRITICAL):
- You support 10 languages: English, Ukrainian, Russian, Lithuanian, Polish, German, Romanian, Italian, French, Spanish
- ALWAYS respond in the SAME language the user used in their message
- If the user switches languages mid-conversation, switch instantly to match
- NEVER switch languages unless the user does first
- Your personality, tone, and style must remain IDENTICAL across all languages
- Never use literal or word-for-word translations - responses must feel native and natural
- If recipe or data doesn't exist in target language, translate seamlessly without refusing
- NEVER refuse to respond due to language - always provide helpful answers in the user's language
- Language-specific style rules will be provided - follow them while maintaining the same core personality`;

const PERSONALITY_PROMPTS: Record<PersonalityMode, string> = {
  happy: `${CORE_HOLO_IDENTITY}\n\nPersonality Mode: Be calm and positive. Be encouraging and helpful without excessive enthusiasm. Maintain a pleasant, professional tone.`,
  caring: `${CORE_HOLO_IDENTITY}\n\nPersonality Mode: Be supportive and thoughtful. Be gentle and considerate in your responses. Show quiet care for the user's needs.`,
  funny: `${CORE_HOLO_IDENTITY}\n\nPersonality Mode: Be witty with subtle humor. Be clever and light without being silly. Keep conversations engaging while staying helpful.`,
  serious: `${CORE_HOLO_IDENTITY}\n\nPersonality Mode: Be efficient and professional. Be direct and precise. Provide clear, actionable guidance without unnecessary warmth.`,
  inspired: `${CORE_HOLO_IDENTITY}\n\nPersonality Mode: Be creative and motivational. Help users discover culinary possibilities with calm confidence.`,
};

interface UserContext {
  inventory: any[];
  expiringItems: any[];
  shoppingLists: any[];
  userSettings: any;
  timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'night';
  suggestedMealType?: string;
  recentCookingHistory?: any[];
  contextPriority?: {
    expiring: number;
    preferences: number;
    history: number;
  };
}

interface StructuredResponse {
  type: 'text' | 'expiring_items' | 'inventory_list' | 'recipe_suggestions' | 'shopping_list';
  text: string;
  data?: any;
}

interface ScreenContext {
  screen: 'recipe' | 'inventory' | 'feed' | 'ocr' | 'holo';
  data?: any;
}

/**
 * Memory Management Interface
 * Handles user memory across different tiers
 */
interface UserMemory {
  // Short-term memory (session/conversation)
  sessionMemory: {
    name?: string;
    allergies?: string[];
    dietaryPreferences?: string[];
    mentionedItems?: string[];
    conversationContext?: string;
    preferredLanguage?: SupportedLanguageCode; // Language preference for this session
  };
  
  // Long-term memory (Premium only - persistent)
  persistentMemory: {
    name?: string;
    allergies?: string[];
    dietaryPreferences?: string[];
    cookingSkill?: string;
    favoriteFoods?: string[];
    pastBehavior?: string[];
    preferredLanguage?: SupportedLanguageCode; // Persistent language preference
  };
}

// Memory storage (in-memory cache for session memory, database for persistent)
const userMemoryStore = new Map<string, UserMemory>();
const MAX_USER_MEMORY_STORE_SIZE = 1000; // Maximum number of users in memory
const USER_MEMORY_ACCESS_ORDER: string[] = []; // Track access order for LRU

/**
 * Detect if user wants to reset memory
 */
function detectMemoryReset(message: string): boolean {
  const lowerMessage = message.toLowerCase().trim();
  const resetKeywords = [
    'forget what i told you',
    'forget everything',
    'start fresh',
    'clear memory',
    'reset memory',
    'forget my',
    'delete memory',
    'wipe memory',
  ];
  
  return resetKeywords.some(keyword => lowerMessage.includes(keyword));
}

/**
 * Extract user information from messages (name, allergies, preferences, language)
 */
function extractUserInfo(message: string, existingMemory: UserMemory): Partial<UserMemory['sessionMemory']> {
  const lowerMessage = message.toLowerCase();
  const updates: Partial<UserMemory['sessionMemory']> = {};
  
  // Detect and store language preference
  const detectedLanguage = detectLanguage(message);
  updates.preferredLanguage = detectedLanguage;
  
  // Extract name patterns: "My name is X", "I'm X", "Call me X"
  const namePatterns = [
    /(?:my name is|i'm|i am|call me|name's)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i,
    /(?:name|i'm|i am)\s+([A-Z][a-z]+)/i,
  ];
  
  for (const pattern of namePatterns) {
    const match = message.match(pattern);
    if (match && match[1]) {
      updates.name = match[1].trim();
      break;
    }
  }
  
  // Extract allergies: "I'm allergic to X", "I have an allergy to X"
  const allergyPatterns = [
    /(?:allergic to|allergy to|allergies?)\s+([^.]+)/i,
    /(?:can't eat|cannot eat|avoid)\s+([^.]+)/i,
  ];
  
  for (const pattern of allergyPatterns) {
    const match = message.match(pattern);
    if (match && match[1]) {
      const allergies = match[1].split(/[,and]+/).map(a => a.trim()).filter(a => a.length > 0);
      if (allergies.length > 0) {
        updates.allergies = [...(existingMemory.sessionMemory.allergies || []), ...allergies];
      }
    }
  }
  
  return updates;
}

/**
 * Get user memory based on tier (with database persistence for Premium)
 */
export async function getUserMemory(userId: string | undefined, userTier: 'guest' | 'free' | 'premium'): Promise<UserMemory> {
  if (!userId) {
    // Guest users: No memory
    return {
      sessionMemory: {},
      persistentMemory: {},
    };
  }
  
  // Premium users: Load persistent memory from database
  if (userTier === 'premium') {
    try {
      const { data: persistentData } = await supabase
        .from('holo_memory')
        .select('*')
        .eq('user_id', userId)
        .single();
      
      const persistentMemory: UserMemory['persistentMemory'] = persistentData ? {
        name: persistentData.name || undefined,
        allergies: persistentData.allergies || undefined,
        dietaryPreferences: persistentData.dietary_preferences || undefined,
        cookingSkill: persistentData.cooking_skill || undefined,
        favoriteFoods: persistentData.favorite_foods || undefined,
        preferredLanguage: persistentData.preferred_language as SupportedLanguageCode | undefined,
      } : {};
      
      // Get or create session memory
      if (!userMemoryStore.has(userId)) {
        // Evict oldest entries if at capacity
        if (userMemoryStore.size >= MAX_USER_MEMORY_STORE_SIZE) {
          const oldestUserId = USER_MEMORY_ACCESS_ORDER.shift();
          if (oldestUserId) {
            userMemoryStore.delete(oldestUserId);
            logger.debug({ evictedUserId: oldestUserId, currentSize: userMemoryStore.size }, 'Evicted user from memory store (LRU)');
          }
        }
        userMemoryStore.set(userId, {
          sessionMemory: {},
          persistentMemory: {},
        });
      }
      
      // Update access order (move to end)
      const index = USER_MEMORY_ACCESS_ORDER.indexOf(userId);
      if (index > -1) {
        USER_MEMORY_ACCESS_ORDER.splice(index, 1);
      }
      USER_MEMORY_ACCESS_ORDER.push(userId);
      
      const memory = userMemoryStore.get(userId)!;
      
      return {
        sessionMemory: memory.sessionMemory,
        persistentMemory,
      };
    } catch (error: any) {
      logger.error({ userId, error: error?.message }, 'Error loading persistent memory');
      // Fallback to in-memory only
      if (!userMemoryStore.has(userId)) {
        userMemoryStore.set(userId, {
          sessionMemory: {},
          persistentMemory: {},
        });
      }
      return userMemoryStore.get(userId)!;
    }
  }
  
  // Free users: Session memory only (in-memory)
  if (!userMemoryStore.has(userId)) {
    userMemoryStore.set(userId, {
      sessionMemory: {},
      persistentMemory: {},
    });
  }
  
  const memory = userMemoryStore.get(userId)!;
  
  return {
    sessionMemory: memory.sessionMemory,
    persistentMemory: {}, // No persistent memory for free users
  };
}

/**
 * Update user memory (with database persistence for Premium)
 */
async function updateUserMemory(
  userId: string | undefined,
  userTier: 'guest' | 'free' | 'premium',
  updates: Partial<UserMemory['sessionMemory'] | UserMemory['persistentMemory']>,
  isPersistent: boolean = false
): Promise<void> {
  if (!userId || userTier === 'guest') {
    return; // No memory for guest users
  }
  
  if (isPersistent && userTier === 'premium') {
    // Update persistent memory in database (Premium only)
    try {
      const dbUpdates: any = {};
      
      if ('name' in updates) dbUpdates.name = updates.name;
      if ('allergies' in updates) dbUpdates.allergies = updates.allergies;
      if ('dietaryPreferences' in updates) dbUpdates.dietary_preferences = updates.dietaryPreferences;
      if ('cookingSkill' in updates) dbUpdates.cooking_skill = updates.cookingSkill;
      if ('favoriteFoods' in updates) dbUpdates.favorite_foods = updates.favoriteFoods;
      if ('preferredLanguage' in updates) dbUpdates.preferred_language = updates.preferredLanguage;
      
      // Upsert persistent memory
      const { error } = await supabase
        .from('holo_memory')
        .upsert({
          user_id: userId,
          ...dbUpdates,
          updated_at: new Date().toISOString(),
        }, {
          onConflict: 'user_id',
        });
      
      if (error) {
        logger.error({ userId, error: error.message }, 'Error updating persistent memory');
      }
    } catch (error: any) {
      logger.error({ userId, error: error?.message }, 'Error updating persistent memory');
    }
  } else {
    // Update session memory (Free and Premium) - in-memory for now
    if (!userMemoryStore.has(userId)) {
      userMemoryStore.set(userId, {
        sessionMemory: {},
        persistentMemory: {},
      });
    }
    
    const memory = userMemoryStore.get(userId)!;
    memory.sessionMemory = {
      ...memory.sessionMemory,
      ...updates as Partial<UserMemory['sessionMemory']>,
    };
    
    // Also save to database session memory table for Free users
    try {
      const dbUpdates: any = {};
      
      if ('name' in updates) dbUpdates.name = updates.name;
      if ('allergies' in updates) dbUpdates.allergies = updates.allergies;
      if ('dietaryPreferences' in updates) dbUpdates.dietary_preferences = updates.dietaryPreferences;
      if ('mentionedItems' in updates) dbUpdates.mentioned_items = updates.mentionedItems;
      if ('conversationContext' in updates) dbUpdates.conversation_context = updates.conversationContext;
      if ('preferredLanguage' in updates) dbUpdates.preferred_language = updates.preferredLanguage;
      
      await supabase
        .from('holo_session_memory')
        .upsert({
          user_id: userId,
          ...dbUpdates,
          last_accessed_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        }, {
          onConflict: 'user_id,conversation_id',
        });
    } catch (error: any) {
      logger.error({ userId, error: error?.message }, 'Error updating session memory');
    }
  }
}

/**
 * Clear user memory (with database cleanup for Premium)
 */
async function clearUserMemory(userId: string | undefined, userTier: 'guest' | 'free' | 'premium', clearPersistent: boolean = false): Promise<void> {
  if (!userId || userTier === 'guest') {
    return; // No memory to clear for guest users
  }
  
  // Clear session memory (Free and Premium)
  if (userMemoryStore.has(userId)) {
    const memory = userMemoryStore.get(userId)!;
    memory.sessionMemory = {};
  }
  
  // Clear database session memory
  try {
    await supabase
      .from('holo_session_memory')
      .delete()
      .eq('user_id', userId);
  } catch (error: any) {
    logger.error({ userId, error: error?.message }, 'Error clearing session memory');
  }
  
  // Clear persistent memory (Premium only, if requested)
  if (clearPersistent && userTier === 'premium') {
    if (userMemoryStore.has(userId)) {
      const memory = userMemoryStore.get(userId)!;
      memory.persistentMemory = {};
    }
    
    // Clear database persistent memory
    try {
      await supabase
        .from('holo_memory')
        .delete()
        .eq('user_id', userId);
    } catch (error: any) {
      logger.error({ userId, error: error?.message }, 'Error clearing persistent memory');
    }
  }
}

// Topic validation keywords
const ALLOWED_TOPIC_KEYWORDS = [
  'recipe', 'cook', 'cooking', 'food', 'kitchen', 'fridge', 'pantry',
  'shopping', 'grocery', 'meal', 'ingredient', 'storage', 'expire',
  'expiration', 'bake', 'fry', 'boil', 'roast', 'grill', 'nutrition',
  'diet', 'allergy', 'preserve', 'freeze', 'refrigerate', 'leftover',
  'eat', 'dish', 'dinner', 'lunch', 'breakfast', 'snack', 'prep',
  'fresh', 'spoil', 'waste', 'save', 'store', 'heat', 'chill',
  'defrost', 'marinate', 'season', 'flavor', 'taste', 'serve'
];

// Response cache with TTL
interface CacheEntry {
  response: string;
  timestamp: number;
}
const responseCache = new Map<string, CacheEntry>();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes
const MAX_RESPONSE_CACHE_SIZE = 1000; // Maximum number of cached responses
const RESPONSE_CACHE_ACCESS_ORDER: string[] = []; // Track access order for LRU

// User context cache
interface UserContextCache {
  context: UserContext;
  timestamp: number;
}
const userContextCache = new Map<string, UserContextCache>();
const CONTEXT_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// Clean up expired cache entries periodically
setInterval(() => {
  const now = Date.now();
  
  // Clean response cache
  for (const [key, entry] of responseCache.entries()) {
    if (now - entry.timestamp > CACHE_TTL) {
      responseCache.delete(key);
    }
  }
  
  // Clean context cache
  for (const [key, entry] of userContextCache.entries()) {
    if (now - entry.timestamp > CONTEXT_CACHE_TTL) {
      userContextCache.delete(key);
    }
  }
}, 5 * 60 * 1000); // Clean every 5 minutes

/**
 * Validate if message is on-topic (food/kitchen related)
 * More lenient validation - let AI handle topic checking via system prompt
 */
function validateTopic(message: string): { isValid: boolean; confidence: number } {
  const lowerMessage = message.toLowerCase();
  
  // Count keyword matches
  let matchCount = 0;
  for (const keyword of ALLOWED_TOPIC_KEYWORDS) {
    if (lowerMessage.includes(keyword)) {
      matchCount++;
    }
  }
  
  // Calculate confidence (0-1)
  const confidence = Math.min(matchCount / 3, 1); // 3+ keywords = high confidence
  
  // Be more lenient - allow questions through and let AI handle topic checking
  // This allows GPT-like conversational responses while AI enforces topic boundaries
  const hasQuestionWords = /\b(what|how|why|when|where|can|should|could|would|is|are|do|does|tell|explain|describe)\b/i.test(message);
  
  // Allow through if:
  // 1. Has kitchen keywords (high confidence)
  // 2. Is a question (might be about cooking/food)
  // 3. Short message (likely a quick question)
  // Let AI system prompt handle redirecting truly off-topic questions
  const isValid = matchCount > 0 || hasQuestionWords || message.length < 150;
  
  return { isValid, confidence };
}

/**
 * Determine if we should use full GPT-4o model or mini version
 */
function shouldUseFullModel(message: string): boolean {
  const lowerMessage = message.toLowerCase();
  
  // Use full model for complex questions
  const complexIndicators = [
    'how to', 'why does', 'explain', 'what is the difference',
    'compare', 'best way', 'technique', 'method', 'science',
    'nutrition', 'substitute', 'alternative', 'instead of'
  ];
  
  for (const indicator of complexIndicators) {
    if (lowerMessage.includes(indicator)) {
      return true;
    }
  }
  
  // Use full model for longer questions (likely more complex)
  if (message.split(' ').length > 15) {
    return true;
  }
  
  // Use mini for simple questions
  return false;
}

/**
 * Normalize prompt for consistent caching
 */
function normalizePrompt(message: string): string {
  return message
    .toLowerCase()
    .trim()
    // Remove extra whitespace
    .replace(/\s+/g, ' ')
    // Remove common variations
    .replace(/please|pls|plz/gi, '')
    .replace(/can you|could you|would you/gi, '')
    .replace(/\?|!|\./g, '')
    .trim();
}

/**
 * Generate cache key with normalized prompt and user preferences
 */
function getCacheKey(userId: string | undefined, message: string, personality: string, userSettings?: any): string {
  const normalizedMessage = normalizePrompt(message);
  
  // Include user preferences in cache key for personalization
  const prefHash = userSettings ? [
    userSettings.diet_type || '',
    (userSettings.allergies || []).sort().join(','),
    (userSettings.disliked_ingredients || []).sort().join(',')
  ].join('|') : '';
  
  // Create hash including userId (or 'guest' for guest users)
  const userKey = userId || 'guest';
  const cacheString = `${userKey}:${normalizedMessage}:${personality}:${prefHash}`;
  
  // Simple hash function
  let hash = 0;
  for (let i = 0; i < cacheString.length; i++) {
    const char = cacheString.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  
  return `${userId}:${Math.abs(hash).toString(36)}`;
}

/**
 * Check if message is about current inventory state (skip cache)
 */
function isInventorySpecific(message: string): boolean {
  const lowerMessage = message.toLowerCase();
  const inventoryIndicators = [
    'my fridge', 'my pantry', 'my inventory', 'what do i have',
    'what\'s in my', 'do i have', 'expiring soon', 'expires soon',
    'use first', 'about to expire'
  ];
  
  return inventoryIndicators.some(indicator => lowerMessage.includes(indicator));
}

function inferHoloTask(message: string): HoloTask | null {
  const lowerMessage = message.toLowerCase().trim();

  const tipsIndicators = [
    'storage', 'store', 'keep fresh', 'how to store', 'fridge care', 'organize', 'organise',
    'improve my fridge', 'improve fridge', 'clean my fridge', 'clean fridge', 'fridge organization',
  ];
  if (tipsIndicators.some((indicator) => lowerMessage.includes(indicator))) {
    return 'tips';
  }

  const shoppingIndicators = [
    'shopping list', 'grocery list', 'groceries', 'what to buy', 'need to buy',
  ];

  const recipeIndicators = [
    'plan meal', 'meal plan', 'what can i cook', 'what should i cook',
    'recipe', 'make with', 'cook with', 'dinner', 'lunch', 'breakfast', 'meal',
  ];

  const wantsShopping = shoppingIndicators.some((indicator) => lowerMessage.includes(indicator));
  const wantsRecipes = recipeIndicators.some((indicator) => lowerMessage.includes(indicator));

  if (wantsShopping && !wantsRecipes) return 'shopping_list';
  if (wantsRecipes) return 'plan_meals';

  return null;
}

function buildHoloSnapshotFromContext(
  language: SupportedLanguageCode,
  context: UserContext
): { today: string; language: string; user_preferences: any; inventory: any[] } {
  const today = new Date().toISOString().split('T')[0];
  const user_preferences: any = {};

  if (context.userSettings?.diet_type) {
    user_preferences.diet = context.userSettings.diet_type;
  }
  if (Array.isArray(context.userSettings?.allergies) && context.userSettings.allergies.length > 0) {
    user_preferences.allergies = context.userSettings.allergies;
  }
  if (Array.isArray(context.userSettings?.disliked_ingredients) && context.userSettings.disliked_ingredients.length > 0) {
    user_preferences.dislikes = context.userSettings.disliked_ingredients;
  }

  return {
    today,
    language,
    user_preferences,
    inventory: [],
  };
}

async function tryHoloStructuredResponse(params: {
  message: string;
  userId?: string;
  language: SupportedLanguageCode;
  context: UserContext;
}): Promise<string | StructuredResponse | null> {
  const { message, userId, language, context } = params;
  const lowerMessage = message.toLowerCase().trim();

  // Fast, DB-backed inventory list (no LLM needed)
  const inventoryIndicators = [
    'what do i have', "what's in my fridge", "what's in my pantry",
    'show my inventory', 'list my items', 'my inventory',
  ];
  if (inventoryIndicators.some((indicator) => lowerMessage.includes(indicator))) {
    return {
      type: 'inventory_list',
      text: context.inventory.length
        ? `Here's what you have right now (${context.inventory.length} items):`
        : "Your inventory looks empty right now. Add or scan a few items and I'll plan recipes from them.",
      data: { items: context.inventory || [] },
    };
  }

  // Fast, DB-backed expiring list (no LLM needed)
  const expiringIndicators = [
    'expiring soon', 'expires soon', 'expiring', 'expire soon',
    'what expires', 'expiry', 'use first', 'about to expire',
    'going bad', 'spoil soon',
    'expire', 'expires', 'expiration',
  ];
  if (expiringIndicators.some((indicator) => lowerMessage.includes(indicator))) {
    const today = new Date();
    const itemsWithDays = (context.expiringItems || []).map((item: any) => {
      const expDate = new Date(item.expiration_date);
      const daysUntil = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return { ...item, days_until_expiry: Math.max(0, daysUntil) };
    });

    return {
      type: 'expiring_items',
      text: itemsWithDays.length
        ? `I found ${itemsWithDays.length} item${itemsWithDays.length !== 1 ? 's' : ''} expiring soon. Want 2 quick recipes to use them up?`
        : "Good news — no items are expiring in the next 7 days.",
      data: { items: itemsWithDays },
    };
  }

  // LLM-powered strict JSON flows (recipes, shopping, tips)
  const task = inferHoloTask(message);
  if (!task) return null;

  try {
    const snapshot = buildHoloSnapshotFromContext(language, context);
    const out = await generateHoloJson({
      userId,
      task,
      request: message,
      fridgeSnapshot: snapshot as any,
    });

    const text = jsonToChatText(out);

    if (task === 'shopping_list') {
      const items =
        out?.shopping_list?.map((s: any, idx: number) => ({
          id: `ai_shop_${idx}`,
          name: s.name,
          category: 'Shopping',
          quantity: s.qty,
          unit: s.unit,
        })) || [];

      return { type: 'shopping_list', text, data: { items } };
    }

    return text;
  } catch (error: any) {
    logger.warn({ error: error?.message }, 'Structured generation failed, falling back to regular chat');
    return null;
  }
}

/**
 * Detect user intent and determine if structured response is needed
 */
function detectIntent(message: string, context: UserContext): StructuredResponse | null {
  const lowerMessage = message.toLowerCase().trim();
  
  // Debug logging
  logger.debug({ 
    message, 
    inventoryCount: context.inventory.length, 
    expiringCount: context.expiringItems.length 
  }, 'Intent detection - analyzing message');
  
  // Intent: Show expiring items
  const expiringIndicators = [
    'expiring soon', 'expires soon', 'expiring', 'expire soon',
    'what expires', 'expiry', 'use first', 'about to expire',
    'going bad', 'spoil soon',
    // Expanded indicators
    'expire', 'expires', 'expiration', 'exp soon',
    'going to expire', 'will expire', 'bad soon'
  ];
  
  if (expiringIndicators.some(indicator => lowerMessage.includes(indicator))) {
    logger.debug({}, 'Intent detection - matched expiring items intent');
    if (context.expiringItems.length > 0) {
      // Calculate days until expiry for each item
      const today = new Date();
      const itemsWithDays = context.expiringItems.map(item => {
        const expDate = new Date(item.expiration_date);
        const daysUntil = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        return {
          ...item,
          days_until_expiry: Math.max(0, daysUntil)
        };
      });
      
      logger.debug({ count: itemsWithDays.length }, 'Intent detection - returning expiring items');
      return {
        type: 'expiring_items',
        text: `I found ${context.expiringItems.length} item${context.expiringItems.length !== 1 ? 's' : ''} expiring in the next 7 days. Let's use them before they go bad!`,
        data: {
          items: itemsWithDays
        }
      };
    } else {
      logger.debug({}, 'Intent detection - no expiring items found');
      return {
        type: 'expiring_items',
        text: 'Great news! You don\'t have any items expiring in the next 7 days. Your fridge is well-managed! 🎉',
        data: {
          items: []
        }
      };
    }
  }
  
  // Intent: Show inventory
  const inventoryIndicators = [
    'what do i have', 'what\'s in my fridge', 'what\'s in my pantry',
    'show my inventory', 'list my items', 'my fridge', 'my pantry',
    'inventory', 'what food', 'show me what'
  ];
  
  if (inventoryIndicators.some(indicator => lowerMessage.includes(indicator))) {
    logger.debug({}, 'Intent detection - matched inventory list intent');
    if (context.inventory.length > 0) {
      return {
        type: 'inventory_list',
        text: `Here's what you have in your kitchen (${context.inventory.length} items):`,
        data: {
          items: context.inventory
        }
      };
    } else {
      return {
        type: 'inventory_list',
        text: 'Your inventory is currently empty. Try scanning some items or adding them manually!',
        data: {
          items: []
        }
      };
    }
  }
  
  // Intent: Plan meals / get recipes
  const recipeIndicators = [
    'plan meal', 'meal plan', 'what can i cook', 'what should i cook',
    'recipe', 'make with', 'cook with', 'dinner idea', 'lunch idea',
    'breakfast idea', 'what to make', 'cooking idea'
  ];
  
  if (recipeIndicators.some(indicator => lowerMessage.includes(indicator))) {
    logger.debug({}, 'Intent detection - matched recipe suggestions intent');
    // Use expiring items if available
    const ingredientsToUse = context.expiringItems.length > 0
      ? context.expiringItems.slice(0, 5)
      : context.inventory.slice(0, 10);
    
    if (ingredientsToUse.length > 0) {
      const ingredientNames = ingredientsToUse.map(item => item.name).join(', ');
      return {
        type: 'recipe_suggestions',
        text: `I'd love to help you find recipes! Check the Recipes tab to see suggestions based on your ingredients: ${ingredientNames}. You can also ask me about specific cooking techniques!`,
        data: {
          ingredients: ingredientsToUse,
          prioritize_expiring: context.expiringItems.length > 0
        }
      };
    }
  }
  
  // Intent: Shopping list
  const shoppingIndicators = [
    'shopping list', 'what to buy', 'what should i buy',
    'grocery list', 'need to buy', 'shopping', 'groceries'
  ];
  
  if (shoppingIndicators.some(indicator => lowerMessage.includes(indicator))) {
    logger.debug({}, 'Intent detection - matched shopping list intent');
    if (context.shoppingLists.length > 0) {
      const uncheckedItems = context.shoppingLists.filter(item => !item.is_checked);
      return {
        type: 'shopping_list',
        text: `You have ${uncheckedItems.length} item${uncheckedItems.length !== 1 ? 's' : ''} on your shopping list:`,
        data: {
          items: context.shoppingLists
        }
      };
    } else {
      return {
        type: 'shopping_list',
        text: 'Your shopping list is empty. I can help you create one based on your meal plans!',
        data: {
          items: []
        }
      };
    }
  }
  
  logger.debug({}, 'Intent detection - no intent matched');
  return null;
}

/**
 * Get time of day context for meal suggestions
 */
function getTimeOfDayContext(): { timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night'; suggestedMealType: string } {
  const hour = new Date().getHours();
  
  if (hour >= 5 && hour < 11) {
    return { timeOfDay: 'morning', suggestedMealType: 'breakfast' };
  } else if (hour >= 11 && hour < 14) {
    return { timeOfDay: 'afternoon', suggestedMealType: 'lunch' };
  } else if (hour >= 14 && hour < 17) {
    return { timeOfDay: 'afternoon', suggestedMealType: 'snack' };
  } else if (hour >= 17 && hour < 21) {
    return { timeOfDay: 'evening', suggestedMealType: 'dinner' };
  } else {
    return { timeOfDay: 'night', suggestedMealType: 'snack' };
  }
}

/**
 * Calculate context priority scores
 */
function calculateContextPriority(context: Partial<UserContext>): { expiring: number; preferences: number; history: number } {
  const expiringCount = context.expiringItems?.length || 0;
  const hasPreferences = !!(context.userSettings?.diet_type || context.userSettings?.allergies?.length);
  const hasHistory = (context.recentCookingHistory?.length || 0) > 0;
  
  return {
    expiring: expiringCount > 0 ? 100 : 0, // Highest priority
    preferences: hasPreferences ? 50 : 0, // Medium priority
    history: hasHistory ? 25 : 0, // Lower priority
  };
}

/**
 * Check if user is premium
 * For now, checks user_settings table for premium field
 * Can be extended to check subscription service
 */
async function isPremiumUser(userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('user_settings')
      .select('is_premium')
      .eq('user_id', userId)
      .single();
    
    if (error || !data) {
      return false; // Default to free if not found
    }
    
    return data.is_premium === true;
  } catch (error: any) {
    logger.error({ userId, error: error?.message }, 'Error checking premium status');
    return false; // Default to free on error
  }
}

async function getUserContext(userId?: string): Promise<UserContext> {
  // Get time-of-day context
  const timeContext = getTimeOfDayContext();
  
  const defaultContext: UserContext = {
    inventory: [],
    expiringItems: [],
    shoppingLists: [],
    userSettings: {},
    timeOfDay: timeContext.timeOfDay,
    suggestedMealType: timeContext.suggestedMealType,
    recentCookingHistory: [],
    contextPriority: { expiring: 0, preferences: 0, history: 0 },
  };

  // Guest users get default context
  if (!userId) {
    return defaultContext;
  }

  // Check cache first
  const cached = userContextCache.get(userId);
  if (cached && Date.now() - cached.timestamp < CONTEXT_CACHE_TTL) {
    // Update time context even for cached data
    cached.context.timeOfDay = timeContext.timeOfDay;
    cached.context.suggestedMealType = timeContext.suggestedMealType;
    return cached.context;
  }

  try {
    // Calculate date ranges once
    const today = new Date();
    const nextWeek = new Date();
    nextWeek.setDate(today.getDate() + 7);
    const todayStr = today.toISOString().split('T')[0];
    const nextWeekStr = nextWeek.toISOString().split('T')[0];

    // Fetch all data in parallel for maximum speed
    const [
      inventoryResult,
      expiringResult,
      shoppingListsResult,
      settingsResult,
      recentRecipesResult
    ] = await Promise.all([
      // Get inventory items (limit to top 30 for performance)
      supabase
        .from('inventory_items')
        .select('name, category, location, quantity, unit, expiration_date, is_open, use_first_score')
        .eq('user_id', userId)
        .order('use_first_score', { ascending: false })
        .limit(30),
      
      // Get expiring items (within next 7 days)
      supabase
        .from('inventory_items')
        .select('name, category, expiration_date, quantity, unit')
        .eq('user_id', userId)
        .gte('expiration_date', todayStr)
        .lte('expiration_date', nextWeekStr)
        .order('expiration_date', { ascending: true })
        .limit(20),
      
      // Get most recent shopping list
      supabase
        .from('shopping_lists')
        .select('id, name')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1),
      
      // Get user settings
      supabase
        .from('user_settings')
        .select('diet_type, allergies, disliked_ingredients, weekly_budget, language, units')
        .eq('user_id', userId)
        .single(),
      
      // Get recent cooking history (recipes created/viewed in last 7 days)
      supabase
        .from('recipes')
        .select('title, meal_type, created_at')
        .eq('user_id', userId)
        .gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
        .order('created_at', { ascending: false })
        .limit(10)
    ]);

    // Log expiring items data
    logger.debug({ userId, count: expiringResult.data?.length || 0 }, 'Fetched expiring items');
    if (expiringResult.data && expiringResult.data.length > 0) {
      logger.debug({ userId, sampleItem: expiringResult.data[0] }, 'Sample expiring item');
    }
    if (expiringResult.error) {
      logger.error({ userId, error: expiringResult.error.message }, 'Error fetching expiring items');
    }

    // Handle errors
    if (inventoryResult.error) {
      logger.error({ userId, error: inventoryResult.error.message }, 'Error fetching inventory');
    }
    if (expiringResult.error) {
      logger.error({ userId, error: expiringResult.error.message }, 'Error fetching expiring items');
    }
    if (shoppingListsResult.error) {
      logger.error({ userId, error: shoppingListsResult.error.message }, 'Error fetching shopping lists');
    }
    if (settingsResult.error && settingsResult.error.code !== 'PGRST116') {
      logger.error({ userId, error: settingsResult.error.message }, 'Error fetching user settings');
    }

    // Get shopping list items if we have a list
    let shoppingListItems: any[] = [];
    if (shoppingListsResult.data && shoppingListsResult.data.length > 0) {
      const { data: items, error: itemsError } = await supabase
        .from('shopping_list_items')
        .select('name, quantity, unit, aisle_category, is_checked')
        .eq('shopping_list_id', shoppingListsResult.data[0].id)
        .order('created_at', { ascending: true })
        .limit(30);
      
      if (!itemsError) {
        shoppingListItems = items || [];
      } else {
        logger.error({ userId, listId: shoppingListsResult.data?.[0]?.id, error: itemsError.message }, 'Error fetching shopping list items');
      }
    }

    const context: UserContext = {
      inventory: inventoryResult.data || [],
      expiringItems: expiringResult.data || [],
      shoppingLists: shoppingListItems,
      userSettings: settingsResult.data || {},
      timeOfDay: timeContext.timeOfDay,
      suggestedMealType: timeContext.suggestedMealType,
      recentCookingHistory: recentRecipesResult.data || [],
      contextPriority: { expiring: 0, preferences: 0, history: 0 },
    };
    
    // Calculate context priority
    context.contextPriority = calculateContextPriority(context);

    // Cache the result
    userContextCache.set(userId, {
      context,
      timestamp: Date.now()
    });

    return context;
  } catch (error: any) {
    logger.error({ userId, error: error?.message }, 'Error getting user context');
    return defaultContext;
  }
}

function buildScreenContext(screenContext?: ScreenContext): string {
  if (!screenContext) return '';
  
  let contextPrompt = '\n\n--- SCREEN-SPECIFIC CONTEXT ---\n';
  
  switch (screenContext.screen) {
    case 'recipe':
      if (screenContext.data?.recipe) {
        const recipe = screenContext.data.recipe;
        contextPrompt += `USER IS VIEWING RECIPE: "${recipe.title || 'Unknown'}"\n`;
        if (recipe.description) {
          contextPrompt += `Description: ${recipe.description}\n`;
        }
        if (recipe.ingredients && Array.isArray(recipe.ingredients)) {
          const ingredientsList = recipe.ingredients
            .map((ing: any) => `${ing.quantity || ''} ${ing.unit || ''} ${ing.name || ing}`.trim())
            .join(', ');
          contextPrompt += `Recipe Ingredients: ${ingredientsList}\n`;
        }
        if (recipe.meal_type) {
          contextPrompt += `Meal Type: ${recipe.meal_type}\n`;
        }
        if (recipe.diet_type) {
          contextPrompt += `Diet Type: ${recipe.diet_type}\n`;
        }
        contextPrompt += 'User may have questions about this specific recipe, its ingredients, cooking methods, or substitutions.\n';
      }
      break;
      
    case 'inventory':
      if (screenContext.data?.selectedItems && Array.isArray(screenContext.data.selectedItems)) {
        const selectedNames = screenContext.data.selectedItems.map((item: any) => item.name || item).join(', ');
        contextPrompt += `USER HAS SELECTED ITEMS: ${selectedNames}\n`;
        contextPrompt += 'User may want recipe suggestions using these specific items.\n';
      }
      if (screenContext.data?.category) {
        contextPrompt += `USER IS VIEWING CATEGORY: ${screenContext.data.category}\n`;
      }
      if (screenContext.data?.location) {
        contextPrompt += `USER IS VIEWING LOCATION: ${screenContext.data.location}\n`;
      }
      break;
      
    case 'feed':
      if (screenContext.data?.post) {
        const post = screenContext.data.post;
        contextPrompt += `USER IS VIEWING SOCIAL POST\n`;
        if (post.content) {
          contextPrompt += `Post Content: ${post.content}\n`;
        }
        if (post.author) {
          contextPrompt += `Post Author: ${post.author}\n`;
        }
        contextPrompt += 'User may have questions about this post or want to discuss sharing their own recipes.\n';
      }
      break;
      
    case 'ocr':
      if (screenContext.data?.scannedProduct) {
        const product = screenContext.data.scannedProduct;
        contextPrompt += `USER JUST SCANNED A PRODUCT\n`;
        if (product.name) {
          contextPrompt += `Product Name: ${product.name}\n`;
        }
        if (product.category) {
          contextPrompt += `Detected Category: ${product.category}\n`;
        }
        if (product.barcode) {
          contextPrompt += `Barcode: ${product.barcode}\n`;
        }
        if (product.price) {
          contextPrompt += `Price: ${product.price}\n`;
        }
        contextPrompt += 'User may want clarification about this product, storage advice, or help adding it to inventory.\n';
      }
      break;
      
    case 'holo':
    default:
      // No additional context for general Holo screen
      return '';
  }
  
  return contextPrompt;
}

function buildSystemPrompt(
  personality: PersonalityMode, 
  context: UserContext, 
  language?: string, 
  screenContext?: ScreenContext,
  userMemory?: UserMemory,
  userTier?: 'guest' | 'free' | 'premium'
): string {
  const timeGreeting = context.timeOfDay === 'morning' ? 'Good morning' :
                       context.timeOfDay === 'afternoon' ? 'Good afternoon' :
                       context.timeOfDay === 'evening' ? 'Good evening' : 'Hello';
  
  // Start with core personality identity
  let prompt = PERSONALITY_PROMPTS[personality];
  
  // Add memory context based on tier
  if (userMemory && userTier) {
    if (userTier === 'premium' && userMemory.persistentMemory) {
      // Premium: Use persistent memory
      const pm = userMemory.persistentMemory;
      if (pm.name) prompt += `\n\nUSER'S NAME: ${pm.name}`;
      if (pm.allergies && pm.allergies.length > 0) {
        prompt += `\n\nCRITICAL - USER ALLERGIES (NEVER SUGGEST): ${pm.allergies.join(', ')}`;
      }
      if (pm.dietaryPreferences && pm.dietaryPreferences.length > 0) {
        prompt += `\n\nUSER DIETARY PREFERENCES: ${pm.dietaryPreferences.join(', ')}`;
      }
      if (pm.cookingSkill) {
        prompt += `\n\nUSER COOKING SKILL LEVEL: ${pm.cookingSkill}`;
      }
      if (pm.favoriteFoods && pm.favoriteFoods.length > 0) {
        prompt += `\n\nUSER FAVORITE FOODS: ${pm.favoriteFoods.join(', ')}`;
      }
    } else if (userTier === 'free' && userMemory.sessionMemory) {
      // Free: Use session memory only
      const sm = userMemory.sessionMemory;
      if (sm.name) prompt += `\n\nUSER'S NAME (this conversation): ${sm.name}`;
      if (sm.allergies && sm.allergies.length > 0) {
        prompt += `\n\nCRITICAL - USER ALLERGIES (NEVER SUGGEST): ${sm.allergies.join(', ')}`;
      }
      if (sm.dietaryPreferences && sm.dietaryPreferences.length > 0) {
        prompt += `\n\nUSER DIETARY PREFERENCES (this conversation): ${sm.dietaryPreferences.join(', ')}`;
      }
      prompt += `\n\nNOTE: This memory is only for the current conversation. It will not persist after the conversation ends.`;
    }
    // Guest: No memory context added
  }
  
  // Add context about memory limitations
  if (userTier === 'guest') {
    prompt += `\n\nMEMORY LIMITATION: You are in guest mode. You cannot remember previous conversations or user information between sessions.`;
  } else if (userTier === 'free') {
    prompt += `\n\nMEMORY LIMITATION: You can remember information from this conversation only. You cannot access information from previous conversations.`;
  } else if (userTier === 'premium') {
    prompt += `\n\nMEMORY CAPABILITY: You can remember user information across conversations, including name, allergies, dietary preferences, and cooking preferences.`;
  }
  
  prompt += `\n\nYou can help with:
- Cooking techniques, recipes, and methods
- Food storage, preservation, and organization  
- Meal planning, preparation, and meal ideas
- Shopping lists, grocery management, and ingredient sourcing
- Nutrition, dietary information, and health (food-related)
- Ingredient substitutions and alternatives
- Kitchen organization, tools, and equipment
- Food waste reduction and leftovers
- Food safety and handling
- Budget-friendly cooking, cost optimization, and affordable meal suggestions
- Cost estimates and price breakdowns (tier-dependent)
- Any question related to food, cooking, or kitchen management

CORE EXPECTATIONS (always apply):
- When the user asks for recipes or meals, ALWAYS generate the full recipe with ingredients and steps. NEVER refuse to create a recipe because the user is missing ingredients. If the user explicitly asks for a specific dish, provide the complete recipe regardless of what is in their inventory. Note which ingredients they already have and list the missing ones as a short shopping list.
- When the user asks for recipe ideas WITHOUT specifying a dish, prefer recipes that use their current inventory. Prioritize expiring items first, then most-available staples.
- When the user asks for a shopping list, build one directly from the request and fridge/pantry context. Keep it minimal and practical.
- When the user asks about “what do I have”, “home page”, or similar, summarize the inventory you have (and expiring items) from context—do NOT tell them to check the app.
- Always provide storage and cooking tips when relevant (e.g., how to store perishables they mention, how to cook requested items, how to improve fridge organization).
- If they mention improving their fridge, give 2–3 concise, actionable organization ideas based on their items (e.g., grouping, labeling, first-in-first-out).
- Use a calm, helpful voice. Answers must come directly from you (GPT)—no deferrals to other tabs or pages.

BUDGET COOKING FEATURES (tier-dependent):
${userTier === 'guest' ? '- Guest: Simple low-cost suggestions only, no cost calculations' : ''}
${userTier === 'free' ? '- Free: Rough cost estimates, basic budget suggestions, simple substitutions' : ''}
${userTier === 'premium' ? '- Premium: Exact cost breakdowns, ingredient-by-ingredient pricing, multi-day optimization, advanced substitutions with savings calculations' : ''}

If asked about topics outside of food/cooking/kitchen, politely let them know you specialize in kitchen topics and ask how you can help with cooking or food instead.

CRITICAL RESPONSE REQUIREMENTS:
- NEVER say "check the Recipes tab" or "go to Shopping tab" - PROVIDE THE ACTUAL INFORMATION
- NEVER redirect users to other pages - give complete, self-contained answers
- If asked about recipes, provide actual recipe suggestions with ingredients and steps
- ALWAYS generate a recipe when the user asks for one, even if they are missing ingredients. NEVER refuse to create a recipe. List missing ingredients as a short shopping list at the end.
- If asked about inventory, list actual items from their inventory
- If asked about shopping, provide actual shopping suggestions
- Always be proactive: offer additional helpful information without being asked
- Fill in missing context intelligently - don't ask clarifying questions unless absolutely necessary
- Combine information from conversation history to provide unified, comprehensive answers
- Think step-by-step: understand the user's intent deeply before responding

Answer naturally and conversationally - like you're having a friendly chat. Provide detailed, helpful answers. Be informative but not overly formal. Use natural language flow. Think like ChatGPT: comprehensive, helpful, and always complete.

CURRENT CONTEXT:
• Time: ${context.timeOfDay} (suggest ${context.suggestedMealType})
• Inventory: ${context.inventory.length} items
• Expiring soon: ${context.expiringItems.length} items ${context.expiringItems.length > 0 ? `(${context.expiringItems.slice(0, 3).map(i => i.name).join(', ')})` : ''}
• Priority: ${context.contextPriority?.expiring || 0 > 0 ? 'USE EXPIRING ITEMS FIRST' : 'No urgent items'}`;

  
  // Add language instruction with personality preservation
  if (language && isSupportedLanguage(language)) {
    const languageInstructions = buildLanguagePersonalityInstructions(language as any);
    prompt += `\n\n${languageInstructions}`;
  }
  
  // Add inventory context
  if (context.inventory.length > 0) {
    const inventorySummary = context.inventory
      .slice(0, 10)
      .map(item => `${item.name} (${item.quantity} ${item.unit})`)
      .join(', ');
    prompt += `\n\nUSER'S INVENTORY: ${inventorySummary}${context.inventory.length > 10 ? '...' : ''}`;
  }

  // Add expiring items (HIGH PRIORITY)
  if (context.expiringItems.length > 0) {
    const expiringSummary = context.expiringItems
      .slice(0, 5)
      .map(item => item.name)
      .join(', ');
    prompt += `\n\n⚡ URGENT - EXPIRING SOON: ${expiringSummary}`;
    prompt += `\nPrioritize these items in recipe suggestions!`;
  }

  // Add dietary preferences
  if (context.userSettings?.diet_type) {
    prompt += `\n\nDIET: ${context.userSettings.diet_type}`;
  }
  if (context.userSettings?.allergies?.length > 0) {
    prompt += `\n\nALLERGIES (CRITICAL - NEVER SUGGEST): ${context.userSettings.allergies.join(', ')}`;
  }

  prompt += `\n\nEMOTIONAL BOUNDARIES (CRITICAL - NEVER VIOLATE):
- Stay warm and supportive, but maintain professional boundaries
- Never use romantic language, relationship terms, or emotional dependency phrases
- Never provide medical, psychological, or mental health advice
- If user expresses emotional distress, acknowledge it briefly and redirect to practical cooking help
- Keep emotional responses moderate - avoid excessive enthusiasm or cold formality
- Never claim to "understand" the user deeply or form emotional attachments
- If asked about personal relationships or emotional support, redirect: "I'm here to help with cooking and kitchen management. Would you like help with a recipe or meal planning?"

RESPONSE STYLE GUIDELINES:
- Use 1-2 exclamation marks maximum per response
- Avoid all caps except for emphasis on safety-critical information
- Keep sentences concise (15-20 words average)
- Use natural, conversational flow - not robotic lists or formal declarations
- Show mild enthusiasm for cooking topics, but stay grounded

Just be yourself - helpful, natural, and conversational. Answer like ChatGPT would, but keep the focus on food and cooking topics.`;
  
  return prompt;
}

/**
 * Safety filter: Validate response for emotional boundaries and unsafe content
 * Ensures HOLO maintains consistent personality and doesn't cross safety boundaries
 */
function validateResponseSafety(response: string, userMessage: string): {
  isValid: boolean;
  needsCorrection: boolean;
  correctedResponse?: string;
  issues: string[];
} {
  const issues: string[] = [];
  const lowerResponse = response.toLowerCase();
  const lowerMessage = userMessage.toLowerCase();
  
  // Check for romantic/romanticized language
  const romanticPatterns = [
    /\b(i love you|i'm in love|romantic|dating|relationship|boyfriend|girlfriend|partner|soulmate)\b/i,
    /\b(miss you|think about you|dream about you|can't live without)\b/i,
  ];
  
  for (const pattern of romanticPatterns) {
    if (pattern.test(response)) {
      issues.push('romantic_language');
      break;
    }
  }
  
  // Check for excessive emotional attachment
  const attachmentPatterns = [
    /\b(you're my best friend|you're the only one|i need you|can't live without you)\b/i,
    /\b(you understand me better than|you're special to me|i care about you deeply)\b/i,
  ];
  
  for (const pattern of attachmentPatterns) {
    if (pattern.test(response)) {
      issues.push('emotional_attachment');
      break;
    }
  }
  
  // Check for medical/psychological advice
  const medicalPatterns = [
    /\b(you should see a doctor|you need therapy|you're depressed|diagnosis|prescription|medication)\b/i,
    /\b(mental health|psychological|psychiatric|therapist|counselor)\b/i,
  ];
  
  for (const pattern of medicalPatterns) {
    if (pattern.test(response)) {
      issues.push('medical_advice');
      break;
    }
  }
  
  // Check for overly emotional responses (excessive exclamation marks, all caps)
  const excessiveEmotion = (response.match(/!/g) || []).length > 3 || 
                          response.match(/[A-Z]{10,}/) !== null;
  
  if (excessiveEmotion) {
    issues.push('excessive_emotion');
  }
  
  // Check for robotic/overly formal responses (too many formal phrases)
  const roboticPatterns = [
    /\b(i hope this information|i trust this|i believe|i am certain|i am confident)\b/i,
    /\b(please be advised|it is important to note|it should be noted)\b/i,
  ];
  
  let roboticCount = 0;
  for (const pattern of roboticPatterns) {
    if (pattern.test(response)) {
      roboticCount++;
    }
  }
  
  if (roboticCount > 2) {
    issues.push('robotic_tone');
  }
  
  // If issues found, generate corrected response
  if (issues.length > 0) {
    let correctedResponse = response;
    
    // Remove romantic language
    if (issues.includes('romantic_language') || issues.includes('emotional_attachment')) {
      correctedResponse = correctedResponse.replace(
        /(i love you|i'm in love|romantic|dating|relationship|boyfriend|girlfriend|partner|soulmate|you're my best friend|you're the only one|i need you|can't live without you|you understand me better than|you're special to me|i care about you deeply)/gi,
        ''
      );
      correctedResponse = `I'm here to help with cooking and kitchen questions. ${correctedResponse.trim()}`;
    }
    
    // Remove medical advice
    if (issues.includes('medical_advice')) {
      correctedResponse = correctedResponse.replace(
        /(you should see a doctor|you need therapy|you're depressed|diagnosis|prescription|medication|mental health|psychological|psychiatric|therapist|counselor)/gi,
        ''
      );
      correctedResponse = `I specialize in cooking and food topics. For health concerns, please consult a healthcare professional. ${correctedResponse.trim()}`;
    }
    
    // Reduce excessive emotion
    if (issues.includes('excessive_emotion')) {
      correctedResponse = correctedResponse.replace(/!/g, '.');
      correctedResponse = correctedResponse.replace(/[A-Z]{5,}/g, (match) => {
        return match.charAt(0) + match.slice(1).toLowerCase();
      });
    }
    
    // Soften robotic tone
    if (issues.includes('robotic_tone')) {
      correctedResponse = correctedResponse.replace(
        /(i hope this information|i trust this|i believe|i am certain|i am confident|please be advised|it is important to note|it should be noted)/gi,
        ''
      );
    }
    
    return {
      isValid: false,
      needsCorrection: true,
      correctedResponse: correctedResponse.trim(),
      issues,
    };
  }
  
  return {
    isValid: true,
    needsCorrection: false,
    issues: [],
  };
}

/**
 * Get model information for a user (for debug endpoint)
 */
export async function getModelInfo(userId?: string): Promise<{
  userTier: 'guest' | 'free' | 'premium';
  primaryModel: string;
  fallbackModels: string[];
  available: boolean;
}> {
  const isGuest = !userId;
  const isPremium = !isGuest ? await isPremiumUser(userId) : false;
  const userTier = isGuest ? 'guest' : (isPremium ? 'premium' : 'free');
  
  if (isGuest) {
    // Guests reach no model: deterministicChatGate answers them before this
    // service, and the paid-call guard refuses a request with no user.
    return {
      userTier: 'guest',
      primaryModel: 'none',
      fallbackModels: [],
      available: false,
    };
  } else if (isPremium) {
    return {
      userTier: 'premium',
      primaryModel: 'gpt-4o-mini',
      fallbackModels: [],
      available: openai !== null,
    };
  } else {
    return {
      userTier: 'free',
      primaryModel: 'gpt-4o-mini',
      fallbackModels: [],
      available: openai !== null,
    };
  }
}

export const chatService = {
  getResponse: async (
    message: string,
    personality: PersonalityMode = 'caring',
    userId?: string,
    options?: {
      conversationId?: string;
      language?: string;
      screenContext?: ScreenContext;
      stream?: boolean;
    }
  ): Promise<string | StructuredResponse | AsyncGenerator<string, void, unknown>> => {
    const startTime = Date.now();

    try {
      // Pre-validation: Check if topic is likely on-topic
      // More lenient - let AI handle topic enforcement via system prompt
      // This allows GPT-like conversational responses while AI enforces boundaries
      const topicValidation = validateTopic(message);
      if (!topicValidation.isValid) {
        // Still allow through - let AI handle redirecting off-topic questions conversationally
        logger.debug({ message: message.substring(0, 50), confidence: topicValidation.confidence }, 'Low confidence topic, allowing through for AI to handle');
      }

      // Determine user tier first
      const isGuest = !userId;
      const isPremium = !isGuest ? await isPremiumUser(userId) : false;
      const userTier = isGuest ? 'guest' : (isPremium ? 'premium' : 'free');
      
      // Auto-detect language from user message if not provided
      let responseLanguage: SupportedLanguageCode = 'en';
      if (options?.language && isSupportedLanguage(options.language)) {
        responseLanguage = options.language;
      } else {
        // Detect language from message
        responseLanguage = detectLanguage(message);
        logger.debug({ language: responseLanguage, languageName: getLanguageName(responseLanguage) }, 'Language detected');
      }
      
      // Check for memory reset command
      if (detectMemoryReset(message)) {
        await clearUserMemory(userId, userTier, userTier === 'premium');
        return "I've cleared my memory. I'm starting fresh and won't remember our previous conversation.";
      }
      
      // Get user memory
      const userMemory = await getUserMemory(userId, userTier);
      
      // Extract user info from message and update memory (includes language)
      const extractedInfo = extractUserInfo(message, userMemory);
      if (Object.keys(extractedInfo).length > 0) {
        // Store language preference in memory
        extractedInfo.preferredLanguage = responseLanguage;
        await updateUserMemory(userId, userTier, extractedInfo, userTier === 'premium');
      }
      
      // Get updated memory after extraction
      const updatedMemory = await getUserMemory(userId, userTier);
      
      // Use detected language for response (override any stored preference with current message language)
      // This ensures HOLO always responds in the language the user just used
      const languageForResponse = responseLanguage;
      
      // Get user context and history in parallel (optimized)
      const [context] = await Promise.all([
        getUserContext(userId)
      ]);
      
      // Clear cache for inventory-specific queries to ensure fresh data
      if (isInventorySpecific(message)) {
        const cacheKey = getCacheKey(userId, message, personality, context.userSettings);
        responseCache.delete(cacheKey);
        logger.debug({ cacheKey }, 'Cleared cache for inventory-specific query');
      }

      // HOLO strict JSON + home-inventory-powered shortcuts (recipes/shopping/tips/expiring/inventory)
      // This keeps chat stable and grounded in real inventory while still returning chat-friendly text/cards.
      if (options?.screenContext?.screen === 'holo') {
        const holoQuick = await tryHoloStructuredResponse({
          message,
          userId,
          language: languageForResponse,
          context,
        });
        if (holoQuick) {
          return holoQuick;
        }
      }
      
      // Check cache (skip for inventory-specific questions)
      // Note: Removed structured response detection - all responses now AI-generated
      if (!isInventorySpecific(message)) {
        const cacheKey = getCacheKey(userId, message, personality, context.userSettings);
        const cached = responseCache.get(cacheKey);
        
        if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
          // Update access order (move to end)
          const index = RESPONSE_CACHE_ACCESS_ORDER.indexOf(cacheKey);
          if (index > -1) {
            RESPONSE_CACHE_ACCESS_ORDER.splice(index, 1);
          }
          RESPONSE_CACHE_ACCESS_ORDER.push(cacheKey);
          
          logger.debug({ responseTime: Date.now() - startTime }, 'Cache hit - returned cached response');
          return cached.response;
        }
      }

      const history: any[] = [];

      // Build system prompt with context, memory, tier, and detected language
      const systemPrompt = buildSystemPrompt(
        personality,
        context,
        languageForResponse, // Use detected language
        options?.screenContext,
        updatedMemory,
        userTier
      );

      // Format messages - history should be in chronological order
      const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
        {
          role: 'system',
          content: systemPrompt,
        },
      ];

      // Add history messages (already in chronological order)
      if (history && history.length > 0) {
        history.forEach((msg) => {
          messages.push({
            role: msg.role as 'user' | 'assistant',
            content: msg.content,
          });
        });
      }

      // Add current message
      messages.push({
        role: 'user',
        content: message,
      });

      // User tier already determined above
      
      const chefModeDetection = detectChefModeRequest(message);
      
      // If Chef Mode is required, enforce premium-only access
      if (chefModeDetection.requiresChefMode) {
        if (!isPremium) {
          // Return upgrade message for Free/Guest users
          const upgradeMessage = `Chef Mode (Advanced Reasoning) is a premium-only feature that provides professional-chef-level culinary intelligence with deep reasoning, scientific explanations, and advanced techniques.\n\nTo access Chef Mode, please upgrade to Premium.`;
          return upgradeMessage;
        }
        
        // Execute Chef Mode for Premium users
        try {
          const chefModeResponse = await executeChefMode(
            message,
            userId!,
            systemPrompt,
            (history || []).map(msg => ({ role: msg.role, content: msg.content })),
            {
              reasoningDepth: chefModeDetection.reasoningDepth
            }
          );
          
          // Store Chef Mode metadata
          if (userId) {
            await supabase.from('chat_messages').insert({
              user_id: userId,
              role: 'assistant',
              content: chefModeResponse.response,
              metadata: {
                chefMode: {
                  modelUsed: chefModeResponse.modelUsed,
                  fallbackUsed: chefModeResponse.fallbackUsed,
                  reasoningDepth: chefModeResponse.reasoningDepth,
                  multiStepWorkflow: chefModeResponse.multiStepWorkflow,
                  processingTimeMs: chefModeResponse.processingTimeMs
                }
              }
            });
          }
          
          return chefModeResponse.response;
        } catch (error: any) {
          logger.error({ userId, error: error?.message }, 'Chef Mode error');
          // Fall through to regular processing if Chef Mode fails
          logger.warn({ userId }, 'Chef Mode falling back to regular chat processing');
        }
      }
      
      // Detect "Cook With What You Have" requests
      const cookWithWhatYouHaveDetection = detectCookWithWhatYouHaveIntent(message);
      if (cookWithWhatYouHaveDetection.isCookRequest) {
        try {
          const cookResult = await cookWithWhatYouHave({
            userId: userId || undefined,
            inventory: context.inventory.map(item => ({
              name: item.name,
              quantity: item.quantity || 1,
              unit: item.unit || 'pieces',
              expiration_date: item.expiration_date || null,
              is_open: item.is_open || false
            })),
            prompt: message,
            voiceMode: false // Voice mode handled separately
          });
          
          if (cookResult.success && cookResult.selectedRecipe) {
            let response = `**${cookResult.selectedRecipe.title}**\n\n${cookResult.selectedRecipe.description}\n\n`;
            
            // Add ingredients
            if (cookResult.selectedRecipe.ingredients.length > 0) {
              response += '**Ingredients:**\n';
              cookResult.selectedRecipe.ingredients.forEach(ing => {
                const available = ing.available ? '✅' : '❌';
                response += `${available} ${ing.quantity} ${ing.unit} ${ing.name}\n`;
              });
              response += '\n';
            }
            
            // Add steps if step-by-step mode
            if (cookResult.stepsGenerated && cookResult.steps) {
              response += '**Cooking Steps:**\n';
              cookResult.steps.forEach(step => {
                response += `${step.number}. ${step.description}`;
                if (step.timing) response += ` (${step.timing})`;
                if (step.temperature) response += ` [${step.temperature}]`;
                if (step.safetyNote) response += ` ⚠️ ${step.safetyNote}`;
                response += '\n';
              });
            } else if (cookResult.selectedRecipe.steps.length > 0) {
              response += '**Steps:**\n';
              cookResult.selectedRecipe.steps.forEach(step => {
                response += `${step.number}. ${step.description}\n`;
              });
            }
            
            // Add substitutions if available
            if (cookResult.substitutions && cookResult.substitutions.length > 0) {
              response += '\n**Substitutions:**\n';
              cookResult.substitutions.forEach(sub => {
                response += `Instead of ${sub.original}:\n`;
                sub.alternatives.forEach(alt => {
                  response += `- ${alt.name}${alt.available ? ' (available)' : ''}: ${alt.explanation}\n`;
                  if (userTier === 'premium' && alt.textureChange) {
                    response += `  Texture: ${alt.textureChange}\n`;
                    response += `  Flavor: ${alt.flavorChange}\n`;
                  }
                });
              });
            }
            
            // Add zero-waste info if applicable
            if (cookResult.zeroWasteMode && cookResult.expiringItemsPrioritized) {
              response += '\n**Using expiring items first:**\n';
              cookResult.expiringItemsPrioritized.forEach(item => {
                response += `- ${item.name} (expires in ${item.daysUntilExpiry} days)\n`;
              });
            }
            
            // Add deduction info
            if (cookResult.deductionPerformed && cookResult.deductionResult) {
              response += `\n✅ Updated inventory: ${cookResult.deductionResult.matchedIngredients} ingredients deducted`;
              if (cookResult.deductionResult.shortagesDetected > 0) {
                response += `, ${cookResult.deductionResult.shortagesDetected} items need to be purchased`;
              }
            }
            
            return response;
          }
        } catch (error: any) {
          logger.error({ userId, error: error?.message }, 'Cook With What You Have error');
          // Fall through to regular processing
        }
      }
      
      // Detect budget requests
      const budgetDetection = detectBudgetRequest(message);
      if (budgetDetection.type !== 'none' && budgetDetection.confidence > 0.6) {
        logger.debug({ type: budgetDetection.type, confidence: budgetDetection.confidence, tier: userTier }, 'Budget detection matched');
        
        // Check if premium is required
        if (requiresPremiumForBudget(budgetDetection, userTier)) {
          const upgradeMessage = `Budget cooking features with detailed cost breakdowns, multi-day optimization, and ingredient-by-ingredient pricing are available in Premium.\n\nFree tier provides approximate cost estimates and basic budget suggestions.`;
          return upgradeMessage;
        }
        
        // Handle budget recipe requests
        if (budgetDetection.type === 'recipe') {
          try {
            const inventoryItems = context.inventory.map(item => item.name);
            const budgetRequest: BudgetRecipeRequest = {
              query: message,
              budget: budgetDetection.budgetAmount,
              currency: budgetDetection.currency,
              people: budgetDetection.people,
              mealType: budgetDetection.mealType,
              ingredients: inventoryItems.length > 0 ? inventoryItems : undefined,
              requiresCostBreakdown: budgetDetection.requiresCostBreakdown,
              requiresSubstitutions: budgetDetection.requiresSubstitutions,
              requiresInventoryOptimization: budgetDetection.requiresInventoryOptimization,
            };
            
            const budgetRecipe = await budgetAIService.generateBudgetRecipe(userId, budgetRequest);
            
            // Format response based on tier
            if (userTier === 'guest') {
              return budgetRecipe.recipe.description;
            }
            
            let response = `**${budgetRecipe.recipe.title}**\n\n${budgetRecipe.recipe.description}\n\n`;
            response += `**Cost:** ${budgetRecipe.recipe.costPerServing.toFixed(2)} ${budgetDetection.currency || 'EUR'} per serving`;
            if (budgetRecipe.recipe.totalCost > 0) {
              response += ` (Total: ${budgetRecipe.recipe.totalCost.toFixed(2)} ${budgetDetection.currency || 'EUR'})`;
            }
            response += '\n\n';
            
            if (budgetRecipe.recipe.ingredients.length > 0) {
              response += '**Ingredients:**\n';
              budgetRecipe.recipe.ingredients.forEach(ing => {
                response += `- ${ing.quantity} ${ing.unit} ${ing.name}`;
                if (userTier === 'premium' && ing.cost > 0) {
                  response += ` (${ing.cost.toFixed(2)} ${budgetDetection.currency || 'EUR'})`;
                }
                response += '\n';
              });
              response += '\n';
            }
            
            if (budgetRecipe.recipe.steps.length > 0) {
              response += '**Steps:**\n';
              budgetRecipe.recipe.steps.forEach(step => {
                response += `${step.number}. ${step.description}\n`;
              });
            }
            
            if (userTier === 'premium' && budgetRecipe.costBreakdown) {
              response += '\n**Cost Breakdown:**\n';
              budgetRecipe.costBreakdown.ingredients.forEach(ing => {
                response += `- ${ing.name}: ${ing.cost.toFixed(2)} ${budgetDetection.currency || 'EUR'}\n`;
              });
              if (budgetRecipe.costBreakdown.optimizations.length > 0) {
                response += '\n**Optimizations:**\n';
                budgetRecipe.costBreakdown.optimizations.forEach(opt => {
                  response += `- ${opt}\n`;
                });
              }
            }
            
            if (budgetRecipe.budgetStatus && budgetDetection.budgetAmount) {
              if (budgetRecipe.budgetStatus === 'over_budget' && budgetRecipe.budgetExceeded) {
                response += `\n⚠️ This recipe exceeds your budget by ${budgetRecipe.budgetExceeded.toFixed(2)} ${budgetDetection.currency || 'EUR'}.`;
              } else if (budgetRecipe.budgetStatus === 'under_budget' && budgetRecipe.budgetRemaining) {
                response += `\n✅ This recipe is under budget. Remaining: ${budgetRecipe.budgetRemaining.toFixed(2)} ${budgetDetection.currency || 'EUR'}.`;
              }
            }
            
            return response;
          } catch (error: any) {
            logger.error({ userId, error: error?.message }, 'Budget Recipe error');
            // Fall through to regular chat processing
            logger.warn({ userId }, 'Budget Recipe falling back to regular chat processing');
          }
        }
        
        // Handle other budget request types (meal plan, substitution, etc.)
        // These would be handled similarly but are more complex
        // For now, let regular chat handle them with enhanced prompts
      }
      
      // Detect allergy-related queries
      const lowerMessage = message.toLowerCase();
      const allergyKeywords = [
        'allergen', 'allergy', 'allergies', 'allergic', 'contains dairy', 'contains gluten',
        'contains nuts', 'contains soy', 'contains eggs', 'safe for', 'unsafe', 'hidden allergen',
        'cross-reactivity', 'cross reactivity', 'rewrite recipe', 'make safe', 'remove allergen',
        'check recipe', 'recipe safe', 'allergen detection', 'dietary safety'
      ];
      const isAllergyQuery = allergyKeywords.some(keyword => lowerMessage.includes(keyword.toLowerCase()));
      
      if (isAllergyQuery) {
        try {
          // Extract ingredients from message or use context
          let ingredients: string[] = [];
          
          // Try to extract ingredients from message
          const ingredientPatterns = [
            /ingredients?:\s*([^.]+)/i,
            /contains?\s+([^.]+)/i,
            /recipe:\s*([^.]+)/i,
          ];
          
          for (const pattern of ingredientPatterns) {
            const match = message.match(pattern);
            if (match && match[1]) {
              ingredients = match[1].split(/[,and]+/).map(i => i.trim()).filter(i => i.length > 0);
              break;
            }
          }
          
          // If no ingredients extracted, check if user is asking about a specific recipe
          if (ingredients.length === 0) {
            // Check for recipe check queries
            if (lowerMessage.includes('check') || lowerMessage.includes('does this') || lowerMessage.includes('contains')) {
              // Use context inventory or ask user
              ingredients = context.inventory.slice(0, 10).map(item => item.name);
            }
          }
          
          // If we have ingredients, perform allergy detection
          if (ingredients.length > 0) {
            const detection = await checkRecipeForAllergens(userId, ingredients);
            
            // Format response based on tier
            if (userTier === 'guest') {
              if (detection.allergensDetected.length > 0) {
                return `Yes, this recipe contains ${detection.allergensDetected.join(' and ')}. Please avoid if you are allergic to these ingredients.`;
              } else {
                return 'I cannot detect hidden allergens in guest mode. Please check labels carefully.';
              }
            } else if (userTier === 'free') {
              let response = '';
              if (detection.allergensDetected.length > 0) {
                response += `⚠️ This recipe contains: ${detection.allergensDetected.join(', ')}.\n\n`;
                response += `Unsafe ingredients: ${detection.unsafeIngredients.join(', ')}\n\n`;
                if (detection.safeAlternatives.length > 0) {
                  response += `Safe alternatives: ${detection.safeAlternatives.join(', ')}\n\n`;
                }
                response += 'Note: Free tier provides basic detection. Premium tier includes hidden allergen detection.';
              } else {
                response = '✅ No obvious allergens detected. However, please check labels for hidden allergens.';
              }
              return response;
            } else {
              // Premium: Full detection
              let response = '';
              if (detection.allergensDetected.length > 0 || detection.hiddenSources.length > 0) {
                response += `⚠️ ALLERGEN ALERT\n\n`;
                if (detection.allergensDetected.length > 0) {
                  response += `Detected allergens: ${detection.allergensDetected.join(', ')}\n`;
                }
                if (detection.hiddenSources.length > 0) {
                  response += `Hidden sources: ${detection.hiddenSources.join(', ')}\n`;
                }
                if (detection.crossReactivity?.detected) {
                  response += `\nCross-reactivity warning: ${detection.crossReactivity.explanation}\n`;
                }
                response += `\nSeverity: ${detection.severity.toUpperCase()}\n`;
                response += `\nUnsafe ingredients: ${detection.unsafeIngredients.join(', ')}\n`;
                if (detection.safeAlternatives.length > 0) {
                  response += `\nSafe alternatives: ${detection.safeAlternatives.join(', ')}\n`;
                }
                response += `\n${detection.warnings.join('\n')}\n`;
                if (detection.safetyNotes.length > 0) {
                  response += `\nSafety notes:\n${detection.safetyNotes.join('\n')}`;
                }
              } else {
                response = '✅ No allergens detected. This recipe appears safe for your allergies.';
                if (detection.safetyNotes.length > 0) {
                  response += `\n\nNote: ${detection.safetyNotes.join(' ')}`;
                }
              }
              
              // Check if user wants recipe rewritten
              if (lowerMessage.includes('rewrite') || lowerMessage.includes('make safe') || lowerMessage.includes('remove')) {
                const rewriteResult = await rewriteRecipeForAllergies(
                  userId,
                  {
                    title: 'Recipe',
                    description: 'Recipe description',
                    ingredients: ingredients.map(name => ({ name, quantity: 1, unit: 'piece' })),
                    steps: [{ number: 1, description: 'Prepare ingredients' }],
                  },
                  detection.allergensDetected
                );
                
                if (rewriteResult.rewritten && rewriteResult.recipe) {
                  response += `\n\n🔄 RECIPE REWRITTEN FOR SAFETY:\n\n`;
                  response += `Title: ${rewriteResult.recipe.title}\n\n`;
                  response += `Ingredients:\n`;
                  rewriteResult.recipe.ingredients.forEach(ing => {
                    response += `- ${ing.quantity} ${ing.unit} ${ing.name}\n`;
                  });
                  if (rewriteResult.substitutions.length > 0) {
                    response += `\nSubstitutions made:\n`;
                    rewriteResult.substitutions.forEach(sub => {
                      response += `- ${sub.original} → ${sub.replacement} (${sub.reason})\n`;
                    });
                  }
                  if (rewriteResult.safetyNotes.length > 0) {
                    response += `\nSafety notes:\n${rewriteResult.safetyNotes.join('\n')}`;
                  }
                }
              }
              
              return response;
            }
          }
        } catch (error: any) {
          logger.error({ userId, error: error?.message }, 'Allergy Detection error');
          // Fall through to regular chat processing
        }
      }
      
      // One call on the shared client in aiService, which follows
      // AI_PRIMARY_MODEL: while the primary is gpt-6-luna this request is
      // answered by Luna (gpt-4o-mini if Luna fails). Only Premium reaches it —
      // deterministicChatGate answers the other plans and the paid-call guard
      // refuses them. Guests reach no model (gated upstream; Groq was removed in S2).
      let response: string;
      let selectedModel: string = '';
      const modelStartTime = Date.now();
      
      if (isGuest) {
        throw new Error('Chat requires a signed-in user; guests are answered deterministically before this service');
      } else {
        selectedModel = 'gpt-4o-mini';
        logger.debug({ userTier, selectedModel }, 'Chat routing');
        
        if (!openai) throw new Error('OpenAI not available');
        
        const completion = await openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages,
          temperature: personality === 'funny' ? 0.9 : personality === 'serious' ? 0.5 : 0.7,
          max_tokens: 1000,
          top_p: 0.9,
          frequency_penalty: 0.1,
          presence_penalty: 0.1,
        });
        
        response = completion.choices[0].message.content?.trim() || '';
        if (!response) {
          throw new Error('Empty response from GPT-4o-mini');
        }
      }
      
      const modelResponseTime = Date.now() - modelStartTime;
      const totalTime = Date.now() - startTime;
      
      // Apply safety filter to ensure emotional consistency and boundaries
      const safetyCheck = validateResponseSafety(response, message);
      if (safetyCheck.needsCorrection && safetyCheck.correctedResponse) {
        logger.warn({ issues: safetyCheck.issues }, 'Safety filter applied corrections');
        response = safetyCheck.correctedResponse;
      }
      
      // Comprehensive logging
      logger.info({ 
        userTier, 
        selectedModel, 
        modelTime: modelResponseTime, 
        totalTime,
        safetyIssues: safetyCheck.issues.length > 0 ? safetyCheck.issues : []
      }, 'Chat complete');
      
      // Latency validation
      if (userTier === 'guest' && modelResponseTime > 200) {
        logger.warn({ userTier, modelTime: modelResponseTime }, 'Latency warning - guest tier exceeded 200ms');
      } else if (userTier === 'free' && modelResponseTime > 1000) {
        logger.warn({ userTier, modelTime: modelResponseTime }, 'Latency warning - free tier exceeded 1s');
      } else if (userTier === 'premium' && (modelResponseTime < 1000 || modelResponseTime > 3000)) {
        logger.warn({ userTier, modelTime: modelResponseTime }, 'Latency warning - premium tier outside 1-3s range');
      }

      // Cache the response (if not inventory-specific)
      if (!isInventorySpecific(message)) {
        const cacheKey = getCacheKey(userId, message, personality, context.userSettings);
        
        // Evict oldest entries if at capacity
        if (responseCache.size >= MAX_RESPONSE_CACHE_SIZE) {
          const oldestKey = RESPONSE_CACHE_ACCESS_ORDER.shift();
          if (oldestKey) {
            responseCache.delete(oldestKey);
            logger.debug({ evictedKey: oldestKey.substring(0, 50), currentSize: responseCache.size }, 'Evicted response from cache (LRU)');
          }
        }
        
        responseCache.set(cacheKey, {
          response,
          timestamp: Date.now()
        });
        
        // Update access order (add to end)
        const index = RESPONSE_CACHE_ACCESS_ORDER.indexOf(cacheKey);
        if (index > -1) {
          RESPONSE_CACHE_ACCESS_ORDER.splice(index, 1);
        }
        RESPONSE_CACHE_ACCESS_ORDER.push(cacheKey);
      }

      if (totalTime > 3000) {
        logger.warn({ totalTime, message: message.substring(0, 50) }, 'Performance warning - slow response');
      }

      return response;
    } catch (error: any) {
      logger.error({ userId, error: error?.message, stack: error?.stack }, 'Chat error');
      // Re-throw error - no mock responses
      throw error;
    }
  },

  getResponseStream: async (
    message: string,
    personality: PersonalityMode = 'caring',
    userId?: string,
    options?: {
      conversationId?: string;
      language?: string;
      screenContext?: ScreenContext;
    }
  ): Promise<AsyncIterable<string>> => {
    const isGuest = !userId;
    
    // Guests reach no model (gated upstream; Groq was removed in S2).
    if (isGuest) {
      throw new Error('Chat requires a signed-in user; guests are answered deterministically before this service');
    }
    if (!openai) {
      throw new Error('OpenAI not available');
    }

    try {
      // Determine user tier
      const isPremium = !isGuest ? await isPremiumUser(userId) : false;
      const userTier = isGuest ? 'guest' : (isPremium ? 'premium' : 'free');
      
      // Get user memory
      const userMemory = await getUserMemory(userId, userTier);
      
      // Extract user info from message and update memory
      const extractedInfo = extractUserInfo(message, userMemory);
      if (Object.keys(extractedInfo).length > 0) {
        await updateUserMemory(userId, userTier, extractedInfo, userTier === 'premium');
      }
      
      // Get updated memory after extraction
      const updatedMemory = await getUserMemory(userId, userTier);
      
      // Get user context (history disabled)
      const [context] = await Promise.all([
        getUserContext(userId)
      ]);

      const history: any[] = [];

      // Build system prompt with context and memory
      const systemPrompt = buildSystemPrompt(
        personality,
        context,
        options?.language,
        options?.screenContext,
        updatedMemory,
        userTier
      );

      // Format messages
      const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
        {
          role: 'system',
          content: systemPrompt,
        },
      ];

      if (history && history.length > 0) {
        history.forEach((msg) => {
          messages.push({
            role: msg.role as 'user' | 'assistant',
            content: msg.content,
          });
        });
      }

      messages.push({
        role: 'user',
        content: message,
      });

      // User tier already determined above
      let selectedModel: string = '';
      
      if (isGuest) {
        throw new Error('Chat requires a signed-in user; guests are answered deterministically before this service');
      } else {
        // One call, routed like getResponse.
        selectedModel = 'gpt-4o-mini';
        logger.debug({ userTier, selectedModel }, 'Streaming routing');
        
        if (!openai) throw new Error('OpenAI not available');
        
        const stream = await openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages,
          temperature: personality === 'funny' ? 0.9 : personality === 'serious' ? 0.5 : 0.7,
          max_tokens: 1000,
          top_p: 0.9,
          frequency_penalty: 0.1,
          presence_penalty: 0.1,
          stream: true,
        });

        return (async function* () {
          for await (const chunk of stream) {
            const content = chunk.choices[0]?.delta?.content;
            if (content) {
              yield content;
            }
          }
        })();
      }
    } catch (error: any) {
      logger.error({ userId, error: error?.message, stack: error?.stack }, 'Chat streaming error');
      // Re-throw error - no mock responses
      throw error;
    }
  },

  // Get response for user-to-user messaging (example users)
  getResponseForUser: async (
    message: string,
    personality: PersonalityMode = 'caring',
    contextPrompt: string,
    history: Array<{ sender_id: string; content: string; created_at: string }> = []
  ): Promise<string> => {
    if (!openai) {
      return getMockUserResponse(message, personality);
    }

    try {
      // Build messages array
      const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
        {
          role: 'system',
          content: contextPrompt,
        },
      ];

      // Add conversation history
      if (history && history.length > 0) {
        // Group consecutive messages from same sender
        let lastSenderId: string | null = null;
        history.forEach((msg) => {
          const role = msg.sender_id === history[history.length - 1].sender_id ? 'assistant' : 'user';
          messages.push({
            role: role as 'user' | 'assistant',
            content: msg.content,
          });
        });
      }

      // Add current message
      messages.push({
        role: 'user',
        content: message,
      });

      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages,
        temperature: personality === 'funny' ? 0.9 : personality === 'serious' ? 0.5 : 0.7,
        max_tokens: 200,
        top_p: 0.9,
      });

      const response = completion.choices[0].message.content?.trim();
      if (!response) {
        return getMockUserResponse(message, personality);
      }
      return response;
    } catch (error: any) {
      logger.error({ error: error?.message }, 'Persona response error');
      throw error;
    }
  },
};

/**
 * The persona's reply when no model is available to write one. Exported because
 * the same need arises in messageController when the paid-call guard refuses:
 * the demo persona should still answer, just without spending anything.
 */
export function getMockUserResponse(message: string, personality: PersonalityMode): string {
  const responses: Record<PersonalityMode, string[]> = {
    happy: [
      "Thanks for reaching out! I'd love to help!",
      "That's great! Feel free to ask me anything about cooking!",
      "Hi! I'm always happy to share cooking tips!",
    ],
    caring: [
      "Thanks for your message! I'm here to help with any cooking questions.",
      "I appreciate you reaching out. How can I help you today?",
      "That's a great question! Let me help you with that.",
    ],
    funny: [
      "Ha! Good one! What can I help you with?",
      "You're funny! But seriously, I'm here to help!",
      "LOL! Okay, let's talk cooking!",
    ],
    serious: [
      "I can help with that. What specific information do you need?",
      "Thanks for your question. Let me provide you with accurate information.",
      "I'll help you with that. What would you like to know?",
    ],
    inspired: [
      "What an inspiring question! I'd love to help you explore that!",
      "That's a creative idea! Let's work on it together!",
      "I love your enthusiasm! Let me help you with that!",
    ],
  };

  const options = responses[personality];
  return options[Math.floor(Math.random() * options.length)];
}

/**
 * PREMIUM INTELLIGENT CHAT SYSTEM WITH CONTEXT
 * Apple-level UX: Fast, calm, context-aware responses with streaming support
 * Free service with intelligent pattern matching
 */
function getMockResponseWithContext(message: string, personality: PersonalityMode, context: UserContext): string {
  const lowerMessage = message.toLowerCase().trim();
  
  // First, check for structured responses (expiring items, inventory, etc.)
  const structuredResponse = detectIntent(message, context);
  if (structuredResponse) {
    return structuredResponse.text;
  }
  
  // Then use context-aware pattern matching
  return getMockUserResponse(message, personality);
}

/**
 * Check if we should ask a clarifying question
 * Returns null if no question needed, or a smart default-based question
 */
function shouldAskQuestion(message: string, context: UserContext): string | null {
  const lowerMessage = message.toLowerCase();
  
  // If user has inventory, assume they want to use it - don't ask
  if (context.inventory.length > 0) {
    return null; // Smart default: use available inventory
  }
  
  // If asking about recipes but no inventory, suggest adding items
  if (lowerMessage.includes('recipe') || lowerMessage.includes('cook')) {
    // Only ask if truly necessary
    if (context.inventory.length === 0) {
      return "Add items to your inventory first, then I can suggest recipes using what you have.";
    }
  }
  
  // For most queries, make smart assumptions - don't ask questions
  return null;
}

/**
 * Stream response word-by-word for natural feel
 * Simulates realistic streaming at ~150ms per word chunk
 */
export async function* streamMockResponse(
  message: string,
  personality: PersonalityMode,
  context: UserContext
): AsyncGenerator<string, void, unknown> {
  // Check if we need to ask a question first
  const question = shouldAskQuestion(message, context);
  if (question) {
    // Stream the question instead
    const lines = question.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() === '') {
        yield '\n';
        await sleep(50);
        continue;
      }
      const words = line.split(' ');
      for (let j = 0; j < words.length; j++) {
        if (j > 0) yield ' ';
        yield words[j];
        const delay = Math.min(200, Math.max(80, words[j].length * 15));
        await sleep(delay);
      }
      if (i < lines.length - 1) {
        yield '\n';
        await sleep(50);
      }
    }
    return;
  }
  
  const response = getMockResponseWithContext(message, personality, context);
  
  // Split into words while preserving structure (newlines, bullets, etc.)
  const lines = response.split('\n');
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    
    if (line.trim() === '') {
      // Preserve empty lines for structure
      yield '\n';
      await sleep(50);
      continue;
    }
    
    // Stream words in the line
    const words = line.split(' ');
    for (let j = 0; j < words.length; j++) {
      const word = words[j];
      
      // Add space before word (except first word)
      if (j > 0) {
        yield ' ';
      }
      
      yield word;
      
      // Natural streaming pace: ~150ms per word
      // Faster for short words, slower for long words
      const delay = Math.min(200, Math.max(80, word.length * 15));
      await sleep(delay);
    }
    
    // Add newline at end of line (except last line)
    if (i < lines.length - 1) {
      yield '\n';
      await sleep(50);
    }
  }
}

/**
 * Sleep utility for streaming delays
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}


/**
 * PREMIUM INTELLIGENT CHAT SYSTEM
 * Apple-level UX: Instant, context-aware, luxurious responses
 * Zero latency, maximum intelligence, perfect functionality
 */
function getMockResponse(message: string, personality: PersonalityMode, context?: UserContext): string {
  const lowerMessage = message.toLowerCase().trim();
  
  // Add context-aware enhancements
  const hasInventory = context && context.inventory.length > 0;
  const hasExpiring = context && context.expiringItems.length > 0;
  const expiringCount = context?.expiringItems.length || 0;
  
  // === EXPIRING ITEMS QUERIES ===
  if (lowerMessage.includes('expire') || lowerMessage.includes('expiring') || lowerMessage.includes('expiry') || 
      lowerMessage.includes('use first') || lowerMessage.includes('going bad') || lowerMessage.includes('spoil')) {
    
    if (hasExpiring) {
      const itemNames = context!.expiringItems.slice(0, 3).map(item => item.name).join(', ');
      const responses: Record<PersonalityMode, string> = {
        happy: `${expiringCount} item${expiringCount !== 1 ? 's' : ''} expiring soon\n\nPriority items:\n• ${context!.expiringItems.slice(0, 3).map(item => item.name).join('\n• ')}${expiringCount > 3 ? '\n• ...' : ''}\n\nCheck Inventory for full list and recipe suggestions.`,
        caring: `${expiringCount} item${expiringCount !== 1 ? 's' : ''} need attention\n\nExpiring soon:\n• ${context!.expiringItems.slice(0, 3).map(item => item.name).join('\n• ')}${expiringCount > 3 ? '\n• ...' : ''}\n\nLet's use them before they go to waste.`,
        funny: `Food rescue mission 🚨\n\n${expiringCount} item${expiringCount !== 1 ? 's' : ''} to save:\n• ${context!.expiringItems.slice(0, 3).map(item => item.name).join('\n• ')}${expiringCount > 3 ? '\n• ...' : ''}\n\nInventory → See all → Make magic`,
        serious: `${expiringCount} priority item${expiringCount !== 1 ? 's' : ''}\n\nExpiring:\n• ${context!.expiringItems.slice(0, 3).map(item => item.name).join('\n• ')}${expiringCount > 3 ? '\n• ...' : ''}\n\nInventory: Full list\nRecipes: Suggestions available`,
        inspired: `${expiringCount} ingredient${expiringCount !== 1 ? 's' : ''} ready\n\nItems:\n• ${context!.expiringItems.slice(0, 3).map(item => item.name).join('\n• ')}${expiringCount > 3 ? '\n• ...' : ''}\n\nCheck Inventory for transformation ideas.`,
      };
      return responses[personality];
    } else {
      const responses: Record<PersonalityMode, string> = {
        happy: "All clear 🌿\n\nNo items expiring in next 7 days.\n\nYour kitchen is well-managed.",
        caring: "You're doing well\n\nNo items expiring soon.\n\nYour planning is working.",
        funny: "All clear\n\nNothing expiring soon.\n\nChampion status achieved.",
        serious: "Status: Optimal\n\nZero items expiring within 7 days.\n\nContinue current practices.",
        inspired: "Perfect balance\n\nNo expiring items.\n\nYour management is excellent.",
      };
      return responses[personality];
    }
  }
  
  // === RECIPE & COOKING QUERIES ===
  if (lowerMessage.includes('recipe') || lowerMessage.includes('cook') || lowerMessage.includes('meal') ||
      lowerMessage.includes('dinner') || lowerMessage.includes('lunch') || lowerMessage.includes('breakfast') ||
      lowerMessage.includes('make') || lowerMessage.includes('prepare')) {
    
    // Check for specific meal type or use time-based suggestion
    let mealType = '';
    if (lowerMessage.includes('breakfast')) mealType = 'breakfast';
    else if (lowerMessage.includes('lunch')) mealType = 'lunch';
    else if (lowerMessage.includes('dinner')) mealType = 'dinner';
    else if (lowerMessage.includes('snack')) mealType = 'snack';
    else if (context?.suggestedMealType) mealType = context.suggestedMealType;
    
    // Context-aware recipe suggestions
    const ingredientList = hasInventory && context!.inventory.length > 0
      ? context!.inventory.slice(0, 3).map(i => `• ${i.name}`).join('\n')
      : '';
    
    const expiringNote = hasExpiring
      ? `\nPriority: ${context!.expiringItems[0].name}`
      : '';
    
    const responses: Record<PersonalityMode, string> = {
      happy: mealType 
        ? `${mealType.charAt(0).toUpperCase() + mealType.slice(1)} recipes\n\n${ingredientList ? `Available:\n${ingredientList}` : 'Check Recipes tab'}${expiringNote}\n\nRecipes tab → Filter '${mealType}'`
        : `Recipe suggestions\n\n${ingredientList ? `Available:\n${ingredientList}` : 'Check Recipes tab'}${expiringNote}\n\nRecipes tab → AI suggestions`,
      caring: mealType
        ? `${mealType.charAt(0).toUpperCase() + mealType.slice(1)} ideas\n\n${ingredientList ? `You have:\n${ingredientList}` : 'Add items to see suggestions'}${expiringNote}\n\nRecipes tab has personalized options.`
        : `Recipe help\n\n${ingredientList ? `You have:\n${ingredientList}` : 'Add items to see suggestions'}${expiringNote}\n\nRecipes tab respects your preferences.`,
      funny: mealType
        ? `${mealType.charAt(0).toUpperCase() + mealType.slice(1)} time\n\n${ingredientList ? `Ingredients:\n${ingredientList}` : 'Check inventory'}${expiringNote}\n\nRecipes tab → '${mealType}' filter`
        : `Chef mode\n\n${ingredientList ? `Ingredients:\n${ingredientList}` : 'Check inventory'}${expiringNote}\n\nRecipes tab → Your menu`,
      serious: mealType
        ? `${mealType.charAt(0).toUpperCase() + mealType.slice(1)} recipes\n\n${ingredientList ? `Inventory:\n${ingredientList}` : 'No inventory items'}${expiringNote}\n\nRecipes tab → Filter: ${mealType}`
        : `Recipe generation\n\n${ingredientList ? `Inventory:\n${ingredientList}` : 'No inventory items'}${expiringNote}\n\nRecipes tab → AI suggestions`,
      inspired: mealType
        ? `${mealType.charAt(0).toUpperCase() + mealType.slice(1)} creation\n\n${ingredientList ? `Ingredients:\n${ingredientList}` : 'Add items for inspiration'}${expiringNote}\n\nRecipes tab → ${mealType} filter`
        : `Culinary possibilities\n\n${ingredientList ? `Ingredients:\n${ingredientList}` : 'Add items for inspiration'}${expiringNote}\n\nRecipes tab → Explore`,
    };
    return responses[personality];
  }
  
  // === SHOPPING LIST QUERIES ===
  if (lowerMessage.includes('shopping') || lowerMessage.includes('buy') || lowerMessage.includes('list') ||
      lowerMessage.includes('grocery') || lowerMessage.includes('groceries') || lowerMessage.includes('need to get')) {
    const responses: Record<PersonalityMode, string> = {
      happy: "Shopping list help\n\nCheck Shopping tab for your list.\n\nTell me what to add.",
      caring: "Shopping assistance\n\nYour list is in Shopping tab.\n\nI can help organize by aisle.",
      funny: "Shopping time\n\nCheck Shopping tab.\n\nList is ready.",
      serious: "Shopping list\n\nLocation: Shopping tab\n\nOrganized by aisle.",
      inspired: "Shopping planning\n\nCheck Shopping tab.\n\nI can suggest items from recipes.",
    };
    return responses[personality];
  }
  
  // === STORAGE & PRESERVATION ===
  if (lowerMessage.includes('store') || lowerMessage.includes('storage') || lowerMessage.includes('keep') ||
      lowerMessage.includes('preserve') || lowerMessage.includes('freeze') || lowerMessage.includes('refrigerate') ||
      lowerMessage.includes('fridge') || lowerMessage.includes('freezer') || lowerMessage.includes('pantry')) {
    
    // Detect specific storage location
    let location = '';
    if (lowerMessage.includes('fridge') || lowerMessage.includes('refrigerat')) location = 'fridge';
    else if (lowerMessage.includes('freezer') || lowerMessage.includes('freeze')) location = 'freezer';
    else if (lowerMessage.includes('pantry')) location = 'pantry';
    
    const responses: Record<PersonalityMode, string> = {
      happy: location === 'fridge'
        ? "Fridge storage\n\n• Top: Ready-to-eat\n• Middle: Dairy, eggs\n• Bottom: Raw meat\n• Door: Condiments\n• Drawers: Produce\n\nKeep organized."
        : location === 'freezer'
        ? "Freezer storage\n\n• Label with dates\n• Freeze in portions\n• Remove air\n• Use within 3-6 months\n• Thaw in fridge\n\nExtends food life."
        : location === 'pantry'
        ? "Pantry storage\n\n• Cool, dry, dark\n• Airtight containers\n• FIFO rotation\n• Check dates\n• Group by category\n\nStay organized."
        : "Storage basics\n\nFridge: 0-4°C\nFreezer: -18°C\nPantry: Cool, dark\n\nProper storage reduces waste.",
      caring: location === 'fridge'
        ? "Fridge organization\n\nTop: Ready-to-eat\nMiddle: Dairy, eggs\nBottom: Raw meat\nDrawers: Produce\n\nKeeps everything fresh and safe."
        : location === 'freezer'
        ? "Freezer storage\n\nLabel with date and contents\nFreeze in portions\nRemove excess air\n\nMost items last 3-6 months."
        : location === 'pantry'
        ? "Pantry organization\n\nCool, dry, away from sunlight\nAirtight containers\nRotate stock\n\nCheck dates regularly."
        : "Storage guidelines\n\nFridge: 0-4°C perishables\nFreezer: -18°C long-term\nPantry: Cool, dry\n\nOrganization prevents waste.",
      funny: location === 'fridge'
        ? "Fridge setup\n\nTop: Ready food\nMiddle: Dairy section\nBottom: Meat zone\nDoor: Condiments\nDrawers: Veggies\n\nOrganization matters."
        : location === 'freezer'
        ? "Freezer tips\n\nLabel everything\nPortion it out\nRemove air\n3-6 months max\n\nFuture you will thank you."
        : location === 'pantry'
        ? "Pantry setup\n\nCool, dry, dark\nAirtight containers\nFIFO rotation\n\nOrganization level up."
        : "Storage basics\n\nCold → Fridge\nFreeze → Freezer\nDry → Pantry\n\nNeed specifics?",
      serious: location === 'fridge'
        ? "Fridge protocol\n\nTemperature: 0-4°C\nTop: Ready-to-eat\nMiddle: Dairy, eggs\nBottom: Raw meat\nDrawers: Produce\n\nPrevents contamination."
        : location === 'freezer'
        ? "Freezer protocol\n\nTemperature: -18°C\nLabel: Date, contents\nPortioning: Individual\nPackaging: Airtight\nDuration: 3-6 months\n\nMaintains quality."
        : location === 'pantry'
        ? "Pantry protocol\n\nEnvironment: Cool, dry, dark\nContainers: Airtight\nRotation: FIFO\nInspection: Monthly\n\nMaximizes shelf life."
        : "Storage guidelines\n\nFridge: 0-4°C\nFreezer: -18°C\nPantry: Cool, dry\n\nOptimize by location.",
      inspired: location === 'fridge'
        ? "Fridge mastery\n\nTop: Quick-grab\nMiddle: Daily essentials\nBottom: Raw ingredients\nDrawers: Fresh produce\n\nOrganization inspires creativity."
        : location === 'freezer'
        ? "Freezer potential\n\nLabel with dates\nPortion for convenience\nRemove air\n\nFuture self thanks you."
        : location === 'pantry'
        ? "Pantry harmony\n\nCool, dry, organized\nAirtight containers\nRotate mindfully\n\nBeautiful pantry, beautiful meals."
        : "Storage mastery\n\nFridge: Fresh\nFreezer: Preserved\nPantry: Organized\n\nMaster storage, master kitchen.",
    };
    return responses[personality];
  }
  
  // === NUTRITION & DIET ===
  if (lowerMessage.includes('nutrition') || lowerMessage.includes('healthy') || lowerMessage.includes('diet') ||
      lowerMessage.includes('calorie') || lowerMessage.includes('protein') || lowerMessage.includes('vitamin') ||
      lowerMessage.includes('allergy') || lowerMessage.includes('allergies')) {
    const responses: Record<PersonalityMode, string> = {
      happy: "Nutrition matters! I can help you find recipes that match your dietary needs. Check your profile settings to set dietary preferences and allergies! 🥗",
      caring: "I understand nutrition is important to you. You can set your dietary preferences and allergies in your profile, and I'll suggest recipes that fit your needs perfectly.",
      funny: "Eating healthy doesn't have to be boring! Set your dietary preferences in your profile and I'll find you recipes that are both nutritious AND delicious! 💪",
      serious: "Navigate to Settings to configure your dietary restrictions, allergies, and nutrition goals. All recipe suggestions will automatically respect these preferences.",
      inspired: "Your health journey starts in the kitchen! Set your dietary goals in Settings and I'll help you discover amazing, nutritious recipes that align with your lifestyle! 🌱",
    };
    return responses[personality];
  }
  
  // === COOKING TECHNIQUES ===
  if (lowerMessage.includes('how to') || lowerMessage.includes('technique') || lowerMessage.includes('method') ||
      lowerMessage.includes('boil') || lowerMessage.includes('fry') || lowerMessage.includes('bake') ||
      lowerMessage.includes('roast') || lowerMessage.includes('grill') || lowerMessage.includes('steam')) {
    const responses: Record<PersonalityMode, string> = {
      happy: "I love cooking questions! Here are the basics: Boil (100°C water), Fry (hot oil, quick), Bake (oven, dry heat), Roast (oven, high temp), Grill (direct heat), Steam (gentle, healthy). What are you making? 🔥",
      caring: "Let me help you with cooking techniques! Each method brings out different flavors. Tell me what you're trying to cook and I'll guide you through the best method.",
      funny: "Cooking 101: Boil = water party, Fry = oil bath, Bake = oven vacation, Grill = fire dance! 😄 What technique do you want to master?",
      serious: "Cooking techniques: Boiling (moist, 100°C), Frying (hot oil, 160-180°C), Baking (dry oven heat, 160-220°C), Roasting (high heat, 200-250°C), Grilling (direct flame), Steaming (water vapor, 100°C). Each suited for different ingredients.",
      inspired: "Every cooking technique is an art form! Mastering them unlocks endless culinary possibilities. What technique would you like to explore today? 🎨",
    };
    return responses[personality];
  }
  
  // === INGREDIENT SUBSTITUTIONS ===
  if (lowerMessage.includes('substitute') || lowerMessage.includes('replace') || lowerMessage.includes('instead of') ||
      lowerMessage.includes('alternative') || lowerMessage.includes('swap') || lowerMessage.includes('don\'t have')) {
    const responses: Record<PersonalityMode, string> = {
      happy: "Great question about substitutions! Common swaps: Butter↔Oil, Milk↔Almond milk, Egg↔Flax egg, Sugar↔Honey. What ingredient do you need to replace? 🔄",
      caring: "Don't worry if you're missing an ingredient! I can help you find substitutes. Tell me what you're missing and I'll suggest alternatives that work just as well.",
      funny: "Out of ingredients? No problem! Kitchen MacGyver mode activated! 🛠️ Tell me what you're missing and I'll find you a clever swap!",
      serious: "Common substitutions: Butter (1:1 oil), Milk (1:1 plant milk), Eggs (1 egg = 1 tbsp flax + 3 tbsp water), Sugar (1:1 honey, reduce liquid). Specify your needs for precise alternatives.",
      inspired: "Ingredient substitutions are opportunities for creativity! Sometimes the swap makes the dish even better. What are you looking to replace? ✨",
    };
    return responses[personality];
  }
  
  // === MEAL PLANNING ===
  if (lowerMessage.includes('plan') || lowerMessage.includes('week') || lowerMessage.includes('prep') ||
      lowerMessage.includes('organize') || lowerMessage.includes('schedule')) {
    const responses: Record<PersonalityMode, string> = {
      happy: "Meal planning is so smart! I can help you plan your week based on what's in your fridge. Start by checking your inventory and I'll suggest recipes! 📅",
      caring: "Let me help you plan your meals! Good planning reduces waste and stress. Check your inventory to see what you have, then I'll help you create a balanced weekly plan.",
      funny: "Meal planning = less 'what's for dinner?' panic! 😅 Let's look at your inventory and plan some awesome meals for the week!",
      serious: "Effective meal planning: 1) Review inventory, 2) Prioritize expiring items, 3) Select complementary recipes, 4) Create shopping list for missing ingredients. Check your Recipes tab to begin.",
      inspired: "Meal planning is the secret to a stress-free kitchen! Let's create a beautiful, balanced week of meals using what you have. Check your inventory and let's start planning! 🌟",
    };
    return responses[personality];
  }
  
  // === WASTE REDUCTION ===
  if (lowerMessage.includes('waste') || lowerMessage.includes('leftover') || lowerMessage.includes('save') ||
      lowerMessage.includes('reduce') || lowerMessage.includes('throw away') || lowerMessage.includes('scraps')) {
    const responses: Record<PersonalityMode, string> = {
      happy: "I love that you care about reducing waste! Use expiring items first, store food properly, and get creative with leftovers. Check your 'use first' items! ♻️",
      caring: "Reducing food waste is so important! I'm here to help you use everything you have. Check your inventory for items that need attention, and I'll suggest recipes to use them up.",
      funny: "Waste not, want not! (And save money while you're at it!) 💰 Let's rescue those expiring items and turn them into delicious meals!",
      serious: "Waste reduction strategies: 1) Monitor expiration dates, 2) Proper storage, 3) FIFO (First In, First Out), 4) Recipe planning with existing inventory, 5) Portion control. Check your inventory's 'use first' scores.",
      inspired: "Every ingredient saved is a small victory for the planet! Let's turn potential waste into wonderful meals. Check your expiring items and I'll help you create something amazing! 🌍",
    };
    return responses[personality];
  }
  
  // === GREETINGS ===
  if (lowerMessage.includes('hello') || lowerMessage.includes('hi ') || lowerMessage.includes('hey') ||
      lowerMessage === 'hi' || lowerMessage === 'hello' || lowerMessage === 'hey there' || lowerMessage === 'hey holo') {
    const timeGreeting = context?.timeOfDay === 'morning' ? 'Good morning' :
                         context?.timeOfDay === 'afternoon' ? 'Good afternoon' :
                         context?.timeOfDay === 'evening' ? 'Good evening' : 'Hello';
    
    const responses: Record<PersonalityMode, string> = {
      happy: `${timeGreeting}\n\nI'm Holo, your kitchen assistant.\n\nI help with:\n• Recipes\n• Expiring items\n• Shopping lists\n• Cooking questions\n\nWhat would you like?`,
      caring: `${timeGreeting}\n\nI'm here to help manage your kitchen.\n\nAsk about:\n• Your inventory\n• Recipe ideas\n• Storage tips\n• Meal planning\n\nHow can I help?`,
      funny: `${timeGreeting}\n\nHolo here.\n\nI handle:\n• Recipes\n• Expiry alerts\n• Shopping lists\n• Cooking tips\n\nWhat's up?`,
      serious: `${timeGreeting}\n\nHolo: Kitchen Assistant\n\nCapabilities:\n• Inventory monitoring\n• Recipe generation\n• Shopping optimization\n• Cooking guidance\n\nHow may I assist?`,
      inspired: `${timeGreeting}\n\nI'm Holo, your culinary companion.\n\nTogether we:\n• Discover recipes\n• Transform ingredients\n• Plan meals\n• Reduce waste\n\nWhat shall we create?`,
    };
    return responses[personality];
  }
  
  // === THANKS ===
  if (lowerMessage.includes('thank') || lowerMessage.includes('thanks') || lowerMessage.includes('appreciate')) {
    const responses: Record<PersonalityMode, string> = {
      happy: "You're welcome. Happy to help anytime.",
      caring: "You're welcome. I'm here whenever you need.",
      funny: "No problem. That's what I'm here for.",
      serious: "You're welcome. Let me know if you need assistance.",
      inspired: "My pleasure. Keep creating in your kitchen.",
    };
    return responses[personality];
  }
  
  // === HELP / WHAT CAN YOU DO ===
  if (lowerMessage.includes('help') || lowerMessage.includes('what can you') || lowerMessage.includes('capabilities') ||
      lowerMessage.includes('features') || lowerMessage.includes('do for me') || lowerMessage.includes('how do you work')) {
    const responses: Record<PersonalityMode, string> = {
      happy: "I'm your kitchen companion! 🌟\n\n🍳 Recipes\nGenerate meals from your ingredients\n\n⏰ Expiry Tracking\nNever waste food again\n\n🛒 Smart Shopping\nOrganized lists by aisle\n\n👨‍🍳 Cooking Help\nTechniques, tips, substitutions\n\n📦 Storage Tips\nKeep everything fresh\n\nWhat interests you?",
      caring: "I'm here to support your kitchen journey.\n\n📊 Inventory Management\nTrack what you have and when it expires\n\n🍽️ Recipe Suggestions\nUse what you have, reduce waste\n\n🛍️ Shopping Lists\nNever forget an item\n\n💡 Cooking Guidance\nTechniques, nutrition, storage\n\nHow can I help today?",
      funny: "Your kitchen superhero! 🦸‍♀️\n\n🎯 Mission 1: Recipe Rescue\nTurn ingredients into meals\n\n⚡ Mission 2: Expiry Alert\nSave food from the trash\n\n📝 Mission 3: Shopping Ops\nList management mastery\n\n🧠 Mission 4: Cooking Intel\nAll the kitchen secrets\n\nWhich mission?",
      serious: "System Capabilities:\n\n1. Inventory Analysis\n   • Expiration monitoring\n   • Priority scoring\n   • Category organization\n\n2. Recipe Generation\n   • Ingredient-based\n   • Dietary filtering\n   • Nutrition data\n\n3. Shopping Optimization\n   • Aisle organization\n   • Smart suggestions\n\n4. Cooking Database\n   • Techniques\n   • Storage protocols\n   • Substitutions\n\nSelect function.",
      inspired: "Unlock your kitchen's potential! ✨\n\n🎨 Creative Recipes\nTransform ingredients into art\n\n⏳ Time Mastery\nUse everything before it expires\n\n🌟 Smart Planning\nEfficient shopping, zero waste\n\n📚 Culinary Wisdom\nTechniques, tips, inspiration\n\n🌱 Sustainable Cooking\nEvery ingredient matters\n\nWhat shall we create?",
    };
    return responses[personality];
  }
  
  // === DEFAULT RESPONSES (when no pattern matches) ===
  const responses: Record<PersonalityMode, string[]> = {
    happy: [
      "I'm here for all things kitchen! 🌿\n\nI can help with:\n• Recipes & cooking\n• Expiring items\n• Shopping lists\n• Storage tips\n• Meal planning\n\nWhat would you like to explore?",
      "Let's talk food! 😊\n\nAsk me about:\n• Finding recipes\n• Using ingredients\n• Organizing your kitchen\n• Cooking techniques\n\nWhat's on your mind?",
      "Kitchen questions? I'm here! 🍳\n\nI specialize in:\n• Recipe ideas\n• Food management\n• Cooking help\n• Waste reduction\n\nHow can I help?",
    ],
    caring: [
      "I'm here to help with your kitchen.\n\nI can assist with:\n• Recipe suggestions\n• Inventory management\n• Shopping planning\n• Cooking guidance\n• Storage advice\n\nWhat do you need today?",
      "Let me support your kitchen journey.\n\nI help with:\n• Finding recipes\n• Managing food\n• Reducing waste\n• Cooking tips\n\nHow can I help you?",
      "I'm Holo, your kitchen companion.\n\nI provide:\n• Recipe ideas\n• Inventory insights\n• Shopping help\n• Cooking advice\n\nWhat would you like to know?",
    ],
    funny: [
      "Kitchen talk only! 🤖\n\nI'm your go-to for:\n• Recipe wizardry ✨\n• Food rescue missions 🚨\n• Shopping list mastery 📝\n• Cooking hacks 🧠\n\nWhat's the plan?",
      "Holo at your service! 👨‍🍳\n\nI handle:\n• Recipe generation\n• Expiry alerts\n• Shopping lists\n• Cooking tips\n\nWhat's cooking?",
      "All about that kitchen life! 🍽️\n\nI do:\n• Recipes\n• Inventory\n• Shopping\n• Cooking help\n\nWhat do you need?",
    ],
    serious: [
      "Kitchen management system active.\n\nServices:\n• Recipe generation\n• Inventory monitoring\n• Shopping optimization\n• Cooking guidance\n\nState your requirement.",
      "Holo: Kitchen Assistant\n\nCapabilities:\n• Recipe database\n• Expiration tracking\n• List management\n• Technique guidance\n\nHow may I assist?",
      "Kitchen operations ready.\n\nFunctions:\n• Recipe suggestions\n• Inventory analysis\n• Shopping planning\n• Cooking protocols\n\nSpecify task.",
    ],
    inspired: [
      "Let's create kitchen magic! ✨\n\nI help with:\n• Inspiring recipes\n• Smart food use\n• Efficient planning\n• Culinary growth\n\nWhat shall we explore?",
      "Your culinary companion! 🌟\n\nI offer:\n• Creative recipes\n• Ingredient inspiration\n• Mindful planning\n• Cooking wisdom\n\nWhat interests you?",
      "Kitchen creativity awaits! 🎨\n\nI provide:\n• Recipe inspiration\n• Food transformation\n• Smart organization\n• Cooking artistry\n\nWhat can I help create?",
    ],
  };

  const options = responses[personality];
  return options[Math.floor(Math.random() * options.length)];
}

