import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k) }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', divider: '#333', surface: '#121212' } }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => false }));
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (n: string) => `tr:${n}` }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: ({ children }: { children?: React.ReactNode }) => children ?? null, Circle: () => null }));
jest.mock('@/components/achievements/HoloAvatar', () => ({
  HoloAvatar: (p: { rank: string }) => {
    const { View } = require('react-native');
    return <View testID="avatar" accessibilityHint={p.rank} />;
  },
}));

import { HoloGlowOverlay } from '../HoloGlowOverlay';

describe('HoloGlowOverlay', () => {
  it('Holo at his rank, "All three done", "Holo is glowing." and the line; a tap anywhere closes', () => {
    const onClose = jest.fn();
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<HoloGlowOverlay visible rank="commis" line={{ key: 'home.rituals.glow.line.watch', params: { item: 'Milk' } }} onClose={onClose} />);
    });
    expect(r.root.findByProps({ testID: 'avatar' }).props.accessibilityHint).toBe('commis');
    expect(r.root.findAllByType(Text).map((n) => n.props.children)).toEqual(['home.rituals.glow.eyebrow', 'home.rituals.glow.title', 'home.rituals.glow.line.watch{"item":"tr:Milk"}']);
    expect(r.root.findAll((n) => /Button|Touchable/.test(String((n.type as { displayName?: string }).displayName ?? '')))).toHaveLength(0);
    act(() => r.root.findAll((n) => n.props.testID === 'holo-glow' && n.props.onPress)[0].props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders nothing while hidden', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<HoloGlowOverlay visible={false} rank="commis" line={{ key: 'home.rituals.glow.line.calm' }} onClose={() => undefined} />);
    });
    expect(r.toJSON()).toBeNull();
  });
});
