/**
 * Task brief (1.3, board T1): what and why, three steps, the XP and the goal;
 * "Show me" starts the guide from what the stores hold and opens the real
 * page; on days 13, 15 and 19 it opens the quiz.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn(), popTo: jest.fn() };
let mockParams: { nodeId: string; date?: string } = { nodeId: 'u1.d1.fill', date: '2026-11-10' };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k) }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333' } }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => false }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
      <TouchableOpacity onPress={onPress} testID={`button-${title}`}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@/components/academy/RingGlow', () => {
  const { View } = require('react-native');
  return { RingGlow: ({ style, children }: { style: unknown; children: unknown }) => <View style={style} testID="academy-ring">{children}</View> };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const anim: any = { duration: () => anim };
  return { __esModule: true, default: { View }, FadeIn: anim };
});
jest.mock('@/store/useInventoryStore', () => {
  const { create } = require('zustand');
  return { useInventoryStore: create(() => ({ items: [] })) };
});
jest.mock('@/store/useShoppingListStore', () => {
  const { create } = require('zustand');
  return { useShoppingListStore: create(() => ({ lists: [] })) };
});
jest.mock('@/academy/useAcademyStore', () => ({ useAcademyStore: { getState: () => ({ complete: jest.fn(), outbox: [] }) } }));

import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useAcademyGuide } from '@/academy/useAcademyGuide';
import { AcademyTaskScreen } from '../AcademyTaskScreen';

let tree: TestRenderer.ReactTestRenderer;
const render = async (nodeId: string) => {
  mockParams = { nodeId, date: '2026-11-10' };
  await act(async () => {
    tree = TestRenderer.create(<AcademyTaskScreen />);
  });
};
const texts = () => tree.root.findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string').map((n) => n.props.children as string);
const press = async (id: string) => {
  await act(async () => {
    tree.root.findAll((n) => n.props.testID === id && n.props.onPress)[0].props.onPress();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  useInventoryStore.setState({ items: [] });
  useShoppingListStore.setState({ lists: [] });
  useAcademyGuide.setState({ active: null, finishing: false });
});

describe('Fill your fridge (d1)', () => {
  it('shows the eyebrow, why, three steps, +25 XP and 5 products', async () => {
    await render('u1.d1.fill');
    const all = texts();
    expect(all).toContain('ACADEMY.TASK.EYEBROW_COOK{"MIN":2}');
    expect(all).toEqual(expect.arrayContaining(['academy.task.u1_d1_fill.why', 'academy.task.u1_d1_fill.step1', 'academy.task.u1_d1_fill.step2', 'academy.task.u1_d1_fill.step3']));
    expect(all).toContain('academy.task.xp{"n":25}');
    expect(all).toContain('academy.task.goal_products{"count":5}');
    expect(all).toContain('academy.task.real_screen');
  });

  it('Show me starts the guide from the fridge as it is and opens it', async () => {
    useInventoryStore.setState({ items: [{ id: 'a', name: 'Milk' }, { id: 'b', name: 'Eggs' }] });
    await render('u1.d1.fill');
    await press('button-academy.task.show_me');
    expect(useAcademyGuide.getState().active).toMatchObject({ task: 'fill', done: 2, seen: ['a', 'b'], date: '2026-11-10', node: { id: 'u1.d1.fill' } });
    expect(mockNav.replace).toHaveBeenCalledWith('Inventory');
  });
});

describe('A calm list (d4) and first rescue (d5)', () => {
  it('the list opens the Shopping tab with the guide on', async () => {
    await render('u1.d4.list');
    expect(texts()).toContain('academy.task.xp{"n":10}');
    await press('button-academy.task.show_me');
    expect(useAcademyGuide.getState().active?.task).toBe('list');
    expect(mockNav.popTo).toHaveBeenCalledWith('Main', { screen: 'ShoppingList' });
  });

  it('the rescue opens the rescue page with the guide on', async () => {
    await render('u1.d5.rescue');
    await press('button-academy.task.show_me');
    expect(useAcademyGuide.getState().active).toMatchObject({ task: 'rescue', done: 0 });
    expect(mockNav.replace).toHaveBeenCalledWith('RescueMission');
  });
});

describe('quiz days (13, 15, 19)', () => {
  it.each(['u2.d13.plan', 'u3.d15.audit', 'u3.d19.nobuy'])('%s briefs, then Start opens the lesson with no guide', async (id) => {
    await render(id);
    const all = texts();
    expect(all).toContain(`${'academy.task.'}${id.replace(/\./g, '_')}.why`);
    expect(all.some((s) => s.startsWith('academy.task.xp_up_to'))).toBe(true);
    expect(all.some((s) => s.startsWith('academy.task.goal_questions'))).toBe(true);
    expect(all).not.toContain('academy.task.real_screen');
    await press('button-academy.task.start');
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyLesson', { nodeId: id, date: '2026-11-10' });
    expect(useAcademyGuide.getState().active).toBeNull();
  });
});

it('renders nothing for a node without a brief', async () => {
  await render('u1.d2.sort');
  expect(tree.toJSON()).toBeNull();
});
