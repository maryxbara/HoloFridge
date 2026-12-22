jest.mock('@/services/supabase', () => ({ supabase: {} }));

import { activeGoal, goalLine, jarEmpty, jarFill, jarMonths, parseGoal, splitMonths, tally, type MonthTally } from '../jar';
import { toServerBody } from '@/store/settingsFields';
import type { OutcomeTally } from '@/rescue/outcomes';

const row = (outcome: OutcomeTally['outcome'], value: number | null, created_at = '2026-11-10T12:00:00.000Z', currency: string | null = value === null ? null : 'EUR'): OutcomeTally => ({
  outcome,
  value,
  currency,
  created_at,
});
const month = (over: Partial<MonthTally>): MonthTally => ({ rescued: 0, thrown: 0, kept: 0, keptPriced: 0, lost: 0, lostPriced: 0, ...over });

describe('tally', () => {
  it('counts every tap and adds money only from priced rows in the currency', () => {
    const t = tally(
      [row('rescued_cooked', 3.2), row('rescued_frozen', null), row('used', '1.10' as unknown as number), row('used', 9, undefined, 'USD'), row('wasted', 2.05), row('wasted', null)],
      'EUR',
    );
    expect(t).toEqual({ rescued: 4, thrown: 2, kept: 4.3, keptPriced: 2, lost: 2.05, lostPriced: 1 });
  });

  it('nothing tapped: all zero', () => {
    expect(tally([], 'EUR')).toEqual(month({}));
  });
});

describe('splitMonths', () => {
  it('splits by the local month of the tap and leaves older rows out', () => {
    const now = new Date(2026, 10, 15, 12);
    const months = jarMonths(now);
    expect(months.thisStart).toEqual(new Date(2026, 10, 1));
    expect(months.lastStart).toEqual(new Date(2026, 9, 1));
    expect(months.nextStart).toEqual(new Date(2026, 11, 1));
    const at = (d: Date) => d.toISOString();
    const { current, previous } = splitMonths(
      [row('used', 5, at(new Date(2026, 10, 1, 0, 0, 1))), row('used', 4, at(new Date(2026, 9, 31, 23, 59))), row('used', 9, at(new Date(2026, 8, 30, 12)))],
      months,
      'EUR',
    );
    expect(current.kept).toBe(5);
    expect(previous.kept).toBe(4);
  });

  it('January looks back to December of the year before', () => {
    expect(jarMonths(new Date(2027, 0, 3)).lastStart).toEqual(new Date(2026, 11, 1));
  });
});

describe('jarFill', () => {
  it('with a goal: kept over goal, full at the goal and past it', () => {
    expect(jarFill(month({ rescued: 3, kept: 31, keptPriced: 3 }), month({}), 50)).toBeCloseTo(0.62);
    expect(jarFill(month({ rescued: 3, kept: 80, keptPriced: 3 }), month({}), 50)).toBe(1);
  });

  it('no goal: this month over the larger of this month and last month', () => {
    expect(jarFill(month({ rescued: 2, kept: 6, keptPriced: 2 }), month({ rescued: 4, kept: 12, keptPriced: 4 }), null)).toBe(0.5);
    expect(jarFill(month({ rescued: 5, kept: 20, keptPriced: 5 }), month({ rescued: 4, kept: 12, keptPriced: 4 }), null)).toBe(1);
  });

  it('no goal and no priced last month: a priced rescue this month fills half', () => {
    expect(jarFill(month({ rescued: 1, kept: 2.5, keptPriced: 1 }), month({ rescued: 3 }), null)).toBe(0.5);
  });

  it('nothing at all this month: the empty jar, goal or not', () => {
    expect(jarEmpty(month({}))).toBe(true);
    expect(jarFill(month({}), month({ rescued: 4, kept: 12, keptPriced: 4 }), null)).toBe(0);
    expect(jarFill(month({}), month({}), 50)).toBe(0);
  });

  it('taps this month but none priced, and no priced last month: no money to show, no fill', () => {
    const current = month({ rescued: 2, thrown: 1 });
    expect(jarEmpty(current)).toBe(false);
    expect(jarFill(current, month({}), null)).toBe(0);
  });
});

describe('goal', () => {
  it('a goal in another currency is not converted and counts as unset', () => {
    expect(activeGoal(50, 'EUR', 'EUR')).toBe(50);
    expect(activeGoal(50, 'USD', 'EUR')).toBeNull();
    expect(activeGoal(null, null, 'EUR')).toBeNull();
    expect(activeGoal(0, 'EUR', 'EUR')).toBeNull();
  });

  it.each([
    ['50', 50],
    ['12,5', 12.5],
    [' 1 000.25 ', 1000.25],
    ['0', null],
    ['-5', null],
    ['abc', null],
    ['1.234', null],
    ['', null],
    ['100000000', null],
  ])('parses %p as %p', (text, expected) => {
    expect(parseGoal(text)).toBe(expected);
  });

  it('Holo line: reached, the rest to go, or nothing without a goal or a priced rescue', () => {
    expect(goalLine(month({ rescued: 3, kept: 31, keptPriced: 3 }), 50)).toEqual({ key: 'jar.to_goal', amount: 19 });
    expect(goalLine(month({ rescued: 3, kept: 50, keptPriced: 3 }), 50)).toEqual({ key: 'jar.goal_reached', amount: 50 });
    expect(goalLine(month({ rescued: 3, kept: 31, keptPriced: 3 }), null)).toBeNull();
    expect(goalLine(month({ rescued: 3 }), 50)).toBeNull();
  });

  it('the goal goes to the server as a pair, and "No goal" clears both columns', () => {
    expect(toServerBody({ jarGoal: 50, jarGoalCurrency: 'EUR' }, ['jarGoal', 'jarGoalCurrency'])).toEqual({ jar_goal: 50, jar_goal_currency: 'EUR' });
    expect(toServerBody({ jarGoal: null, jarGoalCurrency: null }, ['jarGoal', 'jarGoalCurrency'])).toEqual({ jar_goal: null, jar_goal_currency: null });
  });
});
