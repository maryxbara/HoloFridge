/**
 * Clear signed-out data
 * When the app starts with nobody signed in, drop what the stores kept on the
 * phone so nothing from the last account is shown before the next sign-in.
 */

import { zustandStorage } from './storage';
import { supabase } from '@/services/supabase';

/**
 * Clear the stores' saved data.
 * Called on app startup when no account is signed in.
 */
export async function clearSignedOutData(): Promise<void> {
  try {
    // The stores will be reset when they rehydrate with empty data
    // Note: We don't clear @holo_fridge:auth because Supabase handles session persistence
    const storeKeys = [
      '@holo_fridge:inventory',
      '@holo_fridge:shopping_lists',
      'chat-storage',
      '@holo_fridge:user',
      'meal-plan-storage',
    ];

    await Promise.all(
      storeKeys.map(async (key) => {
        try {
          await zustandStorage.removeItem(key);
        } catch (error) {
          console.warn(`Error clearing ${key}:`, error);
        }
      })
    );

    console.log('✅ Signed-out data cleared from storage');
  } catch (error) {
    console.error('Error clearing signed-out data:', error);
  }
}

/**
 * Check and clear signed-out data on app startup
 * Should be called early in app initialization, before stores hydrate
 */
export async function checkAndClearSignedOutDataOnStartup(): Promise<void> {
  try {
    // Check Zustand auth store first (already rehydrated at this point)
    const { useAuthStore } = await import('@/store/useAuthStore');
    const authState = useAuthStore.getState();

    // If the rehydrated store has a user/session, the user is authenticated — skip clearing
    if (authState.session?.access_token || authState.user) {
      return;
    }

    // Double-check with Supabase's own persisted session
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      return;
    }

    // No session found in either store — safe to clear
    await clearSignedOutData();
  } catch (error) {
    console.warn('Error checking signed-out data on startup:', error);
    // On error, do NOT clear data — it is safer to keep stale data
    // than to accidentally wipe an authenticated user's persisted state.
  }
}
