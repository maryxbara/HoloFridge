/**
 * Path progress, XP and Atlas (spec 4.4, 9.1, 9.5): one path day per local
 * day, the unit test is optional, XP caps, practice ids carry the date, and a
 * card is mastered at 3 facts or 2 facts plus a cook.
 */
import {
  basketDate,
  canComplete,
  canOpen,
  completionXp,
  videoPaid,
  dayState,
  lessonScore,
  nodeById,
  practiceNode,
  requiredNodes,
  updateAtlas,
  type CompletionRow,
} from '../../src/academy/progress';

const done = (day: number, date: string): CompletionRow[] => requiredNodes(day).map((n) => ({ node_id: n.id, day, kind: n.kind, xp: 10, local_date: date }));
const through = (last: number, start = '2026-11-01'): CompletionRow[] => {
  const rows: CompletionRow[] = [];
  for (let d = 1; d <= last; d += 1) {
    const date = new Date(Date.parse(`${start}T00:00:00Z`) + (d - 1) * 86_400_000).toISOString().slice(0, 10);
    rows.push(...done(d, date));
  }
  return rows;
};

describe('dayState', () => {
  it('starts on day 1 with nothing done', () => {
    expect(dayState([], '2026-11-09')).toEqual({ days_completed: 0, unlocked_day: 1, current_day: 1, done_today: false, next_opens_on: null, finished: false });
  });

  it('opens the next day tomorrow, not today', () => {
    const rows = done(1, '2026-11-09');
    expect(dayState(rows, '2026-11-09')).toMatchObject({ days_completed: 1, unlocked_day: 1, current_day: 1, done_today: true, next_opens_on: '2026-11-10' });
    expect(dayState(rows, '2026-11-10')).toMatchObject({ days_completed: 1, unlocked_day: 2, current_day: 2, done_today: false });
  });

  it('counts completed days, so a missed calendar day does not skip a path day', () => {
    expect(dayState(done(1, '2026-11-01'), '2026-11-09')).toMatchObject({ days_completed: 1, current_day: 2 });
  });

  it('does not need the optional unit test, and a half day is not done', () => {
    expect(requiredNodes(7).map((n) => n.kind)).not.toContain('test');
    const partial = [...through(1), { node_id: 'u1.d2.meet', day: 2, kind: 'lesson', xp: 10, local_date: '2026-11-02' }];
    expect(dayState(partial, '2026-11-09').days_completed).toBe(1);
  });

  it('finishes on day 21', () => {
    expect(dayState(through(21), '2026-12-01')).toMatchObject({ days_completed: 21, finished: true, unlocked_day: 21, next_opens_on: null });
  });
});

describe('locks', () => {
  it('fetches one day ahead for the offline cache, completes only open days', () => {
    const s = dayState([], '2026-11-09');
    expect(canOpen(nodeById('u1.d2.sort')!, s)).toBe(true);
    expect(canOpen(nodeById('u1.d3.cook')!, s)).toBe(false);
    expect(canComplete(nodeById('u1.d1.fill')!, s)).toBe(true);
    expect(canComplete(nodeById('u1.d2.sort')!, s)).toBe(false);
  });
});

describe('completionXp (spec 9.1)', () => {
  it('pays lessons 10 + 2 per first-try answer, at most 20', () => {
    expect(completionXp('lesson', { firstTryCorrect: 0 })).toBe(10);
    expect(completionXp('lesson', { firstTryCorrect: 3 })).toBe(16);
    expect(completionXp('lesson', { firstTryCorrect: 6 })).toBe(20);
  });

  it('pays a cook 25 + 5 per rescue, rescues at most 15', () => {
    expect(completionXp('cook', { rescued: 0 })).toBe(25);
    expect(completionXp('cook', { rescued: 2 })).toBe(35);
    expect(completionXp('cook', { rescued: 9 })).toBe(40);
  });

  it('pays test 30, video 5 when watched, practice 5, and 50 for finishing the path', () => {
    expect(completionXp('test', {})).toBe(30);
    expect(completionXp('video', {})).toBe(0);
    expect(completionXp('video', { watched: true })).toBe(5);
    expect(completionXp('video', { watched: true, finishesPath: true })).toBe(55);
    expect(completionXp('practice', {})).toBe(5);
    expect(completionXp('cook', { finishesPath: true })).toBe(75);
  });

  it('knows when a video row has paid its 5, the path bonus aside', () => {
    expect([0, 5, 50, 55].map(videoPaid)).toEqual([false, true, false, true]);
  });
});

describe('lessonScore', () => {
  it('lets the first answer per question decide', () => {
    expect(lessonScore([])).toBeNull();
    expect(
      lessonScore([
        { question_key: 'L1:a', correct: false, first_try: true, answered_at: '1' },
        { question_key: 'L1:a', correct: true, first_try: false, answered_at: '2' },
        { question_key: 'L1:b', correct: true, first_try: true, answered_at: '3' },
      ]),
    ).toEqual({ correct: 1, total: 2 });
  });
});

describe('practice and basket ids', () => {
  it('carry the local date and at most three practice slots', () => {
    expect(practiceNode('practice.2026-11-09.2')).toMatchObject({ kind: 'practice', date: '2026-11-09', templates: ['L1', 'L2', 'L3'] });
    expect(practiceNode('practice.2026-11-09.4')).toBeNull();
    expect(practiceNode('practice.2026-11-09')).toBeNull();
    expect(basketDate('basket.2026-11-09')).toBe('2026-11-09');
    expect(basketDate('basket')).toBeNull();
  });
});

describe('updateAtlas (spec 9.5)', () => {
  it('masters a card at 3 facts, or 2 facts and a cook, once', () => {
    let r = updateAtlas(null, 'apple', { fact: 'storage' }, 't1');
    r = updateAtlas(r.row, 'apple', { fact: 'storage' }, 't2');
    expect(r.row.facts_correct).toEqual(['storage']);
    r = updateAtlas(r.row, 'apple', { fact: 'shelf_fridge' }, 't3');
    expect(r.newCard).toBe(false);
    r = updateAtlas(r.row, 'apple', { cooked: true }, 't4');
    expect(r).toEqual({ row: { product_key: 'apple', facts_correct: ['storage', 'shelf_fridge'], cooked: true, mastered_at: 't4' }, newCard: true });
    r = updateAtlas(r.row, 'apple', { fact: 'kcal' }, 't5');
    expect(r.newCard).toBe(false);
    expect(r.row.mastered_at).toBe('t4');
  });
});
