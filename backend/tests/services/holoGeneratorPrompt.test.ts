/**
 * The shared generator prompt belongs to the full-generation path only.
 *
 * Splitting the database fast path onto its own minimal sentence prompt must not
 * disturb the prompt used when the model genuinely has to produce the card, so
 * this locks that prompt byte-for-byte. It also pins the compact fridge snapshot
 * the payload now carries: the model-facing view, not the object the
 * deterministic code works with.
 */

jest.mock('../../src/services/openaiResponseClient', () => ({
  callResponsesAPI: jest.fn(),
}));

import { createHash } from 'crypto';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { generateHoloResponse } from '../../src/services/holoResponseGenerator';
import type { FridgeSnapshot } from '../../src/services/fridgeSnapshotService';
import { estimateTokens, promptTokenBudget } from '../../src/services/holoScopedContext';
import { CHAT_TOPICS, buildTopicContext } from '../../src/config/multilingualPersonality';

const mockCall = callResponsesAPI as jest.Mock;

/**
 * sha256 of the base English system prompt the full-generation path sends
 * for a fresh recipe request (no thread, no database recipes).
 *
 * A failure here means the shared generator prompt changed. That is allowed —
 * but it is never an incidental change, so update this digest in the same commit
 * that edits the prompt, and say why in the message.
 */
const BASE_PROMPT_SHA256 = 'b6cf4adb1fde4c503f918baf5a9c20907a3a89233101e9249eaae73f4f1736e4';

const ROUTER: any = {
  intent_label: 'RECIPE_FROM_INVENTORY',
  mode: 'recipe_suggest',
  confidence: 0.9,
  constraints: {},
  entities: {},
};

function snapshot(itemCount: number, familyCount = 0): FridgeSnapshot {
  const items = Array.from({ length: itemCount }, (_, i) => ({
    id: `id-${i}-0000-0000-0000-000000000000`,
    name: `Item ${String(i).padStart(3, '0')}`,
    qty: (i % 4) + 1,
    unit: 'g',
    category: 'other',
    location: 'fridge' as const,
    opened: false,
    expires_on: `2026-08-${String((i % 28) + 1).padStart(2, '0')}`,
    days_left: i,
  }));
  const snap: any = {
    now_iso: '2026-07-29',
    items,
    summary: { expiring_soon: [], low_stock: [], staples: [] },
  };
  if (familyCount > 0) {
    snap.family_items = Array.from({ length: familyCount }, (_, i) => ({
      name: `Family ${String(i).padStart(3, '0')}`,
      quantity: 1,
      unit: 'pcs',
      location: 'fridge',
    }));
    snap.family_items_count = familyCount;
  }
  return snap as FridgeSnapshot;
}

function dbRecipe(i: number): any {
  return {
    recipe_id: `recipe-${i}`,
    image_url: `/api/recipe-photos/${i}`,
    title: `Recipe ${i}`,
    translated_title: null,
    difficulty: 'beginner',
    total_time_minutes: 20,
    servings: 2,
    calories: 400,
    protein: 20,
    carbs: 40,
    fats: 12,
    ingredients: [
      { name: 'Chickpeas', quantity: 400, unit: 'g' },
      { name: 'Salt', quantity: null, unit: '' },
    ],
    translated_ingredients: null,
    steps: Array.from({ length: 12 }, (_, k) => ({ number: k + 1, description: `Step ${k + 1}` })),
    translated_steps: null,
    matched_inventory: ['Chickpeas'],
    missing_ingredients: [],
    uses_expiring: [],
    match_score: 0.8,
  };
}

async function generate(overrides: Record<string, unknown> = {}) {
  mockCall.mockResolvedValue('{}');
  await generateHoloResponse({
    user_message: 'What can I cook for dinner?',
    router_result: ROUTER,
    user_profile: { language: 'en' },
    fridge_snapshot: snapshot(3),
    model: 'gpt-4o-mini',
    language: 'en',
    maxOutputTokens: 1100,
    userId: 'user-1',
    ...(overrides as any),
  });
  const args = mockCall.mock.calls[mockCall.mock.calls.length - 1][0];
  return { args, payload: JSON.parse(args.userContent) };
}

beforeEach(() => jest.clearAllMocks());

describe('shared generator prompt', () => {
  it('is byte-identical for the full-generation path', async () => {
    const { args } = await generate();

    const digest = createHash('sha256').update(args.systemPrompt, 'utf8').digest('hex');
    expect(digest).toBe(BASE_PROMPT_SHA256);
  });

  it('still carries the rules the recipe card depends on', async () => {
    const { args } = await generate();

    for (const block of [
      'RECIPE CARD SCHEMA',
      'RECIPE NUTRITION',
      'INVENTORY-AWARE RECIPE RULES',
      'RESPONSE SCHEMA',
      'fridge_snapshot.items',
    ]) {
      expect(args.systemPrompt).toContain(block);
    }
  });

  it('never asks the model for calories or macros, only English names and grams', async () => {
    const own = await generate();
    const onlyInventory = await generate({ onlyInventory: true });
    const withDb = await generate({ database_recipes: [dbRecipe(0)] });

    for (const { args } of [own, onlyInventory]) {
      expect(args.systemPrompt).toContain('"ingredients_en":[{"name_en":');
      expect(args.systemPrompt).toContain('never write calories or macros');
      expect(args.systemPrompt).not.toMatch(/"calories":0|never null or placeholders|never null, 0 or a placeholder/);
    }
    expect(withDb.args.systemPrompt).not.toContain('ingredients_en');
    expect(withDb.args.systemPrompt).not.toContain('estimate from the ingredients');
    expect(withDb.args.systemPrompt).toContain('Never write calories or macros, the app adds them');
  });

  it('adds the database rules only when database recipes are sent', async () => {
    const without = await generate();
    const withDb = await generate({ database_recipes: [dbRecipe(0)] });

    expect(without.args.systemPrompt).not.toContain('DATABASE RECIPE RULES');
    expect(withDb.args.systemPrompt).toContain('DATABASE RECIPE RULES');
  });

  it('sends the user’s list and plan with the rules for reading them, only when there are some', async () => {
    const without = await generate();
    const appContext = { today: '2026-10-20 (Tue)', shopping_list: { open: ['Milk (1 l) [dairy_eggs]', 'Bread (1 pcs) [grains_bakery]', 'Apples (6 pcs) [vegetables_fruits]'] }, meal_plan: { status: 'empty' } };
    const withApp = await generate({ appContext });

    expect(without.args.systemPrompt).not.toContain('APP DATA:');
    expect(without.payload.app_context).toBeUndefined();
    expect(withApp.args.systemPrompt).toContain('never ask the user to paste');
    expect(withApp.args.systemPrompt).toContain('never that it is empty');
    expect(withApp.payload.app_context).toEqual(appContext);
  });

  it('is not used for a bare sentence — it always asks for the full schema', async () => {
    const { args } = await generate();

    expect(args.responseFormat).toBeUndefined(); // JSON mode, the client default
    expect(args.systemPrompt).toContain('HoloChatResponseSchema');
  });
});

describe('compact fridge snapshot in the payload', () => {
  it('sends only name, qty, unit and daysLeft per item', async () => {
    const { payload } = await generate();

    expect(payload.fridge_snapshot.items[0]).toEqual({
      name: 'Item 000',
      qty: 1,
      unit: 'g',
      daysLeft: 0,
    });
  });

  it('drops ids, categories, locations, open flags and raw dates', async () => {
    const { args } = await generate();

    for (const field of ['"id"', '"category"', '"location"', '"opened"', '"expires_on"', '"days_left"']) {
      expect(args.userContent).not.toContain(field);
    }
  });

  it('orders items most urgent first and keeps as many as the budget holds, with a count of the rest', async () => {
    const { args, payload } = await generate({ fridge_snapshot: snapshot(75) });

    const days = payload.fridge_snapshot.items.map((i: any) => i.daysLeft);
    expect(payload.fridge_snapshot.items).toHaveLength(25);
    expect(days).toEqual([...days].sort((a, b) => a - b));
    expect(days[0]).toBe(0);
    expect(payload.fridge_snapshot.items_truncated).toBe('+50 more items');
    expect(estimateTokens(args.systemPrompt) + estimateTokens(args.userContent)).toBeLessThanOrEqual(promptTokenBudget(args.systemPrompt));
  });

  it('omits daysLeft for items with no expiration date', async () => {
    const noDate = snapshot(1);
    (noDate.items[0] as any).days_left = 9999;
    (noDate.items[0] as any).expires_on = null;

    const { payload } = await generate({ fridge_snapshot: noDate });

    expect(payload.fridge_snapshot.items[0]).not.toHaveProperty('daysLeft');
  });

  it('includes family items for a recipe request', async () => {
    const { payload } = await generate({ fridge_snapshot: snapshot(3, 4) });

    expect(payload.fridge_snapshot.family_items).toHaveLength(4);
    expect(payload.fridge_snapshot.family_items_count).toBe(4);
  });

  it('leaves family items out of a storage answer, which does not need them', async () => {
    const { payload } = await generate({
      fridge_snapshot: snapshot(3, 4),
      router_result: { ...ROUTER, mode: 'storage_advice', intent_label: 'STORAGE_HOW_TO_STORE_ITEM' },
    });

    expect(payload.fridge_snapshot.family_items).toBeUndefined();
    expect(payload.fridge_snapshot.items).toHaveLength(3);
  });

  it('leaves family items out of a cooking-technique answer too', async () => {
    const { payload } = await generate({
      fridge_snapshot: snapshot(3, 4),
      router_result: { ...ROUTER, mode: 'cooking_howto', intent_label: 'COOKING_HOW_TO_COOK_ITEM' },
    });

    expect(payload.fridge_snapshot.family_items).toBeUndefined();
  });

  it('gives a storage answer the item asked about plus the most urgent, not the whole fridge', async () => {
    const { payload } = await generate({
      fridge_snapshot: snapshot(30),
      router_result: {
        ...ROUTER,
        mode: 'storage_advice',
        intent_label: 'STORAGE_HOW_TO_STORE_ITEM',
        entities: { focus_items: ['Item 025'] },
      },
    });

    const names = payload.fridge_snapshot.items.map((i: any) => i.name);
    expect(names).toHaveLength(10);
    expect(names[0]).toBe('Item 025');
    expect(names).toContain('Item 000');
    expect(payload.fridge_snapshot.items_truncated).toBe('+20 more items');
  });
});

describe('prompt per mode', () => {
  const STORAGE = { ...ROUTER, mode: 'storage_advice', intent_label: 'STORAGE_HOW_TO_STORE_ITEM' };

  it('sends a storage answer none of the recipe, shopping or database rules', async () => {
    const { args } = await generate({ router_result: STORAGE });

    for (const block of [
      'RECIPE CARD SCHEMA',
      'RECIPE NUTRITION',
      'SHOPPING LIST GROUP NAMES',
      'DATABASE RECIPE RULES',
      'WHICH CHAT THIS IS',
      'PERSONAL vs FAMILY FRIDGE',
    ]) {
      expect(args.systemPrompt).not.toContain(block);
    }
    expect(args.systemPrompt).toContain('"type": "storage"');
  });

  it('sends a shopping list its group names and not the recipe rules', async () => {
    const { args } = await generate({
      router_result: { ...ROUTER, mode: 'shopping_list', intent_label: 'SHOPPING_LIST' },
    });

    expect(args.systemPrompt).toContain('SHOPPING LIST GROUP NAMES');
    expect(args.systemPrompt).not.toContain('RECIPE NUTRITION');
  });

  it('adds the conversation rules only with a thread, and only its last six turns', async () => {
    const turns = Array.from({ length: 10 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      content: `turn ${i}`,
    }));
    const fresh = await generate();
    const thread = await generate({ recent_turns: turns });

    expect(fresh.args.systemPrompt).not.toContain('CONVERSATION CONTEXT');
    expect(thread.args.systemPrompt).toContain('CONVERSATION CONTEXT');
    expect(thread.payload.recent_turns.map((t: any) => t.content)).toEqual([
      'turn 4', 'turn 5', 'turn 6', 'turn 7', 'turn 8', 'turn 9',
    ]);
  });
});

describe('language and the prompt cache', () => {
  it('keeps every language on the same prompt up to the closing language line', async () => {
    const en = (await generate({ language: 'en' })).args.systemPrompt as string;
    const uk = (await generate({ language: 'uk' })).args.systemPrompt as string;

    expect(en).not.toContain('<LANG>');
    expect(uk).not.toContain('<LANG>');
    const cut = en.lastIndexOf('\nLANGUAGE:');
    expect(cut).toBeGreaterThan(0);
    expect(uk.slice(0, cut)).toBe(en.slice(0, cut));
    expect(uk.slice(cut)).toContain('Ukrainian (uk)');
  });
});

describe('per-call token budget', () => {
  const total = (args: any) => estimateTokens(args.systemPrompt) + estimateTokens(args.userContent);
  const longThread = Array.from({ length: 14 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: (i % 2 ? 'Ось рецепт. [recipe card: Курка з рисом] ' : 'а можна ') + 'ж'.repeat(i % 2 ? 500 : 60),
  }));
  const PROFILE = {
    name: 'Mariia', household_size: 2, diet: 'none', diet_tags: [], allergies: ['peanuts'],
    likes: ['pasta'], dislikes: ['olives'], weekly_budget: null, equipment: [], units: 'metric',
    nutrition_goal: { kcal_target: 1900, protein_g: 110, carbs_g: 200, fat_g: 60, sex: null, age: 34 },
  };

  it.each([
    ['a recipe follow-up in a long chat', { router_result: { ...ROUTER, follow_up: true }, recent_turns: longThread }],
    ['the model picking from database recipes', { database_recipes: [0, 1, 2, 3, 4, 5, 6, 7].map(dbRecipe), focusIngredients: ['курка'] }],
    ['only what I have', { onlyInventory: true }],
    ['only what I have, with hand-picked products', { onlyInventory: true, focusIngredients: ['курка', 'рис'] }],
    ['a storage follow-up', { router_result: { ...ROUTER, mode: 'storage_advice', follow_up: true }, recent_turns: longThread }],
    ['a page-long message in a long chat', { user_message: 'приготуй щось '.repeat(400), recent_turns: longThread }],
    ['hand-picked products with required ingredients', { focusIngredients: ['курка', 'рис'], requiredIngredients: ['часник'], recent_turns: longThread }],
    ...(['fridge', 'dieting', 'meal_plan', 'activity', 'shopping', 'budget', 'family'] as const).map(
      (topic) => [`the ${topic} topic chat with hand-picked products`, {
        topicContext: buildTopicContext(topic),
        focusIngredients: ['курка', 'рис'],
        recent_turns: longThread,
      }] as [string, Record<string, unknown>]
    ),
  ])('keeps %s within budget', async (_label, overrides) => {
    const { args } = await generate({
      fridge_snapshot: snapshot(60, 30),
      user_profile: PROFILE,
      language: 'uk',
      ...overrides,
    });

    expect(total(args)).toBeLessThanOrEqual(promptTokenBudget(args.systemPrompt));
  });

  // The user's list and plan go along on every Premium answer; a full week and a
  // long list in the longest topic chat still fit.
  const FULL_APP_CONTEXT = {
    today: '2026-10-20 (Tue)',
    shopping_list: {
      open: Array.from({ length: 25 }, (_, i) => `Продукт ${i} (${i + 1} pcs) [vegetables_fruits]`),
      open_truncated: '+14 more',
      bought: 6,
    },
    meal_plan: {
      today: ['breakfast: Вівсянка з ягодами', 'lunch: Борщ', 'dinner: Курка з рисом'],
      tomorrow: ['breakfast: Омлет', 'lunch: Салат з тунцем', 'dinner: Паста з грибами'],
      later: Array.from({ length: 12 }, (_, i) => `Thu dinner: Страва номер ${i}`),
      missing_this_week: Array.from({ length: 15 }, (_, i) => `Інгредієнт ${i} (200 g)`),
      missing_tonight: ['Рис', 'Курка'],
    },
    usual_buys: Array.from({ length: 10 }, (_, i) => `Звичний ${i}`),
  };

  it.each(CHAT_TOPICS)('keeps the %s topic chat with the full list and plan and hand-picked products within budget', async (topic) => {
    const { args, payload } = await generate({
      fridge_snapshot: snapshot(60, 30),
      user_profile: PROFILE,
      language: 'uk',
      topicContext: buildTopicContext(topic),
      focusIngredients: ['курка', 'рис'],
      recent_turns: longThread,
      appContext: FULL_APP_CONTEXT,
    });
    expect(total(args)).toBeLessThanOrEqual(promptTokenBudget(args.systemPrompt));
    // Left out only together with the rules that read it.
    expect(args.systemPrompt.includes('APP DATA:')).toBe(payload.app_context !== undefined);
  });

  it.each(['shopping', 'meal_plan', 'fridge', 'budget'] as const)('a %s question in a long chat keeps the list and plan it is about', async (topic) => {
    const { args, payload } = await generate({
      user_message: 'Що з мого списку можна замінити дешевшим?',
      router_result: { ...ROUTER, mode: 'inventory_help', intent_label: 'GENERAL' },
      fridge_snapshot: snapshot(60, 30),
      user_profile: PROFILE,
      language: 'uk',
      topicContext: buildTopicContext(topic),
      recent_turns: longThread,
      appContext: FULL_APP_CONTEXT,
    });
    expect(total(args)).toBeLessThanOrEqual(promptTokenBudget(args.systemPrompt));
    expect(args.systemPrompt).toContain('APP DATA:');
    expect(payload.app_context.shopping_list.open.length).toBeGreaterThan(0);
  });

  it('drops family items before anything the answer is about', async () => {
    const { payload } = await generate({
      fridge_snapshot: snapshot(10, 200),
      user_profile: PROFILE,
      recent_turns: longThread.slice(-4).map((t) => ({ ...t, content: t.content.slice(0, 80) })),
    });

    expect(payload.fridge_snapshot.family_items).toBeUndefined();
    expect(payload.recent_turns).toHaveLength(4);
  });

  it('sends no empty profile fields', async () => {
    const { payload } = await generate({ user_profile: PROFILE });

    expect(payload.user_profile).not.toHaveProperty('diet_tags');
    expect(payload.user_profile).not.toHaveProperty('weekly_budget');
    expect(payload.user_profile.nutrition_goal).not.toHaveProperty('sex');
    expect(payload.user_profile.allergies).toEqual(['peanuts']);
  });

  it('keeps family items out of a follow-up unless the message names the family fridge', async () => {
    const plain = await generate({ fridge_snapshot: snapshot(3, 4), router_result: { ...ROUTER, follow_up: true } });
    const family = await generate({
      fridge_snapshot: snapshot(3, 4),
      router_result: { ...ROUTER, follow_up: true },
      user_message: 'and from the family fridge?',
    });

    expect(plain.payload.fridge_snapshot.family_items).toBeUndefined();
    expect(family.payload.fridge_snapshot.family_items).toHaveLength(4);
  });
});

describe('database recipes in the payload', () => {
  it('sends the best three, with amounts in the card form and steps capped', async () => {
    const { payload } = await generate({ database_recipes: [0, 1, 2, 3, 4].map(dbRecipe) });

    expect(payload.database_recipes.map((r: any) => r.recipe_id)).toEqual(['recipe-0', 'recipe-1', 'recipe-2']);
    expect(payload.database_recipes[0].ingredients).toEqual(['Chickpeas (400 g)', 'Salt']);
    expect(payload.database_recipes[0].steps).toHaveLength(8);
    expect(payload.database_recipes[0].steps[0]).toBe('Step 1');
    expect(payload.database_recipes[0]).not.toHaveProperty('match_score');
    expect(payload.database_recipes[0].image_url).toBe('/api/recipe-photos/0');
  });
});
