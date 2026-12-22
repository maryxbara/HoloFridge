/**
 * Holo Christmas (17 Nov 2026, Mariia): the Christmas recipes open on
 * 1 December and stay until Epiphany (6 January). Before that the Recipes
 * card counts down. A recipe joins the collection with the tag `christmas`.
 */
import { supabase } from '@/services/supabase';

export type ChristmasPhase = { kind: 'soon'; opensAt: Date; days: number; hours: number; minutes: number } | { kind: 'open' } | { kind: 'off' };

/** Local time. 1 Dec–6 Jan open; from 1 Nov a countdown; otherwise off. */
export function christmasPhase(now: Date = new Date()): ChristmasPhase {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (m === 11 || (m === 0 && now.getDate() <= 6)) return { kind: 'open' };
  if (m === 10) {
    const opensAt = new Date(y, 11, 1, 0, 0, 0);
    const ms = Math.max(0, opensAt.getTime() - now.getTime());
    const days = Math.floor(ms / 86_400_000);
    const hours = Math.floor((ms % 86_400_000) / 3_600_000);
    const minutes = Math.floor((ms % 3_600_000) / 60_000);
    return { kind: 'soon', opensAt, days, hours, minutes };
  }
  return { kind: 'off' };
}

export interface ChristmasRecipe {
  id: string;
  title: string;
  image_url: string | null;
  prep_time: number | null;
  cook_time: number | null;
  calories: number | null;
  /** 'easy' | 'medium' | 'hard' (recipes_core.difficulty). */
  difficulty: string | null;
  /** Lower-case cuisine key, e.g. 'german', 'ukrainian'. */
  cuisine: string | null;
  meal_type: string | null;
}

/**
 * The collection: recipes in the served library (recipes_core, public read)
 * tagged `christmas`, so each one opens on the recipe page. They are seasonal
 * and kept out of feeds and plans (core_exclude), so the tag alone selects them.
 */
export async function fetchChristmasRecipes(): Promise<ChristmasRecipe[]> {
  const { data, error } = await supabase
    .from('recipes_core')
    .select('id, title, image_url, prep_time_minutes, cook_time_minutes, calories, difficulty, cuisine, meal_type')
    .contains('tags', ['christmas'])
    .limit(200);
  if (error || !data) return [];
  return (data as any[]).map((r) => ({ id: r.id, title: r.title, image_url: r.image_url ?? null, prep_time: r.prep_time_minutes ?? null, cook_time: r.cook_time_minutes ?? null, calories: r.calories ?? null, difficulty: r.difficulty ?? null, cuisine: r.cuisine ? String(r.cuisine).toLowerCase() : null, meal_type: r.meal_type ?? null }));
}

/** How many there are, for the card ("24 recipes"); null when unknown. */
export async function countChristmasRecipes(): Promise<number | null> {
  const { count, error } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .contains('tags', ['christmas']);
  return error ? null : count ?? 0;
}

/** Easiest first, so the sort by level reads as a path. */
export const LEVEL_ORDER: readonly string[] = ['easy', 'medium', 'hard'];
