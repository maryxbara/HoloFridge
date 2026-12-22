/**
 * Flag off means no change: with academy_v1 off (or not fetched yet) and a
 * user who is not a tester, Home sends no Academy request at all and shows
 * nothing. Every request is watched where it leaves the app (apiClient).
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { text: '#fff', deepTurquoise: '#32C0B5' } }) }));
let mockFocused = true;
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => mockFocused }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/academy/poses', () => ({ poseArt: () => 1 }));
jest.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children: React.ReactNode }) => children }));
const mockUid = { id: 'u-plain' };
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't', user: { id: mockUid.id } } }) } }));
const mockCalls: string[] = [];
let mockAccess = { academy: false, gift: false };
const mockState = {
  progress: { days_completed: 0, started_at: null, finished_at: null },
  today: { days_completed: 0, unlocked_day: 1, current_day: 1, done_today: false, next_opens_on: null, finished: false },
  completions: [],
  xp: 0,
  atlas: { learned: 0, total: 300, cards: [] },
  gift: null,
  gift_available: false,
  plan: 'free',
};
jest.mock('@/services/api', () => ({
  apiClient: {
    get: jest.fn(async (url: string) => {
      mockCalls.push(`GET ${url}`);
      if (url.includes('/api/academy/access')) return { success: true, data: mockAccess };
      if (url.includes('/api/academy/state')) return { success: true, data: mockState };
      return { success: false, error: 'not mocked' };
    }),
    post: jest.fn(async (url: string) => (mockCalls.push(`POST ${url}`), { success: true, data: {} })),
  },
}));
let mockFlags: Record<string, boolean> = {};
jest.mock('@/services/featureFlags', () => ({ getFeatureFlags: () => mockFlags }));

import { useAcademyStore } from '@/academy/useAcademyStore';
import { AcademyHomeCard } from '../AcademyHomeCard';

const academyCalls = () => mockCalls.filter((c) => c.includes('/api/academy'));

let tree: TestRenderer.ReactTestRenderer;
async function mountAndRefocus(times = 3) {
  await act(async () => {
    tree = TestRenderer.create(<AcademyHomeCard />);
  });
  for (let i = 0; i < times; i++) {
    mockFocused = false;
    await act(async () => tree.update(<AcademyHomeCard />));
    mockFocused = true;
    await act(async () => tree.update(<AcademyHomeCard />));
  }
}

const OLD_ENV = process.env.EXPO_PUBLIC_ACADEMY_TESTER_IDS;
let clock = Date.now();
beforeEach(() => {
  // Each case an hour later, past the card's 30-minute access throttle.
  clock += 60 * 60 * 1000;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  mockCalls.length = 0;
  mockFocused = true;
  mockUid.id = 'u-plain';
  mockFlags = {};
  mockAccess = { academy: false, gift: false };
  mockNav.navigate.mockClear();
  process.env.EXPO_PUBLIC_ACADEMY_TESTER_IDS = 'u-tester';
  useAcademyStore.getState().reset();
});
afterEach(() => {
  act(() => tree?.unmount());
  jest.restoreAllMocks();
});
afterAll(() => {
  process.env.EXPO_PUBLIC_ACADEMY_TESTER_IDS = OLD_ENV;
});

it('academy_v1 off: zero Academy requests, however often Home comes back into focus', async () => {
  mockFlags = { academy_v1: false };
  await mountAndRefocus();
  expect(academyCalls()).toEqual([]);
  expect(tree.toJSON()).toBeNull();
});

it('flags not fetched yet (fresh install, offline launch): zero Academy requests', async () => {
  await mountAndRefocus();
  expect(academyCalls()).toEqual([]);
  expect(tree.toJSON()).toBeNull();
});

it('a stale "open" left from an earlier session is dropped, and nothing is asked', async () => {
  mockFlags = { academy_v1: false };
  useAcademyStore.setState({ owner: 'u-plain', access: { academy: true, gift: false } });
  await mountAndRefocus(1);
  expect(academyCalls()).toEqual([]);
  expect(useAcademyStore.getState().access).toBeNull();
  expect(tree.toJSON()).toBeNull();
});

it('academy_v1 on: Home asks for access', async () => {
  mockFlags = { academy_v1: true };
  await mountAndRefocus(0);
  expect(academyCalls()).toEqual(['GET /api/academy/access']);
});

it('a tester asks with the flag off; the server decides', async () => {
  mockFlags = { academy_v1: false };
  mockUid.id = 'u-tester';
  await mountAndRefocus(0);
  expect(academyCalls()[0]).toBe('GET /api/academy/access');
});

it('a tester with the flag off sees the card once the server opens access, and it leads to the path', async () => {
  mockFlags = { academy_v1: false };
  mockUid.id = 'u-tester';
  mockAccess = { academy: true, gift: true };
  await mountAndRefocus(0);
  expect(academyCalls().slice(0, 2)).toEqual(['GET /api/academy/access', expect.stringMatching(/^GET \/api\/academy\/state\?date=\d{4}-\d{2}-\d{2}$/)]);
  const card = tree.root.findAll((n) => n.props.testID === 'home-academy')[0];
  expect(card).toBeDefined();
  act(() => card.props.onPress());
  expect(mockNav.navigate).toHaveBeenCalledWith('AcademyPath');
});

it('a non-tester with the flag off sees nothing even if the server would open', async () => {
  mockFlags = { academy_v1: false };
  mockAccess = { academy: true, gift: true };
  await mountAndRefocus();
  expect(academyCalls()).toEqual([]);
  expect(tree.toJSON()).toBeNull();
});
