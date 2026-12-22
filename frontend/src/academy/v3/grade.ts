/**
 * A V3 lesson question graded on the phone: in a lesson the server sends the
 * answer with it. Same encoding as the server's play.ts:
 *
 * - choice, watch: the option index ("1");
 * - truefalse: "true" or "false";
 * - order: the item ids in the user's order, right when they read 0, 1, 2…;
 * - match: per left side, the id of the right side put next to it, right when
 *   that right side's text is the left side's answer (a right side may repeat).
 *
 * The level exam has no answers on the phone; the server grades it.
 */

import type { V3Choice, V3PlayQuestion } from './types';

export function gradeV3(q: V3PlayQuestion, choice: V3Choice): boolean | null {
  const list = Array.isArray(choice) ? choice : [choice];
  switch (q.type) {
    case 'choice':
    case 'watch':
      return q.answer === undefined ? null : typeof choice === 'string' && Number(choice) === q.answer;
    case 'truefalse':
      return q.answer === undefined ? null : choice === String(q.answer);
    case 'order':
      return list.length === q.items.length && list.every((id, i) => Number(id) === i);
    case 'match':
      if (!q.answer) return null;
      return list.length === q.left.length && list.every((id, i) => q.right.find((r) => String(r.id) === id)?.text === q.answer![i]);
  }
}

/** Whether a draft is complete enough to check. */
export function ready(q: V3PlayQuestion, choice: V3Choice | null): choice is V3Choice {
  if (choice === null) return false;
  if (q.type === 'order') return Array.isArray(choice) && choice.length === q.items.length;
  if (q.type === 'match') return Array.isArray(choice) && choice.length === q.left.length && choice.every(Boolean);
  return typeof choice === 'string';
}

/** The right order of an order question, for showing it after a miss. */
export const rightOrder = (q: Extract<V3PlayQuestion, { type: 'order' }>) => [...q.items].sort((a, b) => a.id - b.id);
