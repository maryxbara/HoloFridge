/**
 * Chat Session Lifecycle
 *
 * The open conversation belongs to the app, not to the chat screen: moving
 * between tabs, opening a recipe or reading history all leave it untouched.
 * What ends it is time spent away from the app, measured from the moment it
 * goes to the background and applied when it comes back.
 */

import { AppState, AppStateStatus } from 'react-native';
import { useChatStore } from '@/store/useChatStore';

/**
 * Watch foreground/background transitions for the rest of the app's life.
 * Returns the unsubscribe function.
 */
export function startChatSessionLifecycle(): () => void {
  let previousState: AppStateStatus = AppState.currentState;

  const handleChange = (nextState: AppStateStatus) => {
    const wasActive = previousState === 'active';
    previousState = nextState;

    try {
      // iOS reports `inactive` for a pulled-down notification shade, an
      // incoming call banner or a peek at the app switcher. None of those is
      // leaving the app, so only a real background starts the clock.
      if (nextState === 'background') {
        useChatStore.getState().markBackgrounded();
      } else if (nextState === 'active' && !wasActive) {
        useChatStore.getState().resumeFromBackground();
      }
    } catch (error) {
      // Missing a boundary costs one stale session; throwing here would cost
      // the user their chat, so the conversation is left exactly as it is.
      console.warn('[ChatSession] Could not apply lifecycle transition:', error);
    }
  };

  const subscription = AppState.addEventListener('change', handleChange);
  return () => subscription.remove();
}
