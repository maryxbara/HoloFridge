/**
 * Academy v2 in the lesson (board 2 and 3): the six task types with right,
 * wrong and retry, the teacher's poses on every lesson day, no XP from tasks, the
 * mission photo kept off the network, and nothing new while the flag is off.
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
jest.mock('@/services/featureFlags', () => ({ getFeatureFlags: () => mockFlags }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't', user: { id: 'u1' } } }) } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/academy/api', () => ({
  ...jest.requireActual('@/academy/api'),
  fetchLesson: jest.fn(async () => ({ ok: false, reason: 'network' })),
  fetchState: jest.fn(async () => ({ ok: false, reason: 'network' })),
  postAnswer: jest.fn(async () => ({ ok: false, reason: 'network' })),
  postComplete: jest.fn(async () => ({ ok: false, reason: 'network' })),
}));

import * as FileSystem from 'expo-file-system/legacy';
import { apiClient } from '@/services/api';
import { useAcademyStore } from '@/academy/useAcademyStore';
import type { Question, TaskQuestion } from '@/academy/lesson';
import { AcademyLessonScreen } from '../AcademyLessonScreen';

const fsis = { key: 'academy.source.fsis' as const, ref: 'fk:1' };
const L1 = (p: string, answer: 'fridge' | 'counter' = 'fridge'): Question => ({ template: 'L1', key: `L1:${p}`, product_key: p, options: ['fridge', 'counter'], answer, note_key: null, from: 'common', source: fsis });
const common = { why_key: null, source: null };
const spot: TaskQuestion = {
  ...common,
  template: 'spot',
  key: 'spot:milk_door',
  task_id: 'milk_door',
  title_key: 'academy.task.spot.title',
  holo_key: 'academy.task.spot.holo',
  why_key: 'academy.task.spot.why',
  source: { key: 'academy.source.illinois', ref: 'https://extension.illinois.edu/x' },
  image: 'spot_fridge_milk_door',
  areas: [
    { id: 'jar', label_key: 'academy.task.spot.area_jar', box: [0.34, 0.25, 0.44, 0.39] },
    { id: 'milk', label_key: 'academy.task.spot.area_milk', box: [0.87, 0.52, 0.97, 0.93] },
  ],
  answer: 'milk',
  answer_key: 'academy.task.spot.answer',
  right_key: 'academy.task.spot.holo_right',
};
const match: TaskQuestion = {
  ...common,
  template: 'match',
  key: 'match:fridge_places',
  task_id: 'fridge_places',
  title_key: 'academy.task.match.title',
  holo_key: 'academy.task.match.holo',
  items: ['raw_fish', 'frozen_peas'],
  places: ['freezer', 'bottom_shelf'],
  answer: ['bottom_shelf', 'freezer'],
};
const build: TaskQuestion = { ...common, template: 'build', key: 'build:balanced_plate', task_id: 'balanced_plate', title_key: 'academy.task.build.title', holo_key: 'academy.task.build.holo', fixed: [{ id: 'vegetables', share: 0.5 }, { id: 'grains', share: 0.25 }], options: ['more_rice', 'salmon'], answer: 'salmon', cover: 'cover_balanced_plate' };
const photo: TaskQuestion = {
  ...common,
  template: 'photo',
  key: 'photo:onions_golden',
  task_id: 'onions_golden',
  title_key: 'academy.task.photo.title',
  holo_key: 'academy.task.photo.holo',
  options: [
    { id: 'dark', image: 'pq_onions_3_dark', label_key: 'academy.task.photo.dark' },
    { id: 'golden', image: 'pq_onions_2_golden', label_key: 'academy.task.photo.golden' },
    { id: 'pale', image: 'pq_onions_1_pale', label_key: 'academy.task.photo.pale' },
  ],
  answer: 'golden',
};
const mission: TaskQuestion = { ...common, template: 'mission', key: 'mission:milk_inside', task_id: 'milk_inside', title_key: 'academy.task.mission.title', holo_key: 'academy.task.mission.holo', answer: 'done', right_key: 'academy.task.mission.holo_right' };

function seed(nodeId: string, questions: Question[], v2: boolean) {
  const date = '2026-11-09';
  mockParams = { nodeId, date };
  mockFlags = { academy_v1: true };
  useAcademyStore.setState({
    owner: 'u1',
    access: { academy: true, gift: false, ...(v2 ? { v2: true } : {}) } as never,
    lessons: { [`${nodeId}|${date}`]: { lesson: { node_id: nodeId, date, questions }, names: { milk: 'Milk', tomato: 'Tomatoes', egg: 'Eggs', rice: 'Rice' } } },
  });
}

let tree: TestRenderer.ReactTestRenderer;
const render = async () => {
  await act(async () => {
    tree = TestRenderer.create(<AcademyLessonScreen />);
  });
};
const all = (id: string) => tree.root.findAll((n) => n.props.testID === id);
const byId = (id: string) => all(id).find((n) => n.props.onPress || n.props.accessibilityLabel !== undefined || n.props.children !== undefined)!;
const has = (id: string) => all(id).length > 0;
const texts = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
const press = async (id: string) => {
  await act(async () => {
    await byId(id).props.onPress();
  });
};
const pose = () => [...new Set(tree.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('academy-pose-')).map((n) => n.props.testID as string))];
const title = () => byId('academy-lesson-title').props.children;

beforeEach(() => {
  jest.clearAllMocks();
  mockShot.granted = true;
  useAcademyStore.getState().reset();
});

describe('flag off', () => {
  it('leaves cached tasks out and shows Holo as before, with no pose', async () => {
    seed('u1.d2.sort', [L1('milk'), spot, match], false);
    await render();
    expect(title()).toBe('academy.sort.title');
    expect(byId('academy-lesson-count').props.children).toBe('academy.lesson.count{"n":1,"total":1}');
    expect(has('academy-holo-line')).toBe(true);
    expect(has('academy-holo-coach')).toBe(false);
    await press('academy-sort-fridge');
    await press('button-academy.answer.next');
    await act(async () => {});
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyDone', expect.objectContaining({ xp: 12, correct: 1, total: 1 }));
    expect(apiClient.get).not.toHaveBeenCalledWith(expect.stringContaining('/certificates'), expect.anything(), expect.anything());
  });
});

describe('poses (every lesson day)', () => {
  it('thinking, happy, proud at 3 in a row, surprised on the miss after it, encouraging after that', async () => {
    seed('u1.d2.sort', [L1('milk'), L1('egg'), L1('rice'), L1('tomato', 'counter'), L1('a', 'counter')], true);
    await render();
    expect(pose()).toEqual(['academy-pose-holo-thinking']);
    await press('academy-sort-fridge');
    expect(pose()).toEqual(['academy-pose-holo-happy']);
    await press('button-academy.answer.next');
    await press('academy-sort-fridge');
    expect(pose()).toEqual(['academy-pose-holo-happy']);
    await press('button-academy.answer.next');
    await press('academy-sort-fridge');
    expect(pose()).toEqual(['academy-pose-holo-proud']);
    await press('button-academy.answer.next');
    await press('academy-sort-fridge');
    expect(pose()).toEqual(['academy-pose-holo-surprised']);
    await press('button-academy.answer.got_it');
    await press('academy-sort-fridge');
    expect(pose()).toEqual(['academy-pose-holo-encouraging']);
  });

  it('waits on a mission', async () => {
    seed('u1.d6.shelf', [mission], true);
    await render();
    expect(pose()).toEqual(['academy-pose-holo-waiting']);
  });

  it('from day 7 Holo is posed too, plain while outfit poses are off', async () => {
    seed('u2.d8.oil', [photo], true);
    await render();
    expect(has('academy-holo-coach')).toBe(true);
    expect(pose()).toEqual(['academy-pose-holo-thinking']);
    expect(title()).toBe('academy.task.photo.title');
  });
});

describe('spot it', () => {
  it('a miss gets one more look in place, then a right tap pays nothing', async () => {
    seed('u1.d2.sort', [spot], true);
    await render();
    await press('academy-spot-jar');
    expect(has('academy-feedback')).toBe(false);
    expect(texts()).toContain('academy.task.spot.miss');
    expect(pose()).toEqual(['academy-pose-holo-encouraging']);
    await press('academy-spot-milk');
    expect(texts()).toEqual(expect.arrayContaining(['academy.task.spot.why', 'academy.source.illinois', 'academy.task.spot.holo_right']));
    expect(has('academy-answer-xp')).toBe(false);
    expect(has('academy-spot-ring')).toBe(true);
    await press('button-academy.answer.next');
    await act(async () => {});
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyDone', expect.objectContaining({ xp: 10, total: 0 }));
  });

  it('two misses show where it was, and it does not come back at the end', async () => {
    seed('u1.d2.sort', [spot], true);
    await render();
    await press('academy-spot-background');
    await press('academy-spot-jar');
    expect(texts()).toContain('academy.answer.wrong{"answer":"academy.task.spot.answer"}');
    expect(has('academy-feedback-sub')).toBe(false);
    expect(has('academy-spot-ring')).toBe(true);
    const sent = useAcademyStore.getState().outbox.map((e) => (e.body as { choice: string; first_try: boolean }));
    expect(sent.map((b) => [b.choice, b.first_try])).toEqual([['none', true], ['jar', false]]);
  });
});

describe('match', () => {
  it('pairs by tap, checks once every row is paired, and marks it right', async () => {
    seed('u1.d2.sort', [match], true);
    await render();
    expect(byId('button-academy.lesson.check').props.disabled).toBe(true);
    await press('academy-match-item-raw_fish');
    await press('academy-match-place-1');
    await press('academy-match-item-frozen_peas');
    await press('academy-match-place-1');
    expect(byId('button-academy.lesson.check').props.disabled).toBe(false);
    await press('button-academy.lesson.check');
    expect(texts()).toContain('academy.answer.right_1');
    expect((useAcademyStore.getState().outbox[0].body as { choice: string[] }).choice).toEqual(['bottom_shelf', 'freezer']);
  });

  it('a wrong pairing shows where each one lives and comes back at the end', async () => {
    seed('u1.d2.sort', [match], true);
    await render();
    await press('academy-match-item-raw_fish');
    await press('academy-match-place-0');
    await press('academy-match-item-frozen_peas');
    await press('academy-match-place-1');
    await press('button-academy.lesson.check');
    expect(texts()).toEqual(expect.arrayContaining(['academy.task.match.wrong', 'academy.answer.again_at_end', 'academy.task.match.bottom_shelf', 'academy.task.match.freezer']));
    await press('button-academy.answer.got_it');
    expect(texts()).toContain('academy.lesson.retry_hint');
  });
});

describe('build', () => {
  it('fills the last quarter, then shows the plate; the wrong choice names the right one', async () => {
    seed('u1.d4.list', [build], true);
    await render();
    await press('academy-build-more_rice');
    await press('button-academy.lesson.check');
    expect(texts()).toContain('academy.answer.wrong{"answer":"academy.task.build.salmon"}');
    expect(has('academy-build-cover')).toBe(true);
    await press('button-academy.answer.got_it');
    await press('academy-build-salmon');
    await press('button-academy.lesson.check');
    expect(texts()).toContain('academy.answer.right_2');
  });

  it('names the empty half when half the plate is missing, and new foods take their group’s board colour', async () => {
    const veg: TaskQuestion = { ...build, key: 'build:veg_plate', task_id: 'veg_plate', fixed: [{ id: 'grains', share: 0.25 }, { id: 'protein', share: 0.25 }], options: ['vegetables', 'potatoes'], answer: 'vegetables', cover: 'cover_balanced_plate' };
    seed('u3.d17.plate', [veg], true);
    await render();
    const plate = () => tree.root.findAll((n) => n.props.testID === 'academy-build-plate' && typeof n.props.accessibilityLabel === 'string')[0].props.accessibilityLabel;
    expect(plate()).toBe('academy.task.build.grains, academy.task.build.protein, academy.task.build.empty_half');
    const fills = () => tree.root.findAll((n) => typeof n.props.d === 'string' && typeof n.props.fill === 'string').map((n) => n.props.fill as string);
    expect(fills().slice(0, 2)).toEqual(['#A6813A', '#D9826A']);
    await press('academy-build-potatoes');
    expect(fills()[2]).toBe('#A6813A');
    expect(plate()).toBe('academy.task.build.grains, academy.task.build.protein, academy.task.build.potatoes');
    await act(async () => tree.unmount());
    seed('u1.d4.list', [build], true);
    await render();
    expect(plate()).toBe('academy.task.build.vegetables, academy.task.build.grains, academy.task.build.empty');
  });
});

describe('photo', () => {
  it('a wrong pick names the golden onions and comes back once', async () => {
    seed('u2.d8.oil', [photo], true);
    await render();
    await press('academy-photo-pale');
    expect(texts()).toEqual(expect.arrayContaining(['academy.answer.wrong{"answer":"academy.task.photo.golden"}', 'academy.answer.again_at_end']));
    expect(byId('academy-photo-golden').props.accessibilityLabel).toBe('academy.task.photo.golden, academy.lesson.correct_answer');
    await press('button-academy.answer.got_it');
    await press('academy-photo-golden');
    expect(texts()).toContain('academy.answer.right_2');
  });
});

describe('mission', () => {
  it('done without a photo counts as right', async () => {
    seed('u1.d6.shelf', [mission], true);
    await render();
    await press('button-academy.task.mission.done_without');
    expect(texts()).toEqual(expect.arrayContaining(['academy.answer.right_1', 'academy.task.mission.holo_right']));
    expect((useAcademyStore.getState().outbox[0].body as { choice: string }).choice).toBe('done_no_photo');
  });

  it('a photo is shown only here: never sent, and deleted once done', async () => {
    seed('u1.d6.shelf', [mission], true);
    await render();
    await press('button-academy.task.mission.open_camera');
    expect(has('academy-mission-photo')).toBe(true);
    await press('button-academy.task.mission.done');
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(mockShot.uri, { idempotent: true });
    const body = JSON.stringify(useAcademyStore.getState().outbox);
    expect(body).not.toContain('shelf.jpg');
    expect((useAcademyStore.getState().outbox[0].body as { choice: string }).choice).toBe('done');
    expect(apiClient.post).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ uri: expect.anything() }), expect.anything(), expect.anything(), expect.anything());
  });

  it('with no camera access, Done without a photo is still there', async () => {
    mockShot.granted = false;
    seed('u1.d6.shelf', [mission], true);
    await render();
    await press('button-academy.task.mission.open_camera');
    expect(texts()).toContain('academy.task.mission.no_camera');
    expect(has('button-academy.task.mission.open_camera')).toBe(false);
    expect(has('button-academy.task.mission.done_without')).toBe(true);
  });
});

describe('XP with the flag on', () => {
  it('a lesson with tasks pays what the same lesson pays without them', async () => {
    seed('u1.d2.sort', [L1('milk'), spot, L1('egg'), match], true);
    await render();
    await press('academy-sort-fridge');
    await press('button-academy.answer.next');
    await press('academy-spot-milk');
    await press('button-academy.answer.next');
    await press('academy-sort-fridge');
    expect(has('academy-answer-xp')).toBe(true);
    await press('button-academy.answer.next');
    await press('academy-match-item-raw_fish');
    await press('academy-match-place-1');
    await press('academy-match-item-frozen_peas');
    await press('academy-match-place-1');
    await press('button-academy.lesson.check');
    expect(has('academy-answer-xp')).toBe(false);
    await press('button-academy.answer.next');
    await act(async () => {});
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyDone', expect.objectContaining({ xp: 14, correct: 2, total: 2, bestRun: 2 }));
  });
});
