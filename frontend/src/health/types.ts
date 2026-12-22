/**
 * On-device activity data (A7, B5.8). Values never leave the phone: the only
 * thing the server learns is the connected boolean (S8 `/api/consent/health/connection`).
 *
 * "Unknown is not zero": every field can be `null` (no samples) as opposed to 0
 * (an observed zero), and the summary carries when it was read so the widget
 * can show stale data differently.
 */

export type HealthSource = 'healthkit' | 'health_connect';

export interface ActivitySummary {
  /** Active energy in kcal; null when the store returned no samples. */
  activeKcal: number | null;
  /** Step count; null when the store returned no samples. */
  steps: number | null;
  workouts: { count: number; minutes: number } | null;
  source: HealthSource;
  /** Epoch ms of the read. */
  readAt: number;
  /** Some types read fine and others failed (permission or provider error). */
  partial: boolean;
}

/** One local day of the large widget's 7-day strip; `date` is YYYY-MM-DD in the device zone. */
export interface ActivityDay {
  date: string;
  summary: ActivitySummary;
}

export type HealthAvailability =
  | 'available'
  /** Android < 14 without the Health Connect app: offer the Play link. */
  | 'needs_install'
  /** iPad, simulator without HealthKit, Android without the provider, Expo Go. */
  | 'unavailable';

export interface HealthAdapter {
  readonly source: HealthSource;
  availability(): Promise<HealthAvailability>;
  /** Shows the OS prompt. HealthKit never reveals denial, so `true` only means the sheet closed. */
  requestRead(): Promise<boolean>;
  /**
   * Whether read access is still granted. `false` when the user (or Android's
   * unused-app auto-revoke) removed every permission after we connected; `null`
   * when the store cannot say (HealthKit hides read denial by design).
   */
  hasReadPermission(): Promise<boolean | null>;
  /** Sums for [start, end). */
  readRange(start: Date, end: Date): Promise<ActivitySummary>;
}

/** Values older than this count as stale (B5.8). */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

export function startOfLocalDay(now: Date): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function daysAgoStart(now: Date, days: number): Date {
  const d = startOfLocalDay(now);
  d.setDate(d.getDate() - days);
  return d;
}

/** Civil date YYYY-MM-DD in the device zone (same shape as `kcal/helpers.localDate`). */
export function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The last `count` local-day windows ending now, oldest first. Past days are
 * whole days [00:00, next 00:00); today runs to `now` so it matches the hero
 * number.
 */
export function dayRanges(now: Date, count: number): { date: string; start: Date; end: Date }[] {
  return Array.from({ length: count }, (_, i) => {
    const start = daysAgoStart(now, count - 1 - i);
    const end = i === count - 1 ? now : daysAgoStart(now, count - 2 - i);
    return { date: localDayKey(start), start, end };
  });
}

/** The seven windows the large widget draws. */
export function weekRanges(now: Date): { date: string; start: Date; end: Date }[] {
  return dayRanges(now, 7);
}

/** How many days the cache reads: this week and the one before, for the Activity report (13 Oct). */
export const CACHE_DAYS = 14;

export type ActivityState =
  | { status: 'empty' }
  /** Connected on our side, but the OS no longer grants the read; the widget offers to reconnect. */
  | { status: 'permission_lost' }
  | { status: 'data' | 'stale' | 'partial'; summary: ActivitySummary }
  | { status: 'error' };

/** Display state from a cached summary: no samples, stale, partial, or data (an observed zero counts as data). */
export function activityState(summary: ActivitySummary | null, now: number): ActivityState {
  if (!summary) return { status: 'empty' };
  const noSamples = summary.activeKcal == null && summary.steps == null && (summary.workouts == null || summary.workouts.count === 0);
  if (noSamples && !summary.partial) return { status: 'empty' };
  if (now - summary.readAt > STALE_AFTER_MS) return { status: 'stale', summary };
  if (summary.partial) return { status: 'partial', summary };
  return { status: 'data', summary };
}
