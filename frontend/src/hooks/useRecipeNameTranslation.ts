import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/services/supabase';
import { useLanguageStore } from '@/store/useLanguageStore';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

const LANG_CODE_MAP: Record<string, string> = { ua: 'uk' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LANG_NAMES: Record<string, string> = {
  de: 'German', en: 'English', es: 'Spanish', fr: 'French', it: 'Italian',
  lt: 'Lithuanian', pl: 'Polish', ro: 'Romanian', ru: 'Russian', uk: 'Ukrainian',
  nl: 'Dutch', sv: 'Swedish', da: 'Danish', fi: 'Finnish', pt: 'Portuguese',
};

function mapLangCode(code: string): string {
  return LANG_CODE_MAP[code] || code;
}

/**
 * Translate recipe names through the backend Gemini proxy.
 * The Gemini API key MUST NOT be shipped to the client; this used to call
 * generativelanguage.googleapis.com directly with EXPO_PUBLIC_GEMINI_API_KEY.
 */
async function translateNamesViaGemini(
  names: string[],
  targetLangCode: string,
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!LANG_NAMES[targetLangCode] || names.length === 0) return result;

  const token = useAuthStore.getState().session?.access_token;
  if (!token) return result;

  try {
    const response = await apiClient.post<{ translations: Record<string, string> }>(
      '/api/gemini/translate-recipe-names',
      { names, targetLanguage: targetLangCode },
      token,
      30_000,
    );

    if (!response.success || !response.data?.translations) return result;
    const parsed = response.data.translations;

    for (const name of names) {
      const tr = parsed[name];
      if (typeof tr === 'string' && tr) result.set(name, tr);
    }

    // Cache in DB (fire-and-forget). Keeps the same table; the backend
    // could also do this, but keeping the cache write client-side avoids
    // another backend round-trip and matches the previous behavior.
    if (result.size > 0) {
      const rows = Array.from(result.entries()).map(([original, translated]) => ({
        original_name: original,
        language_code: targetLangCode,
        translated_name: translated,
      }));
      supabase
        .from('recipe_name_translations')
        .upsert(rows, { onConflict: 'original_name,language_code', ignoreDuplicates: true })
        .then(() => {});
    }
  } catch {
    // silent
  }
  return result;
}

interface UseRecipeNameTranslationResult {
  getTranslatedRecipeName: (recipeId: string, fallbackName: string) => string;
}

/**
 * @param recipeIds - array of recipe IDs (UUID and non-UUID)
 * @param fallbackNames - optional map of non-UUID recipeId → stored recipe name,
 *   used to resolve translations for Holo-generated recipes
 */
export function useRecipeNameTranslation(
  recipeIds: string[],
  fallbackNames?: Map<string, string>,
): UseRecipeNameTranslationResult {
  const language = useLanguageStore((s) => s.language);
  const [translationMap, setTranslationMap] = useState<Map<string, string>>(new Map());
  const prevKeyRef = useRef('');

  useEffect(() => {
    const uuidIds = recipeIds.filter(id => id && UUID_RE.test(id));
    const allFallbackNames = fallbackNames
      ? [...new Set(Array.from(fallbackNames.values()).filter(Boolean))]
      : [];

    const key = `${language}:${[...uuidIds].sort().join(',')};${[...allFallbackNames].sort().join(',')}`;
    if ((uuidIds.length === 0 && allFallbackNames.length === 0) || key === prevKeyRef.current) return;
    prevKeyRef.current = key;

    const langCode = mapLangCode(language);

    (async () => {
      try {
        const map = new Map<string, string>();

        // 1) Translate UUID recipes by ID from recipes_core_translations
        if (uuidIds.length > 0) {
          const { data, error } = await supabase
            .from('recipes_core_translations')
            .select('recipe_id, title')
            .in('recipe_id', uuidIds)
            .eq('language_code', langCode);

          if (!error && data) {
            for (const row of data) {
              if (row.title) map.set(row.recipe_id, row.title);
            }
          }
        }

        // 2) Name-based translation for entries not resolved by ID:
        //    - Holo-generated recipes (non-UUID ids)
        //    - UUID recipes with no translation row for this language (so they
        //      don't stay in whatever language they were logged in)
        const nameBasedEntries = fallbackNames
          ? Array.from(fallbackNames.entries()).filter(
              ([id, name]) => !!name && (!UUID_RE.test(id) || !map.has(id)),
            )
          : [];
        const namesToTranslate = [...new Set(nameBasedEntries.map(([, name]) => name))];

        if (namesToTranslate.length > 0 && langCode !== 'en') {
          const nameToTranslated = new Map<string, string>();

          // 2a) Check cached translations
          const { data: cached } = await supabase
            .from('recipe_name_translations')
            .select('original_name, translated_name')
            .in('original_name', namesToTranslate)
            .eq('language_code', langCode);

          if (cached) {
            for (const row of cached) {
              if (row.translated_name) nameToTranslated.set(row.original_name, row.translated_name);
            }
          }

          // 2b) Try matching in recipes_core_translations by title
          const uncachedNames = namesToTranslate.filter(n => !nameToTranslated.has(n));
          if (uncachedNames.length > 0) {
            const { data: matchData } = await supabase
              .from('recipes_core_translations')
              .select('recipe_id, title, language_code')
              .in('title', uncachedNames);

            if (matchData && matchData.length > 0) {
              const matchedRecipeIds = [...new Set(matchData.map(r => r.recipe_id))];
              const { data: translated } = await supabase
                .from('recipes_core_translations')
                .select('recipe_id, title')
                .in('recipe_id', matchedRecipeIds)
                .eq('language_code', langCode);

              if (translated) {
                const ridToTitle = new Map<string, string>();
                for (const row of translated) {
                  if (row.title) ridToTitle.set(row.recipe_id, row.title);
                }
                for (const row of matchData) {
                  const tr = ridToTitle.get(row.recipe_id);
                  if (tr && row.title && !nameToTranslated.has(row.title)) {
                    nameToTranslated.set(row.title, tr);
                  }
                }
              }
            }

            // 2c) Use Gemini for any remaining untranslated names
            const stillMissing = uncachedNames.filter(n => !nameToTranslated.has(n));
            if (stillMissing.length > 0) {
              const geminiResults = await translateNamesViaGemini(stillMissing, langCode);
              for (const [name, tr] of geminiResults) {
                nameToTranslated.set(name, tr);
              }
            }
          }

          // Map translated names back to their recipe IDs
          for (const [id, name] of nameBasedEntries) {
            const tr = nameToTranslated.get(name);
            if (tr) map.set(id, tr);
          }
        }

        setTranslationMap(map);
      } catch {
        // silent fail — use fallback names
      }
    })();
  }, [recipeIds, fallbackNames, language]);

  const getTranslatedRecipeName = useCallback(
    (recipeId: string, fallbackName: string): string => {
      return translationMap.get(recipeId) || fallbackName;
    },
    [translationMap],
  );

  return { getTranslatedRecipeName };
}
