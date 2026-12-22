/**
 * Knowledge-layer section covers, bundled with the app (24 Nov 2026) so they
 * show without a storage upload. Keyed by academy_sections.key.
 */

/* eslint-disable @typescript-eslint/no-var-requires */
export const SECTION_COVERS: Record<string, number> = {
  allergies_swaps: require('@/assets/academy/covers/ac-allergies_swaps.jpg'),
  at_the_table: require('@/assets/academy/covers/ac-at_the_table.jpg'),
  cooking_with_kids: require('@/assets/academy/covers/ac-cooking_with_kids.jpg'),
  eating_for_goal: require('@/assets/academy/covers/ac-eating_for_goal.jpg'),
  family_rhythm: require('@/assets/academy/covers/ac-family_rhythm.jpg'),
  food_budget: require('@/assets/academy/covers/ac-food_budget.jpg'),
  freezer_guide: require('@/assets/academy/covers/ac-freezer_guide.jpg'),
  freshness_storage: require('@/assets/academy/covers/ac-freshness_storage.jpg'),
  hidden_calories: require('@/assets/academy/covers/ac-hidden_calories.jpg'),
  kitchen_basics: require('@/assets/academy/covers/ac-kitchen_basics.jpg'),
  kitchen_tools: require('@/assets/academy/covers/ac-kitchen_tools.jpg'),
  little_ones: require('@/assets/academy/covers/ac-little_ones.jpg'),
  meal_prep: require('@/assets/academy/covers/ac-meal_prep.jpg'),
  no_kitchen: require('@/assets/academy/covers/ac-no_kitchen.jpg'),
  nothing_wasted: require('@/assets/academy/covers/ac-nothing_wasted.jpg'),
  pairings: require('@/assets/academy/covers/ac-pairings.jpg'),
  ripeness: require('@/assets/academy/covers/ac-ripeness.jpg'),
  sauces_spices: require('@/assets/academy/covers/ac-sauces_spices.jpg'),
  seasonal: require('@/assets/academy/covers/ac-seasonal.jpg'),
  second_life: require('@/assets/academy/covers/ac-second_life.jpg'),
  smart_shopping: require('@/assets/academy/covers/ac-smart_shopping.jpg'),
  snacks: require('@/assets/academy/covers/ac-snacks.jpg'),
  travel: require('@/assets/academy/covers/ac-travel.jpg'),
  ways_of_eating: require('@/assets/academy/covers/ac-ways_of_eating.jpg'),
};

/** A card or section cover: the card's own URL first, then the bundled section cover. */
export function coverFor(sectionKey: string, url?: string | null): number | { uri: string } | null {
  if (url) return { uri: url };
  return SECTION_COVERS[sectionKey] ?? null;
}
