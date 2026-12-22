/**
 * What the Done screen says (Academy 1.3, boards T4 and A3), from real data
 * only: the XP lines add up to the server's number, the best run and the
 * product that tricked you come from the attempts, and Holo's last line names
 * what really comes next on the path. Pure.
 */

import type { Question } from './lesson';
import type { AcademyPathNode } from './content/schema';
import { PATH_NODES } from './path';
import { briefFor } from './guide';
import { LESSON_XP } from './answers';

type Attempts = Record<string, { correct: boolean; tries: number } | undefined>;

/** Cook XP (backend progress.ts): 25, plus 5 per rescued product up to 15. */
const COOK_XP = { base: 25, rescued: 5, rescuedMax: 15 } as const;

export type XpLine = { key: string; count?: number; xp: number };

/**
 * The task card's breakdown. Lines are shown only when they add up to the
 * server's XP exactly; otherwise one "Task finished" line carries it all.
 */
export function taskXpLines(node: Pick<AcademyPathNode, 'id' | 'kind'>, xp: number, rescued: number): XpLine[] {
  if (node.kind === 'cook' && !briefFor(node.id)?.guide) {
    const bonus = Math.min(COOK_XP.rescuedMax, COOK_XP.rescued * rescued);
    if (COOK_XP.base + bonus === xp) {
      const lines: XpLine[] = [{ key: 'academy.done.line_cooked', xp: COOK_XP.base }];
      if (bonus) lines.push({ key: 'academy.done.line_rescued', count: rescued, xp: bonus });
      return lines;
    }
  }
  return [{ key: 'academy.done.line_task', xp }];
}

/** "10 base + N bonus" when the server's lesson XP splits that way; null otherwise (tests, the day-21 bonus). */
export function lessonSplit(kind: string, xp: number): { base: number; bonus: number } | null {
  if (kind !== 'lesson' || xp < LESSON_XP.base || xp > LESSON_XP.max) return null;
  return { base: LESSON_XP.base, bonus: xp - LESSON_XP.base };
}

/** Longest run of questions right on the first try, in the lesson's order. */
export function bestRun(questions: readonly Question[], attempts: Attempts): number {
  let best = 0;
  let run = 0;
  for (const q of questions) {
    const a = attempts[q.key];
    run = a?.tries === 1 && a.correct ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** The first product missed on its first try (fridge or counter, shelf life), for "Tomatoes tricked you once." */
export function trickedBy(questions: readonly Question[], attempts: Attempts): string | null {
  for (const q of questions) {
    const a = attempts[q.key];
    if ((q.template === 'L1' || q.template === 'L2') && a && !(a.tries === 1 && a.correct)) return q.product_key;
  }
  return null;
}

/** The next required node not done, and whether it is still today. */
export function nextUp(nodeId: string, done: ReadonlySet<string>): { node: AcademyPathNode; sameDay: boolean } | null {
  const i = PATH_NODES.findIndex((n) => n.id === nodeId);
  if (i < 0) return null;
  const here = PATH_NODES[i];
  const next = PATH_NODES.slice(i + 1).find((n) => n.kind !== 'test' && !done.has(n.id));
  return next ? { node: next, sameDay: next.day === here.day } : null;
}

/** Holo's line for what comes next: i18n key and options. */
export function nextLine(up: ReturnType<typeof nextUp>): { key: string; opts?: Record<string, unknown> } {
  if (!up) return { key: 'academy.done.path_done' };
  const when = up.sameDay ? 'next' : 'tomorrow';
  const kind = up.node.kind === 'cook' ? 'cook' : up.node.kind === 'video' ? 'video' : 'lesson';
  return kind === 'lesson' ? { key: `academy.done.${when}.lesson`, opts: { count: up.node.minutes } } : { key: `academy.done.${when}.${kind}` };
}
