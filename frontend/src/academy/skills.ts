/**
 * Skills (spec 9.3, 9.4; screen 02).
 * - A track's row: the first level where it still has required nodes left,
 *   and how many of that level's nodes are done ("Medium · 2 of 4").
 *   "New" until the track has one done node.
 * - A level is complete when its unit's required nodes are done (9.3), and
 *   then counts for every track (9.4: the sum over 6 tracks).
 * - Chef score = round((level points + accuracy bonus) × 1000 / 2050), with
 *   the accuracy bonus = rolling 30-day first-try accuracy × 100.
 */

import type { Completion } from './lesson';
import { addDays } from './lesson';
import { PATH } from './path';
import type { AcademyPathNode } from './content/schema';

export const TRACKS = ['kitchen', 'fridge', 'market', 'save', 'nutrition', 'plan'] as const;
export type Track = (typeof TRACKS)[number];
export const LEVEL_POINTS: Readonly<Record<string, number>> = { easy: 25, medium: 50, hard: 100, pro: 150 };
const SCORE_MAX = 6 * (25 + 50 + 100 + 150) + 100;

const required = (nodes: readonly AcademyPathNode[]) => nodes.filter((n) => n.kind !== 'test');

export interface TrackRow {
  track: Track;
  level: string | null;
  done: number;
  total: number;
  isNew: boolean;
}

export function trackRows(completions: readonly Pick<Completion, 'node_id'>[]): TrackRow[] {
  const done = new Set(completions.map((c) => c.node_id));
  return TRACKS.map((track) => {
    const units = PATH.units.map((u) => ({ level: u.nodes[0]?.level ?? 'easy', nodes: required(u.nodes).filter((n) => n.track === track) })).filter((u) => u.nodes.length);
    const any = units.some((u) => u.nodes.some((n) => done.has(n.id)));
    const open = units.find((u) => u.nodes.some((n) => !done.has(n.id))) ?? units[units.length - 1];
    if (!open) return { track, level: null, done: 0, total: 0, isNew: true };
    return { track, level: open.level, done: open.nodes.filter((n) => done.has(n.id)).length, total: open.nodes.length, isNew: !any };
  });
}

/** Skills earned: tracks with at least one level completed (every required node of the track in that level done). */
export function skillsEarned(completions: readonly Pick<Completion, 'node_id'>[]): number {
  const done = new Set(completions.map((c) => c.node_id));
  return TRACKS.filter((track) =>
    PATH.units.some((u) => {
      const nodes = required(u.nodes).filter((n) => n.track === track);
      return nodes.length > 0 && nodes.every((n) => done.has(n.id));
    }),
  ).length;
}

/** Levels whose unit has every required node done. */
export function completedLevels(completions: readonly Pick<Completion, 'node_id'>[]): string[] {
  const done = new Set(completions.map((c) => c.node_id));
  return PATH.units.filter((u) => required(u.nodes).every((n) => done.has(n.id))).map((u) => u.nodes[0]?.level ?? 'easy');
}

/** First-try right answers over questions asked, in lessons and tests of the last 30 days; null with none. */
export function accuracy30(completions: readonly Completion[], today: string): number | null {
  const since = addDays(today, -29);
  let right = 0;
  let asked = 0;
  for (const c of completions) {
    if (c.local_date < since || c.local_date > today || !c.total) continue;
    right += c.correct ?? 0;
    asked += c.total;
  }
  return asked ? right / asked : null;
}

export function chefScore(completions: readonly Completion[], today: string): number {
  const levels = completedLevels(completions).reduce((s, l) => s + 6 * (LEVEL_POINTS[l] ?? 0), 0);
  const bonus = Math.min(100, Math.round((accuracy30(completions, today) ?? 0) * 100));
  return Math.round(((levels + bonus) * 1000) / SCORE_MAX);
}
