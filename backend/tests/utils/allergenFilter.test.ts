/**
 * Tests for the allergen gate — SAFETY CRITICAL.
 *
 * This is the rule that decides whether a recipe may be recommended to a member
 * who told us what they cannot eat. A false negative here puts an allergen in
 * front of someone allergic to it, so the cases below are deliberately drawn
 * from how the recipe base actually spells things ("Skyr", "Mozzarella",
 * "Tamari") rather than from the tidy words the profile picker uses.
 *
 * The false positives matter too, in a different way: over-blocking hides most
 * of the base and is what pushes people to switch the safety feature off.
 */

import {
  canonicalAllergen,
  profileAllergens,
  ingredientImpliesAllergen,
  firstAllergenConflict,
  recipeIngredientNames,
} from '../../src/utils/allergenFilter';

describe('canonicalAllergen — the three spellings of one allergen', () => {
  it('folds the profile picker key, the base tag and the old display string', () => {
    expect(canonicalAllergen('treeNuts')).toBe('tree nuts');
    expect(canonicalAllergen('tree_nuts')).toBe('tree nuts');
    expect(canonicalAllergen('Tree Nuts')).toBe('tree nuts');
  });

  it('reads the values that mean "no allergy" as no allergy', () => {
    expect(canonicalAllergen('')).toBe('');
    expect(canonicalAllergen('none')).toBe('');
    expect(canonicalAllergen(null)).toBe('');
    expect(canonicalAllergen(undefined)).toBe('');
  });

  it('treats a derivative as the allergen it derives from', () => {
    expect(canonicalAllergen('milk')).toBe('dairy');
    expect(canonicalAllergen('lactose')).toBe('dairy');
    expect(canonicalAllergen('egg')).toBe('eggs');
  });
});

describe('profileAllergens', () => {
  it('canonicalizes, drops blanks and de-duplicates', () => {
    expect(profileAllergens(['dairy', 'Milk', 'none', '', 'treeNuts'])).toEqual([
      'dairy',
      'tree nuts',
    ]);
  });

  it('is empty for a profile that never set any', () => {
    expect(profileAllergens(null)).toEqual([]);
    expect(profileAllergens(undefined)).toEqual([]);
    expect(profileAllergens([])).toEqual([]);
    expect(profileAllergens('dairy')).toEqual([]); // not an array
  });
});

describe('a dairy allergy sees dairy under every name the base uses', () => {
  // The names below were taken from an audit of the recipe base: per 1000
  // recipes, 58 named ONLY a specific cheese or derivative with no generic
  // dairy word anywhere, and plain "milk" appeared in 58.
  const dairySources = [
    'milk',
    'whole milk',
    'cheese',
    'cheddar cheese',
    'butter',
    'heavy cream',
    'yogurt',
    'greek yogurt',
    'skyr',
    'quark',
    'kefir',
    'ricotta',
    'parmesan',
    'mozzarella',
    'feta',
    'paneer',
    'mascarpone',
    'halloumi',
    'ghee',
    'buttermilk',
    'whey protein',
    'casein',
  ];

  it.each(dairySources)('flags "%s"', (ingredient) => {
    expect(ingredientImpliesAllergen(ingredient, 'dairy')).toBe(true);
  });

  it('flags them for the "milk" spelling of the same allergy too', () => {
    expect(ingredientImpliesAllergen('mozzarella', 'milk')).toBe(true);
  });
});

describe('plant foods named after dairy are not dairy', () => {
  const plantFoods = [
    'coconut milk',
    'almond milk',
    'oat milk',
    'soy milk',
    'almond butter',
    'peanut butter',
    'cocoa butter',
    'coconut cream',
    'coconut yogurt',
    'vegan cheese',
  ];

  it.each(plantFoods)('does not flag "%s" for a dairy allergy', (ingredient) => {
    expect(ingredientImpliesAllergen(ingredient, 'dairy')).toBe(false);
  });
});

describe('the other allergens the profile can name', () => {
  it('sees soy in tamari, tofu, tempeh, edamame and miso', () => {
    for (const ingredient of ['tamari', 'tofu', 'tempeh', 'edamame', 'miso paste', 'soy sauce']) {
      expect(ingredientImpliesAllergen(ingredient, 'soy')).toBe(true);
    }
  });

  it('sees tree nuts in the individual nuts, and not in coconut or peanut', () => {
    for (const ingredient of ['chopped walnuts', 'almonds', 'cashews', 'pistachio', 'pecans']) {
      expect(ingredientImpliesAllergen(ingredient, 'treeNuts')).toBe(true);
    }
    expect(ingredientImpliesAllergen('coconut flakes', 'treeNuts')).toBe(false);
    expect(ingredientImpliesAllergen('peanuts', 'treeNuts')).toBe(false);
  });

  it('sees fish in named fish and in fish sauce, without confusing it with shellfish', () => {
    expect(ingredientImpliesAllergen('anchovies', 'fish')).toBe(true);
    expect(ingredientImpliesAllergen('salmon fillet', 'fish')).toBe(true);
    expect(ingredientImpliesAllergen('fish sauce', 'fish')).toBe(true);
    expect(ingredientImpliesAllergen('shrimp, peeled', 'fish')).toBe(false);
  });

  it('sees shellfish in shrimp, prawns, mussels and squid', () => {
    for (const ingredient of ['shrimp, peeled', 'prawns', 'mussels', 'squid rings', 'crab meat']) {
      expect(ingredientImpliesAllergen(ingredient, 'shellfish')).toBe(true);
    }
  });

  it('sees eggs in mayonnaise and aioli', () => {
    expect(ingredientImpliesAllergen('mayonnaise', 'eggs')).toBe(true);
    expect(ingredientImpliesAllergen('garlic aioli', 'eggs')).toBe(true);
    expect(ingredientImpliesAllergen('eggplant, cubes', 'eggs')).toBe(false);
  });

  it('sees sesame in tahini', () => {
    expect(ingredientImpliesAllergen('tahini', 'sesame')).toBe(true);
  });

  it('sees gluten in wheat flour, pasta, couscous, barley and soy sauce', () => {
    for (const ingredient of ['wheat flour', 'pasta', 'couscous', 'pearl barley', 'soy sauce']) {
      expect(ingredientImpliesAllergen(ingredient, 'gluten')).toBe(true);
    }
  });

  it('does not read gluten-free staples as gluten', () => {
    for (const ingredient of ['rice flour', 'almond flour', 'chickpea pasta', 'corn tortilla']) {
      expect(ingredientImpliesAllergen(ingredient, 'gluten')).toBe(false);
    }
  });
});

describe('the allergens added after the EU-14 / US-9 review', () => {
  it('splits crustaceans from molluscs and keeps shellfish as the union', () => {
    expect(canonicalAllergen('crustaceans')).toBe('crustaceans');
    expect(canonicalAllergen('molluscs')).toBe('molluscs');
    expect(canonicalAllergen('mollusks')).toBe('molluscs');
    expect(ingredientImpliesAllergen('king prawns', 'crustaceans')).toBe(true);
    expect(ingredientImpliesAllergen('mussels', 'crustaceans')).toBe(false);
    expect(ingredientImpliesAllergen('mussels', 'molluscs')).toBe(true);
    expect(ingredientImpliesAllergen('oyster sauce', 'molluscs')).toBe(true);
    expect(ingredientImpliesAllergen('oyster mushrooms', 'molluscs')).toBe(false);
    expect(ingredientImpliesAllergen('oyster mushrooms', 'shellfish')).toBe(false);
    expect(ingredientImpliesAllergen('squid rings', 'shellfish')).toBe(true);
  });

  it('sees celery and lupin, the EU allergens the picker used to miss', () => {
    expect(ingredientImpliesAllergen('celeriac, cubed', 'celery')).toBe(true);
    expect(ingredientImpliesAllergen('celery salt', 'celery')).toBe(true);
    expect(ingredientImpliesAllergen('lupin flour', 'lupin')).toBe(true);
  });

  it('sees grains and legumes under their derived names', () => {
    expect(ingredientImpliesAllergen('cornstarch', 'corn')).toBe(true);
    expect(ingredientImpliesAllergen('polenta', 'corn')).toBe(true);
    expect(ingredientImpliesAllergen('corn flour', 'corn')).toBe(true);
    expect(ingredientImpliesAllergen('peppercorns', 'corn')).toBe(false);
    expect(ingredientImpliesAllergen('soba noodles', 'buckwheat')).toBe(true);
    expect(ingredientImpliesAllergen('oat milk', 'oats')).toBe(true);
    expect(ingredientImpliesAllergen('goat cheese', 'oats')).toBe(false);
    expect(ingredientImpliesAllergen('rice flour', 'rice')).toBe(true);
    expect(ingredientImpliesAllergen('licorice', 'rice')).toBe(false);
    expect(ingredientImpliesAllergen('chickpeas, drained', 'legumes')).toBe(true);
    expect(ingredientImpliesAllergen('red lentils', 'legumes')).toBe(true);
    expect(ingredientImpliesAllergen('vanilla bean', 'legumes')).toBe(false);
    expect(ingredientImpliesAllergen('pumpkin seeds', 'seeds')).toBe(true);
    expect(ingredientImpliesAllergen('tahini', 'seeds')).toBe(true);
  });

  it('sees nightshades without reading sweet potato or black pepper as one', () => {
    for (const ingredient of ['tomatoes', 'potatoes', 'aubergine', 'red bell pepper', 'smoked paprika', 'chili flakes', 'goji berries']) {
      expect(ingredientImpliesAllergen(ingredient, 'nightshades')).toBe(true);
    }
    expect(ingredientImpliesAllergen('sweet potato', 'nightshades')).toBe(false);
    expect(ingredientImpliesAllergen('black pepper', 'nightshades')).toBe(false);
    expect(ingredientImpliesAllergen('passata', 'tomatoes')).toBe(true);
    expect(ingredientImpliesAllergen('garlic, minced', 'alliums')).toBe(true);
    expect(ingredientImpliesAllergen('spring onions', 'alliums')).toBe(true);
    expect(canonicalAllergen('garlic')).toBe('alliums');
    expect(ingredientImpliesAllergen('shiitake', 'mushrooms')).toBe(true);
    expect(ingredientImpliesAllergen('chocolate truffles', 'mushrooms')).toBe(false);
  });

  it('sees fruit groups and their namesakes correctly', () => {
    expect(ingredientImpliesAllergen('lemon juice', 'citrus')).toBe(true);
    expect(ingredientImpliesAllergen('lemongrass', 'citrus')).toBe(false);
    expect(ingredientImpliesAllergen('peaches', 'stoneFruit')).toBe(true);
    expect(ingredientImpliesAllergen('cherry tomatoes', 'stoneFruit')).toBe(false);
    expect(ingredientImpliesAllergen('pineapple chunks', 'apples')).toBe(false);
    expect(ingredientImpliesAllergen('apple cider vinegar', 'apples')).toBe(true);
    expect(ingredientImpliesAllergen('coconut milk', 'coconut')).toBe(true);
    expect(ingredientImpliesAllergen('guacamole', 'avocado')).toBe(true);
    expect(ingredientImpliesAllergen('plantain', 'bananas')).toBe(true);
    expect(ingredientImpliesAllergen('honeydew melon', 'honey')).toBe(false);
    expect(ingredientImpliesAllergen('honeydew melon', 'melon')).toBe(true);
  });

  it('sees the other foods people avoid', () => {
    expect(ingredientImpliesAllergen('cocoa powder', 'chocolate')).toBe(true);
    expect(ingredientImpliesAllergen('espresso', 'caffeine')).toBe(true);
    expect(ingredientImpliesAllergen('decaf coffee', 'caffeine')).toBe(false);
    expect(ingredientImpliesAllergen('sourdough bread', 'yeast')).toBe(true);
    expect(ingredientImpliesAllergen('gelatine sheets', 'gelatin')).toBe(true);
    expect(ingredientImpliesAllergen('red wine', 'alcohol')).toBe(true);
    expect(ingredientImpliesAllergen('red wine vinegar', 'alcohol')).toBe(false);
    expect(ingredientImpliesAllergen('red wine vinegar', 'sulfites')).toBe(true);
    expect(ingredientImpliesAllergen('mirin', 'alcohol')).toBe(true);
  });

  it('sees meat groups, including the pork hidden in bacon and gelatin', () => {
    expect(ingredientImpliesAllergen('smoked bacon', 'pork')).toBe(true);
    expect(ingredientImpliesAllergen('prosciutto', 'pork')).toBe(true);
    expect(ingredientImpliesAllergen('gelatin', 'pork')).toBe(true);
    expect(ingredientImpliesAllergen('graham crackers', 'pork')).toBe(false);
    expect(ingredientImpliesAllergen('ground beef', 'redMeat')).toBe(true);
    expect(ingredientImpliesAllergen('lamb shoulder', 'redMeat')).toBe(true);
    expect(ingredientImpliesAllergen('celery ribs', 'redMeat')).toBe(false);
    expect(ingredientImpliesAllergen('beefsteak tomato', 'redMeat')).toBe(false);
    expect(ingredientImpliesAllergen('chicken thighs', 'poultry')).toBe(true);
    expect(ingredientImpliesAllergen('chicken thighs', 'redMeat')).toBe(false);
    expect(canonicalAllergen('beef')).toBe('red meat');
    expect(canonicalAllergen('alpha-gal')).toBe('red meat');
  });

  it('reads lactose as dairy and histamine by its food list, not by olive oil', () => {
    expect(ingredientImpliesAllergen('parmesan', 'lactose')).toBe(true);
    expect(ingredientImpliesAllergen('sauerkraut', 'histamine')).toBe(true);
    expect(ingredientImpliesAllergen('aged cheddar', 'histamine')).toBe(true);
    expect(ingredientImpliesAllergen('olive oil', 'histamine')).toBe(false);
    expect(ingredientImpliesAllergen('fresh chicken breast', 'histamine')).toBe(false);
  });

  it('every Profile picker key resolves to an allergen the knowledge base knows', () => {
    const pickerKeys = [
      'peanuts', 'treeNuts', 'dairy', 'eggs', 'soy', 'wheat', 'gluten', 'fish', 'shellfish', 'crustaceans', 'molluscs',
      'sesame', 'mustard', 'sulfites', 'celery', 'lupin', 'corn', 'buckwheat', 'oats', 'rice', 'legumes', 'seeds',
      'nightshades', 'tomatoes', 'alliums', 'mushrooms', 'citrus', 'strawberries', 'kiwi', 'bananas', 'avocado', 'mango',
      'pineapple', 'stoneFruit', 'apples', 'melon', 'coconut', 'chocolate', 'caffeine', 'yeast', 'gelatin', 'honey',
      'alcohol', 'pork', 'redMeat', 'poultry', 'lactose', 'histamine',
    ];
    for (const key of pickerKeys) {
      const canonical = canonicalAllergen(key);
      expect(canonical).not.toBe('');
      // Its own name is always a match, so a picker key never silently filters nothing.
      expect(ingredientImpliesAllergen(canonical, key)).toBe(true);
    }
  });
});

describe('firstAllergenConflict — which ingredient, and which allergen', () => {
  const thaiBasilEggplant = [
    'eggplant, diced - 750 g (26.46 oz)',
    'chickpeas, drained',
    'bell pepper, sliced',
    'onion, sliced',
    'olive oil',
    'garlic, minced',
    'tamari',
    'rice vinegar',
    'lime juice',
    'fresh basil',
    'salt',
    'sesame oil',
  ];

  it('names the offending ingredient rather than just refusing', () => {
    expect(firstAllergenConflict(thaiBasilEggplant, ['soy'])).toEqual({
      allergen: 'soy',
      ingredient: 'tamari',
    });
  });

  it('clears a recipe that breaks none of the allergies', () => {
    expect(firstAllergenConflict(thaiBasilEggplant, ['dairy', 'eggs'])).toBeNull();
  });

  it('clears every recipe when the member has no allergies', () => {
    expect(firstAllergenConflict(['whole milk', 'cheddar cheese'], [])).toBeNull();
  });

  it('catches the cheese in a recipe that only names it specifically', () => {
    const italianBake = ['eggplant', 'tomatoes', 'fresh basil', 'mozzarella', 'olive oil'];
    expect(firstAllergenConflict(italianBake, ['dairy'])).toEqual({
      allergen: 'dairy',
      ingredient: 'mozzarella',
    });
  });

  it('does not withhold the very recipes an allergic member needs', () => {
    // A recipe that advertises the absence of the allergen is not a source of
    // it. Blocking these would deny a member exactly the recipes written for
    // them.
    expect(firstAllergenConflict(['dairy-free cheese', 'tomatoes'], ['dairy'])).toBeNull();
    expect(firstAllergenConflict(['gluten-free flour', 'water'], ['gluten'])).toBeNull();
  });

  it('ignores empty ingredient names instead of matching on them', () => {
    expect(firstAllergenConflict(['', '  '], ['dairy'])).toBeNull();
  });
});

describe('recipeIngredientNames — which side of the recipe gets tested', () => {
  it('prefers the base English names over the translated display names', () => {
    const recipe = {
      base_ingredients: [{ name: 'Mozzarella' }, { name: 'Eggplant' }],
      ingredients: [{ name: 'Моцарела' }, { name: 'Баклажан' }],
    };
    expect(recipeIngredientNames(recipe)).toEqual(['mozzarella', 'eggplant']);
  });

  it('falls back to ingredients when there are no base names', () => {
    expect(recipeIngredientNames({ ingredients: [{ name: 'Whole Milk' }] })).toEqual([
      'whole milk',
    ]);
  });

  it('reads string ingredients and the other name fields the base uses', () => {
    expect(
      recipeIngredientNames({ ingredients: ['Butter', { item: 'Cream' }, { ingredient: 'Skyr' }] })
    ).toEqual(['butter', 'cream', 'skyr']);
  });

  it('is empty rather than throwing on a malformed recipe', () => {
    expect(recipeIngredientNames({})).toEqual([]);
    expect(recipeIngredientNames({ ingredients: null as any })).toEqual([]);
  });
});

describe('the whole point: a dairy-allergic member and the recipe base', () => {
  it('withholds a cheese recipe and keeps a safe one, from the same search', () => {
    const allergens = profileAllergens(['dairy']);
    const candidates = [
      { title: 'Italian Eggplant Bake', base_ingredients: [{ name: 'Eggplant' }, { name: 'Mozzarella' }] },
      { title: 'Turkish Eggplant Stew', base_ingredients: [{ name: 'Eggplant' }, { name: 'Chickpeas' }] },
    ];

    const safe = candidates.filter(
      (r) => firstAllergenConflict(recipeIngredientNames(r), allergens) === null
    );

    expect(safe.map((r) => r.title)).toEqual(['Turkish Eggplant Stew']);
  });
});
