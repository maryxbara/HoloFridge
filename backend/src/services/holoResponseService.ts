/**
 * Holo Response Service
 * Queries and uses pre-generated interactive responses from the database
 */

import { supabase } from '../config/supabase.js';

export interface HoloResponse {
  id: string;
  response_text: string;
  suggestions?: Array<{ text: string; action: string }>;
  quick_actions?: Array<{ label: string; type: string }>;
  follow_up_questions?: Array<{ question: string; category: string }>;
}

export interface ResponseMatch {
  response: HoloResponse;
  confidence: number;
  matched_patterns: string[];
}

/**
 * Find matching pre-generated responses for a user message
 */
export async function findMatchingResponse(
  message: string,
  language: string,
  personality: string,
  hasInventory: boolean = false,
  hasExpiring: boolean = false
): Promise<ResponseMatch | null> {
  try {
    // Use the database function for matching
    const { data, error } = await supabase.rpc('find_holo_response', {
      p_message: message,
      p_language: language,
      p_personality: personality,
      p_has_inventory: hasInventory,
      p_has_expiring: hasExpiring,
    });

    if (error) {
      console.error('Error finding holo response:', error);
      return null;
    }

    if (!data || data.length === 0) {
      return null;
    }

    // Get the best match (first result)
    const bestMatch = data[0];

    // Calculate confidence based on pattern matches
    const lowerMessage = message.toLowerCase();
    const matchedPatterns: string[] = [];

    // Try to find which patterns matched (this is approximate)
    // The database function handles the actual matching
    const confidence = Math.min(100, 70 + (data.length > 1 ? 10 : 0)); // Base confidence + bonus for multiple matches

    // Update usage statistics (non-blocking)
    updateResponseUsage(bestMatch.id).catch(err => {
      console.error('Error updating response usage:', err);
    });

    return {
      response: {
        id: bestMatch.id,
        response_text: bestMatch.response_text,
        suggestions: bestMatch.suggestions || [],
        quick_actions: bestMatch.quick_actions || [],
        follow_up_questions: bestMatch.follow_up_questions || [],
      },
      confidence,
      matched_patterns: matchedPatterns,
    };
  } catch (error) {
    console.error('Error in findMatchingResponse:', error);
    return null;
  }
}

/**
 * Update response usage statistics
 */
async function updateResponseUsage(responseId: string): Promise<void> {
  try {
    const { data: current } = await supabase
      .from('holo_responses')
      .select('usage_count')
      .eq('id', responseId)
      .single();
    await supabase
      .from('holo_responses')
      .update({
        usage_count: ((current?.usage_count as number) ?? 0) + 1,
        last_used_at: new Date().toISOString(),
      })
      .eq('id', responseId);
  } catch (error) {
    // Non-critical, just log
    console.error('Error updating response usage:', error);
  }
}

/**
 * Get popular responses for a language/personality
 */
export async function getPopularResponses(
  language: string,
  personality: string,
  limit: number = 10
): Promise<HoloResponse[]> {
  try {
    const { data, error } = await supabase
      .from('holo_responses')
      .select('id, response_text, suggestions, quick_actions, follow_up_questions')
      .eq('language', language)
      .eq('personality', personality)
      .order('usage_count', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error getting popular responses:', error);
      return [];
    }

    return (data || []).map(r => ({
      id: r.id,
      response_text: r.response_text,
      suggestions: r.suggestions || [],
      quick_actions: r.quick_actions || [],
      follow_up_questions: r.follow_up_questions || [],
    }));
  } catch (error) {
    console.error('Error in getPopularResponses:', error);
    return [];
  }
}

/**
 * Get responses by category
 */
export async function getResponsesByCategory(
  category: string,
  language: string,
  personality: string,
  limit: number = 5
): Promise<HoloResponse[]> {
  try {
    const { data, error } = await supabase
      .from('holo_responses')
      .select('id, response_text, suggestions, quick_actions, follow_up_questions')
      .eq('intent_category', category)
      .eq('language', language)
      .eq('personality', personality)
      .order('priority', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error getting responses by category:', error);
      return [];
    }

    return (data || []).map(r => ({
      id: r.id,
      response_text: r.response_text,
      suggestions: r.suggestions || [],
      quick_actions: r.quick_actions || [],
      follow_up_questions: r.follow_up_questions || [],
    }));
  } catch (error) {
    console.error('Error in getResponsesByCategory:', error);
    return [];
  }
}

/**
 * Enhance response with interactive elements based on context
 */
export function enhanceResponseWithContext(
  response: HoloResponse,
  context: {
    hasInventory: boolean;
    hasExpiring: boolean;
    expiringCount?: number;
    inventoryCount?: number;
  }
): HoloResponse {
  const enhanced = { ...response };

  // Add context-specific quick actions
  if (!enhanced.quick_actions) {
    enhanced.quick_actions = [];
  }

  if (context.hasInventory && !enhanced.quick_actions.some(a => a.type === 'inventory')) {
    enhanced.quick_actions.push({
      label: `View Inventory (${context.inventoryCount || 0} items)`,
      type: 'inventory',
    });
  }

  if (context.hasExpiring && !enhanced.quick_actions.some(a => a.type === 'expiring')) {
    enhanced.quick_actions.push({
      label: `Check Expiring (${context.expiringCount || 0} items)`,
      type: 'expiring',
    });
  }

  // Add context-specific suggestions
  if (!enhanced.suggestions) {
    enhanced.suggestions = [];
  }

  if (context.hasExpiring && !enhanced.suggestions.some(s => s.action === 'expiring')) {
    enhanced.suggestions.push({
      text: 'Show expiring items',
      action: 'expiring',
    });
  }

  if (context.hasInventory && !enhanced.suggestions.some(s => s.action === 'recipes')) {
    enhanced.suggestions.push({
      text: 'Find recipes',
      action: 'recipes',
    });
  }

  return enhanced;
}

