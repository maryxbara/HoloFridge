/**
 * Academy v2 / V3 gate in the app: an Academy tester (EXPO_PUBLIC_ACADEMY_TESTER_IDS)
 * passes with academy_v2 off; everyone else follows the server's `access.v2`.
 */

const mockAuth = { uid: 'u-tester' as string | null };
const mockAccess: { v: { academy: boolean; gift: boolean; v2?: boolean } | null } = { v: null };
const mockFlags: { v: Record<string, boolean> } = { v: {} };

jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: mockAuth.uid ? { user: { id: mockAuth.uid } } : null }) } }));
jest.mock('@/services/featureFlags', () => ({ getFeatureFlags: () => mockFlags.v }));
jest.mock('../useAcademyStore', () => {
  const state = () => ({ access: mockAccess.v });
  const useAcademyStore = (sel: (s: unknown) => unknown) => sel(state());
  useAcademyStore.getState = state;
  return { useAcademyStore };
});

import { academyV2On, useAcademyV2 } from '../v2';

const OLD = process.env.EXPO_PUBLIC_ACADEMY_TESTER_IDS;
beforeEach(() => {
  process.env.EXPO_PUBLIC_ACADEMY_TESTER_IDS = 'someone, u-tester';
  mockAuth.uid = 'u-tester';
  mockAccess.v = { academy: true, gift: true, v2: false };
  mockFlags.v = { academy_v1: false, academy_v2: false };
});
afterAll(() => {
  if (OLD === undefined) delete process.env.EXPO_PUBLIC_ACADEMY_TESTER_IDS;
  else process.env.EXPO_PUBLIC_ACADEMY_TESTER_IDS = OLD;
});

describe('academy v2 gate', () => {
  it('a tester passes with academy_v2 off, even before /access answers', () => {
    expect(academyV2On()).toBe(true);
    expect(useAcademyV2()).toBe(true);
    mockAccess.v = null;
    expect(academyV2On()).toBe(true);
  });

  it('anyone else stays off while access.v2 is false, and follows it once true', () => {
    mockAuth.uid = 'u-other';
    mockFlags.v = { academy_v1: true };
    expect(academyV2On()).toBe(false);
    expect(useAcademyV2()).toBe(false);
    mockAccess.v = { academy: true, gift: true, v2: true };
    expect(academyV2On()).toBe(true);
  });

  it('nobody passes when the Academy itself is closed to them', () => {
    mockAuth.uid = 'u-other';
    mockAccess.v = { academy: false, gift: false, v2: true };
    expect(academyV2On()).toBe(false);
  });
});
