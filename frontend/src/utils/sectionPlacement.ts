/**
 * Section placement helpers
 *
 * The home screen shows a fixed set of sections ("shelves") per storage tab.
 * A product only appears on a tab if its category matches one of that tab's
 * sections. Some products are catalogued with a category that has no section
 * on their default storage tab (e.g. every freezer item is tagged with a normal
 * category like "Meat & Fish" but the Freezer tab only has frozen_* sections).
 * Those products would silently disappear.
 *
 * Where a product is stored is decided by the shared storage rules
 * (utils/storageClassifier.ts). This file only keeps it visible:
 *  - resolveSectionKey(): when grouping items for display, map a normal category
 *    to the matching Freezer / Long-Term section so those tabs aren't empty.
 */

import { INVENTORY_CATEGORIES } from '@/config/constants';

export type StorageLocation = 'fridge' | 'freezer' | 'pantry' | 'longTerm';

// Categories that have a dedicated section on the Fridge tab.
const FRIDGE_SECTION_CATEGORIES = new Set<string>([
  INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  INVENTORY_CATEGORIES.DAIRY_EGGS,
  INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  INVENTORY_CATEGORIES.GRAINS_BAKERY,
  INVENTORY_CATEGORIES.FATS_OILS,
  INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
  INVENTORY_CATEGORIES.SWEETS_SNACKS,
  INVENTORY_CATEGORIES.JUST_USED,
]);

// Categories that have a dedicated section on the Pantry tab.
const PANTRY_SECTION_CATEGORIES = new Set<string>([
  // Room-temperature produce: potatoes, onions, garlic, pumpkin, bananas.
  INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  INVENTORY_CATEGORIES.GRAINS_PASTA,
  INVENTORY_CATEGORIES.LEGUMES_BEANS,
  INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  INVENTORY_CATEGORIES.BAKING,
  INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  INVENTORY_CATEGORIES.DRINKS,
  INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
]);

// Section keys used by the Freezer / Long-Term tabs (defined in HomeScreen).
const FREEZER_SECTION_KEYS = new Set<string>([
  'frozen_protein',
  'frozen_veg',
  'frozen_meals',
  'desserts',
  'ice',
]);

const LONG_TERM_SECTION_KEYS = new Set<string>([
  'bulk_storage',
  'ferments',
  'preserves',
  'emergency',
]);

// Map a normal category to the Freezer section it best belongs to.
const FREEZER_SECTION_BY_CATEGORY: Record<string, string> = {
  [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 'frozen_protein',
  [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 'frozen_veg',
  [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 'frozen_meals',
  [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 'desserts',
  [INVENTORY_CATEGORIES.DRINKS]: 'ice',
};

// Map a normal category to the Long-Term section it best belongs to.
const LONG_TERM_SECTION_BY_CATEGORY: Record<string, string> = {
  [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 'preserves',
};

// Best-match Fridge section for a category that has no dedicated Fridge shelf
// (e.g. a drink or oil the user stored in the fridge). Guarantees the product
// still shows on the Fridge tab instead of silently disappearing.
const FRIDGE_SECTION_BY_CATEGORY: Record<string, string> = {
  [INVENTORY_CATEGORIES.GRAINS_PASTA]: INVENTORY_CATEGORIES.GRAINS_BAKERY,
  [INVENTORY_CATEGORIES.BAKING]: INVENTORY_CATEGORIES.GRAINS_BAKERY,
  [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: INVENTORY_CATEGORIES.FATS_OILS,
  [INVENTORY_CATEGORIES.LEGUMES_BEANS]: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
};

// Best-match Pantry section for a category that has no dedicated Pantry shelf
// (e.g. dairy the user stored in the pantry).
const PANTRY_SECTION_BY_CATEGORY: Record<string, string> = {
  [INVENTORY_CATEGORIES.GRAINS_BAKERY]: INVENTORY_CATEGORIES.GRAINS_PASTA,
  [INVENTORY_CATEGORIES.FATS_OILS]: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  [INVENTORY_CATEGORIES.SWEETS_SNACKS]: INVENTORY_CATEGORIES.BAKING,
};

/**
 * The i18n key naming each shelf, for every section key the four tabs can
 * produce. Anything that resolves a product to a shelf and then shows that
 * shelf's name reads this, so a key can never fall through to a raw English
 * string like "bulk storage".
 */
const SECTION_NAME_KEYS: Record<string, string> = {
  [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 'home.categories.vegetablesFruits',
  [INVENTORY_CATEGORIES.DAIRY_EGGS]: 'home.categories.dairyEggs',
  [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 'home.categories.meatFishProtein',
  [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 'home.categories.grainsBakery',
  [INVENTORY_CATEGORIES.FATS_OILS]: 'home.categories.fatsOils',
  [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 'home.categories.readyMealsLeftovers',
  [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 'home.categories.sweetsSnacks',
  [INVENTORY_CATEGORIES.JUST_USED]: 'home.categories.justUsed',
  [INVENTORY_CATEGORIES.OTHER]: 'home.categories.other',
  [INVENTORY_CATEGORIES.GRAINS_PASTA]: 'home.pantryCategories.grainsPasta',
  [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 'home.pantryCategories.legumesBeans',
  [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 'home.pantryCategories.spicesSeasonings',
  [INVENTORY_CATEGORIES.BAKING]: 'home.pantryCategories.baking',
  [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 'home.pantryCategories.cannedGoodsJars',
  [INVENTORY_CATEGORIES.DRINKS]: 'home.pantryCategories.drinks',
  [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 'home.pantryCategories.oilsVinegarSauces',
  frozen_protein: 'home.freezerCategories.frozenProtein',
  frozen_veg: 'home.freezerCategories.frozenVeg',
  frozen_meals: 'home.freezerCategories.frozenMeals',
  desserts: 'home.freezerCategories.desserts',
  ice: 'home.freezerCategories.ice',
  bulk_storage: 'home.longTermCategories.bulkStorage',
  ferments: 'home.longTermCategories.ferments',
  preserves: 'home.longTermCategories.preserves',
  emergency: 'home.longTermCategories.emergency',
};

/** The i18n key for a shelf's name, or null when the key is not a shelf. */
export function getSectionNameKey(sectionKey: string): string | null {
  return SECTION_NAME_KEYS[sectionKey] ?? null;
}

/**
 * When grouping items into the sections of a storage tab, return the section key
 * an item should appear under. For Fridge / Pantry this is just the item's
 * category. For Freezer / Long-Term (whose sections use their own keys) a normal
 * category is mapped to the closest matching section so items aren't hidden.
 */
export function resolveSectionKey(
  category: string | undefined,
  location: StorageLocation,
): string {
  const cat = category || INVENTORY_CATEGORIES.OTHER;
  if (cat === INVENTORY_CATEGORIES.JUST_USED) return cat;

  if (location === 'freezer') {
    if (FREEZER_SECTION_KEYS.has(cat)) return cat;
    return FREEZER_SECTION_BY_CATEGORY[cat] || 'frozen_meals';
  }
  if (location === 'longTerm') {
    if (LONG_TERM_SECTION_KEYS.has(cat)) return cat;
    return LONG_TERM_SECTION_BY_CATEGORY[cat] || 'bulk_storage';
  }
  if (location === 'fridge') {
    if (FRIDGE_SECTION_CATEGORIES.has(cat)) return cat;
    return FRIDGE_SECTION_BY_CATEGORY[cat] || INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;
  }
  // pantry
  if (PANTRY_SECTION_CATEGORIES.has(cat)) return cat;
  return PANTRY_SECTION_BY_CATEGORY[cat] || INVENTORY_CATEGORIES.CANNED_GOODS_JARS;
}
