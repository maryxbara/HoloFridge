/**
 * Holo Chat Intent Router (Deterministic)
 * 
 * Routes user messages to intents using deterministic pattern matching.
 * No AI - all matching is done via database patterns and entity matching.
 */

import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import type { HoloChatContext } from './holoChatContextService.js';

/**
 * Intent match result
 */
export interface IntentMatch {
  intentKey: string;
  score: number;
  slots: Slots;
  /**
   * The caller named the intent instead of the router guessing it from prose.
   *
   * True only for the `__qr=` quick-reply protocol, where the app is asking for a
   * known screen. Everything else is a scored guess against keyword patterns, and
   * a guess is not grounds for skipping work that a guess cannot do.
   */
  explicit?: boolean;
}

/**
 * Extracted slots from user message
 */
export interface Slots {
  section?: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  itemName?: string;
  quantity?: number;
  unit?: string;
  timeWindow?: 'today' | '3days' | '7days';
  recipeConstraints?: {
    quick?: boolean;
    vegetarian?: boolean;
    timeLimit?: number; // minutes
  };
  items?: string[]; // Multiple items
  recipeId?: string; // For recipe-specific actions like adding missing ingredients
}

/**
 * Intent definition from database
 */
interface Intent {
  id: string;
  intent_key: string;
  category: string;
  priority: number;
  action_type: string;
  action_payload: Record<string, unknown>;
}

/**
 * Pattern definition from database
 */
interface Pattern {
  id: string;
  intent_id: string;
  locale: string;
  match_type: 'keyword' | 'phrase' | 'regex' | 'heuristic';
  pattern: string;
  weight: number;
  is_case_sensitive: boolean;
}

// Cache for intents and patterns (reload periodically)
let intentsCache: Intent[] = [];
let patternsCache: Map<string, Pattern[]> = new Map();
let cacheTimestamp = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

/**
 * Clear intent and pattern cache
 */
export function clearCache(): void {
  intentsCache = [];
  patternsCache.clear();
  cacheTimestamp = 0;
  logger.info({}, 'Intent router cache cleared');
}

/**
 * Load intents from database
 */
async function loadIntents(): Promise<Intent[]> {
  const { data, error } = await supabase
    .from('holo_chat_intents')
    .select('id, intent_key, category, priority, action_type, action_payload')
    .eq('is_enabled', true)
    .order('priority', { ascending: false });

  if (error) {
    logger.error({ error: error.message }, 'Error loading intents');
    return [];
  }

  return data || [];
}

/**
 * Load patterns from database
 */
async function loadPatterns(locale: string): Promise<Pattern[]> {
  const dbLocale = locale === 'ua' ? 'uk' : locale;
  const { data, error } = await supabase
    .from('holo_chat_patterns')
    .select('id, intent_id, locale, match_type, pattern, weight, is_case_sensitive')
    .eq('locale', dbLocale)
    .eq('is_enabled', true);

  if (error) {
    logger.error({ error: error.message, locale }, 'Error loading patterns');
    return [];
  }

  return data || [];
}

/**
 * Get intents (with caching)
 */
async function getIntents(): Promise<Intent[]> {
  const now = Date.now();
  if (intentsCache.length === 0 || now - cacheTimestamp > CACHE_TTL) {
    intentsCache = await loadIntents();
    cacheTimestamp = now;
  }
  return intentsCache;
}

/**
 * Get patterns for locale (with caching)
 */
async function getPatterns(locale: string): Promise<Pattern[]> {
  const now = Date.now();
  const cached = patternsCache.get(locale);
  if (!cached || now - cacheTimestamp > CACHE_TTL) {
    const patterns = await loadPatterns(locale);
    patternsCache.set(locale, patterns);
    cacheTimestamp = now;
  }
  return patternsCache.get(locale) || [];
}

/**
 * Normalize message text
 */
function normalizeText(text: string, locale: string): string {
  let normalized = text.trim().toLowerCase();
  
  // Remove extra spaces
  normalized = normalized.replace(/\s+/g, ' ');
  
  // Locale-aware synonyms
  const synonyms: Record<string, Record<string, string>> = {
    en: { 'fridge': 'refrigerator', 'refrigerator': 'fridge' },
    uk: { 'холодильник': 'fridge', 'морозилка': 'freezer' },
    ru: { 'холодильник': 'fridge', 'морозилка': 'freezer' },
  };
  
  const localeSynonyms = synonyms[locale] || synonyms.en;
  for (const [from, to] of Object.entries(localeSynonyms)) {
    normalized = normalized.replace(new RegExp(`\\b${from}\\b`, 'gi'), to);
  }
  
  return normalized;
}

/**
 * Extract slots from normalized text
 */
function extractSlots(normalizedText: string, context: HoloChatContext): Slots {
  const slots: Slots = {};
  
  // Extract section
  const sectionKeywords: Record<'fridge' | 'freezer' | 'pantry' | 'longTerm', string[]> = {
    fridge: ['fridge', 'refrigerator'],
    freezer: ['freezer', 'frozen', 'ice'],
    pantry: ['pantry', 'cabinet', 'shelf'],
    longTerm: ['longterm', 'long-term', 'storage'],
  };
  
  for (const [section, keywords] of Object.entries(sectionKeywords)) {
    if (keywords.some(kw => normalizedText.includes(kw))) {
      slots.section = section as Slots['section'];
      break;
    }
  }
  
  // Extract quantity and unit
  const quantityMatch = normalizedText.match(/(\d+(?:\.\d+)?)\s*(kg|g|lb|lbs|oz|ml|l|pieces?|pcs?|items?)/i);
  if (quantityMatch) {
    slots.quantity = parseFloat(quantityMatch[1]);
    slots.unit = quantityMatch[2].toLowerCase();
  }
  
  // Extract time window
  if (normalizedText.includes('today') || normalizedText.includes('now')) {
    slots.timeWindow = 'today';
  } else if (normalizedText.includes('3 days') || normalizedText.includes('three days')) {
    slots.timeWindow = '3days';
  } else if (normalizedText.includes('7 days') || normalizedText.includes('week')) {
    slots.timeWindow = '7days';
  }
  
  // Extract recipe constraints
  if (normalizedText.includes('quick') || normalizedText.includes('fast') || normalizedText.includes('15 min')) {
    slots.recipeConstraints = { quick: true, timeLimit: 15 };
  }
  if (normalizedText.includes('vegetarian') || normalizedText.includes('veggie')) {
    slots.recipeConstraints = { ...slots.recipeConstraints, vegetarian: true };
  }
  
  // Extract item names via entity matching
  const matchedItems = matchEntities(normalizedText, context);
  if (matchedItems.length > 0) {
    if (matchedItems.length === 1) {
      slots.itemName = matchedItems[0];
    } else {
      slots.items = matchedItems;
    }
  }
  
  return slots;
}

/**
 * Calculate Levenshtein distance for fuzzy matching
 */
function levenshteinDistance(str1: string, str2: string): number {
  const matrix: number[][] = [];
  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[str2.length][str1.length];
}

/**
 * Calculate similarity score between two strings (0-1)
 */
function similarityScore(str1: string, str2: string): number {
  const longer = str1.length > str2.length ? str1 : str2;
  const shorter = str1.length > str2.length ? str2 : str1;
  if (longer.length === 0) return 1.0;
  const distance = levenshteinDistance(longer, shorter);
  return (longer.length - distance) / longer.length;
}

/**
 * Match entities against inventory and shopping list with improved fuzzy matching
 */
function matchEntities(normalizedText: string, context: HoloChatContext): string[] {
  const matches: Array<{ name: string; score: number }> = [];
  
  // Exact matches get highest priority
  for (const [itemId, item] of Object.entries(context.inventory.itemsIndex)) {
    const itemNameLower = item.name.toLowerCase();
    if (normalizedText.includes(itemNameLower)) {
      matches.push({ name: item.name, score: 1.0 });
    }
  }
  
  // Check shopping list items
  for (const item of context.shoppingList.items) {
    const itemNameLower = item.name.toLowerCase();
    if (normalizedText.includes(itemNameLower)) {
      if (!matches.some(m => m.name === item.name)) {
        matches.push({ name: item.name, score: 1.0 });
      }
    }
  }
  
  // Fuzzy matching: check if any word in the text matches an item name
  const words = normalizedText.split(/\s+/).filter(w => w.length >= 3);
  
  for (const word of words) {
    // Check inventory items
    for (const [itemId, item] of Object.entries(context.inventory.itemsIndex)) {
      const itemNameLower = item.name.toLowerCase();
      const itemWords = itemNameLower.split(/\s+/);
      
      // Check if word matches any part of item name
      let bestScore = 0;
      for (const itemWord of itemWords) {
        if (itemWord.includes(word) || word.includes(itemWord)) {
          bestScore = Math.max(bestScore, 0.8);
        } else {
          // Use similarity for fuzzy matching
          const sim = similarityScore(word, itemWord);
          if (sim > 0.6) {
            bestScore = Math.max(bestScore, sim);
          }
        }
      }
      
      // Also check full name similarity
      const fullSim = similarityScore(word, itemNameLower);
      if (fullSim > 0.7) {
        bestScore = Math.max(bestScore, fullSim);
      }
      
      if (bestScore > 0.6) {
        const existing = matches.find(m => m.name === item.name);
        if (existing) {
          existing.score = Math.max(existing.score, bestScore);
        } else {
          matches.push({ name: item.name, score: bestScore });
        }
      }
    }
    
    // Check shopping list items
    for (const item of context.shoppingList.items) {
      const itemNameLower = item.name.toLowerCase();
      const itemWords = itemNameLower.split(/\s+/);
      
      let bestScore = 0;
      for (const itemWord of itemWords) {
        if (itemWord.includes(word) || word.includes(itemWord)) {
          bestScore = Math.max(bestScore, 0.8);
        } else {
          const sim = similarityScore(word, itemWord);
          if (sim > 0.6) {
            bestScore = Math.max(bestScore, sim);
          }
        }
      }
      
      const fullSim = similarityScore(word, itemNameLower);
      if (fullSim > 0.7) {
        bestScore = Math.max(bestScore, fullSim);
      }
      
      if (bestScore > 0.6) {
        const existing = matches.find(m => m.name === item.name);
        if (existing) {
          existing.score = Math.max(existing.score, bestScore);
        } else {
          matches.push({ name: item.name, score: bestScore });
        }
      }
    }
  }
  
  // Sort by score and return top matches
  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, 5).map(m => m.name); // Return top 5 matches
}

/**
 * Intents the user can never reach by typing: slot-filling prompts the pending
 * flow raises itself, and UI acknowledgements. They carry no patterns, so before
 * they were excluded here their priority bonus alone cleared the match threshold
 * and any unrecognised message was answered with "What unit?".
 */
function isInternalIntentKey(intentKey: string): boolean {
  return intentKey.startsWith('pending_') || intentKey.startsWith('ui_');
}

/**
 * Score an intent based on pattern matches
 */
/**
 * Whether a keyword pattern occurs in the message as a word rather than as a run
 * of letters inside one.
 *
 * A plain `includes` made `greeting` — whose English keyword is "hi" — score on
 * "is it safe to eat c[hi]cken" and "give me a [hi]gh protein meal", so a food
 * safety question was answered with "hello". Any short keyword does this: the
 * shorter it is, the more words contain it by accident.
 *
 * The two rules differ because the patterns are written differently. Keywords of
 * three characters or fewer must be the whole word: there are four in the table
 * ("hi", "hey", "buy", "kup") and every one of them is a complete word already.
 * Longer keywords need only start a word, because many are stems standing in for
 * a paradigm — "calorie" has to keep matching "calories", "молок" has to keep
 * matching "молока" — and requiring the end to line up would break every
 * inflected language we ship.
 *
 * Boundaries are Unicode-aware. `\b` is defined on ASCII word characters, which
 * would put a boundary between "и" and "з" and make nonsense of Cyrillic.
 */
function keywordMatches(keyword: string, normalizedText: string): boolean {
  if (!keyword) return false;

  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const trailing = [...keyword].length <= 3 ? '(?![\\p{L}\\p{N}])' : '';

  try {
    return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}${trailing}`, 'iu').test(normalizedText);
  } catch {
    // A keyword that cannot be compiled is a bad row, not a reason to match
    // everything: fall back to the strictest reading of it.
    return normalizedText === keyword;
  }
}

function scoreIntent(
  intent: Intent,
  patterns: Pattern[],
  normalizedText: string
): { score: number; matchedPatterns: Pattern[] } {
  const intentPatterns = patterns.filter(p => p.intent_id === intent.id);
  let score = 0;
  const matchedPatterns: Pattern[] = [];
  
  for (const pattern of intentPatterns) {
    let matched = false;
    
    switch (pattern.match_type) {
      case 'keyword':
        const keywords = pattern.pattern.split(',').map(k => k.trim().toLowerCase());
        if (keywords.some(kw => keywordMatches(kw, normalizedText))) {
          matched = true;
        }
        break;
        
      case 'phrase':
        const phrase = pattern.pattern.toLowerCase();
        if (normalizedText.includes(phrase)) {
          matched = true;
        }
        break;
        
      case 'regex':
        try {
          const regex = new RegExp(pattern.pattern, pattern.is_case_sensitive ? '' : 'i');
          if (regex.test(normalizedText)) {
            matched = true;
          }
        } catch (err) {
          logger.warn({ pattern: pattern.pattern, error: err }, 'Invalid regex pattern');
        }
        break;
        
      case 'heuristic':
        // Simple heuristics (can be expanded)
        if (pattern.pattern === 'recipe_query' && (
          normalizedText.includes('recipe') ||
          normalizedText.includes('cook') ||
          normalizedText.includes('make') ||
          normalizedText.includes('what can i')
        )) {
          matched = true;
        }
        break;
    }
    
    if (matched) {
      score += pattern.weight;
      matchedPatterns.push(pattern);
    }
  }
  
  // Add priority bonus
  score += intent.priority * 0.1;
  
  return { score, matchedPatterns };
}

/**
 * Route message to intent
 * 
 * Quick Reply Protocol:
 * - Current implementation: text starts with "__qr=INTENT_ID" (e.g., "__qr=EXPIRING_SOON_LIST")
 * - Alternative (future): { "kind": "quick_reply", "quickReplyId": "EXPIRING_SOON_LIST" }
 * - The __qr= prefix is deterministic and bypasses NLP, making it fast and reliable
 * 
 * @param text - User message text (or "__qr=INTENT_ID" for quick replies)
 * @param locale - User locale
 * @param context - Context snapshot
 * @returns Best matching intent with slots
 */
export async function routeIntent(
  text: string,
  locale: string,
  context: HoloChatContext
): Promise<IntentMatch> {
  // Check if this is a quick reply (starts with __qr=)
  // This is a deterministic protocol: frontend sends "__qr=INTENT_ID" when user taps a quick reply
  // This bypasses NLP and routes directly to the intent, making it fast and reliable
  if (text.startsWith('__qr=')) {
    const intentKey = text.substring(5);
    return {
      intentKey,
      score: 100, // Perfect match for quick replies
      slots: {},
      explicit: true,
    };
  }
  
  // Normalize text
  const normalizedText = normalizeText(text, locale);
  
  // Extract slots
  const slots = extractSlots(normalizedText, context);
  
  // Get intents and patterns
  const [intents, patterns] = await Promise.all([
    getIntents(),
    getPatterns(locale),
  ]);
  
  // Score all intents
  const scoredIntents = intents
    .filter(intent => !isInternalIntentKey(intent.intent_key))
    .map(intent => {
      const { score, matchedPatterns } = scoreIntent(intent, patterns, normalizedText);
      return {
        intent,
        score,
        matchedPatterns,
      };
    });
  
  // Sort by score (highest first)
  scoredIntents.sort((a, b) => b.score - a.score);
  
  // Get best match with dynamic threshold
  const bestMatch = scoredIntents[0];
  const secondBest = scoredIntents[1];
  
  // Dynamic threshold: require at least 10 points, or 1.5x better than second best
  let threshold = 10;
  if (secondBest && secondBest.score > 0) {
    // If there's a clear winner (1.5x better), use it even if below threshold
    if (bestMatch.score >= secondBest.score * 1.5) {
      threshold = Math.min(threshold, bestMatch.score * 0.5);
    }
  }
  
  // Context-aware boost: if user has expiring items, boost expiring-related intents
  if (context.inventory.expiringSoon && context.inventory.expiringSoon.length > 0) {
    const expiringIntents = ['EXPIRING_SOON_LIST', 'suggest_expiring_recipes', 'show_expiring'];
    if (expiringIntents.includes(bestMatch?.intent.intent_key || '')) {
      threshold = Math.max(5, threshold * 0.7); // Lower threshold for expiring intents
    }
  }
  
  // Context-aware boost: if user has shopping items, boost shopping-related intents
  if (context.shoppingList.count > 0) {
    const shoppingIntents = ['SHOPPING_LIST_SUMMARY', 'show_shopping'];
    if (shoppingIntents.includes(bestMatch?.intent.intent_key || '')) {
      threshold = Math.max(5, threshold * 0.7); // Lower threshold for shopping intents
    }
  }
  
  // The priority bonus only breaks ties between intents the text actually hit;
  // on its own it must never win, or high-priority intents answer everything.
  if (bestMatch && bestMatch.matchedPatterns.length > 0 && bestMatch.score >= threshold) {
    logger.debug({
      intentKey: bestMatch.intent.intent_key,
      score: bestMatch.score,
      threshold,
      secondBestScore: secondBest?.score || 0,
    }, 'Intent matched');
    return {
      intentKey: bestMatch.intent.intent_key,
      score: bestMatch.score,
      slots,
    };
  }
  
  // Fallback to HELP with context-aware message
  logger.debug({
    bestScore: bestMatch?.score || 0,
    threshold,
    textPreview: normalizedText.substring(0, 50),
  }, 'No intent matched, falling back to HELP');
  return {
    intentKey: 'HELP',
    score: 0,
    slots,
  };
}
