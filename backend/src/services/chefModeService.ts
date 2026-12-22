/**
 * Chef Mode Service
 * Premium-only advanced reasoning system for professional culinary intelligence.
 * Answered by the primary model through `aiCall`, like every other chat task;
 * the depth of the answer comes from the prompt, not from a pricier model.
 */

import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { aiCall } from '../ai/aiCall.js';

export interface ChefModeConfig {
  reasoningDepth: 'standard' | 'deep' | 'expert'; // Depth of culinary reasoning
}

export interface ChefModeResponse {
  response: string;
  modelUsed: string;
  fallbackUsed: boolean;
  reasoningDepth: string;
  processingTimeMs: number;
  multiStepWorkflow: boolean;
}

export interface ChefModeDebugInfo {
  userTier: 'guest' | 'free' | 'premium';
  modelUsed: string;
  fallbackUsed: boolean;
  reasoningDepth: string;
  multiStepWorkflow: boolean;
  processingTimeMs: number;
  chefModeActive: boolean;
  error?: string;
}

/**
 * Check if user is premium (strict enforcement)
 */
async function isPremiumUser(userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('user_settings')
      .select('is_premium')
      .eq('user_id', userId)
      .single();
    
    if (error || !data) {
      return false;
    }
    
    return data.is_premium === true;
  } catch (error) {
    console.error('[Chef Mode] Error checking premium status:', error);
    return false;
  }
}

/**
 * Detect if message requires Chef Mode (advanced reasoning)
 */
export function detectChefModeRequest(message: string): {
  requiresChefMode: boolean;
  reasoningDepth: 'standard' | 'deep' | 'expert';
  requiresImage: boolean;
} {
  const lowerMessage = message.toLowerCase();
  
  // Expert-level indicators (multi-step reasoning, chemistry, techniques)
  const expertIndicators = [
    'reverse-sear', 'maillard', 'sous vide', 'emulsification', 'reduction',
    'thermal shock', 'protein structure', 'ph change', 'curdling chemistry',
    'batch-cooking', 'meal prep', 'multi-day', 'workflow optimization',
    'flavor profiling', 'gourmet', 'restaurant-level', 'professional',
    'plated dish', 'plating', 'garnish', 'texture', 'layered components'
  ];
  
  // Deep reasoning indicators
  const deepIndicators = [
    'explain how', 'why does', 'what happens if', 'chemistry', 'science',
    'temperature precision', 'timing coordination', 'substitutions logic',
    'debugging', 'troubleshoot', 'prevent', 'mistakes', 'corrections',
    'food safety', 'storage rules', 'macro calculations', 'reheat instructions'
  ];
  
  // Image generation indicators
  const imageIndicators = [
    'show me', 'image of', 'picture of', 'visualize', 'plated',
    'how does it look', 'appearance', 'presentation'
  ];
  
  const hasExpertIndicators = expertIndicators.some(ind => lowerMessage.includes(ind));
  const hasDeepIndicators = deepIndicators.some(ind => lowerMessage.includes(ind));
  const hasImageIndicators = imageIndicators.some(ind => lowerMessage.includes(ind));
  
  if (hasExpertIndicators || hasDeepIndicators) {
    return {
      requiresChefMode: true,
      reasoningDepth: hasExpertIndicators ? 'expert' : 'deep',
      requiresImage: hasImageIndicators
    };
  }
  
  return {
    requiresChefMode: false,
    reasoningDepth: 'standard',
    requiresImage: hasImageIndicators
  };
}

/**
 * Build Chef Mode system prompt with enhanced culinary reasoning
 */
function buildChefModePrompt(
  basePrompt: string,
  reasoningDepth: 'standard' | 'deep' | 'expert',
  userContext?: any
): string {
  const depthInstructions: Record<string, string> = {
    standard: `Provide professional culinary guidance with clear explanations. Include temperatures, timing, and basic techniques.`,
    deep: `Provide deep culinary reasoning with scientific explanations. Include:
- Exact temperatures (°C/°F) with rationale
- Chemical reactions (Maillard, caramelization, protein denaturation)
- Timing coordination across components
- Professional techniques and why they work
- Common mistakes and how to prevent them
- Substitution logic and alternatives`,
    expert: `Provide expert-level professional chef reasoning with multi-step analysis. Include:
- Multi-step reasoning chains
- Detailed culinary chemistry (pH changes, protein structures, fat rendering)
- Temperature precision with scientific rationale
- Professional kitchen techniques (blanching, reduction, emulsification, sous vide)
- Timing coordination with workflow optimization
- Flavor profiling with contrasting/complementary notes
- Plating and presentation techniques
- Troubleshooting decision trees
- Food safety and storage protocols
- Macro calculations and nutritional optimization`
  };
  
  return `${basePrompt}

--- CHEF MODE: ADVANCED CULINARY REASONING ---
You are operating in Chef Mode, providing professional-chef-level culinary intelligence.

${depthInstructions[reasoningDepth]}

CRITICAL REQUIREMENTS:
- Provide exact temperatures (°C and °F)
- Explain the science behind techniques
- Include timing coordination for multi-component dishes
- Explain flavor pairing logic (acidity, fat, umami, texture)
- Provide troubleshooting guidance
- Include professional plating techniques when relevant
- Reference culinary frameworks (French, Japanese, Mediterranean, Nordic) when appropriate

${userContext?.inventory?.length > 0 ? `USER INVENTORY: ${userContext.inventory.slice(0, 10).map((i: any) => i.name).join(', ')}` : ''}
${userContext?.expiringItems?.length > 0 ? `PRIORITY ITEMS: ${userContext.expiringItems.slice(0, 5).map((i: any) => i.name).join(', ')}` : ''}
`;
}

/**
 * The conversation so far and the new message as one user turn, because
 * `aiCall` takes a single user turn.
 */
function buildUserTurn(
  message: string,
  conversationHistory: Array<{ role: string; content: string }>
): string {
  if (conversationHistory.length === 0) return message;
  const transcript = conversationHistory
    .map(msg => `${msg.role === 'assistant' ? 'Assistant' : 'User'}: ${msg.content}`)
    .join('\n\n');
  return `Conversation so far:\n${transcript}\n\nUser: ${message}`;
}

/**
 * Execute Chef Mode on the primary model
 */
export async function executeChefMode(
  message: string,
  userId: string,
  baseSystemPrompt: string,
  conversationHistory: Array<{ role: string; content: string }> = [],
  config: ChefModeConfig = {
    reasoningDepth: 'deep'
  }
): Promise<ChefModeResponse> {
  const startTime = Date.now();
  
  // Strict premium check
  const isPremium = await isPremiumUser(userId);
  if (!isPremium) {
    throw new Error('Chef Mode is a premium-only feature. Please upgrade to access advanced culinary reasoning.');
  }
  
  // Detect Chef Mode requirements
  const detection = detectChefModeRequest(message);
  const reasoningDepth = config.reasoningDepth || detection.reasoningDepth;
  
  // Build enhanced prompt
  const chefPrompt = buildChefModePrompt(baseSystemPrompt, reasoningDepth);

  // Model choice, retry and the second model all live in aiCall.
  const result = await aiCall('legacy_text', {
    system: chefPrompt,
    user: buildUserTurn(message, conversationHistory),
    temperature: 0.7,
    maxOutputTokens: reasoningDepth === 'expert' ? 2000 : 1500,
  });

  const response = result.text;
  if (!response) {
    throw new Error('Empty Chef Mode response');
  }
  
  const processingTime = Date.now() - startTime;
  
  return {
    response,
    modelUsed: result.model,
    fallbackUsed: result.fallbackUsed,
    reasoningDepth,
    processingTimeMs: processingTime,
    multiStepWorkflow: reasoningDepth === 'expert'
  };
}

/**
 * Get Chef Mode debug information
 */
export async function getChefModeDebugInfo(userId?: string): Promise<ChefModeDebugInfo> {
  const isGuest = !userId;
  const isPremium = !isGuest ? await isPremiumUser(userId!) : false;
  const userTier = isGuest ? 'guest' : (isPremium ? 'premium' : 'free');
  
  // Get last Chef Mode usage from chat messages
  let debugInfo: ChefModeDebugInfo = {
    userTier,
    modelUsed: 'none',
    fallbackUsed: false,
    reasoningDepth: 'standard',
    multiStepWorkflow: false,
    processingTimeMs: 0,
    chefModeActive: false
  };
  
  if (userId) {
    try {
      const { data: lastMessage } = await supabase
        .from('chat_messages')
        .select('metadata')
        .eq('user_id', userId)
        .eq('role', 'assistant')
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
      
      if (lastMessage?.metadata?.chefMode) {
        debugInfo = {
          ...debugInfo,
          ...lastMessage.metadata.chefMode,
          chefModeActive: true
        };
      }
    } catch (error) {
      // No previous Chef Mode usage
    }
  }
  
  return debugInfo;
}

