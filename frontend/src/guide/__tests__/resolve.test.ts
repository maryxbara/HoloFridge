/**
 * Holo suggestions open the exact recipe (8 Oct): the resolver picks from the
 * fridge-ranked recipes on the device; `runCardAction` opens RecipeDetail with
 * it and falls back to the page when nothing fits.
 */

const mockRecipes: { value: any[] } = { value: [] };
const mockMarkSeen = jest.fn();
jest.mock('@/recipes/rotation', () => ({ cachedForYouRecipes: () => mockRecipes.value, markSeen: (...a: unknown[]) => mockMarkSeen(...a) }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/widgets/links', () => ({ openInventory: jest.fn() }));

import { resolveCardRecipe } from '../resolve';
import { runCardAction } from '../navigate';
import type { Card } from '../rules';

const item = (o: Partial<any>) => ({ id: o.id, recipe_key: o.id, title: o.title ?? o.id, image_url: null, cuisine: null, minutes: 20, kcal_per_serving: null, matched: 4, total: 5, expiring_used: 0, missing: [], ...o });
const card = (type: Card['type'], params: Card['params'] = {}): Card => ({ type, prio: 1, page: 'home', params, widget: 'kcal', destination: 'recipes' });

const pool = [
  item({ id: 'soup', title: 'Lentil soup', meal_type: 'lunch', kcal_per_serving: 320, protein_g: 18 }),
  item({ id: 'steak', title: 'Steak and greens', meal_type: 'dinner', kcal_per_serving: 1400, protein_g: 48 }),
  item({ id: 'bowl', title: 'Chickpea bowl', meal_type: 'dinner', kcal_per_serving: 520, protein_g: 22 }),
  item({ id: 'eggs', title: 'Egg wrap', meal_type: 'lunch', kcal_per_serving: 410, protein_g: 31, expiring_used: 2 }),
  item({ id: 'far', title: 'Needs shopping', meal_type: 'dinner', kcal_per_serving: 300, matched: 1, total: 6 }),
];

describe('resolveCardRecipe', () => {
  it('dinner within kcal: first mostly-covered dinner that fits what is left', () => {
    expect(resolveCardRecipe(card('dinner_within_kcal', { remaining: 1206 }), pool)?.id).toBe('bowl');
    expect(resolveCardRecipe(card('dinner_within_kcal', { remaining: 2000 }), pool)?.id).toBe('steak');
  });
  it('protein low: the lunch with the most protein', () => {
    expect(resolveCardRecipe(card('protein_low', { eaten: 15, target: 88 }), pool)?.id).toBe('eggs');
  });
  it('slot empty: a recipe of that meal type; expiring: the one using most expiring items', () => {
    expect(resolveCardRecipe(card('slot_empty', { slot: 'lunch' }), pool)?.id).toBe('soup');
    expect(resolveCardRecipe(card('expiring_recipe', { count: 2 }), pool)?.id).toBe('eggs');
  });
  it('nothing on the device → null', () => {
    expect(resolveCardRecipe(card('dinner_within_kcal', { remaining: 500 }), [])).toBeNull();
    expect(resolveCardRecipe(card('favourite_restock'), pool)).toBeNull();
  });
});

describe('runCardAction with a resolved recipe', () => {
  it('opens RecipeDetail with the exact recipe and marks it seen', () => {
    mockRecipes.value = pool;
    const navigate = jest.fn();
    expect(runCardAction(card('dinner_within_kcal', { remaining: 1206 }), { navigate, popTo: jest.fn() })).toBe(true);
    expect(navigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'bowl' });
    expect(mockMarkSeen).toHaveBeenCalledWith('bowl');
  });
  it('falls back to the Recipes page when nothing resolves', () => {
    mockRecipes.value = [];
    const navigate = jest.fn();
    const popTo = jest.fn();
    runCardAction(card('dinner_within_kcal', { remaining: 1206 }), { navigate, popTo });
    expect(popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { filters: { mealType: 'dinner' } } });
  });
});
