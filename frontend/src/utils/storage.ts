/**
 * Platform-agnostic storage utility
 * Provides web-compatible storage for Zustand and other libraries
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Web-compatible storage adapter
const createWebStorage = () => {
  return {
    getItem: (name: string): Promise<string | null> => {
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          return Promise.resolve(window.localStorage.getItem(name));
        } catch (error) {
          console.warn('localStorage.getItem error:', error);
          return Promise.resolve(null);
        }
      }
      return Promise.resolve(null);
    },
    setItem: (name: string, value: string): Promise<void> => {
      if (value == null || value === 'undefined') return Promise.resolve();
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(name, value);
        } catch (error) {
          console.warn('localStorage.setItem error:', error);
        }
      }
      return Promise.resolve();
    },
    removeItem: (name: string): Promise<void> => {
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.removeItem(name);
        } catch (error) {
          console.warn('localStorage.removeItem error:', error);
        }
      }
      return Promise.resolve();
    },
  };
};

// Create a function that returns Zustand-compatible storage
// This prevents "Cannot read property 'create' of undefined" errors
// by deferring storage access until it's actually needed
export const createZustandStorage = () => {
  /**
   * Last value successfully written for each key.
   *
   * `persist` rewrites its whole slice on any store change, so most writes carry
   * bytes that are already on disk — measured at 49 of 50 for the inventory
   * store. Every one of those still crosses to native, and AsyncStorage runs one
   * queue for the whole app, so redundant writes delay every other store's
   * writes behind them. Re-writing identical bytes has no observable effect, so
   * the cheapest correct thing is not to.
   *
   * Only recorded after the write resolves: a failed write must not be
   * remembered as present.
   */
  const lastWritten = new Map<string, string>();

  return {
    getItem: async (name: string) => {
      try {
        if (Platform.OS === 'web') {
          if (typeof window !== 'undefined' && window.localStorage) {
            const value = window.localStorage.getItem(name);
            if (value != null && value !== 'undefined') {
              try {
                return JSON.parse(value);
              } catch {
                // Non-JSON value (e.g. bare language code from an older version) — clear silently
                try {
                  window.localStorage.removeItem(name);
                } catch {
                  // Ignore clear errors
                }
                return null;
              }
            }
            return null;
          }
          return null;
        }
        
        if (AsyncStorage && AsyncStorage.getItem) {
          const value = await AsyncStorage.getItem(name);
          if (value != null && value !== 'undefined') {
            try {
              // What hydration just read is what is on disk, so a first write of
              // the same bytes is already redundant.
              lastWritten.set(name, value);
              return JSON.parse(value);
            } catch {
              // Non-JSON value (e.g. bare language code from an older version) — clear silently
              try {
                await AsyncStorage.removeItem(name);
              } catch {
                // Ignore clear errors
              }
              return null;
            }
          }
          return null;
        }
        
        return null;
      } catch (error) {
        console.error('Storage getItem error:', error);
        // Try to clear corrupted data on any error
        try {
          if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem(name);
          } else if (AsyncStorage && AsyncStorage.removeItem) {
            await AsyncStorage.removeItem(name);
          }
        } catch (clearError) {
          // Ignore clear errors
        }
        return null;
      }
    },
    
    setItem: async (name: string, value: any) => {
      try {
        if (value === undefined) return;
        const stringValue = JSON.stringify(value);
        if (stringValue === undefined) return;

        if (lastWritten.get(name) === stringValue) return;

        if (Platform.OS === 'web') {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(name, stringValue);
            lastWritten.set(name, stringValue);
          }
          return;
        }
        
        if (AsyncStorage && AsyncStorage.setItem) {
          await AsyncStorage.setItem(name, stringValue);
          lastWritten.set(name, stringValue);
        }
      } catch (error) {
        console.error('Storage setItem error:', error);
      }
    },
    
    removeItem: async (name: string) => {
      try {
        if (Platform.OS === 'web') {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem(name);
          }
          return;
        }
        
        if (AsyncStorage && AsyncStorage.removeItem) {
          await AsyncStorage.removeItem(name);
        }
      } catch (error) {
        console.error('Storage removeItem error:', error);
      } finally {
        // Forgotten either way, so a later write of the same value is never
        // skipped on the strength of a record for a key that is now gone.
        lastWritten.delete(name);
      }
    },
  };
};

// Export a singleton instance
export const zustandStorage = createZustandStorage();

/**
 * Parse language from storage value. Handles both Zustand persist blob and plain language code.
 * Returns null for missing, "undefined" string, or invalid data.
 */
export function parseLanguageFromStorageRaw(
  raw: string | null,
  supported: readonly string[]
): string | null {
  if (raw == null || raw === 'undefined') return null;
  try {
    const parsed = JSON.parse(raw);
    const lang = parsed?.state?.language;
    if (typeof lang === 'string' && supported.includes(lang)) return lang;
  } catch {
    // not JSON, try as plain language code
  }
  if (supported.includes(raw)) return raw;
  return null;
}

/**
 * Stands in for "chosen, but before we started recording when". Any real
 * timestamp is larger, and the only thing the value is ever asked is whether
 * it is null.
 */
export const LEGACY_CHOICE_TIMESTAMP = 1;

/**
 * Storage for the language store, which has to cope with one extra shape.
 *
 * Older builds wrote the chosen language to this same key as a bare code
 * ("fr") from the language-selection screen, clobbering the persist blob. The
 * generic adapter treats that as corruption and deletes it, which silently
 * threw the choice away and sent the user back to the language screen. Here a
 * bare code is read as what it always meant — a language the user picked — so
 * an install upgrading from one of those builds keeps its choice.
 */
export const createLanguageStorage = (supported: readonly string[]) => ({
  getItem: async (name: string) => {
    let raw: string | null = null;
    try {
      raw = await getStorage().getItem(name);
    } catch {
      return null;
    }
    if (raw == null || raw === 'undefined') return null;

    try {
      return JSON.parse(raw);
    } catch {
      // Not JSON. A bare supported code is the legacy write, so honour it
      // instead of discarding it; anything else really is corrupt.
      const legacy = parseLanguageFromStorageRaw(raw, supported);
      if (legacy) {
        return { state: { language: legacy, languageChosenAt: LEGACY_CHOICE_TIMESTAMP }, version: 0 };
      }
      try {
        await getStorage().removeItem(name);
      } catch {
        // Ignore clear errors
      }
      return null;
    }
  },
  setItem: zustandStorage.setItem,
  removeItem: zustandStorage.removeItem,
});

// Get platform-appropriate storage (legacy function, kept for compatibility)
export const getStorage = () => {
  try {
    if (Platform.OS === 'web') {
      return createWebStorage();
    }
    if (!AsyncStorage) {
      console.warn('AsyncStorage not available, using fallback');
      return createWebStorage();
    }
    return AsyncStorage;
  } catch (error) {
    console.error('Error getting storage:', error);
    return createWebStorage();
  }
};

