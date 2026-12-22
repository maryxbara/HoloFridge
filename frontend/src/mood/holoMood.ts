/**
 * Living Holo (mockup 6): the header Holo's mood and the one line under the
 * Home header, built on the device from the fridge, this week's check-ins and
 * the days the app was opened. Rule-based, no AI; every number in the line is
 * a count of real items.
 *
 * - sleepy: the first Home visit after 3+ calendar days away (overrides all).
 * - watchful: something ends today.
 * - calm: something ends within the Rescue mission's window (two days), or
 *   nothing does but tonight's check-in is still open.
 * - glowing: nothing ends within the window, and the check-in is answered or
 *   its time has not come; or all three of today's rituals are done and
 *   nothing ends today. The line keeps saying what is true of the fridge.
 *
 * Holo's day (Holo feels real, Phase 3 B), Home only (`homeMood`; the phone
 * widgets keep `holoMood`): from 23:00 to 05:59 he is asleep whatever the
 * mood, until a tap wakes him. Only something ending today keeps its line;
 * otherwise the fridge is safe till morning. A sleepy gap seen at night waits
 * for the day. From 06:00 to 11:59 the calm line is the morning one.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import { daysLeft, rescueItems } from '@/rescue/mission';
import { inCheckinWindow, parseDay, type CheckinRow, type CheckinTime } from '@/checkin/checkin';
import { checkinEntryCard } from '@/checkin/entry';

export type HoloMood = 'glowing' | 'calm' | 'watchful' | 'sleepy';
export type HomeMood = HoloMood | 'asleep';

export type DayPart = 'night' | 'morning' | 'day';

export const MORNING_FROM_HOUR = 6;
export const MORNING_UNTIL_HOUR = 12;
export const NIGHT_FROM_HOUR = 23;

export function dayPart(now: Date): DayPart {
  const hour = now.getHours();
  if (hour >= NIGHT_FROM_HOUR || hour < MORNING_FROM_HOUR) return 'night';
  return hour < MORNING_UNTIL_HOUR ? 'morning' : 'day';
}

/** The greeting's part of the day, the way Home greets: "Good night" from 00:00 until MORNING_FROM_HOUR. */
export function greetingPart(hour: number): 'night' | 'morning' | 'afternoon' | 'evening' {
  if (hour < MORNING_FROM_HOUR) return 'night';
  if (hour < 12) return 'morning';
  return hour < 18 ? 'afternoon' : 'evening';
}

/** Until the next 06:00, 12:00 or 23:00. */
export function msUntilDayPartChange(now: Date): number {
  const at = (hour: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour).getTime();
  const next = [MORNING_FROM_HOUR, MORNING_UNTIL_HOUR, NIGHT_FROM_HOUR, 24 + MORNING_FROM_HOUR].map(at).find((t) => t > now.getTime())!;
  return next - now.getTime();
}

export interface MoodLine {
  key: string;
  params?: { item?: string; count?: number };
  /** The guide's "Here's what I'd do now" sheet, or tonight's check-in. */
  action: 'sheet' | 'checkin';
}

export interface MoodState {
  mood: HoloMood;
  /** Null when there is nothing true to say yet: the line is hidden. */
  line: MoodLine | null;
}

export interface HomeMoodState {
  mood: HomeMood;
  line: MoodLine | null;
}

export interface MoodInput {
  items: readonly InventoryItem[];
  now: Date;
  /** This week's check-ins; null while they have not loaded. */
  checkins: readonly CheckinRow[] | null;
  checkinStart: CheckinTime;
  /** The Evening check-in switch. */
  checkinWanted: boolean;
  /** The guide's dismissals; a dismissed check-in entry counts as answered. */
  dismissals: Record<string, string>;
  sleepy: boolean;
  /** All three of today's rituals are done (Today with Holo). */
  ritualsDone?: boolean;
}

/** Something ends today, or tonight's check-in is open: Holo keeps an amber dot until a tap. */
export function isUrgentLine(line: MoodLine | null): boolean {
  return !!line && (line.key.startsWith('home.mood.today.') || line.action === 'checkin');
}

/** The same line on the same day; a new item, count or day is a new line. */
export function moodLineId(line: MoodLine, day: string): string {
  return [day, line.key, line.params?.item ?? '', line.params?.count ?? ''].join('|');
}

/** Calendar days between two opens that make Holo doze off (Monday → Thursday). */
export const SLEEPY_GAP_DAYS = 3;

/** `awake`: a tap woke him tonight; he stays awake until Home is left. */
export function homeMood(input: MoodInput & { awake?: boolean }): HomeMoodState | null {
  const part = dayPart(input.now);
  if (part === 'night' && !input.awake) {
    const state = holoMood({ ...input, sleepy: false });
    if (state?.mood === 'watchful') return { mood: 'asleep', line: state.line };
    return { mood: 'asleep', line: input.items.length > 0 ? { key: 'home.mood.asleep', action: 'sheet' } : null };
  }
  const state = holoMood(input);
  if (part === 'morning' && state?.line?.key === 'home.mood.glowing') return { ...state, line: { key: 'guide.fallback.morning', action: 'sheet' } };
  return state;
}

export function holoMood({ items, now, checkins, checkinStart, checkinWanted, dismissals, sleepy, ritualsDone = false }: MoodInput): MoodState | null {
  if (sleepy) return { mood: 'sleepy', line: { key: 'home.mood.sleepy', action: 'sheet' } };
  // An empty fridge has the Quick fridge card; Holo looks as he always does.
  if (items.length === 0) return ritualsDone ? { mood: 'glowing', line: null } : null;

  const soon = rescueItems(items, now);
  const today = soon.filter((item) => daysLeft(item.expiration_date, now) === 0);
  if (today.length === 1) return { mood: 'watchful', line: { key: 'home.mood.today.single', params: { item: today[0].name }, action: 'sheet' } };
  if (today.length > 1) return { mood: 'watchful', line: { key: 'home.mood.today.more', params: { item: today[0].name, count: today.length - 1 }, action: 'sheet' } };
  const calm = ritualsDone ? 'glowing' : 'calm';
  if (soon.length === 1) return { mood: calm, line: { key: 'home.mood.soon.single', action: 'sheet' } };
  if (soon.length === 2) return { mood: calm, line: { key: 'home.mood.soon.pair', action: 'sheet' } };
  if (soon.length > 2) return { mood: calm, line: { key: 'home.mood.soon.count', params: { count: soon.length }, action: 'sheet' } };

  const glowing: MoodState = { mood: 'glowing', line: { key: 'home.mood.glowing', action: 'sheet' } };
  if (ritualsDone || !checkinWanted || !inCheckinWindow(now, checkinStart)) return glowing;
  // Inside the check-in window, whether tonight is answered decides; unknown until loaded.
  if (checkins === null) return { mood: 'calm', line: null };
  const open = checkinEntryCard({ now, rows: checkins, dismissals, start: checkinStart }) !== null;
  return open ? { mood: 'calm', line: { key: 'home.mood.checkin', action: 'checkin' } } : glowing;
}

/**
 * The gap the latest open closed, as "previous>today", when it was 3+
 * calendar days; null otherwise. `days` is the streak's open days, oldest
 * first, with today last once the open is counted.
 */
export function sleepyGap(days: readonly string[], today: string): string | null {
  if (days.length < 2 || days[days.length - 1] !== today) return null;
  const previous = days[days.length - 2];
  const apart = Math.round((parseDay(today).getTime() - parseDay(previous).getTime()) / 86_400_000);
  return apart >= SLEEPY_GAP_DAYS ? `${previous}>${today}` : null;
}
