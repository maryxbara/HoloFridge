/**
 * Ranks, XP and badges catalogue (proposal §2–§5) and the pure view helpers
 * behind the Profile level card and the Achievements page.
 */

import {
  BADGES,
  RANKS,
  SEASON_BADGES,
  UNVERIFIED_BADGES,
  XP_RULES,
  badge,
  currentSeason,
  levelForXp,
  levelProgress,
  nextRank,
  pastSeasons,
  rankForLevel,
  shownPastSeasons,
  visibleBadges,
  xpForLevel,
  xpToNext,
} from '../catalog';
import { EMPTY_V2, badgeViews, earnedCount, inCurrency, localThreshold, nextHint, niceAmount, profileStrip, weeksToRank, type AchievementsV2 } from '../progress';
import { badgeCopy, formatThreshold, groupThousands } from '../copy';
import { RANK_HOLO, rankHoloForLevel } from '../rankArt';

describe('levels (§3)', () => {
  it('XP to the next level is 100 × the current level', () => {
    expect(xpToNext(1)).toBe(100);
    expect(xpToNext(5)).toBe(500);
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(3)).toBe(300);
    expect(xpForLevel(5)).toBe(1000);
    expect(xpForLevel(8)).toBe(2800);
    expect(xpForLevel(12)).toBe(6600);
    expect(xpForLevel(15)).toBe(10500);
    expect(xpForLevel(20)).toBe(19000);
  });

  it('1340 XP is Level 5 with 340 of 500 in the level (the Profile mockup)', () => {
    expect(levelForXp(1340)).toBe(5);
    const p = levelProgress(1340);
    expect(p).toMatchObject({ level: 5, inLevel: 340, levelSize: 500, remaining: 160, totalXp: 1340 });
    expect(p.rank.key).toBe('line_cook');
    expect(p.nextIsNewRank).toBe(false);
    expect(p.nextRank?.key).toBe('sous_chef');
  });

  it('names the rank only when the next level is a new rank', () => {
    expect(levelProgress(xpForLevel(7) + 10).nextIsNewRank).toBe(true);
    expect(levelProgress(xpForLevel(6)).nextIsNewRank).toBe(false);
  });

  it('caps at Level 20 with nothing left to earn', () => {
    const p = levelProgress(50000);
    expect(p.level).toBe(20);
    expect(p.levelSize).toBe(0);
    expect(p.rank.key).toBe('maitre');
    expect(p.nextRank).toBeNull();
  });
});

describe('ranks (§4)', () => {
  it('six ranks cover levels 1–20 without gaps', () => {
    expect(RANKS.map((r) => r.key)).toEqual(['apprentice', 'commis', 'line_cook', 'sous_chef', 'chef_de_cuisine', 'maitre']);
    for (let l = 1; l <= 20; l += 1) expect(rankForLevel(l).from <= l && l <= rankForLevel(l).to).toBe(true);
    expect(rankForLevel(1).key).toBe('apprentice');
    expect(rankForLevel(3).key).toBe('commis');
    expect(rankForLevel(8).key).toBe('sous_chef');
    expect(rankForLevel(19).key).toBe('chef_de_cuisine');
    expect(nextRank(20)).toBeNull();
    expect(nextRank(4)?.key).toBe('line_cook');
  });
});

describe('badges (§5)', () => {
  it('has 24 badges, every key unique; the three without server evidence are not shown: Free sees 20, Standard 21', () => {
    expect(BADGES).toHaveLength(24);
    expect(new Set(BADGES.map((b) => b.key)).size).toBe(24);
    expect(UNVERIFIED_BADGES).toEqual(['under_budget', 'family_table', 'balanced_week']);
    expect(visibleBadges('free')).toHaveLength(20);
    expect(visibleBadges('standard')).toHaveLength(21);
    for (const k of UNVERIFIED_BADGES) expect(visibleBadges('premium').map((b) => b.key)).not.toContain(k);
    expect(BADGES.filter((b) => b.rarity === 'secret')).toHaveLength(1);
  });

  it('streak XP is not listed until the server can pay it', () => {
    expect(XP_RULES.map((r) => r.source)).toEqual(['product_saved', 'recipe_cooked', 'shop_finished', 'meal_logged', 'clean_week', 'academy']);
  });

  it('season badges all count recipes cooked in the window', () => {
    expect(SEASON_BADGES.every((b) => b.unit === 'recipes' && b.action === 'recipes')).toBe(true);
  });

  it('savings badge copy carries the user’s currency symbol', () => {
    expect(formatThreshold(50, 'EUR')).toBe('50€');
    expect(formatThreshold(50, 'GBP')).toBe('£50');
    expect(formatThreshold(500, 'PLN')).toBe('500 zł');
    expect(formatThreshold(100, 'XXX')).toBe('$100');
    const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k);
    expect(badgeCopy(t, badge('saved_50'), 'EUR', 'title')).toBe('achievementsV2.badges.saved.title:{"amount":"50€"}');
    expect(badgeCopy(t, badge('first_save'), 'EUR', 'title')).toBe('achievementsV2.badges.first_save.title');
  });

  it('seasons: one badge per quarter, the current one from the date, past ones never return', () => {
    expect(SEASON_BADGES.map((b) => b.key)).toEqual(['first_frost', 'spring_greens', 'summer_market', 'harvest_table']);
    const autumn = currentSeason(new Date(2026, 9, 9));
    expect(autumn.badge.key).toBe('harvest_table');
    expect(autumn.until.getMonth()).toBe(10);
    expect(autumn.until.getDate()).toBe(30);
    expect(currentSeason(new Date(2026, 0, 15)).badge.key).toBe('first_frost');
    const winter = currentSeason(new Date(2026, 11, 1));
    expect(winter.badge.key).toBe('first_frost');
    expect(winter.until.getFullYear()).toBe(2027);
    expect(pastSeasons(new Date(2026, 9, 9)).map((b) => b.key)).toEqual(['summer_market', 'spring_greens']);
  });

  it('Past seasons keeps earned ones that closed after the account was made', () => {
    const now = new Date(Date.UTC(2026, 10, 2));
    const past = [{ key: 'summer', earned: true }, { key: 'spring', earned: true }];
    expect(shownPastSeasons(past, now, null).map((p) => p.key)).toEqual(['summer', 'spring']);
    // Summer closed 1 Sep, spring closed 1 Jun (UTC).
    expect(shownPastSeasons(past, now, '2026-05-31T23:00:00Z').map((p) => p.key)).toEqual(['summer', 'spring']);
    expect(shownPastSeasons(past, now, '2026-06-01T00:00:00Z').map((p) => p.key)).toEqual(['summer']);
    expect(shownPastSeasons(past, now, '2026-10-01T00:00:00Z')).toEqual([]);
    expect(shownPastSeasons([{ key: 'summer', earned: false }, { key: 'spring', earned: true }], now, null).map((p) => p.key)).toEqual(['spring']);
    // Winter window wraps the year: in January the previous season (autumn) closed 1 Dec.
    const jan = new Date(Date.UTC(2027, 0, 10));
    expect(shownPastSeasons([{ key: 'autumn', earned: true }], jan, '2026-11-30T00:00:00Z').map((p) => p.key)).toEqual(['autumn']);
    expect(shownPastSeasons([{ key: 'autumn', earned: true }], jan, '2026-12-01T00:00:00Z')).toEqual([]);
  });
});

describe('view helpers', () => {
  const v2: AchievementsV2 = {
    ...EMPTY_V2,
    summary: { totalXp: 1340, level: 5, rank: 'line_cook', inLevel: 340, levelSize: 500, remaining: 160 },
    plan: 'standard',
    week: [{ day: '2026-10-03', xp: 40 }, { day: '2026-10-04', xp: 60 }],
    badges: [
      { key: 'first_save', value: 1, target: 1, earned: true, unknown: false },
      { key: 'clean_shelf', value: 5, target: 7, earned: false, unknown: false },
      { key: 'seven_calm_days', value: 0, target: 7, earned: false, unknown: true },
      { key: 'holos_favourite', value: 0, target: 1, earned: false, unknown: false },
    ],
  };

  it('joins server badges with the catalogue and fills Rhythm from the device streak', () => {
    const views = badgeViews(v2, 12);
    expect(views).toHaveLength(21);
    const by = (k: string) => views.find((v) => v.badge.key === k)!;
    expect(by('first_save').earned).toBe(true);
    expect(by('clean_shelf')).toMatchObject({ value: 5, target: 7, earned: false });
    expect(by('seven_calm_days')).toMatchObject({ value: 7, earned: true });
    expect(by('thirty_days')).toMatchObject({ value: 12, earned: false });
    expect(by('holos_favourite').hidden).toBe(true);
    expect(badgeViews(null, 0)).toHaveLength(20);
  });

  it('Savings targets read in the user currency, on the 1-2-5 steps, the server’s when it measured in it', () => {
    expect([50, 100, 500].map((usd) => localThreshold(usd, 'UAH'))).toEqual([2000, 5000, 20000]);
    expect([50, 100, 500].map((usd) => localThreshold(usd, 'EUR'))).toEqual([50, 100, 500]);
    expect(localThreshold(50, 'USD')).toBe(50);
    expect([7, 1.4, 3.2, 7.4, 7.6].map(niceAmount)).toEqual([5, 1, 2, 5, 10]);
    const local = (c: string) => badgeViews(null, 0, c).find((v) => v.badge.key === 'saved_50')!;
    expect(local('UAH')).toMatchObject({ target: 2000, badge: { target: 2000 } });
    const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k);
    expect(badgeCopy(t, local('UAH').badge, 'UAH', 'title', 'ua')).toBe('achievementsV2.badges.saved.title:{"amount":"2\u202F000₴"}');
    const served: AchievementsV2 = { ...v2, currency: 'UAH', badges: [{ key: 'saved_50', value: 2100, target: 2000, earned: true, unknown: false }] };
    expect(inCurrency(badge('saved_50'), served, 'UAH').target).toBe(2000);
    expect(inCurrency(badge('saved_50'), { ...served, badges: [{ ...served.badges[0], target: 3000 }] }, 'UAH').target).toBe(3000);
    expect(inCurrency(badge('saved_50'), served, 'EUR').target).toBe(50);
    expect(inCurrency(badge('first_save'), served, 'UAH')).toBe(badge('first_save'));
    // A badge earned before the threshold moved comes back with the target it was earned at.
    const kept: AchievementsV2 = { ...v2, currency: 'UAH', badges: [{ key: 'saved_50', value: 120, target: 50, earned: true, unknown: false }] };
    expect(badgeViews(kept, 0, 'UAH').find((v) => v.badge.key === 'saved_50')).toMatchObject({ target: 50, earned: true });
  });

  it('thousands are grouped per app language, a space separator always narrow', () => {
    expect(groupThousands(2000, 'ua')).toBe('2\u202F000');
    expect(groupThousands(20000, 'ru')).toBe('20\u202F000');
    expect(groupThousands(20000, 'fr')).toBe('20\u202F000');
    expect(groupThousands(2000, 'en')).toBe('2,000');
    expect(groupThousands(2000, 'de')).toBe('2.000');
    expect(groupThousands(500, 'ua')).toBe('500');
    expect(formatThreshold(5000, 'UAH', 'ua')).toBe('5\u202F000₴');
    expect(formatThreshold(2000, 'USD', 'en')).toBe('$2,000');
  });

  it('counts earned and rare, and picks four medals for the Profile strip', () => {
    const views = badgeViews(v2, 12);
    expect(earnedCount(views)).toEqual({ earned: 2, total: 21, rare: 0 });
    const strip = profileStrip(views);
    expect(strip).toHaveLength(4);
    expect(strip.slice(0, 2).every((v) => v.earned)).toBe(true);
    expect(strip[2].badge.key).toBe('clean_shelf');
    expect(strip.some((v) => v.hidden)).toBe(false);
  });

  it('suggests expiring products first, otherwise one recipe, nothing at the top level', () => {
    const p = levelProgress(1340);
    expect(nextHint(p, 3)).toEqual({ source: 'product_saved', count: 2, xp: 20 });
    expect(nextHint(p, 1)).toEqual({ source: 'product_saved', count: 1, xp: 10 });
    expect(nextHint(p, 0)).toEqual({ source: 'recipe_cooked', count: 1, xp: 15 });
    expect(nextHint(levelProgress(50000), 3)).toBeNull();
  });

  it('estimates weeks to a rank from this week’s pace', () => {
    const sousChef = RANKS.find((r) => r.key === 'sous_chef')!;
    // 1460 XP to go at 100 XP a week.
    expect(weeksToRank(1340, sousChef, v2.week)).toBe(15);
    expect(weeksToRank(1340, sousChef, [])).toBeNull();
    expect(weeksToRank(3000, sousChef, v2.week)).toBeNull();
  });
});

describe('rank art (12 Oct)', () => {
  it('every rank has its own Holo, and a level maps to its rank’s picture', () => {
    for (const rank of RANKS) expect(RANK_HOLO[rank.key]).toBeDefined();
    expect(rankHoloForLevel(1)).toBe(RANK_HOLO.apprentice);
    expect(rankHoloForLevel(3)).toBe(RANK_HOLO.commis);
    expect(rankHoloForLevel(7)).toBe(RANK_HOLO.line_cook);
    expect(rankHoloForLevel(11)).toBe(RANK_HOLO.sous_chef);
    expect(rankHoloForLevel(19)).toBe(RANK_HOLO.chef_de_cuisine);
    expect(rankHoloForLevel(20)).toBe(RANK_HOLO.maitre);
  });
});
