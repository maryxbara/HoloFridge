/**
 * Server answers for stored product names the app's dictionary cannot place.
 *
 * A family member's fridge and shopping rows keep the name they typed, in their
 * language ("Молоко Галичина 2,5%"); the dictionary only knows ~660 products,
 * so those rows showed in a second language next to the reader's own. The
 * server localizes such names (POST /api/products/localize-names) and the
 * answers live here, per UI language, so every screen that resolves a name
 * through `translateProductName` shows the same one.
 *
 * No storage import: the translator loads this module everywhere, tests
 * included. `services/productNamesApi.ts` saves and restores it.
 *
 * `version` moves on every change; translators list it as a dependency so rows
 * re-render once an answer arrives.
 */

import { create } from 'zustand';
import i18n from '@/i18n';

/** Per language; the oldest answers go first past this. */
export const PRODUCT_NAME_CACHE_LIMIT = 1500;

export type CachedNames = Record<string, Record<string, string>>;

interface ProductNameCacheState {
  /** language → stored name → name in that language */
  names: CachedNames;
  version: number;
  merge: (language: string, names: Record<string, string>) => void;
  reset: () => void;
}

function capped(byName: Record<string, string>): Record<string, string> {
  const entries = Object.entries(byName);
  return entries.length <= PRODUCT_NAME_CACHE_LIMIT ? byName : Object.fromEntries(entries.slice(entries.length - PRODUCT_NAME_CACHE_LIMIT));
}

export const useProductNameCache = create<ProductNameCacheState>()((set) => ({
  names: {},
  version: 0,
  merge: (language, incoming) =>
    set((state) => {
      const fresh = Object.entries(incoming).filter(
        ([from, to]) => typeof from === 'string' && typeof to === 'string' && from && to && state.names[language]?.[from] !== to,
      );
      if (fresh.length === 0) return state;
      const byName = capped({ ...state.names[language], ...Object.fromEntries(fresh) });
      return { names: { ...state.names, [language]: byName }, version: state.version + 1 };
    }),
  reset: () => set((state) => ({ names: {}, version: state.version + 1 })),
}));

/** Saved answers under the ones this session already has. */
export function restoreProductNames(saved: CachedNames): void {
  useProductNameCache.setState((state) => {
    const names: CachedNames = {};
    for (const language of new Set([...Object.keys(saved), ...Object.keys(state.names)])) {
      names[language] = capped({ ...saved[language], ...state.names[language] });
    }
    return { names, version: state.version + 1 };
  });
}

/** The server's name for `name` in `language` (default: the UI language), or null. */
export function cachedProductName(name: string, language: string = i18n.language): string | null {
  if (!name) return null;
  const byName = useProductNameCache.getState().names[language];
  return byName?.[name] ?? byName?.[name.trim()] ?? null;
}
