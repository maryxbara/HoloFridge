/**
 * Data hook for the Recipes widget ("today's pick"). Since 8 Oct the pick is
 * the hero row of the For-you rail (`recipes/rotation.ts`): a `recipes_core`
 * recipe with its own photo, ranked by fridge → diet → freshness, the same
 * recipe the Recipes page shows in "Let's cook this today". No model call.
 * Match percent = share of the recipe's ingredients already in the fridge.
 */

import { useEffect, useMemo, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getRecipesByIds } from '@/services/recipeLibraryApi';
import { useAuthStore } from '@/store/useAuthStore';
import { allGoals, useDietGoalsStore, usePrimaryGoal } from '@/recipes/diets';
import { useForYou, useHeroPick, type ForYouItem } from '@/recipes/rotation';
import { getFullImageUrl } from '@/services/api';

export type RecipesWidgetData =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'data' | 'stale' | 'error'; recipeId: string; title: string; ready: number | null; updatedAt: number | null; item: ForYouItem };

/** Ingredients the fridge already covers, shown as "4 ready" (never a percentage or a missing count). */
export function readyCountOf(item: Pick<ForYouItem, 'matched' | 'total'>): number | null {
  if (!(item.total > 0)) return null;
  return Math.min(item.matched, item.total);
}

export function useRecipesWidgetData(enabled: boolean): RecipesWidgetData {
  const primary = usePrimaryGoal();
  const secondary = useDietGoalsStore((s) => s.secondary);
  const goals = useMemo(() => allGoals(primary, secondary).filter((g) => g !== 'balanced'), [primary, secondary]);
  const { state, hero } = useHeroPick(enabled, goals);

  if (!enabled) return { status: 'empty' };
  if (state.status === 'loading') return { status: 'loading' };
  if (!hero) return { status: 'empty' };
  return {
    status: 'data',
    recipeId: hero.id,
    title: hero.title,
    ready: readyCountOf(hero),
    updatedAt: null,
    item: hero,
  };
}

/**
 * Pictures of our own recipes for empty Home widgets (Mariia, 8 Oct: "examples
 * need to be our recipe photos, not Holo"): the For-you rail and fridge pool
 * rows that have a photo, in rank order. Empty until the rail has loaded.
 */
export function useExampleRecipeImages(enabled: boolean, limit = 6): ImageSourcePropType[] {
  const primary = usePrimaryGoal();
  const secondary = useDietGoalsStore((s) => s.secondary);
  const goals = useMemo(() => allGoals(primary, secondary).filter((g) => g !== 'balanced'), [primary, secondary]);
  const state = useForYou(enabled, goals);
  return useMemo(() => {
    if (state.status !== 'ready') return [];
    const rows = [...state.items, ...(state.pool ?? [])];
    const seen = new Set<string>();
    const out: ImageSourcePropType[] = [];
    for (const r of rows) {
      if (!r.image_url || seen.has(r.image_url)) continue;
      seen.add(r.image_url);
      out.push({ uri: getFullImageUrl(r.image_url, 200) });
      if (out.length >= limit) break;
    }
    return out;
  }, [state, limit]);
}

const titleCache = new Map<string, string>();
let titleInflight: Promise<void> | null = null;

/**
 * App-language title already fetched for this session, or null. The phone
 * widget snapshots use it (13 Oct): they may reuse what the Home widget
 * loaded but never fetch on their own.
 */
export function cachedLocalizedTitle(id: string, lang: string): string | null {
  if (lang === 'en') return null;
  return titleCache.get(`${lang}|${id}`) || null;
}

/**
 * Library recipe titles in the app language for ids whose stored title is
 * English (the Recipes-planner entries on the Meal-plan widget, 8 Oct). One
 * `by-ids` call per missing batch, cached per language for the session;
 * returns the stored title until the translation arrives or when it fails.
 */
export function useLocalizedRecipeTitles(entries: readonly { id: string; title: string }[]): Record<string, string> {
  const { i18n } = useTranslation();
  const lang = i18n?.language ?? 'en';
  const [version, bump] = useState(0);
  const idKey = entries.map((e) => e.id).join('|');

  useEffect(() => {
    if (lang === 'en' || !idKey) return;
    const missing = entries.map((e) => e.id).filter((id) => id && !titleCache.has(`${lang}|${id}`));
    if (!missing.length || titleInflight) return;
    const token = useAuthStore.getState().session?.access_token;
    titleInflight = getRecipesByIds(missing, token, lang)
      .then((recipes) => {
        for (const r of recipes) if (r?.id && r.title) titleCache.set(`${lang}|${r.id}`, r.title);
        for (const id of missing) if (!titleCache.has(`${lang}|${id}`)) titleCache.set(`${lang}|${id}`, '');
        bump((n) => n + 1);
      })
      .catch(() => undefined)
      .finally(() => {
        titleInflight = null;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, idKey]);

  // `version` is in the deps on purpose: the fetch bumps it, and without it the memo kept
  // handing back the English titles after the translations had arrived (8 Oct).
  return useMemo(() => {
    const out: Record<string, string> = {};
    for (const e of entries) out[e.id] = (lang !== 'en' && titleCache.get(`${lang}|${e.id}`)) || e.title;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, lang, idKey, version]);
}
