/**
 * Answer states (Academy 1.3, board A1–A2): the XP chip, the combo and the
 * repeat note, each true to what the server and the lesson order do. Pure.
 *
 * XP mirrors backend academy/progress.ts: a lesson pays 10, plus 2 for each
 * question right on its first try, up to 20; a test pays a flat 30, so its
 * answers show no chip. Academy v2 tasks pay nothing and never count.
 */

import { isPaying, type Question } from './lesson';

export const LESSON_XP = { base: 10, firstTry: 2, max: 20 } as const;

export const lessonXp = (firstTryCorrect: number) => Math.min(LESSON_XP.max, LESSON_XP.base + LESSON_XP.firstTry * firstTryCorrect);

type Attempts = Record<string, { correct: boolean; tries: number } | undefined>;

/** Paying questions right on their first try. */
export const firstTryCorrect = (questions: readonly Question[], attempts: Attempts) => questions.filter((q) => isPaying(q) && attempts[q.key]?.tries === 1 && attempts[q.key]?.correct).length;

/** Questions the lesson score counts (the server's `total`). */
export const payingCount = (questions: readonly Question[]) => questions.filter(isPaying).length;

/**
 * The chip on a right answer: +2 only when this answer was the question's
 * first and still fits under the cap (`countNow` includes it); else none.
 */
export function answerXp(kind: string, a: { correct: boolean; firstTry: boolean }, countNow: number, paying = true): number {
  if (kind !== 'lesson' || !paying || !a.correct || !a.firstTry) return 0;
  return lessonXp(countNow) > lessonXp(countNow - 1) ? LESSON_XP.firstTry : 0;
}

export const COMBO_DOTS = 5;
/** "3 in a row" shows from here; fewer shows the dots only. */
export const COMBO_LABEL_FROM = 3;

/** Right answers in a row this session; a miss starts it over. */
export const nextCombo = (combo: number, correct: boolean) => (correct ? combo + 1 : 0);

/** Templates that get one more try in place after a miss, and never come back at the end. */
export const IN_PLACE_RETRY: readonly Question['template'][] = ['L7', 'spot'];

/** A first-pass miss comes back at the end; L7 and spot retry in place, a mission is never wrong, and a re-ask does not come back again. */
export const willRepeat = (q: Pick<Question, 'template'>, retry: boolean, correct: boolean) => !correct && !retry && !IN_PLACE_RETRY.includes(q.template) && q.template !== 'mission';

export const RIGHT_VARIANTS = 4;
export const HOLO_RIGHT_VARIANTS = 4;
export const HOLO_WRONG_VARIANTS = 3;

/** Variant 1..n by the step's position, so it changes each answer and is stable on re-render. */
export const variant = (position: number, n: number) => ((Math.max(1, position) - 1) % n) + 1;
