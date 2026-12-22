/**
 * The level exam (Academy v2, board 1, decisions 4 and 5): u1.test with the
 * flag on asks every question once and nothing again at the end, shows the
 * rule card and its first-try count, sends one request per day, and opens
 * the result; a used try opens the result with no new attempt. With the flag
 * off, u1.test is the unit test it was.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() };
let mockParams: { nodeId: string; date?: string } = { nodeId: 'u1.d2.sort', date: '2026-11-09' };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }), useIsFocused: () => true }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k),
    i18n: { language: 'en', exists: (k: string) => k.startsWith('academy.task.') },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', luxuryBlack: '#000', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333', background: '#0A0A0A' } }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children, Path: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));
const mockShot = { granted: true, uri: 'file:///cache/ImagePicker/shelf.jpg' };
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: mockShot.granted })),
  launchCameraAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: mockShot.uri }] })),
}));
jest.mock('expo-file-system/legacy', () => ({ deleteAsync: jest.fn(async () => undefined) }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => (
      <TouchableOpacity onPress={onPress} disabled={disabled} testID={`button-${title}`}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: { View }, useSharedValue: (v: unknown) => ({ value: v }), useAnimatedStyle: (f: () => object) => f(), withTiming: (v: unknown) => v, withSpring: (v: unknown) => v, runOnJS: (f: unknown) => f, interpolate: (_v: number, _i: number[], o: number[]) => o[o.length - 1], Easing: { out: (f: unknown) => f, cubic: (x: number) => x } };
});
jest.mock('react-native-gesture-handler', () => {
  const chain: any = new Proxy({}, { get: () => () => chain });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: { children: React.ReactNode }) => children };
});
let mockFlags: Record<string, boolean> = {};
let mockComplete: unknown = { ok: false, reason: 'network' };
jest.mock('@/services/featureFlags', () => ({ getFeatureFlags: () => mockFlags }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't', user: { id: 'u1' } } }) } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/academy/api', () => ({
  ...jest.requireActual('@/academy/api'),
  fetchLesson: jest.fn(async () => ({ ok: false, reason: 'network' })),
  fetchState: jest.fn(async () => ({ ok: false, reason: 'network' })),
  postAnswer: jest.fn(async () => ({ ok: true, data: { correct: true, answer: 'fridge', new_card: null } })),
  postComplete: jest.fn(async () => mockComplete),
}));

import { fetchLesson, postAnswer, postComplete } from '@/academy/api';
import { useAcademyStore } from '@/academy/useAcademyStore';
import type { Question } from '@/academy/lesson';
import { AcademyLessonScreen } from '../AcademyLessonScreen';

const fsis = { key: 'academy.source.fsis' as const, ref: 'fk:1' };
const L1 = (p: string, answer: 'fridge' | 'counter' = 'fridge'): Question => ({ template: 'L1', key: `L1:${p}`, product_key: p, options: ['fridge', 'counter'], answer, note_key: null, from: 'common', source: fsis });
const DATE = '2026-11-09';
const QUESTIONS = [L1('milk'), L1('tomato', 'counter'), L1('egg')];

const LESSON = { lesson: { node_id: 'u1.test', date: DATE, questions: QUESTIONS }, names: { milk: 'Milk', tomato: 'Tomatoes', egg: 'Eggs' } };

function seed(v2: boolean, extra: Record<string, unknown> = {}) {
  mockParams = { nodeId: 'u1.test', date: DATE };
  (fetchLesson as jest.Mock).mockResolvedValue(v2 ? { ok: true, data: LESSON } : { ok: false, reason: 'network' });
  mockFlags = { academy_v1: true };
  useAcademyStore.setState({
    owner: 'u1',
    access: { academy: true, gift: false, ...(v2 ? { v2: true } : {}) } as never,
    lessons: { [`u1.test|${DATE}`]: LESSON },
    attempts: {},
    outbox: [],
    pending: [],
    ...extra,
  } as never);
}

let tree: TestRenderer.ReactTestRenderer;
const render = async () => {
  await act(async () => {
    tree = TestRenderer.create(<AcademyLessonScreen />);
  });
};
const all = (id: string) => tree.root.findAll((n) => n.props.testID === id);
const byId = (id: string) => all(id).find((n) => n.props.onPress || n.props.children !== undefined)!;
const has = (id: string) => all(id).length > 0;
const texts = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
const press = async (id: string) => {
  await act(async () => {
    await byId(id).props.onPress();
  });
};
const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
};

beforeEach(() => {
  jest.clearAllMocks();
  mockComplete = { ok: false, reason: 'network' };
  (postAnswer as jest.Mock).mockResolvedValue({ ok: true, data: { correct: true, answer: 'fridge', new_card: null } });
});

describe('flag off', () => {
  it('u1.test is the unit test as before: no rule card, misses come back, Done at the end', async () => {
    seed(false);
    await render();
    expect(has('academy-exam-rule')).toBe(false);
    expect(has('academy-holo-coach')).toBe(false);
    expect(texts().some((x) => x.startsWith('academy.exam.'))).toBe(false);
    await press('academy-sort-fridge');
    await press('button-academy.answer.next');
    await press('academy-sort-fridge');
    expect(texts()).toContain('academy.answer.again_at_end');
  });
});

describe('flag on', () => {
  it('shows the exam eyebrow, the rule card and Holo steady and posed on day 7, and counts first-try right answers', async () => {
    seed(true);
    await render();
    expect(byId('academy-lesson-title')).toBeTruthy();
    expect(texts()).toContain('academy.exam.eyebrow{"subject":"academy.subject.fridge","level":"academy.v3.level.easy"}'.toUpperCase());
    expect(texts()).toEqual(expect.arrayContaining(['academy.exam.rule', 'academy.exam.rule_sub', 'academy.exam.holo_intro']));
    expect(byId('academy-exam-right').props.children).toBe('academy.exam.right_chip{"n":0}');
    expect(has('academy-pose-holo-thinking')).toBe(true);
    await press('academy-sort-fridge');
    expect(byId('academy-exam-right').props.children).toBe('academy.exam.right_chip{"n":1}');
    expect(has('academy-pose-holo-happy')).toBe(true);
  });

  it('a miss is not asked again, the day has its own request, and the result opens', async () => {
    mockComplete = { ok: true, data: { node_id: 'u1.test', xp: 30, correct: 2, total: 3, rescued_count: 0, today: {}, already: false, exam: { local_date: DATE, correct: 2, total: 3, pass: 8, passed: false }, certificate: null, certificate_new: false } };
    seed(true);
    await render();
    await press('academy-sort-fridge');
    await press('button-academy.answer.next');
    await press('academy-sort-fridge');
    expect(has('academy-pose-holo-encouraging')).toBe(true);
    expect(texts()).not.toContain('academy.answer.again_at_end');
    await press('button-academy.answer.got_it');
    await press('academy-sort-fridge');
    await press('button-academy.answer.next');
    await settle();
    expect(postComplete).toHaveBeenCalledTimes(1);
    expect((postComplete as jest.Mock).mock.calls[0][1]).toBe(`academy:u1.test:${DATE}`);
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyExamResult', { nodeId: 'u1.test', xp: 30, correct: 2, total: 3, pass: 8, passed: false });
  });

  it('a pass carries the certificate to the result', async () => {
    const certificate = { subject: 'fridge', level: 'foundations', score: 3, issued_at: '2026-11-09T10:00:00Z', number: 'HA-FR-F-000001' };
    mockComplete = { ok: true, data: { node_id: 'u1.test', xp: 30, correct: 3, total: 3, rescued_count: 0, today: {}, already: false, exam: { local_date: DATE, correct: 3, total: 3, pass: 3, passed: true }, certificate, certificate_new: true } };
    seed(true);
    await render();
    for (let i = 0; i < 3; i++) {
      await press(i === 1 ? 'academy-sort-counter' : 'academy-sort-fridge');
      await press('button-academy.answer.next');
    }
    await settle();
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyExamResult', expect.objectContaining({ passed: true, certificate }));
  });

  it('offline at the start: one line instead of the first question, the cached lesson unused, nothing queued', async () => {
    seed(true);
    (fetchLesson as jest.Mock).mockResolvedValue({ ok: false, reason: 'network' });
    await render();
    await settle();
    expect(has('academy-exam-offline')).toBe(true);
    expect(texts()).toContain('academy.exam.needs_connection');
    expect(has('academy-sort-fridge')).toBe(false);
    expect(useAcademyStore.getState().outbox).toEqual([]);
    expect(postAnswer).not.toHaveBeenCalled();
    expect(postComplete).not.toHaveBeenCalled();
  });

  it('a connection lost mid-exam: the line shows, nothing is queued, and it is never graded', async () => {
    seed(true);
    (postAnswer as jest.Mock).mockResolvedValueOnce({ ok: true, data: { correct: true, answer: 'fridge', new_card: null } }).mockResolvedValue({ ok: false, reason: 'network' });
    await render();
    await press('academy-sort-fridge');
    await press('button-academy.answer.next');
    await press('academy-sort-counter');
    await settle();
    expect(has('academy-exam-offline')).toBe(true);
    expect(useAcademyStore.getState().outbox).toEqual([]);
    expect(postComplete).not.toHaveBeenCalled();
    expect(mockNav.replace).not.toHaveBeenCalled();
  });

  it('a finish that fails is not queued and opens no result', async () => {
    seed(true);
    mockComplete = { ok: false, reason: 'network' };
    await render();
    for (let i = 0; i < 3; i++) {
      await press(i === 1 ? 'academy-sort-counter' : 'academy-sort-fridge');
      await press('button-academy.answer.next');
    }
    await settle();
    expect(postComplete).toHaveBeenCalledTimes(1);
    expect(has('academy-exam-offline')).toBe(true);
    expect(useAcademyStore.getState().outbox).toEqual([]);
    expect(useAcademyStore.getState().pending).toEqual([]);
    expect(mockNav.replace).not.toHaveBeenCalled();
  });

  it("today's try already used: the result opens with no lesson request and no new attempt", async () => {
    seed(true, {
      lessons: {},
      state: { completions: [], v2: { certificates: [], exams: [{ node_id: 'u1.test', subject: 'fridge', level: 'foundations', questions: 10, pass: 8, passed: false, tried_today: true, last: { local_date: DATE, correct: 6, total: 10, passed: false } }] } },
    });
    await render();
    expect(fetchLesson).not.toHaveBeenCalled();
    expect(postComplete).not.toHaveBeenCalled();
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyExamResult', { nodeId: 'u1.test', xp: 0, correct: 6, total: 10, pass: 8, passed: false });
  });
});
