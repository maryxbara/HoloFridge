/**
 * Chat Controller
 * Handles Holo assistant chat
 */

import { Response } from 'express';
import { chatService, getModelInfo } from '../services/chatService.js';
import { detectActionIntent, executeAction } from '../services/actionService.js';
import { supabase } from '../config/supabase.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { getChefModeDebugInfo } from '../services/chefModeService.js';
import { getCookWithWhatYouHaveDebugInfo, cookWithWhatYouHave } from '../services/cookWithWhatYouHaveService.js';
import { detectLanguage, getLanguageName, type SupportedLanguageCode } from '../utils/languageDetection.js';
import { getUserPlan } from '../utils/userTier.js';
import { spendPremiumChatMessage } from '../utils/premiumChatAllowance.js';

export const chatController = {
  sendMessage: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    
    try {
      const { message, personality, screenContext, language, stream } = req.body;
      const userId = req.user?.id; // Can be undefined for guest users
      const isGuest = !userId;

      // Validate message
      if (!message || typeof message !== 'string' || message.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Message is required and must be a non-empty string',
        });
      }

      if (message.length > 2000) {
        return res.status(400).json({
          success: false,
          message: 'Message is too long (max 2000 characters)',
        });
      }

      // The premium allowance, spent once for this request whether it answers as
      // JSON or as the SSE stream below — both reach the same model, so the cap
      // has to sit above the branch rather than inside either arm of it.
      //
      // Ahead of action detection deliberately: `executeAction` writes to the
      // user's inventory, and a message that is refused must not have already
      // changed their fridge on the way to being refused.
      if (!isGuest) {
        const refusal = await spendPremiumChatMessage(userId!, await getUserPlan(userId!));
        if (refusal) return res.status(429).json(refusal);
      }

      // Validate personality if provided
      const validPersonalities = ['happy', 'caring', 'funny', 'serious', 'inspired'];
      const selectedPersonality = personality && validPersonalities.includes(personality)
        ? personality
        : 'caring';

      // Detect action intent
      const actionIntent = detectActionIntent(message.trim());
      console.log(`[Action Detection] Type: ${actionIntent.type}, Confidence: ${actionIntent.confidence}`);
      
      // Get user context for action execution (only for authenticated users)
      let userContext: any = null;
      if (actionIntent.type !== 'none' && actionIntent.confidence > 0.7 && !isGuest) {
        // Fetch user context for actions
        const [inventoryResult, expiringResult] = await Promise.all([
          supabase
            .from('inventory_items')
            .select('name, category, quantity, unit, expiration_date')
            .eq('user_id', userId)
            .limit(20),
          supabase
            .from('inventory_items')
            .select('name, category, expiration_date')
            .eq('user_id', userId)
            .gte('expiration_date', new Date().toISOString().split('T')[0])
            .lte('expiration_date', new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0])
            .limit(10)
        ]);
        
        userContext = {
          inventory: inventoryResult.data || [],
          expiringItems: expiringResult.data || [],
        };
      }
      
      // Execute action if detected (only for authenticated users)
      let actionResult: any = null;
      if (actionIntent.type !== 'none' && actionIntent.confidence > 0.7 && !isGuest) {
        actionResult = await executeAction(actionIntent, userId!, userContext);
        console.log(`[Action Execution] Success: ${actionResult.success}, Type: ${actionResult.type}`);
      }

      // Handle streaming response
      if (stream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering
        
        // Flush headers immediately
        if (res.flushHeaders) {
          res.flushHeaders();
        }

        let fullResponse = '';
        let firstTokenTime: number | null = null;
        let structuredData: any = null;
        
        // Send initial heartbeat to establish connection
        res.write(': heartbeat\n\n');

        try {
          // If action was executed, include result in context
          let enhancedScreenContext = screenContext;
          if (actionResult && actionResult.success) {
            enhancedScreenContext = {
              ...screenContext,
              actionResult,
            };
          }
          
          const response = await chatService.getResponse(
            message.trim(),
            selectedPersonality,
            userId || undefined, // Pass undefined for guest users
            {
              language,
              screenContext: enhancedScreenContext,
              stream: true, // Enable streaming for free system
            }
          );

          // Check if it's a structured response
          if (typeof response === 'object' && 'type' in response) {
            // Send structured response immediately
            console.log(`[Streaming] Sending structured response: ${response.type}`);
            console.log(`[Streaming] Data items: ${response.data?.items?.length || 0}`);
            
            firstTokenTime = Date.now();
            fullResponse = response.text;
            structuredData = {
              type: response.type,
              data: response.data,
            };
            
            res.write(`event: message\n`);
            res.write(`data: ${JSON.stringify({ 
              chunk: response.text, 
              done: false,
              structured: true,
              ...structuredData
            })}\n\n`);
          } else if (typeof response === 'object' && Symbol.asyncIterator in response) {
            // Handle async generator (streaming response)
            for await (const chunk of response as AsyncGenerator<string, void, unknown>) {
              if (!firstTokenTime) {
                firstTokenTime = Date.now();
                const ttft = firstTokenTime - startTime;
                console.log(`[Performance] Time to first token: ${ttft}ms`);
              }
              
              fullResponse += chunk;
              res.write(`event: message\n`);
              res.write(`data: ${JSON.stringify({ chunk, done: false })}\n\n`);
            }
          } else {
            // Plain string response - stream it word by word
            const responseStream = await chatService.getResponseStream(
              message.trim(),
              selectedPersonality,
              userId || undefined, // Pass undefined for guest users
              {
                language,
                screenContext: enhancedScreenContext,
              }
            );

            for await (const chunk of responseStream) {
              if (!firstTokenTime) {
                firstTokenTime = Date.now();
                const ttft = firstTokenTime - startTime;
                console.log(`[Performance] Time to first token: ${ttft}ms`);
              }
              
              fullResponse += chunk;
              res.write(`event: message\n`);
              res.write(`data: ${JSON.stringify({ chunk, done: false })}\n\n`);
            }
          }
          
          // Include action result in final response if available
          if (actionResult && actionResult.success) {
            structuredData = {
              ...structuredData,
              actionResult,
            };
          }

          const responseTime = Date.now() - startTime;

          res.write(`event: done\n`);
          res.write(`data: ${JSON.stringify({ 
            done: true, 
            responseTime,
            ...(structuredData || {})
          })}\n\n`);
          res.end();
        } catch (streamError: any) {
          console.error('Streaming error:', streamError);
          res.write(`event: error\n`);
          res.write(`data: ${JSON.stringify({ error: streamError.message })}\n\n`);
          res.end();
        }
        return;
      }

      // Non-streaming response (fallback)
      const response = await chatService.getResponse(
        message.trim(),
        selectedPersonality,
        userId || undefined, // Pass undefined for guest users
        {
          language,
          screenContext,
        }
      );

      const responseTime = Date.now() - startTime;

      // Handle structured response
      let responseContent: string;
      let responseData: any = {};
      
      if (typeof response === 'object' && 'type' in response) {
        // Structured response
        responseContent = response.text;
        responseData = {
          type: response.type,
          data: response.data,
        };
      } else {
        // Plain text response
        responseContent = response as string;
      }

      // Determine user tier and model info
      let userTier: 'guest' | 'free' | 'premium' = isGuest ? 'guest' : 'free';
      const modelUsed: string = isGuest ? 'none' : 'gpt-4o-mini';
      let fallbackUsed: string | null = null;
      
      if (!isGuest && userId) {
        const plan = await getUserPlan(userId);
        if (plan === 'premium') {
          userTier = 'premium';
        }
      }

      res.json({
        success: true,
        data: {
          response: responseContent,
          responseTime,
          ...responseData,
        },
      });
    } catch (error: any) {
      console.error('Chat controller error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to process message',
      });
    }
  },

  getHistory: async (req: AuthRequest, res: Response) => {
    try {
      // Guest users don't have history
      if (!req.user?.id) {
        return res.json({
          success: true,
          data: [],
        });
      }

      res.json({
        success: true,
        data: [],
      });
    } catch (error: any) {
      console.error('Get history error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch chat history',
      });
    }
  },

  clearHistory: async (req: AuthRequest, res: Response) => {
    try {
      // Guest users don't have history to clear
      if (!req.user?.id) {
        return res.json({
          success: true,
          message: 'No history to clear for guest users',
        });
      }

      res.json({
        success: true,
        message: 'Chat history is disabled; nothing to clear',
      });
    } catch (error: any) {
      console.error('Clear history error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to clear chat history',
      });
    }
  },
  
  getConversations: async (req: AuthRequest, res: Response) => {
    try {
      // Guest users don't have conversations
      if (!req.user?.id) {
        return res.json({
          success: true,
          data: [],
        });
      }

      res.json({
        success: true,
        data: [],
      });
    } catch (error: any) {
      console.error('Get conversations error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch conversations',
      });
    }
  },

  getModelInfo: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id; // Can be undefined for guest users
      const modelInfo = await getModelInfo(userId);
      
      // Get last used model info from recent chat (if available)
      let modelUsed: string | null = null;
      let fallbackUsed: string | null = null;
      
      if (userId) {
        // Try to get last chat message metadata
        const { data: lastMessage } = await supabase
          .from('chat_messages')
          .select('metadata')
          .eq('user_id', userId)
          .eq('role', 'assistant')
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        
        if (lastMessage?.metadata) {
          modelUsed = lastMessage.metadata.selectedModel || null;
          fallbackUsed = lastMessage.metadata.fallbackModelUsed || null;
        }
      }
      
      res.json({
        success: true,
        data: {
          userTier: modelInfo.userTier,
          primaryModel: modelInfo.primaryModel,
          fallbackModels: modelInfo.fallbackModels,
          available: modelInfo.available,
          modelUsed: modelUsed || modelInfo.primaryModel,
          fallbackUsed: fallbackUsed || null,
        },
      });
    } catch (error: any) {
      console.error('Get model info error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get model info',
      });
    }
  },

  getChefModeDebug: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id; // Can be undefined for guest users
      const debugInfo = await getChefModeDebugInfo(userId);
      
      res.json({
        success: true,
        data: debugInfo,
      });
    } catch (error: any) {
      console.error('Get Chef Mode debug info error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get Chef Mode debug info',
      });
    }
  },

  getCookWithWhatYouHaveDebug: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id; // Can be undefined for guest users
      const debugInfo = await getCookWithWhatYouHaveDebugInfo(userId);
      
      res.json({
        success: true,
        data: debugInfo,
      });
    } catch (error: any) {
      console.error('Get Cook With What You Have debug info error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get Cook With What You Have debug info',
      });
    }
  },

  getHoloChatDebug: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id; // Can be undefined for guest users
      const isGuest = !userId;
      const plan = !isGuest && userId ? await getUserPlan(userId) : 'free';
      const isPremium = plan === 'premium';
      const userTier = isGuest ? 'guest' : (isPremium ? 'premium' : 'free');
      
      // Get model info
      const modelInfo = await getModelInfo(userId);
      
      // Get last message metadata
      let modelUsed: string | null = null;
      let fallbackUsed: string | null = null;
      let personalityState: string = 'caring';
      let conversationContextKeys: string[] = [];
      let processingTimeMs: number | null = null;
      
      if (userId) {
        const { data: lastMessage } = await supabase
          .from('chat_messages')
          .select('metadata, created_at')
          .eq('user_id', userId)
          .eq('role', 'assistant')
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        
        if (lastMessage?.metadata) {
          modelUsed = lastMessage.metadata.selectedModel || null;
          fallbackUsed = lastMessage.metadata.fallbackModelUsed || null;
          personalityState = lastMessage.metadata.personality || 'caring';
          processingTimeMs = lastMessage.metadata.response_time_ms || null;
          
          // Extract conversation context keys
          if (lastMessage.metadata.screen_context) {
            conversationContextKeys.push(`screen:${lastMessage.metadata.screen_context}`);
          }
          if (lastMessage.metadata.type) {
            conversationContextKeys.push(`type:${lastMessage.metadata.type}`);
          }
        }
      }
      
      // Get memory info (import memory functions)
      const { getUserMemory } = await import('../services/chatService.js');
      const userMemory = await getUserMemory(userId, userTier);
      const memoryLoadedKeys: string[] = [];
      
      if (userTier === 'premium' && userMemory.persistentMemory) {
        const pm = userMemory.persistentMemory;
        if (pm.name) memoryLoadedKeys.push('name');
        if (pm.allergies?.length) memoryLoadedKeys.push('allergies');
        if (pm.dietaryPreferences?.length) memoryLoadedKeys.push('dietaryPreferences');
        if (pm.cookingSkill) memoryLoadedKeys.push('cookingSkill');
        if (pm.favoriteFoods?.length) memoryLoadedKeys.push('favoriteFoods');
      } else if (userTier === 'free' && userMemory.sessionMemory) {
        const sm = userMemory.sessionMemory;
        if (sm.name) memoryLoadedKeys.push('name');
        if (sm.allergies?.length) memoryLoadedKeys.push('allergies');
        if (sm.dietaryPreferences?.length) memoryLoadedKeys.push('dietaryPreferences');
      }
      
      res.json({
        success: true,
        data: {
          userTier,
          modelUsed: modelUsed || modelInfo.primaryModel,
          fallbackUsed: fallbackUsed || null,
          memoryEnabled: userTier !== 'guest',
          memoryLoadedKeys,
          personalityState,
          conversationContextKeys,
          processingTimeMs,
          availableModels: {
            primary: modelInfo.primaryModel,
            fallbacks: modelInfo.fallbackModels,
            available: modelInfo.available,
          },
        },
      });
    } catch (error: any) {
      console.error('Get Holo Chat debug info error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get Holo Chat debug info',
      });
    }
  },

  getHoloGptMode: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const isGuest = !userId;
      
      // Determine user tier from plan_id — map to legacy tier for chatService compatibility
      type LegacyTier = 'guest' | 'free' | 'premium';
      let userTier: LegacyTier = 'guest';
      let isPremium = false;
      
      if (!isGuest) {
        const plan = await getUserPlan(userId!);
        isPremium = plan === 'premium';
        userTier = isPremium ? 'premium' : 'free';
      }
      
      // Detect language from last message
      let detectedLanguage = 'en';
      if (userId) {
        const { data: lastUserMessage } = await supabase
          .from('chat_messages')
          .select('content')
          .eq('user_id', userId)
          .eq('role', 'user')
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        
        if (lastUserMessage?.content) {
          detectedLanguage = detectLanguage(lastUserMessage.content);
        }
      }
      
      // Get model info
      const modelInfo = await getModelInfo(userId);
      
      // Get last message metadata
      let modelUsed: string | null = null;
      let fallbackUsed: string | null = null;
      let voiceModeEnabled = false;
      let memoryActive = false;
      let contextDepth = 0;
      let actionButtonsGenerated = 0;
      let reasoningQualityScore = 0;
      let processingTimeMs: number | null = null;
      
      if (userId) {
        const { data: lastMessage } = await supabase
          .from('chat_messages')
          .select('metadata, created_at')
          .eq('user_id', userId)
          .eq('role', 'assistant')
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        
        if (lastMessage?.metadata) {
          modelUsed = lastMessage.metadata.selectedModel || null;
          fallbackUsed = lastMessage.metadata.fallbackModelUsed || null;
          processingTimeMs = lastMessage.metadata.response_time_ms || null;
          
          // Check for action buttons in metadata
          if (lastMessage.metadata.actionButtons) {
            actionButtonsGenerated = Array.isArray(lastMessage.metadata.actionButtons) 
              ? lastMessage.metadata.actionButtons.length 
              : 0;
          }
          
          // Calculate context depth from conversation history
          const { data: recentMessages } = await supabase
            .from('chat_messages')
            .select('id')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(20);
          
          contextDepth = recentMessages?.length || 0;
        }
        
        // Check voice mode (would need to check user settings or session state)
        // For now, assume false unless we have a way to check
        voiceModeEnabled = false; // TODO: Check actual voice mode state
        
        // Check memory
        const { getUserMemory } = await import('../services/chatService.js');
        const userMemory = await getUserMemory(userId, userTier);
        memoryActive = userTier === 'premium' 
          ? Object.keys(userMemory.persistentMemory || {}).length > 0
          : Object.keys(userMemory.sessionMemory || {}).length > 0;
      }
      
      // Calculate reasoning quality score based on model and tier
      if (userTier === 'premium' && modelUsed === 'gpt-4o-mini') {
        reasoningQualityScore = 85;
      } else if (userTier === 'free' && modelUsed === 'gpt-4o-mini') {
        reasoningQualityScore = 75;
      } else {
        reasoningQualityScore = 50;
      }
      
      // Adjust score based on fallback usage
      if (fallbackUsed) {
        reasoningQualityScore -= 10;
      }
      
      res.json({
        success: true,
        data: {
          userTier,
          detectedLanguage,
          modelUsed: modelUsed || modelInfo.primaryModel,
          fallbackUsed: fallbackUsed || null,
          voiceModeEnabled,
          memoryActive,
          contextDepth,
          actionButtonsGenerated,
          reasoningQualityScore,
          processingTimeMs,
        },
      });
    } catch (error: any) {
      console.error('Get HOLO GPT Mode debug info error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get HOLO GPT Mode debug info',
      });
    }
  },

  getPersonalityDebug: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const isGuest = !userId;
      
      // Get user tier
      const modelInfo = await getModelInfo(userId);
      const userTier = modelInfo.userTier;
      
      // Get user memory
      const { getUserMemory } = await import('../services/chatService.js');
      const userMemory = await getUserMemory(userId, userTier);
      
      // Get personality state
      const personality = (req.query.personality as string) || 'caring';
      const validPersonalities = ['happy', 'caring', 'funny', 'serious', 'inspired'];
      const selectedPersonality = validPersonalities.includes(personality) ? personality : 'caring';
      
      // Get model info
      const modelInfoDetailed = await getModelInfo(userId);
      
      // Note: getUserContext is not exported, but we can still provide debug info
      // The actual context is built during request processing
      
      // Import buildSystemPrompt (it's not exported, so we'll simulate)
      // For debug purposes, we'll return the key components
      
      // Extract memory keys
      const memoryKeys: string[] = [];
      if (userTier === 'premium' && userMemory.persistentMemory) {
        if (userMemory.persistentMemory.name) memoryKeys.push('name');
        if (userMemory.persistentMemory.allergies?.length) memoryKeys.push('allergies');
        if (userMemory.persistentMemory.dietaryPreferences?.length) memoryKeys.push('dietaryPreferences');
        if (userMemory.persistentMemory.cookingSkill) memoryKeys.push('cookingSkill');
        if (userMemory.persistentMemory.favoriteFoods?.length) memoryKeys.push('favoriteFoods');
      } else if (userTier === 'free' && userMemory.sessionMemory) {
        if (userMemory.sessionMemory.name) memoryKeys.push('name');
        if (userMemory.sessionMemory.allergies?.length) memoryKeys.push('allergies');
        if (userMemory.sessionMemory.dietaryPreferences?.length) memoryKeys.push('dietaryPreferences');
      }
      
      // Determine emotional tone based on personality
      const emotionalTone = {
        happy: 'calm_positive',
        caring: 'supportive_thoughtful',
        funny: 'witty_light',
        serious: 'efficient_professional',
        inspired: 'creative_motivational',
      }[selectedPersonality] || 'supportive_thoughtful';
      
      return res.json({
        success: true,
        data: {
          userTier,
          modelUsed: modelInfoDetailed.primaryModel,
          fallbackUsed: null, // Will be set during actual request
          personalityVectorLoaded: {
            coreIdentity: 'CORE_HOLO_IDENTITY',
            personalityMode: selectedPersonality,
            emotionalTone,
            safetyGuards: 'enabled',
            emotionalBoundaries: 'enforced',
          },
          emotionalTone,
          memoryActive: userTier !== 'guest',
          memoryKeys,
          safetyFilteringActive: true,
          processingTimeMs: 0, // Will be set during actual request
          personalityConfig: {
            mode: selectedPersonality,
            coreIdentity: 'Holographic cooking and lifestyle assistant',
            tone: 'warm, supportive, knowledgeable, slightly playful',
            emotionRange: 'mild enthusiasm and gentle encouragement',
            boundaries: [
              'No romantic tone',
              'No emotional dependency',
              'No medical/psychological advice',
              'Moderate emotional responses',
            ],
          },
          tierSpecificBehavior: {
            guest: {
              memory: 'none',
              model: modelInfoDetailed.primaryModel,
              capabilities: 'basic cooking assistance',
            },
            free: {
              memory: 'session_only',
              model: modelInfoDetailed.primaryModel,
              capabilities: 'cooking assistance with session memory',
            },
            premium: {
              memory: 'persistent',
              model: modelInfoDetailed.primaryModel,
              capabilities: 'full cooking assistance with persistent memory',
            },
          }[userTier],
        },
      });
    } catch (error: any) {
      console.error('Get personality debug info error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get personality debug info',
      });
    }
  },

  getLanguageSystemDebug: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const isGuest = !userId;
      const langPlan = !isGuest && userId ? await getUserPlan(userId) : 'free';
      const isPremium = langPlan === 'premium';
      const userTier = isGuest ? 'guest' : (isPremium ? 'premium' : 'free');

      // Get model info
      const modelInfo = await getModelInfo(userId);

      // Get last message to detect language
      let detectedLanguage: SupportedLanguageCode = 'en';
      let responseLanguage: SupportedLanguageCode = 'en';
      let modelUsed: string | null = null;
      let fallbackUsed: string | null = null;
      let personalityVectorLoaded = false;

      if (userId) {
        const { data: lastMessage } = await supabase
          .from('chat_messages')
          .select('content, metadata, role')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        if (lastMessage && lastMessage.role === 'user') {
          detectedLanguage = detectLanguage(lastMessage.content);
          responseLanguage = detectedLanguage; // HOLO responds in same language
        }

        if (lastMessage?.metadata) {
          modelUsed = lastMessage.metadata.selectedModel || null;
          fallbackUsed = lastMessage.metadata.fallbackModelUsed || null;
        }

        // Get user memory to check personality vector
        const { getUserMemory } = await import('../services/chatService.js');
        const userMemory = await getUserMemory(userId, userTier);
        personalityVectorLoaded = userTier === 'premium' 
          ? Object.keys(userMemory.persistentMemory).length > 0
          : Object.keys(userMemory.sessionMemory).length > 0;
      }

      // Test language detection with sample message if provided
      const testMessage = req.query.message as string | undefined;
      if (testMessage) {
        detectedLanguage = detectLanguage(testMessage);
        responseLanguage = detectedLanguage;
      }

      res.json({
        success: true,
        data: {
          detectedLanguage,
          responseLanguage,
          detectedLanguageName: getLanguageName(detectedLanguage),
          responseLanguageName: getLanguageName(responseLanguage),
          modelUsed: modelUsed || modelInfo.primaryModel,
          fallbackUsed: fallbackUsed || null,
          personalityVectorLoaded,
          userTier,
          availableModels: {
            primary: modelInfo.primaryModel,
            fallbacks: modelInfo.fallbackModels,
            available: modelInfo.available,
          },
          supportedLanguages: [
            { code: 'en', name: 'English' },
            { code: 'ua', name: 'Ukrainian' },
            { code: 'ru', name: 'Russian' },
            { code: 'lt', name: 'Lithuanian' },
            { code: 'pl', name: 'Polish' },
            { code: 'de', name: 'German' },
            { code: 'ro', name: 'Romanian' },
            { code: 'it', name: 'Italian' },
            { code: 'fr', name: 'French' },
            { code: 'es', name: 'Spanish' },
          ],
        },
      });
    } catch (error: any) {
      console.error('Get language system debug info error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get language system debug info',
      });
    }
  },

  getMultilingualChatDebug: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const isGuest = !userId;
      const mlPlan = !isGuest && userId ? await getUserPlan(userId) : 'free';
      const isPremium = mlPlan === 'premium';
      const userTier = isGuest ? 'guest' : (isPremium ? 'premium' : 'free');

      // Get model info
      const modelInfo = await getModelInfo(userId);

      // Get last message to detect language and get processing info
      let detectedLanguage: SupportedLanguageCode = 'en';
      let responseLanguage: SupportedLanguageCode = 'en';
      let modelUsed: string | null = null;
      let fallbackUsed: string | null = null;
      let personalityVectorLoaded = false;
      let memoryEnabled = false;
      let processingTimeMs: number | null = null;

      if (userId) {
        const { data: lastMessage } = await supabase
          .from('chat_messages')
          .select('content, metadata, role, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        if (lastMessage && lastMessage.role === 'user') {
          detectedLanguage = detectLanguage(lastMessage.content);
          responseLanguage = detectedLanguage; // HOLO responds in same language
        }

        if (lastMessage?.metadata) {
          modelUsed = lastMessage.metadata.selectedModel || null;
          fallbackUsed = lastMessage.metadata.fallbackModelUsed || null;
          processingTimeMs = lastMessage.metadata.response_time_ms || null;
        }

        // Get user memory to check personality vector and memory
        const { getUserMemory } = await import('../services/chatService.js');
        const userMemory = await getUserMemory(userId, userTier);
        memoryEnabled = userTier !== 'guest';
        personalityVectorLoaded = userTier === 'premium' 
          ? Object.keys(userMemory.persistentMemory).length > 0
          : Object.keys(userMemory.sessionMemory).length > 0;
      }

      // Test language detection with sample message if provided
      const testMessage = req.query.message as string | undefined;
      if (testMessage) {
        detectedLanguage = detectLanguage(testMessage);
        responseLanguage = detectedLanguage;
      }

      res.json({
        success: true,
        data: {
          detectedLanguage,
          responseLanguage,
          detectedLanguageName: getLanguageName(detectedLanguage),
          responseLanguageName: getLanguageName(responseLanguage),
          userTier,
          modelUsed: modelUsed || modelInfo.primaryModel,
          fallbackUsed: fallbackUsed || null,
          personalityVectorLoaded,
          memoryEnabled,
          processingTimeMs,
          availableModels: {
            primary: modelInfo.primaryModel,
            fallbacks: modelInfo.fallbackModels,
            available: modelInfo.available,
          },
          supportedLanguages: [
            { code: 'en', name: 'English' },
            { code: 'ua', name: 'Ukrainian' },
            { code: 'ru', name: 'Russian' },
            { code: 'lt', name: 'Lithuanian' },
            { code: 'pl', name: 'Polish' },
            { code: 'de', name: 'German' },
            { code: 'ro', name: 'Romanian' },
            { code: 'it', name: 'Italian' },
            { code: 'fr', name: 'French' },
            { code: 'es', name: 'Spanish' },
          ],
        },
      });
    } catch (error: any) {
      console.error('Get multilingual chat debug info error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get multilingual chat debug info',
      });
    }
  },

  /**
   * Stream message with SSE format for React Native compatibility
   */
  streamMessageSSE: async (req: AuthRequest, res: Response) => {
    // Spent before the stream is opened, not inside it: once the SSE headers are
    // flushed the response is committed and a refusal could only be written as a
    // message in the stream, which the app would render as Holo's answer. So the
    // allowance is checked here, where a 429 is still an ordinary JSON body of
    // the same shape /api/chat and /api/holo-chat/respond answer with.
    //
    // Once per request. Nothing below this point touches the counter, so the
    // per-chunk loop cannot charge a second time however long the answer runs.
    if (req.user?.id) {
      const userId = req.user.id;
      const refusal = await spendPremiumChatMessage(userId, await getUserPlan(userId));
      if (refusal) return res.status(429).json(refusal);
    }

    // SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    // Disable compression for SSE
    res.setHeader('X-Accel-Buffering', 'no');
    
    // Flush headers
    if (res.flushHeaders) {
      res.flushHeaders();
    }

    const heartbeat = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    const startTime = Date.now();
    let fullResponse = '';
    let firstTokenTime: number | null = null;

    try {
      const { message, personality, screenContext, language } = req.body;
      const userId = req.user?.id;
      const isGuest = !userId;

      // Validate message
      if (!message || typeof message !== 'string' || message.trim().length === 0) {
        res.write('event: done\n');
        res.write('data: [DONE]\n\n');
        clearInterval(heartbeat);
        res.end();
        return;
      }

      // Validate personality if provided
      const validPersonalities = ['happy', 'caring', 'funny', 'serious', 'inspired'];
      const selectedPersonality = personality && validPersonalities.includes(personality)
        ? personality
        : 'caring';

      // Save user message (only for authenticated users)
      // Get streaming response
      const response = await chatService.getResponse(
        message.trim(),
        selectedPersonality,
        userId || undefined,
        {
          language,
          screenContext,
          stream: true,
        }
      );

      // Handle structured response
      if (typeof response === 'object' && 'type' in response) {
        firstTokenTime = Date.now();
        fullResponse = response.text;
        
        res.write('event: message\n');
        res.write(`data: ${response.text}\n\n`);
      } else if (typeof response === 'object' && Symbol.asyncIterator in response) {
        // Handle async generator (streaming response)
        for await (const chunk of response as AsyncGenerator<string, void, unknown>) {
          if (!firstTokenTime) {
            firstTokenTime = Date.now();
          }
          
          fullResponse += chunk;
          res.write('event: message\n');
          res.write(`data: ${chunk}\n\n`);
        }
      }

      const responseTime = Date.now() - startTime;

      res.write('event: done\n');
      res.write('data: [DONE]\n\n');
      clearInterval(heartbeat);
      res.end();
    } catch (error: any) {
      console.error('SSE streaming error:', error);
      clearInterval(heartbeat);
      res.write('event: done\n');
      res.write('data: [DONE]\n\n');
      try { 
        res.end(); 
      } catch (endError) {
        console.error('Error ending response:', endError);
      }
    }
  },
};
