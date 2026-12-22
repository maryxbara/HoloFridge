/**
 * Holo collections (24 Nov 2026, Mariia; Academy content architecture, "Коллекции рецептов").
 * A collection is a showcase for an occasion: 12 recipes from the served library,
 * a cover, one line. Until real save/cook data exists every collection is
 * "Holo's pick" (never "most popular"), ordered by the library quality score.
 *
 * Only collections the library can fill honestly today are listed. Holidays
 * beyond Christmas, equipment, kids and country-products need new recipe
 * fields or recipes first (architecture, step 0).
 */
import { supabase } from '@/services/supabase';
import { apiClient } from '@/services/api';
import { token, wrap, type AcademyResult } from '@/academy/api';

export type CollectionKey = 'quick' | 'brunch' | 'snacks' | 'protein' | 'veggie' | 'light' | 'desserts' | 'italy' | 'local' | 'kids' | 'oven' | 'blender' | 'steamer' | 'new_year' | 'easter' | 'valentine' | 'birthday' | 'friends' | 'air_fryer' | 'waffle';

export interface CollectionRecipe {
  id: string;
  title: string;
  image_url: string | null;
  minutes: number | null;
  kcal: number | null;
}

export const COLLECTION_SIZE = 12;

/** Order on the Recipes rail, after the winter table and the Chef's Table. */
export const COLLECTIONS: readonly CollectionKey[] = ['new_year', 'valentine', 'easter', 'local', 'friends', 'quick', 'kids', 'birthday', 'brunch', 'air_fryer', 'oven', 'snacks', 'waffle', 'protein', 'blender', 'veggie', 'light', 'steamer', 'desserts', 'italy'];

/** Occasion collections: Holo editorial recipes by tag (20261124210000), seasonal ones only near their date. */
const OCCASION_TAGS: Partial<Record<CollectionKey, string>> = { new_year: 'new_year', easter: 'easter', valentine: 'valentine', birthday: 'birthday', friends: 'friends', air_fryer: 'air_fryer', waffle: 'waffle' };

/** Western (Gregorian) Easter Sunday. */
function westernEaster(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
/** Orthodox Easter Sunday, in the Gregorian calendar. */
function orthodoxEaster(y: number): Date {
  const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
  const julian = new Date(y, month - 1, day);
  return new Date(julian.getTime() + 13 * 86_400_000);
}

/** Seasonal collections show around their date (architecture: 7–10 days before; Easter from three weeks before). */
export function inSeason(key: CollectionKey, now: Date = new Date()): boolean {
  const m = now.getMonth() + 1, d = now.getDate(), y = now.getFullYear();
  if (key === 'new_year') return (m === 12 && d >= 15) || (m === 1 && d <= 10);
  if (key === 'valentine') return (m === 1 && d >= 31) || (m === 2 && d <= 15);
  if (key === 'easter') {
    const t = now.getTime();
    return [westernEaster(y), orthodoxEaster(y)].some((e) => t >= e.getTime() - 21 * 86_400_000 && t <= e.getTime() + 2 * 86_400_000);
  }
  return true;
}

/**
 * 24 Nov 2026: "Products of your country" — staples of the app language's country, found in the
 * ingredients (recipes_core.staples, migration 20261124200000). A recipe needs at least two.
 */
export const LOCAL_STAPLES: Readonly<Record<string, readonly string[]>> = {
  ua: ['buckwheat', 'beet', 'cabbage', 'dill', 'curd', 'mushroom', 'sour_cream', 'potato'],
  ru: ['buckwheat', 'beet', 'cabbage', 'dill', 'curd', 'mushroom', 'sour_cream', 'potato'],
  lt: ['curd', 'beet', 'potato', 'rye', 'kefir', 'herring', 'mushroom', 'dill'],
  pl: ['cabbage', 'mushroom', 'potato', 'beet', 'dill', 'sour_cream', 'curd'],
  de: ['potato', 'cabbage', 'apple', 'rye', 'sour_cream', 'mushroom'],
  fr: ['french_aromatics', 'apple', 'mushroom', 'sour_cream'],
  it: ['tomato', 'basil', 'olive', 'italian_cheese'],
  es: ['paprika', 'tomato', 'olive', 'pepper', 'pulses'],
  pt: ['cold_fish', 'olive', 'tomato', 'paprika', 'pulses'],
  nl: ['potato', 'cabbage', 'apple', 'curd'],
  sv: ['cold_fish', 'potato', 'dill', 'forest_berries', 'rye'],
  da: ['cold_fish', 'potato', 'dill', 'forest_berries', 'rye', 'apple'],
  fi: ['cold_fish', 'potato', 'dill', 'forest_berries', 'rye'],
  ro: ['corn', 'cabbage', 'pepper', 'sour_cream', 'beet'],
  en: ['potato', 'apple', 'cold_fish', 'mushroom'],
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Query = any;

function filter(key: CollectionKey, q: Query, lang = 'en'): Query {
  if (OCCASION_TAGS[key]) return q;
  switch (key) {
    case 'local':
      return q.overlaps('staples', [...(LOCAL_STAPLES[lang] ?? LOCAL_STAPLES.en)]);
    case 'kids':
      return q.eq('kids_ok', true);
    case 'oven':
      return q.contains('equipment', ['oven']);
    case 'blender':
      return q.contains('equipment', ['blender']);
    case 'steamer':
      return q.contains('equipment', ['steamer']);
    case 'quick':
      return q.lte('total_time_minutes', 30).gt('total_time_minutes', 0);
    case 'brunch':
      return q.eq('meal_type', 'breakfast');
    case 'snacks':
      return q.eq('meal_type', 'snack');
    case 'protein':
      return q.gte('protein_g_per_serving', 30);
    case 'veggie':
      return q.eq('is_vegetarian', true);
    case 'light':
      return q.eq('meal_type', 'dinner').lte('kcal_per_serving', 450).gt('kcal_per_serving', 0);
    case 'desserts':
      return q.eq('meal_type', 'dessert');
    case 'italy':
      return q.contains('tags', ['Italian']);
    default:
      return q;
  }
}

const cache = new Map<string, CollectionRecipe[]>();

/** The member's allergies, as Profile saved them (user_settings.allergies). */
export function memberAllergies(): string[] {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { useUserStore } = require('@/store/useUserStore');
    const list = useUserStore.getState().settings?.allergies;
    return Array.isArray(list) ? [...list].filter(Boolean).sort() : [];
  } catch {
    return [];
  }
}

/**
 * 27 Nov 2026 (Mariia): a collection keeps the same allergy rule as search. The server's gate
 * decides (GET /api/recipes/library/allergen-safe); if it cannot be asked, nothing unchecked is shown.
 */
// 4 Dec 2026: Android asked the same 15 lists 45 times in 4 s while Recipes came into focus; one answer per
// list (allergies included) for 10 minutes, and a list already being asked is not asked again.
const SAFE_MS = 10 * 60 * 1000;
const safeCache = new Map<string, { at: number; p: Promise<Set<string> | null> }>();
export function allergenSafe(ids: string[]): Promise<Set<string> | null> {
  if (ids.length === 0) return Promise.resolve(new Set());
  const key = `${memberAllergies().join(',')}|${ids.join(',')}`;
  const hit = safeCache.get(key);
  if (hit && Date.now() - hit.at < SAFE_MS) return hit.p;
  const p = apiClient
    .get<{ safe: string[] }>(`/api/recipes/library/allergen-safe?ids=${ids.join(',')}`, token(), false)
    .then((res) => (res.success && Array.isArray(res.data?.safe) ? new Set(res.data!.safe) : null));
  safeCache.set(key, { at: Date.now(), p });
  // A failed answer is asked again next time.
  void p.then((r) => (r ? undefined : safeCache.delete(key))).catch(() => safeCache.delete(key));
  return p;
}

export async function fetchCollection(key: CollectionKey, lang = 'en'): Promise<CollectionRecipe[]> {
  const allergies = memberAllergies();
  const ck = `${key === 'local' ? `${key}:${lang}` : key}|${allergies.join(',')}`;
  const hit = cache.get(ck);
  if (hit) return hit;
  const tag = OCCASION_TAGS[key];
  let base: Query = supabase
    .from('recipes_core')
    .select('id, title, image_url, total_time_minutes, prep_time_minutes, cook_time_minutes, kcal_per_serving, staples')
    .not('image_url', 'is', null);
  // Occasion recipes are seasonal and kept out of feeds (core_exclude), so their tag alone selects them.
  base = tag ? base.contains('tags', [tag]) : base.or('core_exclude.is.null,core_exclude.eq.false');
  // 'local' reads wider and keeps recipes with at least two of the country's staples.
  const { data, error } = await (filter(key, base, lang) as any).order('quality_score', { ascending: false, nullsFirst: false }).limit(key === 'local' ? 200 : allergies.length ? 60 : COLLECTION_SIZE);
  if (error || !data) return [];
  let pool = data as any[];
  if (allergies.length) {
    const safe = await allergenSafe(pool.map((r) => String(r.id)).slice(0, 200));
    if (!safe) return [];
    pool = pool.filter((r) => safe.has(String(r.id)));
  }
  const staples = new Set(LOCAL_STAPLES[lang] ?? LOCAL_STAPLES.en);
  const picked = (key === 'local' ? pool.filter((r) => (r.staples ?? []).filter((x: string) => staples.has(x)).length >= 2) : pool).slice(0, COLLECTION_SIZE);
  const rows = picked.map((r) => ({
    id: r.id,
    title: r.title,
    image_url: r.image_url ?? null,
    minutes: r.total_time_minutes ?? ((r.prep_time_minutes ?? 0) + (r.cook_time_minutes ?? 0) || null),
    kcal: r.kcal_per_serving ?? null,
  }));
  if (rows.length) cache.set(ck, rows);
  return rows;
}

/** Cooking a collection recipe to the end: XP once per recipe, by its level (server decides). */
export async function postCollectionCooked(body: { recipeId: string; date: string }, key: string): Promise<AcademyResult<{ recipeId: string; xp: number; already: boolean }>> {
  return wrap(await apiClient.post('/api/academy/collection/cooked', body, token(), 10000, { headers: { 'Idempotency-Key': key } }));
}

/**
 * A collection's own lux cover (Flow), uploaded to "Recipes Photos/collections/<key>.jpg".
 * Until it exists the rail falls back to a unique recipe photo.
 */
/** Bump whenever covers are re-uploaded under the same names. */
export const COVER_VERSION = 4;

export function collectionCoverUrl(key: string): string | null {
  const base = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/$/, '');
  // The version changes whenever covers are re-uploaded at the same path, so no phone keeps an old cached copy.
  // v=4 (26 Nov 2026): the dark lux covers are back (Mariia preferred them to the light set).
  return base ? `${base}/storage/v1/object/public/Recipes%20Photos/collections/${key}.jpg?v=${COVER_VERSION}` : null;
}
