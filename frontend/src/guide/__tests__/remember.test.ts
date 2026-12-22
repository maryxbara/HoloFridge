jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (name: string) => `tr:${name}` }));

import { rememberDue, rememberLine, type RememberGate } from '../remember';
import { rememberText } from '../copy';
import type { FallbackLine } from '../fallback';
import type { InventoryItem } from '@/store/useInventoryStore';

const now = new Date(2026, 10, 6, 9, 0);
const day = (n: number) => {
  const d = new Date(2026, 10, 6 + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const item = (name: string, days: number): InventoryItem => ({ id: `id-${name}`, name, quantity: 1, location: 'fridge', expiration_date: day(days) }) as InventoryItem;
const rescued: FallbackLine = { id: 'yesterday_rescue', key: 'guide.fallback.yesterday_rescue', params: { item: 'Spinach' }, target: { kind: 'rescue' } };
const home: FallbackLine = { id: 'yesterday_home', key: 'guide.fallback.yesterday_home', target: null };
const streak: FallbackLine = { id: 'streak', key: 'guide.fallback.streak', params: { count: 3 }, target: { kind: 'streak' } };
const morning: FallbackLine = { id: 'morning', key: 'guide.fallback.morning', target: null };

describe('rememberLine', () => {
  it("yesterday's first real thing, then the own item ending soonest; the tap goes to Rescue", () => {
    expect(rememberLine([rescued, home, streak, morning], [item('Rice', 30), item('Yogurt', 1), item('Milk', 2)], now)).toEqual({
      yesterday: rescued,
      next: { name: 'Yogurt' },
      target: { kind: 'rescue' },
    });
  });

  it("nothing due today: yesterday's line alone, tapping to yesterday's own screen", () => {
    expect(rememberLine([home, morning], [item('Rice', 30)], now)).toEqual({ yesterday: home, next: null, target: null });
  });

  it('nothing from yesterday: nothing to say, whatever else Holo knows', () => {
    expect(rememberLine([streak, morning], [item('Yogurt', 0)], now)).toBeNull();
  });
});

describe('rememberDue', () => {
  const gate: RememberGate = { now, rememberedDay: day(-1), today: day(0), firstWeek: false, tourActive: false, quiet: true };
  it('once a day, from 06:00 until Holo falls asleep at 23:00', () => {
    expect(rememberDue(gate)).toBe(true);
    expect(rememberDue({ ...gate, rememberedDay: null })).toBe(true);
    expect(rememberDue({ ...gate, rememberedDay: day(0) })).toBe(false);
    expect(rememberDue({ ...gate, now: new Date(2026, 10, 6, 5, 59) })).toBe(false);
    expect(rememberDue({ ...gate, now: new Date(2026, 10, 6, 6, 0) })).toBe(true);
    expect(rememberDue({ ...gate, now: new Date(2026, 10, 6, 22, 59) })).toBe(true);
    expect(rememberDue({ ...gate, now: new Date(2026, 10, 6, 23, 0) })).toBe(false);
  });

  it('never in the first week, during a hand tour, or with something else open', () => {
    expect(rememberDue({ ...gate, firstWeek: true })).toBe(false);
    expect(rememberDue({ ...gate, tourActive: true })).toBe(false);
    expect(rememberDue({ ...gate, quiet: false })).toBe(false);
  });
});

describe('rememberText', () => {
  const t = ((key: string, p?: Record<string, unknown>) => `${key}${p ? JSON.stringify(p) : ''}`) as never;
  it("yesterday's sentence, then today's next item on its own line, both named as the app names them", () => {
    expect(rememberText(t, { yesterday: rescued, next: { name: 'Yogurt' }, target: { kind: 'rescue' } }, 'uk')).toBe(
      'guide.fallback.yesterday_rescue{"item":"tr:Spinach"}\nguide.remember.next{"item":"tr:Yogurt"}',
    );
    expect(rememberText(t, { yesterday: home, next: null, target: null }, 'uk')).toBe('guide.fallback.yesterday_home{}');
  });
});
