/**
 * Every B5.9 trigger reproduced by a fixture, plus the rules of calm:
 * one card per page, 7-day dismiss, tips as fallback, page switched off after
 * three dismissals in a row.
 */
import { pickCard, pickCards, cardsForWidget, daysToExpiry, pageShouldSwitchOff, PAGE_OFF_PREFIX, type GuideContext } from '../../src/guide/rules';

const NOW = '2026-10-06T17:30:00.000Z'; // a Tuesday
const base = (over: Partial<GuideContext> = {}): GuideContext => ({
  tier: 'standard',
  now: { hour: 17, weekday: 2 },
  items: [],
  kcalTarget: null,
  kcalEaten: 0,
  likedRecipeSwap: null,
  favouriteLow: null,
  listTotal: null,
  budget: null,
  featuresOff: [],
  dismissals: {},
  nowIso: NOW,
  ...over,
});
const item = (id: string, name: string, days: number | null) => ({ id, name, daysToExpiry: days });
const daysAgo = (n: number) => new Date(Date.parse(NOW) - n * 86400000).toISOString();

describe('home', () => {
  it('two or more items expiring within 3 days → expiring_recipe with exactly those items', () => {
    const ctx = base({ items: [item('a', 'Milk', 1), item('b', 'Feta', 3), item('c', 'Rice', 40), item('d', 'Nodate', null)] });
    const card = pickCard('home', ctx);
    expect(card).toMatchObject({ type: 'expiring_recipe', prio: 1, itemIds: ['a', 'b'], params: { count: 2, first: 'Milk', second: 'Feta' }, hasNext: true });
  });

  it('one expiring item is not enough', () => {
    expect(pickCard('home', base({ items: [item('a', 'Milk', 1)] }))?.type).toBe('tip');
  });

  it('after 15:00 with < 40 % logged → dinner_within_kcal with the remaining kcal (Standard+)', () => {
    const ctx = base({ kcalTarget: 2000, kcalEaten: 500, now: { hour: 16, weekday: 2 } });
    expect(pickCard('home', ctx)).toMatchObject({ type: 'dinner_within_kcal', prio: 2, params: { remaining: 1500 } });
    expect(pickCard('home', base({ ...ctx, now: { hour: 14, weekday: 2 } }))?.type).toBe('tip');
    expect(pickCard('home', base({ ...ctx, kcalEaten: 900 }))?.type).toBe('tip');
    expect(pickCard('home', base({ ...ctx, tier: 'free' }))?.type).toBe('tip');
  });

  it('liked recipe 1–3 away with swaps → cook_it_anyway', () => {
    const ctx = base({ likedRecipeSwap: { recipe_key: 'shakshuka', title: 'Shakshuka', swaps: 2 } });
    expect(pickCard('home', ctx)).toMatchObject({ type: 'cook_it_anyway', prio: 2, params: { recipe: 'Shakshuka', swaps: 2 } });
  });

  it('priority: expiring beats kcal beats swaps; exactly one card', () => {
    const ctx = base({
      items: [item('a', 'Milk', 1), item('b', 'Feta', 2)],
      kcalTarget: 2000,
      kcalEaten: 100,
      likedRecipeSwap: { recipe_key: 'x', title: 'X', swaps: 1 },
    });
    expect(pickCard('home', ctx)?.type).toBe('expiring_recipe');
    expect(pickCard('home', { ...ctx, items: [] })?.type).toBe('dinner_within_kcal');
  });
});

describe('recipes', () => {
  it('pinned_suggestion for Premium only, with Next', () => {
    expect(pickCard('recipes', base({ tier: 'premium' }))).toMatchObject({ type: 'pinned_suggestion', hasNext: true });
    expect(pickCard('recipes', base({ tier: 'standard' }))?.type).toBe('tip');
  });
});

describe('shopping', () => {
  it('favourite low → favourite_restock', () => {
    expect(pickCard('shopping', base({ favouriteLow: { name: 'Oat milk' } }))).toMatchObject({ type: 'favourite_restock', params: { item: 'Oat milk' } });
  });
  it('list over budget → budget_swap with the overshoot', () => {
    expect(pickCard('shopping', base({ listTotal: 64.5, budget: 60 }))).toMatchObject({ type: 'budget_swap', params: { over: 4.5 } });
    expect(pickCard('shopping', base({ listTotal: 50, budget: 60 }))?.type).toBe('tip');
  });
  it('Saturday → weekly_list', () => {
    expect(pickCard('shopping', base({ now: { hour: 10, weekday: 6 } }))?.type).toBe('weekly_list');
    expect(pickCard('shopping', base({ now: { hour: 10, weekday: 5 } }))?.type).toBe('tip');
  });
  it('favourite and budget share prio 3; the first pushed wins, Saturday loses to both', () => {
    const c = pickCard('shopping', base({ favouriteLow: { name: 'Eggs' }, listTotal: 70, budget: 60, now: { hour: 10, weekday: 6 } }));
    expect(c?.type).toBe('favourite_restock');
  });
});

describe('profile', () => {
  it('first included-but-off feature → connect card', () => {
    expect(pickCard('profile', base({ featuresOff: ['health', 'kcal'] }))?.type).toBe('connect_health');
    expect(pickCard('profile', base({ featuresOff: ['kcal'] }))?.type).toBe('connect_kcal');
    expect(pickCard('profile', base())?.type).toBe('tip');
  });
});

describe('rules of calm', () => {
  it('a dismissed type hides for 7 days, then returns', () => {
    const ctx = base({ items: [item('a', 'Milk', 1), item('b', 'Feta', 2)], kcalTarget: 2000, kcalEaten: 0 });
    expect(pickCard('home', { ...ctx, dismissals: { expiring_recipe: daysAgo(6) } })?.type).toBe('dinner_within_kcal');
    expect(pickCard('home', { ...ctx, dismissals: { expiring_recipe: daysAgo(8) } })?.type).toBe('expiring_recipe');
  });

  it('tips are the fallback, and a dismissed tip leaves nothing', () => {
    expect(pickCard('home', base())?.type).toBe('tip');
    expect(pickCard('home', base({ dismissals: { tip: daysAgo(1) } }))).toBeNull();
  });

  it('three dismissals in a row switch the page off; the marker hides every card', () => {
    const d = { expiring_recipe: daysAgo(3), dinner_within_kcal: daysAgo(2), cook_it_anyway: daysAgo(1) };
    expect(pageShouldSwitchOff('home', d, NOW)).toBe(true);
    expect(pageShouldSwitchOff('home', { expiring_recipe: daysAgo(3), dinner_within_kcal: daysAgo(10) }, NOW)).toBe(false);
    const ctx = base({ items: [item('a', 'Milk', 1), item('b', 'Feta', 2)], dismissals: { [`${PAGE_OFF_PREFIX}home`]: daysAgo(40) } });
    expect(pickCard('home', ctx)).toBeNull();
    expect(pickCard('shopping', { ...ctx, now: { hour: 10, weekday: 6 } })?.type).toBe('weekly_list');
  });
});

describe('v2: ranked cards per page and widget', () => {
  const slot = (s: 'breakfast' | 'lunch' | 'dinner', title: string | null, startsInMin: number, logged = false) => ({ slot: s, title, startsInMin, logged });

  it('home returns every live candidate, best first, with widget and destination', () => {
    const ctx = base({
      tier: 'premium',
      now: { hour: 16, weekday: 2 },
      items: [item('a', 'Milk', 1), item('b', 'Feta', 2), item('c', 'Old yoghurt', -2)],
      itemCount: 60,
      kcalTarget: 2000,
      kcalEaten: 300,
      proteinTarget: 120,
      proteinEaten: 20,
      likedRecipeSwap: { recipe_key: 'x', title: 'X', swaps: 1 },
      favouriteLow: { name: 'Oat milk' },
      planToday: [slot('breakfast', 'Oats', -600, true), slot('lunch', 'Salad', -240, true), slot('dinner', null, 180)],
    });
    const cards = pickCards('home', ctx);
    expect(cards.map((c) => c.type)).toEqual(['expiring_recipe', 'dinner_within_kcal', 'cook_it_anyway', 'past_date_review', 'protein_low', 'slot_empty']);
    expect(cards).toHaveLength(6); // favourite_restock (prio 4, pushed last) falls off the cap
    expect(cards[0]).toMatchObject({ widget: 'fridge', destination: 'recipe', itemIds: ['a', 'b'] });
    expect(cards[3]).toMatchObject({ type: 'past_date_review', widget: 'fridge', destination: 'inventory', itemIds: ['c'], params: { count: 1, first: 'Old yoghurt' } });
    expect(pickCards('home', { ...ctx, planToday: null }).find((c) => c.type === 'favourite_restock')).toMatchObject({ inlineAction: 'add_to_list', destination: 'shopping' });
    // pickCard still answers with the single best card.
    expect(pickCard('home', ctx)?.type).toBe('expiring_recipe');
  });

  it('a widget shows only its own cards, at most three', () => {
    const ctx = base({
      tier: 'premium',
      now: { hour: 16, weekday: 2 },
      items: [item('a', 'Milk', 1), item('b', 'Feta', 2), item('c', 'Old', -1)],
      itemCount: 40,
      kcalTarget: 2000,
      kcalEaten: 100,
    });
    const all = pickCards('home', ctx);
    expect(cardsForWidget(all, 'fridge').map((c) => c.type)).toEqual(['expiring_recipe', 'past_date_review', 'inventory_check']);
    expect(cardsForWidget(all, 'kcal').map((c) => c.type)).toEqual(['dinner_within_kcal']);
    expect(cardsForWidget(all, 'shopping')).toEqual([]);
    expect(cardsForWidget([...all, ...all], 'fridge')).toHaveLength(3);
  });

  it('inventory_check needs 15 items and never shows on the inventory page itself', () => {
    expect(pickCards('home', base({ itemCount: 14 })).map((c) => c.type)).toEqual([]);
    expect(pickCards('home', base({ itemCount: 15 }))[0]).toMatchObject({ type: 'inventory_check', params: { count: 15 }, destination: 'inventory' });
    expect(pickCards('inventory', base({ itemCount: 50 })).map((c) => c.type)).toEqual([]);
  });

  it('past-date items leave the expiring card and get their own review card', () => {
    const cards = pickCards('home', base({ items: [item('a', 'Milk', -1), item('b', 'Feta', 2)] }));
    expect(cards.map((c) => c.type)).toEqual(['past_date_review']);
  });

  it('protein_low after 13:00 under 35 % of the target, Standard+ with a kcal target', () => {
    const ctx = base({ now: { hour: 14, weekday: 2 }, kcalTarget: 2000, kcalEaten: 900, proteinTarget: 100, proteinEaten: 30 });
    expect(pickCards('kcal', ctx)).toMatchObject([{ type: 'protein_low', widget: 'kcal', params: { eaten: 30, target: 100 } }]);
    expect(pickCards('kcal', { ...ctx, proteinEaten: 40 })).toEqual([]);
    expect(pickCards('kcal', { ...ctx, now: { hour: 12, weekday: 2 } })).toEqual([]);
    expect(pickCards('kcal', { ...ctx, tier: 'free' })).toEqual([]);
  });

  it('photo_lunch between 11:00 and 14:00 when lunch is not logged, Premium only', () => {
    const ctx = base({ tier: 'premium', now: { hour: 12, weekday: 2 }, kcalTarget: 2000, kcalEaten: 900, lunchLogged: false });
    expect(pickCards('kcal', ctx)).toMatchObject([{ type: 'photo_lunch', destination: 'camera' }]);
    expect(pickCards('kcal', { ...ctx, lunchLogged: true })).toEqual([]);
    expect(pickCards('kcal', { ...ctx, now: { hour: 14, weekday: 2 } })).toEqual([]);
    expect(pickCards('kcal', { ...ctx, tier: 'standard' })).toEqual([]);
  });

  it('meal plan: slot_due inside ±60 min, slot_empty for a later empty slot (not on the kcal page)', () => {
    const plan = [slot('breakfast', 'Oats', -500, true), slot('lunch', 'Bowl', 30), slot('dinner', null, 300)];
    const home = pickCards('home', base({ tier: 'premium', planToday: plan }));
    expect(home.map((c) => c.type)).toEqual(['slot_due', 'slot_empty']);
    expect(home[0]).toMatchObject({ widget: 'meal_plan', destination: 'kcal', params: { slot: 'lunch', title: 'Bowl', minutes: 30 } });
    expect(pickCards('kcal', base({ tier: 'premium', planToday: plan })).map((c) => c.type)).toEqual(['slot_due']);
    expect(pickCards('home', base({ tier: 'standard', planToday: plan }))).toEqual([]);
    expect(pickCards('home', base({ tier: 'premium', planToday: [slot('lunch', 'Bowl', 90)] }))).toEqual([]);
  });

  it('shopping cards rank lower on home than on shopping; dismissals and page-off still apply', () => {
    const ctx = base({ favouriteLow: { name: 'Eggs' }, items: [item('a', 'Milk', 1), item('b', 'Feta', 2)] });
    expect(pickCards('home', ctx).map((c) => [c.type, c.prio])).toEqual([['expiring_recipe', 1], ['favourite_restock', 4]]);
    expect(pickCards('shopping', ctx).map((c) => [c.type, c.prio])).toEqual([['favourite_restock', 3]]);
    expect(pickCards('home', { ...ctx, dismissals: { expiring_recipe: daysAgo(1) } }).map((c) => c.type)).toEqual(['favourite_restock']);
    expect(pickCards('home', { ...ctx, dismissals: { [`${PAGE_OFF_PREFIX}home`]: daysAgo(1) } })).toEqual([]);
  });

  it('the tip carries no widget and no destination', () => {
    expect(pickCard('home', base())).toMatchObject({ type: 'tip', widget: null, destination: 'none' });
  });
});

describe('daysToExpiry', () => {
  it('counts civil days and tolerates missing dates', () => {
    expect(daysToExpiry('2026-10-09', '2026-10-06')).toBe(3);
    expect(daysToExpiry('2026-10-05T00:00:00Z', '2026-10-06')).toBe(-1);
    expect(daysToExpiry(null, '2026-10-06')).toBeNull();
  });
});
