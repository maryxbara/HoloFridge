/**
 * Holo Collection (7 Oct 2026): six ranks, progress share, award icons cover
 * every award the backend defines.
 */
import { CHEF_RANKS, getRankForXp, getNextRank, getRankTier, rankProgress, ACHIEVEMENT_TYPE_ICONS, CATEGORY_CONFIG, RANK_UP_MESSAGES } from '../achievements';

describe('chef ranks', () => {
  it('has six ranks ending at Holo Legend', () => {
    expect(CHEF_RANKS).toHaveLength(6);
    expect(CHEF_RANKS[5]).toMatchObject({ level: 6, name: 'Holo Legend', xpRequired: 12000 });
  });

  it('maps XP to a rank and the next one', () => {
    expect(getRankForXp(0).level).toBe(1);
    expect(getRankForXp(499).level).toBe(1);
    expect(getRankForXp(500).level).toBe(2);
    expect(getNextRank(6)).toBeNull();
    expect(getNextRank(2)?.level).toBe(3);
  });

  it('progress is the share of the way to the next rank, full at the top', () => {
    expect(rankProgress(0)).toBe(0);
    expect(rankProgress(250)).toBe(0.5);
    expect(rankProgress(1000)).toBe(0.5);
    expect(rankProgress(20000)).toBe(1);
  });

  it('rank tiers climb one per level', () => {
    expect([1, 2, 3, 4, 5, 6].map(getRankTier)).toEqual(['early', 'medium', 'hard', 'elite', 'elite', 'legendary']);
  });
});

describe('awards', () => {
  it('has an icon for each of the fourteen awards and seven categories', () => {
    expect(Object.keys(ACHIEVEMENT_TYPE_ICONS)).toHaveLength(14);
    expect(Object.keys(CATEGORY_CONFIG)).toEqual(['fridge', 'waste', 'cooking', 'nutrition', 'shopping', 'holo', 'mastery']);
  });

  it('rank-up copy keeps the Holo voice: one sentence, no exclamation marks', () => {
    for (const m of RANK_UP_MESSAGES) {
      expect(m).not.toContain('!');
      expect(m.trim().endsWith('.')).toBe(true);
    }
  });
});
