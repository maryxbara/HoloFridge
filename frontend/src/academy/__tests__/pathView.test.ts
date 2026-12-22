/**
 * Path rows (screen 01): one current node, the optional unit test never
 * current, locked days after today's is done, and the card under the current
 * node.
 */
import { baseXp, currentNode, nodeStatuses, pathRows } from '../pathView';
import type { DayState } from '../lesson';

const day = (current: number, extra: Partial<DayState> = {}): DayState => ({ days_completed: current - 1, unlocked_day: current, current_day: current, done_today: false, next_opens_on: null, finished: false, ...extra });

describe('pathRows', () => {
  it('starts on day 1 with the card under it and everything after locked', () => {
    const { rows, currentIndex } = pathRows(day(1), []);
    expect(rows[0]).toMatchObject({ type: 'unit', done: 0 });
    expect(rows[currentIndex]).toMatchObject({ type: 'node', status: 'current', node: { id: 'u1.d1.fill' } });
    expect(rows[currentIndex + 1]).toMatchObject({ type: 'card', node: { id: 'u1.d1.fill' } });
    expect(rows.filter((r) => r.type === 'node' && r.status === 'locked').length).toBeGreaterThan(20);
  });

  it('opens the other nodes of an open day and leaves the unit test optional', () => {
    const done = ['u1.d1.fill', 'u1.d2.meet', 'u1.d2.sort', 'u1.d3.cook', 'u1.d4.list', 'u1.d5.rescue', 'u1.d6.shelf', 'u1.d7.egg'].map((node_id) => ({ node_id }));
    const s = nodeStatuses(day(7), done);
    expect(s.get('u1.d7.video')).toBe('current');
    expect(s.get('u1.test')).toBe('open');
    expect(s.get('u2.d8.oil')).toBe('locked');
    const all = nodeStatuses(day(8), [...done, { node_id: 'u1.d7.video' }]);
    expect(all.get('u1.test')).toBe('open');
    expect(all.get('u2.d8.oil')).toBe('current');
  });

  it('has no current node while the next day waits for tomorrow', () => {
    const t = day(1, { days_completed: 1, unlocked_day: 1, done_today: true, next_opens_on: '2026-11-10' });
    expect(currentNode(t, [{ node_id: 'u1.d1.fill' }])).toBeNull();
    expect(pathRows(t, [{ node_id: 'u1.d1.fill' }]).currentIndex).toBe(-1);
  });

  it('winds the nodes over three lanes and pays the spec XP', () => {
    const lanes = new Set(pathRows(day(1), []).rows.flatMap((r) => (r.type === 'node' ? [r.lane] : [])));
    expect([...lanes].sort()).toEqual([-1, 0, 1]);
    expect([baseXp({ kind: 'lesson' }), baseXp({ kind: 'cook' }), baseXp({ kind: 'test' }), baseXp({ kind: 'video' })]).toEqual([10, 25, 30, 5]);
  });
});
