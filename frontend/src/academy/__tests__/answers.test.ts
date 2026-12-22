/**
 * Answer states (1.3): the XP chip matches backend progress.ts, the combo
 * starts over on a miss, and the repeat note only when it really repeats.
 */

import { answerXp, firstTryCorrect, lessonXp, nextCombo, variant, willRepeat } from '../answers';

describe('XP chip', () => {
  it('mirrors the server: 10 + 2 per first-try right, up to 20', () => {
    expect([0, 1, 5, 6].map(lessonXp)).toEqual([10, 12, 20, 20]);
  });

  it('pays +2 only for a first-try right that still fits, and never on a test', () => {
    expect(answerXp('lesson', { correct: true, firstTry: true }, 1)).toBe(2);
    expect(answerXp('lesson', { correct: true, firstTry: true }, 5)).toBe(2);
    expect(answerXp('lesson', { correct: true, firstTry: true }, 6)).toBe(0);
    expect(answerXp('lesson', { correct: true, firstTry: false }, 1)).toBe(0);
    expect(answerXp('lesson', { correct: false, firstTry: true }, 0)).toBe(0);
    expect(answerXp('test', { correct: true, firstTry: true }, 1)).toBe(0);
  });

  it('counts first-try rights from the attempts', () => {
    const q = (key: string) => ({ key, template: 'L1' }) as never;
    expect(firstTryCorrect([q('a'), q('b'), q('c')], { a: { correct: true, tries: 1 }, b: { correct: true, tries: 2 }, c: { correct: false, tries: 1 } })).toBe(1);
  });
});

describe('combo', () => {
  it('grows on right and starts over on a miss', () => {
    let c = 0;
    for (const r of [true, true, true]) c = nextCombo(c, r);
    expect(c).toBe(3);
    expect(nextCombo(c, false)).toBe(0);
  });
});

describe('repeat note', () => {
  it('only for a first-pass miss outside L7', () => {
    expect(willRepeat({ template: 'L1' }, false, false)).toBe(true);
    expect(willRepeat({ template: 'L1' }, true, false)).toBe(false);
    expect(willRepeat({ template: 'L7' }, false, false)).toBe(false);
    expect(willRepeat({ template: 'L2' }, false, true)).toBe(false);
  });
});

it('variants cycle by position', () => {
  expect([1, 2, 3, 4, 5].map((p) => variant(p, 4))).toEqual([1, 2, 3, 4, 1]);
});
