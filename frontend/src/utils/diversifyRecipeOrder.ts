/**
 * Diversity re-ranking for the Recipes list.
 *
 * The Recipes list is ranked PRIMARILY by ingredient match (how many of a
 * recipe's ingredients the user already has). That ranking is produced
 * elsewhere and passed in here already ordered (best match first).
 *
 * This pass only breaks up runs of near-identical recipes (e.g. tuna, tuna,
 * tuna) so consecutive items differ, WITHOUT promoting a clearly weaker match
 * above a stronger one. Variety only reorders recipes whose match scores are
 * comparable (within tolerance). It is a single deterministic pass over the
 * already-ranked list, so the same input always yields the same output.
 */

export interface DiversifyOptions {
  /**
   * How many of the most-recently-placed items a candidate's signature is
   * checked against. With the default of 1 we simply avoid placing two
   * recipes with the same signature back-to-back, which is enough to prevent
   * "tuna, tuna, tuna" style runs at the top of the list.
   */
  lookback?: number;
  /** Max absolute score gap still treated as "comparable" (default 1). */
  absoluteTolerance?: number;
  /** Max relative score gap still treated as "comparable" (default 0.10 = 10%). */
  percentTolerance?: number;
}

const DEFAULTS: Required<DiversifyOptions> = {
  lookback: 1,
  absoluteTolerance: 1,
  percentTolerance: 0.1,
};

/**
 * Two scores are "comparable" (so variety may reorder them) when they are
 * within either the absolute OR the relative tolerance. A clearly stronger
 * match is never demoted below a weaker one just for variety.
 */
function scoresComparable(
  a: number,
  b: number,
  absoluteTolerance: number,
  percentTolerance: number,
): boolean {
  const diff = Math.abs(a - b);
  if (diff <= absoluteTolerance) return true;
  const denom = Math.max(Math.abs(a), Math.abs(b), 1);
  return diff / denom <= percentTolerance;
}

/**
 * Re-orders an already match-ranked list to add variety.
 *
 * @param rankedItems Items already sorted best-match-first. Not mutated.
 * @param getSignature Returns a recipe's key signature (main ingredient +
 *   cuisine/category). Recipes sharing a signature are "near-identical".
 * @param getScore Returns a recipe's match score (higher = better match).
 */
export function diversifyRecipeOrder<T>(
  rankedItems: readonly T[],
  getSignature: (item: T) => string,
  getScore: (item: T) => number,
  options: DiversifyOptions = {},
): T[] {
  const { lookback, absoluteTolerance, percentTolerance } = {
    ...DEFAULTS,
    ...options,
  };

  if (rankedItems.length <= 2 || lookback < 1) {
    return [...rankedItems];
  }

  const remaining = [...rankedItems];
  const result: T[] = [];
  const recentSignatures: string[] = [];

  while (remaining.length > 0) {
    const head = remaining[0];
    const headSignature = getSignature(head);
    const headScore = getScore(head);

    let pickIndex = 0;

    // Only reorder when the best remaining item repeats a recent signature.
    if (recentSignatures.includes(headSignature)) {
      for (let k = 1; k < remaining.length; k++) {
        const candidate = remaining[k];
        const candidateSignature = getSignature(candidate);
        if (candidateSignature === headSignature) continue;
        if (recentSignatures.includes(candidateSignature)) continue;
        // Never promote a clearly weaker match above the current best.
        if (
          !scoresComparable(
            headScore,
            getScore(candidate),
            absoluteTolerance,
            percentTolerance,
          )
        ) {
          continue;
        }
        pickIndex = k;
        break;
      }
    }

    const [picked] = remaining.splice(pickIndex, 1);
    result.push(picked);

    recentSignatures.push(getSignature(picked));
    if (recentSignatures.length > lookback) {
      recentSignatures.shift();
    }
  }

  return result;
}
