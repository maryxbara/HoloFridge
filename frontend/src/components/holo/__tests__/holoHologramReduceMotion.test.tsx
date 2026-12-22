/**
 * With Reduce Motion on, Holo's breathing, floating and parallax loops never
 * start; he rests at their first frame.
 */

import React from 'react';
import { Animated } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { scheme: 'dark' } }) }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
let mockReduce = false;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduce }));

import { HoloHologram } from '../HoloHologram';

const loopsStarted = () => {
  let started = 0;
  const realLoop = Animated.loop;
  const spy = jest.spyOn(Animated, 'loop').mockImplementation((anim, config) => {
    const loop = realLoop(anim, config);
    return { ...loop, start: (cb?: Animated.EndCallback) => ((started += 1), loop.start(cb)) };
  });
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<HoloHologram size={100} imageSource={1} />);
  });
  act(() => jest.advanceTimersByTime(50));
  act(() => r.unmount());
  spy.mockRestore();
  return started;
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('one interactive Holo: four loops without Reduce Motion, none with it', () => {
  mockReduce = false;
  expect(loopsStarted()).toBe(4);
  mockReduce = true;
  expect(loopsStarted()).toBe(0);
});
