/**
 * Living Holo: the glow colour and greyed-out art on the shared hologram are
 * opt-in. Without them it draws exactly what it drew before (pale mint glow,
 * no extra layer); the mood looks map as approved on mockup 6.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { scheme: 'dark' } }) }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => false }));

import { HoloHologram } from '../HoloHologram';
import { DEFAULT_GLOW_INTENSITY, moodLook } from '@/mood/look';

const fills = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAll((n) => typeof n.type === 'string' && n.props.style).map((n) => StyleSheet.flatten(n.props.style)?.backgroundColor).filter(Boolean);
const render = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};

describe('HoloHologram glow', () => {
  it('defaults to the pale mint glow and no grey layer', () => {
    const r = render(<HoloHologram size={40} interactive={false} imageSource={1} />);
    expect(fills(r)).toContain('#A6F5E8');
    expect(r.root.findAll((n) => n.props.testID === 'holo-hologram-desaturate')).toHaveLength(0);
  });

  it('takes a glow colour and a greyed-out look when asked', () => {
    const r = render(<HoloHologram size={40} interactive={false} imageSource={1} glowColor="#F5C156" desaturate />);
    expect(fills(r)).toContain('#F5C156');
    expect(fills(r)).not.toContain('#A6F5E8');
    expect(r.root.findAll((n) => n.props.testID === 'holo-hologram-desaturate').length).toBeGreaterThan(0);
  });
});

describe('moodLook', () => {
  const colors = { warning: '#F5C156', info: '#89D3FF' };
  it('glowing is the mint glow stronger; calm and no mood are today’s look; watchful amber; sleepy dim and grey', () => {
    expect(moodLook('glowing', colors)).toEqual({ glowIntensity: 1, desaturate: false });
    expect(moodLook('calm', colors)).toEqual({ glowIntensity: DEFAULT_GLOW_INTENSITY, desaturate: false });
    expect(moodLook(null, colors)).toEqual(moodLook('calm', colors));
    expect(moodLook('watchful', colors)).toEqual({ glowColor: '#F5C156', glowIntensity: DEFAULT_GLOW_INTENSITY, desaturate: false });
    expect(moodLook('sleepy', colors)).toEqual({ glowIntensity: 0.3, desaturate: true });
  });

  it("Holo's day: asleep is quiet and cool, not grey (the sleeping art); the morning glows brighter, except sleepy", () => {
    expect(moodLook('asleep', colors)).toEqual({ glowColor: '#89D3FF', glowIntensity: 0.3, desaturate: false });
    expect(moodLook('asleep', colors, 'night')).toEqual(moodLook('asleep', colors));
    expect(moodLook('calm', colors, 'morning')).toEqual({ glowIntensity: 1, desaturate: false });
    expect(moodLook(null, colors, 'morning')).toEqual({ glowIntensity: 1, desaturate: false });
    expect(moodLook('watchful', colors, 'morning')).toEqual({ glowColor: '#F5C156', glowIntensity: 1, desaturate: false });
    expect(moodLook('sleepy', colors, 'morning')).toEqual(moodLook('sleepy', colors));
    expect(moodLook('calm', colors, 'day')).toEqual(moodLook('calm', colors));
  });
});
