import { cardVisible, checkItems, checkWeek, FRIDGE_CHECK_MAX, nextMidnight } from '../check';

const item = (over: Record<string, unknown>) =>
  ({
    id: Math.random().toString(36).slice(2),
    user_id: 'u',
    name: 'Milk',
    category: 'dairy_eggs',
    location: 'fridge',
    quantity: 1,
    unit: 'pcs',
    is_open: false,
    expiration_date: null,
    price_per_unit: null,
    use_first_score: 0,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...over,
  }) as any;

describe('checkWeek', () => {
  it('names the week by its Sunday on Sunday and Monday', () => {
    expect(checkWeek(new Date(2026, 11, 13, 10))).toBe('2026-12-13');
    expect(checkWeek(new Date(2026, 11, 14, 10))).toBe('2026-12-13');
  });
  it('offers nothing on other days', () => {
    expect(checkWeek(new Date(2026, 11, 15, 10))).toBeNull();
    expect(checkWeek(new Date(2026, 11, 19, 10))).toBeNull();
  });
});

describe('checkItems', () => {
  const now = new Date(2026, 11, 13, 12);
  it('leaves out the freezer and empty rows', () => {
    const rows = checkItems([item({ location: 'freezer' }), item({ quantity: 0 }), item({ name: 'Eggs' })], now);
    expect(rows.map((r) => r.name)).toEqual(['Eggs']);
  });
  it('puts past-date and soonest-ending first, then the least recently touched', () => {
    const rows = checkItems(
      [
        item({ name: 'No date new', updated_at: '2026-12-12T10:00:00Z' }),
        item({ name: 'Ends in 3', expiration_date: '2026-12-16' }),
        item({ name: 'Past', expiration_date: '2026-12-10' }),
        item({ name: 'No date old', updated_at: '2026-11-01T10:00:00Z' }),
      ],
      now,
    );
    expect(rows.map((r) => r.name)).toEqual(['Past', 'Ends in 3', 'No date old', 'No date new']);
  });
  it('asks about at most FRIDGE_CHECK_MAX products', () => {
    const many = Array.from({ length: 30 }, (_, i) => item({ name: `P${i}` }));
    expect(checkItems(many, now)).toHaveLength(FRIDGE_CHECK_MAX);
  });
});

describe('cardVisible', () => {
  const sun = new Date(2026, 11, 13, 10);
  const wed = new Date(2026, 11, 16, 10);
  const none = { doneWeek: null, hiddenWeek: null };
  it('shows on Sunday and Monday with three or more products', () => {
    expect(cardVisible(none, 3, sun)).toBe(true);
    expect(cardVisible(none, 3, new Date(2026, 11, 14, 10))).toBe(true);
    expect(cardVisible(none, 2, sun)).toBe(false);
  });
  it('stays away once done or hidden this week, and returns the next Sunday', () => {
    expect(cardVisible({ doneWeek: '2026-12-13', hiddenWeek: null, lastDoneAt: sun.getTime() }, 5, sun)).toBe(false);
    expect(cardVisible({ doneWeek: null, hiddenWeek: '2026-12-13' }, 5, sun)).toBe(false);
    expect(cardVisible({ doneWeek: '2026-12-13', hiddenWeek: '2026-12-13', lastDoneAt: sun.getTime() }, 5, new Date(2026, 11, 20, 10))).toBe(true);
  });
  it('a check done on Saturday covers the Sunday after it', () => {
    const sat = new Date(2026, 11, 12, 18);
    expect(cardVisible({ ...none, lastDoneAt: sat.getTime() }, 5, sun)).toBe(false);
  });
  it('on any day once a week has passed since the last check', () => {
    expect(cardVisible({ ...none, lastDoneAt: new Date(2026, 11, 8, 10).getTime() }, 5, wed)).toBe(true);
    expect(cardVisible({ ...none, lastDoneAt: new Date(2026, 11, 12, 10).getTime() }, 5, wed)).toBe(false);
    expect(cardVisible(none, 5, wed)).toBe(false);
  });
  it('the × hides it until midnight', () => {
    const state = { ...none, lastDoneAt: new Date(2026, 11, 1).getTime(), hiddenUntil: nextMidnight(wed) };
    expect(cardVisible(state, 5, wed)).toBe(false);
    expect(cardVisible(state, 5, new Date(2026, 11, 17, 9))).toBe(true);
  });
});
