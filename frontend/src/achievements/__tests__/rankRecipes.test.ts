import { RANKS } from '../catalog';
import { promisesRecipe, RANK_RECIPES, rankRecipe } from '../rankRecipes';
import { avoidedFor, rewardRecipeId } from '@/streak/rewards';

describe('rankRecipes', () => {
  it('each kept recipe belongs to a rank that opens one, one per rank', () => {
    for (const kept of RANK_RECIPES) expect(RANKS.find((r) => r.key === kept.rank)?.unlocks).toContain('holo_recipe');
    expect(new Set(RANK_RECIPES.map((r) => r.rank)).size).toBe(RANK_RECIPES.length);
  });

  it('a rank promises a recipe exactly when one is kept for it', () => {
    for (const rank of RANKS) expect(promisesRecipe(rank)).toBe(rank.unlocks.includes('holo_recipe') && rankRecipe(rank.key) !== null);
    expect(promisesRecipe(RANKS[0])).toBe(false);
  });

  it('a vegetarian diet gets the diet-safe risotto, never the parmesan one; others keep the main one', () => {
    const sous = rankRecipe('sous_chef')!;
    for (const dietType of ['vegetarian', 'lacto_vegetarian', 'ovo_vegetarian', 'vegan']) expect(rewardRecipeId(sous, avoidedFor({ dietType }))).toBe(sous.safeId);
    expect(sous.safeContains).not.toContain('animalRennet');
    for (const dietType of [null, 'pescatarian', 'balanced']) expect(rewardRecipeId(sous, avoidedFor({ dietType }))).toBe(sous.id);
  });

  it('the server keeps the same ids out of "For you"', () => {
    const fs = require('fs');
    const path = require('path');
    const server: string = fs.readFileSync(path.join(__dirname, '../../../../backend/src/recipes/rankRecipes.ts'), 'utf8');
    const ids = [...server.matchAll(/'([0-9a-f-]{36})'/g)].map((m: RegExpMatchArray) => m[1]);
    expect([...ids].sort()).toEqual(RANK_RECIPES.flatMap((r) => [r.id, r.safeId]).sort());
  });
});
