jest.mock('@/services/supabase', () => ({ supabase: {} }));

import { msUntilRecapChange, recapWeek, soonestEnding, weekBounds, weekRecap, type RecapInput } from '../recap';
import type { InventoryItem } from '@/store/useInventoryStore';
import type { OutcomeTally } from '@/rescue/outcomes';
import type { CheckinRow } from '@/checkin/checkin';

// Monday 26 Oct – Sunday 1 Nov 2026, the mockup's week.
const WEEK = { start: '2026-10-26', end: '2026-11-01' };
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const out = (outcome: OutcomeTally['outcome'], value: number | null = null): OutcomeTally => ({ outcome, value, currency: value === null ? null : 'EUR', created_at: '2026-10-28T12:00:00.000Z' });
const ci = (day: string, outcome: CheckinRow['outcome'] = 'cooked'): CheckinRow => ({ day, outcome });
const input = (over: Partial<RecapInput>): RecapInput => ({ week: WEEK, checkins: [], outcomes: [], currency: 'EUR', soonest: null, ...over });
const item = (over: Partial<InventoryItem>): InventoryItem => ({ id: 'i1', name: 'Milk', quantity: 1, unit: 'l', location: 'fridge', expiration_date: '2026-11-03', ...over }) as InventoryItem;

describe('recapWeek', () => {
  it.each([
    ['Saturday', at(2026, 10, 31, 20), null],
    ['Sunday 09:59', at(2026, 11, 1, 9, 59), null],
    ['Sunday 10:00', at(2026, 11, 1, 10, 0), WEEK],
    ['Sunday 23:59', at(2026, 11, 1, 23, 59), WEEK],
    ['Monday 00:00', at(2026, 11, 2, 0, 0), WEEK],
    ['Monday 23:59', at(2026, 11, 2, 23, 59), WEEK],
    ['Tuesday 00:00', at(2026, 11, 3, 0, 0), null],
  ])('%s', (_label, now, expected) => {
    expect(recapWeek(now)).toEqual(expected);
  });

  it('wakes at 10:00 on the way in and at midnight otherwise', () => {
    expect(msUntilRecapChange(at(2026, 11, 1, 9, 0))).toBe(60 * 60 * 1000);
    expect(msUntilRecapChange(at(2026, 11, 2, 23, 0))).toBe(60 * 60 * 1000);
  });

  it('the week runs from local Monday 00:00 to the next Monday 00:00', () => {
    expect(weekBounds(WEEK)).toEqual({ from: new Date(2026, 9, 26, 0, 0, 0, 0), until: new Date(2026, 10, 2, 0, 0, 0, 0) });
  });
});

describe('weekRecap', () => {
  it('mockup: 5 of 7 home dinners, 2 rescued, 0 thrown, 6.40 kept, a calm week', () => {
    const r = weekRecap(
      input({
        checkins: [ci('2026-10-25'), ci('2026-10-26'), ci('2026-10-27'), ci('2026-10-28', 'ate_out'), ci('2026-10-29'), ci('2026-10-30'), ci('2026-11-01'), ci('2026-11-02')],
        outcomes: [out('rescued_cooked', 4), out('used', 2.4)],
      }),
    );
    expect(r).toEqual({ week: WEEK, dinners: 5, stats: { rescued: 2, thrown: 0, kept: 6.4 }, line: { key: 'home.recap.line.calm' }, quiet: false });
  });

  it('more rescued than thrown away', () => {
    expect(weekRecap(input({ outcomes: [out('used'), out('used'), out('wasted')] })).line).toEqual({ key: 'home.recap.line.more_kept' });
  });

  it('thrown away as often as rescued names the soonest-ending item, or starts fresh without one', () => {
    expect(weekRecap(input({ outcomes: [out('used'), out('wasted')], soonest: 'Milk' })).line).toEqual({ key: 'home.recap.line.busy_item', item: 'Milk' });
    expect(weekRecap(input({ outcomes: [out('wasted')] })).line).toEqual({ key: 'home.recap.line.busy' });
  });

  it('no priced row: no kept figure', () => {
    expect(weekRecap(input({ outcomes: [out('used')] })).stats).toEqual({ rescued: 1, thrown: 0, kept: null });
  });

  it('no check-in that week: no ring; check-ins outside the week do not count', () => {
    expect(weekRecap(input({ checkins: [ci('2026-10-25'), ci('2026-11-02')], outcomes: [out('used')] })).dinners).toBeNull();
  });

  it('check-ins all eaten out still show the ring, at 0', () => {
    expect(weekRecap(input({ checkins: [ci('2026-10-27', 'ate_out')] })).dinners).toBe(0);
  });

  it('no data at all: the one quiet line', () => {
    expect(weekRecap(input({}))).toEqual({ week: WEEK, dinners: null, stats: null, line: { key: 'home.recap.line.quiet' }, quiet: true });
  });

  it('check-ins but no Rescue tap: the ring, no stats, the quiet line', () => {
    const r = weekRecap(input({ checkins: [ci('2026-10-27')] }));
    expect(r.stats).toBeNull();
    expect(r.line.key).toBe('home.recap.line.quiet');
    expect(r.quiet).toBe(false);
  });
});

describe('soonestEnding', () => {
  const now = at(2026, 11, 2, 9);
  it('own, not frozen, not past, in stock; soonest first, then by name', () => {
    const items = [
      item({ id: 'a', name: 'Yogurt', expiration_date: '2026-11-04' }),
      item({ id: 'b', name: 'Cheese', expiration_date: '2026-11-03' }),
      item({ id: 'c', name: 'Butter', expiration_date: '2026-11-03' }),
      item({ id: 'd', name: 'Peas', expiration_date: '2026-11-02', location: 'freezer' }),
      item({ id: 'e', name: 'Ham', expiration_date: '2026-11-01' }),
      item({ id: 'f', name: 'Eggs', expiration_date: '2026-11-02', quantity: 0 }),
      item({ id: 'g', name: 'Bread', expiration_date: null as unknown as string }),
    ];
    expect(soonestEnding(items, now)?.name).toBe('Butter');
  });

  it('nothing qualifies: null', () => {
    expect(soonestEnding([item({ expiration_date: '2026-11-01' })], now)).toBeNull();
  });
});
