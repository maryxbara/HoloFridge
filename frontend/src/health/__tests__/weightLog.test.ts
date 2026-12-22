/**
 * Weight log (13 Oct): one weigh-in per local day, latest save wins, stays in
 * range; the latest entry and the change since the previous one feed the
 * Activity page's weight card.
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));

import { latestWeighIn, useWeightLog, weightChange } from '../weightLog';

describe('useWeightLog', () => {
  beforeEach(() => useWeightLog.getState().reset());

  it('keeps one entry per day, sorted, rounded to 0.1 kg; out-of-range weights are ignored', () => {
    const s = useWeightLog.getState();
    s.add('2026-10-12', 76.44);
    s.add('2026-10-10', 77);
    s.add('2026-10-12', 76.2); // same day: replaces
    s.add('2026-10-13', 12); // nonsense: ignored
    s.add('2026-10-13', 400);
    expect(useWeightLog.getState().entries).toEqual([
      { date: '2026-10-10', kg: 77 },
      { date: '2026-10-12', kg: 76.2 },
    ]);
  });

  it('latest and change since the previous weigh-in; remove drops a day', () => {
    const s = useWeightLog.getState();
    expect(latestWeighIn(useWeightLog.getState().entries)).toBeNull();
    expect(weightChange(useWeightLog.getState().entries)).toBeNull();
    s.add('2026-10-10', 77);
    s.add('2026-10-13', 76.4);
    expect(latestWeighIn(useWeightLog.getState().entries)).toEqual({ date: '2026-10-13', kg: 76.4 });
    expect(weightChange(useWeightLog.getState().entries)).toBe(-0.6);
    s.remove('2026-10-13');
    expect(latestWeighIn(useWeightLog.getState().entries)).toEqual({ date: '2026-10-10', kg: 77 });
    expect(weightChange(useWeightLog.getState().entries)).toBeNull();
  });
});
