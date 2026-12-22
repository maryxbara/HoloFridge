/**
 * Supabase Client Configuration
 * Frontend client with RLS support
 */

import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';

const missingVars: string[] = [];
if (!supabaseUrl) missingVars.push('EXPO_PUBLIC_SUPABASE_URL');
if (!supabaseAnonKey) missingVars.push('EXPO_PUBLIC_SUPABASE_ANON_KEY');

/** Whether this build carries real Supabase credentials. */
export const isSupabaseConfigured = missingVars.length === 0;

export const supabaseConfigError = isSupabaseConfigured
  ? null
  : `Supabase configuration is missing or invalid. Missing: ${missingVars.join(', ')}`;

if (!isSupabaseConfigured) {
  // Deliberately does not throw. This module is evaluated during the first
  // require of the store graph, and a module-eval throw makes Metro's guarded
  // require hand `undefined` to every consumer of this file, so the app dies on
  // launch before any screen can render (TestFlight build 87). Failing at the
  // point of use instead keeps the UI reachable and the error visible.
  console.error(`❌ ${supabaseConfigError}`);
  console.error('📝 Set both in EAS (eas env:set --environment production) or frontend/.env');
  console.error('💡 Get your keys from: Supabase Dashboard > Project Settings > API');
}

// Reserved TLD (RFC 2606), so it never resolves: an unconfigured build fails on
// the request rather than at import time.
const UNCONFIGURED_URL = 'https://supabase-not-configured.invalid';

// Web-compatible storage adapter with error handling
const getStorage = () => {
  if (Platform.OS === 'web') {
    // Use localStorage on web
    return {
      getItem: (key: string): Promise<string | null> => {
        if (typeof window !== 'undefined' && window.localStorage) {
          try {
            const value = window.localStorage.getItem(key);
            // Validate that the value is valid JSON if it exists
            if (value) {
              try {
                JSON.parse(value);
              } catch (parseError) {
                // Corrupted data detected, clear it
                console.warn(`Corrupted data in storage key "${key}", clearing...`, parseError);
                window.localStorage.removeItem(key);
                return Promise.resolve(null);
              }
            }
            return Promise.resolve(value);
          } catch (error) {
            console.warn('localStorage.getItem error:', error);
            // Clear potentially corrupted data
            try {
              if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.removeItem(key);
              }
            } catch (clearError) {
              // Ignore clear errors
            }
            return Promise.resolve(null);
          }
        }
        return Promise.resolve(null);
      },
      setItem: (key: string, value: string): Promise<void> => {
        if (typeof window !== 'undefined' && window.localStorage) {
          try {
            // Validate JSON before storing
            if (value) {
              JSON.parse(value);
            }
            window.localStorage.setItem(key, value);
          } catch (error) {
            console.warn('localStorage.setItem error:', error);
            // Clear corrupted data
            try {
              window.localStorage.removeItem(key);
            } catch (clearError) {
              // Ignore clear errors
            }
          }
        }
        return Promise.resolve();
      },
      removeItem: (key: string): Promise<void> => {
        if (typeof window !== 'undefined' && window.localStorage) {
          try {
            window.localStorage.removeItem(key);
          } catch (error) {
            console.warn('localStorage.removeItem error:', error);
          }
        }
        return Promise.resolve();
      },
    };
  }
  // Use AsyncStorage on native platforms
  return {
    getItem: async (key: string): Promise<string | null> => {
      try {
        return await AsyncStorage.getItem(key);
      } catch (error) {
        console.warn(`AsyncStorage.getItem error for "${key}":`, error);
        return null;
      }
    },
    setItem: async (key: string, value: string): Promise<void> => {
      try {
        await AsyncStorage.setItem(key, value);
      } catch (error) {
        console.warn(`AsyncStorage.setItem error for "${key}":`, error);
      }
    },
    removeItem: async (key: string): Promise<void> => {
      try {
        await AsyncStorage.removeItem(key);
      } catch (error) {
        console.warn(`AsyncStorage.removeItem error for "${key}":`, error);
      }
    },
  };
};

/** A Supabase request that has not answered by then fails, so no spinner waits on it forever. */
export const SUPABASE_TIMEOUT_MS = 15_000;
/** Photo uploads on a slow connection legitimately take longer than a read. */
export const SUPABASE_UPLOAD_TIMEOUT_MS = 60_000;

/**
 * `fetch` with a deadline, for every request the client makes (auth, tables,
 * RPC, Storage). The request is aborted, not just abandoned, and the client
 * turns that into an ordinary `{ error }`, which callers already show. A signal
 * the caller passed still aborts the request.
 */
export const fetchWithTimeout: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
  const upload = url.includes('/storage/v1/object/') && method !== 'GET' && method !== 'HEAD';

  const controller = new AbortController();
  const outer = init?.signal;
  const forward = () => controller.abort();
  if (outer?.aborted) controller.abort();
  else outer?.addEventListener('abort', forward);
  const timer = setTimeout(forward, upload ? SUPABASE_UPLOAD_TIMEOUT_MS : SUPABASE_TIMEOUT_MS);

  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    clearTimeout(timer);
    outer?.removeEventListener('abort', forward);
  });
};

// Create Supabase client with validated credentials
export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : UNCONFIGURED_URL,
  isSupabaseConfigured ? supabaseAnonKey : 'unconfigured',
  {
    auth: {
      storage: getStorage() as any,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      // Android-only: use the PKCE flow so Supabase returns the auth code as a
      // query param (`?code=...`) instead of a URL fragment (`#access_token=...`).
      // Android custom-scheme deep links drop the fragment, which broke Google
      // sign-in on Android. iOS/web keep the existing implicit flow.
      flowType: Platform.OS === 'android' ? 'pkce' : 'implicit',
    },
    global: { fetch: fetchWithTimeout },
  }
);

// Note: Auth state sync is handled by LoginScreen's explicit setSession/setUser calls
// and by useAuthStore's onRehydrateStorage which restores sessions on cold start.
// We intentionally do NOT add onAuthStateChange here to avoid circular imports
// (useAuthStore imports supabase), which causes hard crashes during OAuth flows.


