/**
 * Check-in replies: counts are this week's own rows, an item that "can wait"
 * is a real own fridge item that ends later in the same week, and with no
 * such item the reply carries no item at all.
 */

jest.mock('@/services/supabase', () => ({ supabase: {} }));

import type { InventoryItem } from '@/store/useInventoryStore';
import { checkinTimeOf, cookedThisWeek, inCheckinWindow, itemThatCanWait, replyFor, weekStart, type CheckinRow } from '../checkin';

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min, 0, 0);
const iso = (date: Date) => date.toISOString();

// 2026-11-04 is a Wednesday.
const WED = '2026-11-04';

const item = (over: Partial<InventoryItem>): InventoryItem =>
  ({ id: 'i1', name: 'Yogurt', quantity: 1, location: 'fridge', expiration_date: iso(at(2026, 11, 6)), ...over }) as InventoryItem;

const fmt = {
  productName: (n: string) => n.toUpperCase(),
  weekday: (d: Date) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()],
};

describe('check-in window', () => {
  it('opens at 19:30 and stays open until midnight', () => {
    expect(inCheckinWindow(at(2026, 11, 4, 19, 29))).toBe(false);
    expect(inCheckinWindow(at(2026, 11, 4, 19, 30))).toBe(true);
    expect(inCheckinWindow(at(2026, 11, 4, 23, 59))).toBe(true);
    expect(inCheckinWindow(at(2026, 11, 5, 0, 0))).toBe(false);
  });

  it('opens at the chosen time instead', () => {
    const start = checkinTimeOf('20:45');
    expect(inCheckinWindow(at(2026, 11, 4, 20, 44), start)).toBe(false);
    expect(inCheckinWindow(at(2026, 11, 4, 20, 45), start)).toBe(true);
  });

  it('reads an unusable stored time as 19:30', () => {
    expect(checkinTimeOf('18:05')).toEqual({ hour: 18, minute: 5 });
    for (const bad of [undefined, null, '', '25:00', '7pm', '19:75']) expect(checkinTimeOf(bad)).toEqual({ hour: 19, minute: 30 });
  });
});

describe('cookedThisWeek', () => {
  const rows: CheckinRow[] = [
    { day: '2026-11-01', outcome: 'cooked' }, // Sunday, the week before
    { day: '2026-11-02', outcome: 'cooked' },
    { day: '2026-11-03', outcome: 'ate_out' },
    { day: WED, outcome: 'cooked' },
  ];

  it('weeks start on Monday', () => {
    expect(weekStart(WED)).toBe('2026-11-02');
    expect(weekStart('2026-11-08')).toBe('2026-11-02');
    expect(weekStart('2026-11-09')).toBe('2026-11-09');
  });

  it('counts only cooked evenings from Monday to that evening', () => {
    expect(cookedThisWeek(rows, WED)).toBe(2);
    expect(cookedThisWeek(rows, '2026-11-02')).toBe(1);
  });
});

describe('itemThatCanWait', () => {
  it('picks the own fridge item that ends soonest, from tomorrow until Sunday', () => {
    const items = [
      item({ id: 'a', name: 'Milk', expiration_date: iso(at(2026, 11, 7)) }),
      item({ id: 'b', name: 'Yogurt', expiration_date: iso(at(2026, 11, 6)) }),
    ];
    const found = itemThatCanWait(items, WED);
    expect(found?.item.name).toBe('Yogurt');
    expect(found?.date.getDay()).toBe(5);
  });

  it('leaves out today, next week, the freezer, shared items and empty items', () => {
    const items = [
      item({ id: 'today', expiration_date: iso(at(2026, 11, 4)) }),
      item({ id: 'next', expiration_date: iso(at(2026, 11, 9)) }),
      item({ id: 'frz', location: 'freezer' }),
      item({ id: 'family_x' }),
      item({ id: 'zero', quantity: 0 }),
      item({ id: 'nodate', expiration_date: undefined }),
    ];
    expect(itemThatCanWait(items, WED)).toBeNull();
  });

  it('has nothing to offer on a Sunday', () => {
    expect(itemThatCanWait([item({ expiration_date: iso(at(2026, 11, 9)) })], '2026-11-08')).toBeNull();
  });
});

describe('replyFor', () => {
  const rows: CheckinRow[] = [
    { day: '2026-11-02', outcome: 'cooked' },
    { day: WED, outcome: 'cooked' },
  ];

  it('cooked: the week count', () => {
    expect(replyFor({ outcome: 'cooked', day: WED, rows, items: [], ...fmt })).toEqual({
      key: 'checkin.reply.cooked',
      params: { count: 2 },
    });
  });

  it('ate out: names a real item and its weekday', () => {
    expect(replyFor({ outcome: 'ate_out', day: WED, rows, items: [item({})], ...fmt })).toEqual({
      key: 'checkin.reply.ate_out',
      params: { item: 'YOGURT', day: 'Fri' },
    });
  });

  it('ate out with nothing ending this week: no item line', () => {
    expect(replyFor({ outcome: 'ate_out', day: WED, rows, items: [], ...fmt })).toEqual({ key: 'checkin.reply.ate_out_none' });
  });

  it('skipped', () => {
    expect(replyFor({ outcome: 'skipped', day: WED, rows, items: [item({})], ...fmt })).toEqual({ key: 'checkin.reply.skipped' });
  });
});
