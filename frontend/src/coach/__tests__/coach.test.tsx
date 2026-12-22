/**
 * Coach space (coach_space): progress figures from the phone, the Home Coach
 * card in place of the Legram card (also with academy_v2 off), the pinned
 * widgets, the four tabs in preview, the workout ticks, and that weight is
 * sent only while it is shared.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), canGoBack: jest.fn(() => true) };
let mockParams: Record<string, unknown> | undefined;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  useIsFocused: () => true,
  createNavigationContainerRef: () => ({ isReady: () => false, navigate: () => undefined }),
}));
jest.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: () => undefined },
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#999', deepTurquoise: '#32C0B5', luxuryBlack: '#000', card: '#111', cardBorder: '#222', surface: '#121212' } }),
}));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/SegmentedTabs', () => ({
  SegmentedTabs: ({ tabs, onChange, testID }: { tabs: { key: string }[]; onChange: (k: string) => void; testID: string }) => {
    const { View } = require('react-native');
    return tabs.map((x) => <View key={x.key} testID={`${testID}-${x.key}`} onPress={() => onChange(x.key)} />);
  },
}));
const mockSheet: { onClose?: () => void } = {};
jest.mock('@/screens/activity/LogWeightSheet', () => ({
  LogWeightSheet: ({ onClose }: { onClose: () => void }) => {
    mockSheet.onClose = onClose;
    return null;
  },
}));
jest.mock('@/screens/activity/parts', () => ({
  num: (s: string) => (s.trim() === '' ? null : Number(s)),
  Field: ({ value, onChange, testID }: { value: string; onChange: (v: string) => void; testID: string }) => {
    const { TextInput } = require('react-native');
    return <TextInput value={value} onChangeText={onChange} testID={testID} />;
  },
}));
jest.mock('@/widgets/WidgetFrame', () => ({
  WidgetFrame: ({ children, status, testID, onPress }: { children: React.ReactNode; status: string; testID: string; onPress: () => void }) => {
    const { View } = require('react-native');
    return (
      <View testID={testID} status={status} onPress={onPress}>
        {status === 'data' ? children : null}
      </View>
    );
  },
}));
jest.mock('@/kcal/useKcalStore', () => ({ useKcalStore: (sel: (s: unknown) => unknown) => sel({ goal: null }) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: Object.assign((sel: (s: unknown) => unknown) => sel({ session: { access_token: 't' } }), { getState: () => ({ session: { access_token: 't' } }) }) }));
let mockCoachOn = true;
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => (k === 'coach_space' ? mockCoachOn : false) }));
jest.mock('@/academy/v2', () => ({ useAcademyV2: () => false }));
jest.mock('@/academy/useAcademyStore', () => ({ useAcademyStore: (sel: (s: unknown) => unknown) => sel({ state: null, pending: [] }) }));
jest.mock('@/academy/api', () => ({ fetchStreak: jest.fn(async () => ({ ok: true, data: { days: 1 } })) }));
jest.mock('@/academy/poses', () => ({ poseArt: () => 1 }));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => false }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(async () => undefined), NotificationFeedbackType: { Success: 'success' } }));
jest.mock('@/components/shopping/BudgetRing', () => ({ BudgetRing: () => null }));
const mockThread = jest.fn(async () => ({ link: { trainerName: 'Anna' }, unreadCount: 2, messages: [] }));
const mockAccept = jest.fn(async () => ({ ok: true }));
jest.mock('@/services/trainerApi', () => ({ fetchTrainerThread: () => mockThread(), acceptPlan: (id: string) => mockAccept(id) }));
jest.mock('@/coach/api', () => ({
  fetchCoachToday: jest.fn(),
  fetchCoachWeek: jest.fn(async () => ({ ok: false, code: 'X' })),
  fetchCoachProgress: jest.fn(async () => ({ ok: false, code: 'X' })),
  fetchCoachWorkout: jest.fn(),
  fetchCoachMissing: jest.fn(),
  postCoachMissing: jest.fn(),
  postCoachSet: jest.fn(async () => ({ ok: true, data: {} })),
  postCoachDone: jest.fn(async () => ({ ok: true, data: {} })),
  postCoachWeight: jest.fn(async () => ({ ok: true, data: {} })),
  coachKey: () => 'coach-key-123456',
}));

import { checkInsThisWeek, clock, dayState, doneDays, localWorkoutStats, nextLine, plannedThisWeek, progressRing, weightLine, weightSummary } from '../progress';
import { previewCoach, previewWorkout } from '../preview';
import { useCoachStore } from '../useCoachStore';
import { useWeightLog } from '@/health/weightLog';
import { TrainerWidgetCard, useTrainerWidget } from '@/components/academy/home/AcademyHomeWidgets';
import { CoachHomeCardView, useCoachHome } from '@/components/coach/CoachHomeCard';
import { isFeatureEnabled } from '@/services/featureFlags';
import { CoachMealsWidget, CoachProgressWidget, CoachWorkoutWidget } from '@/widgets/widgets/CoachWidgets';
import { CoachSpaceScreen } from '@/screens/coach/CoachSpaceScreen';
import { CoachAction, parts } from '@/components/coach/CoachParts';
import { CoachRing, PhotoChip, WeekDots, WeightChart } from '@/components/coach/CoachVisuals';
import { Circle, Path, Stop } from 'react-native-svg';
import { intlLocale } from '@/i18n/intlLocale';
import { StyleSheet, Text } from 'react-native';
import { CoachWorkoutScreen } from '@/screens/coach/CoachWorkoutScreen';

const mockApi = jest.requireMock('@/coach/api') as Record<string, jest.Mock>;
const t = (k: string) => k;
const TODAY = '2026-11-12';

let tree: TestRenderer.ReactTestRenderer;
const render = async (el: React.ReactElement) => {
  await act(async () => {
    tree = TestRenderer.create(el);
  });
};
const has = (id: string) => tree.root.findAll((n) => n.props?.testID === id).length > 0;
const press = async (id: string) => {
  await act(async () => {
    await tree.root.findAll((n) => n.props?.testID === id && typeof n.props.onPress === 'function')[0].props.onPress();
  });
};
const texts = () =>
  tree.root
    .findAll((n) => typeof n.props?.children === 'string')
    .map((n) => n.props.children as string);

beforeEach(() => {
  jest.clearAllMocks();
  mockCoachOn = true;
  mockParams = undefined;
  useCoachStore.getState().reset();
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] }).setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => jest.useRealTimers());

describe('progress on the phone', () => {
  it('latest, change over 4 weeks, 8 weekly rows, check-ins this week', () => {
    const entries = [
      { date: '2026-10-10', kg: 71 },
      { date: '2026-10-14', kg: 70.6 },
      { date: '2026-11-10', kg: 69.9 },
      { date: '2026-11-11', kg: 69.8 },
    ];
    const w = weightSummary(entries, TODAY);
    expect(w.latest).toEqual({ date: '2026-11-11', kg: 69.8 });
    expect(w.change4w).toBe(-0.8);
    expect(w.weeks).toHaveLength(8);
    expect(w.weeks[7]).toEqual({ from: '2026-11-09', kg: 69.8 });
    expect(w.weeks[0].from).toBe('2026-09-21');
    expect(weightSummary([], TODAY)).toMatchObject({ latest: null, change4w: null });
    expect(checkInsThisWeek(entries, [{ date: '2026-11-11' }, { date: '2026-11-11' }, { date: '2026-11-01' }], TODAY)).toBe(3);
  });

  it('chart points and the change over the weeks shown; nothing to compare with one week', () => {
    const w = weightSummary([{ date: '2026-09-22', kg: 69.6 }, { date: '2026-11-10', kg: 68.2 }], TODAY);
    expect(weightLine(w.weeks)).toEqual({ points: [{ index: 0, kg: 69.6 }, { index: 7, kg: 68.2 }], change: -1.4, weeks: 7 });
    expect(weightLine(weightSummary([{ date: '2026-11-10', kg: 68.2 }], TODAY).weeks)).toEqual({ points: [{ index: 7, kg: 68.2 }], change: null, weeks: null });
  });

  it('done days this week, dated training days, rest-day line, state', () => {
    const d = previewCoach(t, TODAY);
    expect([...doneDays(d.week)]).toEqual(['2026-11-09', '2026-11-10']);
    expect(plannedThisWeek(d.week)).toBe(3);
    const tt = (k: string, o?: Record<string, unknown>) => `${k}${JSON.stringify(o)}`;
    expect(nextLine(tt, 'en', { title: 'Upper body', date: '2026-11-13' })).toBe('coach.rest.next_day{"title":"Upper body","day":"Friday"}');
    expect(nextLine(tt, 'en', { title: 'Upper body', date: '2026-11-13' }, 'short')).toBe('coach.rest.next_day{"title":"Upper body","day":"Fri"}');
    expect(nextLine(tt, 'en', { title: 'Upper body', date: null })).toBe('coach.rest.next{"title":"Upper body"}');
    expect(nextLine(tt, 'en', null)).toBeNull();
    expect(dayState(d.today)).toBe('workout');
    expect(dayState(previewCoach(t, TODAY, { rest: true }).today)).toBe('rest');
    expect(dayState(previewCoach(t, TODAY, { empty: true }).today)).toBe('none');
  });

  it('preview workout stats: time from the first set, kg × reps, nothing without weights', () => {
    const at = Date.parse(`${TODAY}T10:00:00Z`);
    expect(localWorkoutStats([{ kg: 12, reps: 12, at }, { kg: 20, reps: 10, at: at + 60_000 }], at + 2_480_000)).toEqual({ sets: 2, kgLifted: 344, seconds: 2480 });
    expect(localWorkoutStats([{ kg: null, reps: 12, at }], at)).toEqual({ sets: 1, kgLifted: null, seconds: 0 });
    expect(localWorkoutStats([], at)).toEqual({ sets: 0, kgLifted: null, seconds: null });
    expect([clock(0), clock(42), clock(2480), clock(3920)]).toEqual(['0:00', '0:42', '41:20', '1:05:20']);
  });
});

describe('Home Coach card', () => {
  // Home's Coach block (HomeV2Screen): the Coach card with coach_space on, else the Legram card.
  const CoachBlock = () => {
    const d = useCoachHome(isFeatureEnabled('coach_space'));
    const trainer = useTrainerWidget();
    if (d) return <CoachHomeCardView d={d} onOpen={() => mockNav.navigate('CoachSpace', { tab: 'today' })} onStart={(dayId) => mockNav.navigate('CoachWorkout', { dayId })} />;
    return trainer ? <TrainerWidgetCard w={trainer} onOpen={() => mockNav.navigate('TrainerThread')} /> : null;
  };
  const linked = () => {
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: { trainerName: 'Anna', sharesWeight: false }, today: previewCoach(t, TODAY).today } });
  };

  it('shows with coach_space on and academy_v2 off: workout, meals, unread; opens the Coach space and starts the workout', async () => {
    linked();
    await render(<CoachBlock />);
    expect(has('home-coach-card')).toBe(true);
    expect(has('home-academy-trainer')).toBe(false);
    expect(texts()).toContain('coach.home.today{"title":"coach.preview.workout"}');
    expect(texts()).toContain('coach.home.meals{"count":3,"title":"coach.preview.meal_oats"}');
    expect(has('home-coach-unread')).toBe(true);
    await press('home-coach-space');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('CoachSpace', { tab: 'today' });
    await press('home-coach-start');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('CoachWorkout', { dayId: 'preview-day-1' });
  });

  it('is never empty: a rest day with the next workout, or no plan yet', async () => {
    const rest = previewCoach(t, TODAY, { rest: true });
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: rest.link, today: rest.today } });
    await render(<CoachBlock />);
    expect(has('home-coach-rest')).toBe(true);
    expect(has('home-coach-start')).toBe(false);
    expect(texts()).toContain('coach.rest.title');
    expect(texts().some((s) => s.startsWith('coach.rest.next_day{"title":"coach.preview.workout_2","day":"Saturday"}'))).toBe(true);
    const none = previewCoach(t, TODAY, { empty: true });
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: none.link, today: none.today } });
    useCoachStore.getState().reset();
    await render(<CoachBlock />);
    expect(has('home-coach-none')).toBe(true);
    expect(texts()).toContain('coach.none.title{"name":"coach.preview.trainer_name"}');
  });

  it('renders nothing without a trainer, and nothing at all with the flag off', async () => {
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: null } });
    await render(<CoachBlock />);
    expect(has('home-coach-card')).toBe(false);
    mockCoachOn = false;
    useCoachStore.getState().reset();
    await render(<CoachBlock />);
    expect(tree.toJSON()).toBeNull();
  });
});

describe('pinned widgets', () => {
  it('a day with no meals shows the plated dish and the line, never a bare card', async () => {
    const d = previewCoach(t, TODAY);
    await render(<CoachMealsWidget size="small" data={{ today: { ...d.today!, meals: [] }, progress: d.progress }} />);
    expect(has('widget-coach-meals-plate')).toBe(true);
    expect(texts()).toContain('coach.today.no_meals');
    expect(has('widget-coach-meals-first')).toBe(false);
  });

  it('show seeded data and open their tab', async () => {
    const d = previewCoach(t, TODAY);
    await render(
      <>
        <CoachWorkoutWidget size="small" data={{ today: d.today, progress: d.progress }} />
        <CoachMealsWidget size="small" data={{ today: d.today, progress: d.progress }} />
        <CoachProgressWidget size="small" data={{ today: d.today, progress: d.progress, week: d.week, weighIns: d.weighIns }} />
      </>,
    );
    const ring = progressRing(d.week, d.progress);
    expect(ring).toMatchObject({ kind: 'week', total: 3 });
    expect(texts()).toEqual(expect.arrayContaining(['coach.preview.workout', 'coach.preview.meal_oats', 'coach.progress.kg{"kg":"68.2"}', 'coach.progress.kg{"kg":"−1.4"}', `${ring.n}/3`]));
    expect(texts()).not.toContain('2/8');
    expect(texts().some((s) => s.includes('/ 3') || s.includes('min'))).toBe(false);
    await press('widget-coach-progress');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('CoachSpace', { tab: 'progress' });
    expect(mockApi.fetchCoachToday).not.toHaveBeenCalled();
  });

  it('progress ring: the number the Progress tab shows; hidden when the week is not known', async () => {
    const d = previewCoach(t, TODAY);
    expect(progressRing(null, d.progress)).toMatchObject({ kind: 'plan', n: d.progress!.planDone, total: d.progress!.planTotal });
    expect(progressRing(null, null)).toEqual({ n: 0, total: null, share: 0, kind: 'count' });
    await render(<CoachProgressWidget size="small" data={{ today: d.today, progress: d.progress, weighIns: d.weighIns }} />);
    expect(has('widget-coach-progress-ring')).toBe(false);
    expect(texts()).toContain('coach.progress.kg{"kg":"68.2"}');

    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: d.link, today: d.today } });
    mockApi.fetchCoachProgress.mockResolvedValue({ ok: true, data: { progress: d.progress } });
    await render(<CoachProgressWidget size="small" />);
    expect(mockApi.fetchCoachWeek).toHaveBeenCalledWith(TODAY);
    expect(useCoachStore.getState().weekKnown).toBe(false);
    expect(has('widget-coach-progress-ring')).toBe(false);

    mockApi.fetchCoachWeek.mockResolvedValueOnce({ ok: true, data: { week: d.week } });
    await act(async () => {
      await useCoachStore.getState().load(true);
    });
    expect(useCoachStore.getState().weekKnown).toBe(true);
    expect(has('widget-coach-progress-ring')).toBe(true);
    expect(texts()).toContain(`${progressRing(d.week, d.progress).n}/3`);
  });

  it('rest day and no plan: Legram and one line, never empty', async () => {
    const rest = previewCoach(t, TODAY, { rest: true });
    const none = previewCoach(t, TODAY, { empty: true });
    await render(
      <>
        <CoachWorkoutWidget size="small" data={{ today: rest.today, progress: rest.progress }} />
        <CoachWorkoutWidget size="small" data={{ today: none.today, progress: none.progress }} />
      </>,
    );
    expect(has('widget-coach-workout-rest')).toBe(true);
    expect(has('widget-coach-workout-none')).toBe(true);
    expect(texts()).toEqual(expect.arrayContaining(['coach.rest.short', 'coach.none.short']));
  });

  it('without a trainer they are empty', async () => {
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: null } });
    await render(<CoachWorkoutWidget size="small" />);
    expect(tree.root.findAll((n) => n.props.testID === 'widget-coach-workout')[0].props.status).toBe('empty');
  });
});

describe('Coach space', () => {
  it('preview: four tabs, Add to my week, a meal\'s Add to list and the Plan missing list send nothing', async () => {
    mockParams = { preview: true };
    await render(<CoachSpaceScreen />);
    expect(has('coach-tab-today')).toBe(true);
    expect(has('coach-today-photo')).toBe(true);
    expect(texts()).toContain('coach.workout.exercises{"count":2} · coach.today.starts_with{"title":"coach.preview.exercise_squat"}');
    expect(has('coach-today-checkin')).toBe(false);
    expect(has('coach-today-missing')).toBe(false);
    await press('coach-today-add-week');
    expect(mockAccept).not.toHaveBeenCalled();
    expect(texts()).toContain('coach.notice.added_week');
    expect(texts()).toContain('coach.slot.dinner · coach.today.missing{"count":1}');
    expect(has('coach-meal-0-add')).toBe(false);
    await press('coach-meal-2-add');
    expect(mockApi.postCoachMissing).not.toHaveBeenCalled();
    expect(texts()).toContain('coach.notice.added_list{"count":1}');
    expect(has('coach-meal-2-add')).toBe(false);
    await press('coach-tabs-plan');
    await press('coach-plan-missing-find');
    expect(has('coach-plan-missing-find-confirm')).toBe(true);
    await press('coach-plan-missing-find-add');
    expect(mockApi.postCoachMissing).not.toHaveBeenCalled();
    for (const tab of ['progress', 'messages']) {
      await press(`coach-tabs-${tab}`);
      expect(has(`coach-tab-${tab}`)).toBe(true);
    }
    const shown = [...new Set(texts().filter((s) => s.startsWith('coach.preview.message_')))];
    expect(shown).toEqual(['coach.preview.message_3', 'coach.preview.message_2', 'coach.preview.message_1']);
    expect(mockApi.fetchCoachToday).not.toHaveBeenCalled();
  });

  it('preview Today on a rest day and with no plan: Legram instead of the workout', async () => {
    mockParams = { preview: true, previewState: 'rest' };
    await render(<CoachSpaceScreen />);
    expect(has('coach-today-rest')).toBe(true);
    expect(has('coach-today-photo')).toBe(false);
    mockParams = { preview: true, previewState: 'empty' };
    await render(<CoachSpaceScreen />);
    expect(has('coach-today-none')).toBe(true);
    expect(texts()).toContain('coach.none.title{"name":"coach.preview.trainer_name"}');
  });

  it('preview Progress: weight, change, chart, ring, week dots and the check-in; one decimal; no meals ring', async () => {
    mockParams = { preview: true, tab: 'progress' };
    await render(<CoachSpaceScreen />);
    expect(texts()).toContain('68.2');
    expect(texts()).toContain('coach.progress.change_weeks{"kg":"−1.4","count":7}');
    for (const id of ['coach-progress-chart', 'coach-progress-ring', 'coach-progress-checkin', 'coach-progress-dots-2026-11-09-done', 'coach-progress-dots-2026-11-10-done', 'coach-progress-dots-2026-11-12'])
      expect(has(id)).toBe(true);
    expect(texts()).toContain('coach.progress.of_week{"total":3}');
    for (const s of texts().filter((x) => x.includes('"kg":"'))) expect(s).toMatch(/"kg":"[−+]?\d+\.\d"/);
    expect(texts()).toContain('coach.checkin.latest{"kg":"68.2"}');
    expect(texts().some((s) => s.includes('meal'))).toBe(false);
    expect(has('coach-progress-ring-n')).toBe(true);
    expect(texts()).not.toContain('coach.progress.first_session');
  });

  it('eyebrows are the muted eyebrow colour on every tab, never turquoise', async () => {
    mockParams = { preview: true };
    await render(<CoachSpaceScreen />);
    const seen = new Set<string>();
    for (const tab of ['today', 'plan', 'progress', 'messages']) {
      await press(`coach-tabs-${tab}`);
      for (const n of tree.root.findAllByType(Text)) {
        const s = StyleSheet.flatten(n.props.style) ?? {};
        if (s.letterSpacing !== parts.eyebrow.letterSpacing || typeof n.props.children !== 'string') continue;
        seen.add(n.props.children);
        expect(s.color).toBe('#999');
      }
    }
    expect(seen).toContain('COACH.EYEBROW');
    expect(seen).toContain('COACH.CHECKIN.EYEBROW');
  });

  it('turquoise only in the allowed places on every tab', async () => {
    // The selected tab is turquoise too; SegmentedTabs is mocked in this file.
    const allowed = (n: TestRenderer.ReactTestInstance): string | null => {
      for (let p: TestRenderer.ReactTestInstance | null = n; p; p = p.parent) {
        if (p.type === CoachAction && !p.props.secondary) return 'primary button';
        if (p.type === CoachRing) return 'ring progress';
        if (p.type === WeekDots) return n.props?.testID?.endsWith('-done') ? 'week dots done' : 'week dots today';
        if (p.type === PhotoChip) return 'Today chip dot';
        if (p.type === WeightChart) return n.type === Circle ? 'latest weight point' : null;
      }
      return null;
    };
    mockParams = { preview: true };
    await render(<CoachSpaceScreen />);
    const seen = new Set<string>();
    for (const tab of ['today', 'plan', 'progress', 'messages']) {
      await press(`coach-tabs-${tab}`);
      for (const n of tree.root.findAll((x) => typeof x.props?.onLayout === 'function' && x.props.style?.height === 120)) {
        await act(async () => n.props.onLayout({ nativeEvent: { layout: { width: 300, height: 120 } } }));
      }
      for (const n of tree.root.findAll(() => true)) {
        const s = (StyleSheet.flatten(n.props?.style) ?? {}) as Record<string, unknown>;
        const turquoise = [s.color, s.backgroundColor, s.borderColor, n.props?.stroke, n.props?.fill, n.props?.stopColor, n.props?.color].includes('#32C0B5');
        if (turquoise) seen.add(allowed(n) ?? `not allowed: ${String((n.type as { name?: string }).name ?? n.type)} on ${tab}`);
      }
    }
    expect([...seen].sort()).toEqual(['Today chip dot', 'latest weight point', 'primary button', 'ring progress', 'week dots done', 'week dots today']);
  });

  describe('weight chart', () => {
    const chart = async (points: { index: number; kg: number }[]) => {
      await render(<WeightChart points={points} slots={8} labels={['a', 'b', 'c']} />);
      const box = tree.root.findAll((n) => typeof n.props?.onLayout === 'function')[0];
      await act(async () => box.props.onLayout({ nativeEvent: { layout: { width: 300, height: 120 } } }));
      const dot = tree.root.findByType(Circle).props;
      return { cx: Number(dot.cx), cy: Number(dot.cy), paths: tree.root.findAll((n) => n.type === Path), stops: tree.root.findAll((n) => n.type === Stop) };
    };

    it('spans the full width from the first weigh-in shown', async () => {
      const { cx, paths } = await chart([{ index: 5, kg: 70.4 }, { index: 6, kg: 70 }, { index: 7, kg: 69.2 }]);
      expect(paths[1].props.d.startsWith('M6.0,')).toBe(true);
      expect(cx).toBeCloseTo(294);
    });

    it('pads the kg range by 10%, at least 0.5 kg each side', async () => {
      // 1 kg range: 0.5 kg each side, so 69 kg sits a quarter up from the bottom.
      expect((await chart([{ index: 6, kg: 70 }, { index: 7, kg: 69 }])).cy).toBeCloseTo(6 + 0.75 * 108);
      // 10 kg range: 1 kg each side.
      expect((await chart([{ index: 6, kg: 80 }, { index: 7, kg: 70 }])).cy).toBeCloseTo(6 + (11 / 12) * 108);
    });

    it('one point keeps the fixed axis and the single-point view', async () => {
      const { cx, cy, paths } = await chart([{ index: 7, kg: 70 }]);
      expect(cx).toBeCloseTo(294);
      expect(cy).toBeCloseTo(114);
      expect(paths).toHaveLength(0);
    });

    it('a thin graphite line at 70% and a light fill fading to nothing; the latest point turquoise', async () => {
      const { paths, stops } = await chart([{ index: 6, kg: 70 }, { index: 7, kg: 69 }]);
      expect(paths[1].props).toMatchObject({ stroke: '#eee', strokeOpacity: 0.7, strokeWidth: 1.5 });
      expect(stops.map((s) => [s.props.stopColor, s.props.stopOpacity])).toEqual([['#eee', 0.08], ['#eee', 0]]);
      expect(tree.root.findByType(Circle).props.stroke).toBe('#32C0B5');
    });

    it('Progress labels the axis from the first weigh-in shown', async () => {
      const d = previewCoach(t, TODAY);
      useWeightLog.getState().reset();
      useWeightLog.getState().add('2026-11-03', 70.4);
      useWeightLog.getState().add(TODAY, 70.1);
      mockParams = { tab: 'progress' };
      mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: d.link, today: d.today } });
      mockApi.fetchCoachMissing.mockResolvedValue({ ok: false, code: 'X' });
      await render(<CoachSpaceScreen />);
      const fmt = (date: string) => new Intl.DateTimeFormat(intlLocale('en'), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
      expect(tree.root.findByType(WeightChart).props.labels).toEqual([fmt('2026-11-02'), '', fmt('2026-11-09')]);
    });
  });

  it('Progress with no sessions: an empty ring with no 0 and one muted first-session line', async () => {
    const d = previewCoach(t, TODAY);
    mockParams = { tab: 'progress' };
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: d.link, today: d.today } });
    mockApi.fetchCoachMissing.mockResolvedValue({ ok: false, code: 'X' });
    mockApi.fetchCoachWeek.mockResolvedValue({ ok: false, code: 'X' });
    mockApi.fetchCoachProgress.mockResolvedValue({ ok: true, data: { progress: { workoutsThisWeek: 0, planDone: 0, planTotal: 0 } } });
    await render(<CoachSpaceScreen />);
    expect(has('coach-progress-ring')).toBe(true);
    expect(has('coach-progress-ring-n')).toBe(false);
    expect(texts()).not.toContain('0');
    const sub = tree.root.findAll((n) => n.props?.testID === 'coach-progress-ring-sub' && n.type === Text)[0];
    expect(sub.props.children).toBe('coach.progress.first_session');
    expect(StyleSheet.flatten(sub.props.style).color).toBe('#eee');
    expect(has('coach-progress-weight')).toBe(true);
  });

  it('live: Add to my week accepts the pending plan; a meal\'s Add to list posts that meal only', async () => {
    const d = previewCoach(t, TODAY, { pending: true });
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: d.link, today: d.today } });
    mockApi.fetchCoachMissing.mockResolvedValue({ ok: true, data: { names: ['Salmon'], bySlot: { dinner: ['Salmon'] } } });
    mockApi.postCoachMissing.mockResolvedValue({ ok: true, data: { added: ['Salmon'] } });
    await render(<CoachSpaceScreen />);
    expect(mockApi.fetchCoachMissing).toHaveBeenCalledWith(TODAY, TODAY);
    await press('coach-today-add-week');
    expect(mockAccept).toHaveBeenCalledWith('preview-plan');
    expect(has('coach-meal-1-add')).toBe(false);
    await press('coach-meal-2-add');
    expect(mockApi.postCoachMissing).toHaveBeenCalledWith(TODAY, TODAY, 'coach-key-123456', 'dinner');
    expect(texts()).toContain('coach.notice.added_list{"count":1}');
  });

  it('weight: today\'s weigh-in is sent after the sheet closes only while weight is shared', async () => {
    const d = previewCoach(t, TODAY);
    useWeightLog.getState().reset();
    useWeightLog.getState().add(TODAY, 70.2);
    mockParams = { tab: 'progress' };
    mockApi.fetchCoachMissing.mockResolvedValue({ ok: false, code: 'X' });
    for (const sharesWeight of [false, true]) {
      mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: { ...d.link, sharesWeight }, today: d.today } });
      await render(<CoachSpaceScreen />);
      await press('coach-checkin-weight');
      await act(async () => mockSheet.onClose!());
    }
    expect(mockApi.postCoachWeight).toHaveBeenCalledTimes(1);
    expect(mockApi.postCoachWeight).toHaveBeenCalledWith(TODAY, 70.2, 'coach-key-123456');
  });

  it('not linked: one Connect action and no tabs', async () => {
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: null } });
    mockApi.fetchCoachMissing.mockResolvedValue({ ok: false, code: 'X' });
    await render(<CoachSpaceScreen />);
    expect(has('coach-not-linked')).toBe(true);
    expect(has('coach-tabs-today')).toBe(false);
  });

  it('flag off on the server: one calm waiting line, no error, no retry, no tabs; it opens on the next focus once on', async () => {
    mockApi.fetchCoachToday.mockResolvedValue({ ok: false, code: 'FEATURE_DISABLED' });
    mockApi.fetchCoachMissing.mockResolvedValue({ ok: false, code: 'FEATURE_DISABLED' });
    await render(<CoachSpaceScreen />);
    expect(has('coach-off')).toBe(true);
    expect(texts()).toContain('coach.empty.waiting');
    expect(texts()).not.toContain('coach.empty.failed');
    expect(has('coach-retry')).toBe(false);
    expect(has('coach-tabs-today')).toBe(false);

    const d = previewCoach(t, TODAY, { empty: true });
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: d.link, today: d.today } });
    mockApi.fetchCoachMissing.mockResolvedValue({ ok: true, data: { names: [] } });
    await render(<CoachSpaceScreen />);
    expect(has('coach-off')).toBe(false);
    expect(has('coach-today-none')).toBe(true);
  });

  it('waiting state (coach_space off): back goes back, or to Home when there is nothing underneath', async () => {
    mockCoachOn = false;
    mockApi.fetchCoachToday.mockResolvedValue({ ok: false, code: 'FEATURE_DISABLED' });
    mockApi.fetchCoachMissing.mockResolvedValue({ ok: false, code: 'FEATURE_DISABLED' });
    await render(<CoachSpaceScreen />);
    expect(has('coach-off')).toBe(true);

    await press('coach-back');
    expect(mockNav.goBack).toHaveBeenCalledTimes(1);
    expect(mockNav.popTo).not.toHaveBeenCalled();

    mockNav.canGoBack.mockReturnValueOnce(false);
    await press('coach-back');
    expect(mockNav.goBack).toHaveBeenCalledTimes(1);
    expect(mockNav.popTo).toHaveBeenCalledWith('Main');
  });

  it('linked with no plan yet: the No plan card with the trainer name and the tabs, never the error', async () => {
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: { trainerName: 'Anna', sharesWeight: false }, today: { workout: null, meals: [], pendingMealPlan: null, nextSession: null, restDay: null } } });
    mockApi.fetchCoachMissing.mockResolvedValue({ ok: true, data: { names: [] } });
    await render(<CoachSpaceScreen />);
    expect(has('coach-today-none')).toBe(true);
    expect(texts()).toContain('coach.none.title{"name":"Anna"}');
    expect(has('coach-tabs-today')).toBe(true);
    expect(has('coach-failed')).toBe(false);
  });

  it('opens at once on what Home already fetched today, and not on yesterday\'s', async () => {
    const d = previewCoach(t, TODAY);
    const pending = () => new Promise<never>(() => undefined);
    for (const [fetchedAt, shown] of [[Date.now(), true], [Date.now() - 24 * 3600 * 1000, false]] as const) {
      useCoachStore.setState({ link: d.link, today: d.today, week: d.week, progress: d.progress, fetchedAt });
      mockApi.fetchCoachToday.mockImplementationOnce(pending);
      await render(<CoachSpaceScreen />);
      expect(has('coach-tab-today')).toBe(shown);
      expect(texts().includes(d.link.trainerName)).toBe(shown);
    }
  });

  it('draws before the thread and the shopping-list match answer; no "no messages" line until the thread has', async () => {
    const d = previewCoach(t, TODAY);
    let answerThread: (v: unknown) => void = () => undefined;
    mockThread.mockImplementationOnce(() => new Promise((r) => (answerThread = r)) as never);
    mockApi.fetchCoachMissing.mockReturnValueOnce(new Promise(() => undefined));
    mockApi.fetchCoachToday.mockResolvedValue({ ok: true, data: { link: d.link, today: d.today } });
    mockParams = { tab: 'messages' };
    await render(<CoachSpaceScreen />);
    expect(has('coach-messages')).toBe(true);
    expect(texts()).not.toContain('coach.messages.empty');
    await act(async () => answerThread({ messages: [] }));
    expect(texts()).toContain('coach.messages.empty');
  });

  it('a network failure still offers Try again', async () => {
    mockApi.fetchCoachToday.mockResolvedValue({ ok: false, code: 'NETWORK' });
    mockApi.fetchCoachMissing.mockResolvedValue({ ok: false, code: 'NETWORK' });
    await render(<CoachSpaceScreen />);
    expect(has('coach-failed')).toBe(true);
    expect(has('coach-retry')).toBe(true);
    expect(has('coach-off')).toBe(false);
  });
});

describe('Coach workout', () => {
  const textOf = (id: string) => tree.root.findAll((n) => n.props?.testID === id && typeof n.props.children === 'string')[0]?.props.children;
  const value = (key: 'kg' | 'reps') => tree.root.findAll((n) => n.props?.testID === `coach-set-${key}` && n.props.accessibilityValue)[0].props.accessibilityValue.text;
  const advance = async (ms: number) => {
    await act(async () => {
      jest.advanceTimersByTime(ms);
    });
  };

  it('preview: photos and steppers, Set done, rest with + 15 s and Skip, Done with stats, nothing sent', async () => {
    mockParams = { dayId: 'preview-day-1', preview: true };
    await render(<CoachWorkoutScreen />);
    expect(has('coach-workout-start-end')).toBe(true);
    expect(textOf('coach-workout-count')).toBe('coach.workout.count{"n":1,"total":2}');
    expect(value('kg')).toBe('12 coach.workout.unit_kg');
    await press('coach-step-up');
    expect(value('kg')).toBe('13 coach.workout.unit_kg');
    await press('coach-set-reps');
    await press('coach-step-down');
    expect(value('reps')).toBe('11 coach.workout.unit_reps');
    await advance(5000);
    expect(has('coach-workout-elapsed')).toBe(true);
    expect(texts()).toContain('0:05');

    await press('coach-workout-set-done');
    expect(has('coach-rest-ring')).toBe(true);
    expect(textOf('coach-rest-left')).toBe('1:00');
    await press('coach-rest-add');
    expect(texts()).toContain('coach.workout.rest_of{"time":"1:15"}');
    await advance(20_000);
    expect(textOf('coach-rest-left')).toBe('0:55');
    expect(texts()).toContain('COACH.WORKOUT.NEXT_SET{"N":2,"TOTAL":3}');
    expect(texts()).toContain('coach.workout.kg_reps{"kg":"13","reps":11}');
    await press('coach-rest-skip');
    expect(has('coach-set-0-done')).toBe(true);
    expect(value('kg')).toBe('13 coach.workout.unit_kg');

    for (let i = 0; i < 5; i++) {
      await press('coach-workout-set-done');
      if (has('coach-rest-skip')) await press('coach-rest-skip');
    }
    expect(has('coach-done-ring')).toBe(true);
    expect(texts()).toContain('coach.workout.done_title{"title":"coach.preview.workout"}');
    // 3 × 13 kg × 11 and 3 × 20 kg × 10: each set starts from the one before it.
    expect(texts()).toEqual(expect.arrayContaining(['6', '1,029']));
    expect(has('coach-done-stats-time')).toBe(true);
    expect(texts()).toContain('coach.workout.done_plan{"done":3,"total":8}');
    expect(mockApi.postCoachSet).not.toHaveBeenCalled();
    expect(mockApi.postCoachDone).not.toHaveBeenCalled();
    await press('coach-done-back');
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it('rest: the phone buzzes once at zero', async () => {
    const haptics = jest.requireMock('expo-haptics') as { notificationAsync: jest.Mock };
    mockParams = { dayId: 'preview-day-1', preview: true };
    await render(<CoachWorkoutScreen />);
    await press('coach-workout-set-done');
    await advance(61_000);
    expect(textOf('coach-rest-left')).toBe('0:00');
    await advance(2000);
    expect(haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });

  it('live: Set done posts the stepped set with a key; the last set posts Done once and shows the server stats', async () => {
    mockParams = { dayId: 'day1' };
    const one = { ...previewWorkout(t).exercises[0], sets: 2, restSec: null };
    mockApi.fetchCoachWorkout.mockResolvedValue({ ok: true, data: { workout: { ...previewWorkout(t), id: 'day1', exercises: [one] }, sets: [], stats: null } });
    mockApi.postCoachDone.mockResolvedValue({ ok: true, data: { id: 'day1', status: 'done', doneAt: `${TODAY}T10:41:20Z`, stats: { sets: 2, kgLifted: 300, seconds: 2480 } } });
    await render(<CoachWorkoutScreen />);
    await press('coach-step-up');
    await press('coach-workout-set-done');
    expect(mockApi.postCoachSet).toHaveBeenCalledWith('day1', { item_id: 'ex-1', set_index: 0, kg: 13, reps: 12 }, 'coach-key-123456');
    expect(has('coach-rest-ring')).toBe(false);
    await press('coach-workout-set-done');
    expect(mockApi.postCoachSet).toHaveBeenLastCalledWith('day1', { item_id: 'ex-1', set_index: 1, kg: 13, reps: 12 }, 'coach-key-123456');
    expect(mockApi.postCoachDone).toHaveBeenCalledTimes(1);
    expect(mockApi.postCoachDone).toHaveBeenCalledWith('day1', TODAY, 'coach-key-123456');
    expect(texts()).toEqual(expect.arrayContaining(['41:20', '2', '300']));
  });

  it('live: Skip exercise moves to the next exercise and logs nothing; not on the last one', async () => {
    mockParams = { dayId: 'day1' };
    mockApi.fetchCoachWorkout.mockResolvedValue({ ok: true, data: { workout: { ...previewWorkout(t), id: 'day1' }, sets: [] } });
    await render(<CoachWorkoutScreen />);
    expect(textOf('coach-workout-count')).toBe('coach.workout.count{"n":1,"total":2}');
    expect(texts()).toContain('coach.workout.skip_exercise');
    await press('coach-workout-skip-exercise');
    expect(textOf('coach-workout-count')).toBe('coach.workout.count{"n":2,"total":2}');
    expect(textOf('coach-workout-exercise')).toBe('COACH.WORKOUT.SET_OF{"N":1,"TOTAL":3}');
    expect(value('kg')).toBe('20 coach.workout.unit_kg');
    expect(has('coach-rest-ring')).toBe(false);
    expect(has('coach-workout-skip-exercise')).toBe(false);
    expect(mockApi.postCoachSet).not.toHaveBeenCalled();
    expect(mockApi.postCoachDone).not.toHaveBeenCalled();
  });

  it('live: opens at the first open set, and a done workout opens on Done; missing stats stay hidden', async () => {
    mockParams = { dayId: 'day1' };
    const w = { ...previewWorkout(t), id: 'day1' };
    mockApi.fetchCoachWorkout.mockResolvedValue({ ok: true, data: { workout: w, sets: [{ item_id: 'ex-1', set_index: 0, kg: 14, reps: 12, done_at: `${TODAY}T09:50:00Z` }] } });
    await render(<CoachWorkoutScreen />);
    expect(has('coach-set-0-done')).toBe(true);
    expect(textOf('coach-workout-exercise')).toBe('COACH.WORKOUT.SET_OF{"N":2,"TOTAL":3}');
    expect(value('kg')).toBe('14 coach.workout.unit_kg');
    mockApi.fetchCoachWorkout.mockResolvedValue({ ok: true, data: { workout: { ...w, status: 'done', doneAt: `${TODAY}T10:30:00Z` }, sets: [], stats: { sets: 0, kgLifted: null, seconds: null } } });
    await render(<CoachWorkoutScreen />);
    expect(has('coach-done-ring')).toBe(true);
    for (const k of ['time', 'sets', 'kg']) expect(has(`coach-done-stats-${k}`)).toBe(false);
    expect(mockApi.postCoachDone).not.toHaveBeenCalled();
  });
});
