/**
 * Advent with Holo (25 Nov 2026, Mariia): 1–24 December, one door a day. Each door
 * is a chapter of the Christmas story (the road to Bethlehem, the star, the Magi,
 * Holy Supper traditions) with a photo and one meaningful task that opens the
 * right place in the app. A door opens only on its own day — in the winter preview
 * too, where day 1 is the first day you open the Advent. Device only, kept per year.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

export type AdventTarget =
  | { tab: 'Home' | 'Recipes' | 'Holo' | 'ShoppingList'; params?: Record<string, unknown> }
  | { screen: 'Inventory' | 'ChristmasRecipes' | 'MealPlanWeek' | 'AcademyPath'; params?: Record<string, unknown> };

export interface AdventDoor {
  day: number;
  icon: string;
  target: AdventTarget;
}

const INV = (storage?: 'fridge' | 'freezer' | 'pantry'): AdventTarget => ({ screen: 'Inventory', params: storage ? { storage } : undefined });
const XMAS: AdventTarget = { screen: 'ChristmasRecipes' };
const LIST: AdventTarget = { tab: 'ShoppingList' };
const LEARN: AdventTarget = { screen: 'AcademyPath' };
const RESCUE: AdventTarget = { screen: 'Inventory', params: { openExpiring: true } };
const PLAN: AdventTarget = { screen: 'MealPlanWeek' };
const HOLO: AdventTarget = { tab: 'Holo' };
const GIFT: AdventTarget = { tab: 'Recipes' };
const HOME: AdventTarget = { tab: 'Home' };

/** 1 Dec 2026 (Mariia): each door is a small Christmas ritual (gift jar, orange & cinnamon, cocoa…). Day → where its task opens. Copy: advent.door_<day>_title / _story / _task / _cta; photo: advent/d<day>.jpg. */
export const ADVENT_DOORS: AdventDoor[] = [
  [INV('fridge'), 'flame-outline'], [XMAS, 'gift-outline'], [XMAS, 'nutrition-outline'], [INV('freezer'), 'cube-outline'],
  [RESCUE, 'leaf-outline'], [XMAS, 'star-outline'], [XMAS, 'cafe-outline'], [LEARN, 'book-outline'],
  [XMAS, 'sparkles-outline'], [XMAS, 'nutrition-outline'], [PLAN, 'moon-outline'], [XMAS, 'grid-outline'],
  [XMAS, 'sunny-outline'], [LIST, 'create-outline'], [HOLO, 'star-outline'], [HOME, 'diamond-outline'],
  [XMAS, 'cafe-outline'], [GIFT, 'medkit-outline'], [INV('freezer'), 'snow-outline'], [GIFT, 'musical-notes-outline'],
  [GIFT, 'cloudy-night-outline'], [INV('pantry'), 'flower-outline'], [LIST, 'checkmark-done-outline'], [XMAS, 'heart-outline'],
].map(([target, icon], i) => ({ day: i + 1, icon: icon as string, target: target as AdventTarget }));

/** The door's photo (Flow), uploaded to "Recipes Photos/advent/d<day>.jpg". */
export function adventPhotoUrl(day: number): string | null {
  const base = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/$/, '');
  return base ? `${base}/storage/v1/object/public/Recipes%20Photos/advent/d${day}.jpg` : null;
}

const DAY = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/**
 * The last door that is open today: 0 before 1 December, 24 after the 24th.
 * In the winter preview the calendar starts the day you first open it (`startedAt`),
 * so day 2 opens tomorrow, as in December.
 */
export function openUpTo(now: Date = new Date(), startedAt?: number | null): number {
  if (process.env.EXPO_PUBLIC_WINTER_PREVIEW === '1' && !(now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 14))) {
    if (!startedAt) return 1;
    return Math.max(1, Math.min(24, Math.floor((midnight(now) - midnight(new Date(startedAt))) / DAY) + 1));
  }
  const m = now.getMonth();
  if (m === 11) return Math.min(24, now.getDate());
  if (m === 0 && now.getDate() <= 14) return 24;
  return 0;
}

/** Advent is shown 1–24 December (and in the preview). */
export function adventSeason(now: Date = new Date()): boolean {
  if (process.env.EXPO_PUBLIC_WINTER_PREVIEW === '1') return true;
  // From 25 November the calendar shows, every door still locked until its own December day (26 Nov 2026, Mariia).
  return (now.getMonth() === 11 && now.getDate() <= 24) || (now.getMonth() === 10 && now.getDate() >= 25);
}

/** The year the season belongs to (January belongs to the December before). */
export const adventYear = (now: Date = new Date()) => (now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());

interface AdventState {
  year: number | null;
  done: number[];
  /** Preview only: when this device first opened the Advent. */
  startedAt: number | null;
  markDone: (day: number, year: number) => void;
  start: (at: number) => void;
}

export const useAdventStore = create<AdventState>()(
  persist(
    (set, get) => ({
      year: null,
      done: [],
      startedAt: null,
      start: (at) => {
        if (!get().startedAt) set({ startedAt: at });
      },
      markDone: (day, year) => {
        const s = get();
        const done = s.year === year ? s.done : [];
        if (done.includes(day)) return;
        set({ year, done: [...done, day].sort((a, b) => a - b) });
      },
    }),
    { name: 'holo-advent', storage: zustandStorage },
  ),
);

export function doneThisYear(state: { year: number | null; done: number[] }, now: Date = new Date()): number[] {
  return state.year === adventYear(now) ? state.done : [];
}

/** Today's door: the first open door not done yet, else the last open one. */
export function todaysDoor(done: readonly number[], now: Date = new Date(), startedAt?: number | null): number {
  const up = openUpTo(now, startedAt);
  if (up === 0) return 0;
  const today = now.getMonth() === 11 ? Math.min(24, now.getDate()) : up;
  if (!done.includes(today)) return today;
  for (let d = 1; d <= up; d++) if (!done.includes(d)) return d;
  return today;
}

/** When a closed door opens: in December its date, in the preview a number of days from now. */
export function opensIn(day: number, now: Date = new Date(), startedAt?: number | null): number {
  return Math.max(1, day - openUpTo(now, startedAt));
}
