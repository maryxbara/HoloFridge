/**
 * Holo upgrade S17: "For you today" rail (C5). Client side of
 * `GET /api/recipes/for-you` + `POST /api/recipes/seen`. The server ranks and
 * records what it showed; the client asks once per civil day per goal set and
 * keeps the answer in a module cache so the rail is stable all day.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { zustandStorage } from '@/utils/storage';
import type { DietGoal } from './diets';
import { fridgeMatch, isFromFridge } from './fridgeMatch';

export interface ForYouItem {
  id: string;
  recipe_key: string;
  title: string;
  image_url: string | null;
  cuisine: string | null;
  /** breakfast | lunch | dinner | snack | dessert (8 Oct: lets a Holo suggestion open the exact dish). */
  meal_type?: string | null;
  /** Protein per serving (g), database value. */
  protein_g?: number | null;
  minutes: number | null;
  kcal_per_serving: number | null;
  /** Same basis as the recipe page's kcal badge; null when the batch weight is unknown. */
  kcal_per_100g?: number | null;
  matched: number;
  total: number;
  expiring_used: number;
  missing: string[];
  /** Every ingredient name; `matched` / `total` / `missing` are recomputed from it on the device. */
  ingredient_names?: string[];
  /** Servings the recipe makes; absent from servers before 14 Dec 2026. */
  servings?: number | null;
  /** Kitchen tools (oven, blender, no_cook…); absent from servers before 14 Dec 2026. */
  equipment?: string[];
  /** Each ingredient's amount, same order as `ingredient_names`; absent from servers before 14 Dec 2026. */
  ingredient_amounts?: { q: number | null; u: string | null }[];
}

export type ForYouState =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready';
      items: ForYouItem[];
      date: string;
      /** "Recipes from your fridge": fitting candidates at most two ingredients short, most complete first. */
      pool: ForYouItem[];
    };

const token = () => useAuthStore.getState().session?.access_token;

export function localDate(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export async function fetchForYou(date: string, goals: readonly DietGoal[], lang?: string): Promise<ForYouState> {
  const q = new URLSearchParams({ date, offset: String(new Date().getTimezoneOffset()) });
  if (goals.length) q.set('goals', goals.join(','));
  // Titles in the language the app shows, not the one saved on the server (8 Oct).
  if (lang) q.set('lang', lang);
  const res = await apiClient.get<{ items: ForYouItem[]; date: string; fridge_pool?: ForYouItem[] }>(`/api/recipes/for-you?${q.toString()}`, token(), false);
  if (!res.success || !res.data) return { status: 'error' };
  return { status: 'ready', items: res.data.items ?? [], date: res.data.date ?? date, pool: res.data.fridge_pool ?? [] };
}

/**
 * The server's match is a loose word match; the recipe page's is the product
 * engine. Rows that carry their ingredient names are re-scored with the latter
 * against the fridge as it is now, so a card never promises fewer missing
 * ingredients than the page then lists. Rows without names keep the server's numbers.
 */
export function withFridge(items: readonly ForYouItem[], fridgeNames: readonly string[]): ForYouItem[] {
  return items.map((item) => {
    if (!item.ingredient_names?.length) return item;
    const m = fridgeMatch(item.ingredient_names, fridgeNames);
    if (m.total === 0) return item;
    return { ...item, matched: m.matched, total: m.total, missing: m.missing.slice(0, 3) };
  });
}

/** The fridge covers the row, or leaves at most two ingredients to buy. */
export function isCookableItem(item: Pick<ForYouItem, 'matched' | 'total'>): boolean {
  return isFromFridge(item);
}

/**
 * "N recipes from your fridge": the pool rows the fridge covers within
 * FRIDGE_MAX_MISSING. The Recipes entry card and the QuickFridge reveal both
 * count with this, so they cannot disagree.
 */
export function cookableFromPool(pool: readonly ForYouItem[], fridgeNames: readonly string[]): ForYouItem[] {
  return withFridge(pool, fridgeNames).filter(isCookableItem);
}

/** Names only and order-free: what the server builds the pool from. */
function fridgeSignature(names: readonly string[]): string {
  return [...new Set(names.map((n) => n.toLowerCase().trim()))].sort().join('\n');
}

export async function markSeen(recipeKey: string, cooked = false): Promise<void> {
  try {
    await apiClient.post('/api/recipes/seen', { recipe_key: recipeKey, cooked }, token(), 10000, { userAction: true });
  } catch {
    // Best effort: the rotation only gets slightly less strict.
  }
}

let cache: { key: string; fridge: string; state: ForYouState; at: number } | null = null;
let inflight: { key: string; promise: Promise<void> } | null = null;
let lastRequest: { key: string; fridge: string; date: string; goals: readonly DietGoal[]; lang?: string } | null = null;
const listeners = new Set<() => void>();

/** After a failed fetch the rail retries once by itself, this long after the failure. */
export const FOR_YOU_RETRY_MS = 3000;

/** Test hook. */
export function resetForYouCache(): void {
  cache = null;
  inflight = null;
  lastRequest = null;
}

/**
 * Pull-to-refresh on the Recipes page: fetch today's rail again with the last
 * key. A failed answer is the usual reason (13 Oct: a DNS blip on launch left
 * the hero without a photo all day), so this also clears a cached error.
 */
export function refreshForYou(): Promise<void> {
  if (!lastRequest) return Promise.resolve();
  return load(lastRequest.key, lastRequest.fridge, lastRequest.date, lastRequest.goals, lastRequest.lang);
}

/**
 * Today's fridge-ranked library recipes already on the device (rail + pool, most
 * complete first), or [] before the first load. Holo's suggestions resolve to an
 * exact recipe from this list (8 Oct); nothing is fetched here.
 */
export function cachedForYouRecipes(): ForYouItem[] {
  const state = cache?.state;
  if (!state || state.status !== 'ready') return [];
  const seen = new Set<string>();
  const out: ForYouItem[] = [];
  for (const it of [...state.items, ...(state.pool ?? [])]) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    out.push(it);
  }
  return out;
}

function load(key: string, fridge: string, date: string, goals: readonly DietGoal[], lang?: string): Promise<void> {
  lastRequest = { key, fridge, date, goals, lang };
  const request = `${key}|${fridge}`;
  if (inflight?.key === request) return inflight.promise;
  // A request for another key (day, goals, language or fridge changed) is still running: queue after it.
  const previous = inflight?.promise ?? Promise.resolve();
  const promise = previous.then(async () => {
    const state = await fetchForYou(date, goals, lang);
    // A refetch for a changed fridge that fails keeps today's answer on screen;
    // the next fridge change or pull-to-refresh asks again.
    const keep = state.status === 'error' && cache?.key === key && cache.fridge !== fridge && cache.state.status === 'ready';
    cache = keep ? { ...cache!, fridge, at: Date.now() } : { key, fridge, state, at: Date.now() };
    if (inflight?.promise === promise) inflight = null;
    listeners.forEach((l) => l());
  });
  inflight = { key: request, promise };
  return promise;
}

/**
 * The rail for today and the given goals; refetches when the goals change or
 * the day turns. The fridge pool is built from the fridge at fetch time, so a
 * changed fridge refetches too (2 Nov: "0 recipes from your fridge" all day
 * after a first fetch on an empty fridge). Today's rail stays pinned on the
 * server, and the last answer stays on screen while that runs.
 */
export function useForYou(enabled: boolean, goals: readonly DietGoal[]): ForYouState {
  const isFocused = useSafeIsFocused();
  const [, bump] = useState(0);
  const date = localDate();
  // Titles arrive in the app language, so a language switch refetches (8 Oct).
  const { i18n } = useTranslation();
  const lang = i18n?.language ?? 'en';
  const key = `${date}|${lang}|${goals.join(',')}`;

  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  // An error is not kept for the day: it retries once shortly after, and again
  // each time the page is focused (13 Oct: the hero showed no photo after one
  // failed fetch at launch). A ready answer stays cached as before.
  const errored = !!cache && cache.key === key && cache.state.status === 'error';
  const fridgeItems = useInventoryStore((s) => s.items);
  const names = useMemo(() => fridgeItems.map((i) => i.name).filter(Boolean), [fridgeItems]);
  const fridge = useMemo(() => fridgeSignature(names), [names]);
  // The goals are already in `key`; a caller passing a fresh array each render must not refetch.
  const goalsRef = useRef(goals);
  goalsRef.current = goals;
  useEffect(() => {
    if (!enabled || !isFocused) return;
    if (cache && cache.key === key && cache.fridge === fridge && !errored) return;
    if (!errored) {
      void load(key, fridge, date, goalsRef.current, lang);
      return;
    }
    // Right after the failure wait a moment; on a later focus retry at once.
    const wait = Math.max(0, FOR_YOU_RETRY_MS - (Date.now() - (cache?.at ?? 0)));
    const timer = setTimeout(() => void load(key, fridge, date, goalsRef.current, lang), wait);
    return () => clearTimeout(timer);
  }, [enabled, isFocused, key, fridge, date, lang, errored]);

  const state = enabled && cache && cache.key === key ? cache.state : null;
  const scored = useMemo<ForYouState | null>(() => {
    if (!state || state.status !== 'ready') return state;
    return { ...state, items: withFridge(state.items, names), pool: withFridge(state.pool ?? [], names) };
  }, [state, names]);

  if (!enabled) return { status: 'ready', items: [], date, pool: [] };
  if (!scored) return { status: 'loading' };
  return scored;
}

/**
 * "N recipes from your fridge" on the Recipes entry card: `cookableFromPool` on today's pool and the fridge now.
 * `fridgeNames`: the names the screen's recipe cards match against (family products included when shown),
 * so the count and the cards' ✓ are one rule; without it, the user's own fridge.
 */
export function useFridgeCookable(enabled: boolean, goals: readonly DietGoal[], fridgeNames?: readonly string[]): { status: ForYouState['status']; items: ForYouItem[] } {
  const state = useForYou(enabled, goals);
  const fridgeItems = useInventoryStore((s) => s.items);
  const items = useMemo(
    () => (state.status === 'ready' ? cookableFromPool(state.pool ?? [], (fridgeNames ?? fridgeItems.map((i) => i.name)).filter(Boolean)) : []),
    [state, fridgeItems, fridgeNames],
  );
  return { status: state.status, items };
}

/**
 * Hero pick (8 Oct): the "Let's cook this today" card and the Home Recipes
 * widget show one For-you row — a `recipes_core` recipe with its own photo and
 * database nutrition — instead of the model's daily pick. "Next idea" moves to
 * the next row of the same answer (no model call, no unit spent); the rail
 * hides whichever row the hero shows. The index lives here so both surfaces
 * move together, and it resets when the rail is reloaded for a new day or
 * goal set.
 */
let heroCursor: { key: string; index: number } = { key: '', index: 0 };
const HERO_CURSOR_STORAGE_KEY = 'holo.recipes.heroCursor';
let heroCursorLoaded = false;

/** Test hook. */
export function resetHeroCursor(): void {
  heroCursor = { key: '', index: 0 };
  heroCursorLoaded = false;
}

function heroIndexFor(key: string, count: number): number {
  if (count <= 0) return 0;
  if (heroCursor.key !== key) heroCursor = { key, index: 0 };
  return heroCursor.index % count;
}

/**
 * The position "Next idea" moved to is kept on the device for the day, so a
 * relaunch shows the same hero (8 Oct: the hero changes once a day, or when
 * the user asks). The key carries the date and goals, so it expires by itself.
 */
async function loadHeroCursor(): Promise<void> {
  if (heroCursorLoaded) return;
  heroCursorLoaded = true;
  try {
    const raw = await zustandStorage.getItem(HERO_CURSOR_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { key?: unknown; index?: unknown };
    if (typeof parsed.key !== 'string' || typeof parsed.index !== 'number' || !Number.isInteger(parsed.index) || parsed.index < 0) return;
    if (heroCursor.key && heroCursor.key !== parsed.key) return; // already on a newer day / goal set
    heroCursor = { key: parsed.key, index: parsed.index };
    listeners.forEach((l) => l());
  } catch {
    // Best effort: the hero simply starts from the first row.
  }
}

/** "Next idea": advance the hero to the next For-you row. */
export function nextHeroPick(): void {
  heroCursor = { ...heroCursor, index: heroCursor.index + 1 };
  listeners.forEach((l) => l());
  void Promise.resolve()
    .then(() => zustandStorage.setItem(HERO_CURSOR_STORAGE_KEY, JSON.stringify(heroCursor)))
    .catch(() => undefined);
}

export interface HeroPick {
  state: ForYouState;
  /** The row the hero shows, or null while loading / when the rail is empty. */
  hero: ForYouItem | null;
  /** The rail without the hero's row. */
  rest: ForYouItem[];
}

export function useHeroPick(enabled: boolean, goals: readonly DietGoal[]): HeroPick {
  const state = useForYou(enabled, goals);
  const key = `${localDate()}|${goals.join(',')}`;
  useEffect(() => {
    void loadHeroCursor();
  }, []);
  if (state.status !== 'ready' || state.items.length === 0) return { state, hero: null, rest: [] };
  const index = heroIndexFor(key, state.items.length);
  return { state, hero: state.items[index], rest: state.items.filter((_, i) => i !== index) };
}

/** "all in fridge" / "4 ready" / "uses 2 expiring" badge choice for a rail card ('missing' = show the ready count). */
export function railBadge(item: Pick<ForYouItem, 'matched' | 'total' | 'expiring_used'>): 'expiring' | 'all' | 'missing' {
  if (item.expiring_used > 0) return 'expiring';
  if (item.total > 0 && item.matched >= item.total) return 'all';
  return 'missing';
}

/** Hero pick line "15 min · 420 kcal · uses 2 expiring products", known parts only. */
export function heroMetaParts(parts: { minutes?: string | null; kcal?: string | null; expiring?: string | null }): string {
  return [parts.minutes, parts.kcal, parts.expiring].filter((p): p is string => !!p).join(' · ');
}

/** Entry card line: "Eggs, spinach, chicken, tomatoes and 3 more". */
export function fridgeNames(names: readonly string[], shown = 4): { head: string[]; more: number } {
  const unique = names.map((n) => n.trim()).filter((n, i, arr) => n && arr.indexOf(n) === i);
  return { head: unique.slice(0, shown), more: Math.max(0, unique.length - shown) };
}

/** Kcal bound for "Dinners under N kcal": remaining today when known and sensible, else 500. */
export function dinnerKcalBound(remaining: number | null | undefined): number {
  if (typeof remaining === 'number' && Number.isFinite(remaining) && remaining >= 200) return Math.round(remaining / 50) * 50;
  return 500;
}

/** Told whenever today's For-you answer changes (14 Dec 2026: the Tonight widget follows it). */
export function onForYouChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
