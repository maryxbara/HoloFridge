/**
 * S17 rotation: seen / cooked exclusion windows, the two-per-cuisine cap,
 * determinism per (recipe, date) and a changed order on the next day, diet
 * goal mapping onto library labels, allergens never offered.
 */

import { excludedKeys, fridgePool, ingredientNames, rankForYou, recipeKeyOf, shownAtFor, shownToday, tiebreak, type RotationRecipe } from '../../src/recipes/rotation';
import { DIET_GOALS, HARD_GOALS, dietFit, dietPromptLabel, dietTypeFromGoal, goalFromDietType, modelTagsForGoals, parseGoals, recipeFitsGoal } from '../../src/recipes/diets';

const NOW = new Date('2026-10-07T12:00:00Z');
const DATE = '2026-10-07';
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function recipe(id: string, over: Partial<RotationRecipe> = {}): RotationRecipe {
  return { id, recipe_key: `key-${id}`, title: `Recipe ${id}`, cuisine: 'italian', ingredients: [{ name: 'tomato' }, { name: 'pasta' }], ...over };
}
const FRIDGE = [{ name: 'tomato', expiration_date: daysAgo(-1) }, { name: 'pasta', expiration_date: null }];

describe('rotation exclusions', () => {
  it('excludes recipes shown within 14 days and cooked within 7, keeps older ones', () => {
    const seen = [
      { recipe_key: 'a', shown_at: daysAgo(13), cooked: false },
      { recipe_key: 'b', shown_at: daysAgo(15), cooked: false },
      { recipe_key: 'c', shown_at: daysAgo(6), cooked: true },
      { recipe_key: 'd', shown_at: daysAgo(8), cooked: true },
    ];
    expect([...excludedKeys(seen, NOW)].sort()).toEqual(['a', 'c']);
  });

  it('rankForYou drops seen keys, allergens and disliked ingredients', () => {
    const out = rankForYou({
      candidates: [
        recipe('1'),
        recipe('2', { ingredients: [{ name: 'peanut butter' }, { name: 'bread' }] }),
        recipe('3', { ingredients: [{ name: 'tomato' }, { name: 'olives' }] }),
        recipe('4'),
      ],
      inventory: FRIDGE,
      goals: [],
      allergens: ['peanut'],
      dislikes: ['olives'],
      seen: [{ recipe_key: 'key-4', shown_at: daysAgo(1), cooked: false }],
      date: DATE,
      now: NOW,
    });
    expect(out.map((r) => r.recipe.id)).toEqual(['1']);
  });

  it('rankForYou falls back to the least recently seen rows when the windows leave nothing (8 Oct)', () => {
    const out = rankForYou({
      candidates: [recipe('1'), recipe('2'), recipe('3')],
      inventory: FRIDGE,
      goals: [],
      allergens: [],
      dislikes: [],
      seen: [
        { recipe_key: 'key-1', shown_at: daysAgo(1), cooked: false },
        { recipe_key: 'key-2', shown_at: daysAgo(9), cooked: false },
        { recipe_key: 'key-3', shown_at: daysAgo(4), cooked: false },
      ],
      date: DATE,
      now: NOW,
      limit: 2,
    });
    // Oldest first, never empty; the 14-day window only yields when nothing unseen is left.
    expect(out.map((r) => r.recipe.id)).toEqual(['2', '3']);
  });
});

describe('rotation ranking', () => {
  it('ranks full matches with expiring items first and caps two per cuisine', () => {
    const candidates = [
      recipe('a', { cuisine: 'italian' }),
      recipe('b', { cuisine: 'italian', ingredients: [{ name: 'pasta' }, { name: 'cream' }] }),
      recipe('c', { cuisine: 'italian', ingredients: [{ name: 'tomato' }] }),
      recipe('d', { cuisine: 'thai', ingredients: [{ name: 'rice' }, { name: 'coconut' }] }),
      recipe('e', { cuisine: 'mexican', ingredients: [{ name: 'tomato' }, { name: 'beans' }] }),
    ];
    const out = rankForYou({ candidates, inventory: FRIDGE, goals: [], seen: [], date: DATE, now: NOW, limit: 4 });
    const ids = out.map((r) => r.recipe.id);
    expect(ids[0]).toBe('a'); // 2/2 matched, uses the expiring tomato
    expect(ids.filter((id) => ['a', 'b', 'c'].includes(id))).toHaveLength(2); // cuisine cap
    expect(ids).toContain('e');
    expect(out[0].expiringUsed).toBe(1);
    expect(out[0].missing).toEqual([]);
  });

  it('fridgePool: every fitting candidate at most two short, most complete first, no seen window or cuisine cap (8 Oct)', () => {
    const candidates = [
      recipe('a'), // 2/2
      recipe('b', { ingredients: [{ name: 'pasta' }, { name: 'basil' }] }), // 1 short
      recipe('c', { ingredients: [{ name: 'tomato' }] }), // 1/1
      recipe('d', { ingredients: [{ name: 'tomato' }, { name: 'beans' }, { name: 'corn' }] }), // 2 short
      recipe('e', { ingredients: [{ name: 'rice' }, { name: 'beans' }, { name: 'corn' }] }), // 3 short → out
      recipe('f', { ingredients: [{ name: 'milk' }], tags: ['contains-dairy'] }),
    ];
    const seen = [{ recipe_key: 'key-a', shown_at: daysAgo(1), cooked: false }];
    const out = fridgePool({ candidates, inventory: FRIDGE, goals: [], allergens: ['dairy'], seen, date: DATE, now: NOW });
    const ids = out.map((r) => r.recipe.id);
    expect(ids.slice(0, 2).sort()).toEqual(['a', 'c']);
    expect(ids).toEqual(expect.arrayContaining(['a', 'b', 'c', 'd']));
    expect(ids).not.toContain('e');
    expect(ids).not.toContain('f');
    expect(ids.indexOf('b')).toBeLessThan(ids.indexOf('d'));
  });

  it('is deterministic for a date and changes order between days on ties', () => {
    const candidates = Array.from({ length: 12 }, (_, i) => recipe(String(i), { cuisine: `c${i}`, ingredients: [{ name: 'rice' }] }));
    const run = (date: string) => rankForYou({ candidates, inventory: [], goals: [], seen: [], date, now: NOW, limit: 6 }).map((r) => r.recipe.id);
    expect(run(DATE)).toEqual(run(DATE));
    expect(run(DATE)).not.toEqual(run('2026-10-08'));
    expect(tiebreak('x', DATE)).toBeGreaterThanOrEqual(0);
    expect(tiebreak('x', DATE)).toBeLessThan(1);
  });

  it('helpers: key fallback, ingredient names, fixed shown_at with a second per rail slot', () => {
    expect(recipeKeyOf({ id: 'id1', recipe_key: null })).toBe('id1');
    expect(recipeKeyOf({ id: 'id1', recipe_key: 'k' })).toBe('k');
    expect(ingredientNames(['egg', { name: ' milk ' }, { quantity: 1 }, 7])).toEqual(['egg', 'milk']);
    expect(shownAtFor(DATE)).toBe('2026-10-07T00:00:00.000Z');
    expect(shownAtFor(DATE, 3)).toBe('2026-10-07T00:00:03.000Z');
    expect(shownAtFor(DATE, 500)).toBe('2026-10-07T00:00:59.000Z');
  });

  it("serves today's rail again in the same order; only other days' windows exclude (8 Oct)", () => {
    const candidates = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => recipe(id, { cuisine: `c${id}`, ingredients: [{ name: 'tomato' }, { name: id }] }));
    const first = rankForYou({ candidates, inventory: FRIDGE, goals: [], seen: [], date: DATE, now: NOW, limit: 4 }).map((r) => r.key);
    const seen = first.map((key, i) => ({ recipe_key: key, shown_at: shownAtFor(DATE, i), cooked: false }));
    expect(shownToday(seen, DATE)).toEqual(first);
    expect(shownToday(seen, '2026-10-08')).toEqual([]);
    // A row opened today (POST /seen stamps the real time) stays in its slot.
    seen.push({ recipe_key: first[0], shown_at: NOW.toISOString(), cooked: false });
    const again = rankForYou({ candidates, inventory: [{ name: first[3].slice(4), expiration_date: null }], goals: [], seen, date: DATE, now: NOW, limit: 4 }).map((r) => r.key);
    expect(again).toEqual(first);
    // The next day the window applies and the rail moves on.
    const tomorrow = rankForYou({ candidates, inventory: FRIDGE, goals: [], seen, date: '2026-10-08', now: new Date('2026-10-08T12:00:00Z'), limit: 4 }).map((r) => r.key);
    expect(tomorrow.some((k) => first.includes(k))).toBe(false);
  });
});

describe('diet goals', () => {
  it('maps Profile keys both ways', () => {
    expect(goalFromDietType('glutenFree')).toBe('gluten_free');
    expect(goalFromDietType('sugar-free')).toBe('sugar_free');
    expect(goalFromDietType('none')).toBeNull();
    expect(dietTypeFromGoal('gluten_free')).toBe('glutenFree');
    expect(dietTypeFromGoal('balanced')).toBeNull();
    expect(parseGoals('vegan,keto,bogus,vegan')).toEqual(['vegan', 'keto']);
  });

  it('hard goals remove, soft goals re-rank', () => {
    const veg = { diet_type: 'Vegetarian', tags: ['quick'] };
    const meat = { diet_type: null, tags: ['high-protein'], protein: 30 };
    expect(recipeFitsGoal(veg, 'vegetarian')).toBe(true);
    expect(recipeFitsGoal(meat, 'vegetarian')).toBe(false);
    expect(dietFit(meat, ['vegetarian'])).toBeNull();
    expect(dietFit(meat, ['high_protein'])).toBe(1);
    expect(dietFit(veg, ['high_protein', 'low_carb'])).toBe(0);
    expect(dietFit(veg, ['balanced'])).toBe(1);
    expect(recipeFitsGoal({ cuisine: 'Greek' }, 'mediterranean')).toBe(true);
    expect(rankForYou({ candidates: [recipe('m', { ...meat, ingredients: [{ name: 'chicken' }] })], inventory: [], goals: ['vegan'], seen: [], date: DATE, now: NOW })).toEqual([]);
  });

  it('maps goals onto the existing model tag enum only', () => {
    expect(modelTagsForGoals(['vegan', 'keto', 'paleo'])).toEqual(['vegan', 'low_carb', 'gluten_free', 'dairy_free']);
    expect(modelTagsForGoals(['balanced', 'mediterranean'])).toEqual([]);
    expect(modelTagsForGoals(['gaps'])).toEqual(['gluten_free']);
    expect(modelTagsForGoals(['aip'])).toEqual(['gluten_free', 'dairy_free']);
    expect(modelTagsForGoals(['lacto_vegetarian', 'low_fodmap'])).toEqual(['vegetarian']);
  });

  it('reads the therapeutic and religious diets in every spelling Profile or a query may send', () => {
    expect(goalFromDietType('gaps')).toBe('gaps');
    expect(goalFromDietType('GAPS')).toBe('gaps');
    expect(goalFromDietType('low_fodmap')).toBe('low_fodmap');
    expect(goalFromDietType('lowFodmap')).toBe('low_fodmap');
    expect(goalFromDietType('Low-FODMAP')).toBe('low_fodmap');
    expect(goalFromDietType('fodmap')).toBe('low_fodmap');
    expect(goalFromDietType('kidney')).toBe('renal');
    expect(goalFromDietType('halal')).toBe('halal');
    expect(goalFromDietType('ketogenic')).toBe('keto');
    expect(goalFromDietType('something else')).toBeNull();
    for (const g of DIET_GOALS) expect(goalFromDietType(dietTypeFromGoal(g) ?? 'balanced')).toBe(g);
    expect(parseGoals('gaps,dash,kosher')).toEqual(['gaps', 'dash', 'kosher']);
  });

  it('new goals are soft except the vegetarian variants, and match the base labels they can', () => {
    expect(HARD_GOALS.has('lacto_vegetarian')).toBe(true);
    expect(HARD_GOALS.has('gaps')).toBe(false);
    expect(HARD_GOALS.has('halal')).toBe(false);
    const plain = { diet_type: null, tags: ['quick'] };
    expect(dietFit(plain, ['gaps', 'low_fodmap'])).toBe(0);
    expect(dietFit(plain, ['lacto_vegetarian'])).toBeNull();
    expect(recipeFitsGoal({ tags: ['grain-free'] }, 'gaps')).toBe(true);
    expect(recipeFitsGoal({ tags: ['low-fodmap'] }, 'low_fodmap')).toBe(true);
    expect(recipeFitsGoal({ tags: ['dashi'] }, 'dash')).toBe(false);
    expect(recipeFitsGoal({ tags: ['low-sodium'] }, 'dash')).toBe(true);
    expect(recipeFitsGoal({ tags: ['strawberry'] }, 'raw_food')).toBe(false);
    expect(recipeFitsGoal({ tags: ['raw'] }, 'raw_food')).toBe(true);
    expect(recipeFitsGoal({ diet_type: 'Vegan' }, 'halal')).toBe(true);
    expect(recipeFitsGoal({ cuisine: 'Swedish' }, 'nordic')).toBe(true);
    expect(recipeFitsGoal({ cuisine: 'Italian' }, 'anti_inflammatory')).toBe(true);
  });

  it('prompt label spells out the diets a model would not know from the key', () => {
    expect(dietPromptLabel('vegetarian')).toBe('vegetarian');
    expect(dietPromptLabel('glutenFree')).toBe('gluten free');
    expect(dietPromptLabel('gaps')).toMatch(/^GAPS diet \(no grains/);
    expect(dietPromptLabel('low_fodmap')).toContain('onion, garlic');
    expect(dietPromptLabel('kosher')).toContain('no pork or shellfish');
    expect(dietPromptLabel('my own thing')).toBe('my own thing');
    expect(dietPromptLabel(null)).toBe('');
  });
});
