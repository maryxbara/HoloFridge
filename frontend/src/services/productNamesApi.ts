/**
 * Asks the server for the names the dictionary cannot put in the UI language
 * (a family member's "Молоко Галичина 2,5%") and keeps the answers in
 * `utils/productNameCache.ts`, saved on the device. Best effort: a failure
 * leaves the names as stored, and each name is asked at most once per
 * language per app session.
 */

import i18n from '@/i18n';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { cachedProductName, restoreProductNames, useProductNameCache, type CachedNames } from '@/utils/productNameCache';
import { translateProductName } from '@/utils/productNameTranslation';
import { zustandStorage } from '@/utils/storage';

/** Matches the server's LOCALIZE_MAX_NAMES. */
const BATCH = 50;
const MAX_NAME = 80;
const STORAGE_KEY = 'holo-product-name-cache';
const asked = new Set<string>();

function savedNames(value: unknown): CachedNames | null {
  const names = (value as { names?: unknown } | null)?.names;
  if (!names || typeof names !== 'object') return null;
  const out: CachedNames = {};
  for (const [language, byName] of Object.entries(names as Record<string, unknown>)) {
    if (!byName || typeof byName !== 'object') continue;
    out[language] = Object.fromEntries(
      Object.entries(byName as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string'),
    );
  }
  return out;
}

let restoring: Promise<void> | null = null;

/** Loads the saved answers once, then saves on every change. */
export function restoreSavedProductNames(): Promise<void> {
  restoring ??= (async () => {
    try {
      const saved = savedNames(await zustandStorage.getItem(STORAGE_KEY));
      if (saved) restoreProductNames(saved);
    } catch {
      // Starts empty; answers come back from the server.
    }
    useProductNameCache.subscribe((state, prev) => {
      if (state.names !== prev.names) void zustandStorage.setItem(STORAGE_KEY, { names: state.names });
    });
  })();
  return restoring;
}

void restoreSavedProductNames();

/** Stored names that still show as stored in `language`, each once. */
export function namesToLocalize(names: readonly (string | null | undefined)[], language: string = i18n.language): string[] {
  const out = new Set<string>();
  for (const raw of names) {
    const name = (raw ?? '').trim();
    if (name.length < 2 || name.length > MAX_NAME) continue;
    if (asked.has(`${language}\u0000${name}`)) continue;
    if (cachedProductName(name, language) || translateProductName(name) !== name) continue;
    out.add(name);
  }
  return [...out];
}

export async function localizeStoredNames(names: readonly (string | null | undefined)[]): Promise<void> {
  await restoreSavedProductNames();
  const language = i18n.language;
  const token = useAuthStore.getState().session?.access_token;
  if (!language || !token) return;
  const pending = namesToLocalize(names, language);
  for (let start = 0; start < pending.length; start += BATCH) {
    const batch = pending.slice(start, start + BATCH);
    batch.forEach((name) => asked.add(`${language}\u0000${name}`));
    try {
      const res = await apiClient.post<{ names: Record<string, string> }>(
        '/api/products/localize-names',
        { names: batch, language },
        token,
        20000,
      );
      if (res.success && res.data?.names) useProductNameCache.getState().merge(language, res.data.names);
    } catch {
      // Names stay as stored; the next session asks again.
    }
  }
}

/** Tests only. */
export function __resetAskedNames(): void {
  asked.clear();
}
