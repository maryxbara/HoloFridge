/**
 * Photo and title (in the app language) for the recipes Analytics shows. One
 * `by-ids` call per batch of unknown ids, cached for the session; a recipe the
 * library does not return keeps its stored name and gets the Holo chef picture.
 */

import { useEffect, useMemo, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getRecipesByIds } from '@/services/recipeLibraryApi';
import { getFullImageUrl } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { getHoloChefImage } from '@/utils/holoChefImages';

interface Known {
  image: string | null;
  title: string;
}

const cache = new Map<string, Known>();

export interface RecipePhoto {
  image: ImageSourcePropType;
  title: string | null;
  /** True when `image` is the library's own photo, not the Holo chef stand-in. */
  libraryPhoto: boolean;
}

export function useRecipePhotos(ids: readonly string[]): Record<string, RecipePhoto> {
  const { i18n } = useTranslation();
  const lang = i18n?.language ?? 'en';
  const [version, bump] = useState(0);
  const idKey = ids.filter(Boolean).join('|');

  useEffect(() => {
    const missing = idKey.split('|').filter((id) => id && !cache.has(`${lang}|${id}`));
    if (!missing.length) return;
    let alive = true;
    getRecipesByIds(missing, useAuthStore.getState().session?.access_token, lang)
      .then((recipes) => {
        for (const r of recipes) if (r?.id) cache.set(`${lang}|${r.id}`, { image: r.image_url ?? null, title: r.title ?? '' });
        for (const id of missing) if (!cache.has(`${lang}|${id}`)) cache.set(`${lang}|${id}`, { image: null, title: '' });
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) bump((n) => n + 1);
      });
    return () => {
      alive = false;
    };
  }, [idKey, lang]);

  return useMemo(() => {
    const out: Record<string, RecipePhoto> = {};
    for (const id of idKey.split('|').filter(Boolean)) {
      const known = cache.get(`${lang}|${id}`);
      out[id] = { image: known?.image ? { uri: getFullImageUrl(known.image, 400) } : getHoloChefImage(id), title: known?.title || null, libraryPhoto: !!known?.image };
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idKey, lang, version]);
}
