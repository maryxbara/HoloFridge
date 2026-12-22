/**
 * Streak sheet, Holo's recipes and the Profile row (references in
 * `docs/mockups/streak-holo-recipe/`): unlocked recipes open the recipe page,
 * the next one counts down, locked ones are blurred and do nothing.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, o?: Record<string, unknown>) => (o ? `${key}:${JSON.stringify(o)}` : key) }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333' } }),
}));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/utils/holoChefImages', () => ({ getHoloChefImage: () => 0 }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: ({ children }: { children?: React.ReactNode }) => children ?? null, Circle: () => null, Defs: () => null, LinearGradient: () => null, Stop: () => null, Path: () => null }));
jest.mock('@/screens/profile/yourPlan', () => ({ initials: () => 'MB' }));

const mockAvoided: { value: ReadonlySet<string> } = { value: new Set() };
jest.mock('@/streak/useStreakRecipes', () => {
  const r = (id: string, title: string) => ({ id, title, image: 1, minutes: 30, kcal: 500 });
  const byId = {
    '4eb35f5b-9156-4e43-86f2-cf23fe445955': r('4eb35f5b-9156-4e43-86f2-cf23fe445955', 'Avocado & Salmon Toast with Poached Eggs'),
    'e96bade0-94a4-4759-bcc4-715d8ffe2a6c': r('e96bade0-94a4-4759-bcc4-715d8ffe2a6c', 'Smashed Avocado & White Bean Toast with Roasted Tomatoes'),
    '5f0e828c-205c-49c4-a7c6-98cb61d30936': r('5f0e828c-205c-49c4-a7c6-98cb61d30936', 'Chocolate Protein Chia Pudding with Coconut Milk & Berries'),
    'e601c184-59e4-475a-ae56-cf7fe988ccbb': r('e601c184-59e4-475a-ae56-cf7fe988ccbb', 'Shrimp & Tofu Spring Rolls with Orange-Peanut Sauce'),
  };
  return { useStreakRecipes: () => ({ byId, avoided: mockAvoided.value }) };
});

import { StreakSheet } from '../StreakSheet';
import { StreakProfileRow } from '../StreakProfileRow';
import { LOCKED_BLUR } from '../StreakRecipeRow';
import { FlameIcon } from '../FlameIcon';
import { StreakRecipesScreen } from '@/screens/home/StreakRecipesScreen';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { STREAK_REWARDS } from '@/streak/rewards';
import { dayKey, useStreakStore } from '@/streak/useStreakStore';

const mounted: TestRenderer.ReactTestRenderer[] = [];
const render = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  mounted.push(r);
  return r;
};
afterEach(() => {
  mounted.splice(0).forEach((r) => act(() => r.unmount()));
  useStreakStore.getState().reset();
  mockAvoided.value = new Set();
});
beforeEach(() => mockNavigate.mockClear());
const has = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id).length > 0;
const tap = (r: TestRenderer.ReactTestRenderer, id: string) =>
  act(() => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress());
const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root
    .findAll((n) => typeof n.props.children === 'string' || (Array.isArray(n.props.children) && n.props.children.every((c: unknown) => typeof c === 'string')))
    .map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : n.props.children) as string);

describe('StreakSheet', () => {
  const props = {
    visible: true,
    count: 5,
    days: ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09'],
    unlocked: [3],
    today: '2026-10-09',
    onOpenRecipe: jest.fn(),
    onSeeAll: jest.fn(),
    onClose: jest.fn(),
  };

  it('shows the week, the road to day 7 and the recipes so far', () => {
    const r = render(<StreakSheet {...props} />);
    expect(has(r, 'streak-week-mon-done')).toBe(true);
    expect(has(r, 'streak-week-fri-today')).toBe(true);
    expect(has(r, 'streak-week-sat-future')).toBe(true);
    expect(has(r, 'streak-node-3-passed')).toBe(true);
    expect(has(r, 'streak-node-7-next')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining(['streak.days_in_row:{"count":5}', 'streak.sheet.next_in:{"count":2}', 'streak.day_n:{"day":7}', 'Avocado & Salmon Toast with Poached Eggs', 'Chocolate Protein Chia Pudding with Coconut Milk & Berries']));
  });

  it('an unlocked row opens its recipe; the locked one is blurred and does nothing', () => {
    const r = render(<StreakSheet {...props} />);
    tap(r, 'streak-sheet-recipe-3');
    expect(props.onOpenRecipe).toHaveBeenCalledWith('4eb35f5b-9156-4e43-86f2-cf23fe445955');
    const locked = r.root.findAll((n) => n.props.testID === 'streak-sheet-recipe-7' && n.props.disabled !== undefined)[0];
    expect(locked.props.disabled).toBe(true);
    const blurred = r.root.findAll((n) => n.props.blurRadius === LOCKED_BLUR);
    expect(blurred.length).toBeGreaterThan(0);
  });

  it('See all and the Holo button open Holo\'s recipes', () => {
    const r = render(<StreakSheet {...props} />);
    tap(r, 'streak-sheet-see-all');
    tap(r, 'streak-sheet-holo');
    expect(props.onSeeAll).toHaveBeenCalledTimes(2);
  });

  it('renders nothing while closed', () => {
    const r = render(<StreakSheet {...props} visible={false} />);
    expect(has(r, 'streak-sheet')).toBe(false);
  });
});

describe("Holo's recipes", () => {
  it('lists every kept recipe on the timeline with its state', () => {
    useStreakStore.setState({ lastDay: dayKey(new Date()), count: 5, unlocked: [3] });
    const r = render(<StreakRecipesScreen />);
    expect(has(r, 'streak-recipes-3-unlocked')).toBe(true);
    expect(has(r, 'streak-recipes-7-next')).toBe(true);
    expect(has(r, 'streak-recipes-14-locked')).toBe(true);
    expect(STREAK_REWARDS.every((rw) => has(r, `streak-recipes-card-${rw.day}`))).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining(['streak.screen.status_open ›', 'streak.screen.in_days:{"count":2}', 'streak.screen.locked', 'streak.screen.safe_alternative:{"title":"Smashed Avocado & White Bean Toast with Roasted Tomatoes"}']));
  });

  it('opens an unlocked recipe; a locked card does nothing', () => {
    useStreakStore.setState({ lastDay: dayKey(new Date()), count: 5, unlocked: [3] });
    const r = render(<StreakRecipesScreen />);
    tap(r, 'streak-recipes-card-3');
    expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: '4eb35f5b-9156-4e43-86f2-cf23fe445955' });
    const card7 = r.root.findAll((n) => n.props.testID === 'streak-recipes-card-7' && n.props.disabled !== undefined)[0];
    expect(card7.props.disabled).toBe(true);
  });

  it('a diet or allergy the main recipe clashes with gets the dietary-safe one and no second line', () => {
    mockAvoided.value = new Set(['fish']);
    useStreakStore.setState({ lastDay: dayKey(new Date()), count: 5, unlocked: [3] });
    const r = render(<StreakRecipesScreen />);
    expect(texts(r)).toContain('Smashed Avocado & White Bean Toast with Roasted Tomatoes');
    expect(texts(r)).not.toContain('Avocado & Salmon Toast with Poached Eggs');
    expect(texts(r).some((s) => s.startsWith('streak.screen.safe_alternative'))).toBe(false);
    tap(r, 'streak-recipes-card-3');
    expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'e96bade0-94a4-4759-bcc4-715d8ffe2a6c' });
  });
});

describe('FlameIcon', () => {
  const paths = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => typeof n.props.d === 'string');

  it('outline with a gradient stroke and a gradient core', () => {
    const r = render(<FlameIcon size={16} />);
    const [outline, core] = paths(r);
    expect(outline.props.fill).toBe('none');
    expect(outline.props.stroke).toMatch(/^url\(#flame/);
    expect(core.props.fill).toBe(outline.props.stroke);
  });

  it('one colour on a solid circle, a heavier line when small', () => {
    const r = render(<FlameIcon size={12} color="#0A0A0A" />);
    const [outline, core] = paths(r);
    expect(outline.props.stroke).toBe('#0A0A0A');
    expect(core.props.fill).toBe('#0A0A0A');
    expect(outline.props.strokeWidth).toBe(2);
  });
});

describe('Profile', () => {
  it('the row says how many recipes are unlocked and when the next one opens', () => {
    const onPress = jest.fn();
    const r = render(<StreakProfileRow count={12} unlocked={[3, 7]} onPress={onPress} />);
    // 9 Oct redesign (00-new-profile): the row is titled "Holo's recipes".
    expect(texts(r)).toEqual(expect.arrayContaining(['streak.screen.title', 'streak.profile.unlocked_by_streak:{"count":2} · streak.profile.next_on:{"day":14}']));
    tap(r, 'profile-streak');
    expect(onPress).toHaveBeenCalled();
  });

  it('before the first recipe it names the day it opens', () => {
    const r = render(<StreakProfileRow count={1} unlocked={[]} onPress={jest.fn()} />);
    expect(texts(r)).toContain('streak.profile.first_on:{"day":3}');
  });

  it('the avatar carries the flame badge only while the streak runs', () => {
    expect(has(render(<ProfileHeader name="Mariia" streak={12} />), 'profile-header-streak')).toBe(true);
    expect(has(render(<ProfileHeader name="Mariia" />), 'profile-header-streak')).toBe(false);
  });
});
