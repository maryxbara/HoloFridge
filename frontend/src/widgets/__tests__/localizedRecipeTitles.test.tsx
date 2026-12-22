/**
 * `useLocalizedRecipeTitles` (8 Oct): planner entries keep the English title
 * they were planned with; the hook fetches the app-language titles once and
 * must hand them back after they arrive (the memo once kept the English ones).
 */

import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockLang = { value: 'uk' };
const mockGetRecipesByIds = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: mockLang.value } }) }));
jest.mock('@/services/recipeLibraryApi', () => ({ getRecipesByIds: (...a: unknown[]) => mockGetRecipesByIds(...a) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('@/recipes/diets', () => ({ allGoals: () => [], useDietGoalsStore: () => ({}), usePrimaryGoal: () => null }));
jest.mock('@/recipes/rotation', () => ({ useForYou: () => ({ status: 'empty' }), useHeroPick: () => null }));
jest.mock('@/services/api', () => ({ getFullImageUrl: (u: string) => u }));

import { useLocalizedRecipeTitles } from '../data/recipes';

const entries = [{ id: 'r1', title: 'Spanish Sardine Tomato Bowl' }];

const Probe: React.FC = () => {
  const titles = useLocalizedRecipeTitles(entries);
  return <Text testID="title">{titles.r1}</Text>;
};

const flush = () => act(async () => {});

describe('useLocalizedRecipeTitles', () => {
  it('shows the stored title first, then the translated one once it arrives', async () => {
    let resolve: (v: unknown) => void = () => {};
    mockGetRecipesByIds.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<Probe />);
    });
    const text = () => r.root.findByProps({ testID: 'title' }).props.children;
    expect(text()).toBe('Spanish Sardine Tomato Bowl');
    expect(mockGetRecipesByIds).toHaveBeenCalledWith(['r1'], 't', 'uk');

    await act(async () => {
      resolve([{ id: 'r1', title: 'Іспанська миска з сардинами' }]);
    });
    await flush();
    expect(text()).toBe('Іспанська миска з сардинами');
  });
});
