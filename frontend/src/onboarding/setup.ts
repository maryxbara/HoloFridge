/**
 * First-run setup (docs/mockups/introduction, setup-01..04).
 *
 * Pure data for the three setup steps and the "Your kitchen is ready" summary.
 * Option ids are stable storage values; the labels live under
 * `onboarding.setup.*` in i18n. The household choice is also mapped to the
 * existing `defaultServings` setting, the diet to `dietType` and the avoid
 * list to `allergies`, so Recipes and Profile pick the answers up unchanged.
 */

export const HOUSEHOLD_OPTIONS = ['one', 'two', 'family', 'many'] as const;
export type HouseholdId = (typeof HOUSEHOLD_OPTIONS)[number];

export const DIET_OPTIONS = [
  'everything',
  'vegetarian',
  'vegan',
  'pescatarian',
  'low_carb',
  'high_protein',
  'mediterranean',
] as const;
export type DietId = (typeof DIET_OPTIONS)[number];

export const AVOID_OPTIONS = ['nuts', 'dairy', 'gluten', 'eggs', 'shellfish', 'soy', 'sesame'] as const;
export type AvoidId = (typeof AVOID_OPTIONS)[number];

export const GOAL_OPTIONS = [
  'waste_less',
  'save_money',
  'eat_healthier',
  'save_time',
  'plan_family',
  'plan_week',
  /** Not a tile: a full-width row under the grid. After sign-in it opens the Trainer code before the plan page (useOnboardingHandoff). */
  'have_coach',
] as const;
export type GoalId = (typeof GOAL_OPTIONS)[number];

/**
 * The "fill your fridge" entry points on the ready screen. 'fridge' is the
 * first-run photo scan on the welcome allowance (onboarding/wow.ts); the
 * others are Premium and open the plan page first.
 */
export const FILL_ACTIONS = ['fridge', 'receipt', 'barcode', 'voice'] as const;
export type FillAction = (typeof FILL_ACTIONS)[number];

/**
 * The "Scan your fridge" run after sign-in: asking for AI consent, scanning,
 * making the recipe, and 'paywall' once the plan page is due on Home.
 * 'quick': the "What's in your fridge?" tap grid standing in front of the plan
 * page (consent declined, or "I'll do it later").
 */
export type WowStage = 'consent' | 'scan' | 'recipe' | 'paywall' | 'quick';

export interface SetupAnswers {
  household: HouseholdId | null;
  diet: DietId | null;
  avoid: AvoidId[];
  goals: GoalId[];
}

export const EMPTY_ANSWERS: SetupAnswers = { household: null, diet: null, avoid: [], goals: [] };

/** Portions Holo plans for by default; "5 or more" cooks big batches. */
export const HOUSEHOLD_SERVINGS: Record<HouseholdId, number> = {
  one: 1,
  two: 2,
  family: 4,
  many: 6,
};

/**
 * What each diet writes to `user_settings.diet_type`. The first three are
 * Profile's own keys; the other three are the Recipes diet-goal keys
 * (`recipes/diets.ts`), which Holo's chat context and the For-you rail read.
 * "Everything" clears the setting.
 */
export const DIET_TO_PROFILE: Partial<Record<DietId, string>> = {
  vegetarian: 'vegetarian',
  vegan: 'vegan',
  pescatarian: 'pescatarian',
  low_carb: 'low_carb',
  high_protein: 'high_protein',
  mediterranean: 'mediterranean',
};

/** Profile's `allergies` keys (ProfileScreen `allergyKeys`); nuts covers both nut keys. */
export const AVOID_TO_ALLERGIES: Record<AvoidId, string[]> = {
  nuts: ['peanuts', 'treeNuts'],
  dairy: ['dairy'],
  gluten: ['gluten'],
  eggs: ['eggs'],
  shellfish: ['shellfish'],
  soy: ['soy'],
  sesame: ['sesame'],
};

export function toggle<T>(list: readonly T[], id: T): T[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

/** Step index (0-based) → whether Continue is allowed. Goals and avoid are optional. */
export function canContinue(step: 'household' | 'diet' | 'goals', answers: SetupAnswers): boolean {
  if (step === 'household') return answers.household !== null;
  if (step === 'diet') return answers.diet !== null;
  return true;
}

export type SummaryChip =
  | { kind: 'household'; id: HouseholdId }
  | { kind: 'diet'; id: DietId }
  | { kind: 'avoid'; id: AvoidId }
  | { kind: 'goal'; id: GoalId };

/**
 * Chips under "Your kitchen is ready." in mockup order: household, diet,
 * each avoided food, then goals. "Everything" is not a restriction, so it is
 * not shown.
 */
export function summaryChips(answers: SetupAnswers): SummaryChip[] {
  const chips: SummaryChip[] = [];
  if (answers.household) chips.push({ kind: 'household', id: answers.household });
  if (answers.diet && answers.diet !== 'everything') chips.push({ kind: 'diet', id: answers.diet });
  for (const id of answers.avoid) chips.push({ kind: 'avoid', id });
  for (const id of answers.goals) chips.push({ kind: 'goal', id });
  return chips;
}

/** i18n key for one summary chip. */
export function summaryChipKey(chip: SummaryChip): string {
  switch (chip.kind) {
    case 'household':
      return `onboarding.setup.household.${chip.id}.title`;
    case 'diet':
      return `onboarding.setup.diet.options.${chip.id}`;
    case 'avoid':
      return `onboarding.setup.diet.avoidNo.${chip.id}`;
    case 'goal':
      return `onboarding.setup.goals.options.${chip.id}`;
  }
}

/** What the answers write into the existing user settings. */
export function toUserSettings(answers: SetupAnswers): {
  defaultServings?: number;
  dietType?: string;
  allergies?: string[];
} {
  const out: { defaultServings?: number; dietType?: string; allergies?: string[] } = {};
  if (answers.household) out.defaultServings = HOUSEHOLD_SERVINGS[answers.household];
  if (answers.diet && DIET_TO_PROFILE[answers.diet]) out.dietType = DIET_TO_PROFILE[answers.diet];
  if (answers.avoid.length) {
    out.allergies = [...new Set(answers.avoid.flatMap((a) => AVOID_TO_ALLERGIES[a]))];
  }
  return out;
}

/**
 * The same answers as the `PUT /api/users/settings` body, which is what Holo's
 * chat context and the recipe engine read. Explicit `null` / `[]` so a user who
 * answered "Everything" or picked nothing to avoid clears an older value.
 */
export function toServerSettings(answers: SetupAnswers): { diet_type: string | null; allergies: string[] } {
  return {
    diet_type: (answers.diet && DIET_TO_PROFILE[answers.diet]) || null,
    allergies: [...new Set(answers.avoid.flatMap((a) => AVOID_TO_ALLERGIES[a]))],
  };
}
