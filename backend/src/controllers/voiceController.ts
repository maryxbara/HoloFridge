/**
 * Voice Controller
 * Handles speech-to-text and text-to-speech with tier-based access control
 */

import { Response } from 'express';
import {
  voiceService,
  getVoiceEmotion,
  parseVoiceItemsService,
  correctGroceryTranscript,
} from '../services/voiceService.js';
import { realtimeVoiceService } from '../services/realtimeVoiceService.js';
import { cookModeService } from '../services/cookModeService.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { getUserTier } from '../utils/userTier.js';
import { PAID_CALL_LIMITS } from '../config/costGuard.js';
import type { Recipe } from '../services/recipeService.js';

export const voiceController = {
  /**
   * Parse voice transcript into structured inventory items
   * Uses AI to extract product names, quantities, locations, and categories
   */
  parseItems: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    
    try {
      const { transcript, language, locations, categories } = req.body;
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);
      
      if (!transcript || typeof transcript !== 'string' || transcript.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Transcript is required',
        });
      }

      // Guest users: Require authentication
      if (userTier === 'guest') {
        return res.status(403).json({
          success: false,
          message: 'Please sign in to use voice input.',
          code: 'AUTH_REQUIRED',
        });
      }

      const items = await parseVoiceItemsService(
        transcript.trim(),
        language || 'en',
        userTier,
        { locations, categories }
      );
      
      const processingTime = Date.now() - startTime;
      console.log(`[Voice API] Parse Items | Tier: ${userTier} | User: ${userId || 'guest'} | Items: ${items.length} | Time: ${processingTime}ms`);
      
      await req.recordUsage?.();
      res.json({
        success: true,
        data: { 
          items,
          processingTime,
        },
      });
    } catch (error: any) {
      console.error('[Voice API] Parse items error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to parse voice input',
      });
    }
  },

  /**
   * Speech-to-text. Premium-only — see routes/voiceRoutes.ts for why.
   */
  speechToText: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();

    try {
      const { audio, language } = req.body;
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);

      // Resolve language: body > header > default 'en'
      const headerLang = req.headers['x-app-lang'];
      const resolvedLang = (language || headerLang || 'en').toString().split(/[-_]/)[0].toLowerCase();

      if (!audio || typeof audio !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Audio data is required',
        });
      }

      /**
       * The length ceiling, refused here rather than inside the service.
       *
       * 413 and not 500: an oversized recording is the client's to fix, and the
       * app can tell the user to record something shorter. Checked on the base64
       * string before it is decoded, so a 40MB upload costs a string length
       * rather than a buffer that size.
       */
      if (audio.length > PAID_CALL_LIMITS.audioMaxBase64Bytes) {
        return res.status(413).json({
          success: false,
          message: `Recording is too long. Please keep it under ${PAID_CALL_LIMITS.audioMaxSeconds} seconds.`,
          code: 'AUDIO_TOO_LARGE',
        });
      }

      // Belt to the route's braces: `requireFeature` already answers 401 without
      // a token. Kept because this controller is reachable from cook mode too.
      if (userTier === 'guest') {
        return res.status(403).json({
          success: false,
          message: 'Please sign in to use voice input.',
          code: 'AUTH_REQUIRED',
        });
      }

      const rawText = await voiceService.speechToText(audio, userTier, resolvedLang);
      // A single dictated word often comes back split or misspelled; snap it back
      // onto the grocery vocabulary before anyone parses or stores it.
      const text = correctGroceryTranscript(rawText, resolvedLang);


      const processingTime = Date.now() - startTime;
      console.log(`[Voice API] STT | Tier: ${userTier} | User: ${userId || 'guest'} | Time: ${processingTime}ms`);

      // Charged after the transcript, not before it: a provider outage or an
      // oversized recording should not spend one of the day's dictations. The
      // route asks for `incrementAfter`, which is what puts this callback here.
      await req.recordUsage?.();

      res.json({
        success: true,
        data: {
          text,
          processingTime,
        },
      });
    } catch (error: any) {
      console.error('[Voice API] STT error:', error);
      // A spend refusal carries its own status and its own wording; reporting it
      // as a 500 would tell the user Holo is broken when the truth is that their
      // AI budget is spent for the month.
      const status = Number(error?.httpStatus) || 500;
      res.status(status).json({
        success: false,
        message: error.message || 'Failed to process speech',
        ...(error?.code ? { code: error.code } : {}),
      });
    }
  },

  /**
   * Text-to-speech (Premium only)
   */
  textToSpeech: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    
    try {
      const { text, voice, emotion, speed, personality } = req.body;
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);
      
      if (!text) {
        return res.status(400).json({
          success: false,
          message: 'Text is required',
        });
      }

      // Determine emotion from personality if not provided
      const voiceEmotion = emotion || (personality ? getVoiceEmotion(personality) : 'neutral');

      // Generate TTS with tier check (will throw if not Premium)
      const result = await voiceService.textToSpeech(text, {
        voice,
        emotion: voiceEmotion,
        speed: speed || 1.0,
        userTier,
      });
      
      const processingTime = Date.now() - startTime;
      console.log(`[Voice API] TTS | Tier: ${userTier} | Engine: ${result.engine} | Fallback: ${result.fallbackUsed} | Emotion: ${voiceEmotion} | Time: ${processingTime}ms`);
      
      res.json({
        success: true,
        data: { 
          audio: result.audio,
          engine: result.engine,
          fallbackUsed: result.fallbackUsed,
          processingTime: result.latencyMs,
        },
      });
    } catch (error: any) {
      console.error('[Voice API] TTS error:', error);
      
      // Check if it's a premium requirement error
      if (error.message?.includes('Premium') || error.message?.includes('upgrade')) {
        return res.status(403).json({
          success: false,
          message: error.message,
          code: 'PREMIUM_REQUIRED',
          upgradeRequired: true,
        });
      }
      
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to generate speech',
      });
    }
  },

  /**
   * Create a realtime voice session
   */
  createRealtimeSession: async (req: AuthRequest, res: Response) => {
    try {
      const { conversationId, config } = req.body;
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);

      // Premium only for realtime voice
      if (userTier !== 'premium') {
        return res.status(403).json({
          success: false,
          message: 'Realtime Voice Mode is available only in Premium.',
          code: 'PREMIUM_REQUIRED',
        });
      }

      if (!realtimeVoiceService.isRealtimeAvailable()) {
        return res.status(503).json({
          success: false,
          message: 'Realtime Voice API is not configured. Please set OPENAI_API_KEY.',
        });
      }

      const session = realtimeVoiceService.createSession(userId, userTier, conversationId, config);
      
      res.json({
        success: true,
        data: {
          sessionId: session.sessionId,
          voiceEngine: 'openai_realtime',
          realtimeEnabled: true,
        },
      });
    } catch (error: any) {
      console.error('[Voice API] Realtime session creation error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to create realtime session',
      });
    }
  },

  /**
   * Get realtime session status
   */
  getRealtimeSessionStatus: async (req: AuthRequest, res: Response) => {
    try {
      const { sessionId } = req.params;
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);

      const session = realtimeVoiceService.getSession(sessionId);
      if (!session) {
        return res.status(404).json({
          success: false,
          message: 'Session not found',
        });
      }

      // Verify ownership
      if (session.userId && session.userId !== userId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied',
        });
      }

      const status = realtimeVoiceService.getSessionStatus(sessionId);
      
      res.json({
        success: true,
        data: status,
      });
    } catch (error: any) {
      console.error('[Voice API] Realtime session status error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get session status',
      });
    }
  },

  /**
   * Close realtime session
   */
  closeRealtimeSession: async (req: AuthRequest, res: Response) => {
    try {
      const { sessionId } = req.params;
      const userId = req.user?.id;

      const session = realtimeVoiceService.getSession(sessionId);
      if (!session) {
        return res.status(404).json({
          success: false,
          message: 'Session not found',
        });
      }

      // Verify ownership
      if (session.userId && session.userId !== userId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied',
        });
      }

      realtimeVoiceService.closeSession(sessionId);
      
      res.json({
        success: true,
        message: 'Session closed',
      });
    } catch (error: any) {
      console.error('[Voice API] Realtime session close error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to close session',
      });
    }
  },

  /**
   * Start Cook Mode
   */
  startCookMode: async (req: AuthRequest, res: Response) => {
    try {
      const { sessionId, recipe, voiceEnabled, handsFreeMode } = req.body;
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);

      if (!sessionId || !recipe) {
        return res.status(400).json({
          success: false,
          message: 'Session ID and recipe are required',
        });
      }

      // Verify session exists
      const session = realtimeVoiceService.getSession(sessionId);
      if (!session) {
        return res.status(404).json({
          success: false,
          message: 'Realtime voice session not found',
        });
      }

      const cookMode = await cookModeService.startCookMode(
        sessionId,
        recipe as Recipe,
        voiceEnabled || false,
        handsFreeMode || false
      );

      res.json({
        success: true,
        data: {
          sessionId: cookMode.sessionId,
          currentStep: cookMode.currentStepIndex,
          totalSteps: cookMode.recipe.steps.length,
          voiceEnabled: cookMode.voiceEnabled,
          handsFreeMode: cookMode.handsFreeMode,
        },
      });
    } catch (error: any) {
      console.error('[Voice API] Cook mode start error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to start cook mode',
      });
    }
  },

  /**
   * Process Cook Mode command
   */
  processCookModeCommand: async (req: AuthRequest, res: Response) => {
    try {
      const { sessionId, command } = req.body;
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);

      if (!sessionId || !command) {
        return res.status(400).json({
          success: false,
          message: 'Session ID and command are required',
        });
      }

      const result = await cookModeService.processCommand(sessionId, command, userTier);

      res.json({
        success: result.success,
        data: result,
      });
    } catch (error: any) {
      console.error('[Voice API] Cook mode command error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to process command',
      });
    }
  },

  /**
   * Read step aloud
   */
  readStepAloud: async (req: AuthRequest, res: Response) => {
    try {
      const { sessionId } = req.body;
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);

      if (!sessionId) {
        return res.status(400).json({
          success: false,
          message: 'Session ID is required',
        });
      }

      const result = await cookModeService.readStepAloud(sessionId, userTier);

      if (!result.success) {
        return res.status(400).json({
          success: false,
          message: result.message,
        });
      }

      res.json({
        success: true,
        data: {
          audio: result.audio,
          message: result.message,
        },
      });
    } catch (error: any) {
      console.error('[Voice API] Read step aloud error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to read step aloud',
      });
    }
  },
};

