/**
 * Cook Mode Service
 * Handles step-by-step cooking instructions with voice support, timers, and hands-free mode
 */

import { realtimeVoiceService, type RealtimeVoiceSession } from './realtimeVoiceService.js';
import { voiceService } from './voiceService.js';
import type { UserTier } from '../utils/userTier.js';
import type { Recipe } from './recipeService.js';

export interface CookModeState {
  sessionId: string;
  recipe: Recipe;
  currentStepIndex: number;
  isActive: boolean;
  voiceEnabled: boolean;
  handsFreeMode: boolean;
  startedAt: Date;
  pausedAt?: Date;
  completedSteps: number[];
}

export interface CookModeCommand {
  type: 'next' | 'repeat' | 'explain' | 'pause' | 'resume' | 'timer' | 'skip' | 'back';
  stepNumber?: number;
  timerDuration?: number;
  timerName?: string;
}

// Active cook mode sessions
const activeCookModes = new Map<string, CookModeState>();

export const cookModeService = {
  /**
   * Start Cook Mode for a recipe
   */
  startCookMode: async (
    sessionId: string,
    recipe: Recipe,
    voiceEnabled: boolean = false,
    handsFreeMode: boolean = false
  ): Promise<CookModeState> => {
    const session = realtimeVoiceService.getSession(sessionId);
    if (!session) {
      throw new Error('Realtime voice session not found');
    }

    const cookMode: CookModeState = {
      sessionId,
      recipe,
      currentStepIndex: 0,
      isActive: true,
      voiceEnabled,
      handsFreeMode,
      startedAt: new Date(),
      completedSteps: [],
    };

    activeCookModes.set(sessionId, cookMode);
    
    // Set current step in voice session
    realtimeVoiceService.setCurrentStep(sessionId, 0);
    
    console.log(`[CookMode] Started for recipe: ${recipe.title}, Voice: ${voiceEnabled}, Hands-free: ${handsFreeMode}`);
    
    return cookMode;
  },

  /**
   * Get current cook mode state
   */
  getCookMode: (sessionId: string): CookModeState | undefined => {
    return activeCookModes.get(sessionId);
  },

  /**
   * Process a cook mode command
   */
  processCommand: async (
    sessionId: string,
    command: CookModeCommand,
    userTier: UserTier
  ): Promise<{ success: boolean; message: string; stepText?: string; timerCreated?: boolean }> => {
    const cookMode = activeCookModes.get(sessionId);
    if (!cookMode) {
      return { success: false, message: 'Cook mode not active' };
    }

    const session = realtimeVoiceService.getSession(sessionId);
    if (!session) {
      return { success: false, message: 'Voice session not found' };
    }

    switch (command.type) {
      case 'next':
        if (cookMode.currentStepIndex < cookMode.recipe.steps.length - 1) {
          cookMode.currentStepIndex++;
          realtimeVoiceService.setCurrentStep(sessionId, cookMode.currentStepIndex);
          
          const step = cookMode.recipe.steps[cookMode.currentStepIndex];
          const stepText = `Step ${step.number}: ${step.description}`;
          
          // Auto-detect and create timer from step
          const timer = realtimeVoiceService.createTimerFromStep(
            sessionId,
            step.description,
            step.number
          );
          
          return {
            success: true,
            message: 'Moved to next step',
            stepText,
            timerCreated: !!timer,
          };
        } else {
          return { success: false, message: 'Already at last step' };
        }

      case 'repeat':
        const currentStep = cookMode.recipe.steps[cookMode.currentStepIndex];
        return {
          success: true,
          message: 'Repeating current step',
          stepText: `Step ${currentStep.number}: ${currentStep.description}`,
        };

      case 'explain':
        const explainStep = cookMode.recipe.steps[cookMode.currentStepIndex];
        return {
          success: true,
          message: 'Explaining step',
          stepText: `Let me explain step ${explainStep.number} in more detail: ${explainStep.description}`,
        };

      case 'pause':
        cookMode.pausedAt = new Date();
        cookMode.isActive = false;
        return { success: true, message: 'Cook mode paused' };

      case 'resume':
        cookMode.pausedAt = undefined;
        cookMode.isActive = true;
        return { success: true, message: 'Cook mode resumed' };

      case 'timer':
        if (command.timerDuration) {
          const timerId = `cook_timer_${Date.now()}`;
          const timer = {
            id: timerId,
            name: command.timerName || `Timer for step ${cookMode.currentStepIndex + 1}`,
            durationMs: command.timerDuration * 1000,
            startTime: new Date(),
            stepNumber: cookMode.currentStepIndex + 1,
          };
          
          session.activeTimers.set(timerId, timer);
          
          setTimeout(() => {
            const currentSession = realtimeVoiceService.getSession(sessionId);
            if (currentSession) {
              currentSession.activeTimers.delete(timerId);
            }
          }, timer.durationMs);
          
          return { success: true, message: `Timer set for ${command.timerDuration} seconds`, timerCreated: true };
        }
        return { success: false, message: 'Timer duration required' };

      case 'skip':
        if (cookMode.currentStepIndex < cookMode.recipe.steps.length - 1) {
          cookMode.currentStepIndex++;
          realtimeVoiceService.setCurrentStep(sessionId, cookMode.currentStepIndex);
          return { success: true, message: 'Step skipped' };
        }
        return { success: false, message: 'Cannot skip last step' };

      case 'back':
        if (cookMode.currentStepIndex > 0) {
          cookMode.currentStepIndex--;
          realtimeVoiceService.setCurrentStep(sessionId, cookMode.currentStepIndex);
          return { success: true, message: 'Moved to previous step' };
        }
        return { success: false, message: 'Already at first step' };

      default:
        return { success: false, message: 'Unknown command' };
    }
  },

  /**
   * Read current step aloud (if voice enabled)
   */
  readStepAloud: async (
    sessionId: string,
    userTier: UserTier
  ): Promise<{ success: boolean; audio?: string; message?: string }> => {
    const cookMode = activeCookModes.get(sessionId);
    if (!cookMode) {
      return { success: false, message: 'Cook mode not active' };
    }

    if (!cookMode.voiceEnabled) {
      return { success: false, message: 'Voice not enabled in cook mode' };
    }

    // Premium only for TTS
    if (userTier !== 'premium') {
      return { success: false, message: 'Voice mode requires Premium' };
    }

    const step = cookMode.recipe.steps[cookMode.currentStepIndex];
    const stepText = `Step ${step.number}: ${step.description}`;

    try {
      const ttsResult = await voiceService.textToSpeech(stepText, {
        userTier,
        voice: 'alloy',
        emotion: 'calm', // Calm tone for cooking instructions
        speed: 1.0,
      });

      realtimeVoiceService.setSpeaking(sessionId, true);
      
      return {
        success: true,
        audio: ttsResult.audio,
        message: stepText,
      };
    } catch (error: any) {
      return { success: false, message: error.message || 'Failed to generate speech' };
    }
  },

  /**
   * Get current step text
   */
  getCurrentStep: (sessionId: string): { stepNumber: number; description: string } | null => {
    const cookMode = activeCookModes.get(sessionId);
    if (!cookMode || !cookMode.isActive) {
      return null;
    }

    const step = cookMode.recipe.steps[cookMode.currentStepIndex];
    return {
      stepNumber: step.number,
      description: step.description,
    };
  },

  /**
   * Complete a step
   */
  completeStep: (sessionId: string): boolean => {
    const cookMode = activeCookModes.get(sessionId);
    if (!cookMode) return false;

    if (!cookMode.completedSteps.includes(cookMode.currentStepIndex)) {
      cookMode.completedSteps.push(cookMode.currentStepIndex);
    }

    return true;
  },

  /**
   * End cook mode
   */
  endCookMode: (sessionId: string): void => {
    const cookMode = activeCookModes.get(sessionId);
    if (cookMode) {
      cookMode.isActive = false;
      activeCookModes.delete(sessionId);
      console.log(`[CookMode] Ended for session: ${sessionId}`);
    }
  },
};

