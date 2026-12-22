/**
 * Holo's mood, today's rituals and tonight's check-in for the iOS widgets
 * (mockup 7). The widget cannot run the app's rules, so this works them out
 * for every moment they can change before the app is opened again: tonight's
 * check-in time and each midnight, for three days, the day Holo dozes off.
 * Each moment is the app's own rule applied to the data on the device at the
 * time of writing; nothing is guessed. Text is written in the app language.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import { dayKey, inCheckinWindow, parseDay, type CheckinRow, type CheckinTime } from '@/checkin/checkin';
import { holoMood, SLEEPY_GAP_DAYS, type MoodLine } from '@/mood/holoMood';
import { RITUAL_COUNT, rituals, ritualsStatus, type Rituals } from '@/rituals/rituals';
import { SNAPSHOT_VERSION, type RhythmEntry, type RhythmSnapshot, type RhythmState } from './types';
import type { BuildOptions } from './build';

export type Translate = (key: string, params?: Record<string, unknown>) => string;

export interface RhythmSource {
  items: readonly InventoryItem[];
  /** This week's check-ins; null while they have not loaded. */
  checkins: readonly CheckinRow[] | null;
  checkinStart: CheckinTime;
  /** The Evening check-in switch (the mood line only asks when it is on). */
  checkinWanted: boolean;
  dismissals: Record<string, string>;
  lookedDay: string | null;
  /** Rescue outcomes on that day; null while unknown. */
  rescued: { day: string; count: number } | null;
}

export interface RhythmOptions extends BuildOptions {
  owner: string;
  t: Translate;
  /** A product name as the app shows it. */
  itemName: (raw: string) => string;
}

const pad = (n: number) => String(n).padStart(2, '0');

function daysApart(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000);
}

/** Now, then each check-in time and midnight still ahead, up to the check-in time of the day Holo dozes off. */
export function rhythmMoments(now: Date, start: CheckinTime): Date[] {
  const out: Date[] = [now];
  for (let d = 0; d <= SLEEPY_GAP_DAYS; d++) {
    if (d > 0) {
      const midnight = new Date(now);
      midnight.setDate(midnight.getDate() + d);
      midnight.setHours(0, 0, 0, 0);
      out.push(midnight);
    }
    const checkin = new Date(now);
    checkin.setDate(checkin.getDate() + d);
    checkin.setHours(start.hour, start.minute, 0, 0);
    if (checkin > now) out.push(checkin);
  }
  return out.sort((a, b) => a.getTime() - b.getTime());
}

function moodText(line: MoodLine | null, opts: RhythmOptions): string | null {
  if (!line) return null;
  const item = line.params?.item;
  if (item && !opts.showDetails) {
    // Show details off: the same fact as a count, without the product's name.
    const count = line.key === 'home.mood.today.more' ? (line.params?.count ?? 0) + 1 : 1;
    return opts.t('pw.mood.today_count', { count });
  }
  return opts.t(line.key, item ? { ...line.params, item: opts.itemName(item) } : line.params);
}

function statusText(r: Rituals, opts: RhythmOptions): string {
  const status = ritualsStatus(r);
  const item = status.params?.item;
  if (item && !opts.showDetails) return opts.t('home.rituals.status.all');
  return opts.t(status.key, item ? { ...status.params, item: opts.itemName(item) } : status.params);
}

function steps(r: Rituals, t: Translate): RhythmState['steps'] {
  const done = t('home.rituals.done');
  const named = (key: string, state: string | null) => (state ? `${t(key)}, ${state}` : t(key));
  return [
    { done: r.look, label: named('home.rituals.look', r.look ? done : null) },
    {
      done: r.rescue !== null,
      label: named('home.rituals.rescue', r.rescue === 'rescued' ? done : r.rescue === 'nothing' ? t('home.rituals.nothing_to_rescue') : null),
    },
    {
      done: r.checkin,
      label: named('home.rituals.checkin', r.checkin ? done : r.checkinAt ? t('home.rituals.at', { time: r.checkinAt }) : null),
    },
  ];
}

function stateAt(at: Date, src: RhythmSource, checkins: readonly CheckinRow[] | null, opts: RhythmOptions): RhythmState {
  const today = dayKey(opts.now);
  const day = dayKey(at);
  // A day that has not started has no Rescue outcomes yet; today's are known only once fetched.
  const rescuedToday = src.rescued?.day === day ? src.rescued.count : day === today ? null : 0;
  const r = rituals({ items: src.items, now: at, lookedDay: src.lookedDay, rescuedToday, checkins, checkinStart: src.checkinStart });
  const mood = holoMood({
    items: src.items,
    now: at,
    checkins,
    checkinStart: src.checkinStart,
    checkinWanted: src.checkinWanted,
    dismissals: src.dismissals,
    sleepy: daysApart(today, day) >= SLEEPY_GAP_DAYS,
    ritualsDone: r.done >= RITUAL_COUNT,
  });
  return {
    mood: mood?.mood ?? null,
    word: mood ? opts.t(`pw.mood.${mood.mood}`) : null,
    line: moodText(mood?.line ?? null, opts),
    done: r.done,
    count: opts.t('pw.rituals.count', { done: r.done }),
    status: statusText(r, opts),
    steps: steps(r, opts.t),
  };
}

function entryAt(at: Date, src: RhythmSource, opts: RhythmOptions): RhythmEntry {
  const day = dayKey(at);
  const answered = !!src.checkins?.some((row) => row.day === day);
  const checkin: RhythmEntry['checkin'] = answered ? 'answered' : inCheckinWindow(at, src.checkinStart) ? 'open' : 'later';
  const time = `${pad(src.checkinStart.hour)}:${pad(src.checkinStart.minute)}`;
  return {
    at: at.toISOString(),
    day,
    checkin,
    checkinAt: checkin === 'later' ? opts.t('home.rituals.at', { time }) : null,
    state: stateAt(at, src, src.checkins, opts),
    answered: checkin === 'open' ? stateAt(at, src, [...(src.checkins ?? []), { day, outcome: 'cooked' }], opts) : null,
  };
}

export function buildRhythmSnapshot(src: RhythmSource, opts: RhythmOptions): RhythmSnapshot {
  const { t } = opts;
  return {
    v: SNAPSHOT_VERSION,
    updatedAt: opts.now.toISOString(),
    locale: opts.locale,
    owner: opts.owner,
    copy: {
      title: t('pw.rituals.title'),
      question: t('checkin.title'),
      cooked: t('pw.checkin.cooked'),
      ateOut: t('pw.checkin.ate_out'),
      skipped: t('pw.checkin.skipped'),
      noted: t('pw.checkin.noted'),
    },
    entries: rhythmMoments(opts.now, src.checkinStart).map((at) => entryAt(at, src, opts)),
    showDetails: opts.showDetails,
    signedOut: false,
  };
}
