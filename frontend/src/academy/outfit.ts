/**
 * Holo's outfit on the Academy path (plan P7): what he wears grows with the
 * day reached. Every Academy screen that shows Holo as the figure loads him
 * through `holoOutfitForDay`, so new art is a file swap:
 * - days 1–6: holo.png (plain);
 * - days 7–13: academy/outfit_d7.png (the jacket; plain Holo until that art lands);
 * - days 14–20: academy/outfit_d14.png (jacket and cap; the chef hat until then);
 * - day 21: ranks/maitre.png (the full look).
 *
 * Certificates and the Holo Chef diploma (Academy v2) show Holo in the chef
 * hat whatever the day: HOLO_CERTIFICATE.
 */

export type HoloOutfit = 'plain' | 'jacket' | 'jacket_cap' | 'maitre';

const ART: Readonly<Record<HoloOutfit, number>> = {
  plain: require('@/assets/holo/holo.png'),
  jacket: require('@/assets/holo/academy/outfit_d7.png'),
  jacket_cap: require('@/assets/holo/academy/outfit_d14.png'),
  maitre: require('@/assets/holo/ranks/maitre.png'),
};

export function holoOutfit(day: number): HoloOutfit {
  if (day >= 21) return 'maitre';
  if (day >= 14) return 'jacket_cap';
  if (day >= 7) return 'jacket';
  return 'plain';
}

export const holoOutfitForDay = (day: number): number => ART[holoOutfit(day)];

export const HOLO_CERTIFICATE: number = require('@/assets/holo/holo_chef.png');
