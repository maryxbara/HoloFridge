/**
 * Which exact recipe a Holo suggestion means (Mariia, 8 Oct: "open exactly what
 * Holo is suggesting, not just the page"). Pure: picks from the fridge-ranked
 * library recipes the device already holds (`cachedForYouRecipes`), most
 * complete first, so the dish Holo names is one the fridge can mostly make.
 * No fetch, no AI; null when nothing fits and the card falls back to its page.
 */

import type { Card } from './rules';
import type { ForYouItem } from '@/recipes/rotation';

/** Kcal per serving as the recipe page quotes it; null when unknown. */
const kcalOf = (r: ForYouItem): number | null => (typeof r.kcal_per_serving === 'number' ? r.kcal_per_serving : null);

/** Only recipes the fridge mostly covers count as "from your fridge". */
const mostlyCovered = (r: ForYouItem): boolean => r.total > 0 && r.matched / r.total >= 0.5;

export function resolveCardRecipe(card: Card, recipes: readonly ForYouItem[]): ForYouItem | null {
  if (!recipes.length) return null;
  const covered = recipes.filter(mostlyCovered);
  const from = covered.length ? covered : recipes;

  switch (card.type) {
    case 'dinner_within_kcal': {
      // "a dinner that fits": the first dinner within what is left today.
      const remaining = Number(card.params.remaining);
      const dinners = from.filter((r) => r.meal_type === 'dinner');
      if (!dinners.length) return null;
      if (!Number.isFinite(remaining) || remaining <= 0) return dinners[0];
      return dinners.find((r) => kcalOf(r) != null && (kcalOf(r) as number) <= remaining) ?? dinners.find((r) => kcalOf(r) == null) ?? null;
    }
    case 'active_day_bigger_dinner': {
      // An active day earns the heartiest dinner among the best-covered ones.
      const dinners = from.filter((r) => r.meal_type === 'dinner').slice(0, 20);
      if (!dinners.length) return null;
      return dinners.reduce((best, r) => ((kcalOf(r) ?? 0) > (kcalOf(best) ?? 0) ? r : best), dinners[0]);
    }
    case 'protein_low': {
      // "a high-protein lunch from your fridge": the most protein among the best-covered lunches (any meal if none).
      const lunches = from.filter((r) => r.meal_type === 'lunch').slice(0, 30);
      const pick = (lunches.length ? lunches : from.slice(0, 30)).reduce<ForYouItem | null>((best, r) => (typeof r.protein_g === 'number' && (best == null || r.protein_g > (best.protein_g ?? 0)) ? r : best), null);
      return pick;
    }
    case 'slot_empty': {
      const slot = String(card.params.slot ?? '');
      return from.find((r) => r.meal_type === slot) ?? null;
    }
    case 'expiring_recipe': {
      // The recipe that uses the most of what is about to expire.
      const using = recipes.filter((r) => r.expiring_used > 0);
      if (!using.length) return null;
      return using.reduce((best, r) => (r.expiring_used > best.expiring_used ? r : best), using[0]);
    }
    default:
      return null;
  }
}
