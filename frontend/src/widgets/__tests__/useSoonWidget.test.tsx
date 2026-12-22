/**
 * Use soon (Home v3, off by default): up to three products that end within
 * the Fridge widget's window, soonest first, each with when it ends; an empty
 * line when nothing does; a tap opens the Inventory's expiring list.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, opts?: Record<string, unknown>) => (opts && 'count' in opts ? `${key}:${opts.count}` : key) }),
}));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', divider: '#333' } }) }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { language: 'en', t: (k: string) => k, getResourceBundle: () => undefined } }));
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (n: string) => n }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/holo/HoloTrigger', () => ({ HoloTrigger: () => null }));
jest.mock('@/components/holo/SuggestionBubbles', () => ({ SuggestionBubbles: () => null }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => k === 'home_v2' }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
const mockItems: { value: unknown[] } = { value: [] };
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: mockItems.value, isLoading: false }) }));

import { Text } from 'react-native';
import { UseSoonWidget } from '../widgets/UseSoonWidget';

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const item = (name: string, offset: number | null) => ({ id: name, name, quantity: 1, location: 'fridge', expiration_date: offset === null ? null : day(offset) });

const render = () => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<UseSoonWidget size="large" />);
  });
  return r;
};
const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(Text).map((n) => n.props.children);

it('lists at most three, soonest first, with when each ends; later and undated items stay out', () => {
  mockItems.value = [item('Rice', 30), item('Yogurt', 2), item('Milk', 0), item('Bread', null), item('Eggs', 1), item('Cream', 2)];
  const r = render();
  const rows = r.root.findAll((n) => n.props.testID === 'widget-use-soon-row' && typeof n.type === 'string');
  expect(rows).toHaveLength(3);
  expect(texts(r)).toEqual(expect.arrayContaining(['Milk', 'holoCards.expiring.expiresToday', 'Eggs', 'holoCards.expiring.expiresTomorrow', 'holoCards.expiring.daysLeft:2']));
  expect(texts(r)).not.toContain('Rice');
  expect(texts(r)).not.toContain('Bread');
  const names = texts(r).filter((c) => ['Milk', 'Eggs', 'Yogurt', 'Cream'].includes(c));
  expect(names.slice(0, 2)).toEqual(['Milk', 'Eggs']);
});

it('nothing ending soon: the empty line', () => {
  mockItems.value = [item('Rice', 30)];
  const r = render();
  expect(texts(r)).toContain('widgets.use_soon.empty');
  expect(r.root.findAll((n) => n.props.testID === 'widget-use-soon-row')).toHaveLength(0);
});

it('a tap opens the Inventory on its expiring list', () => {
  mockItems.value = [item('Milk', 0)];
  const r = render();
  act(() => r.root.findAll((n) => n.props.testID === 'widget-use-soon' && typeof n.props.onPress === 'function')[0].props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('Inventory', { openExpiring: true });
});
