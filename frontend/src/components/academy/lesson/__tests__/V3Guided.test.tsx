/**
 * The guided lesson's pieces: a swipe counts past SWIPE_AT, a match sorts
 * into bins with 3 groups or fewer, a drag drops on the bin under the finger,
 * and a reaction line is picked from its list.
 */

import React from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', card: '#111', cardBorder: '#222' } }),
}));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));

import type { V3PlayQuestion } from '@/academy/v3/types';
import { MatchBins, SWIPE_AT, anyLine, binAt, matchBins, sortsIntoBins, swipeChoice } from '../V3Guided';

type Match = Extract<V3PlayQuestion, { type: 'match' }>;
const Q: Match = { key: 'k', type: 'match', q: 'Sort.', left: ['Milk', 'Rice', 'Fish'], right: [{ id: 2, text: 'Fridge' }, { id: 0, text: 'Pantry' }, { id: 1, text: 'Fridge' }], answer: ['Fridge', 'Pantry', 'Fridge'] };

describe('rules', () => {
  it('a swipe counts from SWIPE_AT: right is true, left is false', () => {
    expect([swipeChoice(SWIPE_AT), swipeChoice(-SWIPE_AT), swipeChoice(SWIPE_AT - 1), swipeChoice(0)]).toEqual(['true', 'false', null, null]);
  });

  it('bins are the unique right sides; 3 or fewer sort into bins, more keep the pairs', () => {
    expect(matchBins(Q)).toEqual(['Fridge', 'Pantry']);
    expect(sortsIntoBins(Q)).toBe(true);
    const four: Match = { ...Q, left: ['a', 'b', 'c', 'd'], right: ['1', '2', '3', '4'].map((text, id) => ({ id, text })) };
    expect(sortsIntoBins(four)).toBe(false);
    expect(sortsIntoBins({ key: 'k', type: 'truefalse', q: 'x' })).toBe(false);
  });

  it('a reaction is one line of its list, none for an empty list', () => {
    expect(anyLine(['a', 'b', 'c'], () => 0.5)).toBe('b');
    expect(anyLine(['a', 'b'], () => 0.9999)).toBe('b');
    expect(anyLine([], () => 0)).toBeNull();
  });
});

describe('bins', () => {
  let tree: ReactTestRenderer;
  const setDraft = jest.fn();
  const host = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.type === 'string')[0];

  beforeEach(async () => {
    setDraft.mockClear();
    await act(async () => {
      tree = TestRenderer.create(<MatchBins q={Q} result={null} setDraft={setDraft} />);
    });
  });
  afterEach(() => act(() => tree.unmount()));

  it('the draft is one right-side id per item, sent only once all are sorted; a repeated group gives its first id', async () => {
    const sort = async (item: number, bin: number) => act(async () => host(`academy-v3-bin-item-${item}`).props.onAccessibilityAction({ nativeEvent: { actionName: `bin${bin}` } }));
    await sort(0, 0);
    await sort(1, 1);
    expect(setDraft).toHaveBeenLastCalledWith(null);
    await sort(2, 0);
    expect(setDraft).toHaveBeenLastCalledWith(['2', '0', '2']);
  });

  it('every item offers each bin as an accessibility action', () => {
    expect(host('academy-v3-bin-item-0').props.accessibilityActions).toEqual([{ name: 'bin0', label: 'Fridge' }, { name: 'bin1', label: 'Pantry' }]);
  });

  it('a drag drops on the bin under the finger, nowhere between bins', () => {
    const rects = [{ x: 0, y: 300, width: 300, height: 90 }, undefined, { x: 0, y: 500, width: 300, height: 90 }];
    expect([binAt(rects, 150, 340), binAt(rects, 150, 550), binAt(rects, 150, 450), binAt(rects, 320, 340)]).toEqual([0, 2, -1, -1]);
  });
});
