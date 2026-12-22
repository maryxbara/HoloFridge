/**
 * S10 client helpers: the list chip counts table swaps the same loose way the
 * server matches names, and the adapted recipe never carries invented numbers.
 */
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));

import { apiClient } from '@/services/api';
import { adaptRecipe, buildAdaptedRecipe, countTableSwaps, englishProductName, fetchSwapRules, fetchSwaps, localFridgeSwaps, resetSwapRulesCache, namesMatch, splitCompoundIngredient } from '../swapApi';

const rules = [
  { from_name: 'sour cream', to_name: 'greek yogurt', ratio: 1, role: 'dairy' },
  { from_name: 'butter', to_name: 'olive oil', ratio: 0.75, role: 'fats' },
];

const base: any = {
  id: 'r1', title: 'Chicken stroganoff', servings: 2, calories: 600, protein: 40, carbs: 20, fats: 30,
  ingredients: [{ name: 'Chicken breast', quantity: 400, unit: 'g' }, { name: 'Sour cream', quantity: 200, unit: 'g' }, { name: 'Butter', quantity: 40, unit: 'g' }],
  steps: [{ number: 1, description: 'Brown the chicken in butter.' }], tags: [],
};

describe('countTableSwaps', () => {
  it('counts missing ingredients with a rule whose replacement is in the fridge, capped at three', () => {
    expect(countTableSwaps(['Sour cream', 'Butter', 'Saffron'], ['Greek yogurt 500 g', 'Olive oil'], rules)).toBe(2);
    expect(countTableSwaps(['Sour cream'], ['Kefir'], rules)).toBe(0);
    expect(countTableSwaps([], ['Greek yogurt'], rules)).toBe(0);
    expect(namesMatch('Chicken breast', 'chicken')).toBe(true);
    expect(namesMatch('Olive oil', 'Oil')).toBe(true);
  });

  it('matches a translated ingredient to the English swap table', () => {
    expect(namesMatch('lemon juice', 'лимонний сік')).toBe(true);
    expect(namesMatch('Lemon juice', englishProductName('Лимонний сік'))).toBe(true);
    expect(namesMatch('сіль', 'Salt')).toBe(true);
    expect(englishProductName('Помідори чері, розрізані навпіл').toLowerCase()).toContain('tomato');
    expect(namesMatch('Сіль 30 г, перець, лимонний сік 20 г', 'lemon juice')).toBe(false);
  });
});

describe('splitCompoundIngredient', () => {
  it('splits a seasoning list and leaves a cut note on the same product', () => {
    const parts = splitCompoundIngredient({ name: 'Сіль 30 г, перець, лимонний сік 20 г' });
    expect(parts.map((p) => p.name.toLowerCase())).toEqual(['сіль', 'перець', 'лимонний сік']);
    expect(parts[0]).toMatchObject({ quantity: 30, unit: 'г' });
    expect(parts[2]).toMatchObject({ quantity: 20, unit: 'г' });
    expect(splitCompoundIngredient({ name: 'Cherry tomatoes, halved' })).toEqual([{ name: 'Cherry tomatoes, halved' }]);
    // The library writes the imperial amount after the metric one.
    const stored = splitCompoundIngredient({ name: 'Сіль 18 г (0.63 oz), перець, лимонний сік 20 г (0.71 oz)', quantity: null, unit: 'g' });
    expect(stored.map((p) => p.name.toLowerCase())).toEqual(['сіль', 'перець', 'лимонний сік']);
    expect(stored[0]).toMatchObject({ quantity: 18, unit: 'г' });
    expect(stored[1].quantity).toBeUndefined();
  });
});

describe('localFridgeSwaps', () => {
  it('offers a fridge stand-in when the missing name is in another language', () => {
    const found = localFridgeSwaps(
      ['Лимонний сік', 'Сіль'],
      [{ id: 'lime-1', name: 'Lime juice' }, { id: 'oil-1', name: 'Olive oil' }],
      [
        { from_name: 'lemon juice', to_name: 'lime juice', ratio: 1, role: 'acids' },
        { from_name: 'butter', to_name: 'olive oil', ratio: 0.75, role: 'fats' },
      ],
    );
    expect(found).toHaveLength(1);
    expect(found[0].missing.toLowerCase()).toContain('lemon');
    expect(found[0].options[0]).toMatchObject({ inventory_item_id: 'lime-1', name: 'Lime juice' });
  });

  it('does not read pea protein as peanut butter, nor peanut butter as butter', () => {
    const table = [
      { from_name: 'peanut butter', to_name: 'almond butter', ratio: 1, role: 'spreads' },
      { from_name: 'coconut oil', to_name: 'butter', ratio: 1, role: 'fats' },
    ];
    const pb = [{ id: 'pb', name: 'Peanut Butter' }];
    expect(localFridgeSwaps(['Pea protein powder', 'Unsweetened coconut drink', 'Unsweetened cocoa powder'], pb, table)).toEqual([]);
    expect(localFridgeSwaps(['Coconut oil'], pb, table)).toEqual([]);
    expect(localFridgeSwaps(['Coconut oil'], [{ id: 'b', name: 'Unsalted butter' }], table)[0].options[0].inventory_item_id).toBe('b');
  });
});

describe('fetchSwapRules', () => {
  beforeEach(() => {
    resetSwapRulesCache();
    (apiClient.get as jest.Mock).mockReset();
  });
  it('caches for an hour and is empty on failure', async () => {
    (apiClient.get as jest.Mock).mockResolvedValueOnce({ success: true, data: { rules } });
    expect(await fetchSwapRules(1000)).toHaveLength(2);
    expect(await fetchSwapRules(2000)).toHaveLength(2);
    expect(apiClient.get).toHaveBeenCalledTimes(1);
    resetSwapRulesCache();
    (apiClient.get as jest.Mock).mockResolvedValueOnce({ success: false, code: 'feature_locked' });
    expect(await fetchSwapRules(3000)).toEqual([]);
  });
});

describe('buildAdaptedRecipe', () => {
  it('table swap: replaces chosen rows, drops skipped ones, takes nutrition from the server, zero when absent', () => {
    const plan: any = {
      recipe_key: 'chicken-stroganoff', title: 'Chicken stroganoff', servings: 2, available: ['Chicken breast'],
      swaps: [], mains: [], unresolved: [], too_many: false, swap_hash: 'abc', variant_key: 'chicken-stroganoff#abc',
      nutrition: { original_per_serving: { kcal: 672, protein_g: 1, carbs_g: 1, fat_g: 1 }, adapted_per_serving: { kcal: 522, protein_g: 45, carbs_g: 8, fat_g: 20 }, kcal_diff: -150 },
    };
    const out: any = buildAdaptedRecipe(base, { ...plan, chosen: [{ missing: 'Sour cream', option: { inventory_item_id: 'y', name: 'Greek yogurt', grams: 200, ratio: 1, note_key: 'tangier', rule_id: 'r1' } }], skipped: ['Butter'] });
    expect(out.id).toBe('variant:chicken-stroganoff#abc');
    expect(out.recipe_key).toBe('chicken-stroganoff#abc');
    expect(out.ingredients.map((i: any) => i.name)).toEqual(['Chicken breast', 'Greek yogurt']);
    expect(out.ingredients[1]).toMatchObject({ swapped: true, replaces: 'Sour cream', quantity: 200, unit: 'g' });
    expect(out.calories).toBe(522);
    expect(out.adapted.kcal_diff).toBe(-150);

    const noNumbers: any = buildAdaptedRecipe(base, { ...plan, nutrition: null, chosen: [], skipped: [] });
    expect(noNumbers.calories).toBe(0);
    expect(noNumbers.protein).toBe(0);
  });

  it('adapt result: uses the server ingredients and rewritten steps', () => {
    const data: any = {
      recipe_key: 'chicken-stroganoff', variant_key: 'chicken-stroganoff#def', swap_hash: 'def', title: 'Chicken stroganoff', servings: 2,
      ingredients: [{ name: 'Chicken breast', quantity: 400, unit: 'g', swapped: false }, { name: 'Greek yogurt', quantity: 200, unit: 'g', swapped: true, replaces: 'Sour cream' }],
      steps: ['Brown the chicken in olive oil.'], swaps: [{ missing: 'Sour cream', inventory_item_id: 'y', name: 'Greek yogurt', grams: 200, note_key: 'tangier', effect_note: 'tangier' }],
      unresolved: [], mains: [], nutrition: { original_per_serving: null, adapted_per_serving: { kcal: 500, protein_g: 1, carbs_g: 1, fat_g: 1 }, kcal_diff: -100 }, adaptation_id: 'a', cached: false,
    };
    const out: any = buildAdaptedRecipe(base, data);
    expect(out.instructions).toEqual(['Brown the chicken in olive oil.']);
    expect(out.steps[0]).toEqual({ number: 1, description: 'Brown the chicken in olive oil.' });
    expect(out.calories).toBe(500);
  });
});

describe('adaptRecipe', () => {
  it('sends the Idempotency-Key and maps error codes', async () => {
    (apiClient.post as jest.Mock).mockResolvedValueOnce({ success: false, code: 'AI_LIMIT_REACHED' });
    const r = await adaptRecipe('r1', { ingredients: [{ name: 'x' }] }, 'idem-key-0001');
    expect(r).toEqual({ ok: false, reason: 'limit' });
    const call = (apiClient.post as jest.Mock).mock.calls[0];
    expect(call[0]).toBe('/api/recipes/r1/adapt');
    expect(call[4]).toMatchObject({ headers: { 'Idempotency-Key': 'idem-key-0001' } });
  });
});

describe('fetchSwaps', () => {
  it('asks for the numbers of the tapped swaps only when choices are given', async () => {
    (apiClient.post as jest.Mock).mockReset();
    (apiClient.post as jest.Mock).mockResolvedValue({ success: true, data: { swaps: [] } });
    await fetchSwaps('r1', { ingredients: [{ name: 'Butter' }] });
    await fetchSwaps('r1', { ingredients: [{ name: 'Butter' }] }, [{ missing: 'Butter', inventory_item_id: 'oil-1' }]);
    const [plain, chosen] = (apiClient.post as jest.Mock).mock.calls.map((c) => c[1]);
    expect(plain).not.toHaveProperty('choices');
    expect(chosen.choices).toEqual([{ missing: 'Butter', inventory_item_id: 'oil-1' }]);
  });
});
