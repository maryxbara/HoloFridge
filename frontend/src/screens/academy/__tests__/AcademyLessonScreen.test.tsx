/**
 * Academy lesson (screens 05, 06, 07, 11; spec 7): one question at a time,
 * feedback with a source line, a miss asked once more at the end, one light
 * haptic on a right answer, the place kept on close, and the completion sent
 * after the last Continue.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() };
let mockParams: { nodeId: string; date?: string } = { nodeId: 'u1.d2.sort', date: '2026-11-09' };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }), useIsFocused: () => true }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
const mockExisting = new Set<string>();
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: 'en', exists: (k: string) => mockExisting.has(k) },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', warning: '#F5C156', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333', background: '#0A0A0A' } }),
}));
let mockReduce = false;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduce }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));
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
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (v: unknown) => ({ value: v }),
    useAnimatedStyle: (f: () => object) => f(),
    withTiming: (v: unknown) => (mockTweens.push('timing'), v),
    withSpring: (v: unknown) => (mockTweens.push('spring'), v),
    interpolate: (_v: number, _i: number[], o: number[]) => o[o.length - 1],
    Easing: { out: (f: unknown) => f, cubic: (x: number) => x },
    runOnJS: (f: unknown) => f,
  };
});
const mockTweens: string[] = [];
const mockSwipe: boolean[] = [];
jest.mock('react-native-gesture-handler', () => {
  const chain: any = new Proxy({}, { get: (_t, k) => (...args: unknown[]) => (k === 'enabled' && mockSwipe.push(Boolean(args[0])), chain) });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: { children: React.ReactNode }) => children };
});
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't', user: { id: 'u1' } } }) } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/academy/api', () => ({
  ...jest.requireActual('@/academy/api'),
  fetchLesson: jest.fn(async () => ({ ok: false, reason: 'network' })),
  fetchState: jest.fn(async () => ({ ok: false, reason: 'network' })),
  postAnswer: jest.fn(async () => ({ ok: false, reason: 'network' })),
  postComplete: jest.fn(async () => ({ ok: false, reason: 'network' })),
}));

import * as Haptics from 'expo-haptics';
import * as api from '@/academy/api';
import { useAcademyStore } from '@/academy/useAcademyStore';
import type { Question } from '@/academy/lesson';
import { AcademyLessonScreen } from '../AcademyLessonScreen';

const fsis = { key: 'academy.source.fsis' as const, ref: 'fk:1' };
const L1 = (p: string, answer: 'fridge' | 'counter', note: string | null = null): Question => ({ template: 'L1', key: `L1:${p}`, product_key: p, options: ['fridge', 'counter'], answer, note_key: note, from: 'common', source: fsis });
const L2: Question = { template: 'L2', key: 'L2:rice', product_key: 'rice', options: ['d1', 'd3_4', 'd7', 'w2'], answer: 'd3_4', note_key: 'academy.note.fk_9_fridge', from: 'common', source: fsis };
const L3: Question = {
  template: 'L3',
  key: 'L3:protein:greekyogurt:yogurt',
  nutrient: 'protein',
  products: [{ product_key: 'greekyogurt', value: 10.2 }, { product_key: 'yogurt', value: 3.5 }],
  answer: 'greekyogurt',
  wording: { key: 'academy.compare.almost', n: 3 },
  from: 'common',
  source: { key: 'academy.source.usda_fdc', ref: 'fdc:1/2' },
};
const L7: Question = { template: 'L7', key: 'L7:omelette', set_id: 'omelette', dish_key: 'academy.dish.omelette', steps: ['s2', 's1', 's3'], answer: ['s1', 's2', 's3'], why_key: 'academy.order.omelette.why', source: { key: 'academy.source.technique', ref: 'kitchen_technique' } };

function seed(nodeId: string, questions: Question[], date = '2026-11-09') {
  mockParams = { nodeId, date };
  useAcademyStore.setState({ owner: 'u1', lessons: { [`${nodeId}|${date}`]: { lesson: { node_id: nodeId, date, questions }, names: { tomato: 'Tomatoes', milk: 'Milk', rice: 'Cooked rice', greekyogurt: 'Greek yogurt', yogurt: 'Plain yogurt' } } } });
}

let tree: TestRenderer.ReactTestRenderer;
const render = async () => {
  await act(async () => {
    tree = TestRenderer.create(<AcademyLessonScreen />);
  });
};
const byId = (id: string) => tree.root.findAll((n) => n.props.testID === id && (n.props.onPress || n.props.accessibilityLabel !== undefined || n.props.children !== undefined))[0];
const label = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.props.accessibilityLabel === 'string')[0]?.props.accessibilityLabel;
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const texts = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
const press = async (id: string) => {
  await act(async () => {
    byId(id).props.onPress();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockReduce = false;
  mockTweens.length = 0;
  mockSwipe.length = 0;
  mockExisting.clear();
  useAcademyStore.getState().reset();
});

describe('Reduce Motion (spec 20)', () => {
  it('turns off the swipe and every tween, and the buttons still answer', async () => {
    mockReduce = true;
    seed('u1.d2.sort', [L1('tomato', 'counter'), L1('milk', 'fridge')]);
    await render();
    expect(mockSwipe.length).toBeGreaterThan(0);
    expect(mockSwipe.every((on) => on === false)).toBe(true);
    await press('academy-sort-counter');
    await press('button-academy.answer.next');
    expect(byId('academy-lesson-count').props.children).toBe('academy.lesson.count{"n":2,"total":2}');
    expect(mockTweens).toEqual([]);
  });

  it('without it, the card swipes and the bar and question ease in', async () => {
    seed('u1.d2.sort', [L1('tomato', 'counter'), L1('milk', 'fridge')]);
    await render();
    expect(mockSwipe).toContain(true);
    await press('academy-sort-counter');
    await press('button-academy.answer.next');
    expect(mockTweens).toContain('timing');
  });
});

describe('VoiceOver hears the result', () => {
  const { AccessibilityInfo, Platform } = require('react-native');
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it('announces right or wrong with the reason on iOS', async () => {
    Platform.OS = 'ios';
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    mockExisting.add('academy.note.fk_1_pantry');
    seed('u1.d2.sort', [L1('tomato', 'counter', 'academy.note.fk_1_pantry'), L1('milk', 'fridge')]);
    await render();
    expect(say).not.toHaveBeenCalled();
    await press('academy-sort-counter');
    expect(say).toHaveBeenCalledWith('academy.answer.right_1 academy.answer.xp{"n":2} academy.note.fk_1_pantry');
    say.mockRestore();
  });

  it('leaves Android to the live region, so nothing is read twice', async () => {
    Platform.OS = 'android';
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    seed('u1.d2.sort', [L1('tomato', 'counter'), L1('milk', 'fridge')]);
    await render();
    await press('academy-sort-fridge');
    expect(say).not.toHaveBeenCalled();
    expect(byId('academy-feedback').props.accessibilityLiveRegion).toBe('polite');
    say.mockRestore();
  });
});

describe('L1 · Fridge or counter (05)', () => {
  it('answers by button, gives feedback with the source line and one light haptic', async () => {
    mockExisting.add('academy.note.fk_1_pantry');
    seed('u1.d2.sort', [L1('tomato', 'counter', 'academy.note.fk_1_pantry'), L1('milk', 'fridge')]);
    await render();
    expect(byId('academy-lesson-title').props.children).toBe('academy.sort.title');
    expect(byId('academy-lesson-count').props.children).toBe('academy.lesson.count{"n":1,"total":2}');
    expect(has('academy-feedback')).toBe(false);

    await press('academy-sort-counter');
    expect(texts()).toEqual(expect.arrayContaining(['academy.answer.right_1', 'academy.note.fk_1_pantry', 'academy.source.fsis', 'academy.answer.holo_right_1']));
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(has('academy-sort-fridge')).toBe(false);
    expect(useAcademyStore.getState().outbox).toHaveLength(1);

    await press('button-academy.answer.next');
    expect(byId('academy-lesson-count').props.children).toBe('academy.lesson.count{"n":2,"total":2}');
    expect(byId('academy-sort-card').props.accessibilityLabel).toContain('Milk');
  });

  it('asks a miss once more at the end, with no haptic on the miss, then completes', async () => {
    seed('u1.d2.sort', [L1('tomato', 'counter'), L1('milk', 'fridge')]);
    await render();
    await press('academy-sort-fridge');
    expect(texts()).toContain('academy.answer.wrong{"answer":"academy.sort.counter"}');
    expect(byId('academy-feedback-sub').props.children).toBe('academy.answer.again_at_end');
    expect(has('academy-answer-xp')).toBe(false);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    await press('button-academy.answer.got_it');
    await press('academy-sort-fridge');
    await press('button-academy.answer.next');
    expect(byId('academy-lesson-count').props.children).toBe('academy.lesson.count{"n":3,"total":3}');
    expect(texts()).toContain('academy.lesson.retry_hint');
    expect(byId('academy-sort-card').props.accessibilityLabel).toContain('Tomatoes');
    await press('academy-sort-counter');
    await act(async () => {
      byId('button-academy.answer.next').props.onPress();
    });
    // Offline: the completion waits behind its answers, in order.
    const queued = useAcademyStore.getState().outbox;
    expect(queued.map((e) => e.kind)).toEqual(['answer', 'answer', 'answer', 'complete']);
    expect(queued[3]).toMatchObject({ key: 'academy:u1.d2.sort', body: { node_id: 'u1.d2.sort', date: '2026-11-09' } });
    expect(queued.filter((e) => e.kind === 'answer').map((e) => [(e.body as { question_key: string }).question_key, (e.body as { first_try: boolean }).first_try])).toEqual([
      ['L1:tomato', true],
      ['L1:milk', true],
      ['L1:tomato', false],
    ]);
    expect(api.postComplete).not.toHaveBeenCalled();
    await act(async () => {});
    // Offline the Done screen shows the spec XP: 10 + 2 for the one first-try right answer.
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyDone', { nodeId: 'u1.d2.sort', xp: 12, offline: true, correct: 1, total: 2, newCards: [], bestRun: 1, tricked: 'Tomatoes' });
  });

  it('reopens at the same question after a close', async () => {
    seed('u1.d2.sort', [L1('tomato', 'counter'), L1('milk', 'fridge')]);
    useAcademyStore.setState({ attempts: { 'u1.d2.sort|2026-11-09': { 'L1:tomato': { correct: true, tries: 1 } } } });
    await render();
    expect(byId('academy-sort-card').props.accessibilityLabel).toContain('Milk');
    await press('academy-lesson-close');
    expect(mockNav.goBack).toHaveBeenCalled();
  });
});

describe('L2 · Shelf life (06)', () => {
  it('shows four windows, marks the right one after a miss, hides a missing note', async () => {
    seed('u1.d6.shelf', [L2]);
    await render();
    expect(byId('academy-lesson-title').props.children).toBe('academy.shelf.title{"product":"Cooked rice"}');
    expect(['d1', 'd3_4', 'd7', 'w2'].every((o) => has(`academy-shelf-${o}`))).toBe(true);
    await press('academy-shelf-d7');
    expect(label('academy-shelf-d3_4')).toBe('academy.shelf.bucket_d3_4, academy.lesson.correct_answer');
    expect(label('academy-shelf-d7')).toBe('academy.shelf.bucket_d7, academy.lesson.chosen');
    expect(texts()).not.toContain('academy.note.fk_9_fridge');
    expect(byId('academy-source').props.children).toBe('academy.source.fsis');
  });
});

describe('L3 · Compare (07)', () => {
  it('reveals both values per 100 g only after the tap, with the honest wording', async () => {
    seed('u2.d10.protein', [L3]);
    await render();
    expect(byId('academy-lesson-title').props.children).toBe('academy.compare.title{"nutrient":"academy.nutrient.protein"}');
    expect(has('academy-compare-value-greekyogurt')).toBe(false);
    await press('academy-compare-greekyogurt');
    expect(byId('academy-compare-value-greekyogurt').props.children).toBe('academy.compare.grams{"value":"10.2"}');
    expect(byId('academy-compare-value-yogurt').props.children).toBe('academy.compare.grams{"value":"3.5"}');
    expect(byId('academy-feedback-verdict').props.children).toBe('academy.answer.right_1');
    expect(texts()).toContain('academy.compare.almost{"n":3}');
    expect(byId('academy-source').props.children).toBe('academy.source.usda_fdc');
  });
});

describe('L7 · Order (11)', () => {
  it('marks the steps in place, allows one more Check, then shows the right order', async () => {
    mockExisting.add('academy.order.omelette.why');
    seed('u2.d13.plan', [L7]);
    await render();
    expect(byId('academy-order-row-0').props.accessibilityLabel).toBe('academy.order.slot{"n":1}, s2');
    await press('button-academy.lesson.check');
    expect(texts()).toContain('academy.lesson.progress{"n":1,"total":3}');
    expect(byId('academy-order-row-2').props.accessibilityLabel).toContain('academy.order.in_place');

    await press('button-academy.lesson.check');
    await press('academy-order-down-2');
    await press('button-academy.lesson.check');
    expect(byId('academy-feedback-verdict').props.children).toBe('academy.answer.wrong_order');
    expect(has('academy-feedback-sub')).toBe(false);
    expect(byId('academy-order-row-0').props.accessibilityLabel).toContain('s1');
    expect(texts()).toContain('academy.order.omelette.why');
    expect(has('button-academy.answer.got_it')).toBe(true);
  });

  it('reorders by tap-then-tap and by the VoiceOver adjust actions', async () => {
    seed('u2.d13.plan', [L7]);
    await render();
    await press('academy-order-row-0');
    expect(byId('academy-order-row-0').props.accessibilityLabel).toContain('academy.order.selected');
    await press('academy-order-row-1');
    expect(byId('academy-order-row-0').props.accessibilityLabel).toContain('s1');
    await act(async () => {
      byId('academy-order-row-2').props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } });
    });
    expect(byId('academy-order-row-1').props.accessibilityLabel).toContain('s3');
    await press('button-academy.lesson.check');
    expect(texts()).toContain('academy.lesson.progress{"n":1,"total":3}');
  });
});

describe('offline', () => {
  it('asks for a connection when the lesson was never cached, and retries', async () => {
    mockParams = { nodeId: 'u1.d2.sort', date: '2026-11-09' };
    await render();
    expect(has('academy-lesson-offline')).toBe(true);
    (api.fetchLesson as jest.Mock).mockResolvedValueOnce({ ok: true, data: { lesson: { node_id: 'u1.d2.sort', date: '2026-11-09', questions: [L1('milk', 'fridge')] }, names: { milk: 'Milk' } } });
    await press('button-academy.lesson.try_again');
    expect(has('academy-sort-card')).toBe(true);
  });
});

describe('answers (1.3, board A1–A2)', () => {
  const four = () => [L1('tomato', 'counter'), L1('milk', 'fridge'), L1('rice', 'fridge'), L1('yogurt', 'fridge')];
  const verdict = () => byId('academy-feedback-verdict').props.children;
  const dotsOn = () => tree.root.findAll((n) => typeof n.type === 'string' && n.props.testID === 'academy-combo-on').length;

  it('counts a combo, says "3 in a row" from three, and starts over on a miss', async () => {
    seed('u1.d2.sort', four());
    await render();
    await press('academy-sort-counter');
    expect(dotsOn()).toBe(1);
    expect(texts().some((x) => x.startsWith('academy.answer.combo'))).toBe(false);
    await press('button-academy.answer.next');
    await press('academy-sort-fridge');
    expect(verdict()).toBe('academy.answer.right_2');
    await press('button-academy.answer.next');
    await press('academy-sort-fridge');
    expect(dotsOn()).toBe(3);
    expect(texts()).toContain('academy.answer.combo{"n":3}');
    expect(verdict()).toBe('academy.answer.right_3');
    await press('button-academy.answer.next');
    await press('academy-sort-counter');
    expect(has('academy-combo')).toBe(false);
    expect(verdict()).toBe('academy.answer.wrong{"answer":"academy.sort.fridge"}');
    await press('button-academy.answer.got_it');
    // The re-ask at the end: right, but the combo began again and it pays nothing.
    await press('academy-sort-fridge');
    expect(dotsOn()).toBe(1);
    expect(has('academy-answer-xp')).toBe(false);
    expect(has('academy-feedback-sub')).toBe(false);
  });

  it('shows +2 XP only while the first-try bonus still fits under the cap', async () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((p) => L1(p, 'fridge'));
    seed('u1.d2.sort', six);
    await render();
    for (let i = 0; i < 5; i++) {
      await press('academy-sort-fridge');
      expect(texts()).toContain('academy.answer.xp{"n":2}');
      await press('button-academy.answer.next');
    }
    await press('academy-sort-fridge');
    expect(has('academy-answer-xp')).toBe(false);
  });

  it('a wrong answer is calm: no burst, no XP, no haptic, the right place, Got it', async () => {
    seed('u1.d2.sort', [L1('tomato', 'counter'), L1('milk', 'fridge')]);
    await render();
    await press('academy-sort-fridge');
    expect(has('academy-answer-burst')).toBe(false);
    expect(has('academy-answer-xp')).toBe(false);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(byId('academy-sort-answer')).toBeDefined();
    expect(texts()).toContain('academy.answer.holo_wrong_1');
    expect(has('button-academy.answer.got_it')).toBe(true);
    expect(has('button-academy.answer.next')).toBe(false);
  });

  it('a right answer bursts once with one light haptic and shows Next', async () => {
    seed('u1.d2.sort', [L1('tomato', 'counter'), L1('milk', 'fridge')]);
    await render();
    await press('academy-sort-counter');
    expect(has('academy-answer-burst')).toBe(true);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith('light');
    expect(has('button-academy.answer.next')).toBe(true);
  });

  it('L7 never promises a repeat at the end', async () => {
    seed('u2.d13.plan', [L7]);
    await render();
    await press('button-academy.lesson.check');
    expect(has('academy-feedback-sub')).toBe(false);
    expect(has('academy-answer-burst')).toBe(false);
  });
});
