/**
 * Academy V3 screens (STEP 2): the track picker and the level map show the
 * server's counts only; a lesson is marked on the phone, ends on the bridge
 * and completes once with its Idempotency-Key (never in preview); the level
 * exam is graded by the server and lands on the result with its subject and
 * level; Legram teaches nutrition and sport. STEP 3: today's lessons left,
 * tomorrow once the plan's lessons are done, the Standard film before lesson
 * 2 or 3 (recorded once, with its key), the lesson's own film on the intro,
 * and the Premium Lab lesson locked without Premium.
 */

import React from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), popTo: jest.fn() };
let mockParams: Record<string, unknown> = {};
jest.mock('@/components/academy/LessonReward', () => {
  const { View, Text, TouchableOpacity } = require('react-native');
  return {
    LessonReward: (p: any) => (
      <View testID={p.testID}>
        <Text>{p.title}</Text>
        {p.xp ? <Text testID={p.xpTestID}>{p.xpText ?? String(p.xp)}</Text> : null}
        {p.extra}
        <TouchableOpacity testID={p.ctaTestID ?? `button-${p.cta}`} onPress={p.onCta}><Text>{p.cta}</Text></TouchableOpacity>
        {p.secondary ? <TouchableOpacity testID={`button-${p.secondary.label}`} onPress={p.secondary.onPress}><Text>{p.secondary.label}</Text></TouchableOpacity> : null}
      </View>
    ),
  };
});
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  useIsFocused: () => true,
  createNavigationContainerRef: () => ({ isReady: () => false, dispatch: jest.fn(), addListener: jest.fn() }),
  StackActions: { push: jest.fn(), popTo: jest.fn() },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: object) => (o ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333', background: '#000', luxuryBlack: '#000' } }),
}));
jest.mock('expo-image', () => ({ Image: (p: { testID?: string }) => require('react').createElement('Image', p) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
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
jest.mock('@/components/academy/lesson/TaskQuestions', () => ({ Clip: () => null, loadVideo: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('@/academy/outbox', () => ({ newKey: (p: string) => `${p}-key` }));
jest.mock('@/academy/useAnnounce', () => ({ useAnnounce: () => undefined }));
jest.mock('@/academy/v3/media', () => ({ v3CoverUrl: (c: string) => `https://cdn/${c}`, v3MediaUrl: (p: string) => `https://cdn/${p}` }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => true }));
jest.mock('@/coach/useCoachStore', () => ({ useCoachStore: { getState: () => ({ today: null }) } }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('@sentry/react-native', () => ({ addBreadcrumb: jest.fn() }));
let mockTester = false;
jest.mock('@/academy/gate', () => ({ isAcademyTester: () => mockTester, academyAllowed: () => true, appTesterIds: () => [] }));
jest.mock('@/academy/v3/api', () => ({
  fetchTracks: jest.fn(),
  fetchLevel: jest.fn(),
  fetchV3Lesson: jest.fn(),
  postV3Complete: jest.fn(),
  postV3Film: jest.fn(),
  fetchV3Exam: jest.fn(),
  postV3ExamAnswer: jest.fn(),
  postV3ExamComplete: jest.fn(),
}));

import * as api from '@/academy/v3/api';
import { gradeV3, ready } from '@/academy/v3/grade';
import { parseDevLink } from '@/navigation/devLinks';
import type { V3Guide, V3LessonPayload, V3LevelView, V3PlayQuestion, V3Tracks } from '@/academy/v3/types';
import { SwipeCard } from '@/components/academy/lesson/V3Guided';
import { AcademyTracksScreen } from '../AcademyTracksScreen';
import { AcademyLevelScreen } from '../AcademyLevelScreen';
import { AcademyV3LessonScreen } from '../AcademyV3LessonScreen';

const m = api as jest.Mocked<typeof api>;
let tree: ReactTestRenderer;
const flush = () => act(async () => {
  await new Promise((r) => setTimeout(r, 0));
});
async function render(el: React.ReactElement, params: Record<string, unknown> = {}) {
  mockParams = params;
  await act(async () => {
    tree = TestRenderer.create(el);
  });
  await flush();
}
const byId = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string')[0] ?? tree.root.findAll((n) => n.props.testID === id)[0];
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const texts = () => tree.root.findAll((n) => typeof n.type === 'string' && n.type === 'Text').map((n) => [n.props.children].flat().join(''));
const host = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.type === 'string')[0];
/** The node itself, or the first control inside it (the bridge buttons sit in a View). */
const press = async (id: string) => {
  const node = byId(id);
  const target = node.props.onPress ? node : node.findAll((n) => typeof n.props.onPress === 'function')[0];
  await act(async () => {
    target.props.onPress();
  });
  await flush();
};

const level = (n: number, name: string, open: boolean, done = 0, certificate = null) => ({ level: n, name, total: 50, done, shipped: n === 1 ? 1 : 0, open, certificate });
const TRACKS: V3Tracks = {
  days_completed: 21,
  today: { plan: 'premium', limit: null, done: 0, left: null, blocked: false, film: null },
  tracks: [
    { track: 'fridge', name: 'Fridge and home', teacher: 'holo', total: 200, done: 3, level: 1, levels: [level(1, 'easy', true, 3), level(2, 'middle', false), level(3, 'hard', false), level(4, 'pro', false)] },
    { track: 'nutrition', name: 'Nutrition', teacher: 'legram', total: 200, done: 0, level: 1, levels: [level(1, 'easy', true), level(2, 'middle', false), level(3, 'hard', false), level(4, 'pro', false)] },
  ] as V3Tracks['tracks'],
};

const LEVEL: V3LevelView = {
  track: 'fridge',
  name: 'Fridge and home',
  teacher: 'holo',
  level: 1,
  level_name: 'easy',
  total: 50,
  done: 1,
  today: { plan: 'premium', limit: null, done: 0, left: null, blocked: false, film: null },
  units: [
    {
      unit: 1,
      units: 10,
      title: 'The cold zone',
      total: 5,
      done: 1,
      lessons: [
        { id: 'fh1-1-1', n: 1, title: 'Set the cold.', cover: 'cover_fh1-1-1.jpg', film: false, premium: false, questions: 5, bridge_route: 'home.inventory.add', state: 'done' },
        { id: 'fh1-1-2', n: 2, title: 'Find the shelf.', cover: 'cover_fh1-1-2.jpg', film: true, premium: false, questions: 5, bridge_route: 'home.inventory', state: 'open' },
        { id: 'fh1-1-3', n: 3, title: 'Doors are warm.', cover: 'cover_fh1-1-3.jpg', film: false, premium: false, questions: 5, bridge_route: 'home.inventory', state: 'locked' },
      ],
      lab: null,
    },
    { unit: 2, units: 10, title: 'Shelves and doors', total: 5, done: 0, lessons: [], lab: null },
  ],
  exam: { node_id: 'v3:fridge:easy:exam', questions: 10, pass: 8, required: 50, open: false, ready: false, passed: false, tried_today: false, last: null },
  certificate: null,
};

const CHOICE: V3PlayQuestion = { key: 'fh1-1-1:0', type: 'choice', q: 'How cold?', options: ['4 °C', '8 °C'], answer: 0, why: '4 °C keeps food safe.', source: { title: 'FoodSafety.gov', url: 'https://www.foodsafety.gov' } };
const TF: V3PlayQuestion = { key: 'fh1-1-1:1', type: 'truefalse', q: 'Thermometer?', answer: true, why: 'It reads the truth.', source: { title: 'FDA', url: null } };
const ORDER: V3PlayQuestion = { key: 'fh1-1-1:2', type: 'order', q: 'Order.', items: [{ id: 1, text: 'b' }, { id: 0, text: 'a' }], why: 'w', source: { title: 'FDA', url: null } };
const MATCH: V3PlayQuestion = { key: 'fh1-1-1:3', type: 'match', q: 'Match.', left: ['Fish', 'Herbs'], right: [{ id: 1, text: 'Door' }, { id: 0, text: 'Bottom' }], answer: ['Bottom', 'Door'], why: 'w', source: { title: 'FDA', url: null } };

const lessonPayload = (over: Partial<V3LessonPayload['lesson']> = {}): V3LessonPayload => ({
  lesson: {
    id: 'fh1-1-1',
    track: 'fridge',
    track_name: 'Fridge and home',
    teacher: 'holo',
    level: 1,
    level_name: 'easy',
    unit: 1,
    n: 1,
    premium: false,
    title: 'Set the cold.',
    media: { cover: 'cover_fh1-1-1.jpg' },
    done: false,
    recall: null,
    questions: [CHOICE, { type: 'bridge', key: 'fh1-1-1:4', route: 'home.inventory.add', action: 'Add one item.', recall_next: 'You added it.', next_lesson_id: 'fh1-1-2' }],
    next: { id: 'fh1-1-2', title: 'Find the shelf.', cover: 'cover_fh1-1-2.jpg' },
    level_end: false,
    ...over,
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockTester = false;
  m.fetchTracks.mockResolvedValue({ ok: true, data: TRACKS });
  m.fetchLevel.mockResolvedValue({ ok: true, data: LEVEL });
  m.fetchV3Lesson.mockResolvedValue({ ok: true, data: lessonPayload() });
  m.postV3Complete.mockResolvedValue({ ok: true, data: { lesson_id: 'fh1-1-1', xp: 10, already: false, next_lesson_id: 'fh1-1-2', level_end: false, exam_open: false } });
});

describe('grading on the phone', () => {
  it('uses the server encoding for every type', () => {
    expect(gradeV3(CHOICE, '0')).toBe(true);
    expect(gradeV3(CHOICE, '1')).toBe(false);
    expect(gradeV3(TF, 'true')).toBe(true);
    expect(gradeV3(TF, 'false')).toBe(false);
    expect(gradeV3(ORDER, ['0', '1'])).toBe(true);
    expect(gradeV3(ORDER, ['1', '0'])).toBe(false);
    expect(gradeV3(MATCH, ['0', '1'])).toBe(true);
    expect(gradeV3(MATCH, ['1', '0'])).toBe(false);
  });

  it('cannot grade an exam question (no answer on the phone), and a match is ready only when every row is paired', () => {
    expect(gradeV3({ ...CHOICE, answer: undefined }, '0')).toBeNull();
    expect(ready(MATCH, null)).toBe(false);
    expect(ready(MATCH, ['0'])).toBe(false);
    expect(ready(MATCH, ['0', '1'])).toBe(true);
    expect(ready(ORDER, ['1', '0'])).toBe(true);
  });
});

describe('dev links (development builds only)', () => {
  it('reads the screen and its JSON params, and ignores anything else', () => {
    expect(parseDevLink('exp://127.0.0.1:8081/--/dev/AcademyTracks?p=%7B%22preview%22%3Atrue%7D')).toEqual({ screen: 'AcademyTracks', params: { preview: true } });
    expect(parseDevLink('exp://127.0.0.1:8081/--/dev/AcademyWall')).toEqual({ screen: 'AcademyWall', params: undefined });
    expect(parseDevLink('holo-fridge://recipe/1')).toBeNull();
    expect(parseDevLink('exp://x/--/dev/A?p=%7Bbad')).toBeNull();
  });
});

describe('track picker', () => {
  it('shows each track with its teacher, level and the server counts, and opens the current level', async () => {
    await render(<AcademyTracksScreen />);
    expect(m.fetchTracks).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 'en');
    expect(texts()).toEqual(expect.arrayContaining(['academy.v3.tracks.title', 'Fridge and home', 'academy.v3.tracks.progress{"done":3,"total":200}']));
    expect(has('academy-v3-teacher-legram')).toBe(true);
    expect(has('academy-v3-track-fridge-easy-open')).toBe(true);
    expect(has('academy-v3-track-fridge-pro-locked')).toBe(true);
    await press('academy-v3-track-fridge');
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyLevel', { track: 'fridge', level: 'easy', preview: false });
  });

  it('an Academy tester opens any open level from its chip; for everyone else the chips are not buttons', async () => {
    const open = { ...TRACKS, tracks: [{ ...TRACKS.tracks[0], levels: [level(1, 'easy', true, 3), level(2, 'middle', true), level(3, 'hard', false), level(4, 'pro', false)] }] } as V3Tracks;
    m.fetchTracks.mockResolvedValue({ ok: true, data: open });
    await render(<AcademyTracksScreen />);
    expect(byId('academy-v3-track-fridge-middle-open').props.onPress).toBeUndefined();
    mockTester = true;
    await render(<AcademyTracksScreen />);
    expect(byId('academy-v3-track-fridge-hard-locked').props.onPress).toBeUndefined();
    await press('academy-v3-track-fridge-middle-open');
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyLevel', { track: 'fridge', level: 'middle', preview: false });
  });

  it('says it did not load, with no numbers, and retries', async () => {
    m.fetchTracks.mockResolvedValueOnce({ ok: false, reason: 'disabled', code: 'FEATURE_DISABLED' });
    await render(<AcademyTracksScreen />);
    expect(has('academy-v3-load-failed')).toBe(true);
    expect(texts().some((s) => s.includes('progress'))).toBe(false);
    await press('button-academy.v3.retry');
    expect(m.fetchTracks).toHaveBeenCalledTimes(2);
  });
});

describe('level map', () => {
  it('shows units with their lessons, the lessons still coming, and opens only an open lesson', async () => {
    await render(<AcademyLevelScreen />, { track: 'fridge', level: 'easy' });
    expect(m.fetchLevel).toHaveBeenCalledWith('fridge', 'easy', expect.any(String), 'en', undefined);
    expect(has('academy-v3-today-left')).toBe(false);
    expect(has('academy-v3-lesson-fh1-1-1-done')).toBe(true);
    expect(has('academy-v3-lesson-fh1-1-3-locked')).toBe(true);
    expect(byId('academy-v3-lesson-fh1-1-3-locked').props.disabled).toBe(true);
    expect(texts()).toEqual(expect.arrayContaining(['academy.v3.map.coming{"n":2}', 'academy.v3.map.coming{"n":5}', 'academy.v3.map.film']));
    await press('academy-v3-lesson-fh1-1-2-open');
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyV3Lesson', { lessonId: 'fh1-1-2', preview: false });
  });

  it('the exam: locked until all lessons, not ready while pilots, tried today, then Start', async () => {
    await render(<AcademyLevelScreen />, { track: 'fridge', level: 'easy' });
    expect(texts()).toContain('academy.v3.exam.locked{"total":50}');
    expect(has('academy-v3-exam-start')).toBe(false);

    m.fetchLevel.mockResolvedValue({ ok: true, data: { ...LEVEL, exam: { ...LEVEL.exam, open: true } } });
    await render(<AcademyLevelScreen />, { track: 'fridge', level: 'easy' });
    expect(texts()).toContain('academy.v3.exam.not_ready');

    m.fetchLevel.mockResolvedValue({ ok: true, data: { ...LEVEL, exam: { ...LEVEL.exam, open: true, ready: true, tried_today: true, last: { local_date: 'd', correct: 6, total: 10, passed: false } } } });
    await render(<AcademyLevelScreen />, { track: 'fridge', level: 'easy' });
    expect(texts()).toEqual(expect.arrayContaining(['academy.v3.exam.tried', 'academy.v3.exam.last{"correct":6,"total":10}']));

    m.fetchLevel.mockResolvedValue({ ok: true, data: { ...LEVEL, exam: { ...LEVEL.exam, open: true, ready: true } } });
    await render(<AcademyLevelScreen />, { track: 'fridge', level: 'easy' });
    await press('button-academy.v3.exam.start');
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyV3Lesson', { exam: { track: 'fridge', level: 'easy' }, preview: false });
  });
});

describe('lessons a day and the Premium Lab', () => {
  const FREE = { plan: 'free' as const, limit: 1, done: 0, left: 1, blocked: false, film: null };
  const LAB_UNIT = { unit: 7, units: 10, title: 'Lab', total: 5, done: 0, lessons: [], lab: { id: 'fh1-7-4', n: 4, shipped: false, state: 'premium' as const } };

  it('the map says the lessons left today, or tomorrow, and shows the Lab lesson locked without Premium', async () => {
    m.fetchLevel.mockResolvedValue({ ok: true, data: { ...LEVEL, today: FREE, units: [...LEVEL.units, LAB_UNIT] } });
    await render(<AcademyLevelScreen />, { track: 'fridge', level: 'easy', preview: true, previewPlan: 'free' });
    expect(m.fetchLevel).toHaveBeenCalledWith('fridge', 'easy', expect.any(String), 'en', 'free');
    expect(texts()).toEqual(expect.arrayContaining(['academy.v3.today.left{"count":1}', 'academy.v3.map.lab_title{"n":4}', 'academy.v3.map.lab_locked', 'academy.v3.map.coming{"n":4}']));
    expect(has('academy-v3-lab-fh1-7-4-premium')).toBe(true);

    m.fetchLevel.mockResolvedValue({ ok: true, data: { ...LEVEL, today: { ...FREE, done: 1, left: 0, blocked: true } } });
    await render(<AcademyLevelScreen />, { track: 'fridge', level: 'easy' });
    expect(texts()).toContain('academy.v3.today.tomorrow');
  });

  it('a shipped Lab lesson without Premium cannot be opened', async () => {
    const lab = { id: 'fh1-7-4', n: 4, title: 'Scan it.', cover: 'cover_fh1-7-4.jpg', film: false, premium: true, questions: 5, bridge_route: 'scan' as const, state: 'premium' as const };
    m.fetchLevel.mockResolvedValue({ ok: true, data: { ...LEVEL, units: [{ ...LAB_UNIT, lessons: [lab], lab: { ...LAB_UNIT.lab, shipped: true } }] } });
    await render(<AcademyLevelScreen />, { track: 'fridge', level: 'easy' });
    expect(byId('academy-v3-lesson-fh1-7-4-premium').props.disabled).toBe(true);
    expect(texts()).toContain('academy.v3.map.premium');
    expect(has('academy-v3-lab-fh1-7-4-premium')).toBe(false);
  });

  it('past the day\'s lessons the lesson says tomorrow and goes back to the map', async () => {
    m.fetchV3Lesson.mockResolvedValue({ ok: false, reason: 'locked', code: 'DAILY_LIMIT' });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-2' });
    expect(has('academy-v3-limit')).toBe(true);
    expect(texts()).toContain('academy.v3.today.tomorrow');
    await press('button-academy.v3.lesson.back_map');
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it('Standard: the film first, the lesson after it, recorded once with its key', async () => {
    m.fetchV3Lesson.mockResolvedValueOnce({ ok: false, reason: 'locked', code: 'FILM_REQUIRED' });
    m.fetchTracks.mockResolvedValue({ ok: true, data: { ...TRACKS, today: { plan: 'standard', limit: 3, done: 1, left: 2, blocked: false, film: { slot: 1, video: null, poster: 'academy-media/films/poster.jpg', seconds: 0 } } } });
    m.postV3Film.mockResolvedValue({ ok: true, data: { slot: 1, already: false, today: { plan: 'standard', limit: 3, done: 1, left: 2, blocked: false, film: null } } });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-2' });
    expect(has('academy-v3-film-gate')).toBe(true);
    expect(has('academy-v3-film-poster')).toBe(true);
    await press('button-academy.v3.today.film_open');
    expect(m.postV3Film).toHaveBeenCalledWith({ date: expect.any(String), slot: 1 }, 'academy-v3-key');
    expect(m.fetchV3Lesson).toHaveBeenCalledTimes(2);
    expect(has('academy-v3-intro')).toBe(true);
  });

  it('the film keeps the lesson closed for its seconds', async () => {
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-2', preview: true, previewGate: 'film' });
    expect(texts()).toContain('academy.v3.today.film_wait{"n":20}');
    expect(byId('button-academy.v3.today.film_open').props.disabled).toBe(true);
    expect(m.fetchV3Lesson).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('a lesson with its own film plays it on the intro, over its poster', async () => {
    m.fetchV3Lesson.mockResolvedValue({ ok: true, data: lessonPayload({ media: { cover: 'cover_fh1-3-2.jpg', video: 'academy-media/lessons/video_fh1-3-2.mp4', poster: 'academy-media/lessons/video_fh1-3-2_poster.jpg' } }) });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-3-2' });
    expect(has('academy-v3-intro-film')).toBe(true);
    expect(host('academy-v3-film-poster').props.source).toEqual({ uri: 'https://cdn/academy-media/lessons/video_fh1-3-2_poster.jpg' });
    expect(has('academy-v3-cover')).toBe(false);
  });
});

describe('lesson', () => {
  const play = async (choice: string) => {
    await press('button-academy.v3.lesson.start');
    await press(`academy-v3-option-${choice}`);
    await press('button-academy.lesson.check');
  };
  afterEach(() => {
    act(() => tree.unmount());
    require('@/academy/v3/bridge').useBridgeGuide.setState({ guide: null, resume: null });
  });

  it('intro, a question marked with its why and source, the bridge, Done once, then the XP and the next lesson', async () => {
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-1' });
    expect(has('academy-v3-cover')).toBe(true);
    await play('0');
    expect(texts()).toEqual(expect.arrayContaining(['academy.lesson.right', '4 °C keeps food safe.', 'academy.v3.lesson.source{"title":"FoodSafety.gov"}']));
    await press('button-academy.lesson.continue');
    expect(has('academy-bridge')).toBe(true);
    await press('academy-bridge-done');
    expect(m.postV3Complete).toHaveBeenCalledTimes(1);
    expect(m.postV3Complete).toHaveBeenCalledWith({ lesson_id: 'fh1-1-1', date: expect.any(String) }, 'academy-v3-key');
    // 25 Nov 2026: the reward screen — the lesson's name with "done", the XP, the next lesson under it.
    expect(texts()).toEqual(expect.arrayContaining(['Set the cold. — academy.v3.lesson.done_word', '10', 'Find the shelf.']));
    await press('button-academy.v3.lesson.next');
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyV3Lesson', { lessonId: 'fh1-1-2', preview: false });
  });

  it('bridge, the action on its tab page, back: the same lesson on the bridge, done, not from the start', async () => {
    const { useBridgeGuide } = require('@/academy/v3/bridge');
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-1', preview: true });
    await play('0');
    await press('button-academy.lesson.continue');
    expect(texts()).toContain('academy.v3.bridge.holo');
    await press('academy-bridge-open');
    expect(mockNav.navigate).toHaveBeenCalledWith('AddItem');
    act(() => useBridgeGuide.getState().markDone());
    // The tab page replaced the lesson: it opens again from the store.
    await act(async () => tree.unmount());
    let back: unknown;
    act(() => {
      back = useBridgeGuide.getState().backToLesson();
    });
    expect(back).toEqual({ lessonId: 'fh1-1-1', preview: true });
    await render(<AcademyV3LessonScreen />, back as Record<string, unknown>);
    expect(has('button-academy.v3.lesson.start')).toBe(false);
    expect(has('academy-bridge')).toBe(true);
    expect(has('academy-bridge-action-done')).toBe(true);
    expect(has('academy-bridge-open')).toBe(false);
    expect(texts()).toContain('academy.v3.bridge.done_line');
    expect(texts()).not.toContain('academy.v3.bridge.holo');
    expect(useBridgeGuide.getState().resume).toBeNull();
    await press('academy-bridge-done');
    expect(has('academy-v3-done')).toBe(true);
  });

  it('back to a lesson still on the stack: the bridge is marked done there', async () => {
    const { useBridgeGuide } = require('@/academy/v3/bridge');
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-1' });
    await play('0');
    await press('button-academy.lesson.continue');
    await press('academy-bridge-open');
    expect(has('academy-bridge-action-done')).toBe(false);
    act(() => useBridgeGuide.getState().markDone());
    act(() => void useBridgeGuide.getState().backToLesson());
    await flush();
    expect(has('academy-bridge-action-done')).toBe(true);
    expect(has('academy-bridge-open')).toBe(false);
  });

  it('a wrong answer shows the right one; a repeat pays no XP and shows none', async () => {
    m.postV3Complete.mockResolvedValueOnce({ ok: true, data: { lesson_id: 'fh1-1-1', xp: 10, already: true, next_lesson_id: null } });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-1' });
    await play('1');
    expect(texts()).toContain('academy.lesson.wrong');
    expect(host('academy-v3-option-0').props.accessibilityLabel).toBe('4 °C, academy.lesson.correct_answer');
    await press('button-academy.lesson.continue');
    await press('academy-bridge-done');
    expect(has('academy-v3-done-xp')).toBe(false);
  });

  it('opens with the recall line in the teacher’s voice: Legram for nutrition', async () => {
    m.fetchV3Lesson.mockResolvedValueOnce({ ok: true, data: lessonPayload({ id: 'nu1-1-2', track: 'nutrition', teacher: 'legram', recall: 'You found a half-veg meal.' }) });
    await render(<AcademyV3LessonScreen />, { lessonId: 'nu1-1-2' });
    expect(texts()).toContain('You found a half-veg meal.');
    expect(byId('academy-teacher-legram').props.source).toBe(require('@/assets/holo/poses/legram_waiting.png'));
  });

  it('in preview it sends nothing and shows no XP', async () => {
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-1', preview: true });
    await play('0');
    await press('button-academy.lesson.continue');
    await press('academy-bridge-done');
    expect(m.postV3Complete).not.toHaveBeenCalled();
    expect(has('academy-v3-done')).toBe(true);
    expect(has('academy-v3-done-xp')).toBe(false);
  });

  it('a failed Done says so and keeps the bridge, the same key on retry', async () => {
    m.postV3Complete.mockResolvedValueOnce({ ok: false, reason: 'network' });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-1' });
    await play('0');
    await press('button-academy.lesson.continue');
    await press('academy-bridge-done');
    expect(has('academy-v3-send-failed')).toBe(true);
    await press('academy-bridge-done');
    expect(m.postV3Complete.mock.calls.map((c) => c[1])).toEqual(['academy-v3-key', 'academy-v3-key']);
    expect(has('academy-v3-done')).toBe(true);
  });

  const finishLast = async (examOpen: boolean) => {
    m.fetchV3Lesson.mockResolvedValueOnce({ ok: true, data: lessonPayload({ id: 'fh1-10-5', unit: 10, n: 5, next: null, level_end: true }) });
    m.postV3Complete.mockResolvedValueOnce({ ok: true, data: { lesson_id: 'fh1-10-5', xp: 10, already: false, next_lesson_id: 'fh2-1-1', level_end: true, exam_open: examOpen } });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-10-5' });
    await play('0');
    await press('button-academy.lesson.continue');
    await press('academy-bridge-done');
  };

  it('the level end says Level Easy complete., with no next lesson, and opens the level exam when it is open', async () => {
    await finishLast(true);
    expect(texts()).toContain('academy.v3.lesson.level_done{"level":"academy.v3.level.easy"}');
    expect(has('academy-v3-next')).toBe(false);
    await press('button-academy.v3.exam.start');
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyV3Lesson', { exam: { track: 'fridge', level: 'easy' }, preview: false });
  });

  it('the level end goes back to the map while the exam cannot be taken', async () => {
    await finishLast(false);
    expect(has('academy-v3-level-done')).toBe(true);
    expect(has('academy-v3-level-exam')).toBe(false);
    await press('button-academy.v3.lesson.back_map');
    expect(mockNav.goBack).toHaveBeenCalled();
  });
});

describe('guided lesson', () => {
  const GUIDE: V3Guide = {
    who: 'holo',
    intro: 'Two things first.',
    teach: [
      { kind: 'fact', text: 'Cold air sinks.', source: { title: 'FDA', url: null } },
      { kind: 'reveal', q: 'Where is it coldest?', a: 'At the back', source: { title: 'USDA', url: null } },
    ],
    mid_beat_after: 1,
    reactions: { correct: ['Exactly.', 'Precisely.'], wrong: ['Not quite.'], mid: ['Halfway. Nicely done.'], bridge: "I'll show you where." },
  };
  const BRIDGE = { type: 'bridge' as const, key: 'fh1-2-1:4', route: 'home.inventory.add' as const, action: 'Add one item.', recall_next: 'You added it.', next_lesson_id: null };
  const guided = (questions: V3LessonPayload['lesson']['questions'], guide: V3Guide = GUIDE) => m.fetchV3Lesson.mockResolvedValueOnce({ ok: true, data: lessonPayload({ id: 'fh1-2-1', questions, guide }) });
  const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
  let rand: jest.SpyInstance;
  beforeEach(() => {
    rand = jest.spyOn(Math, 'random').mockReturnValue(0);
  });
  afterEach(() => {
    rand.mockRestore();
    act(() => tree.unmount());
  });

  it('without a guide, Start goes straight to the first question', async () => {
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-1' });
    await press('button-academy.v3.lesson.start');
    expect(has('academy-v3-teach')).toBe(false);
    expect(has('academy-v3-question')).toBe(true);
  });

  it('teach cards after the intro: the teacher’s intro, a fact, a reveal shown on a tap in turquoise, each source under its card', async () => {
    guided([CHOICE, BRIDGE]);
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-2-1' });
    await press('button-academy.v3.lesson.start');
    expect(texts()).toEqual(expect.arrayContaining(['Two things first.', 'Cold air sinks.', 'academy.v3.lesson.source{"title":"FDA"}']));
    expect(host('academy-v3-teach-intro').findAll((n) => n.props.testID === 'academy-teacher-holo')[0].props.style).toEqual({ width: 72, height: 72 });
    await press('academy-v3-teach-card-0');
    await wait(500);
    expect(texts()).toEqual(expect.arrayContaining(['Where is it coldest?', 'academy.v3.lesson.source{"title":"USDA"}']));
    expect(has('academy-v3-teach-answer')).toBe(false);
    await press('academy-v3-teach-card-1');
    expect(host('academy-v3-teach-answer').props.children).toBe('At the back');
    expect(host('academy-v3-teach-answer').props.style).toEqual(expect.objectContaining({ color: '#A6F5E8' }));
    await press('academy-v3-teach-card-1');
    expect(has('academy-v3-teach')).toBe(false);
    expect(texts()).toContain('How cold?');
  });

  it('after an answer the teacher reacts for 1.2 s, then the why; the halfway line comes after question mid_beat_after', async () => {
    guided([CHOICE, { ...CHOICE, key: 'fh1-2-1:1', q: 'Second?' }, BRIDGE], { ...GUIDE, teach: [] });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-2-1' });
    await press('button-academy.v3.lesson.start');
    expect(has('academy-v3-mid')).toBe(false);
    await press('academy-v3-option-0');
    await press('button-academy.lesson.check');
    expect(texts()).toContain('Exactly.');
    expect(host('academy-v3-reaction').findAll((n) => n.props.testID === 'academy-holo-line').length).toBeGreaterThan(0);
    expect(texts()).not.toContain('4 °C keeps food safe.');
    expect(byId('button-academy.lesson.continue').props.disabled).toBe(true);
    await wait(1300);
    expect(texts()).not.toContain('Exactly.');
    expect(texts()).toEqual(expect.arrayContaining(['academy.lesson.right', '4 °C keeps food safe.']));
    await press('button-academy.lesson.continue');
    expect(texts()).toEqual(expect.arrayContaining(['Halfway. Nicely done.', 'Second?']));
    expect(host('academy-v3-mid').findAll((n) => n.props.testID === 'academy-teacher-holo')[0].props.style).toEqual({ width: 72, height: 72 });
    await press('academy-v3-option-1');
    await press('button-academy.lesson.check');
    expect(texts()).toContain('Not quite.');
  });

  it('true or false is a swipe card: right is true, answered at once; the two buttons stay and there is no Check', async () => {
    guided([TF, BRIDGE], { ...GUIDE, teach: [] });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-2-1' });
    await press('button-academy.v3.lesson.start');
    expect(has('academy-v3-swipe-card')).toBe(true);
    expect(has('academy-v3-tf-true')).toBe(true);
    expect(has('academy-v3-tf-false')).toBe(true);
    expect(has('button-academy.lesson.check')).toBe(false);
    await act(async () => tree.root.findByType(SwipeCard).props.onSwipe('true'));
    await flush();
    expect(texts()).toContain('Exactly.');
    expect(host('academy-v3-tf-true').props.accessibilityLabel).toBe('academy.v3.q.true, academy.lesson.chosen');
    expect(has('button-academy.lesson.continue')).toBe(true);
  });

  it('a tap on True or False answers at once, once', async () => {
    guided([TF, BRIDGE], { ...GUIDE, teach: [] });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-2-1' });
    await press('button-academy.v3.lesson.start');
    await press('academy-v3-tf-false');
    expect(texts()).toContain('Not quite.');
    expect(host('academy-v3-tf-false').props.accessibilityLabel).toBe('academy.v3.q.false, academy.lesson.chosen');
    expect(host('academy-v3-tf-true').props.accessibilityLabel).toBe('academy.v3.q.true, academy.lesson.correct_answer');
    expect(has('button-academy.lesson.check')).toBe(false);
  });

  it('without a guide, true or false keeps its Check', async () => {
    m.fetchV3Lesson.mockResolvedValueOnce({ ok: true, data: lessonPayload({ questions: [TF, BRIDGE] }) });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-1-1' });
    await press('button-academy.v3.lesson.start');
    await press('academy-v3-tf-true');
    expect(has('academy-v3-swipe')).toBe(false);
    expect(byId('button-academy.lesson.check').props.disabled).toBe(false);
  });

  it('a match with 3 groups or fewer sorts into bins, graded like the pairs', async () => {
    guided([MATCH, BRIDGE], { ...GUIDE, teach: [] });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-2-1' });
    await press('button-academy.v3.lesson.start');
    expect(has('academy-v3-bins')).toBe(true);
    expect(has('academy-v3-match-left-0')).toBe(false);
    const binOf = (name: string) => [0, 1].find((n) => host(`academy-v3-bin-${n}`).props.accessibilityLabel === name)!;
    const sort = async (item: number, name: string) => {
      await act(async () => host(`academy-v3-bin-item-${item}`).props.onAccessibilityAction({ nativeEvent: { actionName: `bin${binOf(name)}` } }));
      await flush();
    };
    await sort(0, 'Bottom');
    expect(byId('button-academy.lesson.check').props.disabled).toBe(true);
    await sort(1, 'Door');
    await press('button-academy.lesson.check');
    expect(texts()).toContain('Exactly.');
  });

  it('a match with more than 3 groups keeps the pairs', async () => {
    const big: V3PlayQuestion = { ...MATCH, left: ['a', 'b', 'c', 'd'], right: ['1', '2', '3', '4'].map((text, id) => ({ id, text })), answer: ['1', '2', '3', '4'] } as V3PlayQuestion;
    guided([big, BRIDGE], { ...GUIDE, teach: [] });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-2-1' });
    await press('button-academy.v3.lesson.start');
    expect(has('academy-v3-bins')).toBe(false);
    expect(has('academy-v3-match-left-0')).toBe(true);
  });

  it('the bridge says the guide’s line in the guide teacher’s voice', async () => {
    guided([BRIDGE], { ...GUIDE, who: 'legram', teach: [], reactions: { ...GUIDE.reactions, bridge: "Let's do it." } });
    await render(<AcademyV3LessonScreen />, { lessonId: 'fh1-2-1' });
    await press('button-academy.v3.lesson.start');
    expect(texts()).toContain("Let's do it.");
    expect(byId('academy-teacher-legram').props.source).toBe(require('@/assets/holo/poses/legram_waiting.png'));
  });
});

describe('level exam', () => {
  const Q = (i: number): V3PlayQuestion => ({ key: `v3x:fh1-1-${i}:0`, type: 'choice', q: `Q${i}`, options: ['a', 'b'] });

  it('sends each answer to the server, shows its answer back, then the result with the subject and level', async () => {
    m.fetchV3Exam.mockResolvedValue({ ok: true, data: { node_id: 'v3:fridge:easy:exam', track: 'fridge', level: 1, level_name: 'easy', name: 'Fridge and home', questions: [Q(1), Q(2)], pass: 8, total: 2 } });
    m.postV3ExamAnswer.mockResolvedValue({ ok: true, data: { correct: false, answer: '1', why: 'Because.', source: { title: 'FDA', url: null } } });
    m.postV3ExamComplete.mockResolvedValue({
      ok: true,
      data: { node_id: 'v3:fridge:easy:exam', xp: 30, correct: 8, total: 10, pass: 8, passed: true, already: false, subject: 'fridge', level: 'foundations', certificate: null, certificate_new: false },
    });
    await render(<AcademyV3LessonScreen />, { exam: { track: 'fridge', level: 'easy' } });
    expect(m.fetchV3Exam).toHaveBeenCalledWith('fridge', 'easy', expect.any(String), 'en');
    expect(texts()).toContain('ACADEMY.EXAM.EYEBROW{"SUBJECT":"ACADEMY.V3.TRACK.FRIDGE","LEVEL":"ACADEMY.V3.LEVEL.EASY"}');
    for (let i = 0; i < 2; i += 1) {
      await press('academy-v3-option-0');
      await press('button-academy.lesson.check');
      expect(texts()).toEqual(expect.arrayContaining(['academy.lesson.wrong', 'Because.']));
      await press('button-academy.lesson.continue');
    }
    expect(m.postV3ExamAnswer.mock.calls.map((c) => [c[0].question_key, c[0].choice, c[0].first_try])).toEqual([
      ['v3x:fh1-1-1:0', '0', true],
      ['v3x:fh1-1-2:0', '0', true],
    ]);
    expect(m.postV3ExamComplete).toHaveBeenCalledWith({ track: 'fridge', level: 'easy', date: expect.any(String) }, 'academy-v3-key');
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyExamResult', { nodeId: 'v3:fridge:easy:exam', xp: 30, correct: 8, total: 10, pass: 8, passed: true, subject: 'fridge', level: 'foundations' });
  });

  it('says it did not load when today’s try is used', async () => {
    m.fetchV3Exam.mockResolvedValue({ ok: false, reason: 'locked', code: 'EXAM_TRIED_TODAY' });
    await render(<AcademyV3LessonScreen />, { exam: { track: 'fridge', level: 'easy' } });
    expect(has('academy-v3-load-failed')).toBe(true);
  });
});
