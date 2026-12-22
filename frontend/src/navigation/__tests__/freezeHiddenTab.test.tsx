import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

type Listener = () => void;
function mockStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe: (l: Listener) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    reset: (next: T) => {
      value = next;
      listeners.clear();
    },
  };
}

const mockSelectedKey = mockStore('Recipes-key');
const mockFocused = mockStore(true);
const appData = mockStore(0);

jest.mock('@react-navigation/native', () => {
  const { useSyncExternalStore } = jest.requireActual('react');
  return {
    useRoute: () => ({ key: 'Recipes-key', name: 'Recipes' }),
    useNavigationState: (select: (s: { index: number; routes: { key: string }[] }) => unknown) =>
      useSyncExternalStore(mockSelectedKey.subscribe, () =>
        select({ index: 0, routes: [{ key: mockSelectedKey.get() }] }),
      ),
    useIsFocused: () => useSyncExternalStore(mockFocused.subscribe, mockFocused.get),
  };
});

const mockWithTiming = jest.fn((to: number) => to);
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: () => ({}),
    withTiming: (to: number) => mockWithTiming(to),
    Easing: { bezier: () => (t: number) => t, linear: (t: number) => t },
  };
});
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => false }));

import { useIsFocused } from '@react-navigation/native';
import { FreezeHiddenTab } from '../FreezeHiddenTab';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';

const focusLog: string[] = [];
let renders = 0;
let lastSeen = -1;

function TabBody() {
  const focused = useIsFocused();
  lastSeen = React.useSyncExternalStore(appData.subscribe, appData.get);
  renders += 1;
  React.useEffect(() => {
    if (!focused) return;
    focusLog.push('start');
    return () => {
      focusLog.push('stop');
    };
  }, [focused]);
  return null;
}

let renderer: TestRenderer.ReactTestRenderer | undefined;

function mount() {
  act(() => {
    renderer = TestRenderer.create(
      <FreezeHiddenTab>
        <AnimatedTabScreen>
          <TabBody />
        </AnimatedTabScreen>
      </FreezeHiddenTab>,
    );
  });
}

/** The navigator selects the other tab, then emits blur, as React Navigation does. */
function selectTab(key: string) {
  act(() => {
    mockSelectedKey.set(key);
    mockFocused.set(key === 'Recipes-key');
  });
}

function nextFrame() {
  act(() => {
    jest.advanceTimersByTime(50);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  mockSelectedKey.reset('Recipes-key');
  mockFocused.reset(true);
  appData.reset(0);
  mockWithTiming.mockClear();
  focusLog.length = 0;
  renders = 0;
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  jest.useRealTimers();
});

it('stops focus-gated work before freezing, then ignores store changes while hidden', () => {
  mount();
  selectTab('Home-key');
  expect(focusLog).toEqual(['start', 'stop']);

  nextFrame();
  const before = renders;
  act(() => appData.set(1));
  act(() => appData.set(2));
  expect(renders).toBe(before);
});

it('comes back with the latest data, restarts focus-gated work and fades in once', () => {
  mount();
  selectTab('Home-key');
  nextFrame();
  act(() => appData.set(7));

  selectTab('Recipes-key');

  expect(lastSeen).toBe(7);
  expect(focusLog).toEqual(['start', 'stop', 'start']);
  expect(mockWithTiming).toHaveBeenCalledTimes(1);
});

it('keeps a tab under a pushed screen running', () => {
  mount();
  act(() => mockFocused.set(false));
  nextFrame();

  const before = renders;
  act(() => appData.set(3));
  expect(renders).toBe(before + 1);
  expect(lastSeen).toBe(3);
});

it('does not freeze a tab the user only passed through', () => {
  mount();
  selectTab('Home-key');
  selectTab('Recipes-key');
  nextFrame();

  const before = renders;
  act(() => appData.set(4));
  expect(renders).toBe(before + 1);
});
