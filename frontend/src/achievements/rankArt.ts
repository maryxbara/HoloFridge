/**
 * Holo at each rank of the brigade (12 Oct, Mariia's renders, background
 * removed): the plain apprentice with his whisk, the Commis with the scarf
 * and salad bowl, the Line Cook in the apron, the Sous Chef in the jacket
 * with the menu, the Chef de Cuisine with the gold cloche, the Maître with
 * the silver cloche and red scarf. The ranks list, the level card, the
 * level-up card, the rank sheet, the Home header and the share stories all
 * draw the same picture for the same rank. Literal requires — Metro bundles
 * only those.
 */

import { rankForLevel, type RankKey } from './catalog';

/** Bundled image ids (what `require` returns for a PNG), so they fit every `Image` and the hologram. */
/* eslint-disable @typescript-eslint/no-var-requires */
export const RANK_HOLO: Record<RankKey, number> = {
  apprentice: require('@/assets/holo/ranks/apprentice.png'),
  commis: require('@/assets/holo/ranks/commis.png'),
  line_cook: require('@/assets/holo/ranks/line_cook.png'),
  sous_chef: require('@/assets/holo/ranks/sous_chef.png'),
  chef_de_cuisine: require('@/assets/holo/ranks/chef_de_cuisine.png'),
  maitre: require('@/assets/holo/ranks/maitre.png'),
};
/* eslint-enable @typescript-eslint/no-var-requires */

/** The picture for the rank a level belongs to. */
export function rankHoloForLevel(level: number): number {
  return RANK_HOLO[rankForLevel(level).key];
}
