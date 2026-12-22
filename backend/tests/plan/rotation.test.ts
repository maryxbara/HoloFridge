/**
 * Meal plan rotation (S21): title identity, never-repeat within the week and
 * against history, the avoid list from seen_recipes, civil date helpers.
 */

import { addDays, avoidListFrom, civilToday, isCivilDate, normalizeTitle, planRecipeKey, repeatedFromHistory, repeatedWithinWeek, weekDates } from '../../src/plan/rotation';
import { validWeek } from './fixtures';

describe('title identity', () => {
  it('normalises case, diacritics and punctuation', () => {
    expect(normalizeTitle('Crème Brûlée!')).toBe('creme brulee');
    expect(normalizeTitle('  Shakshuka  with   feta ')).toBe('shakshuka with feta');
    expect(planRecipeKey('Shakshuka with Feta')).toBe('plan-shakshuka-with-feta');
  });
});

describe('never-repeat', () => {
  it('finds a title that occurs twice in the week, however it is cased', () => {
    const week = validWeek();
    week.days[5].dinner.title = 'breakfast 0';
    expect(repeatedWithinWeek(week as any)).toEqual(['breakfast 0']);
    expect(repeatedWithinWeek(validWeek() as any)).toEqual([]);
  });

  it('finds titles the user has seen recently', () => {
    const week = validWeek();
    expect(repeatedFromHistory(week as any, ['Lunch 2', 'something else'])).toEqual(['Lunch 2']);
    expect(repeatedFromHistory(week as any, [])).toEqual([]);
  });

  it('builds the avoid list from plan keys and library keys, deduplicated and capped', () => {
    const rows = [{ recipe_key: 'plan-shakshuka-with-feta' }, { recipe_key: 'plan-shakshuka-with-feta' }, { recipe_key: 'lib-123' }, { recipe_key: '' }];
    expect(avoidListFrom(rows)).toEqual(['shakshuka with feta', 'lib-123']);
    expect(avoidListFrom(rows, 1)).toEqual(['shakshuka with feta']);
  });
});

describe('civil dates', () => {
  it('adds days across month ends and lists the seven dates of a week', () => {
    expect(addDays('2026-10-30', 3)).toBe('2026-11-02');
    expect(weekDates('2026-10-05')).toEqual(['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11']);
  });

  it("derives the user's civil date from a JS offset (minutes west of UTC)", () => {
    const now = new Date('2026-10-07T23:30:00Z');
    expect(civilToday(now, 0)).toBe('2026-10-07');
    expect(civilToday(now, -180)).toBe('2026-10-08'); // Kyiv summer time, UTC+3
    expect(civilToday(now, 300)).toBe('2026-10-07'); // New York, UTC-5
  });

  it('validates civil dates strictly', () => {
    expect(isCivilDate('2026-10-07')).toBe(true);
    expect(isCivilDate('2026-13-07')).toBe(false);
    expect(isCivilDate('2026-02-30')).toBe(false);
    expect(isCivilDate(20261007)).toBe(false);
  });
});
