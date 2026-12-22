/**
 * Frozen bags and mixes resolve to a whole product in every language.
 *
 * "Šaldytų daržovių mišinys" (frozen vegetable mix) used to stem-match the bare
 * "frozen" dictionary entry on its first word and show up in the English UI as
 * "Frozen" under Ready Meals & Leftovers. The same happened for PL/NL/SV/FI on
 * every frozen product, while DE compounds and DA matched nothing at all.
 *
 * Two things fix it, both covered here: the stem index no longer holds storage
 * qualifiers, and the five mixes exist as catalog products with a name in each
 * of the 15 locales.
 */
import { INVENTORY_CATEGORIES } from '@/config/constants';
import { detectProduct, getCanonicalProductKey, isStorageQualifierKey } from '@/utils/productDetection';

const VEG = { english: 'Frozen Vegetable Mix', category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS };
const MIX = { english: 'Frozen Mix', category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS };
const PASTA = { english: 'Frozen Pasta', category: INVENTORY_CATEGORIES.GRAINS_BAKERY };
const CHICKEN = { english: 'Frozen Chicken Mix', category: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN };
const CHEESE = { english: 'Frozen Cheese Mix', category: INVENTORY_CATEGORIES.DAIRY_EGGS };

/** [veg mix, mix, pasta, chicken mix, cheese mix] as a shopper would type them. */
const BY_LOCALE: Record<string, string[]> = {
  en: ['Frozen vegetable mix', 'Frozen mix', 'Frozen pasta', 'Frozen chicken mix', 'Frozen cheese mix'],
  ua: ['Заморожена овочева суміш', 'Заморожена суміш', 'Заморожена паста', 'Заморожена куряча суміш', 'Заморожена сирна суміш'],
  ru: ['Замороженная овощная смесь', 'Замороженная смесь', 'Замороженная паста', 'Замороженная куриная смесь', 'Замороженная сырная смесь'],
  lt: ['Šaldytų daržovių mišinys', 'Šaldytas mišinys', 'Šaldyti makaronai', 'Šaldytas vištienos mišinys', 'Šaldytas sūrio mišinys'],
  pl: ['Mrożona mieszanka warzywna', 'Mrożona mieszanka', 'Mrożony makaron', 'Mrożona mieszanka z kurczakiem', 'Mrożona mieszanka serowa'],
  de: ['Tiefkühl-Gemüsemischung', 'Tiefkühlmischung', 'Tiefkühlnudeln', 'Tiefkühl-Hähnchenmischung', 'Tiefkühl-Käsemischung'],
  ro: ['Amestec de legume congelate', 'Amestec congelat', 'Paste congelate', 'Amestec de pui congelat', 'Amestec de brânză congelat'],
  it: ['Misto di verdure surgelate', 'Misto surgelato', 'Pasta surgelata', 'Misto di pollo surgelato', 'Misto di formaggi surgelato'],
  fr: ['Mélange de légumes surgelés', 'Mélange surgelé', 'Pâtes surgelées', 'Mélange de poulet surgelé', 'Mélange de fromages surgelé'],
  es: ['Mezcla de verduras congeladas', 'Mezcla congelada', 'Pasta congelada', 'Mezcla de pollo congelada', 'Mezcla de quesos congelada'],
  nl: ['Diepvriesgroentemix', 'Diepvriesmix', 'Diepvriespasta', 'Diepvrieskipmix', 'Diepvrieskaasmix'],
  sv: ['Fryst grönsaksblandning', 'Fryst blandning', 'Fryst pasta', 'Fryst kycklingblandning', 'Fryst ostblandning'],
  da: ['Frossen grøntsagsblanding', 'Frossen blanding', 'Frossen pasta', 'Frossen kyllingeblanding', 'Frossen osteblanding'],
  fi: ['Pakastevihannessekoitus', 'Pakastesekoitus', 'Pakastepasta', 'Pakastekanasekoitus', 'Pakastejuustosekoitus'],
  pt: ['Mistura de legumes congelados', 'Mistura congelada', 'Massa congelada', 'Mistura de frango congelada', 'Mistura de queijo congelada'],
};
const EXPECTED = [VEG, MIX, PASTA, CHICKEN, CHEESE];

describe('frozen mixes resolve to a whole product in every language', () => {
  for (const [locale, names] of Object.entries(BY_LOCALE)) {
    it(`${locale}: all five land on the right product, shelf and the freezer`, () => {
      const got = names.map((name) => {
        const d = detectProduct(name);
        return { name, english: d.englishName, category: d.category, location: d.location };
      });
      expect(got).toEqual(
        names.map((name, i) => ({ name, english: EXPECTED[i].english, category: EXPECTED[i].category, location: 'freezer' })),
      );
    });
  }

  it('shopping rows carry a size suffix without losing the product', () => {
    expect(detectProduct('Šaldytų daržovių mišinys · 1 kg').englishName).toBe('Frozen Vegetable Mix');
  });

  it('accepts the other word orders and spellings people type', () => {
    expect(detectProduct('Frozen mixed vegetables').englishName).toBe('Frozen Vegetable Mix');
    expect(detectProduct('Gefrorene Gemüsemischung').englishName).toBe('Frozen Vegetable Mix');
    expect(detectProduct('Diepvries groentemix').englishName).toBe('Frozen Vegetable Mix');
    expect(detectProduct('Frozen chicken mix bag').englishName).toBe('Frozen Chicken Mix');
    expect(detectProduct('Frozen cheese mix bag').englishName).toBe('Frozen Cheese Mix');
  });

  it('an inflected qualifier never stem-matches the bare "frozen" entry', () => {
    // No catalog entry for these; they must fall through to the real product
    // word, not to the qualifier the first word happens to share a stem with.
    for (const name of ['Šaldytų bulvių', 'Mrożona fasolka', 'Pakastettu kala']) {
      const key = getCanonicalProductKey(name);
      expect({ name, qualifier: isStorageQualifierKey(key) }).toEqual({ name, qualifier: false });
    }
  });
});
