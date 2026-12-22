/**
 * Lesson order (spec 7): every question once, a first-try miss once more at
 * the end, L7 never re-asked (its retry is in place), and the count grows only
 * by the re-asks that are due.
 */
import { answeredCount, lessonLength, nextStep } from '../lessonFlow';
import type { Question } from '../lesson';

const src = { key: 'academy.source.fsis' as const, ref: 'x' };
const q = (k: string): Question => ({ template: 'L1', key: k, product_key: k, options: ['fridge', 'counter'], answer: 'fridge', note_key: null, from: 'common', source: src });
const l7: Question = { template: 'L7', key: 'L7', set_id: 's', dish_key: 'd', steps: ['b', 'a'], answer: ['a', 'b'], why_key: 'w', source: src };
const qs = [q('a'), q('b'), l7];

describe('nextStep', () => {
  it('goes in order, then re-asks first-try misses once', () => {
    expect(nextStep(qs, {})).toMatchObject({ question: { key: 'a' }, retry: false, position: 1, total: 3 });
    const at = { a: { correct: false, tries: 1 }, b: { correct: true, tries: 1 }, L7: { correct: false, tries: 2 } };
    expect(lessonLength(qs, at)).toBe(4);
    expect(nextStep(qs, at)).toMatchObject({ question: { key: 'a' }, retry: true, position: 4, total: 4 });
    expect(answeredCount(qs, at)).toBe(3);
    const done = { ...at, a: { correct: true, tries: 2 } };
    expect(nextStep(qs, done)).toBeNull();
    expect(answeredCount(qs, done)).toBe(4);
  });

  it('re-asks a second miss no more', () => {
    expect(nextStep([q('a')], { a: { correct: false, tries: 2 } })).toBeNull();
  });
});
