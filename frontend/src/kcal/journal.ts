/**
 * Pure helpers for the kcal journal v2 (S16, Part C4). No React, no network.
 * Every number here is a sum or a comparison of values the server returned;
 * nothing is derived from food data on the device.
 */

import { localDate, shiftDate } from './helpers';
import type { FoodSource, Meal, MealSlot, Portion, UpdateMealBody, WeekDay } from './types';

export const JOURNAL_SLOTS: readonly MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner'];

// ─── Week ─────────────────────────────────────────────────────────────────────

/** Monday of the week that contains `date` (YYYY-MM-DD, device zone). */
export function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay(); // 0 = Sunday
  const back = (day + 6) % 7;
  return shiftDate(date, -back);
}

export interface WeekStats {
  /** Average over days with at least one meal; null when none. */
  average: number | null;
  /** Days with meals whose kcal ≤ target; null without a target. */
  inTarget: number | null;
  /** Days with at least one meal. */
  logged: number;
  /** Highest bar, for scaling: max(kcal of any day, target). */
  max: number;
}

export function weekStats(days: readonly WeekDay[], target: number | null): WeekStats {
  const logged = days.filter((d) => d.meals > 0);
  const total = logged.reduce((t, d) => t + d.kcal, 0);
  const average = logged.length ? Math.round(total / logged.length) : null;
  const inTarget = target == null ? null : logged.filter((d) => d.kcal <= target).length;
  const max = Math.max(target ?? 0, ...days.map((d) => d.kcal), 1);
  return { average, inTarget, logged: logged.length, max };
}

/** 0–1 bar height for one day against the week's scale. */
export function barShare(kcal: number, max: number): number {
  if (!Number.isFinite(kcal) || max <= 0) return 0;
  return Math.max(0, Math.min(1, kcal / max));
}

/** Days up to today are tappable; a future day is not. */
export function isSelectableDay(date: string, today: string = localDate()): boolean {
  return date <= today;
}

// ─── Day ──────────────────────────────────────────────────────────────────────

export interface SlotGroup {
  slot: MealSlot;
  meals: Meal[];
  /** Sum of the server's per-meal kcal. */
  kcal: number;
}

/** Every journal slot in display order, with its meals and subtotal; empty slots stay (they show "+ Add"). */
export function groupBySlot(meals: readonly Meal[]): SlotGroup[] {
  return JOURNAL_SLOTS.map((slot) => {
    const own = meals.filter((m) => m.slot === slot);
    return { slot, meals: own, kcal: Math.round(own.reduce((t, m) => t + m.kcal, 0)) };
  });
}

/** One line for a meal row: the item names (first two), else the source. */
export function mealLabel(meal: Meal, sourceLabel: string): string {
  if (meal.recipe?.title) return meal.recipe.title;
  const names = meal.items.map((i) => i.name).filter(Boolean);
  if (names.length === 0) return sourceLabel;
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
}

/** The grams / portion hint shown after the name ("· 350 g", "· 1 portion"). */
export function mealQuantity(meal: Meal, portionWord: string, gramWord = 'g'): string | null {
  if (meal.source === 'recipe') {
    const amount = meal.items[0]?.input_amount ?? 1;
    return `${amount === 0.5 ? '½' : amount === 1.5 ? '1½' : amount} ${portionWord}`;
  }
  if (meal.items.length === 1 && meal.items[0].grams > 1) return `${Math.round(meal.items[0].grams)} ${gramWord}`;
  return null;
}

/** Macro bar share eaten / target, clamped; null when no target. */
export function macroShare(eaten: number, target: number | null | undefined): number | null {
  if (target == null || target <= 0) return null;
  return Math.max(0, Math.min(1, eaten / target));
}

// ─── Edit meal ────────────────────────────────────────────────────────────────

export interface MealEdit {
  slot: MealSlot;
  /** Recipe meals only. */
  portion: Portion;
  /** New grams by item id; an item not listed keeps its grams. */
  grams: Record<string, number>;
  /** Items to leave out, by id. */
  removed: Record<string, boolean>;
}

function loggedPortion(meal: Meal): number {
  const amount = meal.items[0]?.input_amount;
  return amount != null && amount > 0 ? amount : 1;
}

/** The PATCH body for what changed, or null when nothing did. `items` lists every kept row with its grams. */
export function editedMealBody(meal: Meal, edit: Pick<MealEdit, 'slot' | 'portion' | 'grams' | 'removed'>): UpdateMealBody | null {
  const body: UpdateMealBody = {};
  if (edit.slot !== meal.slot) body.slot = edit.slot;
  if (meal.source === 'recipe') {
    if (edit.portion !== loggedPortion(meal)) body.portion = edit.portion;
  } else {
    const kept = meal.items.filter((i) => !edit.removed[i.id]);
    const changed = kept.length !== meal.items.length || kept.some((i) => edit.grams[i.id] != null && Math.abs(edit.grams[i.id] - i.grams) > 1e-9);
    if (changed) body.items = kept.map((i) => ({ id: i.id, grams: edit.grams[i.id] ?? i.grams }));
  }
  return Object.keys(body).length > 0 ? body : null;
}

/** Display-only kcal while editing: each stored figure scaled by its new amount (the S6b rule); the server recomputes on save. */
export function editedMealKcal(meal: Meal, edit: Pick<MealEdit, 'portion' | 'grams' | 'removed'>): number {
  if (meal.source === 'recipe') return Math.round((meal.kcal * edit.portion) / loggedPortion(meal));
  let total = 0;
  for (const i of meal.items) {
    if (edit.removed[i.id]) continue;
    const g = edit.grams[i.id] ?? i.grams;
    total += i.grams > 0 ? (i.kcal * g) / i.grams : i.kcal;
  }
  return Math.round(total);
}

/** Display-only macros and grams while editing: the same scale as `editedMealKcal`. */
export function editedMealMacros(
  meal: Meal,
  edit: Pick<MealEdit, 'portion' | 'grams' | 'removed'>,
): { protein_g: number; carbs_g: number; fat_g: number; grams: number } {
  if (meal.source === 'recipe') {
    const f = edit.portion / loggedPortion(meal);
    return {
      protein_g: Math.round(meal.protein_g * f),
      carbs_g: Math.round(meal.carbs_g * f),
      fat_g: Math.round(meal.fat_g * f),
      grams: 0,
    };
  }
  let protein_g = 0;
  let carbs_g = 0;
  let fat_g = 0;
  let grams = 0;
  for (const i of meal.items) {
    if (edit.removed[i.id]) continue;
    const g = edit.grams[i.id] ?? i.grams;
    const f = i.grams > 0 ? g / i.grams : 1;
    protein_g += i.protein_g * f;
    carbs_g += i.carbs_g * f;
    fat_g += i.fat_g * f;
    grams += g;
  }
  return { protein_g: Math.round(protein_g), carbs_g: Math.round(carbs_g), fat_g: Math.round(fat_g), grams };
}

// ─── Photo result ─────────────────────────────────────────────────────────────

/** "Today after this": today's server total plus the preview's server total. */
export function todayAfter(todayKcal: number, previewKcal: number): number {
  return Math.round(Math.max(0, todayKcal) + Math.max(0, previewKcal));
}

/**
 * Live macro totals for the photo result while grams chips move: each item's
 * server macros scaled by grams / estimated grams (the same rule as
 * `previewTotals` for kcal), summed. Unmatched and removed rows are skipped.
 */
export function previewMacros(
  items: readonly { idx: number; grams: number; protein_g: number; carbs_g: number; fat_g: number; db_source: FoodSource | 'ai' | 'unmatched' }[],
  grams: Record<number, number>,
  removed: Record<number, boolean> = {},
  portion = 1,
): { protein_g: number; carbs_g: number; fat_g: number } {
  let protein_g = 0;
  let carbs_g = 0;
  let fat_g = 0;
  for (const it of items) {
    if (removed[it.idx] || it.db_source === 'unmatched' || it.grams <= 0) continue;
    const f = ((grams[it.idx] ?? it.grams) * portion) / it.grams;
    protein_g += it.protein_g * f;
    carbs_g += it.carbs_g * f;
    fat_g += it.fat_g * f;
  }
  return { protein_g: Math.round(protein_g), carbs_g: Math.round(carbs_g), fat_g: Math.round(fat_g) };
}

/** A short title for the photo result: the two biggest items by grams. */
export function previewTitle(items: readonly { name: string; grams: number }[]): string {
  return [...items]
    .sort((a, b) => b.grams - a.grams)
    .slice(0, 2)
    .map((i) => i.name)
    .join(' · ');
}

export interface Pin {
  idx: number;
  /** 0–1 of the frame width / height. */
  x: number;
  y: number;
}

/**
 * Pins for recognised items. With a bbox (centre in 0–1) use it; otherwise
 * spread the items evenly along a soft diagonal inside the plate frame so
 * labels do not overlap: left-to-right, top-to-bottom, alternating sides.
 */
export function placePins(items: readonly { idx: number; bbox?: { x: number; y: number; w: number; h: number } | null }[]): Pin[] {
  const n = items.length;
  return items.map((it, i) => {
    if (it.bbox) return { idx: it.idx, x: clamp01(it.bbox.x + it.bbox.w / 2), y: clamp01(it.bbox.y + it.bbox.h / 2) };
    const y = n === 1 ? 0.5 : 0.2 + (0.6 * i) / (n - 1);
    const x = n === 1 ? 0.5 : i % 2 === 0 ? 0.3 : 0.62;
    return { idx: it.idx, x, y };
  });
}

function clamp01(v: number): number {
  return Math.max(0.08, Math.min(0.92, v));
}

/** Items of a photo preview as a saved-meal template; unmatched rows (no db_ref) are left out. */
export function templateFromPreview(items: readonly { name: string; grams: number; db_source: FoodSource | 'ai' | 'unmatched'; db_ref: string | null }[], grams: Record<number, number> = {}, idxOf: (i: number) => number = (i) => i) {
  const out: { name: string; grams: number; db_source: FoodSource; db_ref: string }[] = [];
  items.forEach((it, i) => {
    if (it.db_source === 'unmatched' || it.db_source === 'ai' || !it.db_ref) return;
    out.push({ name: it.name, grams: grams[idxOf(i)] ?? it.grams, db_source: it.db_source, db_ref: it.db_ref });
  });
  return out;
}
