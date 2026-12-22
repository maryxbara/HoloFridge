/**
 * Estimates behind "money saved" and "rescued" when the daily rollups have
 * nothing yet: Profile's insights and Analytics use the same numbers.
 */

export const DEFAULT_ITEM_WEIGHT_G = 500;

// Fallback takeout cost per serving when no country data (USD)
export const FALLBACK_TAKEOUT_COST = 10.0;
// Assume cooking saves ~50% vs takeout
export const COOKING_SAVINGS_RATIO = 0.5;
// Fallback avg food cost per kg (USD)
export const FALLBACK_AVG_COST_PER_KG = 4.0;

// Country-specific takeout cost per serving (USD) — mirrors DB seed data
export const COUNTRY_TAKEOUT_COSTS: Record<string, number> = {
  US: 15.0, GB: 13.5, DE: 12.0, FR: 13.0, ES: 10.5,
  IT: 11.0, PL: 7.5, UA: 5.0, RO: 7.0, RU: 6.5, LT: 9.0,
};

// Country-specific avg food cost per kg (USD) — mirrors DB seed data
export const COUNTRY_AVG_FOOD_COSTS: Record<string, number> = {
  US: 5.5, GB: 5.0, DE: 4.8, FR: 5.2, ES: 4.0,
  IT: 4.3, PL: 3.0, UA: 2.0, RO: 2.8, RU: 2.5, LT: 3.8,
};
