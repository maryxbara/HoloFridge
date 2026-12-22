/**
 * Weight-goal start (13 Oct v2): the phone remembers where the goal began so
 * the Activity page can draw the progress track; a changed goal weight resets
 * it, a plain weight update keeps it.
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));

import { useWeightGoalStart, weightProgress } from '../weightGoalStart';

describe('weightProgress', () => {
  it('share of the way from start to goal, losing or gaining, clamped', () => {
    expect(weightProgress({ startKg: 80, goalKg: 70 }, 75, 70)).toBe(0.5);
    expect(weightProgress({ startKg: 60, goalKg: 64 }, 61, 64)).toBe(0.25);
    expect(weightProgress({ startKg: 80, goalKg: 70 }, 82, 70)).toBe(0);
    expect(weightProgress({ startKg: 80, goalKg: 70 }, 68, 70)).toBe(1);
    expect(weightProgress({ startKg: 70, goalKg: 70 }, 70, 70)).toBe(1);
  });

  it('null without a start or when the start belongs to another goal', () => {
    expect(weightProgress({ startKg: null, goalKg: null }, 75, 70)).toBeNull();
    expect(weightProgress({ startKg: 80, goalKg: 72 }, 75, 70)).toBeNull();
  });
});

describe('useWeightGoalStart', () => {
  it('notes the start once per goal weight; a new goal weight restarts, clear forgets', () => {
    const s = useWeightGoalStart.getState();
    s.clear();
    s.note(80, 70);
    expect(useWeightGoalStart.getState()).toMatchObject({ startKg: 80, goalKg: 70 });
    s.note(76, 70); // weight update, same goal: start kept
    expect(useWeightGoalStart.getState().startKg).toBe(80);
    s.note(76, 68); // new goal weight: start moves to now
    expect(useWeightGoalStart.getState()).toMatchObject({ startKg: 76, goalKg: 68 });
    s.clear();
    expect(useWeightGoalStart.getState()).toMatchObject({ startKg: null, goalKg: null });
  });
});
