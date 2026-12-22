/**
 * The share stories (12 Oct) for the fixture user: which stories appear, the
 * numbers they carry (the report's own), and the kitchen type the numbers give.
 */

import { computeAnalytics } from '../summary';
import {
  EMPTY_EXTRAS,
  badgeCard,
  beforeAfterCard,
  buildStoryCards,
  challengeCard,
  dinnersCard,
  fridgeCard,
  fromFridgeCard,
  haulCard,
  kitchenPills,
  kitchenType,
  kitchenTypeCard,
  plateCard,
  statementCard,
  storyFileName,
  zeroWasteDays,
  type StoryExtras,
} from '../share/storyCards';
import { NOW, ROLLUPS, fixtureAnalytics } from './fixtureUser';

const fmt = {
  money: (b: number | null) => (b == null ? '—' : `$${b}`),
  name: (s: string) => s,
  kcal: (n: number) => String(Math.round(n)),
  weekday: (d: string) => `wd:${d.slice(8)}`,
  dayMonth: (d: string) => `dm:${d.slice(8)}`,
};
const answers = (goals: ('waste' | 'spend' | 'balanced' | 'cook')[], compare = true) => ({ period: 'week' as const, goals, compare });
const extras = (over: Partial<StoryExtras> = {}): StoryExtras => ({ ...EMPTY_EXTRAS, today: '2026-10-12', ...over });
const input = (goals: ('waste' | 'spend' | 'balanced' | 'cook')[], ex: StoryExtras = extras()) => ({ answers: answers(goals), headline: 'Holo headline', fmt, extras: ex });

describe('statement', () => {
  const a = fixtureAnalytics();

  it('states the first goal with something to say, with the report numbers and the names behind them', () => {
    const waste = statementCard(a, answers(['waste']), fmt);
    expect(waste).toMatchObject({ goal: 'waste', eyebrow: { key: 'analytics.report.thisPeriod.week' } });
    expect(waste?.big).toEqual({ key: 'analytics.share.statement.waste.big', params: { count: 4 } });
    expect(waste?.sub).toEqual({ key: 'analytics.share.statement.waste.subMoney', params: { pct: 67, money: '$4.5' } });
    // The products used, most often first, three named and the rest counted.
    expect(waste?.names).toEqual(['Eggs', 'Cheese', 'Tomatoes']);
    expect(waste?.more).toBe(1);

    const cook = statementCard(a, answers(['cook']), fmt);
    expect(cook?.big).toEqual({ key: 'analytics.share.statement.cook.big', params: { count: 2 } });
    expect(cook?.sub).toEqual({ key: 'analytics.share.statement.cook.sub', params: { count: 4 } });
    expect(cook?.names).toEqual(['Chickpea bowl', 'Salmon & veg']);
    // The ids ride along so the picture names each recipe in the app language.
    expect(cook?.recipeIds).toEqual(['r2', 'r1']);

    // No prices → what was brought home, not what it cost.
    const spend = statementCard(a, answers(['spend']), fmt);
    expect(spend?.top).toEqual({ key: 'analytics.share.statement.bought.top' });
    expect(spend?.big).toEqual({ key: 'analytics.share.statement.bought.big', params: { count: 4 } });
    expect(spend?.names).toEqual(['Bananas', 'Lime', 'Oranges']);

    const balanced = statementCard(a, answers(['balanced']), fmt);
    expect(balanced?.big).toEqual({ key: 'analytics.share.statement.balanced.big', params: { n: 4, total: 6 } });
    expect(balanced?.sub).toEqual({ key: 'analytics.share.statement.balanced.sub', params: { kcal: '1380' } });
    expect(balanced?.names).toEqual([]);
  });

  it('skipped goals fall to waste; a goal without data falls to the next', () => {
    expect(statementCard(a, answers([]), fmt)?.goal).toBe('waste');
    const locked = fixtureAnalytics({ status: 'locked' });
    expect(statementCard(locked, answers(['balanced']), fmt)?.goal).toBe('waste');
  });

  it('nothing to state with no records', () => {
    const empty = computeAnalytics({ period: 'week', now: NOW, events: [], rollups: [], kcal: { status: 'locked' } });
    expect(statementCard(empty, answers(['waste']), fmt)).toBeNull();
  });
});

describe('before and after', () => {
  const a = fixtureAnalytics();

  it('this week against last: wasted 3 → 2, cooked 1 → 2', () => {
    const card = beforeAfterCard(a, answers(['waste']));
    expect(card?.rows).toEqual([
      { key: 'wasted', label: { key: 'analytics.share.beforeAfter.wasted' }, before: 3, after: 2 },
      { key: 'cooked', label: { key: 'analytics.share.beforeAfter.cooked' }, before: 1, after: 2 },
    ]);
    expect(card?.beforeLabel).toEqual({ key: 'analytics.report.legend.last.week' });
    expect(card?.holoLine).toEqual({ key: 'analytics.share.beforeAfter.line.both' });
  });

  it('only when the person asked to compare and the period before has records', () => {
    expect(beforeAfterCard(a, answers(['waste'], false))).toBeNull();
    const firstWeek = computeAnalytics({ period: 'week', now: NOW, events: [], rollups: ROLLUPS, kcal: { status: 'locked' } });
    expect(beforeAfterCard(firstWeek, answers(['waste']))).toBeNull();
  });
});

describe("the person's own kitchen", () => {
  const a = fixtureAnalytics();

  it('from my fridge: the latest recipe cooked, its servings and the period counts', () => {
    const card = fromFridgeCard(a, extras());
    expect(card).toMatchObject({ recipeId: 'r2', name: 'Chickpea bowl', eyebrow: { key: 'analytics.share.fromFridge.latest' } });
    expect(card?.tiles.map((t) => [t.key, t.value])).toEqual([
      ['servings', 2],
      ['usedInTime', 4],
      ['bought', 4],
    ]);
    // Cooked without the fridge → the plain home line; cooked today → "tonight".
    expect(card?.holoLine).toEqual({ key: 'analytics.share.fromFridge.line.home' });
    expect(fromFridgeCard(a, extras({ today: '2026-10-09' }))?.eyebrow).toEqual({ key: 'analytics.share.fromFridge.tonight' });
    const none = computeAnalytics({ period: 'week', now: NOW, events: [], rollups: [], kcal: { status: 'locked' } });
    expect(fromFridgeCard(none, extras())).toBeNull();
  });

  it('week of dinners: oldest first with the weekday, a dot for the fridge ones; needs two', () => {
    const card = dinnersCard(a, fmt);
    expect(card?.rows).toEqual([
      { recipeId: 'r1', day: 'wd:06', name: 'Salmon & veg', fromFridge: true },
      { recipeId: 'r2', day: 'wd:09', name: 'Chickpea bowl', fromFridge: false },
    ]);
    expect(card?.holoLine).toEqual({ key: 'analytics.share.dinners.line.fridge', params: { count: 1 } });
    const one = computeAnalytics({ period: 'week', now: NOW, events: [{ event_type: 'recipe_cooked', occurred_at: NOW.toISOString(), recipe_id: 'r9', recipe_name: 'Soup', servings: 1 }], rollups: [], kcal: { status: 'locked' } });
    expect(dinnersCard(one, fmt)).toBeNull();
  });

  it('haul: the products that came home, the list share, no money without prices', () => {
    const card = haulCard(a, fmt);
    expect(card?.spent).toBeNull();
    expect(card?.bought).toEqual({ key: 'analytics.share.haul.bought', params: { count: 4 } });
    expect(card?.fromList).toEqual({ key: 'analytics.share.haul.fromList', params: { count: 3 } });
    expect(card?.chips).toEqual(['Bananas', 'Lime', 'Oranges']);
    expect(card?.holoLine).toEqual({ key: 'analytics.share.haul.line.calm' });
  });

  it("plate: today's totals as the server stored them, macro shares from grams; none without meals or Kcal", () => {
    const plate = { kcal: 1380, target: 1650, proteinG: 72, carbsG: 160, fatG: 48, photo: null, items: ['Oats', 'Salmon & veg'] };
    const card = plateCard(a, extras({ plate }), fmt);
    expect(card?.kcal).toBe('1380');
    expect(card?.ofTarget).toEqual({ key: 'analytics.share.plate.ofTarget', params: { kcal: '1650' } });
    expect(card?.macros.map((m) => [m.key, m.grams, m.share])).toEqual([
      ['protein', 72, 21],
      ['carbs', 160, 47],
      ['fat', 48, 32],
    ]);
    expect(card?.holoLine).toEqual({ key: 'analytics.share.plate.line.onTarget' });
    expect(plateCard(a, extras(), fmt)).toBeNull();
    expect(plateCard(fixtureAnalytics({ status: 'locked' }), extras({ plate }), fmt)).toBeNull();
  });

  it('fridge tonight: the first two items make the Holo line; needs three items', () => {
    const items = [
      { name: 'Feta', emoji: 'emoji_0072', amount: '200 g' },
      { name: 'Spinach', emoji: null, amount: '' },
      { name: 'Tomatoes', emoji: null, amount: '4 pcs' },
    ];
    expect(fridgeCard(extras({ fridge: items }))).toMatchObject({ items, holoLine: { key: 'analytics.share.fridge.line', params: { first: 'Feta', second: 'Spinach' } } });
    expect(fridgeCard(extras({ fridge: items.slice(0, 2) }))).toBeNull();
  });

  it('badge: the latest earned, named through the achievements copy', () => {
    const badge = { key: 'clean_shelf', icon: 'reorder-three-outline', rim: '#D4AF37', rarity: 'rare' as const };
    expect(badgeCard(extras({ badge }))).toMatchObject({ badge, rarity: { key: 'achievementsV2.rarity.rare' }, title: { key: 'achievementsV2.badges.clean_shelf.title' } });
    expect(badgeCard(extras())).toBeNull();
  });

  it('challenge: days in a row without waste up to today; the fixture threw bananas away yesterday', () => {
    expect(zeroWasteDays(a, '2026-10-12')).toBe(1);
    expect(challengeCard(a, extras())).toBeNull();
    const at = (d: number) => new Date(2026, 9, d, 12).toISOString();
    const clean = computeAnalytics({ period: 'week', now: NOW, events: [{ event_type: 'inventory_consumed', occurred_at: at(8), product_name: 'Milk' }], rollups: [], kcal: { status: 'locked' } });
    expect(zeroWasteDays(clean, '2026-10-12')).toBe(7);
    expect(challengeCard(clean, extras())).toMatchObject({ day: 7, total: 7, title: { key: 'analytics.share.challenge.title.week', params: { day: 7, total: 7 } }, body: { key: 'analytics.share.challenge.body.done' } });
    const early = computeAnalytics({ period: 'week', now: NOW, events: [{ event_type: 'item_discarded', occurred_at: at(9), product_name: 'Kale' }, { event_type: 'inventory_consumed', occurred_at: at(10), product_name: 'Milk' }], rollups: [], kcal: { status: 'locked' } });
    expect(challengeCard(early, extras())).toMatchObject({ day: 3, body: { key: 'analytics.share.challenge.body.going' } });
  });
});

describe('kitchen type', () => {
  it('the fixture user shops from the list: 3 of 4 bought, and the most used products are named', () => {
    const a = fixtureAnalytics();
    expect(kitchenType(a)).toBe('list');
    expect(kitchenPills(a.current)).toEqual([
      { key: 'analytics.share.pills.usedInTime', params: { count: 4 } },
      { key: 'analytics.share.pills.cooked', params: { count: 2 } },
    ]);
    expect(kitchenTypeCard(a, fmt)?.mostUsed).toEqual({ key: 'analytics.share.kitchenType.mostUsed', params: { names: 'Eggs, Cheese, Tomatoes' } });
  });

  it('calm with four in five used in time; chef with three cooks a week; fresh otherwise; none without records', () => {
    const at = (d: number) => new Date(2026, 9, d, 12).toISOString();
    const used = (n: number) => Array.from({ length: n }, (_, i) => ({ event_type: 'inventory_consumed', occurred_at: at(6 + (i % 7)), product_name: `P${i}` }));
    const calm = computeAnalytics({ period: 'week', now: NOW, events: used(5), rollups: [], kcal: { status: 'locked' } });
    expect(kitchenType(calm)).toBe('calm');
    const cooks = Array.from({ length: 3 }, (_, i) => ({ event_type: 'recipe_cooked', occurred_at: at(7 + i), recipe_id: `r${i}`, recipe_name: 'Soup', servings: 1 }));
    const chef = computeAnalytics({ period: 'week', now: NOW, events: cooks, rollups: [], kcal: { status: 'locked' } });
    expect(kitchenType(chef)).toBe('chef');
    const fresh = computeAnalytics({ period: 'week', now: NOW, events: used(1), rollups: [], kcal: { status: 'locked' } });
    expect(kitchenType(fresh)).toBe('fresh');
    const none = computeAnalytics({ period: 'week', now: NOW, events: [], rollups: [], kcal: { status: 'locked' } });
    expect(kitchenType(none)).toBeNull();
  });
});

describe('all stories', () => {
  it('every story this report and device can back, in scroll order; Holo always', () => {
    const a = fixtureAnalytics();
    const cards = buildStoryCards(a, input(['waste']));
    expect(cards.map((c) => c.kind)).toEqual(['statement', 'fromFridge', 'beforeAfter', 'dinners', 'haul', 'kitchenType', 'holoSays']);
    expect(cards[cards.length - 1]).toEqual({ kind: 'holoSays', text: 'Holo headline', caption: { key: 'analytics.share.holoSays.caption' } });
    expect(storyFileName(cards[0], a)).toBe('holo-statement-2026-10-06-2026-10-12');

    // With the device extras the plate, fridge and badge join in their places.
    const full = buildStoryCards(
      a,
      input(['waste'], extras({
        plate: { kcal: 1380, target: 1650, proteinG: 72, carbsG: 160, fatG: 48, photo: null, items: [] },
        fridge: [
          { name: 'Feta', emoji: null, amount: '' },
          { name: 'Spinach', emoji: null, amount: '' },
          { name: 'Tomatoes', emoji: null, amount: '' },
        ],
        badge: { key: 'first_save', icon: 'leaf-outline', rim: '#32C0B5', rarity: 'common' },
      })),
    );
    expect(full.map((c) => c.kind)).toEqual(['statement', 'fromFridge', 'plate', 'beforeAfter', 'dinners', 'haul', 'fridge', 'kitchenType', 'badge', 'holoSays']);

    const empty = computeAnalytics({ period: 'week', now: NOW, events: [], rollups: [], kcal: { status: 'locked' } });
    expect(buildStoryCards(empty, input([])).map((c) => c.kind)).toEqual(['holoSays']);
  });
});
