/**
 * The Recipes grid is a two-column FlatList: three pages of recipes (60
 * cards) no longer mount 60 cards and 60 image loads at once.
 */

import React from 'react';
import { FlatList, View } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', card: '#111', cardBorder: '#222', surface: '#121212', luxuryBlack: '#0A0A0A', whiteGlacier: '#fff', critical: '#f66', deepTurquoise: '#32C0B5' } }),
}));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: (p: Record<string, unknown>) => <V testID="image" {...p} /> };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/services/api', () => ({ getThumbnailImageUrl: (u: string) => `thumb:${u}` }));

import { LibraryRecipeCard } from '@/components/recipes/LibraryRecipeCard';
import { FIRST_CARDS, nextScreenful, RECIPE_GRID_WINDOW } from '../recipeGridWindow';

const recipes = Array.from({ length: 60 }, (_, i) => ({ id: `r${i}`, title: `Recipe ${i}`, image_url: `https://img/${i}.jpg` }));
const card = (r: (typeof recipes)[number]) => <LibraryRecipeCard key={r.id} id={r.id} title={r.title} imageUrl={r.image_url} have={1} total={3} meta="" favorite={false} planned={false} onPress={() => {}} onFavorite={() => {}} onPlan={() => {}} />;
const mounted = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  const hosts = (re: RegExp) => r.root.findAll((n) => typeof n.type === 'string' && re.test(String(n.props.testID ?? ''))).length;
  return { cards: hosts(/^library-card-r\d+$/), images: hosts(/^image$/) };
};

it('60 recipes: the old map mounted every card; the list mounts four rows', () => {
  const before = mounted(<View>{recipes.map(card)}</View>);
  const after = mounted(<FlatList data={recipes} keyExtractor={(r) => r.id} renderItem={({ item }) => card(item)} numColumns={2} {...RECIPE_GRID_WINDOW} />);
  expect(before).toEqual({ cards: 60, images: 60 });
  expect(after).toEqual({ cards: 8, images: 8 });
});

it('photo prefetch: only the screenful after the cards in view, each photo once', () => {
  const done = new Set<string>();
  const fetch = (from: number) => {
    const urls = nextScreenful(recipes, from, done);
    urls.forEach((u) => done.add(u));
    return urls;
  };
  // Before: every loaded card's photo at once (three pages, 60). After: the next eight.
  expect(recipes.map((r) => r.image_url)).toHaveLength(60);
  expect(fetch(FIRST_CARDS)).toEqual(recipes.slice(8, 16).map((r) => r.image_url));
  // Scrolled so card 11 is the last in view: 12–19, of which 12–15 are already fetched.
  expect(fetch(12)).toEqual(recipes.slice(16, 20).map((r) => r.image_url));
  expect(fetch(12)).toEqual([]);
  expect(done.size).toBe(12);
});
