jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
import { isDarkColor, winterCountdown, winterSeason } from '../winter';

describe('winter mood', () => {
  it('is on 1 Dec – 14 Jan only', () => {
    expect(winterSeason(new Date(2026, 10, 24))).toBe(false);
    expect(winterSeason(new Date(2026, 10, 25))).toBe(true);
    expect(winterSeason(new Date(2026, 11, 1))).toBe(true);
    expect(winterSeason(new Date(2027, 0, 14))).toBe(true);
    expect(winterSeason(new Date(2027, 0, 15))).toBe(false);
  });
  it('counts to Christmas, then New Year', () => {
    expect(winterCountdown(new Date(2026, 11, 24, 9))).toEqual({ kind: 'christmas', days: 1 });
    expect(winterCountdown(new Date(2026, 11, 25, 9))).toEqual({ kind: 'christmas_today' });
    expect(winterCountdown(new Date(2026, 11, 26, 9))).toEqual({ kind: 'new_year', days: 6 });
    expect(winterCountdown(new Date(2027, 0, 1, 9))).toEqual({ kind: 'new_year_today' });
    expect(winterCountdown(new Date(2027, 0, 5, 9))).toEqual({ kind: 'winter' });
  });
  it('reads the theme background', () => {
    expect(isDarkColor('#0A0A0A')).toBe(true);
    expect(isDarkColor('#F5F7FA')).toBe(false);
  });
});
