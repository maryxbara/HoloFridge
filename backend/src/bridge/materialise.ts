/**
 * Accept and decline: the only two ways an offer stops being an offer.
 *
 * Nothing in this file runs before the client taps. Up to that point a plan lives
 * in `pending_plans` and nowhere else — contract §7, "No writing into someone's
 * app" — and the detail screen says so in as many words.
 *
 * On accept the envelope is turned into the tables Holo already has: a meal plan
 * into `meal_plans.meals` with its shopping items in the client's list, a training
 * plan into `training_plan_days`. On decline nothing is written at all.
 */

import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { activeLink, type TrainerLink } from './links.js';
import { enqueueEvent } from './outbox.js';
import { type PlanContentEnvelope, type Scope } from './contract.js';

export interface PendingPlan {
  id: string;
  user_id: string;
  trainer_link_id: string | null;
  bt_plan_version_id: string;
  bt_plan_id: string;
  bt_plan_version: number;
  envelope: PlanContentEnvelope;
  content_hash: string;
  status: 'pending' | 'accepted' | 'declined';
  received_at: string;
  decided_at: string | null;
  decline_reason: string | null;
}

export type DecideResult =
  | { ok: true; plan: PendingPlan }
  | { ok: false; status: number; code: string; detail: string };

/**
 * The shopping aisle a trainer's food item lands in.
 *
 * The envelope says what the food is and how much of it, not which aisle it is
 * sold in, and there is nothing to map from — `ref_id` points at Best Trainer's
 * library and §1.1 forbids resolving it. `pantry` is the documented catch-all:
 * migration 20260110020000 normalised every `other` to it and the column comment
 * lists the six valid values, of which `other` is not one.
 */
const DEFAULT_AISLE = 'pantry';

/**
 * Claim the transition, so a double-tapped button decides once.
 *
 * The status moves before anything is written, and the update is conditional on
 * the row still being `pending`. Two concurrent accepts therefore race in the
 * database and exactly one wins; the loser gets `conflict` and no second copy of
 * the plan is built.
 */
async function claim(
  userId: string,
  planId: string,
  to: 'accepted' | 'declined',
  reason: string | null,
): Promise<DecideResult> {
  const { data, error } = await supabase
    .from('pending_plans')
    .update({ status: to, decided_at: new Date().toISOString(), decline_reason: reason })
    .eq('id', planId)
    .eq('user_id', userId)
    .eq('status', 'pending')
    .select('*')
    .maybeSingle();

  if (error) {
    logger.error({ err: error, planId }, '[bridge] could not claim plan decision');
    return { ok: false, status: 500, code: 'decision_failed', detail: 'Could not save your answer' };
  }
  if (!data) {
    // Either it is not this client's plan, or it was already answered. Both are
    // the same 409 from here: re-read state, the aggregate moved (§6).
    return { ok: false, status: 409, code: 'conflict', detail: 'This plan has already been answered' };
  }
  return { ok: true, plan: data as PendingPlan };
}

/** Put a claimed row back, so a failed materialisation leaves an offer, not a lie. */
async function unclaim(planId: string): Promise<void> {
  const { error } = await supabase
    .from('pending_plans')
    .update({ status: 'pending', decided_at: null, decline_reason: null })
    .eq('id', planId);
  if (error) logger.error({ err: error, planId }, '[bridge] could not roll back a plan decision');
}

/**
 * Accept a plan.
 *
 * Order matters: claim, build, then announce. Claiming first makes the decision
 * single. Building second means a failure half way leaves the offer standing
 * rather than an accepted plan with nothing behind it. Announcing last means the
 * trainer is never told the client accepted something that was not written.
 */
export async function acceptPlan(userId: string, planId: string): Promise<DecideResult> {
  const link = await activeLink(userId);
  if (!link) {
    return { ok: false, status: 403, code: 'not_linked', detail: 'There is no trainer linked' };
  }

  const claimed = await claim(userId, planId, 'accepted', null);
  if (!claimed.ok) return claimed;
  const plan = claimed.plan;

  try {
    if (plan.envelope.type === 'meal') {
      await buildMealPlan(userId, plan.envelope);
    } else {
      await buildTrainingDays(userId, plan.id, plan.envelope);
    }
  } catch (err) {
    logger.error({ err, planId }, '[bridge] could not materialise an accepted plan');
    await unclaim(planId);
    return { ok: false, status: 500, code: 'materialise_failed', detail: 'Could not add the plan' };
  }

  await announce(link, plan, 'accepted', null);
  return { ok: true, plan };
}

/**
 * Decline a plan. Nothing is written anywhere, which is the whole point of an
 * offer, and the client's reason travels as their own words or as null.
 */
export async function declinePlan(
  userId: string,
  planId: string,
  reason: string | null,
): Promise<DecideResult> {
  const link = await activeLink(userId);
  if (!link) {
    return { ok: false, status: 403, code: 'not_linked', detail: 'There is no trainer linked' };
  }

  const trimmed = reason?.trim() ? reason.trim().slice(0, 280) : null;
  const claimed = await claim(userId, planId, 'declined', trimmed);
  if (!claimed.ok) return claimed;

  await announce(link, claimed.plan, 'declined', trimmed);
  return { ok: true, plan: claimed.plan };
}

/**
 * Queue the client's answer for delivery.
 *
 * `content_hash` says which content was answered, so an answer to a superseded
 * version can be told apart from an answer to the current one (§2.2). The scope
 * is the one the plan travelled under: the answer is authorised by the same grant
 * that allowed the offer.
 */
async function announce(
  link: TrainerLink,
  plan: PendingPlan,
  decision: 'accepted' | 'declined',
  reason: string | null,
): Promise<void> {
  const scope: Scope = plan.envelope.type === 'meal' ? 'meal_plan.write' : 'training_plan.write';
  const at = plan.decided_at ?? new Date().toISOString();

  const eventId = await enqueueEvent({
    eventType: decision === 'accepted' ? 'plan.accepted' : 'plan.declined',
    aggregate: { type: 'plan', id: plan.bt_plan_id, version: plan.bt_plan_version },
    linkId: link.bt_link_id,
    scopes: [scope],
    payload: {
      plan_version_id: plan.bt_plan_version_id,
      content_hash: plan.content_hash,
      holo_user_ref: link.holo_user_ref,
      ...(decision === 'accepted' ? { accepted_at: at } : { declined_at: at, reason }),
    },
  });

  if (!eventId) {
    // The client's answer is recorded here either way. A queue row that could not
    // be written means the trainer has not been told yet, which the poller and the
    // trainer's own screen will surface — it is not a reason to undo the answer.
    logger.error({ planId: plan.id, decision }, '[bridge] answer saved but not queued for delivery');
  }
}

/* ── Meal plans ──────────────────────────────────────────────────────────── */

interface HoloMeal {
  date: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  recipeId?: string;
  recipeTitle: string;
  ingredients: Array<{ name: string; quantity: number; unit: string; category: string }>;
  cost: number;
  prepTime: number;
  calories: number;
}

/** `YYYY-MM-DD`, `offset` days from today, in UTC. */
function dayFromToday(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/**
 * Turn a meal envelope into a Holo meal plan.
 *
 * Two things the envelope does not carry have to be decided here:
 *
 * **Dates.** An envelope has days, not dates — "Day A", not "the 18th" (§1.2).
 * `meal_plans` needs a start and an end and every meal needs a date, so the days
 * are laid out consecutively from the day the client accepted. That is the only
 * reading that does not invent an intention the trainer did not express.
 *
 * **Recipes.** `meal_plan_recipes` is not used and cannot be: its `recipe_id` is
 * a foreign key into Holo's own `recipes`, and the envelope's `ref_id` points at
 * Best Trainer's food library, which §1.1 says Holo must not resolve — the
 * snapshot is the truth. So the plan lives entirely in `meals`, which is where the
 * app reads it from anyway.
 */
async function buildMealPlan(userId: string, envelope: PlanContentEnvelope): Promise<void> {
  const meals: HoloMeal[] = [];
  const shopping: Array<{ name: string; quantity: number; unit: string }> = [];

  envelope.days.forEach((day, index) => {
    const date = dayFromToday(index);

    // Items sharing a slot on the same day are one meal, in the order given (§1.2).
    // A `null` slot has no meal to belong to, so it is filed as a snack rather
    // than dropped — it is food the trainer meant the client to eat.
    const bySlot = new Map<HoloMeal['mealType'], typeof day.items>();
    for (const item of day.items) {
      if (item.kind !== 'food') continue;
      const slot = item.nutrition.meal ?? 'snack';
      const existing = bySlot.get(slot);
      if (existing) existing.push(item);
      else bySlot.set(slot, [item]);
    }

    for (const [mealType, items] of bySlot) {
      meals.push({
        date,
        mealType,
        // No recipe id: this is the trainer's food list, not a Holo recipe.
        recipeTitle: items.map((i) => i.snapshot.title).join(', '),
        ingredients: items.map((i) => ({
          name: i.snapshot.title,
          quantity: i.nutrition.grams ?? 0,
          unit: 'g',
          category: DEFAULT_AISLE,
        })),
        // Unknown, and left at zero rather than guessed. The trainer sent food and
        // macros, not prices or prep times.
        cost: 0,
        prepTime: 0,
        // The trainer's own numbers, for the portion given — never recomputed.
        calories: Math.round(items.reduce((sum, i) => sum + (i.nutrition.kcal ?? 0), 0)),
      });

      for (const item of items) {
        shopping.push({
          name: item.snapshot.title,
          quantity: item.nutrition.grams ?? 1,
          unit: 'g',
        });
      }
    }
  });

  const dayCount = Math.max(envelope.days.length, 1);
  const { error } = await supabase.from('meal_plans').insert({
    user_id: userId,
    // The column allows 'weekly' or 'monthly' only. A plan of a week or less is
    // weekly; anything longer is filed as monthly, which is the wider of the two.
    plan_type: dayCount <= 7 ? 'weekly' : 'monthly',
    start_date: dayFromToday(0),
    end_date: dayFromToday(dayCount - 1),
    meals,
    total_budget: null,
  });
  if (error) throw error;

  await addToShoppingList(userId, shopping);
}

/**
 * Put the plan's food on the client's shopping list.
 *
 * Uses their existing list, and creates one only if they have none — a second
 * list would be invisible to a screen that reads the first.
 *
 * `source` is `recipe`: the six values the column's CHECK allows describe how an
 * item was added, and "came from a plan rather than being typed in" is the one
 * that means. A `trainer_plan` value would be more accurate and is worth adding
 * when something needs to tell the two apart.
 */
export async function addToShoppingList(
  userId: string,
  items: Array<{ name: string; quantity: number; unit: string }>,
): Promise<void> {
  if (items.length === 0) return;

  const { data: existing, error: listError } = await supabase
    .from('shopping_lists')
    .select('id')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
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

  const { error } = await supabase.from('shopping_list_items').insert(
    items.map((item) => ({
      shopping_list_id: listId,
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      aisle_category: DEFAULT_AISLE,
      source: 'recipe',
      is_checked: false,
    })),
  );
  if (error) throw error;
}

/* ── Training plans ──────────────────────────────────────────────────────── */

/**
 * Turn a training envelope into `training_plan_days`.
 *
 * One row per day, in the order the trainer wrote them. `date` stays null: a
 * training plan is a list of days, and which calendar day each one falls on is the
 * client's to choose.
 *
 * `items` is the day's items exactly as they arrived. The snapshot is what the
 * screen renders — names and videos change in the trainer's library and a plan
 * must not change under the client (§1.1).
 */
async function buildTrainingDays(
  userId: string,
  pendingPlanId: string,
  envelope: PlanContentEnvelope,
): Promise<void> {
  if (envelope.days.length === 0) return;

  const { error } = await supabase.from('training_plan_days').upsert(
    envelope.days.map((day, index) => ({
      user_id: userId,
      pending_plan_id: pendingPlanId,
      day_index: index,
      date: null,
      title: day.title,
      items: day.items,
      status: 'planned' as const,
    })),
    { onConflict: 'pending_plan_id,day_index' },
  );
  if (error) throw error;
}
