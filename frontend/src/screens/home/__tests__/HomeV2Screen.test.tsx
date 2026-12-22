/**
 * S15 smoke: `HomeScreen` is a flag switch (old Home = InventoryScreen
 * variant "home" when `home_v2` is off, the widget Home when on), and the
 * widget Home mounts the header Holo, the widget host and the "+" button —
 * with the "what I'd do" sheet only when the guide v2 is on.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const flags: Record<string, boolean> = {};
jest.mock('@/components/trainer/bubble/TrainerBubbleHost', () => ({ TrainerBubbleHost: () => null }));
let mockTrainer: unknown = null;
jest.mock('@/components/academy/home/AcademyHomeWidgets', () => ({ TrainerWidgetCard: () => null, useTrainerWidget: () => mockTrainer }));
jest.mock('@/components/trainer/TrainerHomePill', () => {
  const { View } = require('react-native');
  return { TrainerHomePill: () => <View testID="trainer-home-pill" /> };
});
jest.mock('@/components/academy/AcademyHomeCard', () => ({ AcademyHomeCardView: () => null, openAcademyCard: jest.fn(), useAcademyHomeCard: () => null }));
jest.mock('@/components/coach/CoachHomeCard', () => ({ CoachHomeCardView: () => null, useCoachHome: () => null }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => flags[k] !== false }));

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, popTo: mockPopTo }),
  useScrollToTop: jest.fn(),
  useFocusEffect: (cb: () => void | (() => void)) => {
    require('react').useEffect(cb, []);
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: {
      scheme: 'dark',
      text: '#fff',
      textSecondary: '#eee',
      textTertiary: '#888',
      deepTurquoise: '#32C0B5',
      card: '#111',
      cardBorder: '#222',
      surface: '#121212',
      background: '#0A0A0A',
      critical: '#FF6B6B',
      luxuryBlack: '#0A0A0A',
      warning: '#F5C156',
      info: '#89D3FF',
      glowTurquoise: '#A6F5E8',
    },
  }),
}));
let mockFocused = true;
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => mockFocused }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/store/useAuthStore', () => {
  const state = { user: { id: 'u1', email: 'm@x.io', user_metadata: {} }, session: { access_token: 't' } };
  const hook = (sel: (s: typeof state) => unknown) => sel(state);
  (hook as any).getState = () => state;
  return { useAuthStore: hook };
});
let mockProfile: { fullName: string } | null = null;
jest.mock('@/store/useUserStore', () => ({ useUserStore: (sel: (s: { profile: unknown }) => unknown) => sel({ profile: mockProfile }) }));
const mockFetchItems = jest.fn();
let mockItems: unknown[] = [];
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: { fetchItems: jest.Mock; items: unknown[] }) => unknown) => sel({ fetchItems: mockFetchItems, items: mockItems }) }));
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (name: string) => name }));
// The tour store (the mood line hides during the Home hand tour) reaches Supabase for seen steps.
jest.mock('@/services/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ gte: async () => ({ data: [], error: null }), maybeSingle: async () => ({ data: null, error: null }) }) }), upsert: async () => ({ error: null }) }),
  },
}));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: { getState: () => ({ planId: 'premium' }) } }));
// The header Holo reads the rank's level from the achievements summary (12 Oct); none here → Apprentice.
jest.mock('@/achievements/useAchievementsV2', () => ({ useAchievementsV2: (sel: (s: { data: null }) => unknown) => sel({ data: null }) }));
jest.mock('@/store/useHealthConsentStore', () => ({ useHealthConsentStore: { getState: () => ({ accepted: true, connected: true }) } }));
jest.mock('@/health', () => ({ useActivityCache: { getState: () => ({ today: null }) } }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));

// Heavy subtrees are stubbed: this test is about composition, not their bodies.
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Logo', () => ({ Logo: () => null }));
jest.mock('@/components/animations/AnimatedTabScreen', () => ({ AnimatedTabScreen: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/holo/GuideCard', () => {
  const { View } = require('react-native');
  return { GuideCard: () => <View testID="guide-card" /> };
});
// The host places Home's blocks in the layout's order (Academy, Today with Holo, Coach by default).
jest.mock('@/widgets/WidgetHost', () => {
  const { View } = require('react-native');
  return {
    WidgetHost: ({ blocks }: { blocks?: Record<string, React.ReactNode> }) => (
      <View testID="widget-host">
        {blocks?.academy}
        {blocks?.today}
        {blocks?.coach}
      </View>
    ),
  };
});
jest.mock('@/components/holo/WhatIdDoSheet', () => {
  const { View } = require('react-native');
  return { WhatIdDoSheet: ({ visible }: { visible: boolean }) => <View testID="what-id-do" accessibilityState={{ expanded: visible }} /> };
});
jest.mock('@/components/holo/QuickActionsFab', () => {
  const { View } = require('react-native');
  return { QuickActionsFab: () => <View testID="quick-fab" /> };
});
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
// The header Holo's line bubble: rendered as a plain view carrying its props, so tests can read the line and press it.
jest.mock('@/components/holo/SuggestionBubbles', () => {
  const { View } = require('react-native');
  return { SuggestionBubbles: (p: { testID?: string }) => (p.testID?.startsWith('home-') ? <View testID={p.testID} bubble={p} /> : null) };
});
let mockLists: unknown[] = [];
jest.mock('@/store/useShoppingListStore', () => ({ useShoppingListStore: (sel: (s: { lists: unknown[] }) => unknown) => sel({ lists: mockLists }) }));
jest.mock('@/guide/copy', () => ({
  tapText: (_t: unknown, line: { key: string }) => line.key,
  rememberText: (_t: unknown, line: { yesterday: { key: string }; next: { name: string } | null }) => (line.next ? `${line.yesterday.key}|${line.next.name}` : line.yesterday.key),
}));
jest.mock('@/guide/navigate', () => ({
  runFallbackTarget: (target: { kind: string } | null, nav: { popTo: (...a: unknown[]) => void }) => {
    if (target?.kind === 'shopping') nav.popTo('Main', { screen: 'ShoppingList' });
    return !!target;
  },
}));
const mockImpact = jest.fn((..._a: unknown[]) => Promise.resolve());
jest.mock('expo-haptics', () => ({ impactAsync: (...a: unknown[]) => mockImpact(...a), ImpactFeedbackStyle: { Light: 'light', Soft: 'soft' } }));
jest.mock('@/components/rituals/HoloGlowOverlay', () => ({
  HoloGlowOverlay: (p: { visible: boolean }) => {
    const { View } = require('react-native');
    return p.visible ? <View testID="holo-glow" glow={p} /> : null;
  },
}));
let mockAtHome: string[] = [];
jest.mock('@/shopping/atHome', () => ({ checkInventoryDuplicate: (name: string) => ({ hasDuplicate: mockAtHome.includes(name) }) }));
let mockFallbacks: unknown[] = [{ id: 'evening', key: 'guide.fallback.evening', target: null }];
let mockYesterdayKnown = false;
jest.mock('@/guide/useHoloFallback', () => ({ useHoloFallbacks: () => mockFallbacks, useYesterdayKnown: () => mockYesterdayKnown }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/onboarding/QuickFridgeCard', () => ({ QuickFridgeCard: () => null, useQuickFridgeFirstMoment: () => undefined }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
const mockPrefetchStreakRecipeImage = jest.fn(async (..._a: unknown[]) => true);
jest.mock('@/streak/useStreakRecipes', () => ({
  useStreakRecipes: () => ({
    byId: {
      '5f0e828c-205c-49c4-a7c6-98cb61d30936': {
        id: '5f0e828c-205c-49c4-a7c6-98cb61d30936',
        title: 'Chocolate Protein Chia Pudding with Coconut Milk & Berries',
        image: { uri: 'https://cdn/chia.jpg' },
        minutes: 10,
        kcal: 270,
      },
    },
    avoided: new Set(),
  }),
  prefetchStreakRecipeImage: (...a: unknown[]) => mockPrefetchStreakRecipeImage(...a),
  streakRecipeImageUri: (r?: { image?: { uri?: string } }) => r?.image?.uri ?? null,
}));
jest.mock('@/screens/inventory/InventoryScreen', () => {
  const { View } = require('react-native');
  return { InventoryScreen: ({ variant }: { variant: string }) => <View testID={`inventory-${variant}`} /> };
});
jest.mock('@/onboarding/useSoftPaywall', () => ({ useSoftPaywall: () => {} }));
jest.mock('@/onboarding/wow', () => ({ useWowReturn: () => {} }));
jest.mock('@/onboarding/useDailyPaywall', () => ({ useDailyPaywall: () => {} }));
let mockFirstWeekCardOn = false;
jest.mock('@/firstweek/progress', () => ({ installFirstWeekTracker: () => () => {}, useFirstWeekCardOn: () => mockFirstWeekCardOn }));
jest.mock('@/rituals/tracker', () => ({ installRitualTracker: () => () => {} }));
let mockRescuedToday: number | null = 0;
jest.mock('@/rescue/outcomes', () => ({ fetchRescuedCount: async () => mockRescuedToday }));
jest.mock('@/components/firstweek/FirstWeekCard', () => ({ FirstWeekCard: () => null }));
let mockRecap: unknown = null;
jest.mock('@/recap/useWeekRecap', () => ({ useWeekRecap: (focused: boolean) => (focused ? mockRecap : null) }));
jest.mock('@/components/recap/WeekRecapCard', () => {
  const { View } = require('react-native');
  return { WeekRecapCard: (props: Record<string, unknown>) => <View testID="home-recap" {...props} /> };
});
jest.mock('@/firstweek/homeTour', () => ({ useHomeTourBaseline: () => {} }));
jest.mock('../HomeV2Screen', () => {
  const { View } = require('react-native');
  const actual = jest.requireActual('../HomeV2Screen');
  return { ...actual, HomeV2Screen: () => <View testID="home-v2-stub" /> };
});

import { HomeScreen } from '../HomeScreen';
import { timeOfDayKey } from '../HomeV2Screen';
import { AUTO_OPEN_DELAY_MS, WAKE_MS, WAVE_MS } from '@/components/holo/HoloTrigger';

const mounted: TestRenderer.ReactTestRenderer[] = [];
const render = (el: React.ReactElement): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  mounted.push(r);
  return r;
};
afterEach(() => {
  mounted.splice(0).forEach((r) => {
    try {
      act(() => r.unmount());
    } catch {
      // Already unmounted by the test.
    }
  });
});
const has = (r: TestRenderer.ReactTestRenderer, testID: string) => r.root.findAllByProps({ testID }).length > 0;

// Holo's day (asleep at night, brighter in the morning) follows the clock: the tests run on today's date at 15:00.
const AFTERNOON = (() => {
  const d = new Date();
  d.setHours(15, 0, 0, 0);
  return d;
})();
const CLOCK_ONLY = ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask'] as const;

beforeEach(() => {
  jest.useFakeTimers({ now: AFTERNOON, doNotFake: [...CLOCK_ONLY] });
  mockFocused = true;
  for (const k of Object.keys(flags)) delete flags[k];
  mockNavigate.mockClear();
  mockPopTo.mockClear();
  mockFetchItems.mockClear();
});

describe('HomeScreen switch', () => {
  it('renders the old Home (InventoryScreen variant "home") when home_v2 is off', () => {
    flags.home_v2 = false;
    const r = render(<HomeScreen />);
    expect(has(r, 'inventory-home')).toBe(true);
    expect(has(r, 'home-v2-stub')).toBe(false);
  });

  it('renders Home v2 when home_v2 is on', () => {
    flags.home_v2 = true;
    const r = render(<HomeScreen />);
    expect(has(r, 'home-v2-stub')).toBe(true);
    expect(has(r, 'inventory-home')).toBe(false);
  });
});

describe('HomeV2Screen', () => {
  const { HomeV2Screen } = jest.requireActual('../HomeV2Screen') as typeof import('../HomeV2Screen');

  it('mounts the header Holo, the widget host and the "+" button; the sheet only with guide v2', async () => {
    flags.holo_guide = true;
    flags.holo_guide_v2 = true;
    const r = render(<HomeV2Screen />);
    // Let the guide store's load settle inside act.
    await act(async () => {});
    expect(has(r, 'home-holo')).toBe(true);
    expect(has(r, 'widget-host')).toBe(true);
    expect(has(r, 'quick-fab')).toBe(true);
    // Guide v2 carries the suggestions in the sheet and the widget bubbles; no page card (reference Home).
    expect(has(r, 'guide-card')).toBe(false);
    expect(has(r, 'what-id-do')).toBe(true);
    // Focus loads pass a staleness window so a quick return to the tab skips the fetch.
    expect(mockFetchItems).toHaveBeenCalledWith('u1', { maxAgeMs: 30_000 });
  });

  it('without the guide the header Holo opens the Holo tab and there is no sheet or banner', () => {
    flags.holo_guide = false;
    flags.holo_guide_v2 = false;
    const r = render(<HomeV2Screen />);
    expect(has(r, 'what-id-do')).toBe(false);
    expect(has(r, 'guide-card')).toBe(false);
    const ring = r.root.findAll((n) => n.props.testID === 'home-holo-ring' && n.instance)[0];
    ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 0, 46, 46);
    act(() => r.root.findAll((n) => n.props.testID === 'home-holo' && n.props.accessibilityRole === 'button')[0].props.onPress());
    expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'Holo' });
  });

  it('closes the "what I\'d do" sheet when another screen takes Home\'s place (a widget link)', () => {
    flags.holo_guide = true;
    flags.holo_guide_v2 = true;
    jest.useFakeTimers({ now: AFTERNOON });
    const r = render(<HomeV2Screen />);
    const sheetOpen = () => r.root.findByProps({ testID: 'what-id-do' }).props.accessibilityState.expanded;
    const ring = r.root.findAll((n) => n.props.testID === 'home-holo-ring' && n.instance)[0];
    ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 0, 46, 46);
    act(() => r.root.findAll((n) => n.props.testID === 'home-holo' && n.props.accessibilityRole === 'button')[0].props.onPress());
    act(() => jest.advanceTimersByTime(600));
    // The sheet is the pill under Holo's line.
    act(() => r.root.findAll((n) => n.props.testID === 'home-tap-bubble' && !!n.props.bubble)[0].props.bubble.footer.onPress());
    act(() => jest.advanceTimersByTime(350));
    jest.useRealTimers();
    expect(sheetOpen()).toBe(true);
    mockFocused = false;
    act(() => r.update(<HomeV2Screen />));
    expect(sheetOpen()).toBe(false);
    mockFocused = true;
    act(() => r.update(<HomeV2Screen />));
    expect(sheetOpen()).toBe(false);
  });

  it('tapping the header Holo: he waves, then one line; the next tap the next line; the line opens its screen', () => {
    flags.holo_guide = true;
    flags.holo_guide_v2 = true;
    mockLists = [
      {
        id: 'l1',
        user_id: 'u1',
        items: [
          { id: 'i1', name: 'Cucumber', is_checked: false },
          { id: 'i2', name: 'Bread', is_checked: false },
        ],
      },
    ];
    mockAtHome = ['Cucumber'];
    jest.useFakeTimers({ now: AFTERNOON });
    try {
      const r = render(<HomeV2Screen />);
      const ring = r.root.findAll((n) => n.props.testID === 'home-holo-ring' && n.instance)[0];
      ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(300, 50, 46, 46);
      const tap = () => act(() => r.root.findAll((n) => n.props.testID === 'home-holo' && n.props.accessibilityRole === 'button')[0].props.onPress());
      const bubble = () => r.root.findAll((n) => n.props.testID === 'home-tap-bubble' && !!n.props.bubble)[0]?.props.bubble;
      tap();
      expect(r.root.findAll((n) => n.props.testID === 'home-holo' && 'reaction' in n.props)[0].props.reaction).toEqual({ kind: 'wave', id: 1 });
      // The line comes when the wave ends, never under the sheet.
      expect(bubble()).toBeUndefined();
      act(() => jest.advanceTimersByTime(600));
      expect(bubble().items[0]).toMatchObject({ key: 'at_home:i1', detail: 'guide.tap.open_list', arrow: false });
      expect(bubble().autoCloseMs).toBe(4000);
      expect(r.root.findByProps({ testID: 'what-id-do' }).props.accessibilityState.expanded).toBe(false);
      act(() => bubble().items[0].onPress());
      expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'ShoppingList' });
      act(() => bubble().onClose());
      tap();
      act(() => jest.advanceTimersByTime(600));
      expect(bubble().items[0]).toMatchObject({ key: 'evening', detail: null, arrow: false });
      tap();
      act(() => jest.advanceTimersByTime(600));
      expect(bubble().items[0].key).toBe('at_home:i1');
    } finally {
      jest.useRealTimers();
      mockLists = [];
      mockAtHome = [];
    }
  });

  it('holding the header Holo: a soft double pulse, "Thank you." on release for 2 s; one a minute, then a hold is a tap', () => {
    flags.holo_guide = true;
    flags.holo_guide_v2 = true;
    jest.useFakeTimers({ now: AFTERNOON });
    try {
      mockImpact.mockClear();
      const r = render(<HomeV2Screen />);
      const ring = r.root.findAll((n) => n.props.testID === 'home-holo-ring' && n.instance)[0];
      ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(300, 50, 46, 46);
      const button = () => r.root.findAll((n) => n.props.testID === 'home-holo' && n.props.accessibilityRole === 'button')[0].props;
      const bubble = (id: string) => r.root.findAll((n) => n.props.testID === id && !!n.props.bubble)[0]?.props.bubble;

      act(() => button().onLongPress());
      expect(mockImpact).toHaveBeenCalledTimes(1);
      act(() => jest.advanceTimersByTime(120));
      expect(mockImpact).toHaveBeenCalledTimes(2);
      expect(mockImpact).toHaveBeenCalledWith('soft');
      expect(bubble('home-pat-bubble')).toBeUndefined();
      act(() => button().onPressOut());
      expect(bubble('home-pat-bubble').items[0]).toMatchObject({ key: 'pat', text: 'guide.pat.thanks', detail: null, arrow: false });
      expect(bubble('home-pat-bubble').footer).toBeNull();
      expect(bubble('home-pat-bubble').autoCloseMs).toBe(2000);
      act(() => bubble('home-pat-bubble').onClose());

      // Within the minute: an ordinary tap (he waves, then the line).
      act(() => jest.advanceTimersByTime(30_000));
      act(() => button().onLongPress());
      expect(mockImpact).toHaveBeenCalledTimes(2);
      expect(r.root.findAll((n) => n.props.testID === 'home-holo' && 'reaction' in n.props)[0].props.reaction).toMatchObject({ kind: 'wave' });
      act(() => jest.advanceTimersByTime(600));
      expect(bubble('home-tap-bubble')).toBeDefined();
      act(() => bubble('home-tap-bubble').onClose());

      act(() => jest.advanceTimersByTime(30_000));
      act(() => button().onLongPress());
      expect(mockImpact).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it('greets with the saved profile name first, as Profile and Holo chat do', () => {
    // The polish header (17 Nov 2026) greets on one line: "Good afternoon, Olena."
    const shows = (r: TestRenderer.ReactTestRenderer, text: string) => r.root.findAll((n) => typeof n.props.children === 'string' && new RegExp(`\\b${text}\\b`).test(n.props.children)).length > 0;
    mockProfile = { fullName: 'Olena Koval' };
    expect(shows(render(<HomeV2Screen />), 'Olena')).toBe(true);
    // 'User' is the store's placeholder for "no name yet", never a name to greet.
    mockProfile = { fullName: 'User' };
    expect(shows(render(<HomeV2Screen />), 'User')).toBe(false);
    mockProfile = null;
  });

  describe('streak', () => {
    const { useStreakStore, dayKey, addDays } = jest.requireActual('@/streak/useStreakStore') as typeof import('@/streak/useStreakStore');
    const today = dayKey(new Date());
    const press = (r: TestRenderer.ReactTestRenderer, id: string) => act(() => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress());
    const holoPress = (r: TestRenderer.ReactTestRenderer) => {
      const ring = r.root.findAll((n) => n.props.testID === 'home-holo-ring' && n.instance)[0];
      ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(300, 50, 46, 46);
      act(() => r.root.findAll((n) => n.props.testID === 'home-holo' && n.props.accessibilityRole === 'button')[0].props.onPress());
    };
    beforeEach(() => useStreakStore.getState().reset());

    it('no flame before the first counted day', () => {
      const r = render(<HomeV2Screen />);
      expect(has(r, 'home-streak')).toBe(false);
      act(() => r.unmount());
    });

    it('the flame by the name shows the days in a row and opens the streak sheet', () => {
      useStreakStore.setState({ lastDay: today, count: 5, days: [today], unlocked: [3], pending: null });
      const r = render(<HomeV2Screen />);
      const pill = r.root.findAll((n) => n.props.testID === 'home-streak' && n.props.accessibilityLabel)[0];
      expect(pill.props.accessibilityLabel).toBe('streak.days_in_row');
      expect(has(r, 'streak-sheet')).toBe(false);
      press(r, 'home-streak');
      expect(has(r, 'streak-sheet')).toBe(true);
      press(r, 'streak-sheet-see-all');
      expect(mockNavigate).toHaveBeenCalledWith('StreakRecipes');
      act(() => r.unmount());
    });

    it('one missed day is the week’s rest day and keeps the flame; two missed days, or a used rest day, show none (§6)', () => {
      useStreakStore.setState({ lastDay: addDays(today, -2), count: 9, days: [], unlocked: [3, 7], pending: null, restWeek: null });
      let r = render(<HomeV2Screen />);
      expect(has(r, 'home-streak')).toBe(true);
      act(() => r.unmount());

      useStreakStore.setState({ lastDay: addDays(today, -3), count: 9, days: [], unlocked: [3, 7], pending: null, restWeek: null });
      r = render(<HomeV2Screen />);
      expect(has(r, 'home-streak')).toBe(false);
      act(() => r.unmount());

      const { weekOf } = require('@/streak/useStreakStore');
      useStreakStore.setState({ lastDay: addDays(today, -2), count: 9, days: [], unlocked: [3, 7], pending: null, restWeek: weekOf(addDays(today, -1)) });
      r = render(<HomeV2Screen />);
      expect(has(r, 'home-streak')).toBe(false);
      act(() => r.unmount());
    });

    it('on a milestone day the header Holo shows the kept recipe once, after its photo is cached; Open recipe opens it once the card has closed', async () => {
      jest.useFakeTimers({ now: AFTERNOON });
      flags.holo_guide = true;
      flags.holo_guide_v2 = true;
      let resolvePhoto!: (ok: boolean) => void;
      mockPrefetchStreakRecipeImage.mockImplementationOnce(() => new Promise<boolean>((res) => (resolvePhoto = res)));
      useStreakStore.setState({ lastDay: today, count: 7, days: [today], unlocked: [3, 7], pending: 7 });
      const r = render(<HomeV2Screen />);
      const ring = r.root.findAll((n) => n.props.testID === 'home-holo-ring' && n.instance)[0];
      ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(300, 50, 46, 46);
      act(() => {
        jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2);
      });
      // Photo still downloading: the card waits.
      expect(has(r, 'streak-unlock')).toBe(false);
      await act(async () => resolvePhoto(true));
      act(() => {
        jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS);
      });
      expect(has(r, 'streak-unlock')).toBe(true);
      expect(useStreakStore.getState().pending).toBeNull();
      const photo = r.root.findAll((n) => n.props.testID === 'streak-unlock-photo' && n.props.source !== undefined)[0];
      expect(photo.props.source).toEqual({ uri: 'https://cdn/chia.jpg' });
      expect(photo.props.placeholder).toBeUndefined();
      const text = r.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children);
      expect(text).toEqual(
        expect.arrayContaining([
          'streak.days_in_row',
          'streak.unlock.title',
          'Chocolate Protein Chia Pudding with Coconut Milk & Berries',
          'recipesV2.hero.minutes · recipesV2.hero.kcal',
          'streak.unlock.footer_next',
        ]),
      );
      press(r, 'streak-unlock-open');
      // iOS: the Modal fades out first; the push waits for its onDismiss.
      expect(mockNavigate).not.toHaveBeenCalled();
      const modal = r.root.findAll((n) => typeof n.props.onDismiss === 'function')[0];
      expect(modal.props.visible).toBe(false);
      act(() => modal.props.onDismiss());
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: '5f0e828c-205c-49c4-a7c6-98cb61d30936' });
      expect(has(r, 'streak-unlock')).toBe(false);
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      // Shown once: the next tap opens the usual sheet.
      holoPress(r);
      expect(has(r, 'streak-unlock')).toBe(false);
      act(() => r.unmount());
      jest.useRealTimers();
    });

    it('Later and a tap outside close it without opening anything', () => {
      useStreakStore.setState({ lastDay: today, count: 3, days: [today], unlocked: [3], pending: 3 });
      const r = render(<HomeV2Screen />);
      holoPress(r);
      expect(has(r, 'streak-unlock')).toBe(true);
      press(r, 'streak-unlock-later');
      expect(has(r, 'streak-unlock')).toBe(false);
      act(() => useStreakStore.setState({ pending: 3 }));
      holoPress(r);
      press(r, 'streak-unlock-backdrop');
      expect(has(r, 'streak-unlock')).toBe(false);
      expect(mockNavigate).not.toHaveBeenCalled();
      act(() => r.unmount());
    });
  });

  describe('Living Holo', () => {
    const { dayKey, addDays, useStreakStore } = jest.requireActual('@/streak/useStreakStore') as typeof import('@/streak/useStreakStore');
    const { useTourStore } = jest.requireActual('@/features/tour/useTourStore') as typeof import('@/features/tour/useTourStore');
    const { useCheckinStore } = jest.requireActual('@/checkin/useCheckinStore') as typeof import('@/checkin/useCheckinStore');
    const { useMoodStore } = jest.requireActual('@/mood/useMoodStore') as typeof import('@/mood/useMoodStore');
    const food = (name: string, days: number) => ({ id: `id-${name}`, name, quantity: 1, location: 'fridge', expiration_date: addDays(dayKey(new Date()), days) });
    const holo = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => n.props.testID === 'home-holo' && 'glowIntensity' in n.props)[0].props;
    const measured = (r: TestRenderer.ReactTestRenderer) => {
      const ring = r.root.findAll((n) => n.props.testID === 'home-holo-ring' && n.instance)[0];
      ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(300, 50, 46, 46);
    };
    const holoButton = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => n.props.testID === 'home-holo' && n.props.accessibilityRole === 'button')[0];
    // Holo's line is his own bubble now: the bubble mock carries its props.
    const moodBubble = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => n.props.testID === 'home-mood-bubble' && !!n.props.bubble)[0]?.props.bubble;
    const said = (r: TestRenderer.ReactTestRenderer) => moodBubble(r)?.items[0];
    const waitAuto = () => act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS));
    const tap = (r: TestRenderer.ReactTestRenderer, ms = WAVE_MS) => {
      act(() => holoButton(r).props.onPress());
      act(() => jest.advanceTimersByTime(ms));
    };
    const dot = (r: TestRenderer.ReactTestRenderer) => has(r, 'home-holo-alert');
    beforeEach(() => {
      useStreakStore.getState().reset();
      useMoodStore.getState().reset();
      useTourStore.setState({ active: null });
      mockImpact.mockClear();
      jest.useFakeTimers({ now: AFTERNOON });
    });
    afterEach(() => {
      mockItems = [];
      jest.useRealTimers();
    });

    it('an item ending today: Holo says it in his own bubble once, one light tap, then keeps an amber dot and the amber glow until a tap', async () => {
      flags.holo_guide = true;
      flags.holo_guide_v2 = true;
      mockItems = [food('Milk', 0), food('Rice', 30)];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      measured(r);
      expect(has(r, 'home-mood')).toBe(false);
      expect(moodBubble(r)).toBeUndefined();
      waitAuto();
      expect(said(r)).toMatchObject({ key: 'mood:home.mood.today.single', icon: 'alarm-outline', eyebrow: 'guide.bubbles_kind.none', text: 'home.mood.today.single', detail: null, arrow: true });
      expect(moodBubble(r)).toMatchObject({ footer: null, autoCloseMs: 4000 });
      expect(holo(r).reaction).toBeNull();
      expect(mockImpact).toHaveBeenCalledTimes(1);
      expect(mockImpact).toHaveBeenCalledWith('light');
      act(() => moodBubble(r).onClose());
      expect(dot(r)).toBe(true);
      expect(holo(r)).toMatchObject({ glowColor: '#F5C156', glowIntensity: 0.8, desaturate: false });
      // Back on Home later: no second bubble by itself, the dot still there.
      mockFocused = false;
      act(() => r.update(<HomeV2Screen />));
      mockFocused = true;
      act(() => r.update(<HomeV2Screen />));
      act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
      expect(moodBubble(r)).toBeUndefined();
      expect(dot(r)).toBe(true);
      // A tap shows the line first; the dot goes, the glow is calm again.
      tap(r);
      expect(said(r).key).toBe('mood:home.mood.today.single');
      expect(dot(r)).toBe(false);
      expect(holo(r)).toMatchObject({ glowColor: undefined, glowIntensity: 0.8 });
      expect(mockImpact).toHaveBeenCalledTimes(1);
      act(() => said(r).onPress());
      act(() => jest.advanceTimersByTime(350));
      expect(r.root.findByProps({ testID: 'what-id-do' }).props.accessibilityState.expanded).toBe(true);
      act(() => r.unmount());
    });

    it('a new line opens the bubble again; the item handled, the dot goes without a tap', async () => {
      mockItems = [food('Milk', 0), food('Rice', 30)];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      measured(r);
      waitAuto();
      act(() => moodBubble(r).onClose());
      expect(dot(r)).toBe(true);
      mockItems = [food('Milk', 0), food('Eggs', 0), food('Rice', 30)];
      act(() => r.update(<HomeV2Screen />));
      waitAuto();
      expect(said(r).key).toBe('mood:home.mood.today.more');
      act(() => moodBubble(r).onClose());
      expect(dot(r)).toBe(true);
      mockItems = [food('Rice', 30)];
      act(() => r.update(<HomeV2Screen />));
      expect(dot(r)).toBe(false);
      act(() => r.unmount());
    });

    it('a calm line: the bubble only, no dot and no haptic; a tap tells the line first, then the next tap line', async () => {
      flags.holo_guide = true;
      flags.holo_guide_v2 = true;
      mockItems = [food('Milk', 1)];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      measured(r);
      waitAuto();
      expect(said(r)).toMatchObject({ key: 'mood:home.mood.soon.single', icon: 'leaf-outline' });
      act(() => moodBubble(r).onClose());
      expect(dot(r)).toBe(false);
      expect(mockImpact).not.toHaveBeenCalled();
      tap(r);
      expect(holo(r).reaction).toMatchObject({ kind: 'wave' });
      expect(said(r).key).toBe('mood:home.mood.soon.single');
      act(() => moodBubble(r).onClose());
      tap(r);
      expect(moodBubble(r)).toBeUndefined();
      expect(r.root.findAll((n) => n.props.testID === 'home-tap-bubble' && !!n.props.bubble)[0].props.bubble.items[0].key).not.toMatch(/^mood:/);
      expect(mockImpact).not.toHaveBeenCalled();
      act(() => r.unmount());
    });

    it('nothing to say with an empty fridge: no bubble, the header Holo as it always was', async () => {
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      measured(r);
      act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
      expect(moodBubble(r)).toBeUndefined();
      expect(dot(r)).toBe(false);
      expect(holo(r)).toMatchObject({ glowColor: undefined, glowIntensity: 0.8, desaturate: false });
    });

    it('waits while the Home hand tour is showing', async () => {
      mockItems = [food('Milk', 1)];
      useTourStore.setState({ active: { pageId: 'home', stepIds: ['home.holoButton'], index: 0, showIntro: false } as never });
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      measured(r);
      act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
      expect(moodBubble(r)).toBeUndefined();
      act(() => useTourStore.setState({ active: null }));
      waitAuto();
      expect(said(r).key).toBe('mood:home.mood.soon.single');
      act(() => r.unmount());
    });

    it('sleepy after three days away: greyed, dim Holo and the dozed-off line', async () => {
      const today = dayKey(new Date());
      useStreakStore.setState({ lastDay: today, count: 1, days: [addDays(today, -3), today] });
      mockItems = [food('Rice', 30)];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      measured(r);
      waitAuto();
      expect(said(r)).toMatchObject({ key: 'mood:home.mood.sleepy', icon: 'bed-outline' });
      expect(holo(r)).toMatchObject({ glowColor: undefined, glowIntensity: 0.3, desaturate: true });
      act(() => r.unmount());
    });

    const hourToday = (hour: number, minute = 0) => {
      const d = new Date();
      d.setHours(hour, minute, 0, 0);
      return d;
    };

    it('at night Holo is asleep (sleeping art, not grey, cool glow, z z) and the header says good night; his bubble leaves him asleep, a tap wakes him and he tells his awake line without the wave', () => {
      flags.holo_guide = true;
      flags.holo_guide_v2 = true;
      jest.useFakeTimers({ now: hourToday(2) });
      mockItems = [food('Rice', 30)];
      const r = render(<HomeV2Screen />);
      measured(r);
      expect(holo(r)).toMatchObject({ glowColor: '#89D3FF', glowIntensity: 0.3, desaturate: false, asleep: true });
      expect(r.root.findAll((n) => typeof n.props.children === 'string' && n.props.children.startsWith('home.greeting_night')).length).toBeGreaterThan(0);
      waitAuto();
      expect(said(r)).toMatchObject({ key: 'mood:home.mood.asleep', icon: 'moon-outline' });
      expect(holo(r)).toMatchObject({ asleep: true });
      act(() => moodBubble(r).onClose());
      act(() => holoButton(r).props.onPress());
      expect(holo(r)).toMatchObject({ asleep: false, glowColor: undefined, glowIntensity: 1, desaturate: false });
      expect(holo(r).reaction).toBeNull();
      act(() => jest.advanceTimersByTime(WAKE_MS - 1));
      expect(moodBubble(r)).toBeUndefined();
      act(() => jest.advanceTimersByTime(1));
      expect(said(r)).toMatchObject({ key: 'mood:home.mood.glowing', icon: 'sparkles-outline' });
      act(() => moodBubble(r).onClose());
      act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
      expect(moodBubble(r)).toBeUndefined();
      // Leaving Home puts him back to sleep for the next visit; his sleeping line was already told.
      mockFocused = false;
      act(() => r.update(<HomeV2Screen />));
      mockFocused = true;
      act(() => r.update(<HomeV2Screen />));
      expect(holo(r)).toMatchObject({ asleep: true });
      act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
      expect(moodBubble(r)).toBeUndefined();
      act(() => r.unmount());
    });

    it('in the morning he glows brighter and the calm line is the morning greeting', () => {
      jest.useFakeTimers({ now: hourToday(8) });
      mockItems = [food('Rice', 30)];
      const r = render(<HomeV2Screen />);
      measured(r);
      waitAuto();
      expect(said(r)).toMatchObject({ key: 'mood:guide.fallback.morning', icon: 'sunny-outline' });
      expect(holo(r)).toMatchObject({ glowColor: undefined, glowIntensity: 1, desaturate: false, asleep: false });
      expect(r.root.findAll((n) => typeof n.props.children === 'string' && n.props.children.startsWith('home.greeting')).length).toBeGreaterThan(0);
      act(() => r.unmount());
    });

    describe('Holo remembers', () => {
      const { useAuthStore } = require('@/store/useAuthStore');
      const rescued = { id: 'yesterday_rescue', key: 'guide.fallback.yesterday_rescue', params: { item: 'Spinach' }, target: { kind: 'rescue' } };
      const evening = { id: 'evening', key: 'guide.fallback.evening', target: null };
      const remembered = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => n.props.testID === 'home-remember-bubble' && !!n.props.bubble)[0]?.props.bubble;
      const today = () => dayKey(new Date());
      beforeEach(() => {
        flags.holo_guide = true;
        flags.holo_guide_v2 = true;
        mockYesterdayKnown = true;
        mockFallbacks = [rescued, evening];
      });
      afterEach(() => {
        mockYesterdayKnown = false;
        mockFallbacks = [evening];
        delete useAuthStore.getState().user.created_at;
        jest.useRealTimers();
      });

      it("the first quiet visit of the day: the bubble opens by itself with yesterday, then today's next; once a day", () => {
        jest.useFakeTimers({ now: hourToday(9) });
        mockItems = [food('Yogurt', 1), food('Rice', 30)];
        const r = render(<HomeV2Screen />);
        measured(r);
        expect(remembered(r)).toBeUndefined();
        act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS));
        const bubble = remembered(r);
        expect(bubble.items[0]).toMatchObject({ key: 'remember:yesterday_rescue', text: 'guide.fallback.yesterday_rescue|Yogurt', detail: null, arrow: true });
        expect(bubble.footer).toBeNull();
        expect(bubble.autoCloseMs).toBe(6000);
        expect(holo(r).reaction).toBeNull();
        expect(useMoodStore.getState().rememberedDay).toBe(today());
        act(() => bubble.onClose());
        // One bubble by itself per visit: Holo's line waits for a tap.
        act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
        expect(moodBubble(r)).toBeUndefined();
        mockFocused = false;
        act(() => r.update(<HomeV2Screen />));
        mockFocused = true;
        act(() => r.update(<HomeV2Screen />));
        act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
        expect(remembered(r)).toBeUndefined();
        act(() => r.unmount());
      });

      it('nothing from yesterday: the day passes unsaid', () => {
        jest.useFakeTimers({ now: hourToday(9) });
        mockFallbacks = [evening];
        mockItems = [food('Yogurt', 1)];
        const r = render(<HomeV2Screen />);
        measured(r);
        act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
        expect(remembered(r)).toBeUndefined();
        expect(useMoodStore.getState().rememberedDay).toBe(today());
        act(() => r.unmount());
      });

      it('waits while yesterday is still loading, at night, and during a hand tour; never in the first week', () => {
        const opens = () => {
          const r = render(<HomeV2Screen />);
          measured(r);
          act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
          const shown = !!remembered(r);
          act(() => r.unmount());
          return shown;
        };
        mockItems = [food('Rice', 30)];
        jest.useFakeTimers({ now: hourToday(9) });
        mockYesterdayKnown = false;
        expect(opens()).toBe(false);
        mockYesterdayKnown = true;
        jest.useFakeTimers({ now: hourToday(5, 30) });
        expect(opens()).toBe(false);
        jest.useFakeTimers({ now: hourToday(9) });
        useTourStore.setState({ active: { pageId: 'inventory', stepIds: ['x'], index: 0, showIntro: false } as never });
        expect(opens()).toBe(false);
        useTourStore.setState({ active: null });
        useAuthStore.getState().user.created_at = new Date(Date.now() - 2 * 86_400_000).toISOString();
        expect(opens()).toBe(false);
        expect(useMoodStore.getState().rememberedDay).toBeNull();
        delete useAuthStore.getState().user.created_at;
        expect(opens()).toBe(true);
      });
    });

    it("an open check-in after its time: urgent, so the dot stays; the line opens tonight's check-in once the bubble has closed", async () => {
      jest.useFakeTimers({ now: new Date(2026, 10, 4, 20, 0) });
      try {
        mockItems = [food('Rice', 30)];
        useCheckinStore.setState({ userId: 'u1', rows: [], loadedAt: Date.now(), sheetDay: null });
        const r = render(<HomeV2Screen />);
        await act(async () => {});
        measured(r);
        waitAuto();
        expect(said(r)).toMatchObject({ key: 'mood:home.mood.checkin', icon: 'moon-outline' });
        expect(mockImpact).toHaveBeenCalledTimes(1);
        expect(dot(r)).toBe(true);
        act(() => said(r).onPress());
        expect(useCheckinStore.getState().sheetDay).toBeNull();
        act(() => jest.advanceTimersByTime(350));
        expect(useCheckinStore.getState().sheetDay).toBe('2026-11-04');
        act(() => r.unmount());
      } finally {
        useCheckinStore.getState().reset();
      }
    });
  });

  describe('Today with Holo: the day\'s picks (H5)', () => {
    const { dayKey, addDays } = jest.requireActual('@/streak/useStreakStore') as typeof import('@/streak/useStreakStore');
    const today = dayKey(new Date());
    const milk = { id: 'id-milk', name: 'Milk', quantity: 1, location: 'fridge', expiration_date: addDays(today, 1) };
    afterEach(() => {
      delete flags.home_today_picks;
    });

    it('with something ending, shows the item to use first and a recipe with it instead of the rituals', async () => {
      mockItems = [milk];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      expect(r.root.findAll((n) => n.props.testID === 'home-today-item').length).toBeGreaterThan(0);
      expect(r.root.findAll((n) => n.props.testID === 'home-today-recipe').length).toBeGreaterThan(0);
      expect(r.root.findAll((n) => n.props.testID === 'home-rituals').length).toBe(0);
      act(() => r.root.findAll((n) => n.props.testID === 'home-today-item' && typeof n.props.onPress === 'function')[0].props.onPress());
      expect(mockNavigate).toHaveBeenCalledWith('ItemDetail', { itemId: 'id-milk' });
    });

    it('switched off by its flag, the rituals card stays', async () => {
      flags.home_today_picks = false;
      mockItems = [milk];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      expect(r.root.findAll((n) => n.props.testID === 'home-today-item').length).toBe(0);
    });
  });

  describe('Today with Holo', () => {
    // The rituals card; the day's picks (above) are switched off here.
    beforeEach(() => {
      flags.home_today_picks = false;
    });
    afterEach(() => {
      delete flags.home_today_picks;
    });
    const { dayKey, addDays } = jest.requireActual('@/streak/useStreakStore') as typeof import('@/streak/useStreakStore');
    const { useCheckinStore } = jest.requireActual('@/checkin/useCheckinStore') as typeof import('@/checkin/useCheckinStore');
    const { useRitualsStore } = jest.requireActual('@/rituals/useRitualsStore') as typeof import('@/rituals/useRitualsStore');
    const today = dayKey(new Date());
    const food = (name: string, days: number) => ({ id: `id-${name}`, name, quantity: 1, location: 'fridge', expiration_date: addDays(today, days) });
    const holo = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => n.props.testID === 'home-holo' && 'glowIntensity' in n.props)[0].props;
    const row = (r: TestRenderer.ReactTestRenderer, key: string) => r.root.findAll((n) => n.props.testID === `home-rituals-${key}` && 'accessibilityLabel' in n.props)[0];
    const allDone = () => {
      useRitualsStore.getState().markLooked(today);
      mockRescuedToday = 1;
      useCheckinStore.setState({ userId: 'u1', rows: [{ day: today, outcome: 'cooked' }], loadedAt: Date.now(), sheetDay: null });
    };
    beforeEach(() => {
      mockFirstWeekCardOn = false;
      mockRescuedToday = 0;
      useRitualsStore.getState().reset();
    });
    afterEach(() => {
      mockItems = [];
      useCheckinStore.getState().reset();
    });

    it('is a Home block in the widget layout, with no mood line of its own; each card opens its ritual', async () => {
      mockItems = [food('Milk', 1)];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      const host = r.root.findAll((n) => n.props.testID === 'widget-host')[0];
      expect(host.findAll((n) => n.props.testID === 'home-rituals').length).toBeGreaterThan(0);
      expect(r.root.findAll((n) => n.props.testID === 'home-rituals')[0].props.footer).toBeUndefined();
      expect(has(r, 'home-mood')).toBe(false);
      act(() => row(r, 'look').props.onPress());
      expect(mockNavigate).toHaveBeenCalledWith('Inventory', undefined);
      act(() => row(r, 'rescue').props.onPress());
      expect(mockNavigate).toHaveBeenCalledWith('RescueMission');
    });

    it('the cross hides it until the app is opened again; a new day brings it back too', async () => {
      mockItems = [food('Milk', 1)];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      const hide = () => act(() => r.root.findAll((n) => n.props.testID === 'home-rituals-hide' && typeof n.props.onPress === 'function')[0].props.onPress());
      hide();
      expect(useRitualsStore.getState().hiddenDay).toBe(today);
      expect(has(r, 'home-rituals')).toBe(false);
      act(() => useRitualsStore.getState().reopened());
      expect(has(r, 'home-rituals')).toBe(true);
      hide();
      act(() => useRitualsStore.setState({ hiddenDay: addDays(today, -1) }));
      expect(has(r, 'home-rituals')).toBe(true);
    });

    it('three of three already done when Home opens: the card shows "3 of 3"', async () => {
      useRitualsStore.getState().markLooked(today);
      useRitualsStore.setState({ rescued: { owner: 'u1', day: today, count: 1 } });
      mockRescuedToday = 1;
      useCheckinStore.setState({ userId: 'u1', rows: [{ day: today, outcome: 'cooked' }], loadedAt: Date.now(), sheetDay: null });
      mockItems = [food('Milk', 1)];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      expect(has(r, 'home-rituals')).toBe(true);
      for (const key of ['look', 'rescue', 'checkin']) expect(has(r, `home-rituals-${key}-check`)).toBe(true);
    });

    it('one progress card at a time: hidden while the First Week card is showing', async () => {
      mockFirstWeekCardOn = true;
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      expect(has(r, 'home-rituals')).toBe(false);
    });

    describe('Sunday recap', () => {
      const { useRecapStore } = jest.requireActual('@/recap/useRecapStore') as typeof import('@/recap/useRecapStore');
      const recap = { week: { start: '2026-10-26', end: '2026-11-01' }, dinners: 5, stats: { rescued: 2, thrown: 0, kept: 6.4 }, line: { key: 'home.recap.line.calm' }, quiet: false };
      afterEach(() => {
        mockRecap = null;
        useRecapStore.getState().reset();
      });

      it("takes the Today with Holo block's place; opens the jar; Close hides its week", async () => {
        mockRecap = recap;
        mockItems = [food('Milk', 1)];
        const r = render(<HomeV2Screen />);
        await act(async () => {});
        const host = r.root.findAll((n) => n.props.testID === 'widget-host')[0];
        expect(host.findAll((n) => n.props.testID === 'home-recap').length).toBeGreaterThan(0);
        expect(has(r, 'home-rituals')).toBe(false);
        expect(has(r, 'home-mood')).toBe(false);
        const card = r.root.findAll((n) => n.props.testID === 'home-recap' && n.props.onClose)[0].props;
        // One currency across the app (17 Nov): no saved currency or country, English → the app's USD fallback, as Analytics.
        expect(card.currency).toBe('USD');
        act(() => card.onOpenJar());
        expect(mockNavigate).toHaveBeenCalledWith('HolosJar');
        act(() => card.onClose());
        expect(useRecapStore.getState().closedWeek).toBe('2026-10-26');
      });

      it('the First Week card still comes first: no recap while it shows', async () => {
        mockRecap = recap;
        mockFirstWeekCardOn = true;
        const r = render(<HomeV2Screen />);
        await act(async () => {});
        expect(has(r, 'home-recap')).toBe(false);
        expect(has(r, 'home-rituals')).toBe(false);
      });
    });

    it("the check-in row opens tonight's check-in once its time has come", async () => {
      jest.useFakeTimers({ now: new Date(2026, 10, 5, 20, 0) });
      try {
        useCheckinStore.setState({ userId: 'u1', rows: [], loadedAt: Date.now(), sheetDay: null });
        const r = render(<HomeV2Screen />);
        await act(async () => {});
        act(() => row(r, 'checkin').props.onPress());
        expect(useCheckinStore.getState().sheetDay).toBe('2026-11-05');
        act(() => r.unmount());
      } finally {
        jest.useRealTimers();
      }
    });

    it('all three done: Holo glows, his line still saying what ends soon', async () => {
      jest.useFakeTimers({ now: AFTERNOON });
      try {
        allDone();
        mockItems = [food('Milk', 1)];
        const r = render(<HomeV2Screen />);
        await act(async () => {});
        for (const key of ['look', 'rescue', 'checkin']) expect(has(r, `home-rituals-${key}-check`)).toBe(true);
        expect(holo(r)).toMatchObject({ glowColor: undefined, glowIntensity: 1 });
        const ring = r.root.findAll((n) => n.props.testID === 'home-holo-ring' && n.instance)[0];
        ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(300, 50, 46, 46);
        act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS));
        expect(r.root.findAll((n) => n.props.testID === 'home-mood-bubble' && !!n.props.bubble)[0].props.bubble.items[0].key).toBe('mood:home.mood.soon.single');
        act(() => r.unmount());
      } finally {
        jest.useRealTimers();
      }
    });

    it('a ritual turning done: its circle pops, the header Holo bounces once, one light tap; what was already done stays quiet', async () => {
      mockImpact.mockClear();
      useRitualsStore.getState().markLooked(today);
      mockItems = [food('Milk', 1)];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      const card = () => r.root.findAll((n) => 'rituals' in n.props && 'onCheckin' in n.props)[0].props;
      expect(card().celebrate).toBeNull();
      expect(holo(r).reaction).toBeNull();
      useCheckinStore.setState({ userId: 'u1', rows: [{ day: today, outcome: 'cooked' }], loadedAt: Date.now(), sheetDay: null });
      await act(async () => {});
      expect(card().celebrate).toEqual({ key: 'checkin', id: 1 });
      expect(holo(r).reaction).toMatchObject({ kind: 'bounce' });
      expect(mockImpact).toHaveBeenCalledTimes(1);
      expect(mockImpact).toHaveBeenCalledWith('light');
      await act(async () => {});
      expect(mockImpact).toHaveBeenCalledTimes(1);
    });

    it("the third ritual: after its pop Holo glows over the page with the day's line; a tap closes; never twice the same day", async () => {
      jest.useFakeTimers({ now: AFTERNOON });
      try {
        const glow = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => n.props.testID === 'holo-glow' && !!n.props.glow)[0]?.props.glow;
        const checkin = (rows: { day: string; outcome: string }[]) => useCheckinStore.setState({ userId: 'u1', rows, loadedAt: Date.now(), sheetDay: null });
        useRitualsStore.getState().markLooked(today);
        mockRescuedToday = 1;
        mockItems = [food('Milk', 1)];
        const r = render(<HomeV2Screen />);
        await act(async () => {});
        act(() => checkin([{ day: today, outcome: 'cooked' }]));
        await act(async () => {});
        expect(glow(r)).toBeUndefined();
        act(() => jest.advanceTimersByTime(800));
        expect(glow(r)).toMatchObject({ visible: true, rank: 'apprentice', line: { key: 'home.rituals.glow.line.rescued' } });
        expect(useRitualsStore.getState().glowDay).toBe(today);
        expect(has(r, 'home-rituals')).toBe(true);
        act(() => glow(r).onClose());
        expect(glow(r)).toBeUndefined();
        // Three of three and Holo has glowed: the card steps aside until the app is opened again.
        expect(has(r, 'home-rituals')).toBe(false);
        act(() => useRitualsStore.getState().reopened());
        expect(has(r, 'home-rituals')).toBe(true);
        act(() => useRitualsStore.getState().stepAside(today));
        act(() => checkin([]));
        await act(async () => {});
        act(() => checkin([{ day: today, outcome: 'cooked' }]));
        await act(async () => {});
        act(() => jest.advanceTimersByTime(800));
        expect(glow(r)).toBeUndefined();
        act(() => r.unmount());
      } finally {
        jest.useRealTimers();
      }
    });

    it('all three done with an item ending today: Holo stays watchful', async () => {
      allDone();
      mockItems = [food('Milk', 0)];
      const r = render(<HomeV2Screen />);
      await act(async () => {});
      for (const key of ['look', 'rescue', 'checkin']) expect(has(r, `home-rituals-${key}-check`)).toBe(true);
      expect(holo(r)).toMatchObject({ glowColor: '#F5C156', glowIntensity: 0.8 });
    });
  });

  it('greets by local hour', () => {
    expect(timeOfDayKey(6)).toBe('morning');
    expect(timeOfDayKey(12)).toBe('afternoon');
    expect(timeOfDayKey(18)).toBe('evening');
  });
});

describe('Coach Line: the trainer once on Home', () => {
  const { HomeV2Screen } = jest.requireActual('../HomeV2Screen') as typeof import('../HomeV2Screen');
  const { useWidgetLayoutStore } = jest.requireActual('@/widgets/useWidgetLayoutStore') as typeof import('@/widgets/useWidgetLayoutStore');
  const withCoach = (on: boolean) => useWidgetLayoutStore.setState({ layout: [{ widget_key: 'coach', size: 'large', position: 0, enabled: on }] });

  beforeEach(() => {
    flags.coach_space = false;
    mockTrainer = { name: 'Mariia', line: 'Hi', unread: 0, action: null };
    withCoach(true);
  });
  afterEach(() => {
    mockTrainer = null;
  });

  it('hides the Sharing row while the YOUR TRAINER card is on Home', () => {
    flags.coach_line = true;
    expect(has(render(<HomeV2Screen />), 'trainer-home-pill')).toBe(false);
  });

  it('keeps the Sharing row when the Coach block is off Home or there is no trainer card', () => {
    flags.coach_line = true;
    withCoach(false);
    expect(has(render(<HomeV2Screen />), 'trainer-home-pill')).toBe(true);
    withCoach(true);
    mockTrainer = null;
    expect(has(render(<HomeV2Screen />), 'trainer-home-pill')).toBe(true);
  });

  it('keeps the Sharing row with coach_line off', () => {
    flags.coach_line = false;
    expect(has(render(<HomeV2Screen />), 'trainer-home-pill')).toBe(true);
  });
});
