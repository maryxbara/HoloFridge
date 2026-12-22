/**
 * Step photos for library recipes (17 Nov 2026): `recipe_step_photos`, one
 * row per recipe step, filled by the step-photo workflow; only rows a person
 * approved in Notion are read (the policy hides drafts too). A recipe without rows shows its own photo on every step.
 */

import { supabase } from '@/services/supabase';

const cache = new Map<string, Record<number, string>>();

export async function fetchStepPhotos(recipeId: string): Promise<Record<number, string>> {
  const hit = cache.get(recipeId);
  if (hit) return hit;
  try {
    const { data, error } = await supabase.from('recipe_step_photos').select('step_index, url').eq('recipe_id', recipeId).not('approved_by', 'is', null);
    if (error || !data) return {};
    const map: Record<number, string> = {};
    for (const r of data as { step_index: number; url: string }[]) if (r.url) map[r.step_index] = r.url;
    cache.set(recipeId, map);
    return map;
  } catch {
    return {};
  }
}
