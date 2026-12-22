/**
 * A meal the user typed out with amounts: the router's structure is validated,
 * every number is computed from grounded database values and the user's
 * amounts (split by servings), the writer is handed those numbers only, the
 * reply is a `photo_meal` card with a stored, confirmable preview, and
 * anything the app cannot match or weigh is left unresolved — never guessed.
 */

jest.mock('../../src/config/supabase', () => ({ supabase: {} }));
jest.mock('../../src/services/openaiResponseClient', () => ({ callResponsesAPI: jest.fn() }));

import {
  buildTypedMealContent,
  labelKcalPer100,
  respondToTypedMeal,
  typedAmountToGrams,
  typedMealFromRouter,
} from '../../src/services/holoTypedMealService';
import { memoryPreviewStore } from '../../src/photo/previewStore';
import { estimateTokens, PROMPT_TOKEN_BUDGET } from '../../src/services/holoScopedContext';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const oats = { db_source: 'fatsecret', db_ref: 'fs-oats', name: 'Rolled Oats', brand: null, kcal_100g: 380, protein_100g: 13, carbs_100g: 68, fat_100g: 7, serving_g: 40, serving_label: null, barcode: null };
const egg = { db_source: 'fatsecret', db_ref: 'fs-egg', name: 'Egg', brand: null, kcal_100g: 155, protein_100g: 13, carbs_100g: 1.1, fat_100g: 11, serving_g: 50, serving_label: null, barcode: null };
const oatMilk = { db_source: 'off', db_ref: 'gtin:5411188110835', name: 'Oat drink', brand: 'Alpro', kcal_100g: 46, protein_100g: 0.3, carbs_100g: 6.7, fat_100g: 1.5, serving_g: null, serving_label: null, barcode: null };

const banana = { db_source: 'catalog', db_ref: 'banana', name: 'Banana', brand: null, kcal_100g: 89, protein_100g: 1.1, carbs_100g: 22.8, fat_100g: 0.3, serving_g: null, serving_label: null, barcode: null };

const FOODS: Record<string, any> = { 'rolled oats': oats, egg, 'oat milk': oatMilk, banana };

function harness(opts: { unmatched?: string[]; write?: string } = {}) {
  const ground = jest.fn(async (req: { name?: string | null }) => {
    const key = (req.name ?? '').toLowerCase();
    if (opts.unmatched?.includes(key) || !FOODS[key]) return { status: 'unmatched', reason: 'no_match' };
    return { status: 'matched', food: FOODS[key], via: 'cache' };
  });
  const write = jest.fn(async (_params: { systemPrompt: string; userContent: string; userId: string }) => opts.write ?? 'Per portion that is 208 kcal with 10.6 g protein.');
  const store = memoryPreviewStore();
  return { deps: { ground: ground as any, previewStore: store, write, now: () => new Date('2026-10-10T12:00:00Z') }, ground, write, store };
}

const typed = {
  items: [
    { name: 'oats', name_en: 'rolled oats', amount: 50, unit: 'g' as const },
    { name: 'egg', name_en: 'egg', amount: 1, unit: 'pcs' as const },
    { name: 'oat milk Alpro', name_en: 'oat milk', amount: 78, unit: 'ml' as const },
  ],
  servings: 2,
};

const base = {
  userId: ME,
  userMessage: 'But I cook pancake with protein: 50 g oats, 1 egg, 78 ml oat milk Alpro — for me and my husband',
  typed,
  language: 'en',
  languageName: 'English',
  conversationTurns: [],
};

describe('typedMealFromRouter', () => {
  it('reads a valid meal_log and defaults servings to 1', () => {
    const meal = typedMealFromRouter({ meal_log: { items: [{ name: 'egg', name_en: 'egg', amount: 2, unit: 'pcs' }], servings: null } });
    expect(meal).toEqual({ items: [{ name: 'egg', name_en: 'egg', amount: 2, unit: 'pcs' }], servings: 1 });
  });

  it('returns null without a meal_log, and for a bad entry rather than a partial meal', () => {
    expect(typedMealFromRouter({ meal_log: null })).toBeNull();
    expect(typedMealFromRouter({})).toBeNull();
    expect(typedMealFromRouter({ meal_log: { items: [], servings: 1 } })).toBeNull();
    expect(
      typedMealFromRouter({
        meal_log: {
          items: [
            { name: 'egg', name_en: 'egg', amount: 2, unit: 'pcs' },
            { name: 'oats', name_en: 'oats', amount: 0, unit: 'g' },
          ],
        },
      })
    ).toBeNull();
  });
});

describe('typedAmountToGrams', () => {
  it('takes grams as given, reads ml and spoons at water density with low confidence, and pieces from the database weight', () => {
    expect(typedAmountToGrams(50, 'g', null)).toEqual({ grams: 50, confidence: 'high' });
    expect(typedAmountToGrams(78, 'ml', oatMilk)).toEqual({ grams: 78, confidence: 'low' });
    expect(typedAmountToGrams(2, 'tbsp', null)).toEqual({ grams: 30, confidence: 'low' });
    expect(typedAmountToGrams(1, 'cup', null)).toEqual({ grams: 240, confidence: 'low' });
    expect(typedAmountToGrams(1, 'pcs', egg)).toEqual({ grams: 50, confidence: 'med' });
  });

  it('refuses to weigh a piece the database has no weight for', () => {
    expect(typedAmountToGrams(1, 'pcs', oatMilk)).toBeNull();
    expect(typedAmountToGrams(1, 'slice', null)).toBeNull();
  });

  it('falls back to the everyday piece weight, whole words only, at low confidence', () => {
    expect(typedAmountToGrams(1, 'pcs', banana, ['banana'])).toEqual({ grams: 100, confidence: 'low' });
    expect(typedAmountToGrams(2, 'pcs', null, ['', 'eggs'])).toEqual({ grams: 100, confidence: 'low' });
    expect(typedAmountToGrams(1, 'pcs', null, ['eggplant'])).toBeNull();
    expect(typedAmountToGrams(1, 'pcs', oatMilk, ['oat milk'])).toBeNull();
    expect(typedAmountToGrams(1, 'slice', null, ['bread'])).toBeNull();
    // The database weight still wins when it has one.
    expect(typedAmountToGrams(1, 'pcs', egg, ['egg'])).toEqual({ grams: 50, confidence: 'med' });
  });
});

describe('labelKcalPer100', () => {
  const recipe = [
    { name: 'творог', name_en: 'cottage cheese' },
    { name: 'яйцо', name_en: 'egg' },
    { name: 'стевия', name_en: 'stevia' },
    { name: 'мука', name_en: 'flour' },
  ];

  it('gives the pack figure to the item named just before it, past a "per 100 g" question', () => {
    const msg = 'Какое кбжу на 100 г готового блюда если я использовала: 2 пачки творога 141 ккал на 100 г пачка одна 180 г; 1 яйцо, 50 г стевии, 45 г муки';
    expect([...labelKcalPer100(msg, recipe)]).toEqual([[0, 141]]);
  });

  it('reads both orders and English, one figure per item', () => {
    expect([...labelKcalPer100('мука, на 100 г — 364 ккал; творог 98,5 kcal/100g', recipe)]).toEqual([[3, 364], [0, 98.5]]);
    expect([...labelKcalPer100('200 g cottage cheese (98 kcal per 100 g), 2 eggs', recipe)]).toEqual([[0, 98]]);
  });

  it('drops an item given two different figures, a figure for no named item, and implausible ones', () => {
    expect(labelKcalPer100('творог 141 ккал на 100 г; творог 98 ккал на 100 г', recipe).size).toBe(0);
    expect(labelKcalPer100('сыр 350 ккал на 100 г', recipe).size).toBe(0);
    expect(labelKcalPer100('творог 1400 ккал на 100 г', recipe).size).toBe(0);
  });
});

describe('respondToTypedMeal', () => {
  it('computes one portion from grounded values, stores a confirmable preview and answers with a photo_meal card', async () => {
    const { deps, ground, write, store } = harness();
    const res = await respondToTypedMeal(base, deps);

    expect(ground).toHaveBeenCalledTimes(3);
    expect(ground.mock.calls.map((c: any[]) => c[0].name)).toEqual(['rolled oats', 'egg', 'oat milk']);

    const card = res.data.cards[0];
    expect(card.type).toBe('photo_meal');
    expect(card.photo_path).toBeNull();
    // 50 g oats / 2 servings = 25 g → 95 kcal; 1 egg = 50 g / 2 = 25 g → 39 kcal; 78 ml / 2 = 39 g → 18 kcal.
    expect(card.items.map((i) => [i.name, i.grams, i.kcal])).toEqual([
      ['oats', 25, 95],
      ['egg', 25, 39],
      ['oat milk Alpro', 39, 18],
    ]);
    expect(card.totals.kcal).toBe(152);
    // The ml row is low confidence, so the card carries a range.
    expect(card.kcal_low).not.toBeNull();
    expect(card.items[2].confidence).toBe('low');

    const stored = await store.load(ME, card.preview_id);
    expect(stored?.model).toBe('typed');
    expect(stored?.photo_path).toBeNull();
    expect(stored?.items).toHaveLength(3);

    const content = write.mock.calls[0][0].userContent as string;
    expect(content).toContain('SERVINGS: 2');
    expect(content).toContain('PER PORTION: 152 kcal');
    expect(content).toContain('oats (50 g) · ~25 g per portion · 95 kcal');
    expect(res.data.message).toBe('Per portion that is 208 kcal with 10.6 g protein.');
    expect(res.unresolved).toEqual([]);
  });

  it('leaves an unmatched ingredient unresolved — zero on the card, named for the writer, nothing invented', async () => {
    const { deps, write } = harness({ unmatched: ['oat milk'] });
    const res = await respondToTypedMeal(base, deps);

    const card = res.data.cards[0];
    expect(card.items[2].db_source).toBe('unmatched');
    expect(card.items[2].kcal).toBe(0);
    expect(card.totals.kcal).toBe(95 + 39);
    expect(res.unresolved).toEqual(['oat milk Alpro']);
    expect(write.mock.calls[0][0].userContent).toContain('oat milk Alpro (78 ml) · unresolved');
  });

  it('counts a dish the database lacks as the closest everyday food the router named, as a low-confidence estimate', async () => {
    const { deps, write } = harness({ unmatched: ['oat milk'] });
    const withGeneric = { ...typed, items: typed.items.map((i) => (i.name_en === 'oat milk' ? { ...i, name_generic: 'Egg' } : i)) };
    const res = await respondToTypedMeal({ ...base, typed: withGeneric }, deps);

    const card = res.data.cards[0];
    expect(card.items[2]).toMatchObject({ db_source: 'fatsecret', food_name: 'Egg', confidence: 'low', estimate: true });
    expect(card.items[2].kcal).toBeGreaterThan(0);
    expect(res.unresolved).toEqual([]);
    expect(write.mock.calls[0][0].userContent).toContain('estimate, counted as Egg');
  });

  it('gives the writer the whole dish per 100 g of the finished weight the user stated', async () => {
    const { deps, write } = harness();
    await respondToTypedMeal({ ...base, typed: { ...typed, cooked_weight_g: 150 } }, deps);

    // Full amounts, not portions: oats 190 + egg 78 + oat milk 36 = 304 kcal (low row ±30 % → 293–315), 13.2 g protein; × 100 / 150.
    const content = write.mock.calls[0][0].userContent as string;
    expect(content).toContain('PER PORTION: 152 kcal');
    expect(content).toContain('PER 100 G COOKED (whole dish 150 g): 203 kcal (range 195–210) · protein 8.8 g');
  });

  it('says per 100 g leaves out what it could not count, and gives no per-100 g line without a finished weight', async () => {
    const withWeight = harness({ unmatched: ['egg'] });
    await respondToTypedMeal({ ...base, typed: { ...typed, cooked_weight_g: 150 } }, withWeight.deps);
    expect(withWeight.write.mock.calls[0][0].userContent).toMatch(/PER 100 G COOKED \(whole dish 150 g\): .* · unresolved items not counted/);

    const without = harness();
    await respondToTypedMeal(base, without.deps);
    expect(without.write.mock.calls[0][0].userContent).not.toContain('PER 100 G COOKED');
  });

  it('counts a whole piece the database has no weight for at its everyday weight, inside the range', async () => {
    const { deps } = harness();
    const res = await respondToTypedMeal({ ...base, typed: { items: [{ name: 'банан', name_en: 'banana', amount: 1, unit: 'pcs' }], servings: 1 } }, deps);
    const card = res.data.cards[0];
    expect(card.items[0]).toMatchObject({ db_source: 'catalog', grams: 100, kcal: 89, confidence: 'low' });
    expect(card.kcal_low).toBe(62);
    expect(res.unresolved).toEqual([]);
  });

  it('counts an item with the kcal per 100 g the user copied from its pack, and keeps it for confirm', async () => {
    const { deps, write, store } = harness();
    const res = await respondToTypedMeal({ ...base, userMessage: '50 g oats 400 kcal per 100 g, 1 egg, 78 ml oat milk Alpro, for me and my husband' }, deps);

    const card = res.data.cards[0];
    // 25 g per portion × 400 / 100 = 100 kcal; protein stays the database's (13 / 100 g).
    expect(card.items[0]).toMatchObject({ kcal: 100, protein_g: 3.3, from_label: true, per_100g: { kcal_100g: 400, protein_100g: 13 } });
    expect(card.items[1]).not.toHaveProperty('from_label');
    expect((await store.load(ME, card.preview_id))?.items[0].per_100g?.kcal_100g).toBe(400);
    expect(write.mock.calls[0][0].userContent).toContain('oats (50 g) · ~25 g per portion · 100 kcal · protein 3.3 g · kcal from your label');
  });

  it('keeps the label from an earlier user turn on a follow-up, and never reads one from Holo’s turns', async () => {
    const { deps } = harness();
    const res = await respondToTypedMeal(
      {
        ...base,
        userMessage: 'and per 100 g?',
        conversationTurns: [
          { role: 'user', content: '50 g oats 400 kcal per 100 g, 1 egg, 78 ml oat milk' },
          { role: 'assistant', content: 'The oats are 999 kcal per 100 g.' },
        ],
      },
      deps
    );
    expect(res.data.cards[0].items[0]).toMatchObject({ kcal: 100, from_label: true });
  });

  it('reads a finished weight from the router and drops an unusable one', () => {
    const item = { name: 'egg', name_en: 'egg', amount: 2, unit: 'pcs' as const };
    expect(typedMealFromRouter({ meal_log: { items: [item], cooked_weight_g: 670 } })?.cooked_weight_g).toBe(670);
    expect(typedMealFromRouter({ meal_log: { items: [item], cooked_weight_g: null } })).not.toHaveProperty('cooked_weight_g');
    expect(typedMealFromRouter({ meal_log: { items: [item], cooked_weight_g: -5 } })).not.toHaveProperty('cooked_weight_g');
  });

  it('carries the router name_generic, and drops an empty one', () => {
    const meal = typedMealFromRouter({ meal_log: { items: [{ name: 'a', name_en: 'pink turnip', name_generic: 'pickled vegetables', amount: 50, unit: 'g' }, { name: 'b', name_en: 'egg', name_generic: '', amount: 1, unit: 'pcs' }] } } as any);
    expect(meal?.items[0].name_generic).toBe('pickled vegetables');
    expect(meal?.items[1]).not.toHaveProperty('name_generic');
  });

  it('leaves a piece the database cannot weigh unresolved instead of assuming a weight', async () => {
    const { deps } = harness();
    const res = await respondToTypedMeal(
      { ...base, typed: { items: [{ name: 'oat milk', name_en: 'oat milk', amount: 1, unit: 'pcs' }], servings: 1 } },
      deps
    );
    expect(res.data.cards[0].items[0].db_source).toBe('unmatched');
    expect(res.unresolved).toEqual(['oat milk']);
  });

  it('rejects an empty sentence so the caller falls back to the ordinary answer', async () => {
    const { deps } = harness({ write: '' });
    await expect(respondToTypedMeal(base, deps)).rejects.toThrow('Empty typed meal answer');
  });

  it('fits a long chat memory and message into the token budget, newest turn kept', async () => {
    const { deps, write } = harness();
    const memory = Array.from({ length: 24 }, (_, i) => ({
      role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant',
      content: `${i} ${'ж'.repeat(797)}`,
    }));

    await respondToTypedMeal({ ...base, userMessage: 'я з’їла '.repeat(300), conversationTurns: memory }, deps);

    const { systemPrompt, userContent } = write.mock.calls[0][0];
    expect(estimateTokens(systemPrompt) + estimateTokens(userContent)).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(userContent).toContain(memory[23].content);
    expect(userContent).toContain('PER PORTION:');
  });
});

describe('buildTypedMealContent', () => {
  it('puts the conversation and the user line in front of the message', () => {
    const content = buildTypedMealContent({
      languageName: 'English',
      userMessage: 'my portion was half',
      typed,
      items: [],
      totals: null,
      conversationTurns: [{ role: 'assistant', content: '[photo meal card: pancakes ~120 g 310 kcal]' }],
      userProfile: { name: 'Mariia', allergies: ['peanuts'], nutrition_goal: { kcal_target: 1400, protein_g: null, carbs_g: null, fat_g: null, activity_level: null, sex: null, age: null, height_cm: null, weight_kg: null }, today: null },
    });
    expect(content).toContain('CONVERSATION CONTEXT');
    expect(content).toContain('USER:');
    expect(content).toContain('ALLERGIES peanuts');
    expect(content).toContain('PER PORTION: none computed');
  });
});
