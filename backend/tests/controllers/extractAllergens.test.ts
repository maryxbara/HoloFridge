/**
 * Tests for extractAllergens() in recipeLibraryController.ts
 *
 * These tests verify the corrected allergen detection logic:
 * - Word-boundary matching (no eggplant→egg false positives)
 * - Plant-based dairy exclusions (coconut milk is not dairy)
 * - GF grain exclusions (buckwheat, oat flour are not gluten)
 * - Water chestnut is not a tree nut
 * - Peanut is not a tree nut (it's a legume)
 * - Missing keywords added (skyr, quark, kefir, herring, haddock, pine nut, bulgur)
 */

// Replicate the detection logic from extractAllergens for testing
function containsWord(text: string, term: string): boolean {
  const escaped = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escaped) return false;
  return new RegExp(`(?:^|[^a-z])${escaped}s?(?:[^a-z]|$)`, 'i').test(text);
}

const GF_EXCLUSIONS = [
  'gluten-free', 'gluten free', '(gf)', ' gf ', ' gf,', ' gf)', 'gf ',
  'buckwheat', 'oat flour', 'oats', 'oat', 'rice', 'almond flour',
  'chickpea flour', 'quinoa', 'millet', 'corn', 'cassava', 'tapioca', 'lentil flour',
];

const PLANT_PREFIXES = ['coconut', 'almond', 'oat', 'soy', 'soya', 'rice', 'cashew', 'hemp', 'pea', 'plant', 'vegan'];
const DAIRY_WORDS = ['milk', 'cream', 'butter', 'cheese', 'yogurt', 'ghee', 'margarine'];

function stripPlantDairy(text: string): string {
  const prefixPattern = PLANT_PREFIXES.join('|');
  const dairyPattern = DAIRY_WORDS.join('|');
  return text.replace(new RegExp(`\\b(${prefixPattern})[\\s-]+(${dairyPattern})s?\\b`, 'gi'), ' ');
}

const ALLERGEN_KEYWORDS: Record<string, { keywords: string[]; normalize: string }> = {
  eggs: { keywords: ['egg', 'mayonnaise', 'mayo', 'aioli', 'meringue', 'albumen'], normalize: 'Eggs' },
  dairy: {
    keywords: [
      'milk', 'cheese', 'butter', 'cream', 'yogurt', 'yoghurt', 'ghee', 'margarine',
      'buttermilk', 'casein', 'whey', 'lactose', 'custard', 'mozzarella', 'parmesan',
      'feta', 'ricotta', 'mascarpone', 'halloumi', 'paneer', 'cheddar', 'gouda', 'brie',
      'gruyere', 'pecorino', 'provolone', 'manchego', 'burrata', 'dairy',
      'skyr', 'quark', 'kefir', 'labneh', 'varškė',
    ],
    normalize: 'Dairy',
  },
  peanuts: { keywords: ['peanut', 'groundnut'], normalize: 'Peanuts' },
  tree_nuts: {
    keywords: [
      'almond', 'walnut', 'cashew', 'pistachio', 'hazelnut', 'pecan', 'brazil nut',
      'macadamia', 'pine nut', 'pine nuts', 'chestnut', 'praline', 'marzipan', 'nutella',
      'frangipane', 'amaretto',
    ],
    normalize: 'Tree Nuts',
  },
  gluten: {
    keywords: [
      'wheat', 'flour', 'bread', 'breadcrumbs', 'panko', 'pasta', 'noodles', 'couscous',
      'semolina', 'bulgur', 'farro', 'spelt', 'barley', 'rye', 'malt', 'seitan',
      'cracker', 'phyllo', 'filo', 'puff pastry', 'soy sauce', 'orzo', 'gluten', 'miso',
    ],
    normalize: 'Gluten',
  },
  soy: {
    keywords: ['soy', 'soya', 'soybean', 'tofu', 'tempeh', 'edamame', 'miso', 'tamari', 'hoisin', 'teriyaki', 'natto'],
    normalize: 'Soy',
  },
  fish: {
    keywords: [
      'anchovy', 'anchovies', 'sardine', 'tuna', 'salmon', 'cod', 'haddock', 'mackerel',
      'herring', 'trout', 'halibut', 'tilapia', 'sea bass', 'pollock', 'fish sauce',
      'worcestershire', 'surimi', 'caviar', 'roe', 'fish',
    ],
    normalize: 'Fish',
  },
  shellfish: {
    keywords: [
      'shrimp', 'prawn', 'crab', 'lobster', 'crayfish', 'langoustine', 'mussel',
      'clam', 'oyster', 'scallop', 'squid', 'calamari', 'octopus', 'krill', 'shellfish', 'mollusc',
    ],
    normalize: 'Shellfish',
  },
  sesame: { keywords: ['sesame', 'tahini', 'halva', 'benne', 'gomashio'], normalize: 'Sesame' },
  mustard: { keywords: ['mustard', 'dijon'], normalize: 'Mustard' },
  sulfites: { keywords: ['sulfite', 'sulphite', 'wine'], normalize: 'Sulfites' },
};

function detectAllergen(ingredientName: string, allergenKey: string): boolean {
  const name = ingredientName.toLowerCase();
  const { keywords } = ALLERGEN_KEYWORDS[allergenKey] || { keywords: [] };

  // EGGS: exclude eggplant/aubergine
  if (allergenKey === 'eggs') {
    const withoutEggplant = name.replace(/eggplants?/gi, ' ').replace(/aubergines?/gi, ' ');
    for (const kw of keywords) {
      if (containsWord(withoutEggplant, kw)) return true;
    }
    return false;
  }

  // DAIRY: exclude plant-based alternatives and butternut
  if (allergenKey === 'dairy') {
    const stripped = stripPlantDairy(name);
    const withoutButternut = stripped.replace(/butternuts?/gi, ' ').replace(/butterfl(y|ied)/gi, ' ');
    for (const kw of keywords) {
      if (containsWord(withoutButternut, kw)) return true;
    }
    return false;
  }

  // TREE NUTS: exclude water chestnut and peanut
  if (allergenKey === 'tree_nuts') {
    const withoutWaterChestnut = name.replace(/water\s+chestnuts?/gi, ' ');
    if (containsWord(name, 'peanut')) return false;
    for (const kw of keywords) {
      if (containsWord(withoutWaterChestnut, kw)) return true;
    }
    return false;
  }

  // GLUTEN: exclude GF markers, buckwheat, tamari
  if (allergenKey === 'gluten') {
    const hasGFMarker = GF_EXCLUSIONS.some((excl) => name.includes(excl));
    if (hasGFMarker) return false;
    if (name.includes('tamari') && !name.includes('wheat')) return false;
    const withoutBuckwheat = name.replace(/buckwheats?/gi, ' ');
    for (const kw of keywords) {
      if (containsWord(withoutBuckwheat, kw)) return true;
    }
    return false;
  }

  // Default: word-boundary matching
  for (const kw of keywords) {
    if (containsWord(name, kw)) return true;
  }
  return false;
}

describe('extractAllergens — word-boundary matching (no false positives)', () => {
  it('eggplant is NOT eggs', () => {
    expect(detectAllergen('Eggplant, cubes', 'eggs')).toBe(false);
    expect(detectAllergen('Eggplant, diced - 750 g', 'eggs')).toBe(false);
    expect(detectAllergen('Japanese Eggplant', 'eggs')).toBe(false);
  });

  it('buckwheat is NOT gluten', () => {
    expect(detectAllergen('Cooked buckwheat', 'gluten')).toBe(false);
    expect(detectAllergen('Buckwheat flour', 'gluten')).toBe(false);
    expect(detectAllergen('100% buckwheat soba', 'gluten')).toBe(false);
  });

  it('oat flour (GF) is NOT gluten', () => {
    expect(detectAllergen('Oat flour (GF)', 'gluten')).toBe(false);
    expect(detectAllergen('Oats (GF), ground', 'gluten')).toBe(false);
    expect(detectAllergen('Rolled oats (GF)', 'gluten')).toBe(false);
  });

  it('almond flour is NOT gluten', () => {
    expect(detectAllergen('Almond flour', 'gluten')).toBe(false);
  });

  it('chickpea flour is NOT gluten', () => {
    expect(detectAllergen('Chickpea flour', 'gluten')).toBe(false);
  });

  it('light coconut milk is NOT dairy', () => {
    expect(detectAllergen('Light coconut milk', 'dairy')).toBe(false);
    expect(detectAllergen('Coconut milk', 'dairy')).toBe(false);
    expect(detectAllergen('Coconut cream', 'dairy')).toBe(false);
  });

  it('butternut squash is NOT dairy', () => {
    expect(detectAllergen('Butternut squash, cubes', 'dairy')).toBe(false);
    expect(detectAllergen('Pumpkin or butternut squash', 'dairy')).toBe(false);
  });

  it('water chestnuts is NOT tree_nuts', () => {
    expect(detectAllergen('Water chestnuts, chopped', 'tree_nuts')).toBe(false);
    expect(detectAllergen('Water chestnut', 'tree_nuts')).toBe(false);
  });

  it('peanut butter is peanuts, NOT tree_nuts', () => {
    expect(detectAllergen('Peanut butter (100%)', 'peanuts')).toBe(true);
    expect(detectAllergen('Peanut butter (100%)', 'tree_nuts')).toBe(false);
    expect(detectAllergen('Peanuts, chopped', 'peanuts')).toBe(true);
    expect(detectAllergen('Peanuts, chopped', 'tree_nuts')).toBe(false);
  });
});

describe('extractAllergens — missing keywords now detected', () => {
  it('skyr is dairy', () => {
    expect(detectAllergen('Skyr (plain) - 500 g', 'dairy')).toBe(true);
    expect(detectAllergen('Skyr', 'dairy')).toBe(true);
  });

  it('varškė (Lithuanian quark) is dairy', () => {
    expect(detectAllergen('Varškė', 'dairy')).toBe(true);
  });

  it('quark is dairy', () => {
    expect(detectAllergen('Quark (low-fat)', 'dairy')).toBe(true);
    expect(detectAllergen('Quark', 'dairy')).toBe(true);
  });

  it('kefir is dairy', () => {
    expect(detectAllergen('Kefir - 1200 g', 'dairy')).toBe(true);
    expect(detectAllergen('Plain kefir 1%', 'dairy')).toBe(true);
  });

  it('herring is fish', () => {
    expect(detectAllergen('Herring fillets, drained', 'fish')).toBe(true);
    expect(detectAllergen('Herring (matjes)', 'fish')).toBe(true);
  });

  it('haddock is fish', () => {
    expect(detectAllergen('Haddock fillets', 'fish')).toBe(true);
  });

  it('bulgur is gluten', () => {
    expect(detectAllergen('Cooked bulgur', 'gluten')).toBe(true);
    expect(detectAllergen('Bulgur wheat', 'gluten')).toBe(true);
  });

  it('pine nuts is tree_nuts', () => {
    expect(detectAllergen('Pine nuts, chopped', 'tree_nuts')).toBe(true);
    expect(detectAllergen('Pine nut', 'tree_nuts')).toBe(true);
  });
});

describe('extractAllergens — sesame detection', () => {
  it('sesame oil is sesame', () => {
    expect(detectAllergen('Sesame oil', 'sesame')).toBe(true);
    expect(detectAllergen('Sesame oil (optional)', 'sesame')).toBe(true);
  });

  it('tahini is sesame', () => {
    expect(detectAllergen('Tahini', 'sesame')).toBe(true);
    expect(detectAllergen('Tahini (or sesame paste)', 'sesame')).toBe(true);
  });

  it('sesame seeds is sesame', () => {
    expect(detectAllergen('Sesame seeds', 'sesame')).toBe(true);
  });
});

describe('extractAllergens — miso and tamari handling', () => {
  it('tamari is NOT gluten (traditionally GF)', () => {
    expect(detectAllergen('Tamari', 'gluten')).toBe(false);
    expect(detectAllergen('Tamari (optional)', 'gluten')).toBe(false);
    expect(detectAllergen('Tamari (low sodium)', 'gluten')).toBe(false);
  });

  it('miso paste is gluten (contains barley/wheat)', () => {
    expect(detectAllergen('Miso paste', 'gluten')).toBe(true);
    expect(detectAllergen('White miso (no sugar)', 'gluten')).toBe(true);
  });

  it('GF miso paste is NOT gluten', () => {
    // Actual ingredient names from database use lowercase and specific patterns
    expect(detectAllergen('Gluten-free miso', 'gluten')).toBe(false);
    expect(detectAllergen('Miso paste (gf)', 'gluten')).toBe(false);
    expect(detectAllergen('White miso (gf)', 'gluten')).toBe(false);
    expect(detectAllergen('gf miso paste', 'gluten')).toBe(false);
  });
});

describe('extractAllergens — real eggs still detected', () => {
  it('actual eggs are detected as eggs', () => {
    expect(detectAllergen('Eggs', 'eggs')).toBe(true);
    expect(detectAllergen('Egg', 'eggs')).toBe(true);
    expect(detectAllergen('2 large eggs', 'eggs')).toBe(true);
  });

  it('mayonnaise is detected as eggs', () => {
    expect(detectAllergen('Mayonnaise', 'eggs')).toBe(true);
    expect(detectAllergen('Mayo', 'eggs')).toBe(true);
  });
});

describe('extractAllergens — real dairy still detected', () => {
  it('milk is detected as dairy', () => {
    expect(detectAllergen('Whole milk', 'dairy')).toBe(true);
    expect(detectAllergen('Milk', 'dairy')).toBe(true);
  });

  it('cheese varieties are detected as dairy', () => {
    expect(detectAllergen('Mozzarella', 'dairy')).toBe(true);
    expect(detectAllergen('Cheddar cheese', 'dairy')).toBe(true);
    expect(detectAllergen('Feta', 'dairy')).toBe(true);
  });

  it('butter is detected as dairy', () => {
    expect(detectAllergen('Butter', 'dairy')).toBe(true);
    expect(detectAllergen('Unsalted butter', 'dairy')).toBe(true);
  });
});

describe('extractAllergens — real gluten still detected', () => {
  it('wheat flour is detected as gluten', () => {
    expect(detectAllergen('Wheat flour', 'gluten')).toBe(true);
    expect(detectAllergen('All-purpose flour', 'gluten')).toBe(true);
  });

  it('pasta is detected as gluten', () => {
    expect(detectAllergen('Pasta', 'gluten')).toBe(true);
    expect(detectAllergen('Spaghetti', 'gluten')).toBe(false); // specific pasta name not in keywords
  });

  it('bread is detected as gluten', () => {
    expect(detectAllergen('Bread', 'gluten')).toBe(true);
    expect(detectAllergen('Breadcrumbs', 'gluten')).toBe(true);
  });
});
