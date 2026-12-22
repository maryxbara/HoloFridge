/**
 * Coach space reads and writes, with the service role. Every query is scoped to
 * the signed-in user; a training day of someone else is "not found".
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { activeLink } from '../bridge/links.js';
import { addToShoppingList } from '../bridge/materialise.js';
import type { PlanRow, TrainingDayRow } from './plan.js';

export interface CoachLink {
  trainerName: string | null;
  scopes: string[];
}

export interface SetRow {
  item_id: string;
  set_index: number;
  kg: number | null;
  reps: number | null;
  /** Read back only; saveSet stamps it. */
  done_at?: string | null;
}

export interface CoachStore {
  link(userId: string): Promise<CoachLink | null>;
  plans(userId: string): Promise<PlanRow[]>;
  trainingDays(userId: string): Promise<TrainingDayRow[]>;
  sets(userId: string, dayId: string): Promise<SetRow[]>;
  saveSet(userId: string, dayId: string, set: SetRow): Promise<void>;
  markDone(userId: string, dayId: string, at: string): Promise<void>;
  saveWeight(userId: string, day: string, kg: number): Promise<void>;
  fridgeNames(userId: string): Promise<string[]>;
  listNames(userId: string): Promise<string[]>;
  addToList(userId: string, names: string[]): Promise<void>;
  /** The next planned session the trainer booked (coach_sessions), or null. Optional for test fakes. */
  nextSession?(userId: string, fromIso: string): Promise<{ title: string; startsAt: string; durationMin: number } | null>;
}

export function createCoachStore(db: any = defaultSupabase): CoachStore {
  const rows = async <T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as T[];
  };
  return {
    async link(userId) {
      const link = await activeLink(userId);
      return link ? { trainerName: link.trainer_name, scopes: link.scopes_granted ?? [] } : null;
    },
    plans: (userId) =>
      rows<PlanRow>(db.from('pending_plans').select('id, status, received_at, decided_at, envelope').eq('user_id', userId).neq('status', 'declined').order('received_at', { ascending: false }).limit(20)),
    async nextSession(userId, fromIso) {
      // Before the coach_sessions migration the table is missing: no session, never an error.
      const { data, error } = await db.from('coach_sessions').select('title, starts_at, duration_min')
        .eq('user_id', userId).eq('status', 'planned').gte('starts_at', fromIso).order('starts_at', { ascending: true }).limit(1).maybeSingle();
      if (error || !data) return null;
      return { title: data.title, startsAt: data.starts_at, durationMin: data.duration_min };
    },
    trainingDays: (userId) =>
      rows<TrainingDayRow>(db.from('training_plan_days').select('id, pending_plan_id, day_index, date, title, items, status, done_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(200)),
    sets: (userId, dayId) =>
      rows<SetRow>(db.from('coach_workout_sets').select('item_id, set_index, kg, reps, done_at').eq('user_id', userId).eq('training_day_id', dayId)),
    async saveSet(userId, dayId, set) {
      const { error } = await db
        .from('coach_workout_sets')
        .upsert({ user_id: userId, training_day_id: dayId, item_id: set.item_id, set_index: set.set_index, kg: set.kg, reps: set.reps, done_at: new Date().toISOString() }, { onConflict: 'training_day_id,item_id,set_index' });
      if (error) throw error;
    },
    async markDone(userId, dayId, at) {
      const { error } = await db.from('training_plan_days').update({ status: 'done', done_at: at }).eq('user_id', userId).eq('id', dayId);
      if (error) throw error;
    },
    async saveWeight(userId, day, kg) {
      const { error } = await db.from('coach_weight_days').upsert({ user_id: userId, day, kg, updated_at: new Date().toISOString() }, { onConflict: 'user_id,day' });
      if (error) throw error;
    },
    fridgeNames: async (userId) => (await rows<{ name: string }>(db.from('inventory_items').select('name').eq('user_id', userId).limit(500))).map((r) => r.name),
    /** Items carry no user_id; they belong to the user through their lists (as in shoppingRoutes). */
    async listNames(userId) {
      const ids = (await rows<{ id: string }>(db.from('shopping_lists').select('id').eq('user_id', userId).limit(1000))).map((l) => l.id);
      if (!ids.length) return [];
      return (await rows<{ name: string }>(db.from('shopping_list_items').select('name').in('shopping_list_id', ids).eq('is_checked', false).limit(500))).map((r) => r.name);
    },
    addToList: (userId, names) => addToShoppingList(userId, names.map((name) => ({ name, quantity: 1, unit: 'pcs' }))),
  };
}
