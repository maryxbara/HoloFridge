/**
 * Holo's find (Holo feels real, Phase 4; mockup `docs/mockups/holo-feels-real.png`,
 * panel 8): one small food-saving tip a day, picked for what is at home now.
 *
 * Tips live in `holo_tips` (authenticated read). A tip names two products,
 * one product, a category, or nothing (general). Today's pick takes the best
 * matching kind first: both products at home, then one, then a category,
 * then a general tip; inside that kind the user and the day choose, so the
 * find stays put all day. No match and no general tip: no find, and every
 * surface that shows it stays hidden. Rule-based, no AI.
 */

import { ingredientInList } from '@/utils/ingredientList';

export interface HoloTip {
  id: string;
  /** The № on the card. */
  n: number;
  /** `ingredient_catalog.canonical_key` values; two means "both at home". */
  productKeys: string[];
  /** An `INVENTORY_CATEGORIES` value. */
  category: string | null;
  /** Text per app language; `en` is always there. */
  text: Record<string, string>;
}

/** Null: a general tip, no reason line. */
export type FindReason = { kind: 'both' } | { kind: 'item'; item: string } | null;

export interface TodaysFind {
  tip: HoloTip;
  reason: FindReason;
}

export interface FridgeLine {
  name: string;
  category: string;
  quantity: number;
}

export function tipText(tip: HoloTip, language: string): string {
  return tip.text[language] || tip.text.en || '';
}

/** Why this tip fits what is at home; null when it does not (or is general). */
export function findReason(tip: HoloTip, fridge: readonly FridgeLine[], keyOf: (name: string) => string, stem: (key: string) => string): FindReason {
  const stocked = fridge.filter((f) => f.quantity > 0 && f.name.trim().length > 0);
  if (tip.productKeys.length > 0) {
    const hits = tip.productKeys.map((k) => stocked.find((f) => keyOf(f.name) === stem(k)));
    if (hits.some((h) => !h)) return null;
    return hits.length > 1 ? { kind: 'both' } : { kind: 'item', item: hits[0]!.name };
  }
  if (tip.category) {
    const hit = stocked.find((f) => f.category === tip.category);
    return hit ? { kind: 'item', item: hit.name } : null;
  }
  return null;
}

function kindOf(tip: HoloTip): 0 | 1 | 2 | 3 {
  if (tip.productKeys.length > 1) return 0;
  if (tip.productKeys.length === 1) return 1;
  return tip.category ? 2 : 3;
}

/** FNV-1a: the same user and day always land on the same tip. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function pickFind(
  tips: readonly HoloTip[],
  fridge: readonly FridgeLine[],
  userId: string,
  day: string,
  keyOf: (name: string) => string,
  stem: (key: string) => string,
): TodaysFind | null {
  const fits: TodaysFind[][] = [[], [], [], []];
  for (const tip of tips) {
    if (!tipText(tip, 'en')) continue;
    const kind = kindOf(tip);
    if (kind === 3) {
      fits[3].push({ tip, reason: null });
      continue;
    }
    const reason = findReason(tip, fridge, keyOf, stem);
    if (reason) fits[kind].push({ tip, reason });
  }
  const best = fits.find((f) => f.length > 0);
  if (!best) return null;
  const sorted = best.slice().sort((a, b) => a.tip.n - b.tip.n);
  return sorted[hash(`${userId}|${day}`) % sorted.length];
}

/**
 * A product name inside a sentence ("you have cherry tomatoes"): the
 * ingredient-list rule (`utils/ingredientList`). German keeps its noun
 * capitals; brands, acronyms and mixed-case words (Heinz, UHT, McCain) stay.
 */
export function inSentence(name: string, language: string): string {
  return ingredientInList(name, language);
}
