/**
 * Backend constants
 * Shared constants for inventory categories and other app-wide values
 */

/**
 * Size of the "expiring soon" window, in days from today (0 = expires today).
 *
 * The window is INCLUSIVE on both ends and never includes already-expired items:
 * "expiring soon" is `daysLeft >= 0 && daysLeft <= EXPIRING_SOON_DAYS`, and
 * "expired" is the separate `daysLeft < 0` category. Every count and list in the
 * app must use these two definitions so the chat, the home badge and the fridge
 * snapshot can never disagree.
 *
 * Must stay equal to EXPIRING_SOON_DAYS in frontend/src/config/constants.ts.
 * Both packages have a test asserting the value so they cannot silently diverge.
 */
export const EXPIRING_SOON_DAYS = 3;

export const INVENTORY_CATEGORIES = {
  // Fridge categories
  VEGETABLES_FRUITS: 'vegetables_fruits',
  DAIRY_EGGS: 'dairy_eggs',
  MEAT_FISH_PROTEIN: 'meat_fish_protein',
  GRAINS_BAKERY: 'grains_bakery',
  FATS_OILS: 'fats_oils',
  READY_MEALS_LEFTOVERS: 'ready_meals_leftovers',
  SWEETS_SNACKS: 'sweets_snacks',
  // Pantry categories
  GRAINS_PASTA: 'grains_pasta',
  LEGUMES_BEANS: 'legumes_beans',
  SPICES_SEASONINGS: 'spices_seasonings',
  BAKING: 'baking',
  CANNED_GOODS_JARS: 'canned_goods_jars',
  DRINKS: 'drinks',
  OILS_VINEGAR_SAUCES: 'oils_vinegar_sauces',
} as const;

export const INVENTORY_LOCATIONS = {
  FRIDGE: 'fridge',
  FREEZER: 'freezer',
  PANTRY: 'pantry',
  LONG_TERM: 'longTerm',
} as const;
