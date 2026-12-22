/**
 * Preview v2 (local runs with ACADEMY_V2_FORCE=1): a seeded lesson or exam
 * grades on the phone and never fetches, answers, completes or queues.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() };
let mockParams: { nodeId: string; date?: string; preview?: string; previewState?: string; previewTask?: string } = { nodeId: 'u1.d2.sort', date: '2026-11-09' };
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
import { AcademyLessonScreen } from '../AcademyLessonScreen';

const DATE = '2026-11-09';
const REAL = { [`u1.d2.sort|${DATE}`]: { 'L1:milk': { correct: true, tries: 1 } } };

function seed(preview: string, nodeId: string, extra: { previewState?: string; previewTask?: string } = {}) {
  mockParams = { nodeId, date: DATE, preview, ...extra };
  mockFlags = { academy_v1: true };
  useAcademyStore.setState({ owner: 'u1', access: { academy: true, gift: false, v2: true, preview: true } as never, lessons: {}, attempts: REAL, outbox: [], pending: [] } as never);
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
const untouched = () => {
  expect(fetchLesson).not.toHaveBeenCalled();
  expect(postAnswer).not.toHaveBeenCalled();
  expect(postComplete).not.toHaveBeenCalled();
  expect(useAcademyStore.getState().outbox).toEqual([]);
};

beforeEach(() => jest.clearAllMocks());

describe('Preview v2 lessons', () => {
  it('a seeded task grades on the phone, sends nothing, and goes back', async () => {
    seed('spot', 'u1.d2.sort');
    await render();
    expect(has('academy-spot-milk')).toBe(true);
    await press('academy-spot-milk');
    await press('button-academy.answer.next');
    await settle();
    expect(mockNav.goBack).toHaveBeenCalled();
    expect(mockNav.replace).not.toHaveBeenCalled();
    untouched();
    await act(async () => tree.unmount());
  });

  it('the seeded exam asks without the server and leaves real attempts alone; its own are cleared on the way out', async () => {
    seed('exam', 'u1.test');
    await render();
    expect(has('academy-exam-rule')).toBe(true);
    await press('academy-sort-fridge');
    expect(Object.keys(useAcademyStore.getState().attempts)).toContain(`preview:u1.test|${DATE}`);
    await act(async () => tree.unmount());
    expect(useAcademyStore.getState().attempts).toEqual(REAL);
    untouched();
  });

  it('the watch row shows the player and its question, though no watch content exists', async () => {
    seed('watch', 'u1.d2.sort');
    await render();
    expect(has('academy-watch-frame')).toBe(true);
    expect(has('academy-watch-first')).toBe(true);
    expect(has('academy-watch-last')).toBe(true);
    await act(async () => tree.unmount());
    untouched();
  });
});

describe('Preview v2 art tasks', () => {
  it('each opens on its own lesson with its own task, and right and wrong answers grade as such', () => {
    const { PREVIEW_ART_TASKS, previewChoice, previewLesson } = require('@/academy/preview');
    const { isCorrect } = require('@/academy/lesson');
    for (const id of PREVIEW_ART_TASKS) {
      const { lesson } = previewLesson('photo', DATE, {}, id);
      expect(lesson.questions.map((q: { task_id: string }) => q.task_id)).toEqual([id]);
      const q = lesson.questions[0];
      expect([isCorrect(q, previewChoice(q, true)), isCorrect(q, previewChoice(q, false))]).toEqual([true, false]);
    }
    expect(previewLesson('photo', DATE, {}, 'raw_top').lesson.node_id).toBe('u3.d15.audit');
  });

  it('an art task opens on its delivered picture', async () => {
    seed('photo', 'u2.d8.oil', { previewTask: 'pan_handle' });
    await render();
    await settle();
    expect(has('academy-spot-background')).toBe(true);
    expect(mockNav.goBack).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
    untouched();
  });

  it('the pan handle has a second box over its tip: a tap there is the right answer, and both boxes ring', async () => {
    seed('photo', 'u2.d8.oil', { previewTask: 'pan_handle' });
    await render();
    await settle();
    expect(has('academy-spot-handle')).toBe(true);
    await press('academy-spot-handle-1');
    await settle();
    expect(has('academy-spot-ring')).toBe(true);
    expect(has('academy-spot-ring-1')).toBe(true);
    const { lesson } = require('@/academy/preview').previewLesson('photo', DATE, {}, 'pan_handle');
    expect(require('@/academy/lesson').isCorrect(lesson.questions[0], 'handle')).toBe(true);
    await act(async () => tree.unmount());
    untouched();
  });
});

describe('Preview v2 states: each row opens straight into its state', () => {
  const texts = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
  const open = async (preview: string, nodeId: string, previewState: string) => {
    seed(preview, nodeId, { previewState });
    await render();
    await settle();
  };
  const leave = async () => {
    await act(async () => tree.unmount());
    expect(useAcademyStore.getState().attempts).toEqual(REAL);
    untouched();
  };

  it('right: the answer ring and the right feedback, nothing to ask again', async () => {
    await open('spot', 'u1.d2.sort', 'right');
    expect(has('academy-spot-ring')).toBe(true);
    expect(has('academy-feedback')).toBe(true);
    expect(has('academy-feedback-sub')).toBe(false);
    expect(has('button-academy.answer.next')).toBe(true);
    await leave();
  });

  it('wrong: the wrong feedback, asked again at the end, and Got it', async () => {
    await open('photo', 'u2.d8.oil', 'wrong');
    expect(texts()).toContain('academy.answer.again_at_end');
    expect(has('button-academy.answer.got_it')).toBe(true);
    await leave();
  });

  it('spot miss: the one retry in place, with no feedback yet', async () => {
    await open('spot', 'u1.d2.sort', 'spot_miss');
    expect(texts()).toContain('academy.task.spot.miss');
    expect(has('academy-feedback')).toBe(false);
    expect(has('academy-spot-ring')).toBe(false);
    await leave();
  });

  it('retry: the question asked again at the end, unanswered', async () => {
    await open('photo', 'u2.d8.oil', 'retry');
    expect(texts()).toContain('academy.lesson.retry_hint');
    expect(has('academy-feedback')).toBe(false);
    await leave();
  });

  it('combo: the fourth right answer in a row lights four dots and the proud pose', async () => {
    await open('combo', 'u1.d2.sort', 'combo');
    expect(all('academy-combo-on').filter((n) => typeof n.type === 'string')).toHaveLength(4);
    expect(has('academy-pose-holo-proud')).toBe(true);
    await leave();
  });

  it('surprised: a miss right after three in a row', async () => {
    await open('combo', 'u1.d2.sort', 'surprised');
    expect(has('academy-pose-holo-surprised')).toBe(true);
    expect(has('button-academy.answer.got_it')).toBe(true);
    await leave();
  });

  it('lesson offline: needs a connection, with Try again', async () => {
    await open('photo', 'u2.d8.oil', 'lesson_offline');
    expect(has('academy-lesson-offline')).toBe(true);
    await leave();
  });

  it('exam offline: the exam stops, ungraded', async () => {
    await open('exam', 'u1.test', 'exam_offline');
    expect(has('academy-exam-offline')).toBe(true);
    expect(mockNav.replace).not.toHaveBeenCalled();
    await leave();
  });
});
