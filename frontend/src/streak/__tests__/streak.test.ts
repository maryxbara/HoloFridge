/**
 * Days-in-a-row streak (9 Oct): a day counts the first time the app opens on
 * it, a missed day starts again at 1, milestones 3 · 7 · 14 · 30 · 60 · 90 ·
 * 180 · 365 (20 Oct) unlock a kept library recipe once, and unlocked recipes
 * stay after a reset.
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: {} }) }));

import i18next from 'i18next';
import en from '@/i18n/locales/en.json';
import uk from '@/i18n/locales/ua.json';
import {
  STREAK_RECIPE_IDS,
  STREAK_REWARDS,
  avoidedFor,
  isMilestone,
  nextMilestone,
  rewardRecipeId,
  safeAlternativeId,
} from '../rewards';
import { EMPTY_STREAK, addDays, advance, currentCount, dayKey, onCurrentRewards, useStreakStore, type StreakData } from '../useStreakStore';
import { milestoneTrack, nextLockedReward, rewardTimeline, weekRow } from '../view';

const run = (from: string, n: number, start: StreakData = EMPTY_STREAK): StreakData => {
  let s = start;
  for (let i = 0; i < n; i++) s = advance(s, addDays(from, i));
  return s;
};

describe('streak counting', () => {
  it('counts each local day once; one missed day a week pauses, a second one starts again (proposal §6)', () => {
    let s = advance(EMPTY_STREAK, '2026-10-01');
    expect(s.count).toBe(1);
    expect(advance(s, '2026-10-01')).toBe(s);
    s = advance(s, '2026-10-02');
    expect(s.count).toBe(2);
    // Sat 3 Oct missed: the rest day of the week starting Mon 28 Sep.
    s = advance(s, '2026-10-04');
    expect(s.count).toBe(3);
    expect(s.restWeek).toBe('2026-09-28');
    expect(s.days).toEqual(['2026-10-01', '2026-10-02', '2026-10-04']);
    // Mon 5 Oct missed: a new week, so a new rest day.
    s = advance(s, '2026-10-06');
    expect(s.count).toBe(4);
    expect(s.restWeek).toBe('2026-10-05');
    // Wed 7 Oct missed in the same week: the count starts again, best stays.
    s = advance(s, '2026-10-08');
    expect(s.count).toBe(1);
    expect(s.best).toBe(4);
    expect(s.restWeek).toBeNull();
  });

  it('two missed days in a row always start again', () => {
    const s = advance(advance(EMPTY_STREAK, '2026-10-01'), '2026-10-02');
    expect(advance(s, '2026-10-05').count).toBe(1);
  });

  it('crosses month and year ends by the calendar', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(run('2026-12-30', 3).count).toBe(3);
  });

  it('reads the stored count while the streak can still be kept, 0 once it cannot', () => {
    const s = run('2026-10-01', 5);
    expect(currentCount(s, '2026-10-05')).toBe(5);
    expect(currentCount(s, '2026-10-06')).toBe(5);
    // 6 Oct missed, the week's rest day still free: the count holds one more day.
    expect(currentCount(s, '2026-10-07')).toBe(5);
    expect(currentCount(s, '2026-10-08')).toBe(0);
    // Same gap, rest day already used this week: 0.
    expect(currentCount({ ...s, restWeek: '2026-10-05' }, '2026-10-07')).toBe(0);
    expect(currentCount(EMPTY_STREAK, '2026-10-07')).toBe(0);
  });

  it('keeps two weeks of opened days', () => {
    expect(run('2026-09-01', 20).days).toHaveLength(14);
  });
});

describe('milestones and kept recipes', () => {
  it('milestones are 3, 7, 14, 30, 60, 90, 180 and 365', () => {
    const days = Array.from({ length: 400 }, (_, i) => i + 1).filter(isMilestone);
    expect(days).toEqual([3, 7, 14, 30, 60, 90, 180, 365]);
    expect([0, 3, 6, 7, 13, 14, 29, 30, 59, 60, 90, 179, 180, 364, 365, 400].map(nextMilestone)).toEqual([
      3, 7, 7, 14, 14, 30, 30, 60, 60, 90, 180, 180, 365, 365, 365, 365,
    ]);
  });

  it('unlocks the recipe on its day once and leaves it pending until Holo shows it', () => {
    let s = run('2026-10-01', 3);
    expect(s.unlocked).toEqual([3]);
    expect(s.pending).toBe(3);
    s = run('2026-10-04', 4, s);
    expect(s.count).toBe(7);
    expect(s.unlocked).toEqual([3, 7]);
    expect(s.pending).toBe(7);
  });

  it('a reset keeps unlocked recipes and does not unlock them again', () => {
    let s = { ...run('2026-10-01', 7), pending: null };
    s = advance(s, '2026-10-10');
    expect(s.count).toBe(1);
    s = run('2026-10-11', 2, s);
    expect(s.count).toBe(3);
    expect(s.unlocked).toEqual([3, 7]);
    expect(s.pending).toBeNull();
  });

  it('days between milestones unlock nothing; a year unlocks all eight', () => {
    const half = run('2026-01-01', 200);
    expect(half.unlocked).toEqual([3, 7, 14, 30, 60, 90, 180]);
    const year = run('2026-01-01', 365);
    expect(year.unlocked).toEqual(STREAK_REWARDS.map((r) => r.day));
    expect(year.pending).toBe(365);
  });

  it('an app update keeps every unlock and grants 180 and 365 to streaks that passed them', () => {
    const before: StreakData = { ...run('2026-01-01', 160), unlocked: [3, 7, 14, 30, 60, 90, 120, 150], pending: 150 };
    const after = onCurrentRewards(before);
    expect(after.unlocked).toEqual([3, 7, 14, 30, 60, 90]);
    expect(after.pending).toBeNull();
    expect(after.count).toBe(before.count);
    expect(after.best).toBe(before.best);
    const long = onCurrentRewards({ ...before, best: 200, unlocked: [3, 7, 14, 30, 60, 90, 120, 150, 180] });
    expect(long.unlocked).toEqual([3, 7, 14, 30, 60, 90, 180]);
    // A streak lost before its unlock was recorded still gets what its best reached.
    expect(onCurrentRewards({ ...EMPTY_STREAK, best: 31, unlocked: [] }).unlocked).toEqual([3, 7, 14, 30]);
    expect(onCurrentRewards(EMPTY_STREAK).unlocked).toEqual([]);
  });

  it('the stored streak from the previous version is migrated, not reset', () => {
    const { migrate, version } = useStreakStore.persist.getOptions();
    expect(version).toBe(1);
    const stored = { lastDay: '2026-10-19', count: 125, best: 125, days: ['2026-10-19'], restWeek: null, unlocked: [3, 7, 14, 30, 60, 90, 120], pending: 120 };
    expect(migrate!(stored, 0)).toMatchObject({ lastDay: '2026-10-19', count: 125, best: 125, days: ['2026-10-19'], unlocked: [3, 7, 14, 30, 60, 90], pending: null });
  });

  it('a clash with the diet or allergies shows the dietary-safe recipe; the line offers it to everyone else', () => {
    const shown = (avoided: ReadonlySet<string>) => STREAK_REWARDS.map((r) => (rewardRecipeId(r, avoided) === r.id ? 'main' : 'safe'));
    const none = avoidedFor({});
    expect(shown(none)).toEqual(Array(8).fill('main'));
    expect(STREAK_REWARDS.map((r) => safeAlternativeId(r, none))).toEqual(STREAK_REWARDS.map((r) => r.safeId));

    expect(shown(avoidedFor({ dietType: 'vegan' }))).toEqual(Array(8).fill('safe'));
    expect(STREAK_REWARDS.map((r) => safeAlternativeId(r, avoidedFor({ dietType: 'vegan' })))).toEqual(Array(8).fill(null));
    // Fish (3), shrimp (14) and turkey (60) are out; the dairy and egg recipes stay.
    expect(shown(avoidedFor({ dietType: 'vegetarian' }))).toEqual(['safe', 'main', 'safe', 'main', 'safe', 'main', 'main', 'main']);
    expect(shown(avoidedFor({ dietType: 'pescatarian' }))).toEqual(['main', 'main', 'main', 'main', 'safe', 'main', 'main', 'main']);
    expect(shown(avoidedFor({ dietType: 'glutenFree' }))).toEqual(['safe', 'main', 'main', 'safe', 'main', 'safe', 'safe', 'safe']);
    expect(shown(avoidedFor({ dietType: 'balanced', goals: ['dairy_free'] }))).toEqual(['safe', 'safe', 'main', 'safe', 'safe', 'safe', 'safe', 'safe']);
    expect(shown(avoidedFor({ dietType: 'kosher' }))).toEqual(['main', 'main', 'safe', 'main', 'safe', 'main', 'main', 'main']);
    expect(shown(avoidedFor({ dietType: 'high_protein' }))).toEqual(Array(8).fill('main'));

    expect(shown(avoidedFor({ allergies: ['peanuts'] }))).toEqual(['main', 'main', 'safe', 'main', 'main', 'main', 'main', 'main']);
    expect(shown(avoidedFor({ allergies: ['shellfish'] }))[2]).toBe('safe');
    expect(shown(avoidedFor({ allergies: ['soy', 'sulfites'] }))).toEqual(['main', 'safe', 'safe', 'main', 'main', 'safe', 'main', 'main']);
    // Both recipes of day 3 have avocado: the safe one is shown and its page lists what it contains.
    expect(shown(avoidedFor({ allergies: ['avocado'] }))[0]).toBe('safe');
  });

  it('the dietary-safe recipes contain none of the major allergens or animal foods', () => {
    const major = ['gluten', 'wheat', 'dairy', 'lactose', 'eggs', 'fish', 'shellfish', 'crustaceans', 'molluscs', 'peanuts', 'treeNuts', 'soy', 'sesame', 'mustard', 'celery', 'lupin', 'sulfites', 'poultry', 'redMeat', 'pork', 'gelatin', 'honey'];
    for (const r of STREAK_REWARDS) expect({ day: r.day, clash: r.safeContains.filter((k) => major.includes(k)) }).toEqual({ day: r.day, clash: [] });
    expect(new Set(STREAK_RECIPE_IDS).size).toBe(16);
  });

  it('the ids match the list the server keeps out of For you', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs');
    const path = require('path');
    const server: string = fs.readFileSync(path.join(__dirname, '../../../../backend/src/recipes/streakRewards.ts'), 'utf8');
    const current = server.slice(server.indexOf('STREAK_RECIPE_IDS'), server.indexOf(']);'));
    const ids = [...current.matchAll(/'([0-9a-f-]{36})'/g)].map((m: RegExpMatchArray) => m[1]);
    expect([...ids].sort()).toEqual([...STREAK_RECIPE_IDS].sort());
  });
});

describe('what the sheet and screens show', () => {
  it('week row runs Monday to Sunday with done, today, missed and future days', () => {
    // Fri 9 Oct 2026; opened Mon–Thu except Tue.
    const row = weekRow(['2026-10-05', '2026-10-07', '2026-10-08', '2026-10-09'], '2026-10-09');
    expect(row.map((d) => d.weekday)).toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
    expect(row.map((d) => d.state)).toEqual(['done', 'missed', 'done', 'done', 'today', 'future', 'future']);
    expect(weekRow([], '2026-10-11')[6]).toMatchObject({ day: '2026-10-11', state: 'today' });
  });

  it('track shows 3 · 7 · 14 · 30 until day 30, then moves on', () => {
    const five = milestoneTrack(5);
    expect(five.nodes).toEqual([
      { day: 3, state: 'passed' },
      { day: 7, state: 'next' },
      { day: 14, state: 'ahead' },
      { day: 30, state: 'ahead' },
    ]);
    expect(five.fill).toBeCloseTo((0 + 2 / 4) / 3);
    expect(milestoneTrack(1).fill).toBe(0);
    expect(milestoneTrack(35).nodes.map((n) => n.day)).toEqual([7, 14, 30, 60]);
    const thirty = milestoneTrack(30);
    expect(thirty.nodes).toEqual([
      { day: 7, state: 'passed' },
      { day: 14, state: 'passed' },
      { day: 30, state: 'passed' },
      { day: 60, state: 'next' },
    ]);
    expect(thirty.fill).toBeCloseTo(2 / 3);
  });

  it('timeline marks unlocked, the next one with days left, and locked', () => {
    const t = rewardTimeline(5, [3]);
    expect(t.slice(0, 3).map((x) => [x.reward.day, x.state, x.inDays])).toEqual([
      [3, 'unlocked', 0],
      [7, 'next', 2],
      [14, 'locked', 9],
    ]);
    // After a reset the next one is the first still locked, not one already earned.
    expect(nextLockedReward(2, [3, 7])?.day).toBe(14);
  });
});

describe('store and tracker', () => {
  beforeEach(() => useStreakStore.getState().reset());

  it('recordOpen counts today on the device', () => {
    useStreakStore.getState().recordOpen(new Date(2026, 9, 9, 8));
    useStreakStore.getState().recordOpen(new Date(2026, 9, 9, 22));
    expect(useStreakStore.getState()).toMatchObject({ count: 1, lastDay: '2026-10-09' });
    useStreakStore.getState().recordOpen(new Date(2026, 9, 10, 7));
    expect(useStreakStore.getState().count).toBe(2);
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('markShown clears the pending unlock and keeps the recipe', () => {
    useStreakStore.setState(run('2026-10-01', 3));
    useStreakStore.getState().markShown();
    expect(useStreakStore.getState()).toMatchObject({ pending: null, unlocked: [3] });
  });

  it('the tracker counts an open at install and on coming back to the foreground', () => {
    jest.isolateModules(() => {
      const { AppState } = require('react-native');
      const listeners: ((s: string) => void)[] = [];
      const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_e: any, fn: any) => {
        listeners.push(fn);
        return { remove: jest.fn() } as any;
      });
      const store = require('../useStreakStore').useStreakStore;
      const recordOpen = jest.fn();
      store.setState({ recordOpen });
      const { installStreakTracker } = require('../tracker');
      const stop = installStreakTracker();
      expect(recordOpen).toHaveBeenCalledTimes(1);
      expect(installStreakTracker()).toBeInstanceOf(Function);
      listeners.forEach((fn) => fn('background'));
      listeners.forEach((fn) => fn('active'));
      expect(recordOpen).toHaveBeenCalledTimes(2);
      stop();
      spy.mockRestore();
    });
  });
});

describe('flame colours', () => {
  it('the app yellow in dark theme, the "+" turquoise in light theme', () => {
    const { flameColors } = require('../palette');
    const { getColors } = require('@/theme/colors');
    expect(flameColors(getColors('dark')).flame).toBe('#F5C156');
    expect(flameColors(getColors('light')).flame).toBe('#32C0B5');
    expect(flameColors(getColors('light')).ink).toBe(getColors('light').luxuryBlack);
  });
});

describe('copy', () => {
  const i18n = i18next.createInstance();
  beforeAll(async () => {
    await i18n.init({ resources: { en: { translation: en }, uk: { translation: uk } }, lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false } });
  });

  it('English and Ukrainian plurals keep the number, 21 is "one" in Ukrainian', () => {
    expect(i18n.t('streak.days_in_row', { count: 1 })).toBe('1 day in a row');
    expect(i18n.t('streak.days_in_row', { count: 7 })).toBe('7 days in a row');
    const ua = i18n.getFixedT('uk');
    expect(ua('streak.days_in_row', { count: 21 })).toBe('21 день поспіль');
    expect(ua('streak.days_in_row', { count: 3 })).toBe('3 дні поспіль');
    expect(ua('streak.days_in_row', { count: 12 })).toBe('12 днів поспіль');
    expect(ua('streak.sheet.next_in', { count: 2 })).toBe('Наступний рецепт через 2 дні');
  });

  it('Holo lines are one sentence with no exclamation marks', () => {
    for (const key of ['streak.unlock.title', 'streak.sheet.keep', 'streak.screen.subtitle', 'streak.sheet.all_open']) {
      for (const lng of ['en', 'uk']) {
        const s = i18n.getFixedT(lng)(key);
        expect(s).not.toMatch(/!/);
        expect(s.replace(/\.$/, '')).not.toMatch(/[.!?]\s/);
      }
    }
  });
});
