/**
 * Academy path (screen 01) and Home's Academy card: nodes carry VoiceOver
 * labels, the current node opens its lesson, locked ones open nothing, and
 * the Home card stays out of Home unless the server opens the Academy.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: {} }), useFocusEffect: (f: () => void) => require('react').useEffect(f, []), useIsFocused: () => true, NavigationContext: require('react').createContext(undefined) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en', exists: () => false } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', warning: '#F5C156', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333', background: '#0A0A0A' } }),
}));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress: () => void }) => <TouchableOpacity onPress={onPress} testID={`button-${title}`}><Text>{title}</Text></TouchableOpacity> };
});
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: require('react-native').View }, useSharedValue: (v: unknown) => ({ value: v }), useAnimatedStyle: (f: () => object) => f(), withTiming: (v: unknown) => v, withRepeat: (v: unknown) => v, withSequence: (v: unknown) => v, withDelay: (_d: number, v: unknown) => v, cancelAnimation: () => undefined, useReducedMotion: () => false, Easing: { inOut: (e: unknown) => e, out: (e: unknown) => e, in: (e: unknown) => e, quad: (x: number) => x, cubic: (x: number) => x, linear: (x: number) => x, ease: (x: number) => x, bezier: () => (x: number) => x } }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('@/streak/useStreakStore', () => ({ useStreakStore: (sel: (s: unknown) => unknown) => sel({ count: 9 }), currentCount: () => 0, dayKey: () => '2026-11-08' }));
jest.mock('@/achievements/useAchievementsV2', () => {
  const state = { data: { summary: { totalXp: 165 } }, fetch: jest.fn() };
  const hook = (sel: (s: unknown) => unknown) => sel(state);
  hook.getState = () => state;
  return { useAchievementsV2: hook };
});
jest.mock('@/achievements/useSavingsCurrency', () => ({ useSavingsCurrency: () => 'EUR' }));
jest.mock('@/jar/useJar', () => ({ useJar: () => ({ status: 'ready', current: { kept: 12.4, keptPriced: 2 } }) }));
jest.mock('@/utils/currencyConversion', () => ({ formatPrice: (v: number, c: string) => `${v.toFixed(2)} ${c}` }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't', user: { id: 'u1' } } }) } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
let mockTester = false;
jest.mock('@/academy/gate', () => ({ academyAllowed: () => true, isAcademyTester: () => mockTester }));
jest.mock('@/academy/api', () => ({
  ...jest.requireActual('@/academy/api'),
  fetchAccess: jest.fn(async () => ({ ok: true, data: { academy: false, gift: false } })),
  fetchState: jest.fn(async () => ({ ok: false, reason: 'network' })),
  fetchLesson: jest.fn(async () => ({ ok: false, reason: 'network' })),
  postTesterNextDay: jest.fn(async () => ({ ok: true, data: { moved: 2 } })),
}));

jest.mock('@/academy/v3/api', () => ({
  fetchTracks: jest.fn(async () => ({
    ok: true,
    data: {
      days_completed: 2,
      today: { plan: 'free', limit: 1, done: 0, left: 1, blocked: false, film: null },
      tracks: (['fridge', 'kitchen', 'nutrition', 'shopping', 'sport'] as const).map((track, i) => ({
        track,
        name: `track.${track}`,
        teacher: 'holo',
        total: 200,
        done: i === 0 ? 3 : 0,
        level: 1,
        levels: [{ level: 1, name: 'easy', total: 50, done: i === 0 ? 3 : 0, shipped: 50, open: true, certificate: null }],
      })),
    },
  })),
  fetchLevel: jest.fn(async () => ({
    ok: true,
    data: { units: [{ lessons: [{ id: 'fh1-1-3', n: 3, title: 'Old in front.', cover: 'cover_fh1-1-3.jpg', state: 'done' }, { id: 'fh1-1-4', n: 4, title: 'Lesson four.', cover: 'cover_fh1-1-4.jpg', state: 'open' }] }] },
  })),
}));

import * as api from '@/academy/api';
import { useAcademyStore } from '@/academy/useAcademyStore';
import type { AcademyState } from '@/academy/lesson';
import { AcademyPathScreen } from '../AcademyPathScreen';
import { AcademyChapterScreen } from '../AcademyChapterScreen';
import { AcademyRingScreen } from '../AcademyRingScreen';
import { AcademyHomeCard } from '@/components/academy/AcademyHomeCard';

const state = (current: number, done: string[] = [], extra: Partial<AcademyState['today']> = {}): AcademyState => ({
  progress: { days_completed: current - 1, started_at: null, finished_at: null },
  today: { days_completed: current - 1, unlocked_day: current, current_day: current, done_today: false, next_opens_on: null, finished: false, ...extra },
  completions: done.map((node_id) => ({ node_id, day: 1, kind: 'lesson', xp: 10, local_date: '2026-11-08' })),
  xp: 0,
  atlas: { learned: 0, total: 300, cards: [] },
  gift: null,
  gift_available: false,
  plan: 'free',
});

let tree: TestRenderer.ReactTestRenderer;
const find = (id: string) => tree.root.findAll((n) => n.props.testID === id && n.props.accessibilityLabel !== undefined)[0] ?? tree.root.findAll((n) => n.props.testID === id)[0];
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;

beforeEach(() => {
  jest.clearAllMocks();
  mockTester = false;
  useAcademyStore.getState().reset();
  (api.fetchState as jest.Mock).mockImplementation(async () => ({ ok: true, data: useAcademyStore.getState().state }));
  (api.fetchAccess as jest.Mock).mockImplementation(async () => ({ ok: true, data: { academy: false, gift: false } }));
});
afterEach(() => act(() => tree?.unmount()));

describe('AcademyPathScreen (01), the Pearl path as mockup A', () => {
  const mount = async (el: React.ReactElement = <AcademyPathScreen />) => {
    await act(async () => {
      tree = TestRenderer.create(el);
    });
  };
  const text = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);

  it('puts every day on one scrolling line, today in the photo ring with Holo, and opens today', async () => {
    useAcademyStore.setState({ owner: 'u1', state: state(2, ['u1.d1.fill', 'u1.d2.meet']) });
    await mount();
    // The whole path scrolls: every day of the 21 is on the line, and every unit title.
    expect(find('academy-node-u1.d1.fill').props.accessibilityLabel).toContain('academy.status.done');
    expect(has('academy-node-u3.d21.dish')).toBe(true);
    for (const u of ['u1', 'u2', 'u3']) expect(has(`academy-unit-${u}`)).toBe(true);
    expect(find('academy-node-u1.d2.meet').props.accessibilityLabel).toBe('academy.path.a11y_node{"day":2,"kind":"academy.kind.lesson","title":"academy.node.d2_meet","status":"academy.status.done"}');
    expect(find('academy-node-u1.d2.sort').props.accessibilityLabel).toContain('academy.status.current');
    for (const id of ['u1.d3.cook', 'u1.d4.list', 'u1.d5.rescue']) expect(find(`academy-node-${id}`).props.accessibilityState).toEqual({ disabled: true, selected: false });
    expect(has('academy-path-holo-figure')).toBe(true);
    expect(text()).toContain('ACADEMY.PATH.TODAY');
    expect(find('academy-path-day').props.accessibilityLabel).toBe('academy.path.gift.day{"day":2}');
    expect(text()).toContain('academy.path.unit_done{"n":2,"total":10} · academy.path.in_a_row{"count":9} ›');

    await act(async () => {
      find('academy-node-u1.d3.cook').props.onPress();
    });
    expect(mockNav.navigate).not.toHaveBeenCalled();
    expect(find('academy-current-card')).toBeTruthy();
    await act(async () => {
      find('academy-path-start').props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyLesson', { nodeId: 'u1.d2.sort' });
    await act(async () => {
      find('academy-path-holo').props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademySkills');
  });

  it('opens the ring from "Day x of 21" and the chapter from the unit title', async () => {
    useAcademyStore.setState({ owner: 'u1', state: state(9, ['u1.d1.fill']) });
    await mount();
    await act(async () => {
      find('academy-path-day').props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyRing');
    await act(async () => {
      find('academy-unit-u1').props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyChapter', { unitId: 'u1' });
  });

  it('on day 1 has no done day yet, and today is the first one', async () => {
    useAcademyStore.setState({ owner: 'u1', state: state(1) });
    await mount();
    expect(find('academy-node-u1.d1.fill').props.accessibilityState).toEqual({ disabled: false, selected: true });
    expect(tree.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('academy-node-') && n.props.accessibilityLabel?.includes('academy.status.done'))).toHaveLength(0);
  });

  describe('the Day 21 gift at the end of the line', () => {
    const giftOn = (st: unknown) => {
      (api.fetchAccess as jest.Mock).mockImplementation(async () => ({ ok: true, data: { academy: true, gift: true } }));
      useAcademyStore.setState({ owner: 'u1', access: { academy: true, gift: true }, state: st } as never);
    };
    const gift = () => find('academy-path-gift');

    it('is sealed: it counts the days and never says what it is', async () => {
      giftOn(state(12));
      await mount();
      expect(gift().props.accessibilityLabel).toBe('academy.path.gift.day{"day":12}. academy.path.gift.waits');
      expect(gift().props.disabled).toBe(true);
      expect(text()).toContain('ACADEMY.PATH.GIFT.SEALED');
      expect(text().join(' ')).not.toMatch(/premium|week_|gift\.feature/i);
    });

    it('says it is close in the last days', async () => {
      giftOn(state(19));
      await mount();
      expect(gift().props.accessibilityLabel).toContain('academy.path.gift.near');
    });

    it('opens once day 21 is done', async () => {
      giftOn({ ...state(21, [], { days_completed: 21, finished: true }), gift_available: true });
      await mount();
      expect(text()).toContain('ACADEMY.PATH.GIFT.CTA');
      await act(async () => {
        gift().props.onPress();
      });
      expect(mockNav.navigate).toHaveBeenCalledWith('AcademyGift');
    });

    it('says until when the Premium week lasts', async () => {
      giftOn({ ...state(21, [], { days_completed: 21, finished: true }), gift: { feature_key: 'premium.week', granted_at: '2026-11-09T12:00:00Z', expires_at: '2099-11-16T12:00:00Z', active: true } });
      await mount();
      expect(gift().props.accessibilityLabel).toContain('academy.gift.week_until');
    });

    it('with the gift flag off, the line ends on a plain Day 21 mark', async () => {
      useAcademyStore.setState({ owner: 'u1', access: { academy: true, gift: false }, state: state(12) } as never);
      await mount();
      expect(has('academy-path-gift')).toBe(false);
      expect(find('academy-path-end').props.accessibilityLabel).toBe('academy.path.gift.end');
    });
  });

  describe('the glass switch: Challenge and Academy', () => {
    const v2 = (st: unknown) => {
      (api.fetchAccess as jest.Mock).mockResolvedValue({ ok: true, data: { academy: true, gift: false, v2: true } });
      useAcademyStore.setState({ owner: 'u1', access: { academy: true, gift: false, v2: true }, state: st } as never);
    };

    it('during the 21 days, shows the switch on Challenge, and Academy opens the tracks with the next lesson', async () => {
      v2(state(2, ['u1.d1.fill', 'u1.d2.meet']));
      await mount();
      expect(find('academy-switch-challenge').props.accessibilityState).toEqual({ selected: true });
      expect(has('academy-path-day')).toBe(true);
      expect(has('academy-home')).toBe(false);
      await act(async () => {
        find('academy-switch-academy').props.onPress();
      });
      expect(has('academy-home')).toBe(true);
      expect(has('academy-path-day')).toBe(false);
      expect(has('academy-current-card')).toBe(false);
      expect(text()).toContain('academy.home.alongside{"day":2}');
      expect(has('academy-home-main-fridge')).toBe(true);
      for (const tr of ['kitchen', 'nutrition', 'shopping', 'sport']) expect(has(`academy-home-track-${tr}`)).toBe(true);
      await act(async () => {
        find('academy-home-continue').props.onPress();
      });
      expect(mockNav.navigate).toHaveBeenCalledWith('AcademyV3Lesson', { lessonId: 'fh1-1-4' });
      await act(async () => {
        find('academy-home-track-kitchen').props.onPress();
      });
      expect(mockNav.navigate).toHaveBeenCalledWith('AcademyLevel', { track: 'kitchen', level: 'easy' });
      await act(async () => {
        find('academy-switch-challenge').props.onPress();
      });
      expect(has('academy-path-day')).toBe(true);
    });

    it('after day 21 there is no switch: the Academy alone, with the diploma row', async () => {
      v2(state(21, [], { days_completed: 21, finished: true }));
      await mount();
      expect(has('academy-switch')).toBe(false);
      expect(has('academy-path-brand')).toBe(true);
      expect(has('academy-home')).toBe(true);
      await act(async () => {
        find('academy-home-diploma').props.onPress();
      });
      expect(mockNav.navigate).toHaveBeenCalledWith('AcademyWall');
    });

    it('with academy_v2 off, the 21 days alone, as before', async () => {
      (api.fetchAccess as jest.Mock).mockResolvedValue({ ok: true, data: { academy: true, gift: false } });
      useAcademyStore.setState({ owner: 'u1', access: { academy: true, gift: false }, state: state(9) } as never);
      await mount();
      expect(has('academy-switch')).toBe(false);
      expect(has('academy-home')).toBe(false);
      expect(has('academy-path-day')).toBe(true);
    });
  });

  it('tells VoiceOver which days First Week had already done', async () => {
    useAcademyStore.setState({ owner: 'u1', state: state(2, ['u1.d1.fill', 'u1.d2.meet']), autoDone: ['u1.d2.meet'] });
    await mount();
    expect(find('academy-node-u1.d2.meet').props.accessibilityLabel).toContain('"status":"academy.status.already"');
  });

  it('once today is done, the ring and the bar show tomorrow, with no Start', async () => {
    useAcademyStore.setState({ owner: 'u1', state: state(1, ['u1.d1.fill'], { days_completed: 1, done_today: true, next_opens_on: '2026-11-10' }) });
    await mount();
    expect(find('academy-path-tomorrow').props.accessibilityLabel).toContain('academy.path.opens_tomorrow');
    expect(has('academy-current-card')).toBe(false);
    expect(has('academy-path-start')).toBe(false);
    expect(text()).toContain('ACADEMY.PATH.TOMORROW');
    expect(has('academy-tester-next-day')).toBe(false);
  });

  it('shows a tester, and only a tester, "Next day" once today is done', async () => {
    mockTester = true;
    useAcademyStore.setState({ owner: 'u1', state: state(2, ['u1.d1.fill']) });
    await mount();
    expect(has('academy-tester-next-day')).toBe(false);
    await act(async () => tree.unmount());

    useAcademyStore.setState({ owner: 'u1', state: state(1, ['u1.d1.fill'], { days_completed: 1, done_today: true, next_opens_on: '2026-11-10' }) });
    await mount();
    (api.fetchState as jest.Mock).mockClear();
    await act(async () => {
      find('academy-tester-next-day').props.onPress();
    });
    const [date, key] = (api.postTesterNextDay as jest.Mock).mock.calls[0];
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(key).toMatch(/^academy-tester-/);
    expect(api.fetchState).toHaveBeenCalled();
  });
});

describe('the chapter (B) and the ring (C)', () => {
  const mount = async (el: React.ReactElement) => {
    await act(async () => {
      tree = TestRenderer.create(el);
    });
  };
  const text = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);

  it('the chapter lists every day of the unit with its state, and starts today', async () => {
    useAcademyStore.setState({ owner: 'u1', state: state(2, ['u1.d1.fill', 'u1.d2.meet']), autoDone: ['u1.d1.fill'] });
    await mount(<AcademyChapterScreen />);
    const rows = new Set(tree.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('academy-chapter-node-')).map((n) => n.props.testID));
    expect(rows.size).toBe(10);
    const words = text();
    for (const w of ['academy.path.already_done', 'academy.chapter.done', 'academy.path.today', 'academy.path.tomorrow', 'academy.chapter.day{"day":4}', '01', '10']) expect(words).toContain(w);
    expect(find('academy-chapter-node-u1.d4.list').props.accessibilityState).toEqual({ disabled: true, selected: false });
    await act(async () => {
      find('academy-chapter-start').props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyLesson', { nodeId: 'u1.d2.sort' });
  });

  it('the chapter counts the days to the sealed gift', async () => {
    useAcademyStore.setState({ owner: 'u1', access: { academy: true, gift: true }, state: state(2, ['u1.d1.fill']) } as never);
    await mount(<AcademyChapterScreen />);
    expect(text()).toContain('academy.chapter.days_left{"count":19}');
  });

  it('the ring has 21 marks, starts today, and opens the wall', async () => {
    useAcademyStore.setState({ owner: 'u1', state: state(2, ['u1.d1.fill', 'u1.d2.meet']) });
    await mount(<AcademyRingScreen />);
    expect(tree.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('academy-ring-tick-') && typeof n.type === 'string')).toHaveLength(21);
    expect(find('academy-ring').props.accessibilityLabel).toBe('academy.ring.a11y{"day":2,"done":1}');
    expect(text()).toContain('academy.ring.day{"day":2}');
    await act(async () => {
      find('academy-ring-start').props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyLesson', { nodeId: 'u1.d2.sort' });
    await act(async () => {
      find('academy-ring-wall').props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyWall');
  });
});

describe('AcademyHomeCard', () => {
  it('renders nothing while the server keeps the Academy closed', async () => {
    useAcademyStore.setState({ owner: 'u1', state: state(3) });
    await act(async () => {
      tree = TestRenderer.create(<AcademyHomeCard />);
    });
    expect(tree.toJSON()).toBeNull();
    expect(api.fetchAccess).toHaveBeenCalledTimes(1);
  });

  it('shows the day of 21 when open, and opens the path (Home v3)', async () => {
    useAcademyStore.setState({ owner: 'u1', access: { academy: true, gift: false }, state: state(2, ['u1.d1.fill']) });
    await act(async () => {
      tree = TestRenderer.create(<AcademyHomeCard />);
    });
    const card = find('home-academy');
    expect(card.props.accessibilityLabel).toBe(
      'academy.title, home.academy.day{"n":2,"total":21}, achievementsV2.ranks.apprentice.name, home.academy.cta.open',
    );
    await act(async () => {
      card.props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyPath');
  });
});
