/**
 * "All recipes" grid card (8 Oct): badge says what the fridge covers, meta line
 * is the For-you line, heart and calendar act without opening the recipe.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${Object.values(o).join('/')}` : k) }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', card: '#111', cardBorder: '#222', surface: '#121212', luxuryBlack: '#0A0A0A', whiteGlacier: '#fff', critical: '#f66', deepTurquoise: '#32C0B5' } }),
}));
jest.mock('expo-image', () => {
  const { View } = require('react-native');
  return { Image: (p: Record<string, unknown>) => <View testID="image" {...p} /> };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/services/api', () => ({ getThumbnailImageUrl: (u: string) => `thumb:${u}` }));

import { LibraryRecipeCard } from '../LibraryRecipeCard';

const render = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};

// Board M2 (17 Nov 2026): the photo alone, no badge or buttons on it; at home /
// to buy is in the meta line, the heart and the plan live on the recipe page.
it('shows the photo, the name and the meta line, and routes the tap', () => {
  const onPress = jest.fn();
  const r = render(<LibraryRecipeCard id="r1" title="Shakshuka" imageUrl="https://img/a.jpg" have={4} total={6} meta="24 min · 2 to buy" favorite={false} planned onPress={onPress} onFavorite={jest.fn()} onPlan={jest.fn()} />);
  expect(r.root.findAllByProps({ testID: 'library-card-r1-badge' })).toHaveLength(0);
  expect(r.root.findAllByProps({ testID: 'library-card-r1-favorite' })).toHaveLength(0);
  expect(r.root.findByProps({ testID: 'library-card-r1-meta' }).props.children).toBe('24 min · 2 to buy');
  expect(r.root.findByProps({ testID: 'image' }).props.source).toEqual({ uri: 'thumb:https://img/a.jpg' });
  act(() => r.root.findByProps({ testID: 'library-card-r1' }).props.onPress());
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('hides the badge when the recipe has no ingredients and shows the calm no-photo surface, never Holo art (25 Nov 2026)', () => {
  const r = render(<LibraryRecipeCard id="r2" title="Mystery" imageUrl={null} have={0} total={0} meta="" favorite planned={false} onPress={jest.fn()} onFavorite={jest.fn()} onPlan={jest.fn()} />);
  expect(r.root.findAllByProps({ testID: 'library-card-r2-badge' })).toHaveLength(0);
  expect(r.root.findAllByProps({ testID: 'library-card-r2-meta' })).toHaveLength(0);
  expect(r.root.findAllByProps({ testID: 'image' })).toHaveLength(0);
  expect(r.root.findAllByProps({ name: 'restaurant-outline' }).length).toBeGreaterThan(0);
});
