/**
 * Done summary (1.3): XP lines add up to the server number, the lesson
 * split, the best run, the tricky product and what comes next.
 */

import { bestRun, lessonSplit, nextLine, nextUp, taskXpLines, trickedBy } from '../doneSummary';
import type { Question } from '../lesson';

const fsis = { key: 'academy.source.fsis' as const, ref: 'x' };
const L1 = (p: string): Question => ({ template: 'L1', key: `L1:${p}`, product_key: p, options: ['fridge', 'counter'], answer: 'fridge', note_key: null, from: 'common', source: fsis });

it('task lines always add up to the server XP', () => {
  for (const [id, xp, rescued] of [['u1.d1.fill', 25, 0], ['u1.d7.egg', 25, 0], ['u1.d7.egg', 40, 3], ['u1.d7.egg', 40, 5], ['u1.d7.egg', 31, 1]] as const) {
    const lines = taskXpLines({ id, kind: 'cook' }, xp, rescued);
    expect(lines.reduce((n, l) => n + l.xp, 0)).toBe(xp);
  }
  expect(taskXpLines({ id: 'u1.d1.fill', kind: 'cook' }, 25, 0)).toEqual([{ key: 'academy.done.line_task', xp: 25 }]);
  expect(taskXpLines({ id: 'u1.d7.egg', kind: 'cook' }, 40, 5)).toEqual([{ key: 'academy.done.line_cooked', xp: 25 }, { key: 'academy.done.line_rescued', count: 5, xp: 15 }]);
});

it('splits lesson XP into 10 base + bonus only when the server number fits', () => {
  expect(lessonSplit('lesson', 20)).toEqual({ base: 10, bonus: 10 });
  expect(lessonSplit('lesson', 10)).toEqual({ base: 10, bonus: 0 });
  expect(lessonSplit('test', 30)).toBeNull();
  expect(lessonSplit('lesson', 70)).toBeNull();
});

it('finds the best first-try run and the product that tricked you', () => {
  const qs = ['a', 'b', 'c', 'd', 'e', 'f'].map(L1);
  const at = { 'L1:a': { correct: true, tries: 1 }, 'L1:b': { correct: true, tries: 2 }, 'L1:c': { correct: true, tries: 1 }, 'L1:d': { correct: true, tries: 1 }, 'L1:e': { correct: true, tries: 1 }, 'L1:f': { correct: true, tries: 1 } };
  expect(bestRun(qs, at)).toBe(4);
  expect(trickedBy(qs, at)).toBe('b');
  expect(trickedBy(qs, { ...at, 'L1:b': { correct: true, tries: 1 } })).toBeNull();
});

it('says what really comes next: later today, tomorrow, or the end of the path', () => {
  expect(nextLine(nextUp('u1.d1.fill', new Set(['u1.d1.fill'])))).toEqual({ key: 'academy.done.tomorrow.lesson', opts: { count: 1 } });
  expect(nextLine(nextUp('u1.d7.egg', new Set()))).toEqual({ key: 'academy.done.next.video' });
  expect(nextLine(nextUp('u3.d21.video', new Set()))).toEqual({ key: 'academy.done.path_done' });
});
