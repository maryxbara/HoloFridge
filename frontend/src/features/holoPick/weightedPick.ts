/**
 * Holo picks the winner — local weighted-random selection.
 *
 * Everything here is pure and on-device: no AI, no API calls, no network of any
 * kind. Weights are derived from data the app has already loaded (how many of a
 * recipe's ingredients are in inventory, and how many of those are expiring
 * soon). Recipes with more matched / expiring ingredients are nudged higher, but
 * selection stays weighted-random so the same candidates can produce different
 * winners on repeat plays.
 *
 * When no match/expiry data is available for a recipe, it falls back to the base
 * weight (neutral) so it still competes fairly.
 */

export interface HoloPickWeightInput {
  /** Recipe ingredients already present in inventory. */
  matchCount?: number;
  /** Total ingredients in the recipe. */
  totalIngredients?: number;
  /** Matched ingredients that are expiring soon. */
  expiringCount?: number;
}

export interface WeightedCandidate {
  id: string;
  weight: HoloPickWeightInput;
}

/**
 * Tunables. `base` keeps every candidate in the running (never zero weight);
 * `match`/`expiring` are gentle nudges — never large enough to make the pick
 * feel deterministic.
 */
export const HOLO_PICK_WEIGHTS = {
  base: 1,
  match: 4,
  expiring: 1.5,
} as const;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/** Resolve a single candidate's numeric weight from its (optional) match data. */
export function computeCandidateWeight(input: HoloPickWeightInput): number {
  let weight = HOLO_PICK_WEIGHTS.base;
  const { matchCount, totalIngredients, expiringCount } = input;

  if (
    typeof matchCount === 'number' &&
    typeof totalIngredients === 'number' &&
    totalIngredients > 0
  ) {
    const ratio = clamp(matchCount / totalIngredients, 0, 1);
    weight += ratio * HOLO_PICK_WEIGHTS.match;
  }

  if (typeof expiringCount === 'number' && expiringCount > 0) {
    weight += expiringCount * HOLO_PICK_WEIGHTS.expiring;
  }

  // Guard against non-finite / negative inputs so the roulette stays valid.
  return weight > 0 && Number.isFinite(weight) ? weight : HOLO_PICK_WEIGHTS.base;
}

/**
 * Weighted-random pick. Returns the winning candidate id, or null for an empty
 * list. A single candidate wins automatically. `rng` is injectable for tests.
 */
export function pickWeightedId(
  candidates: WeightedCandidate[],
  rng: () => number = Math.random,
): string | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0].id;

  const weights = candidates.map((c) => computeCandidateWeight(c.weight));
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) {
    // Degenerate fallback: uniform pick.
    return candidates[Math.floor(clamp(rng(), 0, 0.999999) * candidates.length)].id;
  }

  let threshold = rng() * total;
  for (let i = 0; i < candidates.length; i++) {
    threshold -= weights[i];
    if (threshold < 0) return candidates[i].id;
  }
  return candidates[candidates.length - 1].id;
}
