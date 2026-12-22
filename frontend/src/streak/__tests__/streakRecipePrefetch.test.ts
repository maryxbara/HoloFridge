/**
 * The unlock card opens 700 ms after Home mounts on a milestone day, so its
 * photo is warmed in the image cache beforehand; bundled placeholders are not.
 */

const mockPrefetch = jest.fn(async () => true);
jest.mock('expo-image', () => ({ Image: { prefetch: (...a: unknown[]) => mockPrefetch(...(a as [])) } }));
jest.mock('@/services/api', () => ({ getFullImageUrl: (u: string, w: number) => `https://cdn/${u}?w=${w}` }));
jest.mock('@/services/recipeLibraryApi', () => ({ getRecipesByIds: jest.fn(async () => []) }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: null }) } }));
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: () => 'en' }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: () => false }));

import { prefetchStreakRecipeImage, streakRecipeImageUri, toStreakRecipe } from '../useStreakRecipes';

beforeEach(() => mockPrefetch.mockClear());

describe('streak recipe photo prefetch', () => {
  it('warms the memory-disk cache with the recipe photo url', () => {
    const recipe = toStreakRecipe({ id: 'r1', title: 'Salmon bowl', image_url: 'recipes/r1.jpg', cook_time: 35, kcal_per_serving: 540, calories_per_100g: 135, servings: 2, total_weight_g: 800 })!;
    expect(recipe.kcalPer100g).toBe(135);
    expect(recipe.kcal).toBe(540);
    expect(recipe.minutes).toBe(35);
    expect(streakRecipeImageUri(recipe)).toBe('https://cdn/recipes/r1.jpg?w=800');
    prefetchStreakRecipeImage(recipe);
    expect(mockPrefetch).toHaveBeenCalledWith('https://cdn/recipes/r1.jpg?w=800', { cachePolicy: 'memory-disk' });
  });

  it('computes kcal per 100 g from the batch when the stored figure is missing', () => {
    const recipe = toStreakRecipe({
      id: 'r3',
      title: 'Salad',
      cook_time: 22,
      calories: 920,
      servings: 2,
      total_weight_g: 800,
    })!;
    expect(recipe.minutes).toBe(22);
    expect(recipe.kcal).toBe(920);
    expect(recipe.kcalPer100g).toBe(230);
  });

  it('does nothing for the bundled Holo chef placeholder or a recipe not loaded yet', async () => {
    const recipe = toStreakRecipe({ id: 'r2', title: 'No photo' })!;
    expect(streakRecipeImageUri(recipe)).toBeNull();
    await expect(prefetchStreakRecipeImage(recipe)).resolves.toBe(false);
    await expect(prefetchStreakRecipeImage(undefined)).resolves.toBe(false);
    expect(mockPrefetch).not.toHaveBeenCalled();
  });

  it('resolves true once cached; a failing prefetch resolves false', async () => {
    const recipe = toStreakRecipe({ id: 'r1', title: 'Salmon bowl', image_url: 'recipes/r1.jpg' })!;
    await expect(prefetchStreakRecipeImage(recipe)).resolves.toBe(true);
    mockPrefetch.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    await expect(prefetchStreakRecipeImage(recipe)).resolves.toBe(false);
  });
});
