/**
 * The v2 store only reads: one GET with the device offset and the user's
 * currency (no user id — the server takes it from the token), and the
 * level / badge moments come from diffing what Holo last showed.
 */

const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a) } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 'tok' } }) } }));
const mockSettings = { currency: { code: 'EUR' } as { code: string } | undefined };
jest.mock('@/store/useUserStore', () => ({ useUserStore: { getState: () => ({ settings: mockSettings }) } }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));

import { BADGE_MOMENTS_MAX, diffSeen, useAchievementsV2 } from '../useAchievementsV2';
import { BADGES } from '../catalog';
import { EMPTY_V2 } from '../progress';

const body = (over: Partial<typeof EMPTY_V2> = {}) => ({ success: true, data: { success: true, ...EMPTY_V2, ...over } });

beforeEach(() => {
  mockGet.mockReset();
  useAchievementsV2.getState().reset();
  mockSettings.currency = { code: 'EUR' };
});

describe('useAchievementsV2.fetch', () => {
  it('sends the device offset and the user’s currency, never a user id', async () => {
    mockGet.mockResolvedValue(body({ currency: 'EUR' }));
    await useAchievementsV2.getState().fetch(true);
    expect(mockGet).toHaveBeenCalledTimes(1);
    const [path, token] = mockGet.mock.calls[0] as [string, string];
    expect(token).toBe('tok');
    expect(path).toMatch(/^\/api\/achievements\/v2\/progress\?offset=-?\d+&currency=EUR$/);
    expect(path).not.toMatch(/user/i);
    expect(useAchievementsV2.getState().data?.currency).toBe('EUR');
  });

  it('falls back to USD when no currency is set', async () => {
    mockSettings.currency = undefined;
    mockGet.mockResolvedValue(body());
    await useAchievementsV2.getState().fetch(true);
    expect((mockGet.mock.calls[0] as [string])[0]).toContain('&currency=USD');
  });

  it('shows a level card and badge bubble only for what is new since Holo last showed it', async () => {
    mockGet.mockResolvedValue(body({ summary: { ...EMPTY_V2.summary, level: 5 }, badges: [{ key: 'first_save', value: 1, target: 1, earned: true, unknown: false }] }));
    await useAchievementsV2.getState().fetch(true);
    expect(useAchievementsV2.getState().pendingLevel).toBeNull(); // first fetch: nothing to celebrate
    expect(useAchievementsV2.getState().pendingBadges).toEqual([]);

    mockGet.mockResolvedValue(
      body({
        summary: { ...EMPTY_V2.summary, level: 6 },
        badges: [
          { key: 'first_save', value: 1, target: 1, earned: true, unknown: false },
          { key: 'clean_shelf', value: 7, target: 7, earned: true, unknown: false },
        ],
      }),
    );
    await useAchievementsV2.getState().fetch(true);
    expect(useAchievementsV2.getState().pendingLevel).toBe(6);
    expect(useAchievementsV2.getState().pendingBadges).toEqual(['clean_shelf']);
    expect(diffSeen({ level: 6, badges: ['first_save', 'clean_shelf'] }, useAchievementsV2.getState().data!)).toEqual({ level: null, badges: [] });
  });

  it('much new at once (the first launch with achievements on): one level card from the level last shown, at most three badge bubbles', async () => {
    const earned = (keys: readonly string[]) => keys.map((key) => ({ key, value: 1, target: 1, earned: true, unknown: false }));
    const keys = BADGES.slice(0, 6).map((b) => b.key);
    mockGet.mockResolvedValue(body({ summary: { ...EMPTY_V2.summary, level: 3 }, badges: [] }));
    await useAchievementsV2.getState().fetch(true);
    mockGet.mockResolvedValue(body({ summary: { ...EMPTY_V2.summary, level: 8 }, badges: earned(keys) as typeof EMPTY_V2.badges }));
    await useAchievementsV2.getState().fetch(true);
    expect(useAchievementsV2.getState()).toMatchObject({ pendingLevel: 8, pendingFrom: 3, pendingBadges: keys.slice(0, BADGE_MOMENTS_MAX) });
    mockGet.mockResolvedValue(body({ summary: { ...EMPTY_V2.summary, level: 9 }, badges: earned(keys) as typeof EMPTY_V2.badges }));
    await useAchievementsV2.getState().fetch(true);
    expect(useAchievementsV2.getState()).toMatchObject({ pendingLevel: 9, pendingFrom: 3 });
    useAchievementsV2.getState().dismissLevel();
    expect(useAchievementsV2.getState()).toMatchObject({ pendingLevel: null, pendingFrom: null });
  });
});
