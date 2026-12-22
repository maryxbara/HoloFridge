/**
 * Holo upgrade S17: diet goals on the Recipes page (C5).
 *
 * Mirrors `backend/src/recipes/diets.ts`. The primary goal is the one Profile
 * has always saved to `user_settings.diet_type` (camelCase keys such as
 * `glutenFree`); secondary goals (e.g. Vegetarian + High protein) stay on the
 * device in this store until S21 adds `user_settings.diet_tags`, and are sent
 * to `/api/recipes/for-you` as a query so the rail already honours them.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { useUserStore } from '@/store/useUserStore';

export const DIET_GOALS = [
  // Lifestyle — the original eleven, in the order the chips show them.
  'balanced',
  'high_protein',
  'low_carb',
  'vegetarian',
  'vegan',
  'mediterranean',
  'keto',
  'pescatarian',
  'gluten_free',
  'sugar_free',
  'paleo',
  // Lifestyle — more
  'flexitarian',
  'lacto_vegetarian',
  'ovo_vegetarian',
  'whole30',
  'carnivore',
  'raw_food',
  'dairy_free',
  'lactose_free',
  'low_fat',
  'low_calorie',
  'high_fiber',
  'nordic',
  'mind',
  // Therapeutic — usually set with a doctor or dietitian
  'gaps',
  'scd',
  'low_fodmap',
  'aip',
  'dash',
  'diabetic',
  'low_glycemic',
  'low_sodium',
  'renal',
  'low_histamine',
  'low_oxalate',
  'low_purine',
  'low_fiber',
  'anti_inflammatory',
  'low_iodine',
  // Religious
  'halal',
  'kosher',
] as const;
export type DietGoal = (typeof DIET_GOALS)[number];

/** The eight chips shown inline; the rest live behind "Edit". */
export const PRIMARY_CHIPS: readonly DietGoal[] = ['balanced', 'high_protein', 'low_carb', 'vegetarian', 'vegan', 'mediterranean', 'keto', 'pescatarian'];

/** Spellings that cannot be derived from a goal key; every key is also accepted as-is or without separators. */
const GOAL_ALIASES: Record<string, DietGoal> = {
  ketogenic: 'keto',
  pescetarian: 'pescatarian',
  fodmap: 'low_fodmap',
  diabetes: 'diabetic',
  autoimmune: 'aip',
  kidney: 'renal',
  low_salt: 'low_sodium',
  low_gi: 'low_glycemic',
  raw: 'raw_food',
  raw_vegan: 'raw_food',
};

const GOAL_LOOKUP: Record<string, DietGoal> = (() => {
  const out: Record<string, DietGoal> = {};
  for (const g of DIET_GOALS) {
    out[g] = g;
    out[g.replace(/_/g, '')] = g;
  }
  for (const [k, g] of Object.entries(GOAL_ALIASES)) {
    out[k] = g;
    out[k.replace(/_/g, '')] = g;
  }
  return out;
})();

export function goalFromDietType(dietType: string | null | undefined): DietGoal | null {
  if (!dietType) return null;
  const key = dietType
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return GOAL_LOOKUP[key] ?? GOAL_LOOKUP[key.replace(/_/g, '')] ?? null;
}

/** What Profile writes to `diet_type` for a goal; Balanced clears it. */
export function dietTypeFromGoal(goal: DietGoal | null): string | null {
  if (goal === 'gluten_free') return 'glutenFree';
  if (goal === 'sugar_free') return 'sugarFree';
  if (goal === null || goal === 'balanced') return null;
  return goal;
}

/**
 * The Profile diet picker's keys: "none" plus every goal as Profile spells it
 * in `diet_type` (`glutenFree`, `sugarFree`, otherwise the goal key). Labels
 * live under `profile.dietTypes.*`.
 */
export const PROFILE_DIET_KEYS: readonly string[] = ['none', ...DIET_GOALS.filter((g) => g !== 'balanced').map((g) => dietTypeFromGoal(g) as string)];

/** Goals in display order: primary first, then secondary, deduped. */
export function allGoals(primary: DietGoal | null, secondary: readonly DietGoal[]): DietGoal[] {
  const out: DietGoal[] = [];
  const push = (g: DietGoal | null) => {
    if (g && !out.includes(g)) out.push(g);
  };
  push(primary);
  secondary.forEach(push);
  return out;
}

/** Chip row order: the primary chips, with any selected extra goal appended so it is visible. */
export function chipOrder(selected: readonly DietGoal[]): DietGoal[] {
  const extras = selected.filter((g) => !PRIMARY_CHIPS.includes(g));
  return [...PRIMARY_CHIPS, ...extras];
}

interface DietGoalsState {
  /** Device-side secondary goals; the primary is `useUserStore.settings.dietType`. */
  secondary: DietGoal[];
  /** Tap a chip: becomes the primary (saved to diet_type); tapping the primary again clears to Balanced. */
  pick: (goal: DietGoal) => Promise<void>;
  /** Edit sheet result: first = primary, rest = secondary. */
  setAll: (goals: DietGoal[]) => Promise<void>;
}

async function savePrimary(goal: DietGoal | null): Promise<void> {
  const dietType = dietTypeFromGoal(goal);
  // Sent as diet_type, cleared as an explicit null; kept pending until it lands.
  useUserStore.getState().saveSettings({ dietType: dietType ?? undefined });
}

export const useDietGoalsStore = create<DietGoalsState>()(
  persist(
    (set, get) => ({
      secondary: [],
      pick: async (goal) => {
        const current = goalFromDietType(useUserStore.getState().settings.dietType) ?? 'balanced';
        const next = goal === current ? null : goal === 'balanced' ? null : goal;
        set({ secondary: get().secondary.filter((g) => g !== next) });
        await savePrimary(next);
      },
      setAll: async (goals) => {
        const [first = null, ...rest] = goals.filter((g) => g !== 'balanced');
        set({ secondary: rest.filter((g, i) => rest.indexOf(g) === i) });
        await savePrimary(first);
      },
    }),
    { name: 'holo-diet-goals', storage: zustandStorage, partialize: (s) => ({ secondary: s.secondary }) },
  ),
);

/** Hook: current primary goal (Balanced when none saved). */
export function usePrimaryGoal(): DietGoal {
  return useUserStore((s) => goalFromDietType(s.settings.dietType) ?? 'balanced');
}
