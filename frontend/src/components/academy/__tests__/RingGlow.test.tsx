/**
 * Holo's ring glow: a slow 3 s breath of the glow's strength (1 → 0.6 → 1,
 * ease in/out), and still at full strength under Reduce Motion.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

const mockCalls: { repeat: unknown[][]; timing: unknown[][]; cancel: number } = { repeat: [], timing: [], cancel: 0 };
jest.mock('react-native-reanimated', () => {
  const R = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (v: unknown) => R.useRef({ value: v }).current,
    useAnimatedStyle: (f: () => object) => f(),
    withTiming: (...a: unknown[]) => (mockCalls.timing.push(a), { timing: a[0] }),
    withRepeat: (...a: unknown[]) => (mockCalls.repeat.push(a), 1),
    cancelAnimation: () => {
      mockCalls.cancel += 1;
    },
    Easing: { inOut: (f: unknown) => ['inOut', f], quad: 'quad' },
  };
});

import { RING_GLOW_OPACITY, RingGlow } from '../RingGlow';

beforeEach(() => {
  mockCalls.repeat = [];
  mockCalls.timing = [];
  mockCalls.cancel = 0;
});

const render = async (reduceMotion: boolean) => {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(
      <RingGlow reduceMotion={reduceMotion} style={{ shadowOpacity: RING_GLOW_OPACITY }}>
        <Text>Holo</Text>
      </RingGlow>,
    );
  });
  return tree;
};

it('breathes the glow from full to 0.6 and back, 1.5 s each way, ease in/out, forever', async () => {
  const tree = await render(false);
  expect(mockCalls.repeat).toEqual([[{ timing: 0.6 }, -1, true]]);
  expect(mockCalls.timing).toEqual([[0.6, { duration: 1500, easing: ['inOut', 'quad'] }]]);
  act(() => tree.unmount());
  expect(mockCalls.cancel).toBe(1);
});

it('stays still at full strength with Reduce Motion, the static ring', async () => {
  const tree = await render(true);
  expect(mockCalls.repeat).toEqual([]);
  const ring = tree.root.findAll((n) => n.props.testID === 'academy-ring' && typeof n.type === 'string')[0];
  expect(Object.assign({}, ...[ring.props.style].flat(3))).toMatchObject({ shadowOpacity: RING_GLOW_OPACITY });
  expect(tree.root.findByType(Text).props.children).toBe('Holo');
});
