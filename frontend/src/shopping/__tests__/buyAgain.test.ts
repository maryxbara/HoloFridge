/**
 * Buy again helpers: usuals from ticked-off lines, cadence, run-out, the
 * sections, prices and "Not a usual".
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: {} }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: null }) } }));

import {
  activeNotUsual,
  addDays,
  boughtInLast,
  cadenceLabel,
  calibrationFactor,
  dayDiff,
  deriveUsuals,
  dueHorizon,
  medianGap,
  shopDays,
  shownPriceMinor,
  splitSections,
  timeline,
  tripDay,
  whenLabel,
  type PastLine,
  type PastList,
} from '../buyAgain';

// Friday 9 Oct 2026.
const TODAY = '2026-10-09';
const at = (day: string, hour = 12) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).toISOString();

let seq = 0;
const line = (name: string, day: string, extra: Partial<PastLine> = {}): PastLine => ({
  id: `l${++seq}`,
  name,
  quantity: 1,
  unit: 'pieces',
  aisle_category: 'dairy',
  is_checked: true,
  created_at: at(day, 9),
  updated_at: at(day),
  ...extra,
});
const list = (id: string, items: PastLine[]): PastList => ({ id, created_at: items[0]?.created_at ?? at(TODAY), updated_at: items[0]?.updated_at ?? at(TODAY), items });

describe('days and cadence', () => {
  it('counts whole local days', () => {
    expect(dayDiff('2026-10-01', '2026-10-09')).toBe(8);
    expect(addDays('2026-10-30', 3)).toBe('2026-11-02');
  });

  it('takes the median gap and never less than a day', () => {
    expect(medianGap(['2026-10-01'])).toBeNull();
    expect(medianGap(['2026-10-01', '2026-10-06', '2026-10-11', '2026-10-30'])).toBe(5);
    expect(medianGap(['2026-10-01', '2026-10-01'])).toBe(1);
  });

  it('labels cadence like the reference', () => {
    expect(cadenceLabel(1)).toEqual({ key: 'everyDay' });
    expect(cadenceLabel(5)).toEqual({ key: 'everyDays', count: 5 });
    expect(cadenceLabel(7)).toEqual({ key: 'weekly' });
    expect(cadenceLabel(10)).toEqual({ key: 'everyDays', count: 10 });
    expect(cadenceLabel(14)).toEqual({ key: 'everyWeeks', count: 2 });
  });
});

describe('deriveUsuals', () => {
  it('needs two purchase days and only counts ticked lines', () => {
    const lists = [
      list('a', [line('Milk', '2026-09-29'), line('Bread', '2026-09-29'), line('Eggs', '2026-09-29', { is_checked: false })]),
      list('b', [line('milk ', '2026-10-04'), line('Eggs', '2026-10-04')]),
    ];
    const usuals = deriveUsuals(lists, TODAY);
    expect(usuals.map((u) => u.key)).toEqual(['milk']);
    expect(usuals[0]).toMatchObject({ cadence: 5, lastDay: '2026-10-04', runOutDay: '2026-10-09', daysLeft: 0 });
  });

  it('counts a day once and keeps the most common size', () => {
    const lists = [
      list('a', [line('Milk', '2026-09-24', { original_quantity: 1, original_unit: 'l' }), line('Milk', '2026-09-24', { original_quantity: 2, original_unit: 'l' })]),
      list('b', [line('Milk', '2026-10-01', { original_quantity: 1, original_unit: 'l' })]),
    ];
    const [milk] = deriveUsuals(lists, TODAY);
    expect(milk.days).toEqual(['2026-09-24', '2026-10-01']);
    expect(milk.size).toEqual({ quantity: 1, unit: 'l' });
  });

  it('drops products long overdue and lines outside 90 days', () => {
    const lists = [
      list('a', [line('Milk', '2026-08-01'), line('Feta', '2026-06-01')]),
      list('b', [line('Milk', '2026-08-04'), line('Feta', '2026-06-10')]),
    ];
    expect(deriveUsuals(lists, TODAY)).toEqual([]);
  });

  it('counts shops as days with any ticked line', () => {
    const lists = [list('a', [line('Milk', '2026-10-01'), line('Bread', '2026-10-01')]), list('b', [line('Eggs', '2026-10-05', { is_checked: false })])];
    expect(shopDays(lists, TODAY)).toEqual(['2026-10-01']);
  });

  it('counts shops of any age when asked for all time', () => {
    const lists = [list('a', [line('Pasta', '2025-12-10')]), list('b', [line('Milk', '2026-10-01')])];
    expect(shopDays(lists, TODAY)).toEqual(['2026-10-01']);
    expect(shopDays(lists, TODAY, null)).toEqual(['2025-12-10', '2026-10-01']);
  });
});

describe('sections and labels', () => {
  it('runs "this week" to Sunday, at least three days ahead', () => {
    expect(dueHorizon('2026-10-09')).toBe(3); // Friday → Sunday is 2, so 3
    expect(dueHorizon('2026-10-06')).toBe(5); // Tuesday → Sunday
    expect(dueHorizon('2026-10-11')).toBe(3); // Sunday
  });

  it('splits due, every week or two and now and then', () => {
    const u = (key: string, daysLeft: number, cadence: number) => ({ key, name: key, category: '', days: [], lastDay: TODAY, cadence, size: null, runOutDay: addDays(TODAY, daysLeft), daysLeft });
    const s = splitSections([u('milk', 0, 5), u('eggs', 3, 7), u('tomatoes', 4, 8), u('feta', 6, 14), u('rice', 20, 30)], TODAY);
    expect(s.due.map((x) => x.key)).toEqual(['milk', 'eggs']);
    expect(s.weekOrTwo.map((x) => x.key)).toEqual(['tomatoes', 'feta']);
    expect(s.nowAndThen.map((x) => x.key)).toEqual(['rice']);
  });

  it('says due now, tomorrow, a weekday, or in N days', () => {
    expect(whenLabel({ daysLeft: -2, runOutDay: '2026-10-07' }, 'due')).toEqual({ key: 'dueNow' });
    expect(whenLabel({ daysLeft: 1, runOutDay: '2026-10-10' }, 'due')).toEqual({ key: 'tomorrow' });
    expect(whenLabel({ daysLeft: 3, runOutDay: '2026-10-12' }, 'due')).toEqual({ key: 'on', day: '2026-10-12' });
    expect(whenLabel({ daysLeft: 4, runOutDay: '2026-10-13' }, 'weekOrTwo')).toEqual({ key: 'inDays', count: 4 });
  });

  it('draws the last 30 days with today last', () => {
    const slots = timeline(['2026-09-10', '2026-10-01', TODAY], TODAY);
    expect(slots).toHaveLength(30);
    expect(slots[0]).toBe(true);
    expect(slots[29]).toBe(true);
    expect(slots.filter(Boolean)).toHaveLength(3);
    expect(boughtInLast(['2026-09-09', '2026-09-10', TODAY], TODAY)).toBe(2);
  });

  it('dates a trip by its last tick', () => {
    expect(tripDay(list('a', [line('Milk', '2026-10-03'), line('Eggs', '2026-10-04')]))).toBe('2026-10-04');
  });
});

describe('prices', () => {
  it('calibrates from up to five paid lists, clamped to 0.8–1.5', () => {
    expect(calibrationFactor([])).toBeNull();
    expect(calibrationFactor([{ paidMinor: 1100, estimateMinor: 1000 }])).toBeCloseTo(1.1);
    expect(calibrationFactor([{ paidMinor: 400, estimateMinor: 1000 }])).toBe(0.8);
    expect(calibrationFactor([{ paidMinor: 3000, estimateMinor: 1000 }])).toBe(1.5);
    const six = Array.from({ length: 6 }, (_, i) => ({ paidMinor: i === 5 ? 99999 : 1000, estimateMinor: 1000 }));
    expect(calibrationFactor(six)).toBe(1);
  });

  it('rounds up to the next 0.10 without paid data and to the cent with it', () => {
    expect(shownPriceMinor(111, null, 'EUR')).toBe(120);
    expect(shownPriceMinor(120, null, 'EUR')).toBe(120);
    expect(shownPriceMinor(57, null, 'RUB')).toBe(57);
    expect(shownPriceMinor(111, 1.1, 'EUR')).toBe(123);
    expect(shownPriceMinor(0, null, 'EUR')).toBe(0);
  });
});

describe('Not a usual', () => {
  it('holds until a line with that name is added after the mark', () => {
    const marks = { milk: '2026-10-05T10:00:00.000Z' };
    const before = [list('a', [line('Milk', '2026-10-04', { created_at: '2026-10-04T09:00:00+00:00' })])];
    expect(activeNotUsual(marks, before).has('milk')).toBe(true);
    const after = [...before, list('b', [line('Milk', '2026-10-06', { is_checked: false, created_at: '2026-10-06T08:00:00.123456+00:00' })])];
    expect(activeNotUsual(marks, after).has('milk')).toBe(false);
  });
});
