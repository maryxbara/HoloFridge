/**
 * Holo Live Activity native module (13 Oct).
 * Controls iOS Live Activities for cooking timers from JavaScript.
 * @module holo-live-activity
 */

import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

interface HoloLiveActivityModule extends NativeModule {
  /** Check if Live Activities are available (iOS 16.1+, device support, user enabled). */
  isAvailable(): boolean;

  /** Start a cooking timer Live Activity. Returns the activity ID or null on failure. */
  startCookingActivity(params: CookingActivityParams): Promise<string | null>;

  /** Update an existing activity's state (new step, time remaining, etc.). */
  updateCookingActivity(activityId: string, state: CookingStateParams): Promise<boolean>;

  /** End the activity (cooking complete or cancelled). */
  endCookingActivity(activityId: string, dismissalPolicy?: 'default' | 'immediate'): Promise<boolean>;

  /** Get all active cooking activities. */
  getActiveCookingActivities(): CookingActivityInfo[];
}

/** Parameters for starting a new cooking activity. */
export interface CookingActivityParams {
  /** Recipe ID for deep linking. */
  recipeId: string;
  /** Recipe title (e.g. "Chinese cabbage stir-fry"). */
  recipeTitle: string;
  /** Total steps in the recipe. */
  totalSteps: number;
  /** Current step number (1-indexed). */
  currentStep: number;
  /** Current step instruction (e.g. "Simmer the stew"). */
  step: string;
  /** Seconds remaining in this step; null when paused or complete. */
  secondsRemaining?: number | null;
  /** When this step ends (ISO8601 string). */
  endsAt?: string | null;
  /** Whether the timer is paused. */
  paused?: boolean;
}

/** Parameters for updating an activity's state. */
export interface CookingStateParams {
  /** Current step instruction. */
  step: string;
  /** Seconds remaining in this step. */
  secondsRemaining?: number | null;
  /** When this step ends (ISO8601 string). */
  endsAt?: string | null;
  /** Whether the timer is paused. */
  paused?: boolean;
}

/** Info about an active cooking activity. */
export interface CookingActivityInfo {
  id: string;
  recipeId: string;
  recipeTitle: string;
  currentStep: number;
  totalSteps: number;
  step: string;
  secondsRemaining?: number | null;
  paused: boolean;
}

// Optional: Expo Go and builds without the widget extension have no such module,
// and a throw while this file loads is reported as a fatal error in dev.
const HoloLiveActivity = requireOptionalNativeModule<HoloLiveActivityModule>('HoloLiveActivity');

export default HoloLiveActivity;

// Re-export functions for convenience
export const isLiveActivityAvailable = (): boolean => HoloLiveActivity?.isAvailable() ?? false;
export const startCookingActivity = async (params: CookingActivityParams): Promise<string | null> => (HoloLiveActivity ? HoloLiveActivity.startCookingActivity(params) : null);
export const updateCookingActivity = async (activityId: string, state: CookingStateParams): Promise<boolean> => (HoloLiveActivity ? HoloLiveActivity.updateCookingActivity(activityId, state) : false);
export const endCookingActivity = async (activityId: string, dismissalPolicy?: 'default' | 'immediate'): Promise<boolean> => (HoloLiveActivity ? HoloLiveActivity.endCookingActivity(activityId, dismissalPolicy) : false);
export const getActiveCookingActivities = (): CookingActivityInfo[] => HoloLiveActivity?.getActiveCookingActivities() ?? [];
