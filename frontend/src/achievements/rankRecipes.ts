/**
 * Library recipes Holo keeps for ranks: one per rank that lists `holo_recipe`
 * in its unlocks, with a dietary-safe one like the streak recipes. All eight
 * are Mariia's (6 Nov 2026), seeded by `backend/src/scripts/seedStreakRecipes.ts
 * --set ranks`; `contains` and `safeContains` follow the ingredients recorded
 * in `backend/src/recipes/rankRecipeRecords.ts`. A rank without one here
 * promises no recipe (Ranks list, rank sheet) and its level card ends with
 * "Lovely".
 *
 * Same ids as `backend/src/recipes/rankRecipes.ts`, which keeps them out of
 * "For you"; change both together.
 */

import type { Rank, RankKey } from './catalog';
import type { StreakReward } from '@/streak/rewards';

export interface RankRecipe extends Omit<StreakReward, 'day'> {
  rank: RankKey;
}

export const RANK_RECIPES: readonly RankRecipe[] = [
  {
    rank: 'commis',
    id: 'ef82546c-8ea5-43eb-b003-a0284fca99b4',
    safeId: '04a2647f-e5fe-4ea9-a240-fc3efc45ecb1',
    contains: ['dairy', 'lactose', 'treeNuts', 'honey', 'sulfites'],
    safeContains: ['legumes', 'citrus', 'seeds', 'sulfites'],
  },
  {
    rank: 'line_cook',
    id: 'd99943bd-912f-40a9-ae6f-2995b5baec88',
    safeId: '87483f50-1697-41a5-be73-a45df1885e71',
    contains: ['poultry', 'meatWithDairy', 'dairy', 'lactose', 'nightshades', 'alliums', 'citrus'],
    safeContains: ['nightshades', 'alliums', 'citrus'],
  },
  {
    rank: 'sous_chef',
    id: '7c26568a-cb22-47b2-ab45-4239648c7cab',
    safeId: '3c9d7b2c-87df-40d6-a7df-6fad32dc7cb1',
    // Parmesan is made with animal rennet: a vegetarian diet gets the diet-safe risotto.
    contains: ['rice', 'mushrooms', 'alliums', 'alcohol', 'sulfites', 'dairy', 'lactose', 'celery', 'animalRennet'],
    safeContains: ['rice', 'mushrooms', 'alliums', 'yeast', 'citrus', 'celery'],
  },
  {
    rank: 'chef_de_cuisine',
    id: '899c2d10-3c86-4c53-9c13-5a7c75429cd3',
    safeId: '129383d4-c08a-4e8f-b53e-72b69ee6099b',
    contains: ['fish', 'gluten', 'wheat', 'dairy', 'lactose', 'citrus', 'alliums', 'legumes'],
    safeContains: ['nightshades', 'seeds', 'citrus', 'alliums', 'legumes'],
  },
];

export function rankRecipe(rank: RankKey): RankRecipe | null {
  return RANK_RECIPES.find((r) => r.rank === rank) ?? null;
}

/** The rank opens a Holo recipe, and one is kept for it. */
export function promisesRecipe(rank: Rank): boolean {
  return rank.unlocks.includes('holo_recipe') && rankRecipe(rank.key) !== null;
}
