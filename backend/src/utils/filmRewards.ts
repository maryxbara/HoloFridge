/**
 * Free with Holo films (2 Dec 2026, Mariia: "free can have more, with very weak limits; to
 * open more they watch ads"). A Free account watches one of our short films to open a little
 * more of a capped feature. What a film opens lasts until the end of the month (or the day,
 * for a daily cap), and at most FILM_DAILY_CAP films count per day. No model is involved,
 * so nothing here costs us anything.
 *
 * The same table mirrors into the app (features/films), which adds the bonus to the limits
 * it enforces itself; the server adds it to the ones it enforces (canUseFeatureServer).
 */

import { supabase } from '../config/supabase.js';
import { logger } from './logger.js';

export const FILM_DAILY_CAP = 5;

export interface FilmFeature {
  /** What one film adds to the cap. */
  per: number;
  /** The most films can add in the window. */
  max: number;
  /**
   * Bonus window: the calendar month (UTC), today for a daily cap, or `pass` — a feature Free
   * does not have at all, opened as on Standard for 24 hours from the film.
   */
  window: 'month' | 'day' | 'pass';
}

/** How long a film opens a locked feature (window `pass`). */
export const FILM_PASS_MS = 24 * 60 * 60 * 1000;

export const FILM_FEATURES: Readonly<Record<string, FilmFeature>> = {
  'inventory.manual_add': { per: 10, max: 50, window: 'month' },
  'inventory.expiry_dates': { per: 10, max: 50, window: 'month' },
  'recipes.favorite': { per: 3, max: 12, window: 'month' },
  'recipes.custom_manual': { per: 1, max: 4, window: 'month' },
  'recipes.meal_plan': { per: 3, max: 18, window: 'month' },
  'shopping.manual_add': { per: 10, max: 40, window: 'month' },
  'recipes.open': { per: 5, max: 25, window: 'day' },
  'recipes.base_match_from_products': { per: 5, max: 25, window: 'day' },
  // 4 Dec 2026 (Mariia): Standard features with no model that Free does not have — one film
  // opens one of them for 24 hours. Family stays a plan (it brings other people in).
  'kcal.log': { per: 1, max: 1, window: 'pass' },
  'shopping.buy_again': { per: 1, max: 1, window: 'pass' },
  'inventory.just_used': { per: 1, max: 1, window: 'pass' },
  'inventory.recently_deleted': { per: 1, max: 1, window: 'pass' },
  'inventory.reorder_sections': { per: 1, max: 1, window: 'pass' },
};

const monthStart = (now: Date) => `${now.toISOString().slice(0, 7)}-01T00:00:00Z`;
/** The earlier of the month's start and a pass window ago, so a pass opened yesterday on the 30th still counts on the 1st. */
const readFrom = (now: Date) => {
  const m = monthStart(now);
  const p = new Date(now.getTime() - FILM_PASS_MS).toISOString();
  return p < m ? p : m;
};
const dayStart = (now: Date) => `${now.toISOString().slice(0, 10)}T00:00:00Z`;

interface Row {
  feature_key: string;
  amount: number;
  created_at: string;
}

async function monthRows(userId: string, now: Date): Promise<Row[]> {
  try {
    const { data, error } = await supabase
      .from('film_rewards')
      .select('feature_key, amount, created_at')
      .eq('user_id', userId)
      .gte('created_at', readFrom(now));
    if (error) {
      logger.warn({ code: error.code }, 'films.read_failed');
      return [];
    }
    return (data ?? []) as Row[];
  } catch (e) {
    // A read that fails gives no bonus; it never blocks the plan's own allowance.
    logger.warn({ err: String(e) }, 'films.read_failed');
    return [];
  }
}

export interface FilmState {
  today: number;
  cap: number;
  /** When today's films reset (next UTC midnight), ISO. */
  resetsAt: string;
  bonus: Record<string, number>;
  /** Locked features a film opened, with when each pass ends (ISO). */
  passes: Record<string, string>;
}

function shape(rows: Row[], now: Date): FilmState {
  const day = dayStart(now);
  const month = monthStart(now);
  const passFrom = new Date(now.getTime() - FILM_PASS_MS).toISOString();
  const bonus: Record<string, number> = {};
  const passes: Record<string, string> = {};
  for (const r of rows) {
    const f = FILM_FEATURES[r.feature_key];
    if (!f) continue;
    if (f.window === 'pass') {
      if (r.created_at < passFrom) continue;
      const ends = new Date(Date.parse(r.created_at) + FILM_PASS_MS).toISOString();
      if (!passes[r.feature_key] || ends > passes[r.feature_key]) passes[r.feature_key] = ends;
      bonus[r.feature_key] = 1;
      continue;
    }
    if (r.created_at < month) continue;
    if (f.window === 'day' && r.created_at < day) continue;
    bonus[r.feature_key] = Math.min(f.max, (bonus[r.feature_key] ?? 0) + r.amount);
  }
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return { today: rows.filter((r) => r.created_at >= day).length, cap: FILM_DAILY_CAP, resetsAt: next.toISOString(), bonus, passes };
}

export async function filmState(userId: string, now: Date = new Date()): Promise<FilmState> {
  return shape(await monthRows(userId, now), now);
}

/** What films have added to a feature's cap right now (0 when none, not a film feature, or a pass). */
export async function filmBonusFor(userId: string, featureKey: string, now: Date = new Date()): Promise<number> {
  const f = FILM_FEATURES[featureKey];
  if (!f || f.window === 'pass') return 0;
  return (await filmState(userId, now)).bonus[featureKey] ?? 0;
}

/** Whether a film has opened this locked feature for the next hours. */
export async function filmPassOpen(userId: string, featureKey: string, now: Date = new Date()): Promise<boolean> {
  if (FILM_FEATURES[featureKey]?.window !== 'pass') return false;
  return Boolean((await filmState(userId, now)).passes[featureKey]);
}

export type FilmGrant = { ok: true; state: FilmState } | { ok: false; reason: 'not_a_film_feature' | 'daily_cap' | 'feature_max' | 'write_failed'; state?: FilmState };

/** Record one watched film for a feature. The caller has already checked the plan is Free. */
export async function grantFilm(userId: string, featureKey: string, now: Date = new Date()): Promise<FilmGrant> {
  const f = FILM_FEATURES[featureKey];
  if (!f) return { ok: false, reason: 'not_a_film_feature' };
  const state = await filmState(userId, now);
  if (state.today >= FILM_DAILY_CAP) return { ok: false, reason: 'daily_cap', state };
  if ((state.bonus[featureKey] ?? 0) >= f.max) return { ok: false, reason: 'feature_max', state };
  const { error } = await supabase.from('film_rewards').insert({ user_id: userId, feature_key: featureKey, amount: f.per });
  if (error) {
    logger.warn({ code: error.code }, 'films.write_failed');
    return { ok: false, reason: 'write_failed', state };
  }
  return { ok: true, state: await filmState(userId, now) };
}
