/**
 * Holo Collection (7 Oct 2026): six ranks, fourteen awards, XP by rarity × tier.
 * Pure helpers only — the DB is mocked away.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { CHEF_RANKS, calculateXpSummary, type Achievement } from '../../src/services/achievementService';

const row = (type: string, tier: string, xp?: number): Achievement => ({
  id: `${type}:${tier}`,
  achievement_type: type,
  tier,
  unlocked_at: '2026-10-07T00:00:00Z',
  seen: true,
  metadata: xp == null ? {} : { xp },
});

describe('chef ranks', () => {
  it('has six ranks, rising from 0 to 12 000 XP', () => {
    expect(CHEF_RANKS.map((r) => r.level)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(CHEF_RANKS[0].xpRequired).toBe(0);
    expect(CHEF_RANKS[CHEF_RANKS.length - 1].xpRequired).toBe(12000);
    for (let i = 1; i < CHEF_RANKS.length; i++) expect(CHEF_RANKS[i].xpRequired).toBeGreaterThan(CHEF_RANKS[i - 1].xpRequired);
  });
});

describe('calculateXpSummary', () => {
  it('starts as Apprentice with nothing unlocked', () => {
    const s = calculateXpSummary([]);
    expect(s).toMatchObject({ totalXp: 0, level: 1, rankName: 'Apprentice', currentLevelXp: 0, nextLevelXp: 500, rankTier: 'early' });
  });

  it('weights tiers: silver 1×, gold 2×, diamond 3× of the rarity base', () => {
    // curator is rare (120): 120 + 240 + 360 = 720
    const s = calculateXpSummary([row('curator', 'silver'), row('curator', 'gold'), row('curator', 'diamond')]);
    expect(s.totalXp).toBe(720);
    expect(s.level).toBe(2);
    expect(s.rankName).toBe('Keeper');
  });

  it('prefers the XP stored at unlock time', () => {
    expect(calculateXpSummary([row('rescuer', 'silver', 333)]).totalXp).toBe(333);
  });

  it('ignores rows of retired award types', () => {
    const s = calculateXpSummary([row('fridge_organizer', 'diamond_7', 9000), row('monthly_chef_habit', 'gold', 250)]);
    expect(s.totalXp).toBe(0);
    expect(s.level).toBe(1);
  });

  it('reaches Holo Legend only past 12 000 XP and then reports no next level', () => {
    const s = calculateXpSummary([
      row('house_rhythm', 'diamond', 2100), row('kept_journal', 'diamond', 2100), row('kept_journal', 'gold', 1400),
      row('the_hundred', 'diamond', 1200), row('grand_tour', 'diamond', 1200), row('zero_waste_run', 'diamond', 900),
      row('rescuer', 'diamond', 900), row('from_the_fridge', 'diamond', 900), row('in_the_frame', 'diamond', 900),
      row('clean_sweep', 'diamond', 900),
    ]);
    expect(s.totalXp).toBe(12500);
    expect(s.level).toBe(6);
    expect(s.rankTier).toBe('legendary');
    expect(s.nextLevelXp).toBe(0);
  });
});
