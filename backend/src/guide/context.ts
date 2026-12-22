/**
 * Builds the GuideContext for a user from data that already exists (A8 "Data").
 * Reads only; no model call. Shopping signals the server cannot see (the list
 * total the app estimated, a favourite running low) arrive as query hints.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { getUserPlan } from '../utils/userTier.js';
import { dayRange } from '../routes/mealRoutes.js';
import { PAGE_WIDGETS, daysToExpiry, type GuideContext, type GuidePage, type Tier } from './rules.js';
import { candidateSwaps } from '../recipes/swaps.js';
import { profileAllergens } from '../utils/allergenFilter.js';

export interface GuideHints {
  /** Device local hour / weekday / tz offset (minutes west of UTC), so "after 15:00" and "Saturday" are the user's. */
  hour?: number;
  weekday?: number;
  offset?: number;
  /** Shopping page hints from the app's own state. */
  listTotal?: number | null;
  budget?: number | null;
  favourite?: string | null;
  /** Inventory page: the storage tab on screen, so the cards count what its header counts. */
  location?: string | null;
}

/**
 * Protein target in grams: the goal's own macro when set, else 1.6 g per kg of
 * body weight, else 25 % of the kcal target at 4 kcal/g. Null without a target.
 */
export function proteinTargetFor(goal: { kcal_target?: number | null; protein_g?: number | null; weight_kg?: number | string | null } | null | undefined): number | null {
  if (!goal) return null;
  if (goal.protein_g != null && Number(goal.protein_g) > 0) return Number(goal.protein_g);
  const weight = goal.weight_kg != null ? Number(goal.weight_kg) : NaN;
  if (Number.isFinite(weight) && weight > 0) return Math.round(weight * 1.6);
  if (goal.kcal_target != null && Number(goal.kcal_target) > 0) return Math.round((Number(goal.kcal_target) * 0.25) / 4);
  return null;
}

function localParts(now: Date, offsetMinutes: number): { hour: number; weekday: number; date: string } {
  const local = new Date(now.getTime() - offsetMinutes * 60000);
  return { hour: local.getUTCHours(), weekday: local.getUTCDay(), date: local.toISOString().slice(0, 10) };
}

export async function buildGuideContext(userId: string, page: GuidePage, hints: GuideHints = {}, db: any = defaultSupabase, now: Date = new Date()): Promise<GuideContext> {
  const offset = Number.isFinite(hints.offset) ? (hints.offset as number) : 0;
  const parts = localParts(now, offset);
  const hour = Number.isFinite(hints.hour) ? (hints.hour as number) : parts.hour;
  const weekday = Number.isFinite(hints.weekday) ? (hints.weekday as number) : parts.weekday;

  const tier = (await getUserPlan(userId)) as Tier;

  const { data: dismissRows } = await db.from('guide_dismissals').select('card_type, dismissed_at').eq('user_id', userId);
  const dismissals: Record<string, string> = {};
  for (const r of dismissRows ?? []) dismissals[r.card_type] = r.dismissed_at;

  const ctx: GuideContext = {
    tier,
    now: { hour, weekday },
    items: [],
    kcalTarget: null,
    kcalEaten: 0,
    likedRecipeSwap: null,
    favouriteLow: hints.favourite ? { name: String(hints.favourite).slice(0, 60) } : null,
    listTotal: hints.listTotal ?? null,
    budget: hints.budget ?? null,
    featuresOff: [],
    dismissals,
    nowIso: now.toISOString(),
  };

  const widgets = PAGE_WIDGETS[page];

  if (widgets.includes('fridge')) {
    const location = page === 'inventory' && hints.location ? hints.location : null;
    const inLocation = (q: any) => (location ? q.eq('location', location) : q);
    const [{ data: items }, { count }] = await Promise.all([
      inLocation(db.from('inventory_items').select('id, name, expiration_date').eq('user_id', userId)).not('expiration_date', 'is', null).limit(300),
      inLocation(db.from('inventory_items').select('id', { count: 'exact', head: true }).eq('user_id', userId)),
    ]);
    ctx.items = (items ?? []).map((i: any) => ({ id: i.id, name: i.name, daysToExpiry: daysToExpiry(i.expiration_date, parts.date) }));
    ctx.itemCount = typeof count === 'number' ? count : ctx.items.length;
  }

  if (widgets.includes('kcal') && tier !== 'free') {
    const { data: goal } = await db.from('user_nutrition_goal').select('kcal_target, protein_g, weight_kg').eq('user_id', userId).maybeSingle();
    ctx.kcalTarget = goal?.kcal_target ?? null;
    ctx.proteinTarget = proteinTargetFor(goal);
    if (ctx.kcalTarget != null) {
      const range = dayRange(parts.date, offset);
      if (range) {
        const { data: meals } = await db.from('meals').select('kcal, protein_g, slot').eq('user_id', userId).gte('eaten_at', range.start).lt('eaten_at', range.end);
        ctx.kcalEaten = (meals ?? []).reduce((s: number, m: any) => s + Number(m.kcal ?? 0), 0);
        ctx.proteinEaten = (meals ?? []).reduce((s: number, m: any) => s + Number(m.protein_g ?? 0), 0);
        ctx.lunchLogged = (meals ?? []).some((m: any) => m.slot === 'lunch');
      }
    }
  }

  if (widgets.includes('recipes') && tier !== 'free') {
    ctx.likedRecipeSwap = await likedRecipeSwap(userId, parts.date, db);
  }

  // Meal plan slots arrive with S21 (`planToday` stays null until then).
  ctx.planToday = null;

  if (page === 'shopping' && ctx.budget == null) {
    const { data: settings } = await db.from('user_settings').select('weekly_budget').eq('user_id', userId).maybeSingle();
    ctx.budget = settings?.weekly_budget != null ? Number(settings.weekly_budget) : null;
  }

  if (page === 'profile') {
    const { data: settings } = await db.from('user_settings').select('health_connected').eq('user_id', userId).maybeSingle();
    if (tier === 'premium' && !settings?.health_connected) ctx.featuresOff.push('health');
    if (tier !== 'free') {
      const { data: goal } = await db.from('user_nutrition_goal').select('kcal_target').eq('user_id', userId).maybeSingle();
      if (!goal) ctx.featuresOff.push('kcal');
    }
  }

  return ctx;
}

/**
 * S10: a bookmarked recipe that is one to three swappable products away, with
 * at least one safe swap in the fridge for each. Deterministic, no model.
 */
export async function likedRecipeSwap(userId: string, today: string, db: any): Promise<GuideContext['likedRecipeSwap']> {
  const { data: marks } = await db.from('recipe_bookmarks').select('recipe_id').eq('user_id', userId).order('created_at', { ascending: false }).limit(5);
  const ids = (marks ?? []).map((m: any) => m.recipe_id).filter(Boolean);
  if (!ids.length) return null;
  const [{ data: recipes }, { data: inv }, { data: settings }, { data: rules }] = await Promise.all([
    db.from('recipes_core').select('id, recipe_key, title, ingredients').in('id', ids),
    db.from('inventory_items').select('id, name, quantity, unit, expiration_date').eq('user_id', userId).limit(400),
    db.from('user_settings').select('allergies').eq('user_id', userId).maybeSingle(),
    db.from('substitution_rules').select('id, role, from_name, to_name, ratio, note_key').eq('active', true).limit(1000),
  ]);
  const allergens = profileAllergens(settings?.allergies);
  for (const r of recipes ?? []) {
    if (!Array.isArray(r.ingredients)) continue;
    const plan = candidateSwaps({ title: r.title, ingredients: r.ingredients, inventory: inv ?? [], rules: (rules ?? []).map((x: any) => ({ ...x, ratio: Number(x.ratio ?? 1) })), allergens, today });
    const missingCount = plan.swaps.length + plan.mains.length + plan.unresolved.length;
    if (plan.swaps.length >= 1 && missingCount >= 1 && missingCount <= 3 && plan.mains.length === 0 && plan.unresolved.length === 0) {
      // The library id, not the slug: RecipeDetail opens recipes by id.
      return { recipe_key: r.id, title: r.title, swaps: plan.swaps.length };
    }
  }
  return null;
}
