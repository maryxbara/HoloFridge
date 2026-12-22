/**
 * Mockup 7: Lock Screen check-in taps wait in the App Group until the app
 * saves them for the same account; a tap leaves the queue only once the server
 * has that evening, and the first tap of an evening is the one saved.
 */
const mockRecord = jest.fn();
jest.mock('@/checkin/useCheckinStore', () => ({
  useCheckinStore: { getState: () => ({ record: mockRecord }) },
}));

import { PENDING_MAX_AGE_MS, syncPendingCheckins, type PendingCheckinTap, type PendingCheckinsIO } from '../checkins';

const NOW = new Date(2026, 10, 6, 9, 0).getTime();

function fakeIO(taps: PendingCheckinTap[], stored: string[] | null = null) {
  const removed: string[][] = [];
  const asked: string[][] = [];
  const io: PendingCheckinsIO = {
    peek: () => taps,
    remove: (keys) => removed.push(keys),
    stored: async (_userId, days) => {
      asked.push(days);
      return stored === null ? null : new Set(stored);
    },
  };
  return { io, removed, asked };
}

const tap = (over: Partial<PendingCheckinTap> = {}): PendingCheckinTap => ({
  day: '2026-11-05',
  outcome: 'cooked',
  owner: 'u1',
  timestamp: NOW - 3_600_000,
  ...over,
});

beforeEach(() => {
  mockRecord.mockReset();
  mockRecord.mockResolvedValue(undefined);
});

describe('syncPendingCheckins', () => {
  it('saves the account tap for its evening and drops it once the server has it', async () => {
    const { io, removed, asked } = fakeIO([tap()], ['2026-11-05']);
    await syncPendingCheckins('u1', io, NOW);
    expect(mockRecord).toHaveBeenCalledWith('u1', '2026-11-05', 'cooked');
    expect(asked).toEqual([['2026-11-05']]);
    expect(removed).toEqual([['u1|2026-11-05']]);
  });

  it('keeps the tap while the server does not have it yet (offline)', async () => {
    const offline = fakeIO([tap()], null);
    await syncPendingCheckins('u1', offline.io, NOW);
    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(offline.removed).toEqual([]);

    const notYet = fakeIO([tap()], []);
    await syncPendingCheckins('u1', notYet.io, NOW);
    expect(notYet.removed).toEqual([]);
  });

  it('never applies another account tap, and keeps it for that account', async () => {
    const { io, removed } = fakeIO([tap({ owner: 'u2' })], []);
    await syncPendingCheckins('u1', io, NOW);
    expect(mockRecord).not.toHaveBeenCalled();
    expect(removed).toEqual([]);
  });

  it('the first tap of an evening is the one saved', async () => {
    const { io } = fakeIO([tap({ outcome: 'skipped', timestamp: NOW - 1_000 }), tap({ outcome: 'ate_out', timestamp: NOW - 5_000 })], ['2026-11-05']);
    await syncPendingCheckins('u1', io, NOW);
    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(mockRecord).toHaveBeenCalledWith('u1', '2026-11-05', 'ate_out');
  });

  it('drops taps older than the check-in history and malformed ones without saving them', async () => {
    const { io, removed } = fakeIO(
      [tap({ timestamp: NOW - PENDING_MAX_AGE_MS - 1, owner: 'u2' }), tap({ outcome: 'maybe' }), tap({ day: 'yesterday' })],
      [],
    );
    await syncPendingCheckins('u1', io, NOW);
    expect(mockRecord).not.toHaveBeenCalled();
    expect(removed).toEqual([['u2|2026-11-05', 'u1|2026-11-05', 'u1|yesterday']]);
  });

  it('signed out, or nothing waiting: nothing happens', async () => {
    const { io, removed } = fakeIO([tap()]);
    await syncPendingCheckins(null, io, NOW);
    await syncPendingCheckins('u1', fakeIO([]).io, NOW);
    expect(mockRecord).not.toHaveBeenCalled();
    expect(removed).toEqual([]);
  });

  it('a second call while one runs joins it', async () => {
    let release: () => void = () => {};
    mockRecord.mockReturnValue(new Promise<void>((r) => (release = r)));
    const { io } = fakeIO([tap()], ['2026-11-05']);
    const first = syncPendingCheckins('u1', io, NOW);
    const second = syncPendingCheckins('u1', io, NOW);
    expect(second).toBe(first);
    release();
    await first;
    expect(mockRecord).toHaveBeenCalledTimes(1);
  });
});
