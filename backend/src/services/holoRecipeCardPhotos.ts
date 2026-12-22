/**
 * Photos on chat recipe cards (4 Dec 2026, Mariia: "in Holo chat the recipe shows
 * the Holo image, not the recipe's own photo").
 *
 * Why it happened: the model is asked to COPY `recipe_id` and `image_url` from
 * `database_recipes`, and it often drops or mangles the URL; and every answer
 * written without library recipes in the prompt (a named dish, a follow-up) has
 * its image stripped, even when the library holds that very dish. The app then
 * falls back to Holo's chef art.
 *
 * Here, at the single exit of a premium answer:
 *  - a card with a library `recipe_id` always takes that row's own photo;
 *  - a `recipe_id` that is not in the library is dropped with its image;
 *  - a card with no photo looks for a library dish with the same title (in the
 *    reply language, then English) and takes its photo. Only a whole-title match
 *    counts: no photo is better than a misleading one.
 * Holo's art stays the fallback when nothing matches.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

export interface PhotoRow {
  id: string;
  title?: string | null;
  image_url: string | null;
}

export interface RecipeCardPhotoDeps {
  loadByIds?: (ids: string[]) => Promise<PhotoRow[]>;
  /** Library dishes whose title is exactly this one (case-insensitive), with a photo. */
  findByTitle?: (title: string, languageCode: string) => Promise<PhotoRow | null>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TITLE_LOOKUPS = 3;

const hasPhoto = (url: unknown): url is string => typeof url === 'string' && url.trim().length > 0;

async function defaultLoadByIds(ids: string[]): Promise<PhotoRow[]> {
  const { data, error } = await defaultSupabase.from('recipes_core').select('id, image_url').in('id', ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as PhotoRow[];
}

/** ilike without wildcards: a whole-title, case-insensitive match. */
function exactPattern(title: string): string {
  return title.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function defaultFindByTitle(title: string, languageCode: string): Promise<PhotoRow | null> {
  const pattern = exactPattern(title);
  const withPhoto = async (ids: string[]): Promise<PhotoRow | null> => {
    if (ids.length === 0) return null;
    const { data } = await defaultSupabase
      .from('recipes_core')
      .select('id, title, image_url')
      .in('id', ids)
      .not('image_url', 'is', null)
      .neq('image_url', '')
      .order('quality_score', { ascending: false })
      .limit(1);
    return ((data ?? [])[0] as PhotoRow | undefined) ?? null;
  };
  if (languageCode && languageCode !== 'en') {
    const { data: trans } = await defaultSupabase
      .from('recipes_core_translations')
      .select('recipe_id')
      .eq('language_code', languageCode)
      .ilike('title', pattern)
      .limit(5);
    const hit = await withPhoto((trans ?? []).map((t: any) => t.recipe_id));
    if (hit) return hit;
  }
  const { data } = await defaultSupabase
    .from('recipes_core')
    .select('id, title, image_url')
    .ilike('title', pattern)
    .not('image_url', 'is', null)
    .neq('image_url', '')
    .order('quality_score', { ascending: false })
    .limit(1);
  return ((data ?? [])[0] as PhotoRow | undefined) ?? null;
}

/** Gives each recipe card of a finished answer its library photo, in place. Never throws. */
export async function applyRecipeCardPhotos(data: any, language: string, deps: RecipeCardPhotoDeps = {}): Promise<void> {
  const cards: any[] = Array.isArray(data?.cards) ? data.cards.filter((c: any) => c?.type === 'recipe') : [];
  if (cards.length === 0) return;
  const languageCode = language === 'ua' ? 'uk' : language;

  try {
    const ids = [...new Set(cards.map((c) => String(c.recipe_id ?? '')).filter((id) => UUID.test(id)))];
    const rows = ids.length > 0 ? await (deps.loadByIds ?? defaultLoadByIds)(ids) : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const card of cards) {
      const id = card.recipe_id ? String(card.recipe_id) : '';
      // Only ids shaped like library ids are checked; anything else is left as it came.
      if (!UUID.test(id)) continue;
      const row = byId.get(id);
      if (!row) {
        // Not a library recipe: an invented id would open nothing and its URL is guesswork.
        delete card.recipe_id;
        delete card.image_url;
        continue;
      }
      if (hasPhoto(row.image_url)) card.image_url = row.image_url;
      else delete card.image_url;
    }
  } catch (err: any) {
    logger.warn({ error: err?.message }, 'Recipe card photos: id lookup failed');
  }

  let lookups = 0;
  for (const card of cards) {
    if (hasPhoto(card.image_url) || lookups >= MAX_TITLE_LOOKUPS) continue;
    const title = typeof card.title === 'string' ? card.title.trim() : '';
    if (title.length < 3) continue;
    lookups += 1;
    try {
      const hit = await (deps.findByTitle ?? defaultFindByTitle)(title, languageCode);
      if (hit && hasPhoto(hit.image_url)) card.image_url = hit.image_url;
    } catch (err: any) {
      logger.warn({ error: err?.message }, 'Recipe card photos: title lookup failed');
    }
  }
}
