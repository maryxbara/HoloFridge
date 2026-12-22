/**
 * Calmer Free Home: Free leaves out locked Kcal and Meal plan and an empty
 * Activity, and shows one "More with Holo" row that opens Plans; paid plans
 * keep every widget and no row.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockPlan = { value: 'free' };
const mockActivity = { value: 'empty' };
const mockNavigate = jest.fn();
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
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
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: { planId: string }) => unknown) => sel({ planId: mockPlan.value }) }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: { items: unknown[] }) => unknown) => sel({ items: [] }) }));
jest.mock('../data/activity', () => ({ useActivityWidgetData: () => ({ status: mockActivity.value }) }));
jest.mock('@/guide/store', () => ({
  useGuideStore: () => ({ enabled: false, openedOn: {}, markOpened: jest.fn() }),
  selectWidgetCards: () => [],
  hasUnseenCards: () => false,
  hasUnseenWidget: () => false,
  localDay: () => 'today',
}));
jest.mock('@/guide/expiringSoon', () => ({ expiringSoonCard: () => null, rescueCard: () => null }));
function mockStub(name: string) {
  return function Stub() {
    const { Text } = require('react-native');
    return <Text>{name}</Text>;
  };
}
jest.mock('../widgets/FridgeWidget', () => ({ FridgeWidget: mockStub('fridge'), EXPIRING_WINDOW_DAYS: 3, expiringWithin: () => [] }));
jest.mock('../widgets/ShoppingWidget', () => ({ ShoppingWidget: mockStub('shopping') }));
jest.mock('../widgets/KcalWidget', () => ({ KcalWidget: mockStub('kcal') }));
jest.mock('../widgets/ActivityWidget', () => ({ ActivityWidget: mockStub('activity') }));
jest.mock('../widgets/RecipesWidget', () => ({ RecipesWidget: mockStub('recipes') }));
jest.mock('../widgets/MealPlanWidget', () => ({ MealPlanWidget: mockStub('meal_plan') }));
jest.mock('../widgets/AnalyticsWidget', () => ({ AnalyticsWidget: mockStub('analytics') }));
jest.mock('../widgets/CoachWidgets', () => ({ CoachWorkoutWidget: mockStub('coach_workout'), CoachMealsWidget: mockStub('coach_meals'), CoachProgressWidget: mockStub('coach_progress') }));
jest.mock('../widgets/UseSoonWidget', () => ({ UseSoonWidget: mockStub('use_soon') }));
jest.mock('../widgets/MyCoachWidget', () => ({ MyCoachWidget: mockStub('my_coach') }));

import { WidgetHost } from '../WidgetHost';
import { calmHiddenKeys } from '../calmHome';
import { defaultLayout, type UserWidget } from '../registry';
import { useWidgetLayoutStore } from '../useWidgetLayoutStore';

const { Text } = jest.requireActual('react-native');
const KEYS = ['fridge', 'kcal', 'activity', 'recipes', 'shopping', 'meal_plan'];
const shown = (r: TestRenderer.ReactTestRenderer): string[] =>
  r.root
    .findAllByType(Text)
    .map((n) => n.props.children)
    .filter((c): c is string => KEYS.includes(c));
const anchors = (r: TestRenderer.ReactTestRenderer): string[] => r.root.findAll((n) => typeof n.props?.id === 'string' && n.props.id.startsWith('home.')).map((n) => n.props.id);

// The pre-v3 default six: a stored layout keeps Kcal, Activity and Meal plan on.
const SIX: UserWidget[] = KEYS.map((widget_key, position) => ({
  widget_key: widget_key as UserWidget['widget_key'],
  position,
  enabled: true,
  size: widget_key === 'fridge' || widget_key === 'meal_plan' ? 'large' : 'small',
}));

let mounted: TestRenderer.ReactTestRenderer | null = null;
const mount = (blocks?: React.ComponentProps<typeof WidgetHost>['blocks']): TestRenderer.ReactTestRenderer => {
  act(() => {
    mounted = TestRenderer.create(<WidgetHost showEditLink={false} blocks={blocks} />);
  });
  return mounted!;
};

describe('calmHiddenKeys', () => {
  it('hides nothing on a paid plan', () => {
    expect([...calmHiddenKeys(false, 'empty')]).toEqual([]);
  });
  it('on Free hides Kcal and Meal plan, and Activity only without data', () => {
    expect([...calmHiddenKeys(true, 'empty')].sort()).toEqual(['activity', 'kcal', 'meal_plan']);
    expect([...calmHiddenKeys(true, 'permission_lost')]).toContain('activity');
    expect([...calmHiddenKeys(true, 'data')].sort()).toEqual(['kcal', 'meal_plan']);
    expect([...calmHiddenKeys(true, 'loading')]).not.toContain('activity');
  });
});

describe('WidgetHost on a calmer Free Home', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    useWidgetLayoutStore.setState({ layout: SIX, status: 'ready' });
  });
  afterEach(() => {
    act(() => mounted?.unmount());
    mounted = null;
  });

  it('Free without Activity data: three widgets, no Activity tour anchor, one row to Plans', () => {
    mockPlan.value = 'free';
    mockActivity.value = 'empty';
    const r = mount();
    expect(shown(r)).toEqual(['fridge', 'recipes', 'shopping']);
    expect(anchors(r)).not.toContain('home.activityWidget');
    const row = r.root.findByProps({ testID: 'widget-host-more' });
    expect(r.root.findAllByType(Text).some((n) => n.props.children === 'widgets.home_more')).toBe(true);
    act(() => row.props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', { source: 'home_more' });
  });

  it('Free with Activity data keeps Activity and its tour anchor; the row stays for Kcal and Meal plan', () => {
    mockPlan.value = 'free';
    mockActivity.value = 'data';
    const r = mount();
    expect(shown(r)).toEqual(['fridge', 'activity', 'recipes', 'shopping']);
    expect(anchors(r)).toContain('home.activityWidget');
    expect(r.root.findAllByProps({ testID: 'widget-host-more' }).length).toBeGreaterThan(0);
  });

  it('Free with Kcal and Meal plan switched off (the Home v3 default, or Reset), Activity with data: the row stays', () => {
    mockPlan.value = 'free';
    mockActivity.value = 'data';
    useWidgetLayoutStore.setState({ layout: SIX.map((w) => (w.widget_key === 'kcal' || w.widget_key === 'meal_plan' ? { ...w, enabled: false } : w)) });
    expect(mount().root.findAllByProps({ testID: 'widget-host-more' }).length).toBeGreaterThan(0);
    act(() => mounted?.unmount());
    useWidgetLayoutStore.setState({ layout: defaultLayout('free') });
    expect(mount().root.findAllByProps({ testID: 'widget-host-more' }).length).toBeGreaterThan(0);
  });

  it('Free with nothing on Home yet: no row', () => {
    mockPlan.value = 'free';
    useWidgetLayoutStore.setState({ layout: [] });
    expect(mount().root.findAllByProps({ testID: 'widget-host-more' })).toHaveLength(0);
  });

  it('Standard sees every widget and no row', () => {
    mockPlan.value = 'standard';
    mockActivity.value = 'empty';
    const r = mount();
    expect(shown(r)).toEqual(KEYS);
    expect(r.root.findAllByProps({ testID: 'widget-host-more' })).toHaveLength(0);
  });
});

describe('WidgetHost with the Home v3 blocks', () => {
  afterEach(() => {
    act(() => mounted?.unmount());
    mounted = null;
  });

  it('puts each block in its layout place as a full row and leaves no row for a block with nothing to show', () => {
    mockPlan.value = 'standard';
    mockActivity.value = 'empty';
    // A saved 16 Nov Home (the five-card default has no Recipes, Shopping or Analytics).
    const v3 = (['fridge:large', 'academy:large', 'recipes:small', 'shopping:small', 'today:large', 'coach:large', 'analytics:large'] as const).map((e, i) => {
      const [k, size] = e.split(':');
      return { widget_key: k as never, position: i, enabled: true, size: size as never };
    });
    useWidgetLayoutStore.setState({ layout: v3, status: 'ready' });
    const r = mount({ academy: <Text>academy</Text>, today: <Text>today</Text>, coach: null });
    const order = r.root.findAll((n) => typeof n.props?.testID === 'string' && n.props.testID.startsWith('home-block-') && n.type === 'View').map((n) => n.props.testID);
    expect(order).toEqual(['home-block-academy', 'home-block-today']);
    const texts = r.root
      .findAllByType(Text)
      .map((n) => n.props.children)
      .filter((c): c is string => typeof c === 'string' && ['fridge', 'recipes', 'shopping', 'academy', 'today', 'analytics'].includes(c));
    expect(texts).toEqual(['fridge', 'academy', 'recipes', 'shopping', 'today', 'analytics']);
  });

  it("the Academy block carries the tour anchor for Holo's Academy steps; an empty Academy block has none", () => {
    mockPlan.value = 'standard';
    useWidgetLayoutStore.setState({ layout: defaultLayout('free'), status: 'ready' });
    const on = mount({ academy: <Text>academy</Text> });
    expect(on.root.findAll((n) => n.props?.id === 'home.academyCard').length).toBeGreaterThan(0);
    act(() => on.unmount());
    const off = mount({ academy: null });
    mounted = off;
    expect(off.root.findAll((n) => n.props?.id === 'home.academyCard')).toHaveLength(0);
  });

  it('a block switched off in Edit Home is not shown even when the screen has it', () => {
    mockPlan.value = 'standard';
    useWidgetLayoutStore.setState({ layout: defaultLayout('free').map((w) => (w.widget_key === 'today' ? { ...w, enabled: false } : w)), status: 'ready' });
    const r = mount({ academy: <Text>academy</Text>, today: <Text>today</Text> });
    expect(r.root.findAllByProps({ testID: 'home-block-today' })).toHaveLength(0);
    expect(r.root.findAllByProps({ testID: 'home-block-academy' }).length).toBeGreaterThan(0);
  });
});
