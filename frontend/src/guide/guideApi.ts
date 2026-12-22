/**
 * Holo guide client (S9). One GET per page load, no model call; dismiss and
 * enable are fire-and-forget with a local echo so the card hides at once.
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import type { Card, GuidePage, GuideWidget } from './rules';

const token = () => useAuthStore.getState().session?.access_token;

export interface GuideHints {
  listTotal?: number | null;
  budget?: number | null;
  favourite?: string | null;
  /** Inventory page: the storage tab on screen, so the card counts what the header counts. */
  location?: string | null;
}

export async function fetchGuideCard(page: GuidePage, hints: GuideHints = {}): Promise<Card | null> {
  const now = new Date();
  const q = new URLSearchParams({ page, hour: String(now.getHours()), weekday: String(now.getDay()), offset: String(now.getTimezoneOffset()) });
  if (hints.listTotal != null) q.set('list_total', String(hints.listTotal));
  if (hints.budget != null) q.set('budget', String(hints.budget));
  if (hints.favourite) q.set('favourite', hints.favourite);
  if (hints.location) q.set('location', hints.location);
  const res = await apiClient.get<{ card: Card | null }>(`/api/guide/card?${q.toString()}`, token(), false);
  return res.success && res.data ? res.data.card : null;
}

/**
 * S14: every ranked card for a page (≤ 6), optionally one widget's (≤ 3).
 * Same query shape as `fetchGuideCard`; the server never calls a model here.
 */
export async function fetchGuideCards(page: GuidePage, hints: GuideHints = {}, widget?: GuideWidget): Promise<Card[]> {
  const now = new Date();
  const q = new URLSearchParams({ page, hour: String(now.getHours()), weekday: String(now.getDay()), offset: String(now.getTimezoneOffset()) });
  if (widget) q.set('widget', widget);
  if (hints.listTotal != null) q.set('list_total', String(hints.listTotal));
  if (hints.budget != null) q.set('budget', String(hints.budget));
  if (hints.favourite) q.set('favourite', hints.favourite);
  if (hints.location) q.set('location', hints.location);
  const res = await apiClient.get<{ cards: Card[] }>(`/api/guide/cards?${q.toString()}`, token(), false);
  return res.success && res.data && Array.isArray(res.data.cards) ? res.data.cards : [];
}

export async function dismissGuideCard(cardType: string): Promise<boolean> {
  const res = await apiClient.post<unknown>('/api/guide/dismiss', { card_type: cardType }, token(), 10000, { userAction: true });
  return !!res.success;
}

export async function enableGuidePage(page: GuidePage): Promise<boolean> {
  const res = await apiClient.post<unknown>('/api/guide/enable', { page }, token(), 10000, { userAction: true });
  return !!res.success;
}

export interface DailyRecipe {
  recipe_key: string;
  title: string;
  cuisine: string;
  servings: number;
  minutes: number;
  ingredients: { name: string; name_en: string; grams: number; inventory_item_id: string | null; is_main: boolean }[];
  steps: string[];
  diet_tags: string[];
  nutrition: { kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null;
}

/**
 * Shape the daily pick for RecipeDetail (`isCustomRecipe` + `customRecipeData`).
 * Without grounded nutrition the macros are 0, which RecipeDetail renders as
 * "no nutrition section" — never a model number.
 */
export function dailyRecipeToRecipe(d: DailyRecipe) {
  return {
    id: `daily:${d.recipe_key}`,
    title: d.title,
    cuisine: d.cuisine,
    servings: d.servings,
    cook_time: d.minutes,
    cookTime: d.minutes,
    calories: d.nutrition?.kcal ?? 0,
    protein: d.nutrition?.protein_g ?? 0,
    carbs: d.nutrition?.carbs_g ?? 0,
    fats: d.nutrition?.fat_g ?? 0,
    ingredients: d.ingredients.map((i) => ({ name: i.name, quantity: i.grams, unit: 'g', available: i.inventory_item_id != null })),
    steps: d.steps.map((description, idx) => ({ number: idx + 1, description })),
    instructions: d.steps,
    tags: d.diet_tags,
    ai_provider: 'Holo daily pick',
  };
}

export type DailyPickResult = { ok: true; recipe: DailyRecipe; cached: boolean } | { ok: false; reason: 'locked' | 'consent' | 'limit' | 'provider' | 'no_inventory' | 'network' | 'server' };

export async function fetchDailyPick(refresh = false): Promise<DailyPickResult> {
  const q = `offset=${new Date().getTimezoneOffset()}${refresh ? '&refresh=1' : ''}`;
  const res = await apiClient.get<{ recipe: DailyRecipe; cached: boolean }>(`/api/recipes/suggestion/today?${q}`, token(), false);
  if (res.success && res.data?.recipe) return { ok: true, recipe: res.data.recipe, cached: res.data.cached };
  const code = (res as any).code ?? (res as any).errorCode ?? '';
  if (code === 'feature_locked') return { ok: false, reason: 'locked' };
  if (code === 'AI_CONSENT_REQUIRED') return { ok: false, reason: 'consent' };
  if (code === 'AI_LIMIT_REACHED') return { ok: false, reason: 'limit' };
  if (code === 'PROVIDER_UNAVAILABLE') return { ok: false, reason: 'provider' };
  if (code === 'NO_INVENTORY') return { ok: false, reason: 'no_inventory' };
  if (!code) return { ok: false, reason: 'network' };
  return { ok: false, reason: 'server' };
}
