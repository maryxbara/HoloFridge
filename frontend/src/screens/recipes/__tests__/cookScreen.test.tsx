jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
/**
 * Cooking mode: one step at a time, a timer on a timed step only, the step photo when the recipe has one.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { goBack: jest.fn(), navigate: jest.fn() };
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: { Success: 's' } }));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('@/recipes/timerChime', () => ({ getTimerSound: jest.fn(async () => true), setTimerSound: jest.fn(async () => undefined), playTimerChime: jest.fn(async () => undefined), releaseTimerChime: jest.fn() }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/lux/LineIcon', () => ({ LineIcon: () => null }));
const mockPhotos = jest.fn();
jest.mock('@/recipes/stepPhotos', () => ({ fetchStepPhotos: (...a: unknown[]) => mockPhotos(...a) }));

import { CookScreen } from '../CookScreen';

let tree: TestRenderer.ReactTestRenderer;
const find = (id: string) => tree.root.findAll((n) => n.props.testID === id)[0];
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
afterEach(() => act(() => tree?.unmount()));

it('walks the steps, with a timer only where the step names a time', async () => {
  mockPhotos.mockResolvedValue({ 1: 'https://x/step1.webp' });
  mockParams = { title: 'Salmon, lentils', steps: ['1. Rinse the lentils.', 'Simmer for 20 minutes.'], cover: 'https://x/cover.webp', recipeId: 'r1' };
  await act(async () => {
    tree = TestRenderer.create(<CookScreen />);
  });
  expect(mockPhotos).toHaveBeenCalledWith('r1');
  expect(find('cook-step').props.children).toBe('Rinse the lentils.');
  expect(has('cook-timer')).toBe(false);
  expect(find('cook-photo').props.source).toEqual({ uri: 'https://x/cover.webp' });
  await act(async () => find('cook-next').props.onPress());
  expect(find('cook-step').props.children).toBe('Simmer for 20 minutes.');
  expect(has('cook-timer')).toBe(true);
  expect(find('cook-photo').props.source).toEqual({ uri: 'https://x/step1.webp' });
  await act(async () => find('cook-next').props.onPress());
  // 24 Nov 2026: Finish shows Holo's congratulations first; closing it goes back.
  expect(find('cook-congrats')).toBeTruthy();
  expect(mockNav.goBack).not.toHaveBeenCalled();
});

it('the timer counts down and stops at zero', async () => {
  jest.useFakeTimers();
  mockPhotos.mockResolvedValue({});
  mockParams = { title: 'Eggs', steps: ['Boil for 30 seconds.'] };
  await act(async () => {
    tree = TestRenderer.create(<CookScreen />);
  });
  await act(async () => find('cook-timer').props.onPress());
  await act(async () => jest.advanceTimersByTime(31_000));
  const texts = tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children);
  expect(texts).toContain('0:00');
  expect(texts).toContain('cook.done');
  jest.useRealTimers();
});
