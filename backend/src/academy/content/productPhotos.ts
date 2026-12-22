/**
 * 3 Dec 2026 (Mariia: "in academy some with photos, some no, and jumping"):
 * the product photos that exist in the public academy-media bucket
 * (products/<key>.jpg, 97 files on 3 Dec 2026). Lessons pick these products
 * first and send `photo_key`, so the app never shows an empty photo frame that
 * collapses. Add a key here when a new photo is uploaded.
 */
export const PRODUCT_PHOTOS: ReadonlySet<string> = new Set(
  ('apples avocado babypotatoes baguette banana bananas basmatirice beetroot bellpeppers blacktea bread breadcrumbs broccoli buckwheat bulgur butter cabbage carrots cashews cauliflower celery cereal cheddar cheese chiaseeds chicken chickenbreast chickpeas coffee corn cottagecheese courgette cucumber eggs farfalle feta flour fusilli garlic grapes greekyogurt greenapple greentea groundbeef ham herbaltea juice lasagnasheets lemon lentils lettuce lime milk millet mozzarella mushrooms oats oliveoil olives onions oranges parmesan pasta pears penne pork potatoes pumpkin pumpkinseeds redapple redbellpepper redonion salami salmon salt sesameoil sesameseeds sourcream soyasauce spaghetti sparklingwater spinach springonion sugar sunfloweroil tangerine tomatoes tuna walnuts whitebread whiteonion yoghurt yogurt').split(' '),
);

/** Same food, photo stored under another key (singular/plural, synonyms). */
const ALIAS: Readonly<Record<string, string>> = {
  apple: 'apples', avocados: 'avocado', babyspinach: 'spinach', beet: 'beetroot', beets: 'beetroot',
  bellpepper: 'bellpeppers', peppers: 'bellpeppers', carrot: 'carrots', babycarrots: 'carrots',
  cucumbers: 'cucumber', egg: 'eggs', grape: 'grapes', mushroom: 'mushrooms', onion: 'onions',
  orange: 'oranges', potato: 'potatoes', tomato: 'tomatoes', cherrytomatoes: 'tomatoes',
  zucchini: 'courgette', olive: 'olives', rice: 'basmatirice', cannedtuna: 'tuna',
  wholewheatbread: 'bread', tea: 'blacktea', teabag: 'blacktea', teabags: 'blacktea',
  yellowbellpepper: 'bellpeppers', greenbellpepper: 'bellpeppers', instantcoffee: 'coffee',
};

export const photoKey = (productKey: string): string | null =>
  PRODUCT_PHOTOS.has(productKey) ? productKey : ALIAS[productKey] && PRODUCT_PHOTOS.has(ALIAS[productKey]) ? ALIAS[productKey] : null;
