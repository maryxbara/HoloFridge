jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import { ADVENT_DOORS, adventSeason, adventYear, doneThisYear, openUpTo, opensIn, todaysDoor } from '../advent';

describe('advent', () => {
  it('has 24 doors, each with a place to open', () => {
    expect(ADVENT_DOORS).toHaveLength(24);
    ADVENT_DOORS.forEach((d, i) => {
      expect(d.day).toBe(i + 1);
      expect('tab' in d.target || 'screen' in d.target).toBe(true);
    });
  });
  it('opens doors by date', () => {
    expect(openUpTo(new Date(2026, 10, 30))).toBe(0);
    expect(openUpTo(new Date(2026, 11, 5))).toBe(5);
    expect(openUpTo(new Date(2026, 11, 28))).toBe(24);
    // Doors follow the date, not the day the app was installed (Mariia, 1 Dec 2026):
    // a first open on 20 December shows 20 open doors, and today's door is the 20th.
    const dec20 = new Date(2026, 11, 20, 9);
    expect(openUpTo(dec20, dec20.getTime())).toBe(20);
    expect(todaysDoor([], dec20, dec20.getTime())).toBe(20);
    expect(adventSeason(new Date(2026, 11, 24))).toBe(true);
    expect(adventSeason(new Date(2026, 11, 25))).toBe(false);
  });
  it('opens one door a day in the preview, from the day it was first opened', () => {
    const prev = process.env.EXPO_PUBLIC_WINTER_PREVIEW;
    process.env.EXPO_PUBLIC_WINTER_PREVIEW = '1';
    const start = new Date(2026, 10, 25, 16).getTime();
    expect(openUpTo(new Date(2026, 10, 25, 23), start)).toBe(1);
    expect(openUpTo(new Date(2026, 10, 26, 8), start)).toBe(2);
    expect(openUpTo(new Date(2026, 10, 25, 23), null)).toBe(1);
    expect(opensIn(4, new Date(2026, 10, 26, 8), start)).toBe(2);
    // December follows the real date even in the preview.
    expect(openUpTo(new Date(2026, 11, 5), start)).toBe(5);
    process.env.EXPO_PUBLIC_WINTER_PREVIEW = prev;
  });
  it('picks today, or the first missed door when today is done', () => {
    const d = new Date(2026, 11, 5);
    expect(todaysDoor([], d)).toBe(5);
    expect(todaysDoor([5], d)).toBe(1);
    expect(todaysDoor([1, 2, 3, 4, 5], d)).toBe(5);
  });
  it('keeps the doors of this season only', () => {
    expect(adventYear(new Date(2027, 0, 3))).toBe(2026);
    expect(doneThisYear({ year: 2025, done: [1, 2] }, new Date(2026, 11, 3))).toEqual([]);
    expect(doneThisYear({ year: 2026, done: [1, 2] }, new Date(2026, 11, 3))).toEqual([1, 2]);
  });
});

import { reservedIds, thawDay } from '../holidayTable';
describe('holiday table', () => {
  it('keeps this season only and knows the thaw day', () => {
    expect([...reservedIds({ year: 2026, ids: ['a'] }, new Date(2026, 11, 10))]).toEqual(['a']);
    expect(reservedIds({ year: 2025, ids: ['a'] }, new Date(2026, 11, 10)).size).toBe(0);
    expect(thawDay(new Date(2026, 11, 23))).toBe(true);
    expect(thawDay(new Date(2026, 11, 22))).toBe(false);
  });
});
