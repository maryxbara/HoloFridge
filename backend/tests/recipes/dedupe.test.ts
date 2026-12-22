import { describe, expect, test } from '@jest/globals';

// Deterministic group-choose logic mirroring backfill ordering
function chooseBest(group: Array<{ id: string; score: number; ingredientCount: number; stepCount: number }>) {
  const sorted = [...group].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.ingredientCount !== a.ingredientCount) return b.ingredientCount - a.ingredientCount;
    if (b.stepCount !== a.stepCount) return b.stepCount - a.stepCount;
    return a.id.localeCompare(b.id);
  });
  return { keep: sorted[0], drop: sorted.slice(1) };
}

describe('dedupe', () => {
  test('keeps highest quality in duplicate set', () => {
    const group = [
      { id: 'a', score: 70, ingredientCount: 5, stepCount: 4 },
      { id: 'b', score: 85, ingredientCount: 4, stepCount: 3 },
      { id: 'c', score: 85, ingredientCount: 6, stepCount: 4 }, // tie-breaker wins
    ];

    const { keep, drop } = chooseBest(group);
    expect(keep.id).toBe('c');
    expect(drop.map(d => d.id).sort()).toEqual(['a', 'b']);
  });
});


