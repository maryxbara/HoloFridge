/**
 * Done (1.3, boards T4 and A3): the server's XP exactly, lines that add up
 * to it, the rank from the server total, the lesson's base and bonus,
 * accuracy with the best run, the skill bar, and Holo's line for what is next.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn(), popTo: jest.fn() };
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
const mockExists = new Set<string>();
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en', exists: (k: string) => mockExists.has(k) } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', warning: '#F5C156', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333' } }),
}));
let mockReduce = true;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduce }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(async () => undefined), NotificationFeedbackType: { Success: 'success' } }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('@/utils/currencyConversion', () => ({ formatPrice: (v: number, c: string) => `${v.toFixed(2)} ${c}` }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress: () => void }) => <TouchableOpacity onPress={onPress} testID={`button-${title}`}><Text>{title}</Text></TouchableOpacity> };
});
const mockTweens: unknown[] = [];
jest.mock('@/components/academy/RingGlow', () => {
  const { View } = require('react-native');
  return { RingGlow: ({ style, children }: { style: unknown; children: unknown }) => <View style={style} testID="academy-ring">{children}</View> };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    FadeInDown: { delay: () => ({ duration: () => 'fade-in' }) },
    Easing: { out: (f: unknown) => f, cubic: (x: number) => x },
    interpolate: (_v: number, _i: number[], o: number[]) => o[o.length - 1],
    useSharedValue: (v: unknown) => ({ value: v }),
    useAnimatedStyle: (f: () => object) => f(),
    useAnimatedReaction: () => undefined,
    runOnJS: (f: unknown) => f,
    withTiming: (v: unknown, _c: unknown, cb?: (f: boolean) => void) => (mockTweens.push(v), cb?.(true), v),
  };
});
const mockAch: { data: { summary: { totalXp: number } } | null; fetchedAt: number; fetch: jest.Mock } = { data: null, fetchedAt: 0, fetch: jest.fn(async () => undefined) };
jest.mock('@/achievements/useAchievementsV2', () => {
  const hook = (sel: (s: unknown) => unknown) => sel(mockAch);
  hook.getState = () => mockAch;
  return { useAchievementsV2: hook };
});
const mockAcademy: { state: { completions: { node_id: string }[] } | null; pending: { node_id: string }[] } = { state: { completions: [] }, pending: [] };
jest.mock('@/academy/useAcademyStore', () => ({ useAcademyStore: (sel: (s: unknown) => unknown) => sel(mockAcademy) }));
let mockV2 = false;
jest.mock('@/academy/v2', () => ({ useAcademyV2: () => mockV2 }));

import * as Haptics from 'expo-haptics';
import { AcademyDoneScreen, unitProgress } from '../AcademyDoneScreen';

let tree: TestRenderer.ReactTestRenderer;
const render = async (params: Record<string, unknown>) => {
  mockParams = params;
  await act(async () => {
    tree = TestRenderer.create(<AcademyDoneScreen />);
  });
};
const host = (id: string) => tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === id);
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const label = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.props.accessibilityLabel === 'string')[0]?.props.accessibilityLabel;
const textOf = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.props.children === 'string')[0]?.props.children;
const texts = () => tree.root.findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string').map((n) => n.props.children as string);

beforeEach(() => {
  jest.clearAllMocks();
  mockReduce = true;
  mockTweens.length = 0;
  mockExists.clear();
  mockAch.data = null;
  mockAch.fetchedAt = 0;
  mockAcademy.state = { completions: [] };
  mockAcademy.pending = [];
  mockV2 = false;
});

describe('task done (T4)', () => {
  it('Day 1: the server XP exactly, one line that adds up, the rank, and tomorrow', async () => {
    mockExists.add('academy.done.node.u1_d1_fill');
    mockAch.data = { summary: { totalXp: 25 } };
    mockAch.fetchedAt = Date.now() + 1000;
    await render({ nodeId: 'u1.d1.fill', xp: 25, offline: false, rescued: 0, newCards: [], then: 'path' });
    expect(textOf('academy-done-title')).toBe('academy.done.node.u1_d1_fill');
    expect(texts()).toContain('academy.done.eyebrow_cook');
    expect(texts()).toContain('academy.done.sub_task.fill{"count":5}');
    expect(textOf('academy-done-xp-value')).toBe('academy.answer.xp{"n":25}');
    expect(label('academy-done-xp')).toBe('academy.done.a11y_stat{"label":"academy.done.xp","value":"+25"}');
    expect(host('academy-done-xp-line')).toHaveLength(1);
    expect(texts()).toEqual(expect.arrayContaining(['academy.done.line_task', '+25']));
    expect(texts()).toContain('achievementsV2.ranks.apprentice.name');
    expect(texts().some((x) => x.startsWith('academy.done.rank_to{"have":"25",'))).toBe(true);
    expect(texts()).toContain('academy.done.tomorrow.lesson{"count":1}');
    expect(mockAch.fetch).toHaveBeenCalledWith(true);
    await act(async () => {
      tree.root.findAll((n) => n.props.testID === 'button-academy.lesson.continue' && n.props.onPress)[0].props.onPress();
    });
    expect(mockNav.popTo).toHaveBeenCalledWith('AcademyPath');
  });

  it('before the server total arrives, the rank counts this XP on top of the last one', async () => {
    mockAch.data = { summary: { totalXp: 100 } };
    mockAch.fetchedAt = 1;
    await render({ nodeId: 'u1.d5.rescue', xp: 25, offline: false, rescued: 0, newCards: [], then: 'path' });
    expect(texts().some((x) => x.startsWith('academy.done.rank_to{"have":"125",'))).toBe(true);
  });

  it('a cook with rescues breaks the XP into lines that add up to the server number', async () => {
    await render({ nodeId: 'u1.d7.egg', xp: 30, offline: false, rescued: 1, saved: 1.8, currency: 'EUR', newCards: ['Eggs'] });
    expect(texts()).toEqual(expect.arrayContaining(['academy.done.line_cooked', '+25', 'academy.done.line_rescued{"count":1}', '+5']));
    expect(label('academy-done-saved')).toContain('≈ 1.80 EUR');
    expect(texts()).toContain('academy.done.new_card{"product":"Eggs"}');
    expect(texts()).toContain('academy.done.next.video');
  });

  it('when the lines would not add up, one line carries the whole server XP', async () => {
    await render({ nodeId: 'u1.d7.egg', xp: 31, offline: false, rescued: 1, newCards: [] });
    expect(host('academy-done-xp-line')).toHaveLength(1);
    expect(texts()).toEqual(expect.arrayContaining(['academy.done.line_task', '+31']));
  });

  it('counts up to the server XP without Reduce Motion and lands on it exactly', async () => {
    mockReduce = false;
    await render({ nodeId: 'u1.d1.fill', xp: 25, offline: false, newCards: [] });
    expect(mockTweens).toContain(25);
    expect(textOf('academy-done-xp-value')).toBe('academy.answer.xp{"n":25}');
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });
});

describe('lesson done (A3)', () => {
  it('shows 10 base + bonus from the server XP, accuracy with the best run, the skill bar, and the tricky product', async () => {
    mockExists.add('academy.done.node.u1_d2_sort');
    mockAch.data = { summary: { totalXp: 40 } };
    mockAch.fetchedAt = Date.now() + 1000;
    mockAcademy.state = { completions: [{ node_id: 'u1.d1.fill' }, { node_id: 'u1.d2.meet' }] };
    await render({ nodeId: 'u1.d2.sort', xp: 20, offline: false, correct: 5, total: 6, newCards: [], bestRun: 4, tricked: 'Tomatoes' });
    expect(texts()).toContain('academy.done.eyebrow_lesson');
    expect(texts()).toContain('academy.done.sub_lesson{"correct":5,"total":6}');
    expect(textOf('academy-done-xp-value')).toBe('+20');
    expect(texts()).toContain('academy.done.xp_split{"base":10,"bonus":10}');
    expect(label('academy-done-accuracy')).toContain('83%');
    expect(texts()).toContain('academy.done.accuracy_best{"n":4}');
    expect(has('academy-done-track')).toBe(true);
    expect(texts()).toContain('academy.done.skill{"track":"academy.track.fridge"}');
    expect(texts().some((x) => x.startsWith('academy.done.skill_level{"level":"academy.level.easy"'))).toBe(true);
    expect(texts().some((x) => x.startsWith('academy.done.rank_to{"have":"40","need":"300"'))).toBe(true);
    expect(texts()).toContain('academy.done.tricked{"product":"Tomatoes"} academy.done.tomorrow.cook');
  });

  it('a test shows plain XP, no split', async () => {
    await render({ nodeId: 'u1.test', xp: 30, offline: true, correct: 3, total: 4, newCards: [] });
    expect(texts()).toContain('academy.done.eyebrow_test');
    expect(textOf('academy-done-xp-value')).toBe('+30');
    expect(texts()).toContain('academy.done.xp');
    expect(has('academy-done-offline')).toBe(true);
  });

  it('under Reduce Motion everything is simply there, with one haptic', async () => {
    await render({ nodeId: 'u1.d2.sort', xp: 12, offline: false, correct: 1, total: 2, newCards: [] });
    expect(tree.root.findAll((n) => n.props.entering !== undefined)).toEqual([]);
    expect(has('academy-answer-burst')).toBe(true);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });
});

describe("Holo's outfit on Done (P7)", () => {
  const holoSource = () => JSON.stringify(tree.root.findAll((n) => n.props.source && n.props.contentFit === 'contain')[0]?.props.source);
  it.each([
    ['u1.d2.sort', 'holo/holo.png'],
    ['u1.d7.egg', 'academy/outfit_d7.png'],
    ['u2.d14.cook', 'academy/outfit_d14.png'],
    ['u3.d21.dish', 'ranks/maitre.png'],
  ])('%s shows %s', async (nodeId, file) => {
    await render({ nodeId, xp: 25, offline: false, newCards: [] });
    expect(holoSource()).toContain(file);
    if (nodeId === 'u1.d2.sort') expect(holoSource()).not.toContain('holo_chef');
  });
});

describe('academy_v2', () => {
  it('off: no certificate line and the outfit picture, as before', async () => {
    await render({ nodeId: 'u1.d2.sort', xp: 14, offline: false, correct: 2, total: 2, bestRun: 2 });
    expect(has('academy-done-certificate')).toBe(false);
    expect(has('academy-pose-holo-proud')).toBe(false);
    expect(has('academy-holo-coach')).toBe(false);
  });

  it('on: a unit 1 lesson says how far the Fridge certificate is, with Holo proud in the ring and happy by the line', async () => {
    mockV2 = true;
    mockAcademy.state = { completions: [{ node_id: 'u1.d1.fill' }] };
    await render({ nodeId: 'u1.d2.sort', xp: 14, offline: false, correct: 2, total: 2, bestRun: 2 });
    const p = unitProgress(2, new Set(['u1.d1.fill', 'u1.d2.sort']))!;
    expect(p.done).toBeLessThan(p.total);
    expect(textOf('academy-done-certificate')).toBe(`academy.exam.progress${JSON.stringify({ n: p.done, total: p.total, subject: 'academy.subject.fridge' })}`);
    expect(has('academy-pose-holo-proud')).toBe(true);
    expect(has('academy-pose-holo-happy')).toBe(true);
  });

  it('on: once every unit 1 node is done, only the exam is left', async () => {
    mockV2 = true;
    const { PATH } = require('@/academy/path');
    const ids = PATH.units.find((u: { id: string }) => u.id === 'u1').nodes.filter((n: { kind: string }) => n.kind !== 'test').map((n: { id: string }) => n.id);
    mockAcademy.state = { completions: ids.map((id: string) => ({ node_id: id })) };
    await render({ nodeId: 'u1.d6.shelf', xp: 14, offline: false, correct: 2, total: 2 });
    expect(textOf('academy-done-certificate')).toBe('academy.exam.progress_exam_left{"subject":"academy.subject.fridge"}');
  });

  it('on: day 8 is posed too and counts toward the Cooking certificate of unit 2', async () => {
    mockV2 = true;
    await render({ nodeId: 'u2.d8.oil', xp: 12, offline: false, correct: 1, total: 2 });
    const p = unitProgress(8, new Set(['u2.d8.oil']))!;
    expect(textOf('academy-done-certificate')).toBe(`academy.exam.progress${JSON.stringify({ n: p.done, total: p.total, subject: 'academy.subject.cooking' })}`);
    expect(has('academy-pose-holo-proud')).toBe(true);
    expect(has('academy-holo-coach')).toBe(true);
  });
});
