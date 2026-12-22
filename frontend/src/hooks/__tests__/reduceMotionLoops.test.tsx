/**
 * Under Reduce Motion no endless animation runs, as in HoloHologram: every
 * Animated.loop / withRepeat in the app sits behind useReduceMotion, and the
 * value rests at its first frame. Turning Reduce Motion off starts them again.
 */

import fs from 'fs';
import path from 'path';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Animated, Text } from 'react-native';

let mockReduce = true;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduce }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#aaa', deepTurquoise: '#23827A', background: '#0A0A0A', card: '#111', cardBorder: '#222', surface: '#111' },
    shadows: { level1: {}, glowTurquoise: {} },
  }),
}));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));

import { PulseGlow } from '@/components/ui/PulseGlow';
import { TypingDots } from '@/components/holo/chatV2/AnswerPrimitives';
import { PhotoPins } from '@/screens/kcal/PhotoPins';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';

const SCREENS: [string, () => React.ReactElement][] = [
  ['PulseGlow', () => <PulseGlow glowColor="#40E0D0" contentWidth={40} contentHeight={40} minRadius={4} maxRadius={12} minOpacity={0.2} maxOpacity={0.6}><Text>x</Text></PulseGlow>],
  ['TypingDots', () => <TypingDots />],
  ['PhotoPins (looking)', () => <PhotoPins photoUri="file://p.jpg" items={null} phase="looking" />],
  ['HoloScanLoadingOverlay (make recipe)', () => <HoloScanLoadingOverlay visible context="makeRecipe" />],
  ['HoloScanLoadingOverlay (recipe)', () => <HoloScanLoadingOverlay visible context="recipe" cuisine="italian" />],
];

let loop: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers();
  loop = jest.spyOn(Animated, 'loop');
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const mount = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};

it.each(SCREENS)('%s starts no loop under Reduce Motion, and loops again without it', (_name, render) => {
  mockReduce = true;
  const still = mount(render());
  expect(loop).not.toHaveBeenCalled();
  act(() => still.unmount());

  mockReduce = false;
  const moving = mount(render());
  expect(loop).toHaveBeenCalled();
  act(() => moving.unmount());
});

/** Every file with an endless animation, and the hook that gates it. */
it('every loop in the app is gated by useReduceMotion', () => {
  const SRC = path.join(__dirname, '..', '..');
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === '__tests__' ? [] : walk(p);
      return /\.tsx?$/.test(e.name) ? [p] : [];
    });
  const looping = walk(SRC).filter((f) => /\b(?:RN)?Animated\.loop\(|\bwithRepeat\(/.test(fs.readFileSync(f, 'utf8')));
  const ungated = looping.filter((f) => !/\buseReduceMotion\b/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(SRC, f));
  expect(looping.length).toBeGreaterThanOrEqual(16);
  expect(ungated).toEqual([]);
});
