/**
 * LEGRAM macro challenges, on Holo's side (20 Nov 2026).
 *
 * A trainer's `macro_goal` card carries daily kcal / protein / fat / carbs and a
 * length (1, 7 or 30 days). Nothing changes until the client taps Accept. Then:
 *   - the user_nutrition_goal row as it was is kept on the challenge,
 *   - the challenge numbers become the goal (method manual),
 *   - when the challenge ends, the earlier goal comes back — unless the client
 *     changed their goal themselves meanwhile, which always wins.
 * The trainer sees progress through the nutrition daily summaries Holo already
 * sends under `nutrition.daily_summary`; nothing extra leaves Holo.
 */
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

const GOAL_COLUMNS = 'user_id, kcal_target, protein_g, carbs_g, fat_g, method, sex, birth_year, height_cm, weight_kg, activity_level, goal_weight_kg, pace_kg_week, weight_goal_applied, updated_at';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type GoalNumbers = { kcal: number; protein_g: number; fat_g: number; carbs_g: number };

/** The challenge numbers on a macro_goal card body, or null when the card does not carry them. */
export function goalOfBody(body: Record<string, unknown>): (GoalNumbers & { days: number; title: string }) | null {
  const g = body.goal as Record<string, unknown> | null | undefined;
  if (!g || typeof g !== 'object') return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
  const kcal = n(g.kcal), protein = n(g.protein_g), fat = n(g.fat_g), carbs = n(g.carbs_g);
  if (kcal === null || protein === null || fat === null || carbs === null) return null;
  if (kcal < 800 || kcal > 6000) return null;
  const period = g.period === 'day' ? 1 : g.period === 'month' ? 30 : 7;
  const days = n(body.days) ?? period;
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 80) : 'Challenge';
  return { kcal, protein_g: protein, fat_g: fat, carbs_g: carbs, days: Math.max(1, Math.min(31, days)), title };
}

export const shiftDay = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Accept: keep the current goal, put the challenge numbers in its place, remember both. */
export async function acceptGoalChallenge(
  userId: string,
  btMessageId: string,
  body: Record<string, unknown>,
  trainerName: string | null,
  startDay: string | null,
): Promise<void> {
  const goal = goalOfBody(body);
  if (!goal) throw new Error('macro_goal card without numbers');
  const starts = startDay && DAY.test(startDay) ? startDay : new Date().toISOString().slice(0, 10);

  // A newer challenge replaces the open one: give that one's goal back first.
  await endOpenChallenges(userId, null);

  const { data: existing, error: readError } = await supabase.from('user_nutrition_goal').select(GOAL_COLUMNS).eq('user_id', userId).maybeSingle();
  if (readError) throw readError;

  const { error: insertError } = await supabase.from('trainer_goal_challenges').insert({
    user_id: userId,
    bt_message_id: btMessageId,
    title: goal.title,
    trainer_name: trainerName,
    kcal: goal.kcal,
    protein_g: goal.protein_g,
    fat_g: goal.fat_g,
    carbs_g: goal.carbs_g,
    starts_on: starts,
    days: goal.days,
    previous_goal: existing ?? null,
  });
  if (insertError) throw insertError;

  // Postgres checks NOT NULL on the proposed tuple before ON CONFLICT, so start from the stored row.
  const row = {
    ...(existing ?? {}),
    user_id: userId,
    method: 'manual',
    kcal_target: goal.kcal,
    protein_g: goal.protein_g,
    fat_g: goal.fat_g,
    carbs_g: goal.carbs_g,
    weight_goal_applied: false,
    updated_at: new Date().toISOString(),
  };
  const { error: writeError } = await supabase.from('user_nutrition_goal').upsert(row, { onConflict: 'user_id' });
  if (writeError) throw writeError;
}

type ChallengeRow = GoalNumbers & {
  id: string; user_id: string; bt_message_id: string; title: string; trainer_name: string | null;
  starts_on: string; days: number; previous_goal: Record<string, unknown> | null; ended_at: string | null;
};

/** The goal goes back only while it still holds the challenge numbers: a client's own edit wins. */
async function restore(c: ChallengeRow): Promise<void> {
  const { data: current } = await supabase.from('user_nutrition_goal').select(GOAL_COLUMNS).eq('user_id', c.user_id).maybeSingle();
  const still = current
    && Number(current.kcal_target) === c.kcal
    && Number(current.protein_g) === c.protein_g
    && Number(current.fat_g) === c.fat_g
    && Number(current.carbs_g) === c.carbs_g;
  if (still) {
    if (c.previous_goal) {
      const { error } = await supabase.from('user_nutrition_goal').upsert({ ...c.previous_goal, user_id: c.user_id, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if (error) throw error;
    } else {
      const { error } = await supabase.from('user_nutrition_goal').delete().eq('user_id', c.user_id);
      if (error) throw error;
    }
  }
  await supabase.from('trainer_goal_challenges').update({ ended_at: new Date().toISOString() }).eq('id', c.id);
}

/**
 * End challenges for one user: every open one when `today` is null (a new one
 * is starting), else only those whose last day is before `today`.
 */
export async function endOpenChallenges(userId: string, today: string | null): Promise<void> {
  const { data, error } = await supabase.from('trainer_goal_challenges').select('*').eq('user_id', userId).is('ended_at', null);
  if (error) {
    logger.warn({ code: error.code }, '[bridge] could not read open challenges');
    return;
  }
  for (const c of (data ?? []) as ChallengeRow[]) {
    const lastDay = shiftDay(c.starts_on, c.days - 1);
    if (today === null || lastDay < today) {
      try { await restore(c); } catch (err) { logger.error({ err }, '[bridge] could not end a challenge'); }
    }
  }
}

/** Daily job: end every finished challenge. */
export async function settleAllChallenges(today: string = new Date().toISOString().slice(0, 10)): Promise<number> {
  const { data, error } = await supabase.from('trainer_goal_challenges').select('user_id').is('ended_at', null);
  if (error) return 0;
  const users = [...new Set((data ?? []).map((r) => (r as { user_id: string }).user_id))];
  for (const u of users) await endOpenChallenges(u, today);
  return users.length;
}

export type ChallengeDay = { date: string; status: 'done' | 'missed' | 'today' | 'next'; kcal: number | null; protein_g: number | null };
export type ChallengeView = {
  title: string; trainerName: string | null; starts_on: string; days: number; day: number;
  goal: GoalNumbers; daysOnTarget: number; streak: number; today: { kcal: number; protein_g: number };
  calendar: ChallengeDay[];
};

/** kcal within ±10 % and protein at least 90 % — the same rule LEGRAM Coach shows the trainer. */
export const onTarget = (g: GoalNumbers, kcal: number, protein: number) =>
  Math.abs(kcal - g.kcal) <= g.kcal * 0.1 && protein >= g.protein_g * 0.9;

/** The open challenge with its day dots, from the client's own logged meals. Null when there is none. */
export async function challengeView(userId: string, today: string, offsetMinutes: number): Promise<ChallengeView | null> {
  await endOpenChallenges(userId, today);
  const { data, error } = await supabase.from('trainer_goal_challenges').select('*').eq('user_id', userId).is('ended_at', null)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error || !data) return null;
  const c = data as ChallengeRow;
  if (c.starts_on > today) return null;

  const from = new Date(Date.parse(`${c.starts_on}T00:00:00Z`) + offsetMinutes * 60_000).toISOString();
  const to = new Date(Date.parse(`${shiftDay(c.starts_on, c.days)}T00:00:00Z`) + offsetMinutes * 60_000).toISOString();
  const { data: meals } = await supabase.from('meals').select('eaten_at, kcal, protein_g').eq('user_id', userId).gte('eaten_at', from).lt('eaten_at', to);
  const byDay = new Map<string, { kcal: number; protein_g: number }>();
  for (const m of (meals ?? []) as { eaten_at: string; kcal: number | string; protein_g: number | string }[]) {
    const day = new Date(new Date(m.eaten_at).getTime() - offsetMinutes * 60_000).toISOString().slice(0, 10);
    const d = byDay.get(day) ?? { kcal: 0, protein_g: 0 };
    d.kcal += Number(m.kcal) || 0;
    d.protein_g += Number(m.protein_g) || 0;
    byDay.set(day, d);
  }
  const goal = { kcal: c.kcal, protein_g: c.protein_g, fat_g: c.fat_g, carbs_g: c.carbs_g };
  const calendar: ChallengeDay[] = Array.from({ length: c.days }, (_, i) => {
    const date = shiftDay(c.starts_on, i);
    const d = byDay.get(date);
    const kcal = d ? Math.round(d.kcal) : null;
    const protein = d ? Math.round(d.protein_g) : null;
    const status: ChallengeDay['status'] = date === today ? 'today' : date > today ? 'next'
      : d && onTarget(goal, d.kcal, d.protein_g) ? 'done' : 'missed';
    return { date, status, kcal, protein_g: protein };
  });
  let streak = 0;
  for (const d of calendar.filter((x) => x.date < today).reverse()) {
    if (d.status !== 'done') break;
    streak += 1;
  }
  const todayTotals = byDay.get(today) ?? { kcal: 0, protein_g: 0 };
  return {
    title: c.title,
    trainerName: c.trainer_name,
    starts_on: c.starts_on,
    days: c.days,
    day: calendar.findIndex((d) => d.date === today) + 1 || c.days,
    goal,
    daysOnTarget: calendar.filter((d) => d.status === 'done').length,
    streak,
    today: { kcal: Math.round(todayTotals.kcal), protein_g: Math.round(todayTotals.protein_g) },
    calendar,
  };
}
