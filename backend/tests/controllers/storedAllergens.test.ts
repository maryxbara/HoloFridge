import { storedAllergens } from '../../src/controllers/recipeLibraryController';

describe('storedAllergens', () => {
  it('maps stored keys to the labels the detail endpoint already serves', () => {
    expect(storedAllergens(['dairy', 'tree_nuts', 'eggs'])).toEqual(['Dairy', 'Tree Nuts', 'Eggs']);
  });

  it('keeps an unknown key instead of dropping it', () => {
    expect(storedAllergens(['lupin'])).toEqual(['Lupin']);
  });

  it('de-duplicates and ignores blanks', () => {
    expect(storedAllergens(['Dairy', 'dairy', ' ', null])).toEqual(['Dairy']);
  });

  it('returns null when nothing is stored, so the keyword guess runs', () => {
    expect(storedAllergens(null)).toBeNull();
    expect(storedAllergens(undefined)).toBeNull();
    expect(storedAllergens([])).toBeNull();
  });

  it('serves an empty list as "none" for a reviewed recipe', () => {
    expect(storedAllergens([], true)).toEqual([]);
    expect(storedAllergens(null, true)).toBeNull();
  });
});
