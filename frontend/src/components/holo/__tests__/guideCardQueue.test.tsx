/**
 * The fridge page shows one Holo bubble at a time: the guide card reports when
 * it has something to say (so the daily bubble waits behind it) and stays
 * hidden while it is deferred (so it waits behind the daily bubble).
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => k === 'holo_guide' || k === 'holo_guide_v2' }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', deepTurquoise: '#32C0B5', surface: '#121212' } }) }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@/guide/navigate', () => ({ cardRecipe: () => null, runCardAction: jest.fn() }));
jest.mock('@/guide/copy', () => ({ cardBody: () => '3 products are past their date.', cardAction: () => 'Review' }));
jest.mock('@/guide/guideApi', () => ({ fetchGuideCard: jest.fn(), dismissGuideCard: jest.fn() }));
let mockCards: unknown[] = [];
jest.mock('@/guide/store', () => ({
  useGuideStore: (sel: (s: unknown) => unknown) => sel({ cards: { inventory: mockCards }, load: async () => {}, dismiss: jest.fn() }),
}));

import { GuideCard } from '@/components/holo/GuideCard';

const cards = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'guide-card');

const pastDate = { type: 'past_date_review', prio: 3, page: 'inventory', params: { count: 3, first: 'Milk' }, widget: 'fridge', destination: 'inventory' };

it('reports ready and renders; deferred keeps it ready but off screen', async () => {
  mockCards = [pastDate];
  const onReady = jest.fn();
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<GuideCard page="inventory" onReadyChange={onReady} />);
  });
  expect(onReady).toHaveBeenLastCalledWith(true);
  expect(cards(r)).toHaveLength(1);

  await act(async () => {
    r.update(<GuideCard page="inventory" onReadyChange={onReady} deferred />);
  });
  expect(onReady).toHaveBeenLastCalledWith(true);
  expect(cards(r)).toHaveLength(0);

  await act(async () => {
    r.update(<GuideCard page="inventory" onReadyChange={onReady} />);
  });
  expect(cards(r)).toHaveLength(1);

  await act(async () => {
    r.unmount();
  });
  expect(onReady).toHaveBeenLastCalledWith(false);
});

it('with nothing to say it reports not ready', async () => {
  mockCards = [];
  const onReady = jest.fn();
  await act(async () => {
    TestRenderer.create(<GuideCard page="inventory" onReadyChange={onReady} />);
  });
  expect(onReady).toHaveBeenLastCalledWith(false);
});
