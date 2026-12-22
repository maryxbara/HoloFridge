/**
 * Library recipes Holo keeps for streak milestones. Each milestone has a main
 * recipe and a dietary-safe one (vegan, none of the major allergens) that
 * replaces it when the main one clashes with the user's diet or allergies.
 *
 * Same ids as `backend/src/recipes/streakRewards.ts`, which keeps them out of
 * "For you"; change both together. All sixteen are Mariia's (20 Oct 2026),
 * seeded by `backend/src/scripts/seedStreakRecipes.ts`; `contains` and
 * `safeContains` follow the ingredients and allergens recorded there.
 *
 * Unlocks are stored as milestone days, so a day keeps its unlock whichever
 * of its two recipes is shown.
 */

export interface StreakReward {
  day: number;
  id: string;
  safeId: string;
  /** What the main recipe contains, in Profile's allergy keys (`profile.allergiesList`), plus `animalRennet`. */
  contains: readonly string[];
  /** The same for the dietary-safe recipe. */
  safeContains: readonly string[];
}

export const STREAK_REWARDS: readonly StreakReward[] = [
  {
    day: 3,
    id: '4eb35f5b-9156-4e43-86f2-cf23fe445955',
    safeId: 'e96bade0-94a4-4759-bcc4-715d8ffe2a6c',
    contains: ['gluten', 'wheat', 'fish', 'eggs', 'dairy', 'lactose', 'avocado'],
    safeContains: ['avocado', 'legumes', 'tomatoes', 'nightshades', 'citrus', 'coconut', 'seeds'],
  },
  {
    day: 7,
    id: '5f0e828c-205c-49c4-a7c6-98cb61d30936',
    safeId: '8f8a3dd7-2c31-4a27-8da1-86580676ba21',
    contains: ['dairy', 'lactose', 'soy', 'sulfites', 'seeds', 'coconut', 'chocolate', 'caffeine', 'strawberries'],
    safeContains: ['seeds', 'legumes', 'coconut', 'chocolate', 'caffeine', 'strawberries'],
  },
  {
    day: 14,
    id: 'e601c184-59e4-475a-ae56-cf7fe988ccbb',
    safeId: 'bfb60f47-29e3-41fe-bd10-1fd4ea197f5a',
    contains: ['shellfish', 'crustaceans', 'soy', 'legumes', 'peanuts', 'rice', 'citrus'],
    safeContains: ['legumes', 'citrus', 'seeds'],
  },
  {
    day: 30,
    id: '109d49d7-b9ff-463e-b06a-0bf231c27b04',
    safeId: '75739c3c-d10a-49d2-9181-aabf206cc7e5',
    contains: ['gluten', 'wheat', 'dairy', 'lactose', 'mushrooms'],
    safeContains: ['mushrooms', 'legumes', 'alliums'],
  },
  {
    day: 60,
    id: '18aa356f-0ffb-4d8b-9ac5-2611ed9116e7',
    safeId: 'd854d5da-6b3f-4706-84f1-4a12b378498b',
    contains: ['poultry', 'meatWithDairy', 'dairy', 'lactose', 'alliums'],
    safeContains: ['legumes', 'alliums', 'tomatoes', 'nightshades'],
  },
  {
    day: 90,
    id: '74231a12-d400-4b29-929a-0d78d790681f',
    safeId: '1d85dfd8-f77e-4954-b637-b562d306c7d0',
    contains: ['oats', 'gluten', 'eggs', 'dairy', 'lactose', 'soy', 'strawberries'],
    safeContains: ['legumes', 'seeds', 'strawberries'],
  },
  {
    day: 180,
    id: '6f2be7a5-aee1-4c7b-b347-657ded3dea12',
    safeId: '63c75aa5-61a6-4621-aa4f-5f307c98a7a0',
    contains: ['dairy', 'lactose', 'eggs', 'gluten', 'wheat'],
    safeContains: ['seeds', 'coconut', 'chocolate', 'caffeine'],
  },
  {
    day: 365,
    id: '200dbf2a-302a-4f95-9e93-0ee65c2bb21b',
    safeId: '8c0300e6-802c-411c-ab21-14eb372b2784',
    contains: ['dairy', 'lactose', 'eggs', 'gluten', 'wheat', 'strawberries', 'corn'],
    safeContains: ['legumes', 'seeds', 'coconut', 'strawberries'],
  },
];

export const STREAK_RECIPE_IDS: readonly string[] = STREAK_REWARDS.flatMap((r) => [r.id, r.safeId]);

const REWARD_DAYS: readonly number[] = STREAK_REWARDS.map((r) => r.day);

/** The days a recipe opens on: 3, 7, 14, 30, 60, 90, 180, 365. */
export function isMilestone(day: number): boolean {
  return REWARD_DAYS.includes(day);
}

/** The next reward day after `count`; the last one once every day is passed. */
export function nextMilestone(count: number): number {
  return REWARD_DAYS.find((day) => day > count) ?? REWARD_DAYS[REWARD_DAYS.length - 1];
}

export function rewardFor(day: number): StreakReward | null {
  return STREAK_REWARDS.find((r) => r.day === day) ?? null;
}

/** The next milestone that has a recipe kept for it. */
export function nextReward(count: number): StreakReward | null {
  return STREAK_REWARDS.find((r) => r.day > count) ?? null;
}

/**
 * Reward days a streak of `best` days has reached. Milestones added after a
 * user passed them (180 and 365 replaced 120 and 150) are theirs as well.
 */
export function rewardDaysReached(best: number): number[] {
  return REWARD_DAYS.filter((day) => day <= best);
}

/** `animalRennet` is not an allergy: a recipe lists it for cheese made with it, like parmesan. */
const ANIMAL = ['fish', 'shellfish', 'crustaceans', 'molluscs', 'poultry', 'redMeat', 'pork', 'gelatin', 'animalRennet'];

/**
 * Diet goals (`recipes/diets.ts` keys) whose rules a streak recipe can break;
 * the rest never swap a reward. Keyed without separators so `glutenFree`,
 * `gluten_free` and `Gluten-free` all match.
 */
const DIET_AVOIDS: Record<string, readonly string[]> = {
  vegan: [...ANIMAL, 'dairy', 'lactose', 'eggs', 'honey'],
  rawfood: [...ANIMAL, 'dairy', 'lactose', 'eggs', 'honey'],
  vegetarian: ANIMAL,
  lactovegetarian: [...ANIMAL, 'eggs'],
  ovovegetarian: [...ANIMAL, 'dairy', 'lactose'],
  pescatarian: ['poultry', 'redMeat', 'pork', 'gelatin'],
  pescetarian: ['poultry', 'redMeat', 'pork', 'gelatin'],
  dairyfree: ['dairy', 'lactose'],
  lactosefree: ['lactose'],
  glutenfree: ['gluten', 'wheat'],
  kosher: ['shellfish', 'crustaceans', 'molluscs', 'pork', 'meatWithDairy'],
  halal: ['pork', 'alcohol'],
};

const goalKey = (raw: string | null | undefined) => (raw ?? '').toLowerCase().replace(/[^a-z]/g, '');

/** Allergy keys that also rule out narrower ones. */
const ALLERGY_COVERS: Record<string, readonly string[]> = {
  shellfish: ['crustaceans', 'molluscs'],
  dairy: ['lactose'],
  gluten: ['wheat'],
  nightshades: ['tomatoes'],
};

/**
 * Everything the user avoids: their allergies and what their diet goals rule
 * out. `dietType` is Profile's primary goal; `goals` the device-side extra ones.
 */
export function avoidedFor(profile: {
  dietType?: string | null;
  goals?: readonly string[] | null;
  allergies?: readonly string[] | null;
}): ReadonlySet<string> {
  const out = new Set<string>();
  for (const a of profile.allergies ?? []) {
    out.add(a);
    for (const narrower of ALLERGY_COVERS[a] ?? []) out.add(narrower);
  }
  for (const raw of [profile.dietType, ...(profile.goals ?? [])]) {
    for (const key of DIET_AVOIDS[goalKey(raw)] ?? []) out.add(key);
  }
  return out;
}

function clashes(contains: readonly string[], avoided: ReadonlySet<string>): boolean {
  return contains.some((key) => avoided.has(key));
}

/**
 * The recipe shown for a milestone: the main one unless it clashes with what
 * the user avoids, then the dietary-safe one (also when both clash; the recipe
 * page lists what it contains).
 */
export function rewardRecipeId(reward: Omit<StreakReward, 'day'>, avoided: ReadonlySet<string>): string {
  return clashes(reward.contains, avoided) ? reward.safeId : reward.id;
}

/** The dietary-safe recipe, for the line under the main one; null when it is the one shown. */
export function safeAlternativeId(reward: StreakReward, avoided: ReadonlySet<string>): string | null {
  return rewardRecipeId(reward, avoided) === reward.safeId ? null : reward.safeId;
}
