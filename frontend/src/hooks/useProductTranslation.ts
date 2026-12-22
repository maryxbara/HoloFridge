/**
 * useProductTranslation Hook
 * Provides translation functionality for product names.
 *
 * Detection / canonical-key resolution is delegated to the auto-built
 * ProductDetectionEngine in `@/utils/productDetection`.
 */

import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import {
  getCanonicalProductKey,
  getProductNameToKeyMap,
  isSameProduct as engineIsSameProduct,
} from '@/utils/productDetection';
import { PRODUCT_KEYWORD_ALIASES } from '@/data/productKeywordAliases';
import { translateProductName } from '@/utils/productNameTranslation';
import { useProductNameCache } from '@/utils/productNameCache';

interface UseProductTranslationResult {
  getTranslatedName: (name: string) => string;
  isLoading: boolean;
}

/**
 * @deprecated Use `getCanonicalProductKey` from `@/utils/productDetection` instead.
 * Kept only for backward-compat; re-exported from the shared aliases module.
 */
export const PRODUCT_TYPE_KEYWORDS: Record<string, string> = PRODUCT_KEYWORD_ALIASES;

/**
 * Reverse lookup: maps translated product values (lowercased) back to their English keys.
 * Delegates to the auto-built ProductDetectionEngine which covers all locales + catalog synonyms.
 */
export function getReverseProductMap(): Map<string, string> {
  return getProductNameToKeyMap();
}

/**
 * Hook for translating product names
 * 
 * @param productNames - Array of product names (not used directly, kept for API compatibility)
 * @returns Object with getTranslatedName function and loading state
 * 
 * @example
 * const { getTranslatedName } = useProductTranslation(['Apple', 'Milk']);
 * const translatedName = getTranslatedName('Apple'); // Returns translated name
 */
export function useProductTranslation(productNames: string[]): UseProductTranslationResult {
  const { t, i18n } = useTranslation();
  const namesVersion = useProductNameCache((s) => s.version);

  // Resolution lives in the non-hook helper so chat parsing, which runs outside
  // React, resolves names exactly the same way.
  const getTranslatedName = useCallback(
    (name: string): string => translateProductName(name),
    [t, i18n.language, namesVersion]
  );

  return {
    getTranslatedName,
    isLoading: false,
  };
}

/**
 * Get canonical key for a product name.
 * Delegates to ProductDetectionEngine which auto-builds maps from all locale files
 * and the product catalog (phrase matching, word-level, prefix/stem).
 */
export function getCanonicalKey(name: string): string | null {
  return getCanonicalProductKey(name);
}

/**
 * Check if two product names match across languages.
 * Delegates to ProductDetectionEngine.
 */
export function matchesAcrossLanguages(name1: string, name2: string): boolean {
  return engineIsSameProduct(name1, name2);
}
