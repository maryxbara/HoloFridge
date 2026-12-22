/**
 * A lesson the trainer assigned, shown first on Home's Academy card ("From
 * your coach") and opening that exact lesson. Behind coach_lesson, off unless
 * the server's flag is true: the thread card it reads, card_type
 * "academy_lesson" with body { lesson_id }, is a proposal
 * (docs/bridge/academy-lesson-card-proposal.md) and not in contract.ts yet.
 */

import type { AcademyCard } from '@/academy/homeWidgets';
import { getFeatureFlags } from '@/services/featureFlags';
import type { ThreadState } from '@/services/trainerApi';
import { V3_LEVEL_NAMES, type V3LevelName, type V3LevelView, type V3TrackId } from './types';

export const COACH_LESSON_FLAG = 'coach_lesson';
export const COACH_LESSON_CARD = 'academy_lesson';

const TRACK_OF: Readonly<Record<string, V3TrackId>> = { fh: 'fridge', ks: 'kitchen', sh: 'shopping', nu: 'nutrition', sp: 'sport' };
const LESSON_ID = /^(fh|ks|sh|nu|sp)([1-4])-(\d{1,2})-([1-5])$/;

/** Off unless the server says true (a missing flag reads as on elsewhere). */
export const coachLessonOn = (): boolean => getFeatureFlags()[COACH_LESSON_FLAG] === true;

export interface AssignedLesson {
  lessonId: string;
  track: V3TrackId;
  level: V3LevelName;
}

/** The newest lesson card from the trainer that the client has not acted on. */
export function assignedLesson(thread: ThreadState | null | undefined): AssignedLesson | null {
  if (!thread?.link) return null;
  const card = [...thread.messages].reverse().find((m) => m.sender === 'trainer' && m.kind === 'card' && m.cardType === COACH_LESSON_CARD);
  if (!card || card.clientAction) return null;
  const id = typeof card.body.lesson_id === 'string' ? card.body.lesson_id : '';
  const m = LESSON_ID.exec(id);
  return m ? { lessonId: id, track: TRACK_OF[m[1]], level: V3_LEVEL_NAMES[Number(m[2]) - 1] } : null;
}

/** The card for the assigned lesson while it can be opened; null once done, or while locked, Premium only or not shipped. */
export function coachLessonCard(view: V3LevelView | null | undefined, lessonId: string): AcademyCard | null {
  for (const unit of view?.units ?? []) {
    const i = unit.lessons.findIndex((l) => l.id === lessonId);
    if (i >= 0) return unit.lessons[i].state === 'open' ? { kind: 'lesson', lessonId, unit: unit.title, n: i + 1, total: unit.lessons.length, started: false } : null;
  }
  return null;
}
