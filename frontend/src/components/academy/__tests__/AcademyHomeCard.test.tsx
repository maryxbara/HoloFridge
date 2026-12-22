/**
 * Home v3's one Academy card: days 1–21 read "HOLO ACADEMY", "Day N of 21."
 * and "Open"; done today the eyebrow says so and the button turns outline;
 * after day 21 the next V3 lesson with Start / Continue opens that lesson. The
 * meta line is the streak and the rank, and the rank goes when it would wrap.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', deepTurquoise: '#32C0B5', luxuryBlack: '#000', cardBorder: '#222' } }) }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/academy/poses', () => ({ poseArt: () => 1 }));
jest.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: null }) } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: false })) } }));

import { PATH } from '@/academy/path';
import { nextLessonCard, pathCard, trackInProgress, PATH_DAYS } from '@/academy/homeWidgets';
import type { AcademyState } from '@/academy/lesson';
import type { V3LevelView, V3Tracks } from '@/academy/v3/types';
import { AcademyHomeCardView, openAcademyCard, type AcademyHomeModel } from '../AcademyHomeCard';

const dayNodes = (day: number) =>
  PATH.units
    .flatMap((u) => u.nodes)
    .filter((n) => n.day === day && n.kind !== 'test')
    .map((n) => n.id);
const state = (day: number, done: string[], extra: Partial<AcademyState['today']> = {}) =>
  ({ xp: 0, today: { current_day: day, done_today: false, finished: false, ...extra }, completions: done.map((node_id) => ({ node_id })) }) as unknown as AcademyState;

let tree: TestRenderer.ReactTestRenderer;
const render = (m: AcademyHomeModel, onPress = jest.fn()) => {
  act(() => {
    tree = TestRenderer.create(<AcademyHomeCardView m={m} onPress={onPress} />);
  });
  return onPress;
};
const text = (id: string) =>
  tree.root
    .findAll((n) => n.props.testID === id && typeof n.type !== 'string')
    .flatMap((n) => n.findAll((c) => typeof c.props.children === 'string').map((c) => c.props.children as string))[0];

describe('pathCard', () => {
  it('counts the day’s lessons done, pending included, and reads the path length from the path', () => {
    const ids = dayNodes(3);
    expect(PATH_DAYS).toBe(21);
    expect(pathCard(state(3, []))).toEqual({ kind: 'path', day: 3, days: 21, done: 0, total: ids.length, doneToday: false });
    expect(pathCard(state(3, []), ids.map((node_id) => ({ node_id })))).toMatchObject({ done: ids.length, doneToday: true });
    expect(pathCard(state(3, [], { done_today: true }))).toMatchObject({ doneToday: true });
    expect(pathCard(state(21, [], { finished: true }))).toBeNull();
    expect(pathCard(null)).toBeNull();
  });
});

describe('after day 21', () => {
  const tracks = {
    tracks: [
      { track: 'fridge', done: 10, total: 10, levels: [] },
      { track: 'kitchen', done: 2, total: 20, levels: [{ name: 'easy', open: true, done: 2, total: 5 }] },
      { track: 'shopping', done: 0, total: 20, levels: [{ name: 'easy', open: true, done: 0, total: 5 }] },
    ],
  } as unknown as V3Tracks;
  const view = {
    units: [
      { title: 'Knife', lessons: [{ id: 'k1', state: 'done' }, { id: 'k2', state: 'done' }] },
      { title: 'Heat', lessons: [{ id: 'h1', state: 'done' }, { id: 'h2', state: 'open' }, { id: 'h3', state: 'locked' }] },
    ],
  } as unknown as V3LevelView;

  it('picks the started track and its first open level, then the first open lesson in its unit', () => {
    expect(trackInProgress(tracks)).toEqual({ track: 'kitchen', level: 'easy', started: true });
    expect(nextLessonCard(view, true)).toEqual({ kind: 'lesson', lessonId: 'h2', unit: 'Heat', n: 2, total: 3, started: true });
    expect(trackInProgress({ tracks: [{ track: 'fridge', done: 10, total: 10, levels: [] }] } as unknown as V3Tracks)).toBeNull();
    expect(nextLessonCard({ units: [] } as unknown as V3LevelView, false)).toBeNull();
  });
});

describe('AcademyHomeCardView', () => {
  it('days 1–21: the Academy eyebrow, "Day N of 21.", the streak and rank, and Open', () => {
    render({ card: { kind: 'path', day: 3, days: 21, done: 1, total: 2, doneToday: false }, streak: 34, xp: 0, day: 3 });
    expect(text('home-academy-title')).toBe('home.academy.day{"n":3,"total":21}');
    expect(text('home-academy-meta')).toMatch(/^widgets\.days\{"count":34\} · achievementsV2\.ranks\.\w+\.name$/);
    expect(text('home-academy-cta')).toBe('home.academy.cta.open');
    expect(tree.root.findByProps({ testID: 'home-academy' }).props.accessibilityLabel).toMatch(/^academy\.title, /);
  });

  it('drops the rank, not half a word, when "streak · rank" would wrap', () => {
    render({ card: { kind: 'path', day: 3, days: 21, done: 1, total: 2, doneToday: false }, streak: 34, xp: 0, day: 3 });
    const meta = () => tree.root.findAll((n) => n.props.testID === 'home-academy-meta' && typeof n.type !== 'string')[0];
    expect(meta().props.numberOfLines).toBeUndefined();
    act(() => meta().props.onTextLayout({ nativeEvent: { lines: [{}] } }));
    expect(text('home-academy-meta')).toContain(' · ');
    act(() => meta().props.onTextLayout({ nativeEvent: { lines: [{}, {}] } }));
    expect(text('home-academy-meta')).toBe('widgets.days{"count":34}');
    expect(meta().props.numberOfLines).toBe(1);
  });

  it('done today: the eyebrow says so and the button is an outline, not filled', () => {
    render({ card: { kind: 'path', day: 3, days: 21, done: 2, total: 2, doneToday: true }, streak: null, xp: 0, day: 3 });
    expect(tree.root.findByProps({ testID: 'home-academy' }).props.accessibilityLabel).toMatch(/^home\.academy\.eyebrow_done, /);
    const cta = tree.root.findAll((n) => n.props.testID === 'home-academy-cta' && typeof n.type !== 'string')[0];
    const style = Object.assign({}, ...[cta.props.style].flat());
    expect(style.backgroundColor).toBeUndefined();
    expect(style.borderWidth).toBe(1);
    expect(text('home-academy-meta')).toMatch(/^achievementsV2\.ranks\.\w+\.name$/);
  });

  it('after day 21: the lesson in its unit with Start or Continue, and it opens that lesson', () => {
    const card = { kind: 'lesson' as const, lessonId: 'h2', unit: 'Heat', n: 2, total: 3, started: false };
    render({ card, streak: 2, xp: 0, day: 21 });
    expect(text('home-academy-title')).toBe('home.academy.lesson{"unit":"Heat","n":2,"total":3}');
    expect(text('home-academy-cta')).toBe('home.academy.cta.start');
    const onPress = render({ card: { ...card, started: true }, streak: 2, xp: 0, day: 21 });
    expect(text('home-academy-cta')).toBe('home.academy.cta.continue');
    act(() => tree.root.findByProps({ testID: 'home-academy' }).props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);

    const nav = { navigate: jest.fn() };
    openAcademyCard(nav, card);
    expect(nav.navigate).toHaveBeenLastCalledWith('AcademyV3Lesson', { lessonId: 'h2' });
    openAcademyCard(nav, null);
    expect(nav.navigate).toHaveBeenLastCalledWith('AcademyPath');
  });
});
