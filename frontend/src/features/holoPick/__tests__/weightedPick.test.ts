/**
 * Holo picks the winner — weighted-pick helper tests.
 * Confirms weighting nudges (inventory match + expiring soon), neutral fallback
 * when no data exists, and that selection stays random (not deterministic).
 */

import {
  computeCandidateWeight,
  pickWeightedId,
  HOLO_PICK_WEIGHTS,
  type WeightedCandidate,
} from '../weightedPick';

describe('computeCandidateWeight', () => {
  it('returns the base weight with no match/expiry data (neutral)', () => {
    expect(computeCandidateWeight({})).toBe(HOLO_PICK_WEIGHTS.base);
  });

  it('adds weight proportional to the inventory match ratio', () => {
    const full = computeCandidateWeight({ matchCount: 4, totalIngredients: 4 });
    const half = computeCandidateWeight({ matchCount: 2, totalIngredients: 4 });
    expect(full).toBeCloseTo(HOLO_PICK_WEIGHTS.base + HOLO_PICK_WEIGHTS.match);
    expect(half).toBeCloseTo(
      HOLO_PICK_WEIGHTS.base + 0.5 * HOLO_PICK_WEIGHTS.match,
    );
    expect(full).toBeGreaterThan(half);
  });

  it('adds weight for ingredients expiring soon', () => {
    const withExpiring = computeCandidateWeight({
      matchCount: 2,
      totalIngredients: 4,
      expiringCount: 2,
    });
    const withoutExpiring = computeCandidateWeight({
      matchCount: 2,
      totalIngredients: 4,
      expiringCount: 0,
    });
    expect(withExpiring).toBeGreaterThan(withoutExpiring);
    expect(withExpiring - withoutExpiring).toBeCloseTo(
      2 * HOLO_PICK_WEIGHTS.expiring,
    );
  });

  it('never drops below the base weight for degenerate inputs', () => {
    expect(computeCandidateWeight({ matchCount: -5, totalIngredients: 4 }))
      .toBeGreaterThanOrEqual(HOLO_PICK_WEIGHTS.base);
    expect(computeCandidateWeight({ matchCount: 1, totalIngredients: 0 }))
      .toBe(HOLO_PICK_WEIGHTS.base);
  });
});

describe('pickWeightedId', () => {
  it('returns null for no candidates', () => {
    expect(pickWeightedId([])).toBeNull();
  });

  it('auto-selects a single candidate', () => {
    expect(pickWeightedId([{ id: 'a', weight: {} }])).toBe('a');
  });

  it('is driven by the injected rng (deterministic in tests)', () => {
    const candidates: WeightedCandidate[] = [
      { id: 'a', weight: {} },
      { id: 'b', weight: {} },
    ];
    // Two equal weights (1 each), total 2. rng 0.1 → first, 0.9 → second.
    expect(pickWeightedId(candidates, () => 0.1)).toBe('a');
    expect(pickWeightedId(candidates, () => 0.9)).toBe('b');
  });

  it('can produce different winners for the same candidates (still random)', () => {
    const candidates: WeightedCandidate[] = [
      { id: 'a', weight: { matchCount: 3, totalIngredients: 4 } },
      { id: 'b', weight: {} },
    ];
    const winners = new Set<string | null>();
    let seed = 0;
    const rng = () => {
      seed += 0.37;
      return seed % 1;
    };
    for (let i = 0; i < 40; i++) winners.add(pickWeightedId(candidates, rng));
    // The weaker candidate should still win at least once.
    expect(winners.has('a')).toBe(true);
    expect(winners.has('b')).toBe(true);
  });

  it('favours the higher-weighted candidate over many runs', () => {
    const candidates: WeightedCandidate[] = [
      { id: 'strong', weight: { matchCount: 4, totalIngredients: 4, expiringCount: 3 } },
      { id: 'weak', weight: {} },
    ];
    let strong = 0;
    let seed = 0.123;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    for (let i = 0; i < 2000; i++) {
      if (pickWeightedId(candidates, rng) === 'strong') strong++;
    }
    expect(strong).toBeGreaterThan(1000); // clearly more than half
  });
});
