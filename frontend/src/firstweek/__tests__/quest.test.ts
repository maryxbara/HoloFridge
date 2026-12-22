import { DISMISSED_ID, currentDay, dayDoneId, doneDays, homeCardVisible, inFirstWeek, rowState } from '../quest';

const now = new Date('2026-11-04T10:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();
const ids = (...days: number[]) => days.map(dayDoneId);

describe('first week days', () => {
  it('finishes days in any order, and day 7 once days 1–6 are done', () => {
    expect([...doneDays(ids(2, 5))].sort()).toEqual([2, 5]);
    expect(doneDays(ids(1, 2, 3, 4, 5, 6)).has(7)).toBe(true);
    expect(doneDays([...ids(1, 2, 3, 4, 5), dayDoneId(7)]).has(7)).toBe(false);
  });

  it('makes the first unfinished day today, and none once all seven are done', () => {
    const done = doneDays(ids(1, 2, 4));
    expect(currentDay(done)).toBe(3);
    expect([1, 3, 4, 5].map((d) => rowState(d, done))).toEqual(['done', 'today', 'done', 'upcoming']);
    expect(currentDay(doneDays(ids(1, 2, 3, 4, 5, 6)))).toBeNull();
  });

  it('counts seven days from signup', () => {
    expect(inFirstWeek(daysAgo(0), now)).toBe(true);
    expect(inFirstWeek(daysAgo(6.9), now)).toBe(true);
    expect(inFirstWeek(daysAgo(7), now)).toBe(false);
    expect(inFirstWeek(null, now)).toBe(false);
  });

  it('shows the Home card in the first week until it is hidden or everything is done', () => {
    expect(homeCardVisible(daysAgo(2), ids(1), now)).toBe(true);
    expect(homeCardVisible(daysAgo(2), [DISMISSED_ID], now)).toBe(false);
    expect(homeCardVisible(daysAgo(2), ids(1, 2, 3, 4, 5, 6), now)).toBe(false);
    expect(homeCardVisible(daysAgo(8), [], now)).toBe(false);
  });
});
