/**
 * Language and Units Resolver for Scan System
 * 
 * Language resolution priority:
 * 1. User settings from Supabase DB (source of truth)
 * 2. X-App-Lang header (optional override)
 * 3. Default to 'en'
 * 
 * Units resolution priority:
 * 1. User settings from Supabase DB (source of truth)
 * 2. Request body/query (for unauthenticated users)
 * 3. Default to 'metric'
 */

import { supabase } from '../config/supabase.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';

export type UnitSystem = 'metric' | 'imperial';

/**
 * Resolve user's language preference
 * 
 * @param req - Express request with optional user auth
 * @returns Language code (e.g., 'en', 'uk', 'de')
 */
export async function resolveLanguage(req: AuthRequest): Promise<string> {
  // 1. Try to get from user_settings in DB (source of truth)
  const userId = req.user?.id;
  
  if (userId) {
    try {
      const { data, error } = await supabase
        .from('user_settings')
        .select('language')
        .eq('user_id', userId)
        .maybeSingle();
      
      if (!error && data?.language) {
        return String(data.language);
      }
    } catch (err) {
      console.warn('[scanLang] Failed to fetch user language from DB:', err);
    }
  }

  // 2. Explicit language passed by client (for unauthenticated users or when DB missing)
  // Source of truth is still user_settings.language when available.
  const queryLang = (req.query as any)?.lang;
  if (queryLang && typeof queryLang === 'string') {
    return queryLang;
  }
  const bodyLang =
    (req.body as any)?.language ||
    (req.body as any)?.lang ||
    (req.body as any)?.preferences?.language ||
    (req.body as any)?.preferences?.lang;
  if (bodyLang && typeof bodyLang === 'string') {
    return bodyLang;
  }
  
  // 3. Check X-App-Lang header (optional override)
  const headerLang = req.headers['x-app-lang'];
  if (headerLang && typeof headerLang === 'string') {
    return headerLang;
  }
  
  // 4. Default to English
  return 'en';
}

/**
 * Resolve user's units preference (metric or imperial)
 * 
 * @param req - Express request with optional user auth
 * @returns Unit system ('metric' or 'imperial')
 */
export async function resolveUnits(req: AuthRequest): Promise<UnitSystem> {
  // 1. Try to get from user_settings in DB (source of truth)
  const userId = req.user?.id;
  
  if (userId) {
    try {
      const { data, error } = await supabase
        .from('user_settings')
        .select('units')
        .eq('user_id', userId)
        .maybeSingle();
      
      if (!error && data?.units) {
        const units = String(data.units).toLowerCase();
        if (units === 'imperial' || units === 'metric') {
          return units;
        }
      }
    } catch (err) {
      console.warn('[scanLang] Failed to fetch user units from DB:', err);
    }
  }

  // 2. Explicit units passed by client (for unauthenticated users or when DB missing)
  const queryUnits = (req.query as any)?.units;
  if (queryUnits && typeof queryUnits === 'string') {
    const units = queryUnits.toLowerCase();
    if (units === 'imperial' || units === 'metric') {
      return units;
    }
  }
  
  const bodyUnits =
    (req.body as any)?.units ||
    (req.body as any)?.preferences?.units;
  if (bodyUnits && typeof bodyUnits === 'string') {
    const units = bodyUnits.toLowerCase();
    if (units === 'imperial' || units === 'metric') {
      return units;
    }
  }
  
  // 3. Check X-App-Units header (optional override)
  const headerUnits = req.headers['x-app-units'];
  if (headerUnits && typeof headerUnits === 'string') {
    const units = headerUnits.toLowerCase();
    if (units === 'imperial' || units === 'metric') {
      return units;
    }
  }
  
  // 4. Default to metric
  return 'metric';
}

/**
 * Supported languages for localization
 * Matches Language Selection Page options
 */
export const SUPPORTED_LANGUAGES = [
  'en', // English (UK + USA)
  'uk', // Ukrainian
  'de', // German
  'fr', // French
  'es', // Spanish
  'it', // Italian
  'pl', // Polish
  'ro', // Romanian
  'lt', // Lithuanian
  'ru', // Russian
  'nl', // Dutch
  'pt', // Portuguese
  'ja', // Japanese
  'zh', // Chinese
  'ko', // Korean
] as const;

export type SupportedLanguage = typeof SUPPORTED_LANGUAGES[number];

/**
 * Check if a language is supported
 */
export function isSupportedLanguage(lang: string): lang is SupportedLanguage {
  return SUPPORTED_LANGUAGES.includes(lang as SupportedLanguage);
}

/**
 * Get language name for display
 */
export function getLanguageName(code: string): string {
  const names: Record<string, string> = {
    'en': 'English',
    'uk': 'Українська',
    'de': 'Deutsch',
    'fr': 'Français',
    'es': 'Español',
    'it': 'Italiano',
    'pl': 'Polski',
    'ro': 'Română',
    'lt': 'Lietuvių',
    'ru': 'Русский',
    'nl': 'Nederlands',
    'pt': 'Português',
    'ja': '日本語',
    'zh': '中文',
    'ko': '한국어',
  };
  return names[code] || code;
}

/**
 * Language to country code mapping for catalog packs
 */
export const LANGUAGE_TO_COUNTRY_CODES: Record<string, string[]> = {
  'en': ['GB', 'US'], // UK + USA
  'uk': ['UA'],
  'de': ['DE'],
  'fr': ['FR'],
  'es': ['ES'],
  'it': ['IT'],
  'pl': ['PL'],
  'ro': ['RO'],
  'lt': ['LT'],
  'ru': ['RU'],
};

/**
 * Get country codes for a language
 */
export function getCountryCodesForLanguage(lang: string): string[] {
  return LANGUAGE_TO_COUNTRY_CODES[lang] || [];
}

