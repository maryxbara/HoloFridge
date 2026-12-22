/**
 * HoloBubbleKit — the shared bubble look (Mariia, 9 Oct): the three trail dots
 * must read in the light theme too, and BubbleFrame shows tile + eyebrow +
 * sentence + optional detail + action.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const render = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};
import { Text, View } from 'react-native';

const mockTheme = { scheme: 'dark', deepTurquoise: '#32C0B5', mintTeal: '#7FE0D8', text: '#fff', warning: '#F5A623', luxuryBlack: '#000', cardBorder: '#333', textSecondary: '#aaa', textTertiary: '#888' };
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: mockTheme }) }));

import { BubbleFrame, Trail } from '../HoloBubbleKit';

const dots = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findByProps({ testID: 'holo-trail' }).findAllByType(View).filter((v) => v.props.testID !== 'holo-trail');

describe('Trail', () => {
  it('uses solid deep turquoise dots in the light theme, fading only slightly', () => {
    mockTheme.scheme = 'light';
    const r = render(<Trail />);
    const styles = dots(r).map((d) => Object.assign({}, ...[d.props.style].flat(Infinity).filter(Boolean)));
    expect(styles).toHaveLength(3);
    for (const s of styles) expect(s.backgroundColor).toBe('#32C0B5');
    expect(styles.map((s) => s.opacity)).toEqual([1, 0.88, 0.76]);
  });

  it('keeps the softer mint dots in the dark theme', () => {
    mockTheme.scheme = 'dark';
    const r = render(<Trail />);
    const styles = dots(r).map((d) => Object.assign({}, ...[d.props.style].flat(Infinity).filter(Boolean)));
    for (const s of styles) expect(s.backgroundColor).toBe('#7FE0D8');
    expect(styles[0].opacity).toBeCloseTo(0.9);
  });
});

describe('BubbleFrame', () => {
  it('renders eyebrow, sentence, detail and action', () => {
    const r = render(<BubbleFrame tile={<Text>T</Text>} eyebrow="Recipe" text="One sentence." detail="Creamy salmon pasta" action={<Text>go</Text>} />);
    const texts = r.root.findAllByType(Text).map((t) => t.props.children);
    expect(texts).toEqual(expect.arrayContaining(['T', 'Recipe', 'One sentence.', 'Creamy salmon pasta', 'go']));
  });

  it('colours a warning eyebrow with the warning token', () => {
    const r = render(<BubbleFrame tile={null} eyebrow="Essentials" eyebrowTone="warning" text="x" />);
    const eyebrow = r.root.findAllByType(Text).find((t) => t.props.children === 'Essentials')!;
    expect(Object.assign({}, ...[eyebrow.props.style].flat(Infinity).filter(Boolean)).color).toBe('#F5A623');
  });
});
