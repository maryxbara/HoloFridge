/**
 * Cook it anyway guardrails (A9): an allergen-flagged or expired item is never
 * offered; `is_main` is never swapped; clearly insufficient stock is skipped;
 * at most three swaps; the hash is stable under ordering.
 */
import { candidateSwaps, isMainIngredient, ruleNameIn, swapHash, stockGrams, type SubstitutionRule, type InventoryRow } from '../../src/recipes/swaps';

const rules: SubstitutionRule[] = [
  { id: 'r1', role: 'dairy', from_name: 'sour cream', to_name: 'greek yogurt', ratio: 1, note_key: 'tangier' },
  { id: 'r2', role: 'dairy', from_name: 'sour cream', to_name: 'kefir', ratio: 0.75, note_key: 'thinner' },
  { id: 'r3', role: 'fats', from_name: 'butter', to_name: 'olive oil', ratio: 0.75, note_key: 'lighter' },
  { id: 'r4', role: 'acids', from_name: 'lemon juice', to_name: 'vinegar', ratio: 0.5, note_key: 'sharper' },
  { id: 'r5', role: 'nuts', from_name: 'pine nuts', to_name: 'walnuts', ratio: 1, note_key: 'nuttier' },
  { id: 'r6', role: 'greens', from_name: 'spinach', to_name: 'kale', ratio: 1, note_key: 'same' },
];

const inv = (over: Partial<InventoryRow> & { id: string; name: string }): InventoryRow => ({ quantity: 500, unit: 'g', expiration_date: '2026-12-31', ...over });
const TODAY = '2026-10-06';

const recipe = {
  title: 'Chicken stroganoff',
  ingredients: [
    { name: 'Chicken breast', quantity: 400, unit: 'g' },
    { name: 'Sour cream', quantity: 150, unit: 'g' },
    { name: 'Butter', quantity: 30, unit: 'g' },
    { name: 'Onion', quantity: 1, unit: 'pcs' },
  ],
};

describe('candidateSwaps', () => {
  it('offers a table swap from the fridge for a missing non-main ingredient, with grams × ratio', () => {
    const plan = candidateSwaps({ ...recipe, inventory: [inv({ id: 'a', name: 'Chicken breast' }), inv({ id: 'b', name: 'Greek yogurt' }), inv({ id: 'c', name: 'Olive oil', unit: 'ml' }), inv({ id: 'd', name: 'Onion', unit: 'pcs', quantity: 3 })], rules, today: TODAY });
    expect(plan.mains).toEqual([]);
    expect(plan.swaps.map((s) => s.missing)).toEqual(['Sour cream', 'Butter']);
    expect(plan.swaps[0].options[0]).toMatchObject({ inventory_item_id: 'b', grams: 150, note_key: 'tangier' });
    expect(plan.swaps[1].options[0]).toMatchObject({ inventory_item_id: 'c', grams: 23 });
    expect(plan.available).toEqual(['Chicken breast', 'Onion']);
  });

  it('never offers an expired item', () => {
    const plan = candidateSwaps({ ...recipe, inventory: [inv({ id: 'a', name: 'Chicken breast' }), inv({ id: 'b', name: 'Greek yogurt', expiration_date: '2026-10-05' }), inv({ id: 'd', name: 'Onion' })], rules, today: TODAY });
    expect(plan.swaps.find((s) => s.missing === 'Sour cream')).toBeUndefined();
    expect(plan.unresolved).toContain('Sour cream');
  });

  it('never offers an item that implies one of the user\'s allergens', () => {
    const plan = candidateSwaps({ ...recipe, inventory: [inv({ id: 'a', name: 'Chicken breast' }), inv({ id: 'b', name: 'Greek yogurt' }), inv({ id: 'k', name: 'Kefir' }), inv({ id: 'd', name: 'Onion' })], rules, allergens: ['dairy'], today: TODAY });
    expect(plan.swaps.find((s) => s.missing === 'Sour cream')).toBeUndefined();
    expect(plan.unresolved).toContain('Sour cream');
  });

  it('never swaps the identity ingredient; it is reported under mains', () => {
    const plan = candidateSwaps({ ...recipe, inventory: [inv({ id: 'b', name: 'Greek yogurt' }), inv({ id: 'd', name: 'Onion' })], rules: [...rules, { id: 'x', role: 'proteins', from_name: 'chicken', to_name: 'tofu', ratio: 1 }], today: TODAY });
    expect(plan.mains).toEqual(['Chicken breast']);
    expect(plan.swaps.map((s) => s.missing)).not.toContain('Chicken breast');
  });

  it('skips clearly insufficient stock but keeps counted items it cannot weigh', () => {
    const plan = candidateSwaps({ ...recipe, inventory: [inv({ id: 'a', name: 'Chicken breast' }), inv({ id: 'b', name: 'Greek yogurt', quantity: 40 }), inv({ id: 'k', name: 'Kefir', quantity: 1, unit: 'pcs' }), inv({ id: 'd', name: 'Onion' })], rules, today: TODAY });
    const sc = plan.swaps.find((s) => s.missing === 'Sour cream')!;
    expect(sc.options.map((o) => o.inventory_item_id)).toEqual(['k']);
  });

  it('caps at three swaps and flags too_many', () => {
    const ingredients = [
      { name: 'Sour cream', quantity: 100, unit: 'g' },
      { name: 'Butter', quantity: 20, unit: 'g' },
      { name: 'Lemon juice', quantity: 20, unit: 'ml' },
      { name: 'Pine nuts', quantity: 30, unit: 'g' },
      { name: 'Spinach', quantity: 100, unit: 'g' },
    ];
    const inventory = [inv({ id: '1', name: 'Greek yogurt' }), inv({ id: '2', name: 'Olive oil', unit: 'ml' }), inv({ id: '3', name: 'Vinegar', unit: 'ml' }), inv({ id: '4', name: 'Walnuts' }), inv({ id: '5', name: 'Kale' })];
    const plan = candidateSwaps({ title: 'Green pasta', ingredients, inventory, rules, today: TODAY });
    expect(plan.swaps).toHaveLength(3);
    expect(plan.too_many).toBe(true);
    expect(plan.unresolved).toEqual(['Pine nuts', 'Spinach']);
  });
});

describe('helpers', () => {
  it('isMainIngredient: explicit flag wins, otherwise the title decides', () => {
    expect(isMainIngredient({ name: 'Salmon fillet' }, 'Baked salmon with dill')).toBe(true);
    expect(isMainIngredient({ name: 'Dill' }, 'Baked salmon with dill')).toBe(true);
    expect(isMainIngredient({ name: 'Butter' }, 'Baked salmon with dill')).toBe(false);
    expect(isMainIngredient({ name: 'Butter', is_main: true }, 'Toast')).toBe(true);
    expect(isMainIngredient({ name: 'Salmon', is_main: false }, 'Salmon bowl')).toBe(false);
  });

  it('stockGrams converts mass and volume units and refuses counts', () => {
    expect(stockGrams({ quantity: 1.5, unit: 'kg' })).toBe(1500);
    expect(stockGrams({ quantity: 250, unit: 'ml' })).toBe(250);
    expect(stockGrams({ quantity: 2, unit: 'pcs' })).toBeNull();
  });

  it('swapHash is order-independent and name-normalised', () => {
    const a = swapHash([{ missing: 'Sour cream', inventory_item_id: 'b' }, { missing: 'Butter', inventory_item_id: 'c' }]);
    const b = swapHash([{ missing: 'butter', inventory_item_id: 'c' }, { missing: 'sour  cream', inventory_item_id: 'b' }]);
    expect(a).toBe(b);
    expect(a).toHaveLength(16);
  });
});

describe('rule names match the real product (8 Oct)', () => {
  it('every word of the rule name must be in the product, plurals allowed', () => {
    expect(ruleNameIn('curry powder', 'Curry powder')).toBe(true);
    expect(ruleNameIn('curry powder', 'Matcha powder')).toBe(false);
    expect(ruleNameIn('garlic powder', 'Matcha powder')).toBe(false);
    expect(ruleNameIn('olive oil', 'Olives')).toBe(false);
    expect(ruleNameIn('cream', 'Ice cream')).toBe(true);
    expect(ruleNameIn('tomatoes', 'Tomato')).toBe(true);
    expect(ruleNameIn('cumin', 'Cumin 2 g, coriander 2 g')).toBe(true);
  });

  it('a falafel bowl missing cumin is offered curry powder, never matcha powder', () => {
    const plan = candidateSwaps({
      title: 'Baked falafel bowl',
      ingredients: [{ name: 'Cumin', quantity: 2, unit: 'g' }, { name: 'Garlic', quantity: 10, unit: 'g' }],
      inventory: [inv({ id: 'm', name: 'Matcha powder', unit: 'pieces', quantity: 1 }), inv({ id: 'c', name: 'Curry powder', unit: 'pieces', quantity: 1 })],
      rules: [
        { id: 's1', role: 'spices', from_name: 'cumin', to_name: 'curry powder', ratio: 1, note_key: 'earthier' },
        { id: 's2', role: 'alliums', from_name: 'garlic', to_name: 'garlic powder', ratio: 0.15, note_key: 'milder' },
      ],
      today: TODAY,
    });
    expect(plan.swaps.map((s) => [s.missing, s.options.map((o) => o.name)])).toEqual([['Cumin', ['Curry powder']]]);
    expect(plan.unresolved).toEqual(['Garlic']);
  });

  it('peanut butter in the fridge is not offered as butter', () => {
    const table: SubstitutionRule[] = [
      { id: 'b1', role: 'fats', from_name: 'coconut oil', to_name: 'butter', ratio: 1, note_key: null },
      { id: 'b2', role: 'spreads', from_name: 'peanut butter', to_name: 'almond butter', ratio: 1, note_key: null },
    ];
    const base = { title: 'Banana oat bake', ingredients: [{ name: 'Coconut oil', quantity: 20, unit: 'g' }], rules: table, today: TODAY };
    expect(candidateSwaps({ ...base, inventory: [inv({ id: 'pb', name: 'Peanut Butter' })] }).swaps).toEqual([]);
    expect(candidateSwaps({ ...base, inventory: [inv({ id: 'u', name: 'Unsalted butter' })] }).swaps[0].options[0].inventory_item_id).toBe('u');
  });
});
