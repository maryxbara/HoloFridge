/**
 * Pure helpers for the kcal flows (A5 / B5.3). No React, no network, so they
 * are unit-tested directly.
 */

import type { Food, MealSlot, Portion } from './types';

export const PORTIONS: readonly Portion[] = [0.5, 1, 1.5];
export const GRAM_PRESETS: readonly number[] = [50, 100, 150, 200];
export const SLOTS: readonly MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/** B5.3: before 11:00 breakfast, 11:00–16:00 lunch, 16:00–21:00 dinner, otherwise snack. */
export function defaultSlot(hour: number): MealSlot {
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour < 21) return 'dinner';
  return 'snack';
}

/** Civil date YYYY-MM-DD in the device zone. */
export function localDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Shift a YYYY-MM-DD by whole days (used by the day screen's ‹ › arrows). */
export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

/** Preset list for the grams picker: 50/100/150/200 plus the serving when known (B5.4). */
export function gramPresets(food: Pick<Food, 'serving_g' | 'serving_label'>): { grams: number; label: string | null }[] {
  const presets = GRAM_PRESETS.map((grams) => ({ grams, label: null as string | null }));
  const serving = food.serving_g;
  if (serving && serving > 0 && !GRAM_PRESETS.includes(Math.round(serving))) {
    presets.push({ grams: Math.round(serving), label: food.serving_label ?? null });
    presets.sort((a, b) => a.grams - b.grams);
  }
  return presets;
}

/** Display-only preview for the picker; the server recomputes on save. */
export function previewKcal(food: Pick<Food, 'kcal_100g'>, grams: number): number | null {
  if (food.kcal_100g == null || !Number.isFinite(grams) || grams <= 0) return null;
  return Math.round((food.kcal_100g * grams) / 100);
}

export function portionLabel(portion: Portion): string {
  return portion === 0.5 ? '½' : portion === 1.5 ? '1½' : '1';
}

/** Parses a typed grams value; 0 < g ≤ 5000 as the server requires. */
export function parseGrams(text: string): number | null {
  const n = Number(String(text).replace(',', '.').trim());
  if (!Number.isFinite(n) || n <= 0 || n > 5000) return null;
  return Math.round(n * 10) / 10;
}

/**
 * Per-100 g value typed by the user. Empty means 0; comma decimals accepted;
 * the server's bounds (kcal ≤ 900, macros ≤ 100 per 100 g) are mirrored here
 * so the form can refuse before the request.
 */
export function parsePer100(text: string, max: number): number | null {
  const trimmed = String(text).trim();
  if (trimmed === '') return 0;
  const n = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.round(n * 10) / 10;
}

/** Idempotency-Key for one tap on Log meal: made once per attempt, reused on retry. */
export function newIdempotencyKey(random: () => string = fallbackRandom): string {
  return `meal-${random()}`;
}

function fallbackRandom(): string {
  // Only used when expo-crypto is not available (tests). 24 hex chars.
  let s = '';
  while (s.length < 24) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}
