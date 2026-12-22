/**
 * Store Hydration Utility
 * Ensures stores are hydrated from persistence immediately on app start
 */

import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useRecipeStore } from '@/store/useRecipeStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useUserStore } from '@/store/useUserStore';
import { checkAndClearSignedOutDataOnStartup } from './clearSignedOutData';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

let hydrationComplete = false;
let hydrationPromise: Promise<void> | null = null;

/**
 * Clear corrupted auth data that contains blob references
 * This fixes "Unable to resolve data for blob" errors on iOS
 */
async function clearCorruptedAuthData(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      // On web, check localStorage
      if (typeof window !== 'undefined' && window.localStorage) {
        const keys = Object.keys(window.localStorage);
        for (const key of keys) {
          if (key.includes('supabase') || key.includes('sb-') || key.includes('auth')) {
            try {
              const value = window.localStorage.getItem(key);
              if (value && value.includes('blob:')) {
                console.warn(`[Hydration] Clearing corrupted auth data in key: ${key}`);
                window.localStorage.removeItem(key);
              }
            } catch {
              // Ignore individual key errors
            }
          }
        }
      }
    } else {
      // On native, check AsyncStorage
      const allKeys = await AsyncStorage.getAllKeys();
      const authKeys = allKeys.filter(k => 
        k.includes('supabase') || 
        k.includes('sb-') || 
        k.includes('auth')
      );
      
      for (const key of authKeys) {
        try {
          const value = await AsyncStorage.getItem(key);
          if (value && value.includes('blob:')) {
            console.warn(`[Hydration] Clearing corrupted auth data in key: ${key}`);
            await AsyncStorage.removeItem(key);
          }
        } catch (error: any) {
          // If we get a blob error while reading, clear the key
          const errorMessage = error?.message || error?.toString() || '';
          if (errorMessage.includes('Unable to resolve data for blob')) {
            console.warn(`[Hydration] Blob error reading key ${key}, removing...`);
            try {
              await AsyncStorage.removeItem(key);
            } catch {
              // Ignore removal errors
            }
          }
        }
      }
    }
  } catch (error) {
    console.warn('[Hydration] Error checking for corrupted auth data:', error);
    // Don't throw - this is a best-effort cleanup
  }
}

/**
 * Wait for one persisted store to finish reading AsyncStorage, giving up after
 * `timeoutMs` so a slow or unavailable disk cannot hold up the launch screen.
 */
async function awaitHydration(store: unknown, timeoutMs: number): Promise<void> {
  const storePersist = (store as any)?.persist;
  if (!storePersist?.hasHydrated || storePersist.hasHydrated()) return;

  await Promise.race([
    new Promise<void>((resolve) => {
      const unsub = storePersist.onFinishHydration(() => {
        unsub();
        resolve();
      });
    }),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

/**
 * Hydrate all stores from persistence
 * This ensures data is available immediately on app start
 */
export async function hydrateStores(): Promise<void> {
  // Return existing promise if hydration is in progress
  if (hydrationPromise) {
    return hydrationPromise;
  }
  
  // Return immediately if already complete
  if (hydrationComplete) {
    return Promise.resolve();
  }
  
  hydrationPromise = (async () => {
    try {
      // Clear corrupted blob data first (best-effort, timeout-guarded)
      await Promise.race([
        clearCorruptedAuthData(),
        new Promise<void>(resolve => setTimeout(resolve, 500)),
      ]);

      // Trigger Zustand store hydration from persistence
      useAuthStore.getState();
      useInventoryStore.getState();
      useShoppingListStore.getState();
      useRecipeStore.getState();
      useLanguageStore.getState();
      useUserStore.getState();

      // Wait for auth store to finish rehydrating from AsyncStorage
      // so persisted session/user are available before route decisions.
      // The language store is awaited for the same reason: the first route
      // decision asks whether a language was ever chosen, and an unhydrated
      // store answers "no" and sends a returning user to the language screen.
      // The user store holds the appearance choice: the first screen has to be
      // drawn in the saved theme, not the default one and then the saved one.
      await Promise.all([
        awaitHydration(useAuthStore, 2000),
        awaitHydration(useLanguageStore, 2000),
        awaitHydration(useUserStore, 2000),
      ]);

      // Only clear signed-out data AFTER auth store is rehydrated so we can
      // accurately check whether there is a real session.
      await Promise.race([
        checkAndClearSignedOutDataOnStartup(),
        new Promise<void>(resolve => setTimeout(resolve, 500)),
      ]);

      hydrationComplete = true;
      console.log('✅ Stores hydrated successfully');
    } catch (error) {
      console.log('Store hydration error:', error);
    } finally {
      hydrationPromise = null;
    }
  })();
  
  return hydrationPromise;
}

/**
 * Check if stores are hydrated
 */
export function areStoresHydrated(): boolean {
  return hydrationComplete;
}

/**
 * Reset hydration status (useful for logout/login)
 */
export function resetHydrationStatus(): void {
  hydrationComplete = false;
  hydrationPromise = null;
}

