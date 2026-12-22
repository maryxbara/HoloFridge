/**
 * Recipes widget while the pick loads: a skeleton the size of the loaded pick
 * (label, photo tile, title and meta lines) instead of the spinner, so the
 * card does not jump when the pick arrives.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { ActivityIndicator } from 'react-native';

let mockData: Record<string, unknown> = { status: 'loading' };
jest.mock('../links', () => ({ WIDGET_LINKS: { recipes: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('@/widgets/data/recipes', () => ({ useExampleRecipeImages: () => [], useRecipesWidgetData: () => mockData }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212' } }),
}));
jest.mock('@/services/api', () => ({ getFullImageUrl: (u: string) => u }));
jest.mock('@/utils/holoChefImages', () => ({ getHoloChefImage: () => 1 }));
jest.mock('@/recipes/rotation', () => ({ markSeen: jest.fn() }));
jest.mock('@/features/tour/TourAnchor', () => ({ TourAnchor: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('expo-blur', () => ({ BlurView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/holo/HoloTrigger', () => ({ HoloTrigger: () => null }));
jest.mock('@/components/holo/SuggestionBubbles', () => ({ SuggestionBubbles: () => null }));

import { RecipesWidget } from '../widgets/RecipesWidget';

const flat = (s: unknown) => Object.assign({}, ...[s].flat(Infinity as 1));

it('shows a skeleton, not a spinner, while loading, with the loaded photo and line heights', () => {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(<RecipesWidget size="small" />);
  });
  expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(0);
  const skeleton = tree.root.findAll((n) => n.props.testID === 'widget-recipes-skeleton' && typeof n.type === 'string')[0];
  const [, photo, titleLine, metaLine] = skeleton.children as TestRenderer.ReactTestInstance[];
  expect(flat(photo.props.style)).toMatchObject({ height: 64, width: '100%' });
  expect(flat(titleLine.props.style)).toMatchObject({ height: 18 });
  expect(flat(metaLine.props.style).height).toBeGreaterThan(0);

  mockData = { status: 'data', title: 'Soup', ready: 2, item: { id: 'r1', recipe_key: 'r1', minutes: 20, image_url: null } };
  act(() => tree.update(<RecipesWidget size="small" />));
  expect(tree.root.findAll((n) => n.props.testID === 'widget-recipes-skeleton')).toHaveLength(0);
  expect(flat(tree.root.findAll((n) => n.props.testID === 'widget-recipes-photo' && typeof n.type !== 'string')[0].props.style)).toMatchObject({ height: 64, width: '100%' });
});
