/**
 * Tests for what a meal plan is allowed to cost.
 *
 * A plan taken from the recipe base is database work and every plan can have
 * one; a plan slot the base cannot fill is a model call and has to be paid for.
 * The line between the two is `allowGeneration`, and these pin it: with
 * generation off the model must never be reached, however the plan was asked
 * for, and the answer must still be a plan rather than an error — a user who
 * has spent their allowance gets fewer meals, not a dead conversation.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/services/openaiResponseClient', () => ({
  callResponsesAPI: jest.fn(),
}));

jest.mock('../../src/services/holoPremiumRecipeMatcher', () => ({
  matchRecipesFromDB: jest.fn(),
  getFallbackRecipesFromDB: jest.fn(),
}));

import {
  buildWeekPlanResponse,
  WEEK_PLAN_COPY_FOR_TESTS,
} from '../../src/services/holoWeekPlanService';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { estimateTokens, HOLO_CALL_TOKEN_LIMITS, PROMPT_TOKEN_BUDGET } from '../../src/services/holoScopedContext';
import {
  matchRecipesFromDB,
  getFallbackRecipesFromDB,
} from '../../src/services/holoPremiumRecipeMatcher';

const callModel = callResponsesAPI as jest.MockedFunction<any>;
const matchRecipes = matchRecipesFromDB as jest.MockedFunction<any>;
const fallbackRecipes = getFallbackRecipesFromDB as jest.MockedFunction<any>;

/**
 * Base recipes with genuinely different names — the picker turns down a dish
 * that reads like one already on the plan, so "Base recipe 1/2/3" would give a
 * one-meal plan and hide whatever the test meant to check.
 */
const DISH_NAMES = [
  'Mushroom risotto', 'Lentil soup', 'Baked salmon', 'Chicken curry',
  'Greek salad', 'Beef stew', 'Pumpkin pancakes', 'Tuna pasta',
  'Falafel wrap', 'Shakshuka', 'Pea frittata', 'Pork schnitzel',
];

function baseRecipes(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    // The planner dedupes on recipe_id; without it every pick after the first
    // looks already used and the plan silently collapses to one meal.
    recipe_id: `recipe-${i}`,
    id: `recipe-${i}`,
    title: DISH_NAMES[i % DISH_NAMES.length],
    // English ingredient names; the detailed rows live on `ingredients`.
    matched_inventory: ['egg'],
    missing_ingredients: ['milk'],
    ingredients: [
      { name: 'egg', amount: 2, unit: 'pcs' },
      { name: 'milk', amount: 100, unit: 'ml' },
    ],
    steps: ['Cook it.'],
    instructions: ['Cook it.'],
    time_minutes: 20,
    cook_time: 20,
    prep_time: 5,
    servings: 2,
    calories: 500,
    protein: 20,
    carbs: 30,
    fats: 10,
    difficulty: 'easy',
    image_url: null,
    match_score: 0.9,
  }));
}

const SNAPSHOT: any = { items: [], expiring: [], counts: {} };
const PROFILE: any = {
  diet: '',
  allergies: [],
  servings_default: 2,
  budget_level: 'mid',
  equipment: [],
  skill: 'beginner',
  likes: [],
  dislikes: [],
  language: 'en',
};

function params(overrides: Record<string, unknown> = {}) {
  return {
    userId: 'user-1',
    language: 'en',
    languageName: 'English',
    slots: ['breakfast', 'lunch', 'dinner'],
    days: ['mon', 'tue'],
    kcalPerDay: null,
    fridgeSnapshot: SNAPSHOT,
    userProfile: PROFILE,
    requestId: 'req-1',
    ...overrides,
  } as any;
}

/** What the model would return if it were ever reached. */
function modelWritesMeals() {
  callModel.mockResolvedValue({
    text: JSON.stringify({
      meals: [
        {
          day: 'mon',
          slot: 'breakfast',
          title: 'Written meal',
          ingredients: [{ name: 'egg', amount: '2' }],
          steps: ['Cook it.'],
          time_minutes: 15,
          servings: 2,
          calories: 400,
        },
      ],
    }),
    usage: { input_tokens: 10, output_tokens: 10 },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  matchRecipes.mockResolvedValue([]);
  fallbackRecipes.mockResolvedValue([]);
  modelWritesMeals();
});

/**
 * Fill both pools. Breakfast is only ever drawn from the slot pool — a
 * well-matched beef stew is still a poor breakfast — so a fixture that sets
 * only the inventory pool leaves every breakfast slot empty.
 */
function baseCoversEverySlot(count: number) {
  matchRecipes.mockResolvedValue(baseRecipes(count));
  fallbackRecipes.mockResolvedValue(baseRecipes(count));
}

describe('the diet the base is filtered by', () => {
  /**
   * The profile stores "no diet" as a word, and stores the picker's other
   * choices as camelCase keys while the base stores them kebab-case. Both went
   * to the query as-is and matched no recipe at all, so every slot became a gap
   * and a plain request was answered — and billed — as a personal one. These
   * pin the translation, because the failure is silent: an over-filtered query
   * returns an empty pool rather than an error.
   */
  const dietsAskedFor = (): string[] =>
    fallbackRecipes.mock.calls.map((call: any[]) => call[2]?.diet);

  it('asks for no diet at all when the profile names none', async () => {
    baseCoversEverySlot(6);

    await buildWeekPlanResponse(
      params({ userProfile: { ...PROFILE, diet: 'none' }, allowGeneration: false }),
    );

    // null, never the word "none", which no recipe's diet_type contains.
    expect(dietsAskedFor()).not.toContain('none');
    expect(dietsAskedFor().every((diet) => diet === null)).toBe(true);
    expect(matchRecipes.mock.calls.every((call: any[]) => call[2]?.diet === null)).toBe(true);
  });

  it('fills the plan from the base for a profile that names no diet', async () => {
    baseCoversEverySlot(6);

    const response = await buildWeekPlanResponse(
      params({ userProfile: { ...PROFILE, diet: 'none' }, allowGeneration: true }),
    );

    // The whole point: nothing is written, so nothing is billed.
    expect(callModel).not.toHaveBeenCalled();
    const card: any = response!.cards[0];
    expect(card.meals.every((meal: any) => meal.source === 'base')).toBe(true);
    expect(response!.message_short).toBe(WEEK_PLAN_COPY_FOR_TESTS.en.fromBase);
  });

  it('hands the picker keys on as diet goal keys the matcher spells for the base', async () => {
    baseCoversEverySlot(6);

    for (const [stored, expected] of [
      ['glutenFree', 'gluten_free'],
      ['sugarFree', 'sugar_free'],
    ]) {
      jest.clearAllMocks();
      baseCoversEverySlot(6);
      await buildWeekPlanResponse(
        params({ userProfile: { ...PROFILE, diet: stored }, allowGeneration: false }),
      );
      expect(dietsAskedFor().every((diet) => diet === expected)).toBe(true);
    }
  });

  it('folds the capitalised values older rows still hold', async () => {
    baseCoversEverySlot(6);

    await buildWeekPlanResponse(
      params({ userProfile: { ...PROFILE, diet: 'None' }, allowGeneration: false }),
    );

    expect(dietsAskedFor().every((diet) => diet === null)).toBe(true);
  });

  it('passes a real diet through untouched', async () => {
    baseCoversEverySlot(6);

    await buildWeekPlanResponse(
      params({ userProfile: { ...PROFILE, diet: 'vegetarian' }, allowGeneration: false }),
    );

    expect(dietsAskedFor().every((diet) => diet === 'vegetarian')).toBe(true);
  });

  it('passes through a diet the base has no recipes for, rather than ignoring it', async () => {
    // Nothing in the base is keto, so this asks for an empty pool on purpose:
    // the model writing those meals is the honest answer, not a plan of
    // recipes that break the diet.
    baseCoversEverySlot(6);

    await buildWeekPlanResponse(
      params({ userProfile: { ...PROFILE, diet: 'keto' }, allowGeneration: false }),
    );

    expect(dietsAskedFor().every((diet) => diet === 'keto')).toBe(true);
  });
});

describe('a plan without generation', () => {
  it('never calls the model, even when the base leaves slots empty', async () => {
    // Two base recipes for six slots, so four gaps the model would normally fill.
    matchRecipes.mockResolvedValue(baseRecipes(2));

    const response = await buildWeekPlanResponse(params({ allowGeneration: false }));

    expect(callModel).not.toHaveBeenCalled();
    expect(response).not.toBeNull();

    const card: any = response!.cards[0];
    expect(card.type).toBe('week_plan');
    expect(card.meals.length).toBeGreaterThan(0);
    expect(card.meals.every((meal: any) => meal.source === 'base')).toBe(true);
  });

  it('ignores a personal request rather than paying for it', async () => {
    baseCoversEverySlot(6);

    const response = await buildWeekPlanResponse(
      params({ personal: true, allowGeneration: false }),
    );

    expect(callModel).not.toHaveBeenCalled();
    const card: any = response!.cards[0];
    expect(card.meals.every((meal: any) => meal.source === 'base')).toBe(true);
  });

  it('answers with nothing at all rather than generating when the base is empty', async () => {
    matchRecipes.mockResolvedValue([]);
    fallbackRecipes.mockResolvedValue([]);

    const response = await buildWeekPlanResponse(params({ allowGeneration: false }));

    expect(callModel).not.toHaveBeenCalled();
    // Null is the signal to answer the ordinary way, not an error.
    expect(response).toBeNull();
  });
});

describe('a plan with generation', () => {
  it('does reach the model for the slots the base could not fill', async () => {
    matchRecipes.mockResolvedValue(baseRecipes(2));

    await buildWeekPlanResponse(params({ allowGeneration: true }));

    expect(callModel).toHaveBeenCalled();
  });

  it('holds every batch to the per-call token limits, however full the fridge', async () => {
    matchRecipes.mockResolvedValue(baseRecipes(1));
    const items = Array.from({ length: 200 }, (_, i) => ({
      id: `id-${i}`,
      name: `Продукт номер ${i}`,
      qty: 2,
      unit: 'pcs',
      category: 'other',
      location: 'fridge',
      opened: false,
      expires_on: '2026-10-20',
      days_left: i,
    }));

    await buildWeekPlanResponse(params({
      allowGeneration: true,
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
      fridgeSnapshot: { now_iso: '2026-10-10', items, summary: { expiring_soon: [], low_stock: [], staples: [] } },
    }));

    expect(callModel).toHaveBeenCalled();
    for (const [call] of callModel.mock.calls as any[]) {
      expect(estimateTokens(call.systemPrompt) + estimateTokens(call.userContent)).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
      expect(call.maxOutputTokens).toBeLessThanOrEqual(HOLO_CALL_TOKEN_LIMITS.output);
    }
  });

  it('writes at most one day in one call, however many slots the base leaves empty', async () => {
    await buildWeekPlanResponse(params({
      allowGeneration: true,
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
    }));

    expect(callModel).toHaveBeenCalledTimes(1);
    expect(JSON.parse(callModel.mock.calls[0][0].userContent).needed).toHaveLength(3);
  });

  it('writes the first day of a personal plan and takes the rest from the base', async () => {
    baseCoversEverySlot(12);

    const response = await buildWeekPlanResponse(params({ personal: true, allowGeneration: true }));

    expect(callModel).toHaveBeenCalledTimes(1);
    expect(JSON.parse(callModel.mock.calls[0][0].userContent).needed.map((n: any) => n.slot))
      .toEqual(['breakfast', 'lunch', 'dinner']);
    const base = (response!.cards[0] as any).meals.filter((meal: any) => meal.source === 'base');
    expect(base.map((meal: any) => meal.day)).toEqual(['tue', 'tue', 'tue']);
  });

  it('generates nothing when the base filled every slot', async () => {
    baseCoversEverySlot(12);

    const response = await buildWeekPlanResponse(params({ allowGeneration: true }));

    expect(callModel).not.toHaveBeenCalled();
    const card: any = response!.cards[0];
    expect(card.meals.every((meal: any) => meal.source === 'base')).toBe(true);
  });
});

describe('the sentence a downgraded plan opens with', () => {
  beforeEach(() => {
    baseCoversEverySlot(12);
  });

  it('says the personal plans come back next month when the allowance is spent', async () => {
    const response = await buildWeekPlanResponse(
      params({ allowGeneration: false, personalDowngrade: 'limit' }),
    );

    expect(response!.message_short).toBe(WEEK_PLAN_COPY_FOR_TESTS.en.personalLimited);
  });

  /**
   * The allowance is 1/day inside 30/month, so the daily guard is where nearly
   * every refusal comes from — and it clears overnight. Both windows shared the
   * monthly sentence, which told a user waiting until morning to come back in
   * three weeks.
   */
  it('says they come back tomorrow when it was the daily guard that was spent', async () => {
    const response = await buildWeekPlanResponse(
      params({ allowGeneration: false, personalDowngrade: 'limit_daily' }),
    );

    expect(response!.message_short).toBe(WEEK_PLAN_COPY_FOR_TESTS.en.personalLimitedToday);
    expect(response!.message_short).not.toBe(WEEK_PLAN_COPY_FOR_TESTS.en.personalLimited);
  });

  it('says personal plans are a Premium feature when the plan does not include them', async () => {
    const response = await buildWeekPlanResponse(
      params({ allowGeneration: false, personalDowngrade: 'locked' }),
    );

    expect(response!.message_short).toBe(WEEK_PLAN_COPY_FOR_TESTS.en.personalLocked);
  });

  it('keeps the ordinary sentence when nothing was downgraded', async () => {
    const response = await buildWeekPlanResponse(params({ allowGeneration: false }));

    expect(response!.message_short).toBe(WEEK_PLAN_COPY_FOR_TESTS.en.fromBase);
  });

  it('speaks the user language, not English', async () => {
    const response = await buildWeekPlanResponse(
      params({ language: 'ua', allowGeneration: false, personalDowngrade: 'limit' }),
    );

    expect(response!.message_short).toBe(WEEK_PLAN_COPY_FOR_TESTS.ua.personalLimited);
  });
});

describe('downgrade copy', () => {
  const languages = Object.keys(WEEK_PLAN_COPY_FOR_TESTS);

  it('covers every language the plan copy covers', () => {
    // Guards the case that matters most: a user on a language we forgot would
    // otherwise be told, in English, why their plan is not the one they asked
    // for.
    for (const language of languages) {
      const copy = WEEK_PLAN_COPY_FOR_TESTS[language];
      expect(typeof copy.personalLimited).toBe('string');
      expect(copy.personalLimited.trim().length).toBeGreaterThan(0);
      expect(typeof copy.personalLimitedToday).toBe('string');
      expect(copy.personalLimitedToday.trim().length).toBeGreaterThan(0);
      expect(typeof copy.personalLocked).toBe('string');
      expect(copy.personalLocked.trim().length).toBeGreaterThan(0);
    }
  });

  it('says something different in each case, in every language', () => {
    for (const language of languages) {
      const copy = WEEK_PLAN_COPY_FOR_TESTS[language];
      // "Comes back next month" and "costs money" are different promises.
      expect(copy.personalLimited).not.toBe(copy.personalLocked);
      expect(copy.personalLimited).not.toBe(copy.fromBase);
      expect(copy.personalLocked).not.toBe(copy.fromBase);
      // And so are "tomorrow" and "next month". A translation that copied the
      // monthly sentence into the daily slot would pass every other check here
      // while telling the user the wrong week.
      expect(copy.personalLimitedToday).not.toBe(copy.personalLimited);
      expect(copy.personalLimitedToday).not.toBe(copy.personalLocked);
      expect(copy.personalLimitedToday).not.toBe(copy.fromBase);
    }
  });

  it('is not left in English for the non-English languages', () => {
    const english = WEEK_PLAN_COPY_FOR_TESTS.en;
    for (const language of languages) {
      if (language === 'en') continue;
      const copy = WEEK_PLAN_COPY_FOR_TESTS[language];
      expect(copy.personalLimited).not.toBe(english.personalLimited);
      expect(copy.personalLimitedToday).not.toBe(english.personalLimitedToday);
      expect(copy.personalLocked).not.toBe(english.personalLocked);
    }
  });
});
