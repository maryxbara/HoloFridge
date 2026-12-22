/**
 * Realtime Voice Service
 * OpenAI Realtime API integration for streaming STT/TTS with low latency
 * Supports voice + chat sync, Cook Mode, timers, and avatar animation sync
 */

import { env } from '../config/env.js';
import OpenAI from 'openai';
import type { UserTier } from '../utils/userTier.js';
import { EventEmitter } from 'events';
import { installAiBilling } from '../utils/aiBilling.js';
import { mayProceed } from '../utils/topicClassifier.js';
import { voiceOffTopicMessage } from '../utils/guardMessages.js';

// No paid call sites here today — the realtime session helpers are stubs — but
// the client is billed anyway, so the first one added is charged by default
// rather than by remembering.
const openai = env.OPENAI_API_KEY
  ? installAiBilling(new OpenAI({ apiKey: env.OPENAI_API_KEY }), 'openai')!
  : null;

// === HOLO_SCOPE_GUARD_START ================================================
// This used to be a second, hand-maintained copy of the topic guard's English
// keyword lists, kept local "to avoid Express deps in services". The two copies
// had already drifted, and both carried the same defect: `\b` is ASCII-only, so
// neither could match a word in any of the fourteen non-English languages Holo
// supports, and both denied by default — every spoken Ukrainian utterance was
// dropped as off-topic before reaching the pipeline.
//
// The vocabulary and the verdict now come from `utils/topicClassifier`, which is
// plain functions over strings and pulls in no Express types, so the reason for
// the copy does not apply. One list, one behaviour, and a language added in one
// place reaches voice too. `unknown` passes here exactly as it does on the HTTP
// guard: a transcript we cannot place is handed to the pipeline rather than
// dropped, and dropping is reserved for an explicit off-topic or injection match.
//
// `REDIRECT_MSG` stays as the English wording of the spoken redirect, unchanged;
// `redirectMessageFor` is what the handler speaks, so a user who spoke Ukrainian
// is not answered aloud in English.
const REDIRECT_MSG = voiceOffTopicMessage('');

function redirectMessageFor(text: string): string {
  return voiceOffTopicMessage(text);
}

const inScopeFast = mayProceed;
// === HOLO_SCOPE_GUARD_END ==================================================

export interface RealtimeVoiceSession {
  sessionId: string;
  userId?: string;
  userTier: UserTier;
  conversationId?: string;
  isActive: boolean;
  createdAt: Date;
  lastActivity: Date;
  currentStep?: number;
  activeTimers: Map<string, TimerInfo>;
  isSpeaking: boolean;
  isListening: boolean;
  avatarState: 'idle' | 'talking' | 'listening' | 'thinking';
  latencyMs: number;
  errors: string[];
  dataChannel?: { send: (data: string) => void };
}

export interface TimerInfo {
  id: string;
  name: string;
  durationMs: number;
  startTime: Date;
  stepNumber?: number;
  callback?: () => void;
}

export interface RealtimeVoiceConfig {
  voice?: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer';
  temperature?: number;
  instructions?: string;
  model?: string;
}

// Active sessions storage
const activeSessions = new Map<string, RealtimeVoiceSession>();

// Session cleanup interval (remove inactive sessions after 5 minutes)
setInterval(() => {
  const now = Date.now();
  for (const [sessionId, session] of activeSessions.entries()) {
    if (now - session.lastActivity.getTime() > 5 * 60 * 1000) {
      activeSessions.delete(sessionId);
      console.log(`[RealtimeVoice] Cleaned up inactive session: ${sessionId}`);
    }
  }
}, 60000).unref(); // Check every minute

export const realtimeVoiceService = {
  /**
   * Create a new realtime voice session
   */
  createSession: (
    userId: string | undefined,
    userTier: UserTier,
    conversationId?: string,
    config?: RealtimeVoiceConfig
  ): RealtimeVoiceSession => {
    const sessionId = `realtime_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    
    const session: RealtimeVoiceSession = {
      sessionId,
      userId,
      userTier,
      conversationId,
      isActive: true,
      createdAt: new Date(),
      lastActivity: new Date(),
      activeTimers: new Map(),
      isSpeaking: false,
      isListening: false,
      avatarState: 'idle',
      latencyMs: 0,
      errors: [],
    };

    activeSessions.set(sessionId, session);
    console.log(`[RealtimeVoice] Created session: ${sessionId} for tier: ${userTier}`);
    
    return session;
  },

  /**
   * Get session by ID
   */
  getSession: (sessionId: string): RealtimeVoiceSession | undefined => {
    return activeSessions.get(sessionId);
  },

  /**
   * Update session activity
   */
  updateActivity: (sessionId: string): void => {
    const session = activeSessions.get(sessionId);
    if (session) {
      session.lastActivity = new Date();
    }
  },

  /**
   * Set avatar state
   */
  setAvatarState: (sessionId: string, state: RealtimeVoiceSession['avatarState']): void => {
    const session = activeSessions.get(sessionId);
    if (session) {
      session.avatarState = state;
      session.lastActivity = new Date();
    }
  },

  /**
   * Set speaking state
   */
  setSpeaking: (sessionId: string, isSpeaking: boolean): void => {
    const session = activeSessions.get(sessionId);
    if (session) {
      session.isSpeaking = isSpeaking;
      session.avatarState = isSpeaking ? 'talking' : 'idle';
      session.lastActivity = new Date();
    }
  },

  /**
   * Set listening state
   */
  setListening: (sessionId: string, isListening: boolean): void => {
    const session = activeSessions.get(sessionId);
    if (session) {
      session.isListening = isListening;
      session.avatarState = isListening ? 'listening' : 'idle';
      session.lastActivity = new Date();
    }
  },

  /**
   * Create a timer from step description
   * Extracts time from text like "Bake for 20 minutes" or "Cook for 10 minutes"
   */
  createTimerFromStep: (
    sessionId: string,
    stepDescription: string,
    stepNumber?: number
  ): TimerInfo | null => {
    const session = activeSessions.get(sessionId);
    if (!session) return null;

    // Extract time from step description
    const timePatterns = [
      { regex: /(\d+)\s*(?:minute|min|m)\s*(?:s|second|sec)?/i, multiplier: 60 * 1000 },
      { regex: /(\d+)\s*(?:hour|hr|h)\s*(?:s|minute|min|m)?/i, multiplier: 60 * 60 * 1000 },
      { regex: /(\d+)\s*(?:second|sec|s)\s*(?:s)?/i, multiplier: 1000 },
    ];

    for (const pattern of timePatterns) {
      const match = stepDescription.match(pattern.regex);
      if (match) {
        const duration = parseInt(match[1], 10) * pattern.multiplier;
        const timerId = `timer_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        
        const timer: TimerInfo = {
          id: timerId,
          name: stepDescription.substring(0, 50),
          durationMs: duration,
          startTime: new Date(),
          stepNumber,
        };

        // Set timeout for timer completion
        setTimeout(() => {
          const currentSession = activeSessions.get(sessionId);
          if (currentSession) {
            currentSession.activeTimers.delete(timerId);
            // Trigger callback if provided
            if (timer.callback) {
              timer.callback();
            }
          }
        }, duration);

        session.activeTimers.set(timerId, timer);
        session.lastActivity = new Date();
        
        console.log(`[RealtimeVoice] Created timer: ${timerId} for ${duration / 1000}s`);
        return timer;
      }
    }

    return null;
  },

  /**
   * Get active timers for a session
   */
  getActiveTimers: (sessionId: string): Array<TimerInfo & { remainingMs: number }> => {
    const session = activeSessions.get(sessionId);
    if (!session) return [];

    const now = Date.now();
    return Array.from(session.activeTimers.values()).map(timer => ({
      ...timer,
      remainingMs: Math.max(0, timer.durationMs - (now - timer.startTime.getTime())),
    }));
  },

  /**
   * Cancel a timer
   */
  cancelTimer: (sessionId: string, timerId: string): boolean => {
    const session = activeSessions.get(sessionId);
    if (!session) return false;

    return session.activeTimers.delete(timerId);
  },

  /**
   * Set current cooking step
   */
  setCurrentStep: (sessionId: string, stepNumber: number): void => {
    const session = activeSessions.get(sessionId);
    if (session) {
      session.currentStep = stepNumber;
      session.lastActivity = new Date();
    }
  },

  /**
   * Record error
   */
  recordError: (sessionId: string, error: string): void => {
    const session = activeSessions.get(sessionId);
    if (session) {
      session.errors.push(`${new Date().toISOString()}: ${error}`);
      // Keep only last 10 errors
      if (session.errors.length > 10) {
        session.errors.shift();
      }
    }
  },

  /**
   * Record latency
   */
  recordLatency: (sessionId: string, latencyMs: number): void => {
    const session = activeSessions.get(sessionId);
    if (session) {
      session.latencyMs = latencyMs;
      session.lastActivity = new Date();
    }
  },

  /**
   * Check if Realtime API is available
   */
  isRealtimeAvailable: (): boolean => {
    return !!openai && !!env.OPENAI_API_KEY;
  },

  /**
   * Get session status for debug endpoint
   */
  getSessionStatus: (sessionId: string): any => {
    const session = activeSessions.get(sessionId);
    if (!session) {
      return null;
    }

    return {
      sessionId: session.sessionId,
      userId: session.userId,
      userTier: session.userTier,
      conversationId: session.conversationId,
      isActive: session.isActive,
      currentStep: session.currentStep,
      activeTimers: Array.from(session.activeTimers.values()).map(t => ({
        id: t.id,
        name: t.name,
        durationMs: t.durationMs,
        remainingMs: Math.max(0, t.durationMs - (Date.now() - t.startTime.getTime())),
        stepNumber: t.stepNumber,
      })),
      isSpeaking: session.isSpeaking,
      isListening: session.isListening,
      avatarState: session.avatarState,
      latencyMs: session.latencyMs,
      errors: session.errors,
      createdAt: session.createdAt.toISOString(),
      lastActivity: session.lastActivity.toISOString(),
    };
  },

  /**
   * Close session
   */
  closeSession: (sessionId: string): void => {
    const session = activeSessions.get(sessionId);
    if (session) {
      // Cancel all active timers
      session.activeTimers.clear();
      session.isActive = false;
      activeSessions.delete(sessionId);
      console.log(`[RealtimeVoice] Closed session: ${sessionId}`);
    }
  },

  /**
   * Send an event over the session data channel (helper).
   */
  sendEvent: (sessionId: string, payload: unknown): void => {
    const session = activeSessions.get(sessionId);
    if (!session) return;
    try {
      if (session.dataChannel?.send) {
        session.dataChannel.send(JSON.stringify(payload));
      }
      console.log(`[RealtimeVoice] Event sent to ${sessionId}:`, payload);
    } catch (error) {
      console.error(`[RealtimeVoice] Failed to send event to ${sessionId}:`, error);
    }
  },

  /**
   * Speak a short text via TTS for the current session (helper).
   * This is a placeholder - implement based on your TTS pipeline.
   */
  speak: async (sessionId: string, text: string): Promise<void> => {
    const session = activeSessions.get(sessionId);
    if (!session || !openai) return;
    try {
      // TODO: Implement actual TTS enqueue based on your pipeline
      // Example: await enqueueTTSForSession(session, text);
      console.log(`[RealtimeVoice] Speaking to ${sessionId}:`, text);
      realtimeVoiceService.setSpeaking(sessionId, true);
      // Simulate speaking duration
      setTimeout(() => {
        realtimeVoiceService.setSpeaking(sessionId, false);
      }, text.length * 50); // Rough estimate: 50ms per character
    } catch (error) {
      console.error(`[RealtimeVoice] Failed to speak to ${sessionId}:`, error);
    }
  },

  /**
   * Guard and process partial/final STT transcripts before LLM.
   * Call this from your audio/STT pipeline whenever text is recognized.
   */
  handleTranscript: async (
    sessionId: string,
    text: string,
    role: 'user' | 'assistant' = 'user'
  ): Promise<void> => {
    const session = activeSessions.get(sessionId);
    if (!session) return;

    // Safety: skip empty/whitespace
    const s = (text || '').trim();
    if (!s) return;

    // Scope check (user utterances only)
    const guardOn = (process.env.TOPIC_GUARD_ENABLED ?? 'true') === 'true';
    if (role === 'user' && guardOn && !inScopeFast(s)) {
      const redirect = redirectMessageFor(s);
      realtimeVoiceService.sendEvent(sessionId, { 
        type: 'redirected', 
        message: redirect 
      });
      await realtimeVoiceService.speak(sessionId, redirect);
      console.log(`[RealtimeVoice] Redirected off-topic transcript in ${sessionId}: ${s.substring(0, 50)}...`);
      return; // Drop off-topic input
    }

    // Otherwise: forward to your normal chat/LLM pipeline
    // TODO: Implement actual routing to LLM based on your pipeline
    // Example: await routeTranscriptToLLM(session, s, role);
    console.log(`[RealtimeVoice] Processing transcript in ${sessionId} (${role}):`, s);
    realtimeVoiceService.updateActivity(sessionId);
  },
};

// Test-only surfaces
export const __test_only__ = {
  inScopeFast,
  REDIRECT_MSG,
  redirectMessageFor,
  __setSessionForTest(id: string, session: Partial<RealtimeVoiceSession> & { sessionId?: string }) {
    const s: RealtimeVoiceSession = {
      sessionId: id,
      userTier: 'free',
      isActive: true,
      createdAt: new Date(),
      lastActivity: new Date(),
      activeTimers: new Map(),
      isSpeaking: false,
      isListening: false,
      avatarState: 'idle',
      latencyMs: 0,
      errors: [],
      ...session,
    };
    activeSessions.set(id, s);
  },
  __clearSessions() {
    activeSessions.clear();
  },
};

