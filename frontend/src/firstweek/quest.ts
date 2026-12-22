/**
 * First week with Holo (Phase 1): seven small steps, each finished by doing
 * the thing once, on any day. Rules only: no AI, every plan. Pure; no store,
 * no i18n.
 *
 * A finished day is saved as `firstweek.day<N>` in the account's one-time id
 * set (`user_settings.tour_seen_steps`, through the tour store), so it holds
 * on every device and survives "Restart guide", which clears tour steps only.
 * Day 7 is finished when days 1–6 are.
 */

export const FIRST_WEEK_DAYS = 7;
const DAY_MS = 86_400_000;

/** Day 1: products added since signup. */
export const FILL_TARGET = 5;

export type QuestDayKey = 'fill' | 'meet' | 'rescue' | 'list' | 'grow' | 'cook' | 'week';

export interface QuestDay {
  day: number;
  key: QuestDayKey;
  /** The streak recipe kept for this day (days 3 and 7); it unlocks with the streak, not here. */
  rewardDay: number | null;
}

export const QUEST: readonly QuestDay[] = [
  { day: 1, key: 'fill', rewardDay: null },
  { day: 2, key: 'meet', rewardDay: null },
  { day: 3, key: 'rescue', rewardDay: 3 },
  { day: 4, key: 'list', rewardDay: null },
  { day: 5, key: 'grow', rewardDay: null },
  { day: 6, key: 'cook', rewardDay: null },
  { day: 7, key: 'week', rewardDay: 7 },
];

export const dayDoneId = (day: number): string => `firstweek.day${day}`;
export const DISMISSED_ID = 'firstweek.dismissed';

/** Days finished, from the saved ids; day 7 follows days 1–6. */
export function doneDays(seen: readonly string[]): Set<number> {
  const ids = new Set(seen);
  const done = new Set<number>();
  for (let day = 1; day < FIRST_WEEK_DAYS; day++) if (ids.has(dayDoneId(day))) done.add(day);
  if (done.size === FIRST_WEEK_DAYS - 1) done.add(FIRST_WEEK_DAYS);
  return done;
}

/** The first day not finished yet ("Day X of 7"); null once all seven are. */
export function currentDay(done: ReadonlySet<number>): number | null {
  return QUEST.find((d) => !done.has(d.day))?.day ?? null;
}

export type RowState = 'done' | 'today' | 'upcoming';

export function rowState(day: number, done: ReadonlySet<number>): RowState {
  if (done.has(day)) return 'done';
  return day === currentDay(done) ? 'today' : 'upcoming';
}

/** Within seven days of signup; false without a usable signup date. */
export function inFirstWeek(createdAtIso: string | null | undefined, now: Date = new Date()): boolean {
  const created = createdAtIso ? Date.parse(createdAtIso) : NaN;
  if (!Number.isFinite(created)) return false;
  const age = now.getTime() - created;
  return age >= 0 && age < FIRST_WEEK_DAYS * DAY_MS;
}

/** Home's "Day X of 7" card: first seven days only, until all are done or it is hidden. */
export function homeCardVisible(createdAtIso: string | null | undefined, seen: readonly string[], now: Date = new Date()): boolean {
  if (!inFirstWeek(createdAtIso, now) || seen.includes(DISMISSED_ID)) return false;
  return currentDay(doneDays(seen)) !== null;
}
