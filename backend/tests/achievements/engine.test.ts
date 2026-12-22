/**
 * Ranks, XP and badges v2: level arithmetic, per-day limits, the daily cap,
 * idempotent sources, badge evaluation, and the catalogue mirror with the
 * frontend (the two packages share no code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { BADGES, levelForXp, RANKS, rankForLevel, seasonFor, seasonWindow, UNVERIFIED_BADGES, XP_RULES, xpForLevel, xpToNext } from '../../src/achievements/catalog';
import { badgeXp, computeActionXp, evaluateBadges, isoWeek, localThreshold, longestRun, niceAmount, shopDays, summarize, visibleBadges, type SourceEvent } from '../../src/achievements/engine';
import { v2CacheKey, withV2Cache } from '../../src/achievements/cache';
import { v2QuerySchema } from '../../src/controllers/achievementController';

describe('levels and ranks', () => {
  it('needs 100 × level for the next level', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(3)).toBe(300);
    expect(xpForLevel(5)).toBe(1000);
    expect(xpForLevel(8)).toBe(2800);
    expect(xpForLevel(12)).toBe(6600);
    expect(xpForLevel(15)).toBe(10500);
    expect(xpForLevel(20)).toBe(19000);
    expect(xpToNext(5)).toBe(500);
    expect(xpToNext(20)).toBe(0);
  });

  it('Mariia at 1 340 XP is level 5 with 340 / 500', () => {
    const s = summarize(1340);
    expect(s.level).toBe(5);
    expect(s.inLevel).toBe(340);
    expect(s.levelSize).toBe(500);
    expect(s.remaining).toBe(160);
    expect(s.rank).toBe('line_cook');
  });

  it('level boundaries and the brigade', () => {
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(19000)).toBe(20);
    expect(levelForXp(50000)).toBe(20);
    expect(rankForLevel(1).key).toBe('apprentice');
    expect(rankForLevel(3).key).toBe('commis');
    expect(rankForLevel(7).key).toBe('line_cook');
    expect(rankForLevel(8).key).toBe('sous_chef');
    expect(rankForLevel(19).key).toBe('chef_de_cuisine');
    expect(rankForLevel(20).key).toBe('maitre');
    // Every level from 1 to 20 belongs to exactly one rank.
    for (let l = 1; l <= 20; l += 1) expect(RANKS.filter((r) => l >= r.from && l <= r.to)).toHaveLength(1);
  });
});

describe('XP from sources', () => {
  const ev = (source: SourceEvent['source'], day: string, id: string): SourceEvent => ({ source, day, id });

  it('pays the rule value and stops at the per-day limit', () => {
    const events = Array.from({ length: 8 }, (_, i) => ev('product_saved', '2026-10-09', `p${i}`));
    expect(computeActionXp(events).xp).toBe(60); // 6 × 10, two over the limit
    const cooked = Array.from({ length: 4 }, (_, i) => ev('recipe_cooked', '2026-10-09', `r${i}`));
    expect(computeActionXp(cooked).xp).toBe(45);
    const meals = Array.from({ length: 5 }, (_, i) => ev('meal_logged', '2026-10-09', `m${i}`));
    expect(computeActionXp(meals).xp).toBe(15);
  });

  it('counts a source once (idempotent) and a shop once a day', () => {
    const events = [ev('recipe_cooked', '2026-10-09', 'same'), ev('recipe_cooked', '2026-10-09', 'same'), ev('shop_finished', '2026-10-09', 'shop:2026-10-09'), ev('shop_finished', '2026-10-09', 'shop:2026-10-09')];
    expect(computeActionXp(events).xp).toBe(35);
  });

  it('caps a day at 150 XP, and a clean week sits outside the cap', () => {
    const events: SourceEvent[] = [
      ...Array.from({ length: 6 }, (_, i) => ev('product_saved', '2026-10-09', `p${i}`)), // 60
      ...Array.from({ length: 3 }, (_, i) => ev('recipe_cooked', '2026-10-09', `r${i}`)), // 45
      ev('shop_finished', '2026-10-09', 'shop'), // 20
      ...Array.from({ length: 3 }, (_, i) => ev('meal_logged', '2026-10-09', `m${i}`)), // 15 → 140 (no streak XP until S1)
    ];
    expect(computeActionXp(events).xp).toBe(140);
    const over = [...events, ...Array.from({ length: 2 }, (_, i) => ev('product_saved', '2026-10-08', `q${i}`))];
    expect(computeActionXp(over).byDay['2026-10-08']).toBe(20);
    const week = [...events, ev('clean_week', '2026-10-09', 'week:2026-W41')];
    expect(computeActionXp(week).byDay['2026-10-09']).toBe(190);
    const capped = [...events, ...Array.from({ length: 10 }, (_, i) => ev('recipe_cooked', '2026-10-09', `x${i}`))];
    expect(computeActionXp(capped).byDay['2026-10-09']).toBe(140); // per-source limits already hold it under the cap
  });

  it('a clean week is paid once per ISO week', () => {
    const events = [ev('clean_week', '2026-10-05', 'week:2026-W41'), ev('clean_week', '2026-10-09', 'week:2026-W41-dup')];
    expect(computeActionXp(events).xp).toBe(50);
    expect(isoWeek('2026-10-09')).toBe('2026-W41');
    expect(isoWeek('2026-01-01')).toBe('2026-W01');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
  });
});

describe('badges', () => {
  it('earned at target, unknown metrics stay locked and pay nothing', () => {
    const p = evaluateBadges({ first_save: 1, clean_shelf: 5, seven_calm_days: null, saved_50: 72 }, 'premium');
    const by = Object.fromEntries(p.map((b) => [b.key, b]));
    expect(by.first_save.earned).toBe(true);
    expect(by.clean_shelf).toMatchObject({ value: 5, target: 7, earned: false });
    expect(by.seven_calm_days).toMatchObject({ value: 0, earned: false, unknown: true });
    expect(by.saved_50.earned).toBe(true);
    expect(by.saved_100.unknown).toBe(true);
    expect(badgeXp(p)).toBe(30); // 10 + 20
  });

  it('Savings thresholds are the USD amounts in the user currency, on the 1-2-5 steps', () => {
    expect(localThreshold(50, 41.5)).toBe(2000);
    expect(localThreshold(100, 41.5)).toBe(5000);
    expect(localThreshold(500, 41.5)).toBe(20000);
    expect([50, 100, 500].map((usd) => localThreshold(usd, 0.92))).toEqual([50, 100, 500]);
    expect([50, 100, 500].map((usd) => localThreshold(usd, 0.79))).toEqual([50, 100, 500]);
    expect([50, 100, 500].map((usd) => localThreshold(usd, 4.6))).toEqual([200, 500, 2000]);
    expect(localThreshold(50, 1)).toBe(50);
    expect([7, 1.4, 3.2, 7.4, 7.6].map(niceAmount)).toEqual([5, 1, 2, 5, 10]);
    const by = Object.fromEntries(evaluateBadges({ saved_50: 1990, saved_100: 1990, saved_500: 1990 }, 'premium', 41.5).map((b) => [b.key, b]));
    expect(by.saved_50).toMatchObject({ value: 1990, target: 2000, earned: false });
    const at = Object.fromEntries(evaluateBadges({ saved_50: 2000 }, 'premium', 41.5).map((b) => [b.key, b]));
    expect(at.saved_50.earned).toBe(true);
    expect(at.first_save.target).toBe(1);
  });

  it('an earned Savings badge survives a threshold change, with its XP and the target it was earned at', () => {
    const metrics = { saved_50: 120, saved_100: 120, saved_500: 120 };
    const before = evaluateBadges(metrics, 'premium', 1, { currency: 'UAH' });
    expect(before.find((b) => b.key === 'saved_100')).toMatchObject({ target: 100, earned: true });
    const earned = new Map(before.filter((b) => b.earned && b.key.startsWith('saved_')).map((b) => [b.key, { target: b.target, currency: 'UAH' }]));

    const after = Object.fromEntries(evaluateBadges(metrics, 'premium', 41.5, { currency: 'UAH', earned }).map((b) => [b.key, b]));
    expect(after.saved_50).toMatchObject({ value: 120, target: 50, earned: true });
    expect(after.saved_100).toMatchObject({ value: 120, target: 100, earned: true });
    expect(after.saved_500).toMatchObject({ target: 20000, earned: false });
    expect(badgeXp(Object.values(after))).toBe(badgeXp(before));

    const otherCurrency = Object.fromEntries(evaluateBadges(metrics, 'premium', 0.92, { currency: 'EUR', earned }).map((b) => [b.key, b]));
    expect(otherCurrency.saved_50).toMatchObject({ target: 50, earned: true });
    expect(otherCurrency.saved_100).toMatchObject({ target: 100, earned: true });
  });

  it('badges without server evidence are never returned: Free sees 20, Standard and Premium 21 of the 24', () => {
    expect(BADGES).toHaveLength(24);
    expect(UNVERIFIED_BADGES).toEqual(['under_budget', 'family_table', 'balanced_week']);
    expect(evaluateBadges({}, 'free')).toHaveLength(20);
    expect(evaluateBadges({}, 'standard')).toHaveLength(21);
    const keys = evaluateBadges({ under_budget: 4, family_table: 5, balanced_week: 5 }, 'premium').map((b) => b.key);
    for (const k of UNVERIFIED_BADGES) expect(keys).not.toContain(k);
    expect(visibleBadges('premium').map((b) => b.key)).toEqual(keys);
  });

  it('a finished shop needs at least three purchases on one day', () => {
    const days = ['2026-10-03', '2026-10-03', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-05'];
    expect(shopDays(days)).toEqual(['2026-10-03']);
    expect(shopDays(days, 2)).toEqual(['2026-10-03', '2026-10-05']);
    expect(shopDays([])).toEqual([]);
  });

  it('longest run counts consecutive days only', () => {
    expect(longestRun(['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-05', '2026-10-06'])).toBe(3);
    expect(longestRun([])).toBe(0);
    expect(longestRun(['2026-12-31', '2027-01-01'])).toBe(2);
  });
});

describe('XP sources', () => {
  it('streak XP is not listed until the server can verify app opens', () => {
    expect(XP_RULES.map((r) => r.source)).toEqual(['product_saved', 'recipe_cooked', 'shop_finished', 'meal_logged', 'clean_week', 'academy']);
  });

  it('academy rows pay their own XP once, under the daily cap', () => {
    const day = '2026-11-09';
    const rows = [
      { source: 'academy' as const, day, id: 'c1', xp: 20 },
      { source: 'academy' as const, day, id: 'c1', xp: 20 },
      { source: 'academy' as const, day, id: 'c2', xp: 40 },
    ];
    expect(computeActionXp(rows).xp).toBe(60);
    const heavy = [...rows, ...Array.from({ length: 6 }, (_, i) => ({ source: 'recipe_cooked' as const, day, id: `r${i}` })), { source: 'academy' as const, day, id: 'c3', xp: 100 }];
    expect(computeActionXp(heavy).byDay[day]).toBe(150);
  });
});

describe('GET /api/achievements/v2/progress query', () => {
  it('accepts an integer offset −720..840 and an ISO 4217 currency, defaults otherwise', () => {
    expect(v2QuerySchema.parse({})).toEqual({ offset: 0, currency: 'USD' });
    expect(v2QuerySchema.parse({ offset: '180', currency: 'EUR' })).toEqual({ offset: 180, currency: 'EUR' });
    expect(v2QuerySchema.parse({ offset: '-720' }).offset).toBe(-720);
    expect(v2QuerySchema.parse({ offset: '840' }).offset).toBe(840);
  });

  it('rejects out-of-range, fractional, non-numeric offsets and bad currencies (→ 400)', () => {
    for (const q of [{ offset: '-721' }, { offset: '841' }, { offset: '1.5' }, { offset: 'abc' }, { currency: 'eur' }, { currency: 'EURO' }, { currency: '€' }]) {
      expect(v2QuerySchema.safeParse(q).success).toBe(false);
    }
  });

  it('has no user id field: the user comes from the auth token only', () => {
    expect(Object.keys(v2QuerySchema.shape)).toEqual(['offset', 'currency']);
  });
});

describe('60 s cache', () => {
  const fakeRedis = () => {
    const store = new Map<string, { v: string; ttl: number }>();
    return {
      store,
      get: jest.fn(async (k: string) => store.get(k)?.v ?? null),
      setEx: jest.fn(async (k: string, ttl: number, v: string) => void store.set(k, { v, ttl })),
    };
  };

  it('keys by user, offset and currency', () => {
    expect(v2CacheKey('u1', 180, 'EUR')).toBe('achv2:u1:180:EUR');
    expect(v2CacheKey('u1', 180, 'USD')).not.toBe(v2CacheKey('u1', 180, 'EUR'));
  });

  it('computes once per key within the TTL and serves the cached copy after', async () => {
    const redis = fakeRedis();
    const compute = jest.fn(async () => ({ n: 1 }));
    expect(await withV2Cache(redis, 'k', compute)).toEqual({ n: 1 });
    expect(await withV2Cache(redis, 'k', compute)).toEqual({ n: 1 });
    expect(compute).toHaveBeenCalledTimes(1);
    expect(redis.store.get('k')?.ttl).toBe(60);
  });

  it('without Redis, or when Redis fails, it still computes', async () => {
    const compute = jest.fn(async () => ({ n: 2 }));
    expect(await withV2Cache(null, 'k', compute)).toEqual({ n: 2 });
    const broken = { get: async () => { throw new Error('down'); }, setEx: async () => { throw new Error('down'); } };
    expect(await withV2Cache(broken, 'k', compute)).toEqual({ n: 2 });
    expect(compute).toHaveBeenCalledTimes(2);
  });
});

describe('seasons', () => {
  it('Dec–Feb is winter and the window closes at the end of February', () => {
    expect(seasonFor(new Date(Date.UTC(2026, 11, 15))).key).toBe('first_frost');
    expect(seasonFor(new Date(Date.UTC(2027, 0, 10))).key).toBe('first_frost');
    expect(seasonFor(new Date(Date.UTC(2026, 9, 9))).key).toBe('harvest_table');
    const w = seasonWindow(new Date(Date.UTC(2027, 0, 10)));
    expect(w.start.toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(w.end.toISOString().slice(0, 10)).toBe('2027-03-01');
  });
});

describe('catalogue mirror', () => {
  it('matches frontend/src/achievements/catalog.ts for ranks, levels and badges', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../../frontend/src/achievements/catalog.ts'), 'utf8');
    for (const r of RANKS) expect(src).toContain(`{ key: '${r.key}', from: ${r.from}, to: ${r.to},`);
    for (const b of BADGES) {
      expect(src).toContain(`{ key: '${b.key}', family: '${b.family}', rarity: '${b.rarity}', xp: ${b.xp}, target: ${b.target},`);
    }
    expect(src).toContain('return (100 * (l - 1) * l) / 2;');
    expect(src).toContain('export const DAILY_XP_CAP = 150;');
  });
});
