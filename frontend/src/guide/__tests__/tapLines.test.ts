/**
 * The header Holo's lines (Phase 2 A): list items already at home, then the
 * item ending soonest, then Holo's fallbacks; five at most, one per tap.
 */

jest.mock('@/shopping/atHome', () => ({ checkInventoryDuplicate: (name: string) => ({ hasDuplicate: ['Cucumber', 'Milk', 'Eggs'].includes(name) }) }));
import { nextTapLine, tapLines, TAP_LINES_MAX } from '../tapLines';
import type { FallbackLine } from '../fallback';

const now = new Date(2026, 10, 6, 15, 0);
const day = (n: number) => {
  const d = new Date(2026, 10, 6 + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const item = (id: string, name: string, inDays: number | null, over: Record<string, unknown> = {}) =>
  ({ id, user_id: 'u1', name, quantity: 1, unit: 'pieces', location: 'fridge', expiration_date: inDays === null ? null : day(inDays), ...over }) as never;
const list = (rows: { id: string; name: string; is_checked?: boolean }[], user_id = 'u1') => ({ id: 'l1', user_id, name: 'List', created_at: '', updated_at: '', items: rows.map((r) => ({ is_checked: false, ...r })) }) as never;
const evening: FallbackLine = { id: 'evening', key: 'guide.fallback.evening', target: null };
const jar: FallbackLine = { id: 'jar', key: 'guide.fallback.jar', params: { amount: 5, currency: 'UAH' }, target: { kind: 'jar' } };

describe('tapLines', () => {
  it('first a list item already at home, then the item ending soonest, then the fallbacks', () => {
    const lines = tapLines({ lists: [list([{ id: 'a', name: 'Bread' }, { id: 'b', name: 'Cucumber' }])], userId: 'u1', items: [item('x', 'Kefir', 2), item('y', 'Yogurt', 0)], now, fallbacks: [jar, evening] });
    expect(lines.map((l) => l.id)).toEqual(['at_home:b', 'ends:y', 'jar', 'evening']);
    expect(lines[0]).toMatchObject({ key: 'guide.tap.at_home', params: { item: 'Cucumber' }, target: { kind: 'shopping' }, linkKey: 'guide.tap.open_list' });
    expect(lines[1]).toMatchObject({ key: 'guide.tap.ends', params: { item: 'Yogurt', days: 0 }, target: { kind: 'rescue' }, linkKey: 'guide.tap.rescue' });
    expect(lines[2]).toMatchObject({ linkKey: null, target: { kind: 'jar' } });
  });

  it('skips ticked lines, other people\'s lists and repeats; two at-home lines at most; five lines at most', () => {
    const lists = [
      list([{ id: 'a', name: 'Cucumber', is_checked: true }, { id: 'b', name: 'Milk' }, { id: 'c', name: 'milk' }, { id: 'd', name: 'Eggs' }, { id: 'e', name: 'Cucumber' }]),
      list([{ id: 'z', name: 'Cucumber' }], 'someone-else'),
    ];
    const lines = tapLines({ lists, userId: 'u1', items: [item('y', 'Yogurt', 1)], now, fallbacks: [jar, jar, jar, evening] });
    expect(lines.map((l) => l.id).slice(0, 3)).toEqual(['at_home:b', 'at_home:d', 'ends:y']);
    expect(lines).toHaveLength(TAP_LINES_MAX);
  });

  it('nothing at home and nothing ending: the fallbacks alone', () => {
    expect(tapLines({ lists: [], userId: 'u1', items: [item('x', 'Rice', null)], now, fallbacks: [evening] }).map((l) => l.id)).toEqual(['evening']);
  });
});

describe('nextTapLine', () => {
  const lines = tapLines({ lists: [], userId: 'u1', items: [item('y', 'Yogurt', 1)], now, fallbacks: [jar, evening] });
  it('starts at the first line, steps on each tap and wraps around', () => {
    expect(nextTapLine(lines, null)?.id).toBe('ends:y');
    expect(nextTapLine(lines, 'ends:y')?.id).toBe('jar');
    expect(nextTapLine(lines, 'evening')?.id).toBe('ends:y');
    // The line shown last is gone (the item was rescued): back to the first.
    expect(nextTapLine(lines, 'ends:gone')?.id).toBe('ends:y');
    expect(nextTapLine([], null)).toBeNull();
  });
});
