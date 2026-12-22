jest.mock('@/utils/storage', () => ({
  zustandStorage: {
    getItem: () => Promise.resolve(null),
    setItem: () => Promise.resolve(),
    removeItem: () => Promise.resolve(),
  },
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('@/services/api', () => ({ apiClient: {} }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: null }) } }));

import { defaultSlot, gramPresets, localDate, parseGrams, portionLabel, previewKcal, shiftDate } from '../helpers';
import { toWidgetData } from '../../widgets/data/kcal';
import { STALE_AFTER_MS } from '../useKcalStore';

describe('defaultSlot (B5.3)', () => {
  it('before 11 breakfast, 11–16 lunch, 16–21 dinner, otherwise snack', () => {
    expect(defaultSlot(0)).toBe('breakfast');
    expect(defaultSlot(10)).toBe('breakfast');
    expect(defaultSlot(11)).toBe('lunch');
    expect(defaultSlot(15)).toBe('lunch');
    expect(defaultSlot(16)).toBe('dinner');
    expect(defaultSlot(20)).toBe('dinner');
    expect(defaultSlot(21)).toBe('snack');
    expect(defaultSlot(23)).toBe('snack');
  });
});

describe('dates', () => {
  it('localDate and shiftDate work across month ends', () => {
    expect(localDate(new Date(2026, 9, 6))).toBe('2026-10-06');
    expect(shiftDate('2026-10-01', -1)).toBe('2026-09-30');
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('gramPresets (B5.4)', () => {
  it('50/100/150/200 plus the serving when known, sorted, never duplicated', () => {
    expect(gramPresets({ serving_g: null, serving_label: null }).map((p) => p.grams)).toEqual([50, 100, 150, 200]);
    const withServing = gramPresets({ serving_g: 30, serving_label: '1 slice' });
    expect(withServing.map((p) => p.grams)).toEqual([30, 50, 100, 150, 200]);
    expect(withServing[0].label).toBe('1 slice');
    expect(gramPresets({ serving_g: 100, serving_label: '1 cup' }).map((p) => p.grams)).toEqual([50, 100, 150, 200]);
  });
});

describe('previewKcal / parseGrams / portionLabel', () => {
  it('preview is per-100 g × grams, rounded; null without data', () => {
    expect(previewKcal({ kcal_100g: 389 }, 50)).toBe(195);
    expect(previewKcal({ kcal_100g: null }, 50)).toBeNull();
    expect(previewKcal({ kcal_100g: 389 }, 0)).toBeNull();
  });
  it('parseGrams accepts a comma decimal and enforces 0 < g ≤ 5000', () => {
    expect(parseGrams('12,5')).toBe(12.5);
    expect(parseGrams('0')).toBeNull();
    expect(parseGrams('5001')).toBeNull();
    expect(parseGrams('abc')).toBeNull();
  });
  it('portion labels', () => {
    expect(portionLabel(0.5)).toBe('½');
    expect(portionLabel(1)).toBe('1');
    expect(portionLabel(1.5)).toBe('1½');
  });
});

describe('toWidgetData', () => {
  const now = new Date(2026, 9, 6, 12).getTime();
  const today = {
    date: '2026-10-06',
    totals: { kcal: 480, protein_g: 18.8, carbs_g: 60, fat_g: 16.5 },
    target: 2000,
    meals: [{ items: [{ name: 'Borscht' }], recipe_key: 'borscht' }],
  };

  it('empty without a target; loading only before the first answer', () => {
    expect(toWidgetData({ today: null, fetchedAt: null, goal: null, status: 'idle', now })).toEqual({ status: 'loading' });
    expect(toWidgetData({ today: null, fetchedAt: null, goal: null, status: 'ready', now })).toEqual({ status: 'empty' });
    expect(toWidgetData({ today: { ...today, target: null }, fetchedAt: now, goal: null, status: 'ready', now })).toEqual({ status: 'empty' });
  });

  it('burnt kcal from logged workouts widens the target, never the eaten number', () => {
    const d = toWidgetData({ today, fetchedAt: now - 1000, goal: null, status: 'ready', now, burnt: 310 });
    expect(d).toMatchObject({ status: 'data', eaten: 480, target: 2310 });
    expect(toWidgetData({ today: { ...today, target: null }, fetchedAt: now, goal: null, status: 'ready', now, burnt: 310 })).toEqual({ status: 'empty' });
  });

  it('data with eaten, target, macros and last meal', () => {
    const d = toWidgetData({ today, fetchedAt: now - 1000, goal: null, status: 'ready', now });
    expect(d).toMatchObject({ status: 'data', eaten: 480, target: 2000, protein_g: 18.8, lastMeal: 'Borscht' });
  });

  it('stale after six hours or when the persisted day is not today; never draws yesterday as today', () => {
    expect(toWidgetData({ today, fetchedAt: now - STALE_AFTER_MS - 1, goal: null, status: 'ready', now }).status).toBe('stale');
    const old = toWidgetData({ today: { ...today, date: '2026-10-05' }, fetchedAt: now - 1000, goal: { kcal_target: 2000 }, status: 'ready', now });
    expect(old).toMatchObject({ status: 'stale', eaten: 0, target: 2000, lastMeal: null });
  });

  it('error keeps the last numbers', () => {
    expect(toWidgetData({ today, fetchedAt: now, goal: null, status: 'error', now })).toMatchObject({ status: 'error', eaten: 480 });
  });
});
