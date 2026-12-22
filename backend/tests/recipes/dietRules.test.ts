/**
 * Diet goals decided from the ingredient list.
 *
 * The base labels five diets; every other one (keto, GAPS, low-FODMAP,
 * halal, …) is decided here, so a member who picked one sees recipes that
 * actually follow it rather than the whole base in its usual order.
 */
import { DIET_GOALS, applyDietToRecipes, dietFit, isHardGoal, libraryDietLabel, recipeFitsGoal } from '../../src/recipes/diets';
import { libraryDietFilter } from '../../src/utils/dietFilter';

const recipe = (names: string[], extra: Record<string, unknown> = {}) => ({
  ingredients: names.map((name) => ({ name, quantity: 1, unit: 'pc' })),
  ...extra,
});

const OMELETTE = recipe(['eggs', 'butter', 'spinach', 'salt']);
const PASTA = recipe(['spaghetti', 'parmesan', 'garlic', 'olive oil']);
const PORK_STIRFRY = recipe(['pork loin', 'soy sauce', 'rice', 'ginger', 'sugar']);
const SALMON = recipe(['salmon fillet', 'lemon', 'olive oil', 'asparagus']);
const CHICKEN_SALAD = recipe(['chicken breast', 'lettuce', 'cucumber', 'olive oil']);
const LENTIL_SOUP = recipe(['red lentils', 'carrot', 'onion', 'cumin'], { diet_type: 'vegan' });
const CHEESEBURGER = recipe(['ground beef', 'cheddar', 'bun', 'lettuce']);

describe('ingredient-decided diets', () => {
  it('keto removes grains, sugar and starch but keeps eggs and fish', () => {
    expect(recipeFitsGoal(OMELETTE, 'keto')).toBe(true);
    expect(recipeFitsGoal(SALMON, 'keto')).toBe(true);
    expect(recipeFitsGoal(PASTA, 'keto')).toBe(false);
    expect(recipeFitsGoal(PORK_STIRFRY, 'keto')).toBe(false);
    expect(recipeFitsGoal(recipe(['chicken', 'sweet potato']), 'keto')).toBe(false);
  });

  it('GAPS and SCD allow meat, fish, eggs and vegetables and refuse grains, starch and sugar', () => {
    for (const goal of ['gaps', 'scd'] as const) {
      expect(recipeFitsGoal(OMELETTE, goal)).toBe(true);
      expect(recipeFitsGoal(CHICKEN_SALAD, goal)).toBe(true);
      expect(recipeFitsGoal(PASTA, goal)).toBe(false);
      expect(recipeFitsGoal(PORK_STIRFRY, goal)).toBe(false);
      expect(recipeFitsGoal(recipe(['chicken', 'potatoes']), goal)).toBe(false);
      expect(recipeFitsGoal(recipe(['chicken', 'honey', 'carrots']), goal)).toBe(true);
    }
  });

  it('low-FODMAP refuses onion, garlic, wheat and legumes', () => {
    expect(recipeFitsGoal(PASTA, 'low_fodmap')).toBe(false);
    expect(recipeFitsGoal(LENTIL_SOUP, 'low_fodmap')).toBe(false);
    expect(recipeFitsGoal(SALMON, 'low_fodmap')).toBe(false); // asparagus
    expect(recipeFitsGoal(CHICKEN_SALAD, 'low_fodmap')).toBe(true);
  });

  it('AIP refuses eggs, nightshades, nuts, seeds, dairy and grains', () => {
    expect(recipeFitsGoal(OMELETTE, 'aip')).toBe(false);
    expect(recipeFitsGoal(recipe(['chicken', 'tomato', 'olive oil']), 'aip')).toBe(false);
    expect(recipeFitsGoal(recipe(['chicken', 'almonds']), 'aip')).toBe(false);
    expect(recipeFitsGoal(recipe(['salmon', 'zucchini', 'olive oil', 'thyme']), 'aip')).toBe(true);
  });

  it('paleo and Whole30 refuse grains, legumes and dairy; paleo keeps honey, Whole30 does not', () => {
    expect(recipeFitsGoal(PASTA, 'paleo')).toBe(false);
    expect(recipeFitsGoal(LENTIL_SOUP, 'paleo')).toBe(false);
    expect(recipeFitsGoal(CHICKEN_SALAD, 'paleo')).toBe(true);
    expect(recipeFitsGoal(recipe(['chicken', 'honey', 'carrots']), 'paleo')).toBe(true);
    expect(recipeFitsGoal(recipe(['chicken', 'honey', 'carrots']), 'whole30')).toBe(false);
  });

  it('dairy-free and lactose-free see cheese but not coconut milk', () => {
    for (const goal of ['dairy_free', 'lactose_free'] as const) {
      expect(recipeFitsGoal(PASTA, goal)).toBe(false);
      expect(recipeFitsGoal(recipe(['chicken', 'coconut milk', 'curry paste']), goal)).toBe(true);
    }
  });

  it('halal refuses pork and alcohol; kosher also refuses shellfish and meat with dairy', () => {
    expect(recipeFitsGoal(PORK_STIRFRY, 'halal')).toBe(false);
    expect(recipeFitsGoal(recipe(['beef', 'red wine', 'carrots']), 'halal')).toBe(false);
    expect(recipeFitsGoal(CHICKEN_SALAD, 'halal')).toBe(true);
    expect(recipeFitsGoal(recipe(['beef', 'red wine vinegar']), 'halal')).toBe(true);

    expect(recipeFitsGoal(PORK_STIRFRY, 'kosher')).toBe(false);
    expect(recipeFitsGoal(recipe(['shrimp', 'garlic']), 'kosher')).toBe(false);
    expect(recipeFitsGoal(CHEESEBURGER, 'kosher')).toBe(false);
    expect(recipeFitsGoal(CHICKEN_SALAD, 'kosher')).toBe(true);
    expect(recipeFitsGoal(recipe(['goat cheese', 'beetroot', 'walnuts']), 'kosher')).toBe(true);
  });

  it('lacto- and ovo-vegetarian need the vegetarian label and refuse the other animal food', () => {
    const quiche = recipe(['eggs', 'cream', 'spinach'], { diet_type: 'vegetarian' });
    const paneer = recipe(['paneer', 'spinach', 'cream'], { diet_type: 'vegetarian' });
    const tofu = recipe(['tofu', 'eggs', 'spring onion'], { diet_type: 'vegetarian' });
    expect(recipeFitsGoal(quiche, 'lacto_vegetarian')).toBe(false);
    expect(recipeFitsGoal(paneer, 'lacto_vegetarian')).toBe(true);
    expect(recipeFitsGoal(quiche, 'ovo_vegetarian')).toBe(false);
    expect(recipeFitsGoal(tofu, 'ovo_vegetarian')).toBe(true);
    expect(recipeFitsGoal(CHICKEN_SALAD, 'lacto_vegetarian')).toBe(false);
  });

  it('low-histamine and low-iodine remove their trigger foods', () => {
    expect(recipeFitsGoal(recipe(['tomatoes', 'aubergine', 'parmesan']), 'low_histamine')).toBe(false);
    expect(recipeFitsGoal(recipe(['chicken', 'rice', 'courgette']), 'low_histamine')).toBe(true);
    expect(recipeFitsGoal(SALMON, 'low_iodine')).toBe(false);
    expect(recipeFitsGoal(recipe(['chicken', 'rice', 'nori']), 'low_iodine')).toBe(false);
    expect(recipeFitsGoal(recipe(['chicken', 'rice', 'broccoli']), 'low_iodine')).toBe(true);
  });

  it('soft therapeutic diets rank rather than remove', () => {
    for (const goal of ['dash', 'low_sodium', 'diabetic', 'low_glycemic', 'renal', 'low_oxalate', 'low_purine', 'low_fiber', 'anti_inflammatory', 'low_carb'] as const) {
      expect(isHardGoal(goal, PORK_STIRFRY)).toBe(false);
      expect(dietFit(PORK_STIRFRY, [goal])).not.toBeNull();
    }
    expect(recipeFitsGoal(PORK_STIRFRY, 'low_sodium')).toBe(false);
    expect(recipeFitsGoal(CHICKEN_SALAD, 'low_sodium')).toBe(true);
    expect(recipeFitsGoal(PORK_STIRFRY, 'diabetic')).toBe(false);
    expect(recipeFitsGoal(recipe(['liver', 'onion']), 'low_purine')).toBe(false);
    expect(recipeFitsGoal(recipe(['spinach', 'almonds']), 'low_oxalate')).toBe(false);
    expect(recipeFitsGoal(LENTIL_SOUP, 'low_fiber')).toBe(false);
    expect(recipeFitsGoal(LENTIL_SOUP, 'high_fiber')).toBe(true);
    expect(recipeFitsGoal(CHICKEN_SALAD, 'high_fiber')).toBe(false);
    expect(recipeFitsGoal(recipe(['ribeye steak', 'butter']), 'carnivore')).toBe(true);
    expect(recipeFitsGoal(LENTIL_SOUP, 'carnivore')).toBe(false);
  });

  it('a strict diet is only hard once the ingredients are known', () => {
    expect(isHardGoal('gaps', { diet_type: 'vegetarian' })).toBe(false);
    expect(isHardGoal('gaps', PASTA)).toBe(true);
    expect(isHardGoal('vegetarian')).toBe(true);
    expect(dietFit({ tags: ['grain-free'] }, ['gaps'])).toBe(1);
  });

  it('a negated or qualified name is not a source', () => {
    expect(recipeFitsGoal(recipe(['sugar-free jam', 'chicken']), 'sugar_free')).toBe(true);
    expect(recipeFitsGoal(recipe(['gluten-free pasta', 'tomato sauce']), 'gluten_free')).toBe(true);
    expect(recipeFitsGoal(recipe(['almond flour', 'eggs']), 'keto')).toBe(true);
  });

  it('accepts ingredient names the caller already derived', () => {
    expect(recipeFitsGoal({ ingredient_names: ['Spaghetti', 'Parmesan'] }, 'keto')).toBe(false);
    expect(recipeFitsGoal({ ingredient_names: ['chicken', 'lettuce'] }, 'keto')).toBe(true);
  });

  it('every goal is decided by labels or by ingredients, never by nothing', () => {
    // A recipe with a full ingredient list fits or does not fit each goal; no
    // goal is a silent pass for everything.
    const passes = DIET_GOALS.filter((g) => g !== 'balanced' && recipeFitsGoal(PORK_STIRFRY, g));
    expect(passes).not.toContain('keto');
    expect(passes).not.toContain('halal');
    expect(passes).not.toContain('vegetarian');
    expect(passes.length).toBeLessThan(DIET_GOALS.length / 2);
  });
});

describe('applyDietToRecipes', () => {
  const rows = [
    { id: 'pasta', ...PASTA },
    { id: 'salad', ...CHICKEN_SALAD },
    { id: 'omelette', ...OMELETTE },
    { id: 'stirfry', ...PORK_STIRFRY },
  ];

  it('drops what a hard diet rejects and keeps the rest in order', () => {
    expect(applyDietToRecipes(rows, 'keto').map((r) => r.id)).toEqual(['salad', 'omelette']);
    expect(applyDietToRecipes(rows, 'halal').map((r) => r.id)).toEqual(['pasta', 'salad', 'omelette']);
  });

  it('ranks a soft diet: fitting recipes first, original order inside each group', () => {
    expect(applyDietToRecipes(rows, 'low_sodium').map((r) => r.id)).toEqual(['salad', 'omelette', 'pasta', 'stirfry']);
  });

  it('leaves the rows alone for no diet, "balanced" or an unknown word', () => {
    expect(applyDietToRecipes(rows, null)).toBe(rows);
    expect(applyDietToRecipes(rows, 'balanced')).toBe(rows);
    expect(applyDietToRecipes(rows, 'something-else')).toBe(rows);
  });

  it('reads the profile spellings', () => {
    expect(applyDietToRecipes(rows, 'glutenFree').map((r) => r.id)).toEqual(['salad', 'omelette']);
    // Butter is low-FODMAP (fat, a trace of lactose); garlic, wheat and soy are not.
    expect(applyDietToRecipes(rows, 'Low FODMAP').map((r) => r.id)).toEqual(['salad', 'omelette']);
  });
});

describe('the diet the base is asked for', () => {
  it('names the five labelled diets the way the base spells them', () => {
    expect(libraryDietLabel('glutenFree')).toBe('gluten-free');
    expect(libraryDietLabel('sugarFree')).toBe('sugar-free');
    expect(libraryDietLabel('vegetarian')).toBe('vegetarian');
    expect(libraryDietLabel('Vegan')).toBe('vegan');
    expect(libraryDietLabel('pescatarian')).toBe('pescatarian');
  });

  it('asks the base for nothing when the ingredient rules decide', () => {
    for (const diet of ['keto', 'paleo', 'gaps', 'low_fodmap', 'halal', 'kosher', 'dairy_free']) {
      expect(libraryDietLabel(diet)).toBe('');
    }
  });

  it('libraryDietFilter hands on the goal key and drops the words for no diet', () => {
    expect(libraryDietFilter('glutenFree')).toBe('gluten_free');
    expect(libraryDietFilter('Low-FODMAP')).toBe('low_fodmap');
    expect(libraryDietFilter('gaps')).toBe('gaps');
    for (const none of ['', 'none', 'None', 'any', 'balanced', null, undefined]) {
      expect(libraryDietFilter(none)).toBe('');
    }
  });
});
