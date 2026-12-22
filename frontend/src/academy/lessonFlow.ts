/**
 * Lesson order (spec 7): every question once, then each one missed on the
 * first try is asked once more at the end. Attempts live in the store, so a
 * closed lesson reopens at the same question. L7 and spot have their retry in
 * place (one more try), so they are never re-asked at the end.
 */

import type { Question } from './lesson';
import { IN_PLACE_RETRY } from './answers';

export interface AttemptView {
  correct: boolean;
  tries: number;
}

export interface Step {
  question: Question;
  /** True when this is the re-ask at the end. */
  retry: boolean;
  /** 1-based position for the "3 / 6" count. */
  position: number;
  total: number;
}

type Attempts = Record<string, AttemptView | undefined>;

/** Missed on the first try: a re-ask is only ever given after a miss. */
function missedFirst(q: Question, a: AttemptView | undefined): boolean {
  if (!a || IN_PLACE_RETRY.includes(q.template)) return false;
  return a.tries >= 2 || !a.correct;
}

const reasked = (q: Question, a: AttemptView | undefined) => missedFirst(q, a) && (a?.tries ?? 0) >= 2;

/** Planned length: every question plus the re-asks known so far. */
export function lessonLength(questions: readonly Question[], attempts: Attempts): number {
  return questions.length + questions.filter((q) => missedFirst(q, attempts[q.key])).length;
}

/** Steps done, for the progress bar. */
export function answeredCount(questions: readonly Question[], attempts: Attempts): number {
  return questions.filter((q) => attempts[q.key]).length + questions.filter((q) => reasked(q, attempts[q.key])).length;
}

/** The level exam asks every question once and nothing again at the end: its score is the first answers. */
export function examStep(questions: readonly Question[], attempts: Attempts): Step | null {
  const i = questions.findIndex((q) => !attempts[q.key]);
  return i < 0 ? null : { question: questions[i], retry: false, position: i + 1, total: questions.length };
}

/** First-try right answers so far, tasks included, as the exam counts them. */
export function examRight(questions: readonly Question[], attempts: Attempts): number {
  return questions.filter((q) => attempts[q.key]?.correct && attempts[q.key]?.tries === 1).length;
}

export function nextStep(questions: readonly Question[], attempts: Attempts): Step | null {
  const total = lessonLength(questions, attempts);
  const firstPass = questions.findIndex((q) => !attempts[q.key]);
  if (firstPass >= 0) return { question: questions[firstPass], retry: false, position: firstPass + 1, total };
  const retry = questions.find((q) => missedFirst(q, attempts[q.key]) && !reasked(q, attempts[q.key]));
  if (!retry) return null;
  return { question: retry, retry: true, position: answeredCount(questions, attempts) + 1, total };
}
