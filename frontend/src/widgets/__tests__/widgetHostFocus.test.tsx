/**
 * WidgetHost follows the layout store only while its screen is focused. Edit
 * Home is pushed over it and writes the store on every move; rebuilding the
 * grid underneath for each one made the Edit screen stutter.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockFocus = { value: true };
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => mockFocus.value }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { deepTurquoise: '#40E0D0', text: '#fff', textSecondary: '#ccc', textTertiary: '#999', scheme: 'dark' } }) }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => false }));
jest.mock('@/utils/focusRefresh', () => ({ shouldRefreshOnFocus: () => false }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), put: jest.fn(async () => ({ success: true })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/store/useAuthStore', () => {
  const state = { user: { id: 'u1', email: 'm@x.io', user_metadata: {} }, session: { access_token: 't' } };
  const hook = (sel: (s: typeof state) => unknown) => sel(state);
  (hook as any).getState = () => state;
  return { useAuthStore: hook };
});
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: { planId: string }) => unknown) => sel({ planId: 'premium' }) }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: { items: unknown[] }) => unknown) => sel({ items: [] }) }));
jest.mock('@/guide/store', () => ({
  useGuideStore: () => ({ enabled: false, openedOn: {}, markOpened: jest.fn() }),
  selectWidgetCards: () => [],
  hasUnseenCards: () => false,
  hasUnseenWidget: () => false,
  localDay: () => 'today',
}));
jest.mock('@/guide/expiringSoon', () => ({ expiringSoonCard: () => null, rescueCard: () => null }));
jest.mock('../widgets/FridgeWidget', () => {
  const { Text } = require('react-native');
  return { FridgeWidget: () => <Text>fridge</Text>, EXPIRING_WINDOW_DAYS: 3, expiringWithin: () => [] };
});
jest.mock('../widgets/ShoppingWidget', () => {
  const { Text } = require('react-native');
  return { ShoppingWidget: () => <Text>shopping</Text> };
});
jest.mock('../widgets/KcalWidget', () => {
  const { Text } = require('react-native');
  return { KcalWidget: () => <Text>kcal</Text> };
});
jest.mock('../widgets/ActivityWidget', () => {
  const { Text } = require('react-native');
  return { ActivityWidget: () => <Text>activity</Text> };
});
jest.mock('../widgets/RecipesWidget', () => {
  const { Text } = require('react-native');
  return { RecipesWidget: () => <Text>recipes</Text> };
});
jest.mock('../widgets/MealPlanWidget', () => {
  const { Text } = require('react-native');
  return { MealPlanWidget: () => <Text>meal_plan</Text> };
});
jest.mock('../widgets/AnalyticsWidget', () => {
  const { Text } = require('react-native');
  return { AnalyticsWidget: () => <Text>analytics</Text> };
});
jest.mock('../widgets/CoachWidgets', () => ({ CoachWorkoutWidget: () => null, CoachMealsWidget: () => null, CoachProgressWidget: () => null }));
jest.mock('../widgets/UseSoonWidget', () => ({ UseSoonWidget: () => null }));
jest.mock('../widgets/MyCoachWidget', () => ({ MyCoachWidget: () => null }));

import { WidgetHost } from '../WidgetHost';
import { useWidgetLayoutStore } from '../useWidgetLayoutStore';
import type { UserWidget } from '../registry';

const w = (widget_key: UserWidget['widget_key'], position: number): UserWidget => ({ widget_key, position, enabled: true, size: 'large' });

const { Text } = jest.requireActual('react-native');
const names = (r: TestRenderer.ReactTestRenderer): string[] =>
  r.root.findAllByType(Text).map((n) => n.props.children).filter((c): c is string => c === 'fridge' || c === 'shopping' || c === 'kcal');

let mounted: TestRenderer.ReactTestRenderer | null = null;
const mount = (): TestRenderer.ReactTestRenderer => {
  act(() => { mounted = TestRenderer.create(<WidgetHost showEditLink={false} />); });
  return mounted!;
};
const update = (r: TestRenderer.ReactTestRenderer): void => act(() => r.update(<WidgetHost showEditLink={false} />));

describe('WidgetHost and focus', () => {
  beforeEach(() => {
    mockFocus.value = true;
    useWidgetLayoutStore.setState({ layout: [w('fridge', 0), w('shopping', 1), w('kcal', 2)], status: 'ready' });
  });
  afterEach(() => {
    act(() => mounted?.unmount());
    mounted = null;
  });

  it('while unfocused, keeps showing the layout it had; on focus it shows the edited one', () => {
    const r = mount();
    expect(names(r)).toEqual(['fridge', 'shopping', 'kcal']);

    mockFocus.value = false;
    update(r);
    act(() => useWidgetLayoutStore.setState({ layout: [w('kcal', 0), w('fridge', 1), w('shopping', 2)] }));
    expect(names(r)).toEqual(['fridge', 'shopping', 'kcal']);

    mockFocus.value = true;
    update(r);
    expect(names(r)).toEqual(['kcal', 'fridge', 'shopping']);
  });

  it('while focused, follows the store at once', () => {
    const r = mount();
    act(() => useWidgetLayoutStore.setState({ layout: [w('shopping', 0), w('fridge', 1), w('kcal', 2)] }));
    expect(names(r)).toEqual(['shopping', 'fridge', 'kcal']);
  });
});
