/**
 * Academy coach overlay (1.3, board T2–T3): Holo on the real page, the ring
 * on the measured target, a toast and the next step from real store data,
 * the node completed with `auto` at the goal and Done with the server's XP.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

let mockRoute = 'Inventory';
let mockRouteListener: (() => void) | null = null;
const mockNavigate = jest.fn();
jest.mock('@/navigation/navigationRef', () => ({
  navigationRef: {
    isReady: () => true,
    getCurrentRoute: () => ({ name: mockRoute }),
    addListener: (_e: string, cb: () => void) => ((mockRouteListener = cb), () => undefined),
    navigate: (...a: unknown[]) => mockNavigate(...a),
  },
}));
const mockAnchors: Record<string, { x: number; y: number; width: number; height: number }> = {};
jest.mock('@/features/tour/anchorRegistry', () => ({
  measureAnchor: jest.fn(async (id: string) => mockAnchors[id] ?? null),
  subscribeAnchors: () => () => undefined,
}));
let mockTour: object | null = null;
jest.mock('@/features/tour/useTourStore', () => ({ useTourStore: (sel: (s: { active: object | null }) => unknown) => sel({ active: mockTour }) }));
jest.mock('@/store/useInventoryStore', () => {
  const { create } = require('zustand');
  return { useInventoryStore: create(() => ({ items: [] })) };
});
jest.mock('@/store/useShoppingListStore', () => {
  const { create } = require('zustand');
  return { useShoppingListStore: create(() => ({ lists: [] })) };
});
let mockRescueListener: ((row: { outcome: string; item_name_snapshot: string }) => void) | null = null;
jest.mock('@/rescue/outcomes', () => ({ onRescueRecorded: (l: typeof mockRescueListener) => ((mockRescueListener = l), () => (mockRescueListener = null)) }));
const mockComplete = jest.fn();
const mockRefresh = jest.fn(async () => undefined);
let mockOutbox: { kind: string; body: { node_id: string } }[] = [];
let mockState: { completions: { node_id: string; xp: number }[]; today: object } | null = null;
jest.mock('@/academy/useAcademyStore', () => ({ useAcademyStore: { getState: () => ({ complete: mockComplete, refresh: mockRefresh, outbox: mockOutbox, state: mockState }) } }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k) }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333', luxuryBlack: '#0A0A0A' } }),
}));
let mockReduce = false;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduce }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-blur', () => ({ BlurView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(async () => undefined), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('react-native-svg', () => {
  const { View } = require('react-native');
  const C = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return { __esModule: true, default: C, Circle: C, Defs: C, Mask: C, RadialGradient: C, Rect: C, Stop: C };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const anim: any = { duration: () => anim };
  return {
    __esModule: true,
    default: { View },
    FadeIn: anim,
    FadeInDown: anim,
    FadeOut: anim,
  };
});

import * as Haptics from 'expo-haptics';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useAcademyGuide } from '@/academy/useAcademyGuide';
import { AcademyCoachOverlay } from '../AcademyCoachOverlay';

const D1 = { id: 'u1.d1.fill', day: 1, kind: 'cook' };
const D4 = { id: 'u1.d4.list', day: 4, kind: 'lesson' };
const D5 = { id: 'u1.d5.rescue', day: 5, kind: 'cook' };
const result = (node_id: string, xp: number) => ({ node_id, xp, correct: null, total: null, rescued_count: 0, today: {}, already: false, new_cards: [] });

let tree: TestRenderer.ReactTestRenderer;
const flush = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};
const render = async () => {
  await act(async () => {
    tree = TestRenderer.create(<AcademyCoachOverlay />);
  });
  await flush();
};
const dotsOn = () => tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'academy-coach-dot-on');
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const text = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.props.children === 'string')[0]?.props.children;
const texts = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
const goTo = async (route: string) => {
  mockRoute = route;
  await act(async () => mockRouteListener?.());
  await flush();
};
const addProduct = async (id: string, name: string) => {
  await act(async () => {
    useInventoryStore.setState((s: { items: { id: string; name: string }[] }) => ({ items: [...s.items, { id, name }] }));
  });
  await flush();
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  mockRoute = 'Inventory';
  mockTour = null;
  mockReduce = false;
  mockOutbox = [];
  mockState = null;
  for (const k of Object.keys(mockAnchors)) delete mockAnchors[k];
  mockAnchors['inventory.quickAdd'] = { x: 300, y: 720, width: 56, height: 56 };
  mockAnchors['shopping.addButton'] = { x: 320, y: 90, width: 44, height: 44 };
  mockAnchors['rescue.card'] = { x: 20, y: 140, width: 350, height: 260 };
  useInventoryStore.setState({ items: [] });
  useShoppingListStore.setState({ lists: [] });
  useAcademyGuide.setState({ active: null, finishing: false });
});

afterEach(() => {
  act(() => tree?.unmount());
});

describe('without a guide', () => {
  it('renders nothing', async () => {
    await render();
    expect(tree.toJSON()).toBeNull();
  });
});

describe('Fill your fridge (d1)', () => {
  it('rings the Fridge +, steps on every real product, and completes with the server XP', async () => {
    useAcademyGuide.getState().start(D1, 'fill', 0, [], '2026-11-10');
    mockComplete.mockResolvedValue(result('u1.d1.fill', 25));
    await render();
    expect(has('academy-coach-card')).toBe(true);
    expect(has('academy-coach-spotlight')).toBe(true);
    expect(texts()).toContain('academy.cook.step{"n":1,"total":5}');
    expect(text('academy-coach-instruction')).toBe('academy.guide.fill.first');
    expect(dotsOn()).toHaveLength(1);

    await addProduct('a', 'Milk');
    expect(text('academy-coach-toast-text')).toBe('academy.guide.fill.added{"name":"Milk","n":1,"total":5}');
    expect(texts()).toContain('academy.cook.step{"n":2,"total":5}');
    expect(text('academy-coach-instruction')).toBe('academy.guide.fill.more{"count":4}');
    expect(dotsOn()).toHaveLength(2);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(mockComplete).not.toHaveBeenCalled();

    for (const [id, name] of [['b', 'Eggs'], ['c', 'Butter'], ['d', 'Yoghurt']]) await addProduct(id, name);
    expect(texts()).toContain('academy.cook.step{"n":5,"total":5}');
    expect(mockComplete).not.toHaveBeenCalled();
    await addProduct('e', 'Cheese');
    expect(mockComplete).toHaveBeenCalledWith(D1, '2026-11-10', undefined, { auto: true });
    expect(mockNavigate).toHaveBeenCalledWith('AcademyDone', { nodeId: 'u1.d1.fill', xp: 25, offline: false, rescued: 0, newCards: [], then: 'path' });
    expect(useAcademyGuide.getState().active).toBeNull();
  });

  it('counts from what is already in the fridge and waits on any other page', async () => {
    useInventoryStore.setState({ items: [{ id: 'a', name: 'Milk' }, { id: 'b', name: 'Eggs' }] });
    useAcademyGuide.getState().start(D1, 'fill', 2, ['a', 'b'], '2026-11-10');
    mockRoute = 'AddItem';
    await render();
    expect(has('academy-coach-card')).toBe(false);
    await goTo('Inventory');
    expect(texts()).toContain('academy.cook.step{"n":3,"total":5}');
  });

  it('steps aside while the app tour shows a step', async () => {
    mockTour = { pageId: 'inventory', stepIds: ['home.addItem'], index: 0, mode: 'full' };
    useAcademyGuide.getState().start(D1, 'fill', 0, [], '2026-11-10');
    await render();
    expect(has('academy-coach-card')).toBe(false);
  });

  it('shows the card docked without a ring when the target is not on screen', async () => {
    delete mockAnchors['inventory.quickAdd'];
    useAcademyGuide.getState().start(D1, 'fill', 0, [], '2026-11-10');
    await render();
    expect(has('academy-coach-card')).toBe(true);
    expect(has('academy-coach-spotlight')).toBe(false);
  });

  it('Skip guide ends it on the spot and nothing is completed', async () => {
    useAcademyGuide.getState().start(D1, 'fill', 0, [], '2026-11-10');
    await render();
    await act(async () => {
      tree.root.findAll((n) => n.props.testID === 'academy-coach-skip' && n.props.onPress)[0].props.onPress();
    });
    expect(useAcademyGuide.getState().active).toBeNull();
    expect(tree.toJSON()).toBeNull();
    await addProduct('a', 'Milk');
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it('keeps the last step when the server has not seen the task yet', async () => {
    useInventoryStore.setState({ items: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id })) });
    useAcademyGuide.getState().start(D1, 'fill', 4, ['a', 'b', 'c', 'd'], '2026-11-10');
    mockComplete.mockResolvedValue(null);
    await render();
    await addProduct('e', 'Cheese');
    expect(mockComplete).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(useAcademyGuide.getState().active?.done).toBe(4);
  });

  it('offline, opens Done from the spec XP and lets the outbox send it later', async () => {
    useInventoryStore.setState({ items: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id })) });
    useAcademyGuide.getState().start(D1, 'fill', 4, ['a', 'b', 'c', 'd'], '2026-11-10');
    mockComplete.mockImplementation(async () => {
      mockOutbox = [{ kind: 'complete', body: { node_id: 'u1.d1.fill' } }];
      return null;
    });
    await render();
    await addProduct('e', 'Cheese');
    expect(mockNavigate).toHaveBeenCalledWith('AcademyDone', { nodeId: 'u1.d1.fill', xp: 25, offline: true, then: 'path' });
  });

  it('Reduce Motion: the ring and card appear without a fade', async () => {
    useAcademyGuide.getState().start(D1, 'fill', 0, [], '2026-11-10');
    await render();
    expect(tree.root.findAll((n) => n.props.testID === 'academy-coach-card')[0].props.entering).toBeDefined();
    act(() => tree.unmount());
    mockReduce = true;
    await render();
    expect(has('academy-coach-spotlight')).toBe(true);
    expect(tree.root.findAll((n) => n.props.entering !== undefined)).toHaveLength(0);
  });
});

describe('A calm list (d4)', () => {
  it('rings the shopping list +, and one real list item completes it for the lesson base XP', async () => {
    mockRoute = 'ShoppingList';
    useAcademyGuide.getState().start(D4, 'list', 0, [], '2026-11-10');
    mockComplete.mockResolvedValue(result('u1.d4.list', 10));
    await render();
    expect(has('academy-coach-spotlight')).toBe(true);
    expect(text('academy-coach-instruction')).toBe('academy.guide.list.first');
    await act(async () => {
      useShoppingListStore.setState({ lists: [{ id: 'l1', items: [{ id: 'i1', name: 'Oat milk' }] }] });
    });
    await flush();
    expect(mockComplete).toHaveBeenCalledWith(D4, '2026-11-10', undefined, { auto: true });
    expect(mockNavigate).toHaveBeenCalledWith('AcademyDone', expect.objectContaining({ nodeId: 'u1.d4.list', xp: 10 }));
  });
});

describe('First rescue (d5)', () => {
  it('rings the rescue card, ignores a binned product, and completes on a written rescue', async () => {
    mockRoute = 'RescueMission';
    useAcademyGuide.getState().start(D5, 'rescue', 0, [], '2026-11-10');
    mockComplete.mockResolvedValue(result('u1.d5.rescue', 25));
    await render();
    expect(has('academy-coach-spotlight')).toBe(true);
    expect(text('academy-coach-instruction')).toBe('academy.guide.rescue.first');
    await act(async () => mockRescueListener?.({ outcome: 'wasted', item_name_snapshot: 'Spinach' }));
    await flush();
    expect(mockComplete).not.toHaveBeenCalled();
    await act(async () => mockRescueListener?.({ outcome: 'rescued_frozen', item_name_snapshot: 'Bread' }));
    await flush();
    expect(mockComplete).toHaveBeenCalledWith(D5, '2026-11-10', undefined, { auto: true });
    expect(mockNavigate).toHaveBeenCalledWith('AcademyDone', expect.objectContaining({ nodeId: 'u1.d5.rescue', xp: 25 }));
  });

  it('a tap on the card puts it away on this page, and it is back on the next visit', async () => {
    mockRoute = 'RescueMission';
    useAcademyGuide.getState().start(D5, 'rescue', 0, [], '2026-11-10');
    await render();
    await act(async () => {
      tree.root.findAll((n) => n.props.testID === 'academy-coach-hide' && n.props.onPress)[0].props.onPress();
    });
    expect(has('academy-coach-card')).toBe(false);
    expect(useAcademyGuide.getState().active).not.toBeNull();
    await goTo('Home');
    await goTo('RescueMission');
    expect(has('academy-coach-card')).toBe(true);
  });

  it('refused at the goal, but the server already has the node: opens Done instead of step 1 again', async () => {
    mockRoute = 'RescueMission';
    useAcademyGuide.getState().start(D5, 'rescue', 0, [], '2026-11-10');
    mockComplete.mockImplementation(async () => {
      mockState = { completions: [{ node_id: 'u1.d5.rescue', xp: 25 }], today: {} };
      return null;
    });
    await render();
    await act(async () => mockRescueListener?.({ outcome: 'used', item_name_snapshot: 'Milk' }));
    await flush();
    expect(mockNavigate).toHaveBeenCalledWith('AcademyDone', expect.objectContaining({ nodeId: 'u1.d5.rescue', xp: 25, offline: false }));
    expect(useAcademyGuide.getState().active).toBeNull();
  });

  it('nothing left to rescue: no false step, and the server is asked whether the task is done', async () => {
    jest.useFakeTimers();
    delete mockAnchors['rescue.card'];
    mockRoute = 'RescueMission';
    useAcademyGuide.getState().start(D5, 'rescue', 0, [], '2026-11-10');
    mockRefresh.mockImplementation(async () => {
      mockState = { completions: [{ node_id: 'u1.d5.rescue', xp: 25 }], today: {} };
    });
    await act(async () => {
      tree = TestRenderer.create(<AcademyCoachOverlay />);
    });
    await act(async () => {
      jest.advanceTimersByTime(1600);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(has('academy-coach-card')).toBe(false);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('AcademyDone', expect.objectContaining({ nodeId: 'u1.d5.rescue', xp: 25 }));
    jest.useRealTimers();
  });
});
