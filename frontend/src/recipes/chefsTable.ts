/**
 * The Chef's Table client (17 Nov 2026): twelve restaurant plates, Premium.
 * Photos ship with the app (Flow, one per dish); text, nutrition and the
 * budget come from /api/recipes/chefs-table.
 */

import type { ImageSourcePropType } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { STEP_PHOTO_MAP } from './chefsStepPhotos';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

export const CHEF_PHOTOS: Record<string, ImageSourcePropType> = {
  'duck-cherry': require('@/assets/chefs/duck-cherry.webp'),
  'beef-bordelaise': require('@/assets/chefs/beef-bordelaise.webp'),
  'lamb-herb-crust': require('@/assets/chefs/lamb-herb-crust.webp'),
  'pork-apple-sage': require('@/assets/chefs/pork-apple-sage.webp'),
  'cod-beurre-blanc': require('@/assets/chefs/cod-beurre-blanc.webp'),
  'salmon-fennel-citrus': require('@/assets/chefs/salmon-fennel-citrus.webp'),
  'prawns-bisque': require('@/assets/chefs/prawns-bisque.webp'),
  'risotto-milanese': require('@/assets/chefs/risotto-milanese.webp'),
  'beet-whipped-feta': require('@/assets/chefs/beet-whipped-feta.webp'),
  'gnocchi-brown-butter': require('@/assets/chefs/gnocchi-brown-butter.webp'),
  'chocolate-fondant': require('@/assets/chefs/chocolate-fondant.webp'),
  'vanilla-panna-cotta': require('@/assets/chefs/vanilla-panna-cotta.webp'),
};

export const chefPhoto = (id: string): ImageSourcePropType | null => CHEF_PHOTOS[id] ?? null;

/** One Flow photo per part (17 Nov), the part in progress: `<dish>-<part>`. */
export const STEP_PHOTOS: Record<string, ImageSourcePropType> = STEP_PHOTO_MAP;

export const stepPhoto = (dish: string, part: string): ImageSourcePropType | null => STEP_PHOTOS[`${dish}-${part}`] ?? null;

/** The kitchen's name for an ingredient line, to match the fridge: the key, `chicken_stock` → `chicken stock`. */
export const matchName = (key: string) => key.replace(/_/g, ' ');

/** Saved dishes stay on the phone (the bookmark on the dish). */
const SAVED_KEY = 'holo.chefs.saved.v1';
export async function loadSaved(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_KEY);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export async function toggleSaved(id: string): Promise<string[]> {
  const now = await loadSaved();
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
  try {
    await AsyncStorage.setItem(SAVED_KEY, JSON.stringify(next));
  } catch {
    /* the bookmark is a convenience; a failed write keeps the old state */
  }
  return next;
}

export interface ChefCard {
  id: string;
  n: number;
  category: 'meat' | 'fish' | 'vegetarian' | 'dessert';
  level: 'intermediate' | 'advanced';
  photo: string;
  serves: number;
  minutes: { prep: number; cook: number; total: number };
  parts: number;
  title: string;
  line: string;
  kcal: number;
}

export interface ChefPart {
  id: 'base' | 'sauce' | 'garnish';
  minutes: number;
  title: string;
  steps: string[];
  technique: { name: string; text: string } | null;
}

export interface ChefBudget {
  country: string;
  currency: string;
  shop_minor: number;
  per_serving_minor: number;
  priced: number;
  of: number;
  source: string;
}

export interface ChefDish extends Omit<ChefCard, 'parts'> {
  parts: ChefPart[];
  note: string | null;
  safety: { text: string; source: { title: string; url: string } } | null;
  ingredients: { key: string; grams: number; pieces: number | null; name: string; usda: string }[];
  plating: string[];
  nutrition: { kcal: number; protein_g: number; fat_g: number; carbs_g: number; source: string; counted: number; of: number; basis: string };
  budget: ChefBudget | null;
}

export type ChefResult<T> = { ok: true; data: T } | { ok: false; locked: boolean; card?: ChefCard };

const token = () => useAuthStore.getState().session?.access_token;
const langOf = (lang: string) => encodeURIComponent((lang || 'en').slice(0, 2));

export async function fetchChefsTable(lang: string): Promise<ChefResult<{ title: string; line: string; dishes: ChefCard[] }>> {
  const r = await apiClient.get<{ title: string; line: string; dishes: ChefCard[] }>(`/api/recipes/chefs-table?lang=${langOf(lang)}`, token(), false);
  return r.success && r.data ? { ok: true, data: r.data } : { ok: false, locked: false };
}

export async function fetchChefDish(id: string, lang: string, country?: string): Promise<ChefResult<ChefDish>> {
  const c = country && /^[A-Z]{2}$/.test(country) ? `&country=${country}` : '';
  const r = (await apiClient.get<ChefDish>(`/api/recipes/chefs-table/${encodeURIComponent(id)}?lang=${langOf(lang)}${c}`, token(), false)) as {
    success: boolean;
    data?: unknown;
    code?: string;
    errorCode?: string;
  };
  if (r.success && r.data) return { ok: true, data: r.data as ChefDish };
  const code = r.code ?? r.errorCode;
  return { ok: false, locked: code === 'PREMIUM_REQUIRED', card: code === 'PREMIUM_REQUIRED' ? (r.data as ChefCard | undefined) : undefined };
}

/**
 * Holo's order: the longest part starts first, the others start so every part
 * ends together. Minutes come from the recipe.
 */
export function cookOrder(parts: Pick<ChefPart, 'id' | 'minutes' | 'title'>[]): { id: string; title: string; startAt: number }[] {
  const longest = Math.max(...parts.map((p) => p.minutes));
  return [...parts].map((p) => ({ id: p.id, title: p.title, startAt: longest - p.minutes })).sort((a, b) => a.startAt - b.startAt);
}
