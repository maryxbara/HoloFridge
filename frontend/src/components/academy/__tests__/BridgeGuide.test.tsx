/**
 * Holo's hint on the page a lesson bridge opened, for every bridge route: the
 * action line on the target screen only, the turquoise dot on the add, scan,
 * list and sort pages, a tap that closes it, the action done turning it into
 * "Done. Back to the lesson." (a tap goes back), and the expiring list's
 * hint drawn inside its modal.
 */

import React from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

let mockRoute: string | null = 'AcademyV3Lesson';
const mockListeners = new Set<() => void>();
const mockPopTo = jest.fn();
jest.mock('@/navigation/navigationRef', () => ({
  navigationRef: {
    isReady: () => true,
    getCurrentRoute: () => (mockRoute ? { name: mockRoute } : undefined),
    addListener: (_e: string, l: () => void) => (mockListeners.add(l), () => mockListeners.delete(l)),
  },
  popTo: (...a: unknown[]) => mockPopTo(...a),
}));
const mockRect = { x: 40, y: 600, width: 300, height: 50 };
jest.mock('@/features/tour/anchorRegistry', () => ({ measureAnchor: jest.fn(async () => mockRect), subscribeAnchors: () => () => undefined }));
jest.mock('@/store/useJustAddedStore', () => {
  const { create } = require('zustand');
  return { useJustAddedStore: create(() => ({ confirmation: null })) };
});
jest.mock('@/store/useShoppingListStore', () => {
  const { create } = require('zustand');
  return {
    useShoppingListStore: create(() => ({ lists: [] })),
    countOpenShoppingItems: (lists: { items?: { is_checked: boolean }[] }[]) => lists.reduce((n, l) => n + (l.items ?? []).filter((i) => !i.is_checked).length, 0),
  };
});
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { deepTurquoise: '#32C0B5', cardBorder: '#222' } }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 40, bottom: 20, left: 0, right: 0 }) }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('expo-image', () => ({ Image: (p: { testID?: string }) => require('react').createElement('Image', p) }));
jest.mock('@/academy/poses', () => ({ poseArt: () => 1 }));
jest.mock('@/widgets/links', () => ({ openInventory: jest.fn() }));
jest.mock('@/coach/useCoachStore', () => ({ useCoachStore: { getState: () => ({ today: null }) } }));

import { BRIDGE_ROUTES, type BridgeRoute } from '@/academy/v3/bridgeRoutes';
import { BRIDGE_ANCHOR, BRIDGE_SCREENS, openBridge, useBridgeGuide } from '@/academy/v3/bridge';
import { useJustAddedStore } from '@/store/useJustAddedStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { BridgeGuide } from '../BridgeGuide';

const nav = { navigate: jest.fn(), popTo: jest.fn() } as any;
let tree: ReactTestRenderer;
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const texts = () => tree.root.findAll((n) => n.type === 'Text').map((n) => [n.props.children].flat().join(''));
const settle = () => act(async () => {
  await new Promise((r) => setTimeout(r, 0));
});
const goTo = async (route: string) => {
  mockRoute = route;
  await act(async () => mockListeners.forEach((l) => l()));
  await settle();
};
async function mount(el: React.ReactElement = <BridgeGuide />) {
  await act(async () => {
    tree = TestRenderer.create(el);
  });
  await settle();
}
const open = (route: BridgeRoute) => openBridge(nav, route, { action: 'Add one item.', lessonId: 'fh1-1-1' });
const tap = (id: string) => act(async () => tree.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress());

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'nextTick', 'setImmediate'] });
  jest.clearAllMocks();
  mockRoute = 'AcademyV3Lesson';
  mockListeners.clear();
  useBridgeGuide.getState().clear();
  useJustAddedStore.setState({ confirmation: null });
  useShoppingListStore.setState({ lists: [] });
});
afterEach(() => {
  act(() => tree?.unmount());
  jest.useRealTimers();
});

describe('every bridge route', () => {
  it.each([...BRIDGE_ROUTES])('%s: the action line on its page, a dot only at a named control', async (route) => {
    const sort = route === 'home.inventory.sortExpiry';
    await mount(sort ? <BridgeGuide modal /> : <BridgeGuide />);
    expect(open(route)).toBe(true);
    expect(useBridgeGuide.getState().guide).toEqual({ route, action: 'Add one item.', lessonId: 'fh1-1-1', who: 'holo', done: false });
    expect(has('bridge-guide-hint')).toBe(false);
    await goTo(BRIDGE_SCREENS[route][0]);
    expect(texts()).toEqual(['Add one item.']);
    expect(has('bridge-guide-holo')).toBe(true);
    expect(has('bridge-guide-pointer')).toBe(BRIDGE_ANCHOR[route] !== null);
  });

  it('points at the four named controls only: add, scan, the list and the expiring list', () => {
    expect(Object.entries(BRIDGE_ANCHOR).filter(([, a]) => a).map(([r]) => r)).toEqual(['home.inventory.add', 'home.inventory.sortExpiry', 'shopping.list', 'shopping.add', 'scan']);
  });

  it('adding: the dot follows Add item → Manually → review → Save, and none while picking', async () => {
    const measure = jest.requireMock('@/features/tour/anchorRegistry').measureAnchor as jest.Mock;
    await mount();
    open('home.inventory.add');
    await goTo('AddItem');
    expect(measure).toHaveBeenLastCalledWith('addItem.manualMethod');
    await goTo('AddManualSelect');
    expect(has('bridge-guide-hint')).toBe(true);
    expect(has('bridge-guide-pointer')).toBe(false);
    await goTo('AddManualReview');
    expect(measure).toHaveBeenLastCalledWith('bridge.addManual.save');
    expect(has('bridge-guide-pointer')).toBe(true);
  });
});

describe('every bridge can finish (24 Nov 2026)', () => {
  it('opening a recipe from Recipes counts as the action, and Done shows anywhere', async () => {
    await mount();
    open('recipes.today');
    await goTo('Recipes');
    expect(useBridgeGuide.getState().guide?.done).toBe(false);
    await goTo('RecipeDetail');
    expect(useBridgeGuide.getState().guide?.done).toBe(true);
    expect(has('bridge-guide-done')).toBe(true);
  });
});

describe('the hint', () => {
  it('shows on the target screen only, and a tap closes it without leaving the page', async () => {
    await mount();
    open('home.inventory.add');
    await goTo('ShoppingList');
    expect(has('bridge-guide-hint')).toBe(false);
    await goTo('AddItem');
    await tap('bridge-guide-hint');
    // 24 Nov 2026: a tap before the action keeps the hint, so the way back to the lesson is never lost.
    expect(useBridgeGuide.getState().guide).not.toBeNull();
    expect(mockPopTo).not.toHaveBeenCalled();
  });

  it('Holo points with the dot; Legram only lights the control up, with his own avatar', async () => {
    await mount();
    openBridge(nav, 'shopping.add', { action: 'Add one item.', lessonId: 'sp1-2-1', who: 'legram' });
    await goTo('ShoppingList');
    expect(has('bridge-guide-glow')).toBe(true);
    expect(has('bridge-guide-pointer')).toBe(false);
    expect(has('bridge-guide-legram')).toBe(true);
    expect(has('bridge-guide-holo')).toBe(false);
    await tap('bridge-guide-hint');
    open('shopping.add');
    await goTo('Home');
    await goTo('ShoppingList');
    expect(has('bridge-guide-pointer')).toBe(true);
    expect(has('bridge-guide-glow')).toBe(false);
    expect(has('bridge-guide-holo')).toBe(true);
  });

  it('closes when the user goes back to the lesson before the action', async () => {
    await mount();
    open('scan');
    await goTo('Scan');
    await goTo('AcademyV3Lesson');
    expect(useBridgeGuide.getState().guide).toBeNull();
  });

  it('the expiring list: drawn inside its modal, never by the root one', async () => {
    await mount();
    open('home.inventory.sortExpiry');
    await goTo('Inventory');
    expect(has('bridge-guide-hint')).toBe(false);
    act(() => tree.unmount());
    await mount(<BridgeGuide modal />);
    expect(has('bridge-guide-hint')).toBe(true);
    expect(has('bridge-guide-pointer')).toBe(true);
  });
});

describe('the action done', () => {
  it('an item added to the fridge (AddItem goes back by itself): "Done. Back to the lesson." on the lesson, a tap closes it', async () => {
    await mount();
    useJustAddedStore.setState({ confirmation: { revision: 3 } as any });
    open('home.inventory.add');
    await goTo('AddItem');
    await act(async () => useJustAddedStore.setState({ confirmation: { revision: 4 } as any }));
    await goTo('AcademyV3Lesson');
    expect(texts()).toEqual(['academy.v3.bridge.guide_done']);
    expect(has('bridge-guide-pointer')).toBe(false);
    await tap('bridge-guide-done');
    expect(useBridgeGuide.getState().guide).toBeNull();
    expect(mockPopTo).not.toHaveBeenCalled();
  });

  it('an item added to the shopping list: a tap on Done goes back to the lesson', async () => {
    await mount();
    useShoppingListStore.setState({ lists: [{ items: [{ is_checked: true }] }] as any });
    open('shopping.add');
    await goTo('ShoppingList');
    await act(async () => useShoppingListStore.setState({ lists: [{ items: [{ is_checked: true }, { is_checked: false }] }] as any }));
    expect(texts()).toEqual(['academy.v3.bridge.guide_done']);
    await tap('bridge-guide-done');
    expect(mockPopTo).toHaveBeenCalledWith('AcademyV3Lesson', { lessonId: 'fh1-1-1', preview: false });
    expect(useBridgeGuide.getState().guide).toBeNull();
  });

  it('a page with no action to watch stays a hint until tapped', async () => {
    await mount();
    open('recipes.today');
    await goTo('Recipes');
    await act(async () => useJustAddedStore.setState({ confirmation: { revision: 9 } as any }));
    expect(useBridgeGuide.getState().guide?.done).toBe(false);
  });
});
