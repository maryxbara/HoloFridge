/**
 * Every Academy route, entered the ways the app enters it and left by every
 * button it has, keeps one Main at the bottom of the stack.
 */

import fs from 'fs';
import path from 'path';
import { CommonActions, StackActions, StackRouter, type StackNavigationState, type ParamListBase } from '@react-navigation/routers';

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { info: jest.fn() } }));
const mockComplete = jest.fn(async () => undefined);
jest.mock('@/academy/useAcademyStore', () => ({ useAcademyStore: { getState: () => ({ complete: mockComplete }) } }));
jest.mock('@/academy/analytics', () => ({ trackAcademy: jest.fn() }));
const mockFlags: Record<string, boolean> = {};
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => mockFlags[k] !== false }));

import { openNode } from '@/academy/navigate';
import { PATH_NODES } from '@/academy/path';

const SRC = path.join(__dirname, '..', '..');
const ROUTES = [...fs.readFileSync(path.join(SRC, 'navigation', 'RootNavigator.tsx'), 'utf8').matchAll(/<Stack\.Screen\s+name="(\w+)"/g)].map((m) => m[1]);
const ACADEMY_ROUTES = ROUTES.filter((r) => r.startsWith('Academy'));

function stackNav(stack: string[]) {
  const router = StackRouter({ initialRouteName: stack[0] });
  const opts = { routeNames: ROUTES, routeParamList: {}, routeGetIdList: {} };
  let state = router.getInitialState(opts) as StackNavigationState<ParamListBase>;
  const dispatch = (action: Parameters<typeof router.getStateForAction>[1]) => {
    state = (router.getStateForAction(state, action, opts) as StackNavigationState<ParamListBase> | null) ?? state;
  };
  for (const name of stack.slice(1)) dispatch(CommonActions.navigate(name));
  return {
    navigate: (name: string, params?: object) => dispatch(CommonActions.navigate(name, params)),
    popTo: (name: string, params?: object) => dispatch(StackActions.popTo(name, params)),
    replace: (name: string, params?: object) => dispatch(StackActions.replace(name, params)),
    goBack: () => dispatch(CommonActions.goBack()),
    dispatch,
    mains: () => state.routes.filter((r) => r.name === 'Main').length,
    names: () => state.routes.map((r) => r.name),
  };
}
type Nav = ReturnType<typeof stackNav>;

type Exit = [label: string, run: (n: Nav) => void];
const back: Exit = ['back', (n) => n.goBack()];

/** Each screen: the stacks it is reached on, and every way off it its source has. */
const SCREENS: Record<string, { file: string; stacks: string[][]; exits: Exit[] }> = {
  AcademyPath: {
    file: 'AcademyPathScreen.tsx',
    stacks: [['Main', 'AcademyPath']],
    exits: [
      back,
      ['Skills', (n) => n.navigate('AcademySkills')],
      ['keep cooking (V3)', (n) => n.navigate('AcademyTracks')],
      ['the unit title opens its chapter', (n) => n.navigate('AcademyChapter', { unitId: 'u1' })],
      ['"Day x of 21" opens the ring', (n) => n.navigate('AcademyRing')],
    ],
  },
  AcademyChapter: {
    file: 'AcademyChapterScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyChapter']],
    exits: [back],
  },
  AcademyRing: {
    file: 'AcademyRingScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyRing']],
    exits: [back, ['the wall', (n) => n.navigate('AcademyWall')]],
  },
  AcademyLesson: {
    file: 'AcademyLessonScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyLesson']],
    exits: [
      back,
      ['finish', (n) => n.replace('AcademyDone', { nodeId: 'x', xp: 10, offline: false })],
      ['level exam finished, or its try used today', (n) => n.replace('AcademyExamResult', { nodeId: 'u1.test', xp: 0, correct: 8, total: 10, pass: 8, passed: true })],
    ],
  },
  AcademyCook: {
    file: 'AcademyCookScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyCook'], ['Main', 'AcademySkills', 'AcademyAtlas', 'AcademyProduct', 'AcademyCook']],
    exits: [
      back,
      ['finish', (n) => n.replace('AcademyDone', { nodeId: 'x', xp: 10, offline: false })],
      ['add products', (n) => n.navigate('AddItem')],
      ['no recipe with the product', (n) => n.popTo('Main', { screen: 'Recipes', params: { selectedItems: ['x'] } })],
      ['open the dish (25 Nov 2026)', (n) => n.navigate('RecipeDetail', { recipeId: 'r1', source: 'academy_cook' })],
    ],
  },
  AcademyArticles: {
    file: 'AcademyArticlesScreen.tsx',
    stacks: [['Main', 'AcademyKnowledge', 'AcademyArticles'], ['Main', 'AcademyPath', 'AcademyArticles']],
    exits: [
      back,
      ['play a card', (n) => n.navigate('AcademyKnowledgeGame', { sectionKey: 's', title: 't', slug: 'a' })],
      ['cook with it', (n) => n.popTo('Main', { screen: 'Recipes' })],
      ['the list', (n) => n.popTo('Main', { screen: 'ShoppingList' })],
    ],
  },
  AcademyTask: {
    file: 'AcademyTaskScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyTask']],
    exits: [
      back,
      ['quiz day', (n) => n.replace('AcademyLesson', { nodeId: 'x', date: 'd' })],
      ['guide on the fridge', (n) => n.replace('Inventory')],
      ['guide on the rescue', (n) => n.replace('RescueMission')],
      ['guide on the list', (n) => n.popTo('Main', { screen: 'ShoppingList' })],
    ],
  },
  AcademyDone: {
    file: 'AcademyDoneScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyDone'], ['Main', 'AcademyPath', 'Inventory', 'AcademyDone'], ['Main', 'AcademyDone']],
    exits: [back, ['guided task done', (n) => n.popTo('AcademyPath')]],
  },
  AcademySkills: {
    file: 'AcademySkillsScreen.tsx',
    stacks: [['Main', 'AcademySkills'], ['Main', 'AcademyPath', 'AcademySkills']],
    exits: [back, ['achievements', (n) => n.navigate('Achievements')], ['Atlas', (n) => n.navigate('AcademyAtlas')]],
  },
  AcademyAtlas: {
    file: 'AcademyAtlasScreen.tsx',
    stacks: [['Main', 'AcademySkills', 'AcademyAtlas']],
    exits: [back, ['product', (n) => n.navigate('AcademyProduct', { productKey: 'k' })]],
  },
  AcademyProduct: {
    file: 'AcademyProductScreen.tsx',
    stacks: [['Main', 'AcademySkills', 'AcademyAtlas', 'AcademyProduct']],
    exits: [back, ['cook with it now', (n) => n.navigate('AcademyCook', { productKey: 'k', productNames: ['x'] })]],
  },
  AcademyVideo: {
    file: 'AcademyVideoScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyVideo']],
    exits: [back, ['day 21 gift', (n) => n.replace('AcademyGift')]],
  },
  AcademyExamResult: {
    file: 'AcademyExamResultScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyExamResult']],
    exits: [back, ['see the certificate', (n) => n.replace('AcademyCertificate', { subject: 'fridge', level: 'foundations' })]],
  },
  AcademyCertificate: {
    file: 'AcademyCertificateScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyCertificate'], ['Main', 'AcademyWall', 'AcademyCertificate']],
    exits: [back, ['wall', (n) => n.navigate('AcademyWall')]],
  },
  AcademyWall: {
    file: 'AcademyWallScreen.tsx',
    stacks: [['Main', 'AcademyWall'], ['Main', 'AcademyPath', 'AcademyCertificate', 'AcademyWall'], ['Main', 'AcademyPath', 'AcademyRing', 'AcademyWall']],
    exits: [back, ['an earned certificate', (n) => n.navigate('AcademyCertificate', { subject: 'fridge', level: 'foundations' })]],
  },
  AcademyV2Preview: {
    file: 'AcademyV2PreviewScreen.tsx',
    stacks: [['Main', 'AcademyV2Preview']],
    exits: [
      back,
      ['seeded lesson', (n) => n.navigate('AcademyLesson', { nodeId: 'u1.d2.sort', preview: 'spot' })],
      ['seeded exam result', (n) => n.navigate('AcademyExamResult', { nodeId: 'u1.test', xp: 30, correct: 9, total: 10, pass: 8, passed: true })],
      ['seeded certificate', (n) => n.navigate('AcademyCertificate', { subject: 'fridge', level: 'foundations', name: null })],
      ['seeded wall', (n) => n.navigate('AcademyWall', { certificates: [] })],
      ['seeded certificate widget in progress', (n) => n.navigate('AcademyPath')],
      ['seeded rank widget', (n) => n.navigate('AcademySkills')],
      ['V3 track picker', (n) => n.navigate('AcademyTracks', { preview: true })],
      ['V3 level map', (n) => n.navigate('AcademyLevel', { track: 'fridge', level: 'easy', preview: true })],
      ['V3 lesson or exam', (n) => n.navigate('AcademyV3Lesson', { lessonId: 'fh1-1-1', preview: true })],
    ],
  },
  AcademyTracks: {
    file: 'AcademyTracksScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyTracks'], ['Main', 'AcademyV2Preview', 'AcademyTracks']],
    exits: [back, ['a track', (n) => n.navigate('AcademyLevel', { track: 'fridge', level: 'easy' })], ['Knowledge', (n) => n.navigate('AcademyKnowledge')]],
  },
  AcademyKnowledge: {
    file: 'AcademyKnowledgeScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyTracks', 'AcademyKnowledge']],
    exits: [
      back,
      ['a course', (n) => n.navigate('AcademyArticles', { sectionKey: 's', title: 't' })],
      ['play', (n) => n.navigate('AcademyKnowledgeGame', { sectionKey: 's', title: 't' })],
    ],
  },
  AcademyKnowledgeGame: {
    file: 'KnowledgeGameScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyTracks', 'AcademyKnowledge', 'AcademyKnowledgeGame']],
    exits: [back],
  },
  AcademyLevel: {
    file: 'AcademyLevelScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyTracks', 'AcademyLevel'], ['Main', 'AcademyV2Preview', 'AcademyLevel']],
    exits: [
      back,
      ['a lesson or the exam', (n) => n.navigate('AcademyV3Lesson', { lessonId: 'fh1-1-1' })],
      ['the level certificate', (n) => n.navigate('AcademyCertificate', { subject: 'fridge', level: 'foundations' })],
    ],
  },
  AcademyV3Lesson: {
    file: 'AcademyV3LessonScreen.tsx',
    stacks: [['Main', 'AcademyPath', 'AcademyTracks', 'AcademyLevel', 'AcademyV3Lesson'], ['Main', 'AcademyV2Preview', 'AcademyV3Lesson']],
    exits: [
      back,
      ['exam finished', (n) => n.replace('AcademyExamResult', { nodeId: 'v3:fridge:easy:exam', xp: 30, correct: 8, total: 10, pass: 8, passed: true, subject: 'fridge', level: 'foundations' })],
      ['next lesson', (n) => n.replace('AcademyV3Lesson', { lessonId: 'fh1-1-2' })],
    ],
  },
  AcademyGift: {
    file: 'AcademyGiftScreen.tsx',
    stacks: [['Main', 'AcademyGift'], ['Main', 'AcademyPath', 'AcademyGift']],
    exits: [back, ['AI consent', (n) => n.navigate('AIConsent', { then: 'back' })]],
  },
};

/** One Main, at the bottom, and backing out from here ends on it alone. */
function expectOneMain(n: Nav) {
  expect(n.mains()).toBe(1);
  expect(n.names()[0]).toBe('Main');
  for (let i = 0; i < 10 && n.names().length > 1; i++) n.goBack();
  expect(n.names()).toEqual(['Main']);
}

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  mockComplete.mockClear();
});

it('every Academy route is on the root stack and covered here', () => {
  expect(ACADEMY_ROUTES.sort()).toEqual(Object.keys(SCREENS).sort());
});

it('the table lists every way off each screen its source has', () => {
  for (const [route, { file, exits }] of Object.entries(SCREENS)) {
    const src = fs.readFileSync(path.join(SRC, 'screens', 'academy', file), 'utf8');
    const calls = [...src.matchAll(/navigation\.(navigate|replace|popTo|goBack|reset|push|pop|dispatch)\(\s*(?:'(\w+)')?/g)].map((m) => `${m[1]}:${m[2] ?? ''}`);
    const covered = new Set(['goBack:', ...exits.map(([, run]) => {
      const seen: string[] = [];
      const spy = new Proxy({} as Nav, { get: (_t, k: string) => (name?: string) => seen.push(`${k}:${k === 'goBack' ? '' : name ?? ''}`) });
      run(spy);
      return seen[0];
    })]);
    for (const c of calls) expect([route, c, covered.has(c)]).toEqual([route, c, true]);
  }
});

describe.each(Object.entries(SCREENS))('%s', (_route, { stacks, exits }) => {
  it.each(stacks.flatMap((s) => exits.map(([label, run]) => [s.join(' > '), label, s, run] as const)))('on %s, %s: one Main', (_on, _label, stack, run) => {
    const n = stackNav(stack);
    expect(n.names()).toEqual(stack);
    run(n);
    expectOneMain(n);
  });
});

it('a finished lesson backs out to the path, not the lesson', () => {
  const n = stackNav(['Main', 'AcademyPath', 'AcademyLesson']);
  n.replace('AcademyDone', { nodeId: 'x', xp: 10, offline: false });
  n.goBack();
  expect(n.names()).toEqual(['Main', 'AcademyPath']);
});

describe('the ways in', () => {
  it.each([
    ['Home card', 'AcademyPath'],
    ['Profile row', 'AcademySkills'],
    ['lesson reminder', 'AcademyPath'],
    ['gift reminder', 'AcademyGift'],
  ])('%s opens %s over one Main', (_way, route) => {
    const n = stackNav(['Main']);
    n.navigate(route);
    expect(n.names()).toEqual(['Main', route]);
    expectOneMain(n);
  });

  it.each([['AcademyPath'], ['AcademyGift']])('a reminder tapped deep in the Academy opens %s and keeps one Main', (route) => {
    const n = stackNav(['Main', 'AcademyPath', 'AcademyLesson']);
    n.navigate(route);
    expect(n.names().at(-1)).toBe(route);
    expectOneMain(n);
  });
});

describe('opening each node from the path', () => {
  it.each(PATH_NODES.map((node) => [node.id, node] as const))('%s keeps one Main', (_id, node) => {
    for (const homeV2 of [true, false]) {
      mockFlags.home_v2 = homeV2;
      const n = stackNav(['Main', 'AcademyPath']);
      const opened = openNode(n, node, 'current');
      if (opened) expect(n.names().length === 1 || n.names().length > 2).toBe(true);
      else expect(n.names()).toEqual(['Main', 'AcademyPath']);
      expectOneMain(n);
    }
  });
});
