/**
 * "Fast healthy food" collection (22 Dec 2026, Mariia): not fast food — fast *healthy* food.
 * Every served recipe that is ready in 30 minutes or less, is not a dessert and has
 * 1–700 kcal per serving. Opens as one big collection with filters, right after the
 * Christmas card on the Recipes rail.
 *
 * Facts on 22 Dec 2026 (recipes_core, served with a photo): 562 recipes match.
 * Only 14 are 15 minutes or less, so the promise is "30 minutes", never "15".
 */
import { supabase } from '@/services/supabase';
import { allergenSafe, memberAllergies } from '@/recipes/collections';

export const FAST_MAX_MINUTES = 30;
export const FAST_MAX_KCAL = 700;
export const FAST_TIME_STEPS = [15, 20, 30] as const;
export const FAST_LIGHT_KCAL = 500;

export interface FastRecipe {
  id: string;
  title: string;
  image_url: string | null;
  minutes: number;
  kcal: number | null;
  difficulty: string | null;
  cuisine: string | null;
  meal_type: string | null;
}

const COLUMNS =
  'id, title, image_url, total_time_minutes, prep_time_minutes, cook_time_minutes, kcal_per_serving, difficulty, cuisine, meal_type, quality_score';

function minutesOf(r: any): number {
  const total = Number(r.total_time_minutes) || 0;
  if (total > 0) return total;
  return (Number(r.prep_time_minutes) || 0) + (Number(r.cook_time_minutes) || 0);
}

/** The same rule the card count and the screen use. */
export function isFastHealthy(r: { minutes: number; kcal: number | null; meal_type: string | null }): boolean {
  return r.minutes > 0 && r.minutes <= FAST_MAX_MINUTES && r.meal_type !== 'dessert' && !!r.kcal && r.kcal > 0 && r.kcal <= FAST_MAX_KCAL;
}

let cache: { key: string; at: number; rows: FastRecipe[] } | null = null;
const CACHE_MS = 10 * 60 * 1000;

/**
 * All matching recipes, best first (every served recipe has total_time_minutes, checked 22 Dec 2026).
 * Allergies follow the same server gate as every collection; if it cannot answer, nothing unchecked is shown.
 */
export async function fetchFastHealthy(): Promise<FastRecipe[]> {
  const allergies = memberAllergies();
  const key = allergies.join(',');
  if (cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.rows;

  const { data, error } = await supabase
    .from('recipes_core')
    .select(COLUMNS)
    .not('image_url', 'is', null)
    .or('core_exclude.is.null,core_exclude.eq.false')
    .gt('total_time_minutes', 0)
    .lte('total_time_minutes', FAST_MAX_MINUTES)
    .gt('kcal_per_serving', 0)
    .lte('kcal_per_serving', FAST_MAX_KCAL)
    .order('quality_score', { ascending: false, nullsFirst: false })
    .limit(2000);
  if (error || !data) return [];

  let rows: FastRecipe[] = (data as any[])
    .map((r) => ({
      id: String(r.id),
      title: r.title,
      image_url: r.image_url ?? null,
      minutes: minutesOf(r),
      kcal: r.kcal_per_serving ?? null,
      difficulty: r.difficulty ?? null,
      cuisine: r.cuisine ? String(r.cuisine).toLowerCase() : null,
      meal_type: r.meal_type ?? null,
    }))
    .filter(isFastHealthy);

  if (allergies.length) {
    const safe = new Set<string>();
    for (let i = 0; i < rows.length; i += 200) {
      const part = await allergenSafe(rows.slice(i, i + 200).map((r) => r.id));
      if (!part) return [];
      part.forEach((id) => safe.add(id));
    }
    rows = rows.filter((r) => safe.has(r.id));
  }

  if (rows.length) cache = { key, at: Date.now(), rows };
  return rows;
}

/** "560+" style: rounded down to the nearest 10, so the card never promises more than is there. */
export function roundedCount(n: number): number {
  return n >= 20 ? Math.floor(n / 10) * 10 : n;
}
