/**
 * On the fridge page the guide card counts the storage tab on screen, like the
 * header: the tab travels as the `location` hint, and switching tabs reloads
 * the card instead of waiting out the store's one-minute cache.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const flags: Record<string, boolean> = { holo_guide: true, holo_guide_v2: true };
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => flags[k] === true }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', deepTurquoise: '#32C0B5', surface: '#121212' } }) }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@/guide/navigate', () => ({ cardRecipe: () => null, runCardAction: jest.fn() }));
jest.mock('@/guide/copy', () => ({ cardBody: () => null, cardAction: () => null }));
const mockGet = jest.fn(async (_url: string) => ({ success: true, data: { card: null, cards: [] } }));
jest.mock('@/services/api', () => ({ apiClient: { get: (url: string) => mockGet(url), post: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
const mockLoad = jest.fn(async () => {});
jest.mock('@/guide/store', () => {
  const state = { cards: { inventory: [] }, load: (...args: unknown[]) => (mockLoad as any)(...args), dismiss: jest.fn() };
  return { useGuideStore: (sel: (s: typeof state) => unknown) => sel(state) };
});

import { GuideCard } from '@/components/holo/GuideCard';
import { fetchGuideCard, fetchGuideCards } from '@/guide/guideApi';

beforeEach(() => {
  mockLoad.mockClear();
  mockGet.mockClear();
});

it('v2: a new storage tab forces a reload; the same tab does not', async () => {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<GuideCard page="inventory" hints={{ location: 'fridge' }} />);
  });
  expect(mockLoad).toHaveBeenLastCalledWith('inventory', { location: 'fridge' }, false);
  await act(async () => {
    r.update(<GuideCard page="inventory" hints={{ location: 'freezer' }} />);
  });
  expect(mockLoad).toHaveBeenLastCalledWith('inventory', { location: 'freezer' }, true);
  await act(async () => {
    r.update(<GuideCard page="inventory" hints={{ location: 'freezer' }} />);
  });
  expect(mockLoad).toHaveBeenLastCalledWith('inventory', { location: 'freezer' }, false);
});

it('the location hint reaches the server query; no hint, no parameter', async () => {
  await fetchGuideCards('inventory', { location: 'pantry' });
  await fetchGuideCard('inventory', { location: 'fridge' });
  await fetchGuideCards('home');
  const urls = mockGet.mock.calls.map((c) => c[0]);
  expect(urls[0]).toContain('location=pantry');
  expect(urls[1]).toContain('location=fridge');
  expect(urls[2]).not.toContain('location=');
});
