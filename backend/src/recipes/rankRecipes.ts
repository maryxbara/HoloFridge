/**
 * Library recipes Holo keeps for ranks (main and dietary-safe), seeded by
 * scripts/seedStreakRecipes.ts --set ranks from recipes/rankRecipeRecords.ts.
 * They stay out of "For you" like the streak recipes.
 *
 * Same ids as `frontend/src/achievements/rankRecipes.ts`; change both together.
 */
export const RANK_RECIPE_IDS: ReadonlySet<string> = new Set<string>([
  // Mariia's four (6 Nov 2026): commis, line cook, sous chef, chef de cuisine.
  'ef82546c-8ea5-43eb-b003-a0284fca99b4',
  'd99943bd-912f-40a9-ae6f-2995b5baec88',
  '7c26568a-cb22-47b2-ab45-4239648c7cab',
  '899c2d10-3c86-4c53-9c13-5a7c75429cd3',
  // Their dietary-safe alternatives, same ranks in the same order.
  '04a2647f-e5fe-4ea9-a240-fc3efc45ecb1',
  '87483f50-1697-41a5-be73-a45df1885e71',
  '3c9d7b2c-87df-40d6-a7df-6fad32dc7cb1',
  '129383d4-c08a-4e8f-b53e-72b69ee6099b',
]);
