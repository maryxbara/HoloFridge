/** Shared fixtures for the S21 meal plan tests (not a test file). */

import { PLAN_DAYS } from '../../src/ai/schemas/mealPlanWeek';

export function slot(title: string, ingredients?: { name: string; name_en: string; grams: number; inventory_item_id: string | null }[]) {
  return { title, minutes: 20, ingredients: ingredients ?? [{ name: 'Яйця', name_en: 'eggs', grams: 120, inventory_item_id: null }] };
}

export function validWeek() {
  return {
    days: Array.from({ length: PLAN_DAYS }, (_, day) => ({
      day,
      breakfast: slot(`Breakfast ${day}`),
      lunch: slot(`Lunch ${day}`),
      dinner: slot(`Dinner ${day}`),
    })),
  };
}
