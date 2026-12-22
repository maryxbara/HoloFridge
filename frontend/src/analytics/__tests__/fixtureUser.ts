/**
 * The fixture user every Analytics test reads (12 Oct): one week of fridge,
 * shopping, recipe and meal records ending Monday 12 Oct 2026, and the week
 * before it. Hand-counted numbers are in the comments; the tests assert them.
 */

import { computeAnalytics, type AnalyticsEvent, type KcalInput, type SavedRollup } from '../summary';
import type { MealSummary } from '@/kcal/types';

export const NOW = new Date(2026, 9, 12, 15, 0);
const at = (day: number, month = 9) => new Date(2026, month, day, 12).toISOString();

export const EVENTS: AnalyticsEvent[] = [
  // This week (6–12 Oct): used Milk, Eggs (twice), Tomatoes, Cheese → 4 products.
  { event_type: 'inventory_consumed', occurred_at: at(8), product_name: 'Milk', quantity_g: 1000, metadata: { qty: 1, unit: 'l' } },
  { event_type: 'inventory_consumed', occurred_at: at(9), product_name: 'Eggs', quantity_g: 360, metadata: { qty: 6, unit: 'pcs' } },
  { event_type: 'inventory_consumed', occurred_at: at(10), product_name: 'eggs', quantity_g: 240, metadata: { qty: 4, unit: 'pcs' } },
  { event_type: 'inventory_consumed', occurred_at: at(11), product_name: 'Tomatoes', quantity_g: 500, near_expiry: true },
  { event_type: 'inventory_consumed', occurred_at: at(12), product_name: 'Cheese', quantity_g: 200 },
  // Wasted Lemons (expired, Thu 8) and Bananas (thrown away, Sun 11) → 2; 4 of 6 used = 67%.
  { event_type: 'item_expired_removed', occurred_at: at(8), product_name: 'Lemons', quantity_g: 200, metadata: { qty: 200, unit: 'g' } },
  { event_type: 'item_discarded', occurred_at: at(11), product_name: 'Bananas', quantity_g: 1200, metadata: { qty: 1.2, unit: 'kg' } },
  // Bought 4 (Bananas twice), 3 of them from the list; no prices.
  { event_type: 'inventory_added', occurred_at: at(6), product_name: 'Bananas', metadata: { source: 'shopping_list' } },
  { event_type: 'inventory_added', occurred_at: at(7), product_name: 'Lime', metadata: { source: 'shopping_list' } },
  { event_type: 'inventory_added', occurred_at: at(7), product_name: 'Oranges', metadata: { source: 'other' } },
  { event_type: 'inventory_added', occurred_at: at(9), product_name: 'Bananas', metadata: { source: 'shopping_list' } },
  // Cooked 2, 4 servings, 1 from the fridge.
  { event_type: 'recipe_cooked', occurred_at: at(6), recipe_id: 'r1', recipe_name: 'Salmon & veg', servings: 2, metadata: { from_fridge: true } },
  { event_type: 'recipe_cooked', occurred_at: at(9), recipe_id: 'r2', recipe_name: 'Chickpea bowl', servings: 2, metadata: { from_fridge: false } },

  // The week before (29 Sep – 5 Oct): used 2, wasted 3 → 40%; bought 1 with no source; cooked 1 with no marker.
  { event_type: 'inventory_consumed', occurred_at: at(1), product_name: 'Milk' },
  { event_type: 'inventory_consumed', occurred_at: at(2), product_name: 'Bread' },
  { event_type: 'item_discarded', occurred_at: at(3), product_name: 'Spinach' },
  { event_type: 'item_expired_removed', occurred_at: at(4), product_name: 'Lemons' },
  { event_type: 'item_discarded', occurred_at: at(5), product_name: 'Yogurt' },
  { event_type: 'inventory_added', occurred_at: at(30, 8), product_name: 'Milk' },
  { event_type: 'recipe_cooked', occurred_at: at(2), recipe_id: 'r3', recipe_name: 'Omelette', servings: 1 },
];

export const ROLLUPS: SavedRollup[] = [{ date: '2026-10-11', saved_waste_base: 4.5 }];

const totals = (kcal: number) => ({ kcal, protein_g: (kcal * 0.18) / 4, carbs_g: (kcal * 0.52) / 4, fat_g: (kcal * 0.3) / 9 });

// This week: 6 logged days averaging 1 380 kcal against 1 400; on track (±140) on 4 of them.
const CURRENT_DAYS = [1300, 1450, 1600, 1250, 1390, 1290, 0];
const CURRENT_MEALS = [2, 3, 3, 2, 3, 2, 0];
export const KCAL_CURRENT: MealSummary = {
  from: '2026-10-06',
  to: '2026-10-12',
  days: 7,
  logged_days: 6,
  meals: 15,
  totals: totals(8280),
  per_day: totals(1380),
  daily: CURRENT_DAYS.map((kcal, i) => ({ date: `2026-10-${String(6 + i).padStart(2, '0')}`, kcal, meals: CURRENT_MEALS[i] })),
  target: 1400,
};

// The week before: 5 logged days averaging 1 500.
const PREV_DATES = ['2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05'];
const PREV_DAYS = [1500, 1600, 1400, 1500, 1500, 0, 0];
export const KCAL_PREVIOUS: MealSummary = {
  from: PREV_DATES[0],
  to: PREV_DATES[6],
  days: 7,
  logged_days: 5,
  meals: 12,
  totals: totals(7500),
  per_day: totals(1500),
  daily: PREV_DAYS.map((kcal, i) => ({ date: PREV_DATES[i], kcal, meals: kcal ? 2 : 0 })),
  target: 1400,
};

export const KCAL_READY: KcalInput = { status: 'ready', current: KCAL_CURRENT, previous: KCAL_PREVIOUS };

export function fixtureAnalytics(kcal: KcalInput = KCAL_READY) {
  return computeAnalytics({ period: 'week', now: NOW, events: EVENTS, rollups: ROLLUPS, kcal });
}
