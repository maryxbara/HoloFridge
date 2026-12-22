/**
 * Tests for the focus-ingredient guard in the premium recipe matcher.
 *
 * Regression: asking for "watermelon and bread" returned "Lebanese Chicken
 * Fattoush-Style Bowl (No Bread, No Sugar, GF)". The focus check counted
 * substring hits against the recipe title, so the words "No Bread" registered
 * as a bread match and earned the recipe a +50 bonus, promoting the one
 * candidate that explicitly omits the requested ingredient.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    rpc: jest.fn(),
    from: jest.fn(),
  },
}));

import { supabase } from '../../src/config/supabase';
import {
  negatesIngredient,
  evaluateFocusMatch,
  hasEnforceableFocus,
  matchRecipesFromDB,
  getFallbackRecipesFromDB,
} from '../../src/services/holoPremiumRecipeMatcher';
import type { FridgeSnapshot } from '../../src/services/fridgeSnapshotService';

const mockRpc = supabase.rpc as unknown as jest.Mock;
const mockFrom = supabase.from as unknown as jest.Mock;

const ing = (name: string) => ({ name, quantity: 1, unit: 'pcs' });

/** The exact recipe that caused the regression. */
const FATTOUSH = {
  id: 'recipe-fattoush',
  title: 'Lebanese Chicken Fattoush-Style Bowl (No Bread, No Sugar, GF)',
  ingredients: [
    ing('Chicken'),
    ing('Tomatoes'),
    ing('Onions'),
    ing('Lemon Juice'),
    ing('Romaine, chopped'),
    ing('Cucumber'),
    ing('Olive Oil'),
  ],
  steps: [
    { number: 1, description: 'Whisk olive oil + lemon + salt/pepper.' },
    { number: 2, description: 'Toss lettuce + cucumber + tomatoes + onion with dressing.' },
  ],
  cuisine: 'lebanese',
  meal_type: 'dinner',
  diet_type: null,
  tags: ['gluten-free'],
  total_time_minutes: 33,
  servings: 2,
  calories: 420,
  protein: 30,
  carbs: 18,
  fats: 22,
  image_url: '/api/recipe-photos/fattoush.jpg',
};

function snapshot(names: string[]): FridgeSnapshot {
  return {
    now_iso: new Date().toISOString(),
    items: names.map((name, i) => ({
      id: `item-${i}`,
      name,
      qty: 1,
      unit: 'pcs',
      category: 'other',
      location: 'fridge' as const,
      opened: false,
      expires_on: null,
      days_left: 9999,
    })),
    summary: { expiring_soon: [], low_stock: [], staples: [] },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  // Translation lookup: supabase.from(...).select(...).in(...).eq(...)
  mockFrom.mockReturnValue({
    select: jest.fn().mockReturnValue({
      in: jest.fn().mockReturnValue({
        eq: jest.fn().mockResolvedValue({ data: [], error: null }),
      }),
    }),
  });
});

describe('negatesIngredient', () => {
  it('detects the parenthesised exclusion that caused the regression', () => {
    expect(negatesIngredient(FATTOUSH.title, 'bread')).toBe(true);
    expect(negatesIngredient(FATTOUSH.title, 'sugar')).toBe(true);
  });

  it('detects the common exclusion phrasings', () => {
    expect(negatesIngredient('Pasta without Cheese', 'cheese')).toBe(true);
    expect(negatesIngredient('Sugar-Free Brownies', 'sugar')).toBe(true);
    expect(negatesIngredient('Dairy free porridge', 'dairy')).toBe(true);
    expect(negatesIngredient('Salad, free of nuts', 'nuts')).toBe(true);
    expect(negatesIngredient('No-Bake Cheesecake', 'bake')).toBe(true);
  });

  it('does not fire on a recipe that simply contains the ingredient', () => {
    expect(negatesIngredient('Garlic Bread with Tomatoes', 'bread')).toBe(false);
    expect(negatesIngredient('Watermelon and Feta Salad', 'watermelon')).toBe(false);
    // "no" must be a separate word, not a fragment of another one
    expect(negatesIngredient('Innovative bread bowl', 'bread')).toBe(false);
  });
});

describe('evaluateFocusMatch', () => {
  it('rejects a recipe whose title advertises excluding a requested ingredient', () => {
    const result = evaluateFocusMatch(FATTOUSH, ['bread']);
    expect(result.negatedKeyword).toBe('bread');
    expect(result.satisfiesAll).toBe(false);
    // Never bonused: the old code scored this as a hit.
    expect(result.hits).toBe(0);
  });

  it('requires every requested ingredient, not just one', () => {
    const result = evaluateFocusMatch(
      { title: 'Chicken Salad', tags: [], ingredients: FATTOUSH.ingredients },
      ['watermelon', 'chicken']
    );
    expect(result.hits).toBe(1);
    expect(result.satisfiesAll).toBe(false);
  });

  it('accepts a recipe containing all requested ingredients', () => {
    const result = evaluateFocusMatch(
      {
        title: 'Watermelon Bruschetta',
        tags: [],
        ingredients: [ing('Watermelon'), ing('Sourdough bread'), ing('Mint')],
      },
      ['watermelon', 'bread']
    );
    expect(result.satisfiesAll).toBe(true);
    expect(result.hits).toBe(2);
  });

  it('still matches on partial ingredient names', () => {
    const result = evaluateFocusMatch(
      { title: 'Roast Dinner', tags: [], ingredients: [ing('Chicken breast')] },
      ['chicken']
    );
    expect(result.satisfiesAll).toBe(true);
  });

  it('treats an exclusion in the tags the same as one in the title', () => {
    const result = evaluateFocusMatch(
      { title: 'Summer Salad', tags: ['gluten-free', 'no bread'], ingredients: [ing('Lettuce')] },
      ['bread']
    );
    expect(result.negatedKeyword).toBe('bread');
  });
});

describe('hasEnforceableFocus', () => {
  it('is true for latin ingredient names', () => {
    expect(hasEnforceableFocus(['watermelon', 'bread'])).toBe(true);
  });

  it('is false when there is nothing to enforce', () => {
    expect(hasEnforceableFocus([])).toBe(false);
    expect(hasEnforceableFocus(null)).toBe(false);
    expect(hasEnforceableFocus(undefined)).toBe(false);
  });

  it('is false for non-latin names, which cannot be checked against our English recipe data', () => {
    expect(hasEnforceableFocus(['кавун', 'хліб'])).toBe(false);
  });
});

describe('matchRecipesFromDB with requested ingredients', () => {
  it('returns nothing when the only candidate excludes a requested ingredient', async () => {
    mockRpc.mockResolvedValue({ data: [FATTOUSH], error: null });

    const results = await matchRecipesFromDB(
      snapshot(['Chicken', 'Tomatoes', 'Onions', 'Lemon Juice']),
      'en',
      { limit: 8, focusItems: ['watermelon', 'bread'] }
    );

    // An empty result is what lets the controller fall through to generation
    // with database_recipes omitted, so the AI invents the requested dish.
    expect(results).toEqual([]);
  });

  it('returns the candidate when it contains every requested ingredient', async () => {
    const bruschetta = {
      ...FATTOUSH,
      id: 'recipe-bruschetta',
      title: 'Watermelon Bruschetta',
      tags: [],
      ingredients: [ing('Watermelon'), ing('Sourdough bread'), ing('Mint')],
    };
    mockRpc.mockResolvedValue({ data: [bruschetta, FATTOUSH], error: null });

    const results = await matchRecipesFromDB(snapshot(['Mint']), 'en', {
      limit: 8,
      focusItems: ['watermelon', 'bread'],
    });

    expect(results).toHaveLength(1);
    expect(results[0].recipe_id).toBe('recipe-bruschetta');
  });

  it('keeps inventory-only matching unchanged when no ingredients were requested', async () => {
    mockRpc.mockResolvedValue({ data: [FATTOUSH], error: null });

    const results = await matchRecipesFromDB(
      snapshot(['Chicken', 'Tomatoes', 'Onions']),
      'en',
      { limit: 8, focusItems: null }
    );

    expect(results).toHaveLength(1);
    expect(results[0].recipe_id).toBe('recipe-fattoush');
  });
});

/** The recipe a vegetarian member was served (15 Oct): labeled gluten-free only. */
const KOREAN_CHICKEN = {
  ...FATTOUSH,
  id: 'recipe-korean-chicken',
  title: 'Korean Chicken Gochujang Cauliflower Bowl (No Sugar)',
  diet_type: 'gluten-free',
  tags: ['Korean'],
  cuisine: 'korean',
  ingredients: [ing('Chicken thighs'), ing('Cauliflower'), ing('Gochujang'), ing('Garlic')],
};

const VEG_BOWL = {
  ...FATTOUSH,
  id: 'recipe-veg-bowl',
  title: 'Gochujang Cauliflower and Tofu Bowl',
  diet_type: 'vegetarian',
  tags: ['Korean'],
  cuisine: 'korean',
  ingredients: [ing('Tofu'), ing('Cauliflower'), ing('Gochujang'), ing('Garlic')],
};

const SATAY_BOWL = {
  ...VEG_BOWL,
  id: 'recipe-satay',
  title: 'Cauliflower Satay Bowl',
  ingredients: [ing('Cauliflower'), ing('Peanut butter'), ing('Garlic')],
};

const MUSHROOM_BOWL = {
  ...VEG_BOWL,
  id: 'recipe-mushroom',
  title: 'Cauliflower and Mushroom Bowl',
  ingredients: [ing('Cauliflower'), ing('Mushrooms'), ing('Garlic')],
};

const FRIDGE = ['Cauliflower', 'Gochujang', 'Garlic'];
const ids = (rows: Array<{ recipe_id: string }>) => rows.map((r) => r.recipe_id).sort();

describe('matchRecipesFromDB with the saved profile', () => {
  it('never serves meat to a saved vegetarian on a generic request', async () => {
    mockRpc.mockResolvedValue({ data: [KOREAN_CHICKEN, VEG_BOWL], error: null });

    const results = await matchRecipesFromDB(snapshot(FRIDGE), 'en', {
      limit: 8,
      profile: { diet: 'vegetarian' },
    });

    expect(ids(results)).toEqual(['recipe-veg-bowl']);
  });

  it('leaves the picks alone when no diet is saved', async () => {
    mockRpc.mockResolvedValue({ data: [KOREAN_CHICKEN, VEG_BOWL], error: null });

    const results = await matchRecipesFromDB(snapshot(FRIDGE), 'en', {
      limit: 8,
      profile: { diet: 'none', allergies: [], dislikes: [] },
    });

    expect(ids(results)).toEqual(['recipe-korean-chicken', 'recipe-veg-bowl']);
  });

  it('keeps the saved diet when the named ingredient has a recipe that fits it', async () => {
    mockRpc.mockResolvedValue({ data: [KOREAN_CHICKEN, VEG_BOWL], error: null });

    const results = await matchRecipesFromDB(snapshot(FRIDGE), 'en', {
      limit: 8,
      focusItems: ['cauliflower'],
      profile: { diet: 'vegetarian' },
    });

    expect(ids(results)).toEqual(['recipe-veg-bowl']);
  });

  it('serves the named ingredient when no recipe with it fits the saved diet', async () => {
    mockRpc.mockResolvedValue({ data: [KOREAN_CHICKEN, VEG_BOWL], error: null });

    const results = await matchRecipesFromDB(snapshot(FRIDGE), 'en', {
      limit: 8,
      focusItems: ['chicken'],
      profile: { diet: 'vegetarian' },
    });

    expect(ids(results)).toEqual(['recipe-korean-chicken']);
  });

  it('drops a recipe with a saved allergen, even when it was asked for by ingredient', async () => {
    mockRpc.mockResolvedValue({ data: [SATAY_BOWL, VEG_BOWL], error: null });

    const results = await matchRecipesFromDB(snapshot(FRIDGE), 'en', {
      limit: 8,
      focusItems: ['cauliflower'],
      profile: { allergies: ['peanuts'] },
    });

    expect(ids(results)).toEqual(['recipe-veg-bowl']);
  });

  it('drops a disliked ingredient unless the user asked for it by name', async () => {
    mockRpc.mockResolvedValue({ data: [MUSHROOM_BOWL, VEG_BOWL], error: null });
    const profile = { dislikes: ['mushrooms'] };

    const generic = await matchRecipesFromDB(snapshot(FRIDGE), 'en', { limit: 8, profile });
    expect(ids(generic)).toEqual(['recipe-veg-bowl']);

    const named = await matchRecipesFromDB(snapshot(FRIDGE), 'en', {
      limit: 8,
      focusItems: ['mushrooms'],
      profile,
    });
    expect(ids(named)).toEqual(['recipe-mushroom']);
  });
});

describe('getFallbackRecipesFromDB with the saved profile', () => {
  function mockBase(rows: any[]) {
    const ilike = jest.fn();
    mockFrom.mockImplementation((table: string) => {
      if (table !== 'recipes_core') {
        return {
          select: jest.fn().mockReturnValue({
            in: jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({ data: [], error: null }) }),
          }),
        };
      }
      const query: any = {
        select: jest.fn(() => query),
        order: jest.fn(() => query),
        limit: jest.fn(() => query),
        ilike: jest.fn((...args: unknown[]) => {
          ilike(...args);
          return query;
        }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null }),
      };
      return query;
    });
    return ilike;
  }

  const base = (r: typeof VEG_BOWL) => ({ ...r, prep_time_minutes: 10, cook_time_minutes: 20 });

  it('asks the base for the saved diet and drops what breaks it', async () => {
    const ilike = mockBase([base(KOREAN_CHICKEN), base(VEG_BOWL), base(SATAY_BOWL)]);

    const results = await getFallbackRecipesFromDB(snapshot(FRIDGE), 'en', {
      limit: 8,
      profile: { diet: 'vegetarian', allergies: ['peanuts'] },
    });

    expect(ilike).toHaveBeenCalledWith('diet_type', '%vegetarian%');
    expect(ids(results)).toEqual(['recipe-veg-bowl']);
  });

  it('does not read "none" as a diet label', async () => {
    const ilike = mockBase([base(KOREAN_CHICKEN), base(VEG_BOWL)]);

    const results = await getFallbackRecipesFromDB(snapshot(FRIDGE), 'en', {
      limit: 8,
      profile: { diet: 'none' },
    });

    expect(ilike).not.toHaveBeenCalled();
    expect(ids(results)).toEqual(['recipe-korean-chicken', 'recipe-veg-bowl']);
  });

  it('carries database nutrition only, never the legacy model columns', async () => {
    mockBase([
      { ...base(VEG_BOWL), calories: 900, nutrition_source: 'db_computed', kcal_per_serving: 412, protein_g_per_serving: 18.5, carbs_g_per_serving: 50, fat_g_per_serving: 14 },
      { ...base(KOREAN_CHICKEN), calories: 700, protein: 40, nutrition_source: 'model', kcal_per_serving: null },
    ]);

    const results = await getFallbackRecipesFromDB(snapshot(FRIDGE), 'en', { limit: 8 });
    const byId = new Map(results.map((r) => [r.recipe_id, r]));

    expect(byId.get('recipe-veg-bowl')).toMatchObject({ calories: 412, protein: 18.5, carbs: 50, fats: 14 });
    expect(byId.get('recipe-korean-chicken')).toMatchObject({ calories: null, protein: null, carbs: null, fats: null });
  });
});
