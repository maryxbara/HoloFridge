/**
 * Academy v2 Home widgets (handoff board 4, screens 15–18): what each one
 * shows, from data the app already has. No new numbers: the certificate line
 * is the Done screen's unit progress, the rank card the Academy XP total with
 * the existing rank names and thresholds plus the active free action streak,
 * and the trainer card the newest message of a connected trainer.
 */

import { levelProgress } from '@/achievements/catalog';
import type { ThreadMessage, ThreadState } from '@/services/trainerApi';
import { EXAMS, WALL_SIZE, certificatesOf, hasCertificate, type ExamConfig } from './exam';
import { PATH, unitOfDay } from './path';
import type { AcademyState, Completion } from './lesson';
import type { V3LevelName, V3LevelView, V3TrackId, V3Tracks } from './v3/types';

/** Required nodes of the unit that are done, out of all of them (the optional unit test is left out). */
export function unitProgress(day: number, done: ReadonlySet<string>): { done: number; total: number } | null {
  const unit = unitOfDay(day);
  if (!unit) return null;
  const nodes = (PATH.units.find((u) => u.id === unit.id)?.nodes ?? []).filter((n) => n.kind !== 'test');
  return { done: nodes.filter((n) => done.has(n.id)).length, total: nodes.length };
}

export type CertificateWidget =
  | { kind: 'progress'; exam: ExamConfig; done: number; total: number }
  | { kind: 'exam'; exam: ExamConfig }
  | { kind: 'earned'; exam: ExamConfig; count: number; total: number };

/** The unit of today's path day: its progress, then its exam, then its certificate until the next unit starts. */
export function certificateWidget(state: AcademyState | null | undefined, pending: readonly Pick<Completion, 'node_id'>[] = []): CertificateWidget | null {
  if (!state) return null;
  const unit = unitOfDay(state.today.current_day);
  const exam = unit ? EXAMS.find((e) => e.node.split('.')[0] === unit.id) ?? null : null;
  if (!exam) return null;
  const certs = certificatesOf(state);
  if (hasCertificate(certs, exam.subject, exam.level)) return { kind: 'earned', exam, count: certs.length, total: WALL_SIZE };
  const p = unitProgress(state.today.current_day, new Set([...state.completions, ...pending].map((c) => c.node_id)));
  if (!p) return null;
  return p.done >= p.total ? { kind: 'exam', exam } : { kind: 'progress', exam, done: p.done, total: p.total };
}

export interface RankWidget {
  rankKey: string;
  xp: number;
  /** XP to the next rank and its key; null at the top rank. */
  next: { key: string; xp: number } | null;
  streak: number | null;
}

export function rankWidget(academyXp: number, streak: number | null): RankWidget {
  const p = levelProgress(academyXp);
  return {
    rankKey: p.rank.key,
    xp: p.totalXp,
    next: p.nextRank && p.nextRankAt !== null ? { key: p.nextRank.key, xp: Math.max(0, p.nextRankAt - p.totalXp) } : null,
    streak,
  };
}

export interface TrainerWidget {
  name: string | null;
  /** The newest trainer message in one line: its text, or a card's title or note. */
  line: string | null;
  unread: number;
  /** The newest message is a card the user has not acted on: it gets its own button. */
  action: boolean;
}

const text = (m: ThreadMessage): string | null => {
  const b = (m.body ?? {}) as { text?: unknown; title?: unknown; note?: unknown };
  const v = [b.text, b.title, b.note].find((x) => typeof x === 'string' && x.trim());
  return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : null;
};

/**
 * Home v3's one Academy card (handoff/home-v3). Days 1–21: the path, with
 * today's lessons done out of today's lessons. After day 21: the next open
 * lesson of the V3 track in progress, its place in its unit.
 */
export type AcademyCard =
  | { kind: 'path'; day: number; days: number; done: number; total: number; doneToday: boolean }
  | { kind: 'lesson'; lessonId: string; unit: string; n: number; total: number; started: boolean };

/** The path's length in days (21). */
export const PATH_DAYS = Math.max(...PATH.units.flatMap((u) => u.nodes.map((n) => n.day)));

/** Days 1–21; null once the path is finished (the card then reads the V3 tracks). */
export function pathCard(state: AcademyState | null | undefined, pending: readonly Pick<Completion, 'node_id'>[] = []): AcademyCard | null {
  if (!state || state.today.finished) return null;
  const day = state.today.current_day;
  const nodes = PATH.units.flatMap((u) => u.nodes).filter((n) => n.day === day && n.kind !== 'test');
  const done = new Set([...state.completions, ...pending].map((c) => c.node_id));
  const count = nodes.filter((n) => done.has(n.id)).length;
  return { kind: 'path', day, days: PATH_DAYS, done: count, total: nodes.length, doneToday: state.today.done_today || (nodes.length > 0 && count >= nodes.length) };
}

/** The track and level to read the next lesson from: a track started and not finished, else the first not finished. */
export function trackInProgress(tracks: V3Tracks | null | undefined): { track: V3TrackId; level: V3LevelName; started: boolean } | null {
  const open = (tracks?.tracks ?? []).filter((t) => t.done < t.total);
  const pick = open.find((t) => t.done > 0) ?? open[0];
  const level = pick?.levels.find((l) => l.open && l.done < l.total);
  return pick && level ? { track: pick.track, level: level.name, started: level.done > 0 } : null;
}

/** The first open lesson of the level, numbered inside its unit. */
export function nextLessonCard(view: V3LevelView | null | undefined, started: boolean): AcademyCard | null {
  for (const unit of view?.units ?? []) {
    const i = unit.lessons.findIndex((l) => l.state === 'open');
    if (i >= 0) return { kind: 'lesson', lessonId: unit.lessons[i].id, unit: unit.title, n: i + 1, total: unit.lessons.length, started };
  }
  return null;
}

/** Only a connected trainer: no link, no card. */
export function trainerWidget(thread: ThreadState | null | undefined): TrainerWidget | null {
  if (!thread?.link) return null;
  const last = [...thread.messages].reverse().find((m) => m.sender === 'trainer') ?? null;
  return {
    name: thread.link.trainerName?.trim() || null,
    line: last ? text(last) : null,
    unread: thread.unreadCount,
    action: Boolean(last && last.kind === 'card' && !last.clientAction),
  };
}
