/**
 * Daily summaries: one day, one scope, one summary.
 *
 * ── What this job sends, and what it still cannot ───────────────────────────
 *
 * Nutrition, and weight under the Coach space. Contract 1.1 made `protein`, `fat`, `carbs` and `meals_logged`
 * nullable while `kcal` stayed required, which is exactly the shape of what Holo
 * knows: the day's food energy is real in `daily_user_rollups.kcal`, and nothing
 * else in that summary is. The other three have no data behind them at all:
 *
 *   activity  {active_minutes, kcal, workouts}          Holo tracks no movement at
 *     all. `daily_user_rollups.kcal` is food eaten, not energy burned, and sending
 *     it as activity kcal would put a wrong number in front of a trainer.
 *   sleep     {hours, awakenings}                       No sleep data exists.
 *   weight    {weight_kg}                               Only from
 *     `coach_weight_days` (Coach space, coach_space flag): one weigh-in a day the
 *     client chose to share. Phone-only weigh-ins never reach the server.
 *
 * Activity and sleep are all-required in the contract anyway, so there is no partial
 * version of them to send: their toggles stay disabled on the Trainer screen and
 * `GRANTABLE_SCOPES` in ./links.ts refuses the scopes. When Holo Sport brings the
 * data, a builder here starts returning a payload and the scope becomes grantable;
 * nothing else on this path has to change.
 *
 * ── What may never be emitted ───────────────────────────────────────────────
 *
 * This module reads `daily_user_rollups`, `user_settings` and `coach_weight_days` and nothing else, and
 * that is the point rather than an accident. It must never read `user_events` —
 * per-event rows are the movement and meal diary that contract §3.1 refuses — and
 * never touch inventory: what is in someone's fridge is not training data and does
 * not cross the bridge in either direction, under any scope.
 */

import { settleAllChallenges } from './goalChallenge.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { SUMMARY_SCOPE, type HoloEventPayload, type Scope } from './contract.js';
import { activeLinks, linkGrants, type TrainerLink } from './links.js';
import { enqueueEvent } from './outbox.js';

export type SummaryKind = HoloEventPayload['kind'];

/** The four kinds, each under its own scope. */
const KINDS: SummaryKind[] = ['activity', 'nutrition', 'weight', 'sleep'];

/**
 * Builds one summary for one client and one day, or returns null when there is
 * nothing honest to send. A builder returns a figure or a null per field, never a
 * placeholder: the contract's objects are closed, and a zero where nobody
 * measured anything is a claim about the client rather than about the data.
 */
export type SummaryBuilder = (
  userId: string,
  date: string,
) => Promise<HoloEventPayload['summary'] | null>;

/**
 * No activity data exists in Holo. `daily_user_rollups.kcal` is food consumed,
 * which is not what `activity.kcal` means, and there is no source at all for
 * `active_minutes` or `workouts`.
 */
const buildActivity: SummaryBuilder = async () => null;

/**
 * The day's food energy and, since the kcal journal (S16), its macros.
 *
 * `daily_user_rollups.kcal` is the sum of what the client logged eating that day,
 * which is what `nutrition.kcal` means. Protein, fat and carbs are the day's
 * totals summed from the journal rows (`meals`): totals only, never a meal, a
 * food or a time, which is all `nutrition.daily_summary` grants (§3). A LEGRAM
 * macro challenge reads protein from here (20 Nov 2026). `meals_logged` is how
 * many journal rows made those totals. A day with no journal rows keeps the
 * macros null — under contract 1.1 null means "nobody has this", never zero.
 *
 * A day with no rollup row, or a row at zero, and no journal rows sends nothing
 * at all: "0 kcal" would be a statement about the client's eating instead of
 * about the data. A missing day is already how this contract says "no data".
 */
const buildNutrition: SummaryBuilder = async (userId, date) => {
  const { data, error } = await supabase
    .from('daily_user_rollups')
    .select('kcal')
    .eq('user_id', userId)
    .eq('date', date)
    .maybeSingle();

  if (error) {
    // No client data in the log line: `detail` is for a developer (§6).
    logger.warn({ err: error, date }, '[bridge] could not read the day rollup');
    return null;
  }

  const from = `${date}T00:00:00.000Z`;
  const to = new Date(Date.parse(from) + 86_400_000).toISOString();
  const { data: rows, error: mealsError } = await supabase
    .from('meals')
    .select('kcal, protein_g, fat_g, carbs_g')
    .eq('user_id', userId)
    .gte('eaten_at', from)
    .lt('eaten_at', to);
  if (mealsError) logger.warn({ code: mealsError.code, date }, '[bridge] could not read the day journal');
  const meals = (mealsError ? [] : (rows ?? [])) as { kcal: number | string; protein_g: number | string; fat_g: number | string; carbs_g: number | string }[];
  const sum = (k: 'kcal' | 'protein_g' | 'fat_g' | 'carbs_g') => meals.reduce((a, m) => a + (Number(m[k]) || 0), 0);

  const rollupKcal = Number((data as { kcal?: number | string | null } | null)?.kcal ?? 0);
  const kcal = Number.isFinite(rollupKcal) && rollupKcal > 0 ? rollupKcal : sum('kcal');
  if (!Number.isFinite(kcal) || kcal <= 0) return null;

  const macro = (k: 'protein_g' | 'fat_g' | 'carbs_g') => (meals.length > 0 ? Math.round(sum(k)) : null);
  return { kcal: Math.round(kcal), protein: macro('protein_g'), fat: macro('fat_g'), carbs: macro('carbs_g'), meals_logged: meals.length > 0 ? meals.length : null };
};

/** No sleep data exists in Holo, granted or not. */
const buildSleep: SummaryBuilder = async () => null;

/**
 * The day's weight from `coach_weight_days`, which the Coach space writes only
 * while the client shares weight.daily. Phone-only weigh-ins never get there.
 */
const buildWeight: SummaryBuilder = async (userId, date) => {
  const { data, error } = await supabase.from('coach_weight_days').select('kg').eq('user_id', userId).eq('day', date).maybeSingle();
  if (error) {
    logger.warn({ err: error, date }, '[bridge] could not read the day weight');
    return null;
  }
  const kg = Number((data as { kg?: number | string | null } | null)?.kg ?? NaN);
  return Number.isFinite(kg) && kg > 0 ? { weight_kg: Math.round(kg * 10) / 10 } : null;
};

export const SUMMARY_BUILDERS: Record<SummaryKind, SummaryBuilder> = {
  activity: buildActivity,
  nutrition: buildNutrition,
  sleep: buildSleep,
  weight: buildWeight,
};

/** `YYYY-MM-DD` for yesterday, UTC: a summary belongs to a day that has finished. */
export function yesterday(now: Date = new Date()): string {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Which summaries this link may carry for this day.
 *
 * The scope is checked before the builder runs, not after. That ordering is the
 * privacy property: a summary the client did not grant is never assembled, so
 * there is no populated object sitting in memory next to a filter that someone
 * could later get wrong. `sleep` has no special case here — it is off because it
 * was not granted, exactly like the others.
 *
 * The builders are a parameter so a test can prove the gate drops an ungranted
 * kind while the granted one goes through.
 */
export async function collectSummaries(
  link: TrainerLink,
  date: string,
  builders: Record<SummaryKind, SummaryBuilder> = SUMMARY_BUILDERS,
): Promise<Array<{ kind: SummaryKind; scope: Scope; payload: HoloEventPayload }>> {
  const out: Array<{ kind: SummaryKind; scope: Scope; payload: HoloEventPayload }> = [];

  for (const kind of KINDS) {
    const scope = SUMMARY_SCOPE[kind];
    if (!linkGrants(link, scope)) continue;

    const summary = await builders[kind](link.user_id, date);
    if (!summary) continue;

    out.push({ kind, scope, payload: { kind, date, summary } as HoloEventPayload });
  }

  return out;
}

export interface SummaryRunCounts {
  links: number;
  queued: number;
}

/**
 * One pass over every active link.
 *
 * One event per kind per day. A corrected figure is a new event for the same date
 * and the later sequence wins, so re-running this is safe — the receiver replaces
 * rather than appends (§2.5).
 */
export async function runDailySummaries(date: string = yesterday()): Promise<SummaryRunCounts> {
  // Finished macro challenges give the client's own goal back (goalChallenge.ts).
  await settleAllChallenges().catch((err) => logger.warn({ err }, '[bridge] challenges were not settled'));
  const links = await activeLinks();
  let queued = 0;

  for (const link of links) {
    if (!link.bt_link_id) continue;

    const summaries = await collectSummaries(link, date);
    for (const { kind, scope, payload } of summaries) {
      const eventId = await enqueueEvent({
        eventType: 'holo.event',
        // A summary is about the client, and Best Trainer knows them by their own
        // client id.
        aggregate: { type: 'client', id: link.bt_client_id ?? link.holo_user_ref, version: 1 },
        linkId: link.bt_link_id,
        scopes: [scope],
        payload: payload as unknown as Record<string, unknown>,
      });
      if (eventId) queued += 1;
      else logger.warn({ linkId: link.bt_link_id, kind }, '[bridge] summary could not be queued');
    }
  }

  if (queued > 0) logger.info({ links: links.length, queued, date }, '[bridge] daily summaries queued');
  return { links: links.length, queued };
}
