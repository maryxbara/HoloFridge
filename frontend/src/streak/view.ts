/**
 * What the streak sheet, Holo's recipes and the Profile row show, from the
 * stored streak. Pure; no store, no i18n.
 */

import { STREAK_REWARDS, isMilestone, nextMilestone, type StreakReward } from './rewards';
import { addDays } from './useStreakStore';

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type DayState = 'done' | 'today' | 'missed' | 'future';

/** Monday to Sunday of the week holding `today`. */
export function weekRow(days: readonly string[], today: string): { day: string; weekday: Weekday; state: DayState }[] {
  const [y, m, d] = today.split('-').map(Number);
  const mondayOffset = (new Date(y, m - 1, d).getDay() + 6) % 7;
  const opened = new Set(days);
  return WEEKDAYS.map((weekday, i) => {
    const day = addDays(today, i - mondayOffset);
    const state: DayState = day === today ? 'today' : day > today ? 'future' : opened.has(day) ? 'done' : 'missed';
    return { day, weekday, state };
  });
}

export type NodeState = 'passed' | 'next' | 'ahead';

/**
 * Four milestones around the count (3 · 7 · 14 · 30 until day 30, then the
 * window moves on) and how far along the line the count is, 0…1.
 */
export function milestoneTrack(count: number): { nodes: { day: number; state: NodeState }[]; fill: number } {
  const next = nextMilestone(count);
  const last = Math.max(30, next);
  const all: number[] = [];
  for (let day = 1; day <= last; day++) if (isMilestone(day)) all.push(day);
  const days = all.slice(-4);
  const nodes = days.map((day) => ({ day, state: (count >= day ? 'passed' : day === next ? 'next' : 'ahead') as NodeState }));
  let fill = 0;
  if (count >= days[days.length - 1]) fill = 1;
  else {
    for (let i = 0; i < days.length - 1; i++) {
      if (count >= days[i] && count < days[i + 1]) {
        fill = (i + (count - days[i]) / (days[i + 1] - days[i])) / (days.length - 1);
        break;
      }
    }
  }
  return { nodes, fill };
}

/** The first recipe still locked: the one the streak is heading for. */
export function nextLockedReward(count: number, unlocked: readonly number[]): StreakReward | null {
  return STREAK_REWARDS.find((r) => r.day > count && !unlocked.includes(r.day)) ?? null;
}

export type RewardState = 'unlocked' | 'next' | 'locked';

export function rewardTimeline(count: number, unlocked: readonly number[]): { reward: StreakReward; state: RewardState; inDays: number }[] {
  const next = nextLockedReward(count, unlocked);
  return STREAK_REWARDS.map((reward) => ({
    reward,
    state: unlocked.includes(reward.day) ? 'unlocked' : reward === next ? 'next' : 'locked',
    inDays: Math.max(0, reward.day - count),
  }));
}
