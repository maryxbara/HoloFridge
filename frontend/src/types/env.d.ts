/**
 * Environment variable types
 */

declare module '@env' {
  export const EXPO_PUBLIC_SUPABASE_URL: string;
  export const EXPO_PUBLIC_SUPABASE_ANON_KEY: string;
  export const EXPO_PUBLIC_API_URL: string;
  export const EXPO_PUBLIC_SENTRY_DSN: string | undefined;
  // EXPO_PUBLIC_GEMINI_API_KEY removed — all Gemini calls now go through the
  // backend proxy at /api/gemini/*. See backend/src/routes/geminiProxyRoutes.ts.
}

