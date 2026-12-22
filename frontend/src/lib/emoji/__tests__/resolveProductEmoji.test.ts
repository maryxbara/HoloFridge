/**
 * Emoji single-source-of-truth tests.
 *
 * Guards the "Add manually → Home page" emoji consistency:
 *   1. For EVERY product in the catalog, the icon shown in the add flow is
 *      identical to the icon the Home page renders from the stored value.
 *   2. "burrata" resolves to the dedicated fresh-cheese asset, never the
 *      generic cheese emoji (🧀 → emoji_0156).
 *   3. Regression guard reproducing the original bug (add flow resolved by
 *      name → specific asset, Home resolved stored unicode → generic) and
 *      proving the fix removes the divergence.
 */

import { PRODUCT_SUGGESTIONS } from '@/data/manualAddSuggestions';
import { INVENTORY_CATEGORIES } from '@/config/constants';
import { EMOJI_ASSETS } from '@/lib/emoji/emojiAssets';
import { resolveHoloId } from '@/lib/emoji/holoEmojiMap';
import { GENERIC_PRODUCT_EMOJI, resolveProductEmoji, resolveProductEmojiForNames } from '@/lib/emoji/resolveProductEmoji';

const GENERIC_CHEESE_ASSET = 'emoji_0156';
const BURRATA_ASSET = 'emoji_0072';
const SPICE_SHAKER_ASSET = 'emoji_0205';
const BELL_PEPPER_ASSET = 'emoji_0190';

/** Mirrors what <HoloEmoji emoji={value} name={name} /> actually paints. */
function shownAsset(value: string, name?: string): string {
  return resolveHoloId(value, name) ?? value;
}

describe('resolveProductEmoji — single source of truth', () => {
  it('add-flow emoji === Home-page emoji for every catalog product', () => {
    const mismatches: string[] = [];

    for (const product of PRODUCT_SUGGESTIONS) {
      // What the add/select/review flow persists (and shows).
      const stored = resolveProductEmoji(
        product.defaultName,
        product.defaultCategory,
        product.emoji,
      );

      // Home reads the stored value and renders it with the product name
      // intentionally omitted (it trusts the stored icon).
      const homeShown = shownAsset(stored, undefined);

      // The add flow renders through the same resolver (name available).
      const addShown = shownAsset(
        resolveProductEmoji(product.defaultName, product.defaultCategory, product.emoji),
        product.defaultName,
      );

      expect(stored).toBeTruthy();
      if (homeShown !== addShown) {
        mismatches.push(`${product.defaultName}: home=${homeShown} add=${addShown}`);
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('every resolved emoji is a real Holo asset id or a Unicode glyph', () => {
    for (const product of PRODUCT_SUGGESTIONS) {
      const resolved = resolveProductEmoji(
        product.defaultName,
        product.defaultCategory,
        product.emoji,
      );
      const isHoloAsset = !!EMOJI_ASSETS[resolved];
      const isUnicode = !resolved.startsWith('emoji_');
      expect(isHoloAsset || isUnicode).toBe(true);
    }
  });

  it('"burrata" resolves to the burrata asset, not the generic cheese emoji', () => {
    const resolved = resolveProductEmoji('Burrata', INVENTORY_CATEGORIES.DAIRY_EGGS, '🧀');
    expect(resolved).toBe(BURRATA_ASSET);
    expect(resolved).not.toBe(GENERIC_CHEESE_ASSET);
    expect(resolved).not.toBe('🧀');

    // Case-insensitive, trimmed, and multi-language (ru/ua) all agree.
    expect(resolveProductEmoji('  burrata  ', INVENTORY_CATEGORIES.DAIRY_EGGS)).toBe(BURRATA_ASSET);
    expect(resolveProductEmoji('BURRATA', INVENTORY_CATEGORIES.DAIRY_EGGS)).toBe(BURRATA_ASSET);
    expect(resolveProductEmoji('Буррата', INVENTORY_CATEGORIES.DAIRY_EGGS)).toBe(BURRATA_ASSET);
  });

  /**
   * "Чорний перець" ends in the word for pepper, so it used to be painted with
   * the whole red bell pepper — a vegetable standing in for a jar of seasoning.
   */
  it('ground pepper shows the spice shaker, not a bell pepper', () => {
    for (const name of [
      'Black Pepper',
      'Чорний перець',
      'Чёрный перец',
      'Schwarzer Pfeffer',
      'Pimienta negra',
      'Poivre noir',
    ]) {
      expect(resolveProductEmoji(name, INVENTORY_CATEGORIES.SPICES_SEASONINGS)).toBe(SPICE_SHAKER_ASSET);
    }

    for (const name of ['Bell Peppers', 'Болгарські перці', 'Болгарський перець']) {
      expect(resolveProductEmoji(name, INVENTORY_CATEGORIES.VEGETABLES_FRUITS)).toBe(BELL_PEPPER_ASSET);
    }
  });

  /**
   * A recipe writes a product the way a cook says it ("Яєчні білки", "Flocons
   * d’avoine"), while the catalog stores one canonical name per language
   * ("Білок", "Avoine"). Those names reached no key at all, so four products the
   * app owns an asset for were painted with the generic box on the shopping
   * list. The icon has to survive being stored, too: the list reads it back with
   * the name omitted, so resolving it correctly only while the name is at hand
   * is not enough.
   */
  it('a product written the way a recipe writes it keeps its icon, in every language', () => {
    const EGG_WHITE_ASSET = 'emoji_0301';
    const BERRY_MIX_ASSET = 'emoji_0312';
    const QUARK_ASSET = 'emoji_0403';
    const OATS_ASSET = 'emoji_0120';

    const byAsset: Array<[string, string[]]> = [
      [EGG_WHITE_ASSET, [
        'Egg whites', 'Яєчні білки', 'Яичные белки', 'Albușuri de ou', 'Białka jaj',
        'Eiweiß', 'Claras de huevo', "Albumi d'uovo", "Blancs d'œufs",
        'Kiaušinių baltymai', 'Eiwitten', 'Äggvitor', 'Æggehvider',
        'Munanvalkuaiset', 'Claras de ovo',
      ]],
      [BERRY_MIX_ASSET, [
        'Mixed berries', 'Ягоди асорті', 'Змішані ягоди', 'Ягоды ассорти',
        'Mix de fructe de pădure', 'Mieszanka jagód', 'Beerenmischung',
        'Mezcla de frutos rojos', 'Frutti di bosco misti', 'Mélange de fruits rouges',
        'Uogų mišinys', 'Gemengde bessen', 'Blandade bär', 'Blandede bær',
        'Marjasekoitus', 'Mistura de frutos vermelhos',
      ]],
      [QUARK_ASSET, [
        'Quark', 'Кварк (знежирений)', 'Творог', 'Magerquark', 'Twaróg',
        'Kvarg', 'Kvark', 'Rahka',
      ]],
      [OATS_ASSET, [
        'Oats', 'Овес (gf)', 'Овёс', 'Ovăz', 'Owies', 'Hafer', 'Avena',
        'Fiocchi di avena', 'Flocons d’avoine', "Flocons d'avoine", 'Avižos',
        'Havermout', 'Havre', 'Kaura', 'Aveia',
      ]],
    ];

    const wrong: string[] = [];
    for (const [asset, names] of byAsset) {
      for (const name of names) {
        // Produce is the category every unrecognised product is filed under, so
        // it is the one that used to end in a box.
        const stored = resolveProductEmoji(name, INVENTORY_CATEGORIES.VEGETABLES_FRUITS);
        const readBack = shownAsset(stored, undefined);
        if (readBack !== asset) wrong.push(`${name}: stored=${stored} shown=${readBack} want=${asset}`);
      }
    }

    expect(wrong).toEqual([]);
  });

  it('regression: fixes the add-flow/Home divergence for name-specific cheeses', () => {
    // Feta historically stored the generic catalog unicode "🧀".
    const legacyCatalogEmoji = '🧀';

    // Add flow resolved by NAME → dedicated feta asset.
    const addFlow = resolveHoloId(legacyCatalogEmoji, 'Feta');
    // Home read the stored unicode with the name omitted → generic cheese.
    const buggyHome = resolveHoloId(legacyCatalogEmoji, undefined);

    // This is exactly the bug: the two used to differ.
    expect(addFlow).not.toBe(buggyHome);
    expect(buggyHome).toBe(GENERIC_CHEESE_ASSET);

    // After the fix the persisted value is resolved once, and Home reads it.
    const stored = resolveProductEmoji('Feta', INVENTORY_CATEGORIES.DAIRY_EGGS, legacyCatalogEmoji);
    const fixedHome = shownAsset(stored, undefined);
    expect(fixedHome).toBe(addFlow);
  });
});

/**
 * Holo's chat cards (shopping list, photo meal, use-first) used to pick their
 * icon by the English catalog name only, so every Lithuanian or Ukrainian line
 * Holo wrote was drawn as the generic box. They now go through this resolver,
 * which knows every app language.
 */
describe('a product Holo writes in the user\'s language gets its own icon (13 Oct)', () => {
  it('the Lithuanian shopping list and the Ukrainian photo meal from the report', () => {
    const expected: Array<[string, string]> = [
      ['Makaronai · 1 kg', 'emoji_0068'],
      ['Smulkinti pomidorai', 'emoji_0173'],
      ['Pupelės', 'emoji_0022'],
      ['Pienas', 'emoji_0031'],
      ['Duona', 'emoji_0256'],
      ['Avižos', 'emoji_0120'],
      ['Bananai', 'emoji_0152'],
      ['Šaldytų daržovių mišinys', 'emoji_0316'],
      ['Česnakas', 'emoji_0063'],
      ['Тонкий корж із кунжутом', 'emoji_0073'],
      ['Підсмажений хліб', 'emoji_0256'],
      ['Розплавлений сир', 'emoji_0156'],
      ['Сушені трави', 'emoji_0045'],
    ];
    const wrong: string[] = [];
    for (const [name, asset] of expected) {
      const got = resolveProductEmoji(name);
      if (got !== asset) wrong.push(`${name}: got=${got} want=${asset}`);
    }
    expect(wrong).toEqual([]);
  });

  it('generic words resolve to the same picture in every app language', () => {
    for (const herbs of ['Herbs', 'Трави', 'Травы', 'Ierburi', 'Zioła', 'Kräuter', 'Hierbas', 'Erbe', 'Herbes', 'Žolelės', 'Kruiden', 'Örter', 'Urter', 'Yrtit', 'Ervas']) {
      expect(resolveProductEmoji(herbs)).toBe('emoji_0045');
    }
    for (const veg of ['Vegetables', 'Овочі', 'Овощи', 'Warzywa', 'Gemüse', 'Verduras', 'Verdure', 'Légumes', 'Daržovės', 'Groenten', 'Grönsaker', 'Grøntsager', 'Vihannekset', 'Vegetais']) {
      expect(resolveProductEmoji(veg)).toBe('emoji_0065');
    }
    for (const oil of ['Vegetable oil', 'Рослинна олія', 'Растительное масло', 'Pflanzenöl', 'Aceite vegetal', 'Huile végétale', 'Augalinis aliejus']) {
      expect(resolveProductEmoji(oil)).toBe('emoji_0101');
    }
  });

  it('a catalog product named with its storage word keeps its own asset', () => {
    for (const name of ['Frozen Vegetables', 'Заморожені овочі', 'Šaldytos daržovės']) {
      expect(resolveProductEmoji(name)).toBe('emoji_0316');
    }
  });

  /**
   * Two catalog products can share a translated name. The less popular one
   * used to win because it was written last — Ukrainian "Сир" drew quark, and
   * Danish "Svampe" drew the cleaning sponge. Where the curated keyword map
   * already names a picture for the word ("творог" is quark), that stands.
   */
  it('when two catalog products share a name, the one people mean wins', () => {
    expect(resolveProductEmoji('Сир')).toBe('emoji_0156'); // cheese, not quark
    expect(resolveProductEmoji('Svampe')).toBe('emoji_0229'); // mushroom, not sponge
    expect(resolveProductEmoji('Ternera')).not.toBe('emoji_0464'); // beef, not veal
    expect(resolveProductEmoji('Творог')).toBe('emoji_0403'); // the curated choice: quark
    expect(resolveProductEmoji('Twaróg')).toBe('emoji_0403');
    // The less popular product is still reachable under a name of its own.
    expect(resolveProductEmoji('Кварк')).toBe('emoji_0403');
  });

  it('resolveProductEmojiForNames takes the first name that is a product', () => {
    expect(resolveProductEmojiForNames(['Тонкий корж із кунжутом', 'Thin sesame flatbread'])).toBe('emoji_0073');
    expect(resolveProductEmojiForNames(['zxqv', 'Toasted bread'])).toBe('emoji_0256');
    expect(resolveProductEmojiForNames([null, '  ', 'zxqv'])).toBe(GENERIC_PRODUCT_EMOJI);
    expect(GENERIC_PRODUCT_EMOJI).toBe('emoji_0035');
  });
});

describe('frozen products keep their own icon (B1.3, 8 Oct)', () => {
  const ICE = 'emoji_0059';
  const SHRIMP = 'emoji_0076';

  it('the Holo resolver reads "Frozen Shrimp" as shrimp on every path', () => {
    // Name only (what <HoloEmoji name=…> does for the "Selected" chip).
    expect(resolveHoloId('🦐', 'Frozen Shrimp')).toBe(SHRIMP);
    expect(resolveHoloId(undefined, 'frozen shrimp')).toBe(SHRIMP);
    // Stored + resolved for the tile.
    expect(resolveProductEmoji('Frozen Shrimp', INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, '🦐')).toBe(SHRIMP);
    expect(resolveProductEmoji('Frozen Shrimp', INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN)).toBe(SHRIMP);
    // Saved before the fix with the ice asset as its emoji.
    expect(resolveProductEmoji('Frozen Shrimp', INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, ICE)).toBe(SHRIMP);
    expect(resolveProductEmoji('Frozen Shrimp', INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, '🧊')).toBe(SHRIMP);
  });

  it('a product that is only "frozen", and real ice, still show ice', () => {
    expect(resolveHoloId(undefined, 'Frozen')).toBe(ICE);
    expect(resolveHoloId(undefined, 'ice')).toBe(ICE);
  });

  it('dedicated "frozen …" assets are untouched', () => {
    expect(resolveHoloId(undefined, 'Frozen Berries')).toBe('emoji_0312');
    expect(resolveHoloId(undefined, 'Frozen Fish')).toBe('emoji_0314');
  });

  it('other frozen products resolve to the product, not ice', () => {
    for (const name of ['Frozen Pizza', 'Frozen Yogurt', 'Frozen Peas', 'Заморожені креветки']) {
      const id = resolveHoloId(undefined, name);
      expect(id).not.toBe(ICE);
      expect(id).not.toBeNull();
    }
  });
});

