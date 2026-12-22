/**
 * Apply a client tap on a trainer card locally, then the route emits card.acted.
 */

import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { type ClientAction } from './contract.js';
import { LIBRARY_COLUMNS, libraryIngredients, libraryNutrition, type LibraryRecipe } from '../plan/library.js';
import { isPlanMeal, type MealSlot, type PlanMeal } from '../plan/ground.js';
import { recipeKeyOf, recipeMinutes } from '../recipes/rotation.js';

const DEFAULT_AISLE = 'pantry';

export type CardActionDetail = {
  day: string | null;
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack' | null;
  itemName: string | null;
  /** The items the client kept ticked on a shopping card. Stays in Holo; the wire carries one name at most. */
  itemNames?: string[] | null;
  /** The days the client kept ticked on a meal plan card (YYYY-MM-DD). Stays in Holo. */
  days?: string[] | null;
};

export async function applyCardActionLocally(
  userId: string,
  body: Record<string, unknown>,
  cardType: string | null,
  action: ClientAction,
  detail: CardActionDetail | null,
): Promise<void> {
  if (action === 'dismissed') return;

  if (action === 'added_to_list') {
      const fromDetail = detail?.itemName?.trim();
    const items = Array.isArray(body.items)
      ? (body.items as Array<{ name?: string; quantity?: number | null; unit?: string | null }>)
      : [];
    const all = items.map((i) => ({
      name: String(i.name ?? ''),
      quantity: i.quantity ?? 1,
      unit: i.unit ?? 'pcs',
    })).filter((i) => i.name.length > 0);
    const picked = detail?.itemNames ? new Set(detail.itemNames.map((n) => n.trim().toLowerCase())) : null;
    const names = picked
      ? all.filter((i) => picked.has(i.name.trim().toLowerCase()))
      : fromDetail
        ? [{ name: fromDetail, quantity: null, unit: null }]
        : all;
    if (names.length === 0) return;
    await addShoppingItems(userId, names);
    return;
  }

  if (action === 'saved_recipe') {
    // Recipe save is handled in the app library; card.acted carries the intent to LEGRAM.
    return;
  }

  if (action === 'added_to_plan') {
    const meal = detail?.meal ?? 'dinner';
    const days = detail?.days?.length ? detail.days : [detail?.day ?? new Date().toISOString().slice(0, 10)];
    const recipe = await libraryRecipe(body);
    await addPlanSlots(userId, days.map((date) => planMealFor(body, recipe, date, meal)));
  }
}

/** The library row a recipe card points at, so the slot gets its database nutrition; null for anything else. */
async function libraryRecipe(body: Record<string, unknown>): Promise<LibraryRecipe | null> {
  const id = typeof body.holo_recipe_id === 'string' ? body.holo_recipe_id : null;
  if (!id) return null;
  const { data, error } = await supabase.from('recipes_core').select(LIBRARY_COLUMNS).eq('id', id).maybeSingle();
  if (error) logger.warn({ code: error.code }, '[bridge] library recipe for a card could not be read');
  return (data as LibraryRecipe | null) ?? null;
}

/**
 * One v2 plan slot, the shape the week screen reads. Numbers come from the
 * library row only; a card's own kcal is never used, so a slot without a
 * library recipe shows "—".
 */
function planMealFor(body: Record<string, unknown>, recipe: LibraryRecipe | null, date: string, meal: MealSlot): PlanMeal {
  const cardTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'From your trainer';
  if (recipe) {
    const nutrition = libraryNutrition(recipe);
    return {
      version: 2, date, mealType: meal, recipeKey: recipeKeyOf(recipe), recipeTitle: cardTitle,
      ingredients: libraryIngredients(recipe, []), cost: 0, prepTime: recipeMinutes(recipe) ?? 0, calories: 0,
      nutrition, nutrition_source: nutrition ? 'db' : 'unavailable', logged_meal_id: null,
      source: 'library', recipe_id: recipe.id, image_url: recipe.image_url ?? null, cuisine: recipe.cuisine ?? null,
    };
  }
  return {
    version: 2, date, mealType: meal, recipeKey: `trainer:${cardTitle.toLowerCase()}`, recipeTitle: cardTitle,
    ingredients: [], cost: 0, prepTime: typeof body.minutes === 'number' ? body.minutes : 0, calories: 0,
    nutrition: null, nutrition_source: 'unavailable', logged_meal_id: null,
    image_url: typeof body.image_url === 'string' ? body.image_url : null,
  };
}

/**
 * Each slot goes into the weekly plan the week screen shows for that day (the
 * newest weekly plan covering it that holds v2 slots), replacing what was not
 * yet logged in that slot; a day no plan covers gets a one-day plan, as
 * generating a single day does.
 */
async function addPlanSlots(userId: string, slots: PlanMeal[]): Promise<void> {
  const dates = slots.map((s) => s.date).sort();
  const { data: plans, error } = await supabase
    .from('meal_plans')
    .select('id, start_date, end_date, meals')
    .eq('user_id', userId)
    .eq('plan_type', 'weekly')
    .lte('start_date', dates[dates.length - 1])
    .gte('end_date', dates[0])
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;

  const live = (plans ?? []).filter((p: { meals: unknown }) => Array.isArray(p.meals) && p.meals.some(isPlanMeal)) as Array<{ id: string; start_date: string; end_date: string; meals: unknown }>;
  const changed = new Map<string, unknown[]>();
  for (const slot of slots) {
    const plan = live.find((p) => p.start_date <= slot.date && p.end_date >= slot.date);
    if (!plan) {
      const { error: insertError } = await supabase.from('meal_plans').insert({
        user_id: userId, plan_type: 'weekly', start_date: slot.date, end_date: slot.date, meals: [slot], total_budget: null,
      });
      if (insertError) throw insertError;
      continue;
    }
    const meals = changed.get(plan.id) ?? (Array.isArray(plan.meals) ? [...plan.meals] : []);
    const kept = meals.filter((m) => !(isPlanMeal(m) && m.date === slot.date && m.mealType === slot.mealType && !m.logged_meal_id));
    changed.set(plan.id, [slot, ...kept]);
  }
  for (const [id, meals] of changed) {
    const { error: updateError } = await supabase.from('meal_plans').update({ meals, updated_at: new Date().toISOString() }).eq('id', id);
    if (updateError) throw updateError;
  }
}

async function addShoppingItems(
  userId: string,
  items: Array<{ name: string; quantity: number | null; unit: string | null }>,
): Promise<void> {
  const { data: existing, error: listError } = await supabase
    .from('shopping_lists')
    .select('id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (listError) throw listError;

  let listId = existing?.id as string | undefined;
  if (!listId) {
    const { data: created, error: createError } = await supabase
      .from('shopping_lists')
      .insert({ user_id: userId, name: 'Shopping List' })
      .select('id')
      .single();
    if (createError) throw createError;
    listId = created.id;
  }

  const { error: insertError } = await supabase.from('shopping_list_items').insert(
    items.map((item) => ({
      shopping_list_id: listId,
      user_id: userId,
      name: item.name,
      quantity: item.quantity ?? 1,
      unit: item.unit ?? 'pcs',
      aisle_category: DEFAULT_AISLE,
      source: 'recipe',
      is_checked: false,
    })),
  );
  if (insertError) throw insertError;
}
