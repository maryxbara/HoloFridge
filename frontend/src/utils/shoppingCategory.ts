/**
 * Map an ingredient name to a valid shopping-list aisle category.
 *
 * The product catalog decides first. It is the same source the manual add flow
 * reads, it holds every product's name in all supported languages plus
 * synonyms, and it matches inflected and qualified forms — so an ingredient
 * arriving in the app's language lands in the aisle the catalog says it belongs
 * to, exactly as a manually added item would.
 *
 * The keyword ladder below is the fallback for products the catalog has never
 * heard of. It only knows the words somebody remembered to add, which is why it
 * cannot be the primary source: an unlisted product silently became "Vegetables
 * & Fruits" (its default), which then also picked the wrong emoji, since the
 * emoji falls back to the category.
 */
import { ESSENTIALS_CATEGORY, INVENTORY_CATEGORIES } from '@/config/constants';
import { detectProduct, getCanonicalProductKey } from '@/utils/productDetection';

/**
 * The aisle for a product the catalog files under `other`.
 *
 * `other` is honest in the inventory — it means "no shelf of its own" — but a
 * shopping list is a walk through a shop, and there is no `other` aisle to walk
 * to. It is therefore not a valid shopping category, so without this table every
 * one of these products falls through to the list's catch-all, which is
 * Vegetables & Fruits: dog food filed under fruit.
 *
 * Keyed by catalog product key rather than by name, so one entry holds for all
 * fifteen languages and for the inflected forms the catalog already resolves.
 */
const AISLE_BY_PRODUCT_KEY: Record<string, string> = {
  proteinpowder: INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  vitamins: INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  supplements: INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  babyfood: ESSENTIALS_CATEGORY,
  babyformula: ESSENTIALS_CATEGORY,
  dogfood: ESSENTIALS_CATEGORY,
  catfood: ESSENTIALS_CATEGORY,
  pettreats: ESSENTIALS_CATEGORY,
  // Pinned so every spelling lands on its shelf, whatever aisle the row was stored with
  // (chocolate showed under Canned goods & jars).
  chocolate: INVENTORY_CATEGORIES.SWEETS_SNACKS,
  darkchocolate: INVENTORY_CATEGORIES.SWEETS_SNACKS,
  milkchocolate: INVENTORY_CATEGORIES.SWEETS_SNACKS,
  whitechocolate: INVENTORY_CATEGORIES.SWEETS_SNACKS,
  cocoa: INVENTORY_CATEGORIES.BAKING,
  chocolatechips: INVENTORY_CATEGORIES.BAKING,
};

/**
 * The aisle this product is shopped from, when the catalog's own category is not
 * one or the product is pinned to its shelf. Null for everything else, so the
 * usual resolution runs.
 */
export function shoppingAisleForProduct(name: string): string | null {
  if (!name) return null;
  try {
    const key = getCanonicalProductKey(name);
    if (!key) return null;
    return AISLE_BY_PRODUCT_KEY[key] ?? null;
  } catch {
    // Detection builds its index from i18n bundles; if that is unavailable the
    // caller's own resolution still answers.
    return null;
  }
}

/**
 * The catalog's category for this ingredient, or null when it does not
 * recognise the name.
 *
 * A `none` result carries a placeholder category, so it has to be rejected —
 * taking it would file unknown products under "Ready meals". Every other
 * confidence level is a real match: `exact`/`alias`/`partial` identify the
 * product itself, and `category` is the catalog's own multilingual keyword
 * classifier, which is still broader and better maintained than the ladder here.
 */
function catalogCategory(ingredientName: string): string | null {
  if (!ingredientName) return null;
  try {
    const result = detectProduct(ingredientName);
    return result.confidence === 'none' ? null : result.category;
  } catch {
    // Detection builds its index from i18n bundles; if that is unavailable the
    // ladder below still answers rather than the add failing.
    return null;
  }
}

export function getShoppingCategoryFromIngredient(ingredientName: string): string {
  const explicitAisle = shoppingAisleForProduct(ingredientName);
  if (explicitAisle) return explicitAisle;

  const fromCatalog = catalogCategory(ingredientName);
  if (fromCatalog) return fromCatalog;

  const nameLower = (ingredientName || '').toLowerCase();

  // Spices & Seasonings (check early — salt, pepper-spice, mustard, etc.)
  if (nameLower.includes('salt') || nameLower.includes('spice') || nameLower.includes('seasoning') ||
      nameLower.includes('cinnamon') || nameLower.includes('paprika') || nameLower.includes('mustard') ||
      nameLower.includes('cumin') || nameLower.includes('oregano') || nameLower.includes('thyme') ||
      nameLower.includes('bay leaf') || nameLower.includes('turmeric') || nameLower.includes('curry') ||
      // Ukrainian — recipes name salt in whatever case the sentence needed
      // ("дрібка солі"), and none of those forms contain the nominative "сіль".
      nameLower.includes('сіль') || nameLower.includes('солі') || nameLower.includes('сіллю') ||
      nameLower.includes('спеції') || nameLower.includes('приправ') ||
      nameLower.includes('гірчиця') || nameLower.includes('кориця') || nameLower.includes('паприка') ||
      nameLower.includes('кмин') || nameLower.includes('орегано') || nameLower.includes('лавровий') ||
      nameLower.includes('куркума') || nameLower.includes('карі') ||
      // Russian
      nameLower.includes('соль') || nameLower.includes('специи') || nameLower.includes('горчица') ||
      nameLower.includes('корица') || nameLower.includes('тмин') ||
      // Romanian
      nameLower.includes('sare') || nameLower.includes('muștar') ||
      // Polish
      nameLower.includes('sól') || nameLower.includes('musztarda') ||
      // German
      nameLower.includes('salz') || nameLower.includes('senf') || nameLower.includes('gewürz') ||
      // Spanish
      nameLower.includes('sal ') || nameLower === 'sal' || nameLower.includes('mostaza') ||
      // Italian
      nameLower.includes('sale') || nameLower.includes('senape') ||
      // French
      nameLower.includes('sel ') || nameLower === 'sel' || nameLower.includes('moutarde') ||
      // Lithuanian
      nameLower.includes('druska') || nameLower.includes('garstyčia')) {
    return INVENTORY_CATEGORIES.SPICES_SEASONINGS;
  }

  // Baking (flour, sugar, yeast, gelatin, baking powder/soda)
  if (nameLower.includes('flour') || nameLower.includes('yeast') || nameLower.includes('gelatin') ||
      nameLower.includes('baking powder') || nameLower.includes('baking soda') ||
      nameLower.includes('starch') || nameLower.includes('cocoa powder') ||
      // Ukrainian
      nameLower.includes('борошно') || nameLower.includes('цукор') || nameLower.includes('дріжджі') ||
      nameLower.includes('желатин') || nameLower.includes('крохмаль') || nameLower.includes('розпушувач') ||
      nameLower.includes('какао') || nameLower.includes('ваніл') ||
      // Russian
      nameLower.includes('мука') || nameLower.includes('сахар') || nameLower.includes('дрожжи') ||
      nameLower.includes('крахмал') || nameLower.includes('разрыхлитель') ||
      // Romanian
      nameLower.includes('făină') || nameLower.includes('zahăr') || nameLower.includes('drojdie') ||
      nameLower.includes('gelatină') ||
      // Polish
      nameLower.includes('mąka') || nameLower.includes('cukier') || nameLower.includes('drożdże') ||
      nameLower.includes('żelatyna') ||
      // German
      nameLower.includes('mehl') || nameLower.includes('zucker') || nameLower.includes('hefe') ||
      nameLower.includes('gelatine') || nameLower.includes('stärke') ||
      // Spanish
      nameLower.includes('harina') || nameLower.includes('azúcar') || nameLower.includes('levadura') ||
      nameLower.includes('gelatina') ||
      // Italian
      nameLower.includes('farina') || nameLower.includes('zucchero') || nameLower.includes('lievito') ||
      // French
      nameLower.includes('farine') || nameLower.includes('sucre') || nameLower.includes('levure') ||
      nameLower.includes('gélatine') ||
      // Lithuanian
      nameLower.includes('miltai') || nameLower.includes('cukrus') || nameLower.includes('mielės') ||
      nameLower.includes('želatina')) {
    return INVENTORY_CATEGORIES.BAKING;
  }

  // Oils, Vinegar & Sauces
  if (nameLower.includes('vinegar') || nameLower.includes('sauce') || nameLower.includes('ketchup') ||
      nameLower.includes('mayonnaise') || nameLower.includes('soy sauce') || nameLower.includes('dressing') ||
      // Ukrainian
      nameLower.includes('оцет') || nameLower.includes('соус') || nameLower.includes('кетчуп') ||
      nameLower.includes('майонез') || nameLower.includes('олія') ||
      // Russian
      nameLower.includes('уксус') ||
      // Romanian
      nameLower.includes('oțet') || nameLower.includes('sos') || nameLower.includes('ulei') ||
      // Polish
      nameLower.includes('ocet') || nameLower.includes('majonez') || nameLower.includes('olej') ||
      // German
      nameLower.includes('essig') || nameLower.includes('soße') || nameLower.includes('öl') ||
      // Spanish
      nameLower.includes('vinagre') || nameLower.includes('salsa') || nameLower.includes('aceite') ||
      // Italian
      nameLower.includes('aceto') || nameLower.includes('olio') ||
      // French
      nameLower.includes('vinaigre') || nameLower.includes('huile') ||
      // Lithuanian
      nameLower.includes('actas') || nameLower.includes('aliejus')) {
    return INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES;
  }

  // Vegetables & Fruits
  if (nameLower.includes('vegetable') || nameLower.includes('fruit') ||
      nameLower.includes('tomato') || nameLower.includes('lettuce') ||
      nameLower.includes('carrot') || nameLower.includes('onion') ||
      nameLower.includes('garlic') || nameLower.includes('pepper') ||
      nameLower.includes('cucumber') || nameLower.includes('basil') ||
      nameLower.includes('herb') || nameLower.includes('greens') ||
      nameLower.includes('apple') || nameLower.includes('banana') ||
      nameLower.includes('orange') || nameLower.includes('lemon') ||
      nameLower.includes('potato') || nameLower.includes('cabbage') ||
      nameLower.includes('broccoli') || nameLower.includes('spinach') ||
      nameLower.includes('avocado') || nameLower.includes('celery') ||
      // Ukrainian
      nameLower.includes('цибуля') || nameLower.includes('часник') || nameLower.includes('помідор') ||
      nameLower.includes('морква') || nameLower.includes('картопля') || nameLower.includes('огірок') ||
      nameLower.includes('капуста') || nameLower.includes('перець') || nameLower.includes('лимон') ||
      nameLower.includes('яблуко') || nameLower.includes('банан') || nameLower.includes('апельсин') ||
      nameLower.includes('авокадо') || nameLower.includes('броколі') || nameLower.includes('шпинат') ||
      nameLower.includes('салат') || nameLower.includes('виноград') || nameLower.includes('полуниця') ||
      nameLower.includes('петрушка') || nameLower.includes('кріп') || nameLower.includes('зелень') ||
      nameLower.includes('селера') || nameLower.includes('кабачок') || nameLower.includes('баклажан') ||
      nameLower.includes('буряк') || nameLower.includes('гарбуз') || nameLower.includes('кукурудза') ||
      nameLower.includes('груша') || nameLower.includes('персик') || nameLower.includes('вишня') ||
      nameLower.includes('імбир') || nameLower.includes('гриби') ||
      // Russian
      nameLower.includes('лук') || nameLower.includes('чеснок') || nameLower.includes('помидор') ||
      nameLower.includes('морковь') || nameLower.includes('картошка') || nameLower.includes('огурец') ||
      nameLower.includes('яблоко') || nameLower.includes('клубника') ||
      nameLower.includes('сельдерей') || nameLower.includes('имбирь') || nameLower.includes('грибы') ||
      nameLower.includes('свекла') || nameLower.includes('тыква') || nameLower.includes('кукуруза') ||
      // Romanian
      nameLower.includes('ceapă') || nameLower.includes('usturoi') || nameLower.includes('roșii') ||
      nameLower.includes('morcovi') || nameLower.includes('cartofi') || nameLower.includes('mere') ||
      nameLower.includes('banane') || nameLower.includes('portocale')) {
    return INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
  }

  // Dairy & Eggs
  if (nameLower.includes('milk') || nameLower.includes('cheese') ||
      nameLower.includes('yogurt') || nameLower.includes('butter') ||
      nameLower.includes('cream') || nameLower.includes('egg') ||
      nameLower.includes('dairy') || nameLower.includes('mozzarella') ||
      nameLower.includes('parmesan') || nameLower.includes('cheddar') ||
      nameLower.includes('sour cream') || nameLower.includes('kefir') ||
      // Ukrainian
      nameLower.includes('молоко') || nameLower.includes('сир') || nameLower.includes('йогурт') ||
      nameLower.includes('масло') || nameLower.includes('вершки') || nameLower.includes('яйц') ||
      nameLower.includes('сметана') || nameLower.includes('кефір') ||
      // Russian
      nameLower.includes('молоко') || nameLower.includes('сыр') || nameLower.includes('яйца') ||
      nameLower.includes('сливки') || nameLower.includes('кефир') ||
      // Romanian
      nameLower.includes('lapte') || nameLower.includes('brânză') || nameLower.includes('iaurt') ||
      nameLower.includes('unt') || nameLower.includes('smântână') || nameLower.includes('ouă')) {
    return INVENTORY_CATEGORIES.DAIRY_EGGS;
  }

  // Meat, Fish & Protein
  if (nameLower.includes('meat') || nameLower.includes('fish') ||
      nameLower.includes('chicken') || nameLower.includes('beef') ||
      nameLower.includes('pork') || nameLower.includes('salmon') ||
      nameLower.includes('tuna') || nameLower.includes('shrimp') ||
      nameLower.includes('protein') || nameLower.includes('poultry') ||
      // Ukrainian
      nameLower.includes('курка') || nameLower.includes('яловичина') || nameLower.includes('свинина') ||
      nameLower.includes('риба') || nameLower.includes('лосось') || nameLower.includes("м'ясо") ||
      nameLower.includes('тофу') || nameLower.includes('тунець') ||
      // Russian
      nameLower.includes('курица') || nameLower.includes('говядина') || nameLower.includes('рыба') ||
      nameLower.includes('мясо') ||
      // Romanian
      nameLower.includes('pui') || nameLower.includes('carne') || nameLower.includes('pește')) {
    return INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN;
  }

  // Grains & Bakery
  if (nameLower.includes('bread') || nameLower.includes('bakery') || nameLower.includes('dough') ||
      nameLower.includes('croissant') || nameLower.includes('bun') ||
      // Ukrainian
      nameLower.includes('хліб') || nameLower.includes('круасан') || nameLower.includes('булка') ||
      nameLower.includes('булочка') ||
      // Russian
      nameLower.includes('хлеб') ||
      // Romanian
      nameLower.includes('pâine')) {
    return INVENTORY_CATEGORIES.GRAINS_BAKERY;
  }

  // Grains & Pasta
  if (nameLower.includes('pasta') || nameLower.includes('rice') ||
      nameLower.includes('grain') || nameLower.includes('cereal') ||
      nameLower.includes('noodle') || nameLower.includes('oats') || nameLower.includes('buckwheat') ||
      // Ukrainian
      nameLower.includes('макарони') || nameLower.includes('рис') || nameLower.includes('вівсянка') ||
      nameLower.includes('крупа') || nameLower.includes('гречка') ||
      // Russian
      nameLower.includes('макароны') || nameLower.includes('овсянка') ||
      // Romanian
      nameLower.includes('orez') || nameLower.includes('paste')) {
    return INVENTORY_CATEGORIES.GRAINS_PASTA;
  }

  // Fats & Oils
  if (nameLower.includes('oil') || nameLower.includes('fat') ||
      (nameLower.includes('butter') && !nameLower.includes('peanut'))) {
    return INVENTORY_CATEGORIES.FATS_OILS;
  }

  // Sweets & Snacks
  if (nameLower.includes('sweet') || nameLower.includes('snack') ||
      nameLower.includes('dessert') || nameLower.includes('chocolate') ||
      nameLower.includes('candy') || nameLower.includes('cookie') ||
      // Ukrainian
      nameLower.includes('шоколад') || nameLower.includes('цукерки') || nameLower.includes('печиво') ||
      nameLower.includes('чіпси') || nameLower.includes('торт') || nameLower.includes('морозиво') ||
      nameLower.includes('горіхи') ||
      // Russian
      nameLower.includes('конфеты') || nameLower.includes('печенье') || nameLower.includes('чипсы') ||
      nameLower.includes('мороженое') || nameLower.includes('орехи')) {
    return INVENTORY_CATEGORIES.SWEETS_SNACKS;
  }

  // Drinks
  if (nameLower.includes('water') || nameLower.includes('juice') || nameLower.includes('soda') ||
      nameLower.includes('cola') || nameLower.includes('lemonade') ||
      // Ukrainian
      nameLower.includes('вода') || nameLower.includes('сік') || nameLower.includes('лимонад') ||
      // Russian
      nameLower.includes('сок') ||
      // Romanian
      nameLower.includes('apă') || nameLower.includes('suc')) {
    return INVENTORY_CATEGORIES.DRINKS;
  }

  // Legumes & Beans
  if (nameLower.includes('beans') || nameLower.includes('lentils') || nameLower.includes('peas') ||
      nameLower.includes('chickpea') ||
      // Ukrainian
      nameLower.includes('квасоля') || nameLower.includes('сочевиця') || nameLower.includes('горох') ||
      // Russian
      nameLower.includes('фасоль') || nameLower.includes('чечевица')) {
    return INVENTORY_CATEGORIES.LEGUMES_BEANS;
  }

  // Canned Goods
  if (nameLower.includes('canned') || nameLower.includes('can of') ||
      nameLower.includes('консерв') || nameLower.includes('conserv')) {
    return INVENTORY_CATEGORIES.CANNED_GOODS_JARS;
  }

  // Default to Vegetables & Fruits as the most common category
  return INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
}
