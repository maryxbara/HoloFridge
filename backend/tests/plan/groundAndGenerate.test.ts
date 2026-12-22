/**
 * Meal plan grounding and generation (S21): per-slot nutrition is computed
 * from database per-100 g values with nutrition/math.ts; a slot with one
 * ungrounded ingredient ships with nutrition null ("—"), never 0 and never a
 * model figure; inventory ids the user does not own are dropped; the
 * generator refuses allergens, retries repeats once, and never passes a
 * nutrition field through.
 */

import { groundWeek, isPlanMeal } from '../../src/plan/ground';
import { DAY_BATCHES, PlanGenerationFailed, buildWeekPrompt, generateWeek, pickBatchDays } from '../../src/plan/generate';
import { itemMacros } from '../../src/nutrition/math';
import { slot, validWeek } from './fixtures';

const EGGS = { db_source: 'fatsecret' as const, db_ref: 'fs-eggs', name: 'eggs', brand: null, kcal_100g: 155, protein_100g: 13, carbs_100g: 1.1, fat_100g: 11, serving_g: null, serving_label: null, barcode: null };
const RICE = { ...EGGS, db_ref: 'fs-rice', name: 'rice', kcal_100g: 130, protein_100g: 2.7, carbs_100g: 28, fat_100g: 0.3 };

const groundMock = jest.fn(async (req: { name?: string | null }) => {
  if (req.name === 'eggs') return { status: 'matched' as const, food: EGGS, via: 'cache' as const };
  if (req.name === 'rice') return { status: 'matched' as const, food: RICE, via: 'cache' as const };
  return { status: 'unmatched' as const, reason: 'no_match' as const };
});

beforeEach(() => groundMock.mockClear());

describe('groundWeek', () => {
  it('computes a slot from per-100 g values and grams, rounded like the journal', async () => {
    const week: any = validWeek();
    week.days[0].breakfast = slot('Egg fried rice', [
      { name: 'Яйця', name_en: 'eggs', grams: 100, inventory_item_id: 'inv-1' },
      { name: 'Рис', name_en: 'rice', grams: 200, inventory_item_id: null },
    ]);
    const meals = await groundWeek({ week, startDate: '2026-10-05', userId: 'u1', inventoryIds: new Set(['inv-1']) }, { ground: groundMock as any });
    const first = meals[0];
    expect(first.date).toBe('2026-10-05');
    expect(first.mealType).toBe('breakfast');
    expect(first.nutrition_source).toBe('db');
    const expected = itemMacros(EGGS, 100).kcal + itemMacros(RICE, 200).kcal; // 155 + 260
    expect(first.nutrition?.kcal).toBe(Math.round(expected));
    expect(first.nutrition?.protein_g).toBeCloseTo(13 + 5.4, 1);
    expect(first.calories).toBe(0); // legacy readers never see a model number
    expect(first.ingredients[0].inventory_item_id).toBe('inv-1');
    expect(first.ingredients[0].db_ref).toBe('fs-eggs');
  });

  it('ships a slot without numbers when one ingredient does not ground, and drops foreign inventory ids', async () => {
    const week: any = validWeek();
    week.days[1].lunch = slot('Mystery bowl', [
      { name: 'eggs', name_en: 'eggs', grams: 100, inventory_item_id: 'not-mine' },
      { name: 'unicorn', name_en: 'unicorn', grams: 50, inventory_item_id: null },
    ]);
    const meals = await groundWeek({ week, startDate: '2026-10-05', userId: 'u1', inventoryIds: new Set(['inv-1']) }, { ground: groundMock as any });
    const lunch = meals.find((m) => m.date === '2026-10-06' && m.mealType === 'lunch')!;
    expect(lunch.nutrition).toBeNull();
    expect(lunch.nutrition_source).toBe('unavailable');
    expect(lunch.ingredients[0].inventory_item_id).toBeNull();
    expect(lunch.ingredients[1].db_source).toBeNull();
  });

  it('looks each distinct ingredient up once for the whole week', async () => {
    const week: any = validWeek(); // 21 slots, all "eggs"
    await groundWeek({ week, startDate: '2026-10-05', userId: 'u1', inventoryIds: new Set() }, { ground: groundMock as any });
    expect(groundMock).toHaveBeenCalledTimes(1);
  });

  it('produces 21 v2 slots in day/slot order with stable plan keys', async () => {
    const meals = await groundWeek({ week: validWeek() as any, startDate: '2026-10-05', userId: 'u1', inventoryIds: new Set() }, { ground: groundMock as any });
    expect(meals).toHaveLength(21);
    expect(meals.every(isPlanMeal)).toBe(true);
    expect(meals[20]).toMatchObject({ date: '2026-10-11', mealType: 'dinner', recipeKey: 'plan-dinner-6', version: 2, logged_meal_id: null });
  });
});

describe('generateWeek', () => {
  const inventory = [
    { id: 'inv-1', name: 'Eggs' },
    { id: 'inv-2', name: 'Rice' },
  ];

  it('prompt carries the fridge, diet, allergies, the avoid list and the no-nutrition rule', () => {
    const p = buildWeekPrompt(inventory, { diet_type: 'vegetarian', diet_tags: ['high_protein'], allergies: ['peanut'], disliked: ['olives'], language: 'uk' }, ['shakshuka']);
    expect(p.user).toContain('Eggs (id inv-1)');
    expect(p.user).toContain('Diet: vegetarian.');
    expect(p.user).toContain('high_protein');
    expect(p.user).toContain('Never use (allergies): peanut.');
    expect(p.user).toContain('- shakshuka');
    expect(p.system).toContain('Never write calories');
    expect(p.system).toContain('"uk"');
  });

  it('writes the week in day batches, each under the output ceiling, and attributes every call to the plan feature', async () => {
    const ai = jest.fn(async () => ({ data: validWeek(), model: 'test-model', text: '', provider: 'openai', fallbackUsed: false, latencyMs: 1, tokensIn: 1, tokensOut: 1 }));
    const out = await generateWeek(inventory, {}, [], { ai: ai as any }, 'u1');
    expect(out.week.days.map((d) => d.day)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(out.model).toBe('test-model');
    expect(ai).toHaveBeenCalledTimes(DAY_BATCHES.length);
    expect(DAY_BATCHES.flat().sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const [, payload] of ai.mock.calls as any[]) {
      expect(payload.jsonMode).toBe(true);
      expect(payload.maxOutputTokens).toBeLessThanOrEqual(3000); // costGuard.maxDeclaredOutputTokens
      expect(payload.attribution).toEqual({ userId: 'u1', featureKey: 'mealplan.week' });
    }
    const second = (ai.mock.calls[1] as any[])[1];
    expect(second.system).toContain('day numbers 4, 5, 6');
    expect(second.user).toContain('- Dinner 3'); // the second batch sees what the first one wrote
  });

  it('pickBatchDays keeps the asked days only and refuses a missing or doubled day', () => {
    expect(pickBatchDays(validWeek(), [3, 4])?.map((d) => d.day)).toEqual([3, 4]);
    const twice: any = validWeek();
    twice.days[1].day = 0;
    expect(pickBatchDays(twice, [0, 1, 2])).toBeNull();
    expect(pickBatchDays({ days: 'x' }, [0])).toBeNull();
  });

  it('refuses an output that carries a nutrition field, then asks that batch again', async () => {
    const bad: any = validWeek();
    bad.days[0].dinner.kcal = 500;
    const ai = jest.fn().mockResolvedValueOnce({ data: bad, model: 'm' }).mockResolvedValue({ data: validWeek(), model: 'm' });
    const out = await generateWeek(inventory, {}, [], { ai: ai as any });
    expect(ai).toHaveBeenCalledTimes(DAY_BATCHES.length + 1);
    expect(out.week.days[0].dinner).not.toHaveProperty('kcal');
  });

  it('retries a repeated dish with the repeat added to the avoid list, then gives up', async () => {
    const rep: any = validWeek();
    rep.days[4].lunch.title = 'Breakfast 0';
    const ai = jest.fn().mockResolvedValue({ data: rep, model: 'm' });
    await expect(generateWeek(inventory, {}, [], { ai: ai as any })).rejects.toMatchObject({ reason: 'repeats' });
    // One round of batches, then only the batch holding day 4 again.
    expect(ai).toHaveBeenCalledTimes(DAY_BATCHES.length + 1);
    const retry = (ai.mock.calls[DAY_BATCHES.length] as any[])[1];
    expect(retry.system).toContain('day numbers 4, 5, 6');
    expect(retry.user).toContain('- Breakfast 0');
  });

  it('refuses an allergen outright, without a retry', async () => {
    const nuts: any = validWeek();
    nuts.days[2].dinner.ingredients[0] = { name: 'Арахіс', name_en: 'peanuts', grams: 30, inventory_item_id: null };
    const ai = jest.fn().mockResolvedValue({ data: nuts, model: 'm' });
    await expect(generateWeek(inventory, { allergies: ['peanut'] }, [], { ai: ai as any })).rejects.toBeInstanceOf(PlanGenerationFailed);
    expect(ai).toHaveBeenCalledTimes(1); // day 2 is in the first batch; nothing after it is asked
  });

  it('maps a provider failure to provider after one more round', async () => {
    const ai = jest.fn().mockRejectedValue(new Error('boom'));
    await expect(generateWeek(inventory, {}, [], { ai: ai as any })).rejects.toMatchObject({ reason: 'provider' });
    expect(ai).toHaveBeenCalledTimes(DAY_BATCHES.length * 2);
  });

  it('a batch whose call throws (cut-off JSON) is asked again on its own', async () => {
    const ai = jest.fn().mockRejectedValueOnce(new Error('schema_invalid')).mockResolvedValue({ data: validWeek(), model: 'm' });
    const out = await generateWeek(inventory, {}, [], { ai: ai as any });
    expect(out.week.days).toHaveLength(7);
    expect(ai).toHaveBeenCalledTimes(DAY_BATCHES.length + 1);
  });
});
