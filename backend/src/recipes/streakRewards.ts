import { RANK_RECIPE_IDS } from './rankRecipes.js';

/**
 * Library recipes Holo keeps for streak milestones (3, 7, 14, 30, 60, 90, 180,
 * 365). They stay out of "For you" so each one is new when it unlocks.
 *
 * Same ids as `frontend/src/streak/rewards.ts`; change both together.
 */
export const STREAK_RECIPE_IDS: ReadonlySet<string> = new Set([
  // Mariia's eight (20 Oct 2026), seeded by scripts/seedStreakRecipes.ts.
  '4eb35f5b-9156-4e43-86f2-cf23fe445955',
  '5f0e828c-205c-49c4-a7c6-98cb61d30936',
  'e601c184-59e4-475a-ae56-cf7fe988ccbb',
  '109d49d7-b9ff-463e-b06a-0bf231c27b04',
  '18aa356f-0ffb-4d8b-9ac5-2611ed9116e7',
  '74231a12-d400-4b29-929a-0d78d790681f',
  '6f2be7a5-aee1-4c7b-b347-657ded3dea12',
  '200dbf2a-302a-4f95-9e93-0ee65c2bb21b',
  // Their dietary-safe alternatives, same days in the same order.
  'e96bade0-94a4-4759-bcc4-715d8ffe2a6c',
  '8f8a3dd7-2c31-4a27-8da1-86580676ba21',
  'bfb60f47-29e3-41fe-bd10-1fd4ea197f5a',
  '75739c3c-d10a-49d2-9181-aabf206cc7e5',
  'd854d5da-6b3f-4706-84f1-4a12b378498b',
  '1d85dfd8-f77e-4954-b637-b562d306c7d0',
  '63c75aa5-61a6-4621-aa4f-5f307c98a7a0',
  '8c0300e6-802c-411c-ab21-14eb372b2784',
]);

/**
 * Every recipe that has been a streak reward. Cooking one counts towards the
 * Holo recipes achievement, so the provisional list (until 20 Oct 2026) stays
 * here and nobody's progress drops when rewards change.
 */
export const HOLO_RECIPE_IDS: ReadonlySet<string> = new Set([
  ...STREAK_RECIPE_IDS,
  ...RANK_RECIPE_IDS,
  // Vegetarian rewards for days 3, 14 and 60 until the dietary-safe set.
  '5aaac674-1235-4330-9080-007c18e7b623',
  '7f6537d7-f482-4a7e-9746-e98aa072db0d',
  'f43d8944-443d-4431-91ba-86f46b383e4e',
  '5bb6e582-4229-4fd8-8024-75bfd12a21d6',
  '681c6bff-43e1-4ed7-8bfa-a0b25766cb79',
  '0ae7bbdb-9d88-4f5f-a7de-c053089213f1',
  'eed4fbef-c7a5-43f9-9965-64c69163fcae',
  '60ff4291-b8ad-488d-a2ef-b5a980f5e0d2',
  'a99912d3-11d3-4e0e-ad1c-3d3beeca11a0',
  'da4654fc-8692-4890-988c-626e20310a69',
  '66ce6a36-5a54-4612-9eb8-927179d11ead',
  '88b71f7d-010b-4713-8954-bea69bffd6ad',
  '3625cd50-c5d7-4192-81da-be731f8fd460',
  '3b657512-30a1-4a31-81a8-c0b3a301ab0b',
  '78c67f5a-a049-4654-9b65-f8ddb89f5f4e',
]);

/** Not a recipe Holo keeps for a streak day or a rank. */
export function notStreakReward(recipe: { id?: string | null }): boolean {
  return !recipe.id || (!STREAK_RECIPE_IDS.has(recipe.id) && !RANK_RECIPE_IDS.has(recipe.id));
}
