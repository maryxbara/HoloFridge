/**
 * storage/classify.ts — the one set of storage rules every add flow uses.
 */

import { classifyStorage, longTermSectionFor, type StorageInput } from '../../src/storage/classify';

const place = (input: StorageInput) => classifyStorage(input);

describe('packaging instructions and temperature', () => {
  it.each([
    ['Keep refrigerated at 2-6 °C', 'fridge'],
    ['Зберігати при температурі від +2 °С до +6 °С', 'fridge'],
    ['Laikyti šaldytuve', 'fridge'],
    ['Store frozen at -18°C. Do not refreeze once thawed.', 'freezer'],
    ['Зберігати при температурі не вище -18 °С', 'freezer'],
    ['Store in a cool, dry place', 'pantry'],
    ['Зберігати при температурі від 0 до +25 °С', 'pantry'],
    ['Przechowywać w suchym i chłodnym miejscu', 'pantry'],
  ])('%s -> %s', (instructions, location) => {
    const d = place({ name: 'Product', category: 'other', instructions });
    expect(d).toMatchObject({ location, reason: 'instructions', source: 'auto' });
  });

  it('reads a temperature given on its own', () => {
    expect(place({ name: 'Product', temperatureC: -20 }).location).toBe('freezer');
    expect(place({ name: 'Product', temperatureC: 4 }).location).toBe('fridge');
  });

  it('a range ending above zero is not read as a freezer temperature', () => {
    expect(place({ name: 'Canned peas', instructions: 'Store at 2-25°C' }).location).toBe('pantry');
  });

  it('"refrigerate after opening" only applies once opened', () => {
    const instructions = 'Store in a cool dry place. Once opened, keep refrigerated and use within 3 days.';
    expect(place({ name: 'Passata', category: 'canned_goods_jars', instructions }).location).toBe('pantry');
    expect(place({ name: 'Passata', category: 'canned_goods_jars', instructions, isOpen: true })).toMatchObject({
      location: 'fridge',
      reason: 'instructions',
    });
  });

  it('an opened perishable is not sent back to the pantry by closed-pack text', () => {
    const d = place({ name: 'Ketchup', category: 'oils_vinegar_sauces', instructions: 'Store in a cool, dry place', isOpen: true });
    expect(d).toMatchObject({ location: 'fridge', reason: 'opened' });
  });
});

describe('frozen products', () => {
  it.each(['Frozen peas', 'Заморожена броколі', 'Свіжоморожені ягоди', 'Морозиво пломбір', 'Šaldyti kalakutienos kepsneliai', 'Tiefkühlpizza', 'Mrożone truskawki', 'Vanilla ice cream', 'Helado de chocolate', 'Surgelati misti'])(
    '%s -> freezer',
    (name) => {
      expect(place({ name, productLocation: 'fridge' })).toMatchObject({ location: 'freezer', reason: 'frozen' });
    },
  );

  it.each(['Freeze-dried strawberries', 'Сублімовані ягоди', 'Thawed shrimp', 'Розморожені креветки', 'Ice tea lemon', 'Marrons glacés', 'Rice'])(
    '%s is not frozen',
    (name) => {
      expect(place({ name, productLocation: 'pantry' }).location).not.toBe('freezer');
    },
  );
});

describe('opened products', () => {
  it.each([
    ['Strawberry jam', 'canned_goods_jars'],
    ['Canned chickpeas', 'legumes_beans'],
    ['UHT milk', 'dairy_eggs'],
    ['Orange juice', 'drinks'],
    ['Mayonnaise', 'oils_vinegar_sauces'],
    ['Квашена капуста', 'vegetables_fruits'],
  ])('opened %s -> fridge', (name, category) => {
    expect(place({ name, category, isOpen: true })).toMatchObject({ location: 'fridge', reason: 'opened' });
  });

  it.each([
    ['Honey', 'canned_goods_jars'],
    ['Olive oil', 'oils_vinegar_sauces'],
    ['Soy sauce', 'oils_vinegar_sauces'],
    ['Pasta', 'grains_pasta'],
    ['Wine vinegar', 'oils_vinegar_sauces'],
  ])('opened %s stays out of the fridge', (name, category) => {
    expect(place({ name, category, isOpen: true, productLocation: 'pantry' }).location).toBe('pantry');
  });
});

describe('Long-Term', () => {
  it.each([
    ['Strawberry jam', 'preserves', 'preserve'],
    ['Варення вишневе', 'preserves', 'preserve'],
    ['Мариновані огірки', 'preserves', 'preserve'],
    ['Agurkai marinuoti', 'preserves', 'preserve'],
    ['Sauerkraut', 'ferments', 'ferment'],
    ['Квашена капуста', 'ferments', 'ferment'],
    ['Emergency water', 'emergency', 'long_term_words'],
  ])('unopened %s -> longTerm/%s', (name, section, reason) => {
    expect(place({ name })).toMatchObject({ location: 'longTerm', longTermSection: section, reason });
  });

  it('chilled ferments stay in the fridge', () => {
    expect(place({ name: 'Kimchi', category: 'vegetables_fruits', productLocation: 'fridge' }).location).toBe('fridge');
    expect(place({ name: 'Kefir', category: 'dairy_eggs', productLocation: 'fridge' }).location).toBe('fridge');
  });

  it('bulk dry staples and canned stock go to Long-Term', () => {
    expect(place({ name: 'Rice', category: 'grains_pasta', quantity: 10, unit: 'kg' })).toMatchObject({
      location: 'longTerm',
      reason: 'bulk',
      longTermSection: 'bulk_storage',
    });
    expect(place({ name: 'Борошно', quantity: 5000, unit: 'g' }).location).toBe('longTerm');
    expect(place({ name: 'Canned tuna', category: 'canned_goods_jars', quantity: 24, unit: 'cans' })).toMatchObject({
      location: 'longTerm',
      reason: 'bulk',
    });
  });

  it('ordinary amounts stay in the pantry', () => {
    expect(place({ name: 'Rice', category: 'grains_pasta', quantity: 1, unit: 'kg', productLocation: 'pantry' }).location).toBe('pantry');
    expect(place({ name: 'Canned tuna', category: 'canned_goods_jars', quantity: 3, unit: 'pcs' })).toMatchObject({
      location: 'pantry',
      reason: 'shelf_stable',
    });
  });

  it('words that only look like preserves are not', () => {
    expect(place({ name: 'Jamón serrano', category: 'meat_fish_protein', productLocation: 'fridge' }).location).toBe('fridge');
    expect(place({ name: 'Gemüse Mix', category: 'vegetables_fruits', productLocation: 'fridge' }).location).toBe('fridge');
  });
});

describe('shelf-stable states', () => {
  it.each(['Canned tomatoes', 'Консервована кукурудза', 'Dried apricots', 'Сушені гриби', 'UHT milk', 'Ультрапастеризоване молоко'])(
    'unopened %s -> pantry',
    (name) => {
      expect(place({ name, productLocation: 'fridge' })).toMatchObject({ location: 'pantry', reason: 'shelf_stable' });
    },
  );
});

describe('room-temperature produce', () => {
  it.each(['Potatoes', 'Red onion', 'Garlic', 'Bananas', 'Картопля', 'Цибуля'])(
    'sealed %s -> pantry, even when the product default says fridge',
    (name) => {
      expect(place({ name, category: 'vegetables_fruits', productLocation: 'fridge' }).location).toBe('pantry');
    },
  );

  it('other produce keeps the fridge', () => {
    expect(place({ name: 'Tomatoes', category: 'vegetables_fruits', productLocation: 'fridge' }).location).toBe('fridge');
    expect(place({ name: 'Spinach', category: 'vegetables_fruits' }).location).toBe('fridge');
  });

  it('frozen produce is still frozen', () => {
    expect(place({ name: 'Frozen potato wedges', category: 'vegetables_fruits', productLocation: 'fridge' }).location).toBe('freezer');
  });

  it('a user who keeps onions in the fridge keeps them there', () => {
    expect(place({ name: 'Onion', category: 'vegetables_fruits', userLocation: 'fridge' })).toMatchObject({
      location: 'fridge',
      suggestedLocation: null,
    });
  });
});

describe('room-temperature sweets', () => {
  it.each(['Nutella', 'Milk chocolate', 'Potato chips', 'Cookies', 'Шоколад'])(
    '%s -> pantry, even when the product default says fridge',
    (name) => {
      expect(place({ name, category: 'sweets_snacks', productLocation: 'fridge' }).location).toBe('pantry');
    },
  );

  it('an opened pack of biscuits stays in the pantry', () => {
    expect(place({ name: 'Biscuits', category: 'sweets_snacks', productLocation: 'fridge', isOpen: true }).location).toBe('pantry');
  });

  it('chilled sweets keep the fridge, ice cream the freezer', () => {
    expect(place({ name: 'Tiramisu', category: 'sweets_snacks', productLocation: 'fridge' }).location).toBe('fridge');
    expect(place({ name: 'Vanilla ice cream', category: 'sweets_snacks', productLocation: 'fridge' }).location).toBe('freezer');
  });

  it('a user who keeps chocolate in the fridge keeps it there', () => {
    expect(place({ name: 'Dark chocolate', category: 'sweets_snacks', userLocation: 'fridge' }).location).toBe('fridge');
  });
});

describe('defaults', () => {
  it('uses the product default when no state rule applies', () => {
    expect(place({ name: 'Milk', category: 'dairy_eggs', productLocation: 'fridge' })).toMatchObject({
      location: 'fridge',
      reason: 'product_default',
    });
  });

  it('falls back to the category, with room-temperature produce in the pantry', () => {
    expect(place({ name: 'Chicken breast', category: 'meat_fish_protein' }).location).toBe('fridge');
    expect(place({ name: 'Buckwheat', category: 'grains_pasta' }).location).toBe('pantry');
    expect(place({ name: 'Potatoes', category: 'vegetables_fruits' }).location).toBe('pantry');
    expect(place({ name: 'Цибуля', category: 'vegetables_fruits' }).location).toBe('pantry');
    expect(place({ name: 'Spinach', category: 'vegetables_fruits' }).location).toBe('fridge');
  });

  it.each([
    ['Olive oil', 'fats_oils', 'pantry'],
    ['Coconut oil', 'fats_oils', 'pantry'],
    ['Almond butter', 'fats_oils', 'pantry'],
    ['Butter', 'fats_oils', 'fridge'],
    ['Вершкове масло', 'fats_oils', 'fridge'],
    ['Margarine', 'fats_oils', 'fridge'],
    ['Cookies', 'sweets_snacks', 'pantry'],
    ['Candies', 'sweets_snacks', 'pantry'],
    ['Cheesecake', 'sweets_snacks', 'fridge'],
    ['Pancake', 'sweets_snacks', 'fridge'],
    ['Торт Наполеон', 'sweets_snacks', 'fridge'],
    ['Bread', 'grains_bakery', 'pantry'],
  ])('category default for %s (%s) -> %s', (name, category, location) => {
    expect(place({ name, category }).location).toBe(location);
  });

  it('an unknown product defaults to the fridge', () => {
    expect(place({ name: 'Something' })).toMatchObject({ location: 'fridge', reason: 'category_default' });
  });
});

describe('a location the user chose', () => {
  it('is never changed', () => {
    const d = place({ name: 'Frozen peas', userLocation: 'pantry' });
    expect(d.location).toBe('pantry');
    expect(d.source).toBe('user');
    expect(d.reason).toBe('user_choice');
  });

  it.each([
    [{ name: 'Frozen peas', userLocation: 'pantry' as const }, 'freezer'],
    [{ name: 'Chicken breast', category: 'meat_fish_protein', userLocation: 'pantry' as const }, 'fridge'],
    [{ name: 'Strawberry jam', isOpen: true, userLocation: 'longTerm' as const }, 'fridge'],
    [{ name: 'Yogurt', category: 'dairy_eggs', instructions: 'Keep refrigerated', userLocation: 'pantry' as const }, 'fridge'],
  ])('suggests a safer place when it is unsafe: %o', (input, suggestion) => {
    expect(place(input).suggestedLocation).toBe(suggestion);
  });

  it.each([
    { name: 'Canned tomatoes', category: 'canned_goods_jars', userLocation: 'fridge' as const },
    { name: 'Strawberry jam', userLocation: 'pantry' as const },
    { name: 'Rice', category: 'grains_pasta', userLocation: 'longTerm' as const },
    { name: 'Apples', category: 'vegetables_fruits', productLocation: 'fridge' as const, userLocation: 'pantry' as const },
    { name: 'Eggs', category: 'dairy_eggs', productLocation: 'fridge' as const, userLocation: 'pantry' as const },
    { name: 'Butter', category: 'dairy_eggs', productLocation: 'fridge' as const, userLocation: 'pantry' as const },
    { name: 'Frozen peas', userLocation: 'fridge' as const },
  ])('does not nag about a safe choice: %o', (input) => {
    expect(place(input).suggestedLocation).toBeNull();
  });

  it('names the Long-Term shelf for a user choice too', () => {
    expect(place({ name: 'Варення', userLocation: 'longTerm' }).longTermSection).toBe('preserves');
    expect(place({ name: 'Buckwheat', userLocation: 'longTerm' }).longTermSection).toBe('bulk_storage');
  });
});

describe('longTermSectionFor', () => {
  it.each([
    ['Emergency ration', null, 'emergency'],
    ['Sauerkraut', 'vegetables_fruits', 'ferments'],
    ['Peach compote', null, 'preserves'],
    ['Canned beans', 'legumes_beans', 'preserves'],
    ['Oats', 'grains_pasta', 'bulk_storage'],
  ])('%s (category %s) -> %s', (name, category, section) => {
    expect(longTermSectionFor(name, category)).toBe(section);
  });
});
