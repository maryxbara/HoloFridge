/**
 * Holo upgrade S18: Essentials · Favourites · Budget as filters on one list
 * (C6, A10) plus line origin marks.
 *
 * - Essentials = products bought on ≥ 3 days in 90 days (checked-off lines
 *   and items that entered the fridge), from `GET /api/shopping/habits`.
 * - Favourites = products used on ≥ 2 days in 90 days (meals, recipes, manual
 *   consume), from the same endpoint. Both come from what the user did; the
 *   device marks below stay as a manual override on top (8 Oct).
 * - The endpoint also suggests a weekly budget from past spend, used when the
 *   user has not set one.
 * - Holo marks = line names added from a Holo suggestion or the chat, so the
 *   row can show the `Holo` badge; `source` on the server has no such value.
 * Everything is keyed by the normalised product name.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

export type ShoppingFilterKey = 'essentials' | 'favourites' | 'budget';
export const SHOPPING_FILTERS: ShoppingFilterKey[] = ['essentials', 'favourites', 'budget'];

export function nameKey(name: string): string {
  return name.toLowerCase().trim().replace(/\s+/g, ' ');
}

export interface ShoppingLine {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  source?: string | null;
  recipe_id?: string | null;
  recipe_name?: string | null;
}

interface MarksState {
  essential: string[];
  favourite: string[];
  holo: string[];
  toggleEssential: (name: string) => void;
  toggleFavourite: (name: string) => void;
  markHolo: (names: string[]) => void;
}

const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

export const useShoppingMarksStore = create<MarksState>()(
  persist(
    (set, get) => ({
      essential: [],
      favourite: [],
      holo: [],
      toggleEssential: (name) => set({ essential: toggle(get().essential, nameKey(name)) }),
      toggleFavourite: (name) => set({ favourite: toggle(get().favourite, nameKey(name)) }),
      markHolo: (names) => {
        const keys = names.map(nameKey).filter(Boolean);
        if (!keys.length) return;
        // Keep the last 200 so the store does not grow for ever.
        set({ holo: [...new Set([...get().holo, ...keys])].slice(-200) });
      },
    }),
    { name: 'holo-shopping-marks', storage: zustandStorage, partialize: (s) => ({ essential: s.essential, favourite: s.favourite, holo: s.holo }) },
  ),
);

export interface ServerEssential {
  name: string;
  times: number;
}

export async function fetchEssentials(): Promise<ServerEssential[] | null> {
  const token = useAuthStore.getState().session?.access_token;
  if (!token) return null;
  const res = await apiClient.get<{ items: ServerEssential[] }>('/api/shopping/essentials', token, false);
  return res.success && res.data ? res.data.items ?? [] : null;
}

export interface ShoppingHabits {
  essentials: ServerEssential[];
  favourites: ServerEssential[];
  /** Major units in `currency`, median of recent weekly spend; null until two spending weeks exist. */
  weeklyBudgetSuggestion: number | null;
  currency: string;
}

export const EMPTY_HABITS: ShoppingHabits = { essentials: [], favourites: [], weeklyBudgetSuggestion: null, currency: 'USD' };

interface HabitsPayload {
  essentials?: ServerEssential[];
  favourites?: ServerEssential[];
  weekly_budget_suggestion?: number | null;
  currency?: string;
}

/** Essentials, favourites and a budget suggestion derived server-side from the user's actions. */
export async function fetchHabits(currency: string): Promise<ShoppingHabits | null> {
  const token = useAuthStore.getState().session?.access_token;
  if (!token) return null;
  const res = await apiClient.get<HabitsPayload>(`/api/shopping/habits?currency=${encodeURIComponent(currency)}`, token, false);
  if (!res.success || !res.data) return null;
  return {
    essentials: res.data.essentials ?? [],
    favourites: res.data.favourites ?? [],
    weeklyBudgetSuggestion: typeof res.data.weekly_budget_suggestion === 'number' ? res.data.weekly_budget_suggestion : null,
    currency: res.data.currency ?? currency,
  };
}

/** Device marks plus server-derived names, as normalised keys (manual first). */
export function mergeKeys(manual: readonly string[], derived: readonly ServerEssential[]): string[] {
  return [...new Set([...manual, ...derived.map((e) => nameKey(e.name))])];
}

/** Badge for a line: `holo` (suggestion / chat), `recipe` (recipe or plan), or none. */
export function badgeFor(line: Pick<ShoppingLine, 'name' | 'source' | 'recipe_id' | 'recipe_name'>, holoKeys: readonly string[], hasRecipeChip = false): 'holo' | 'recipe' | null {
  if (holoKeys.includes(nameKey(line.name))) return 'holo';
  if (line.source === 'recipe' && !hasRecipeChip) return 'recipe';
  return null;
}

/** Manual and generated quantities, kept apart in the client model (server has one `quantity`). */
export function splitQuantities(line: Pick<ShoppingLine, 'quantity' | 'source' | 'name'>, holoKeys: readonly string[]): { qty_manual: number; qty_generated: number } {
  const generated = line.source === 'recipe' || holoKeys.includes(nameKey(line.name));
  return generated ? { qty_manual: 0, qty_generated: line.quantity } : { qty_manual: line.quantity, qty_generated: 0 };
}

export interface FilterInput<T extends ShoppingLine> {
  items: T[];
  filter: ShoppingFilterKey | null;
  essentialKeys: readonly string[];
  favouriteKeys: readonly string[];
  serverEssentials: readonly ServerEssential[];
  /** Products the user keeps using, derived server-side (8 Oct). */
  serverFavourites?: readonly ServerEssential[];
  /** Line price in minor units by normalised name, when the estimate carried lines. */
  priceByKey?: ReadonlyMap<string, number>;
}

/**
 * One list, one filter. Essentials and Favourites narrow; Budget keeps every
 * line and sorts by price (unknown prices last) so the expensive ones sit on top.
 */
export function applyShoppingFilter<T extends ShoppingLine>(input: FilterInput<T>): T[] {
  const { items, filter } = input;
  if (!filter) return items;
  if (filter === 'essentials') {
    const keys = new Set(mergeKeys(input.essentialKeys, input.serverEssentials));
    return items.filter((i) => keys.has(nameKey(i.name)));
  }
  if (filter === 'favourites') {
    const keys = new Set(mergeKeys(input.favouriteKeys, input.serverFavourites ?? []));
    return items.filter((i) => keys.has(nameKey(i.name)));
  }
  const price = (i: T) => input.priceByKey?.get(nameKey(i.name));
  return [...items].sort((a, b) => {
    const pa = price(a);
    const pb = price(b);
    if (pa == null && pb == null) return 0;
    if (pa == null) return 1;
    if (pb == null) return -1;
    return pb - pa;
  });
}

/** Favourites not on the list and not at home — the week block's restock hint. */
export function favouriteToRestock(favouriteKeys: readonly string[], listNames: readonly string[], inventoryNames: readonly string[]): string | null {
  const taken = new Set([...listNames, ...inventoryNames].map(nameKey));
  return favouriteKeys.find((k) => !taken.has(k)) ?? null;
}
