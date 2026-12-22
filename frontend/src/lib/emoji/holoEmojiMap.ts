/**
 * Holo Emoji Mapping
 *
 * Maps Unicode emoji characters AND product name keywords
 * to Holo emoji asset IDs from our normalized set.
 *
 * This is the bridge between the old Unicode emoji system
 * and our custom PNG emoji pipeline.
 */

import { EMOJI_ASSETS } from './emojiAssets';
import { stripStorageModifiers } from './storageModifiers';

// ─── Unicode emoji → Holo asset ID ────────────────────────────────────
// Maps the native emoji chars used throughout the app to our PNGs.
// When multiple Holo emojis match, we pick the most visually distinct one.

const UNICODE_TO_HOLO: Record<string, string> = {
  // ── Non-food unicodes used by the product catalog (closest food/household asset) ──
  '🌰': 'emoji_0373',   // chestnuts → nuts
  '🍧': 'emoji_0015',   // sorbet → ice cream
  '🍼': 'emoji_0031',   // baby formula → milk bottle
  '🎉': 'emoji_0109',   // sprinkles → candy
  '🎨': 'emoji_0035',   // food coloring → generic box
  '🐈': 'emoji_0114',   // cat food → canned food
  '🐕': 'emoji_0114',   // dog food → canned food
  '👶': 'emoji_0114',   // baby food → jar
  '💊': 'emoji_0035',   // vitamins/supplements → generic box
  '💪': 'emoji_0438',   // protein powder → smoothie shake
  '🦴': 'emoji_0114',   // pet treats → canned food
  // ── Fruits ──
  '🍎': 'emoji_0087',   // red apple ✓
  '🍏': 'emoji_0087',   // green apple → apple ✓
  '🍌': 'emoji_0152',   // banana ✓
  '🍊': 'emoji_0214',   // orange ✓
  '🍋': 'emoji_0108',   // lemon ✓
  '🍇': 'emoji_0066',   // grapes ✓
  '🍓': 'emoji_0192',   // strawberry ✓
  '🍒': 'emoji_0228',   // cherry ✓
  '🍑': 'emoji_0145',   // peach ✓
  '🍐': 'emoji_0231',   // pear ✓
  '🍉': 'emoji_0130',   // watermelon ✓
  '🍍': 'emoji_0213',   // pineapple ✓
  '🥝': 'emoji_0058',   // kiwi ✓
  '🥭': 'emoji_0041',   // mango ✓
  '🥑': 'emoji_0226',   // avocado ✓
  '🫐': 'emoji_0098',   // blueberries ✓
  '🥥': 'emoji_0053',   // coconut ✓
  '🍈': 'emoji_0194',   // melon/honeydew ✓

  // ── Vegetables ──
  '🥬': 'emoji_0065',   // bok choy / leafy green ✓
  '🍅': 'emoji_0173',   // tomato ✓
  '🥕': 'emoji_0227',   // carrot ✓
  '🥦': 'emoji_0097',   // broccoli ✓
  '🌽': 'emoji_0166',   // corn ✓
  '🌶️': 'emoji_0131',  // red chili peppers ✓
  '🌶': 'emoji_0131',   // red chili peppers ✓
  // 14 Dec 2026: emoji_0008 is a courgette; cucumbers show the system 🥒 until a cucumber picture exists.
  '🥔': 'emoji_0191',   // potato ✓
  '🧅': 'emoji_0230',   // onion ✓
  '🧄': 'emoji_0063',   // garlic ✓
  '🍄': 'emoji_0229',   // mushroom ✓
  '🍆': 'emoji_0036',   // eggplant ✓
  '🥗': 'emoji_0155',   // salad / lettuce ✓
  '🫑': 'emoji_0190',   // bell pepper ✓
  '🫚': 'emoji_0120',   // ginger ✓
  '🫛': 'emoji_0111',   // peas ✓
  '🍠': 'emoji_0055',   // sweet potato ✓
  '🎃': 'emoji_0017',   // pumpkin ✓

  // ── Meat ──
  '🥩': 'emoji_0069',   // ribeye steak ✓
  '🍗': 'emoji_0143',   // chicken ✓
  '🥓': 'emoji_0082',   // bacon ✓
  '🍖': 'emoji_0079',   // lamb chops / meat on bone ✓
  '🦃': 'emoji_0143',   // turkey → chicken (poultry)
  '🦆': 'emoji_0143',   // duck → chicken (poultry)

  // ── Fish / Seafood ──
  '🐟': 'emoji_0096',   // whole fish ✓
  '🐠': 'emoji_0096',   // whole fish ✓
  '🦐': 'emoji_0076',   // shrimp/prawns ✓
  '🦀': 'emoji_0061',   // crab ✓
  '🦞': 'emoji_0092',   // lobster ✓
  '🦑': 'emoji_0116',   // octopus/squid ✓
  '🍣': 'emoji_0148',   // sushi ✓
  '🦪': 'emoji_0132',   // oysters ✓

  // ── Dairy & Eggs ──
  '🧀': 'emoji_0156',   // Swiss cheese ✓
  '🥛': 'emoji_0031',   // milk bottle ✓
  '🥚': 'emoji_0195',   // egg ✓
  '🧈': 'emoji_0001',   // butter ✓
  '🍦': 'emoji_0015',   // ice cream cone ✓
  '🍨': 'emoji_0185',   // ice cream scoop ✓

  // ── Drinks ──
  '☕': 'emoji_0089',    // coffee ✓
  '☕️': 'emoji_0089',   // coffee ✓
  '🍵': 'emoji_0161',   // tea ✓
  '🫖': 'emoji_0204',   // tea with lemon ✓
  '🥤': 'emoji_0104',   // juice/soda ✓
  '🧃': 'emoji_0104',   // juice box ✓
  '🍷': 'emoji_0027',   // wine glass ✓
  '🍺': 'emoji_0027',   // beer glass ✓
  '🍻': 'emoji_0027',   // beer glass ✓
  '🥂': 'emoji_0027',   // champagne glass ✓
  '🍾': 'emoji_0171',   // bottle ✓
  '🍶': 'emoji_0031',   // sake → milk bottle
  '💧': 'emoji_0031',   // water → milk bottle
  '🥃': 'emoji_0027',   // whiskey glass ✓
  '🍸': 'emoji_0027',   // cocktail glass ✓
  '🍹': 'emoji_0104',   // tropical drink → juice

  // ── Fast Food ──
  '🍔': 'emoji_0122',   // cheeseburger ✓
  '🍕': 'emoji_0080',   // pizza ✓
  '🍟': 'emoji_0165',   // french fries ✓
  '🌭': 'emoji_0024',   // hot dog ✓
  '🌮': 'emoji_0137',   // taco ✓
  '🌯': 'emoji_0032',   // burrito ✓
  '🥪': 'emoji_0067',   // sub sandwich ✓
  '🥙': 'emoji_0215',   // pita sandwich ✓
  '🍢': 'emoji_0005',   // skewer ✓

  // ── Desserts ──
  '🎂': 'emoji_0123',   // layered cake ✓
  '🍰': 'emoji_0023',   // cheesecake slice ✓
  '🧁': 'emoji_0048',   // muffin ✓
  '🍩': 'emoji_0212',   // doughnut ✓
  '🍪': 'emoji_0002',   // cookie ✓
  '🥧': 'emoji_0211',   // pie/dessert ✓
  '🥐': 'emoji_0073',   // croissant/bread ✓
  '🧇': 'emoji_0138',   // waffles ✓
  '🥞': 'emoji_0064',   // pancakes ✓
  '🥨': 'emoji_0062',   // pretzel ✓
  '🍮': 'emoji_0208',   // flan/crème caramel ✓

  // ── Sweets ──
  '🍫': 'emoji_0019',   // chocolate bar ✓
  '🍬': 'emoji_0109',   // gummy candies ✓
  '🍭': 'emoji_0175',   // lollipop/sweet ✓
  '🍯': 'emoji_0052',   // honey jar ✓

  // ── Grains / Bread / Pasta ──
  '🍞': 'emoji_0056',   // bread loaf ✓
  '🍚': 'emoji_0038',   // cooked rice ✓
  '🍝': 'emoji_0091',   // spaghetti ✓
  '🍜': 'emoji_0078',   // noodles ✓
  '🥖': 'emoji_0073',   // baguette ✓
  '🥯': 'emoji_0062',   // bagel → pretzel ✓
  '🥣': 'emoji_0120',   // oats/cereal ✓
  '🍿': 'emoji_0223',   // popcorn ✓
  '🌾': 'emoji_0120',   // grain/oats ✓
  '🍘': 'emoji_0121',   // crackers / chips ✓

  // ── Prepared Food ──
  '🍱': 'emoji_0018',   // bento/plate ✓
  '🍲': 'emoji_0113',   // soup/stew ✓
  '🍳': 'emoji_0095',   // fried egg in pan ✓
  '🥘': 'emoji_0037',   // bowl of food ✓
  '🫕': 'emoji_0113',   // fondue/stew ✓
  '🍛': 'emoji_0110',   // curry/sauce ✓
  '🥡': 'emoji_0100',   // takeout ✓
  '🍽️': 'emoji_0217',  // plate with cutlery ✓
  '🍽': 'emoji_0217',   // plate with cutlery ✓
  '🥟': 'emoji_0011',   // dumplings ✓
  '🫓': 'emoji_0073',   // flatbread → bread
  '🧆': 'emoji_0189',   // falafel pita ✓

  // ── Kitchen Icons ──
  '🍴': 'emoji_0001',   // fork/spoon ✓
  '🔪': 'emoji_0095',   // knife ✓
  '🥄': 'emoji_0001',   // spoon ✓
  '🫙': 'emoji_0153',   // jar of sauce ✓
  '🥫': 'emoji_0114',   // canned tomatoes ✓

  // ── Other / Misc ──
  '📦': 'emoji_0035',   // box ✓
  '🧺': 'emoji_0180',   // basket ✓
  '🧊': 'emoji_0059',   // ice cubes ✓
  '🔄': 'emoji_0203',   // refresh icon ✓
  '✨': 'emoji_0135',   // stars ✓
  '🌿': 'emoji_0224',   // leaf/herb ✓
  '🌱': 'emoji_0224',   // seedling ✓
  '✅': 'emoji_0225',   // checkmark ✓
  '💰': 'emoji_0157',   // money bag ✓
  '❄️': 'emoji_0059',   // ice/frozen → ice cubes ✓
  '❄': 'emoji_0059',    // ice/frozen → ice cubes ✓
  '🏠': 'emoji_0016',   // house ✓
  '🫘': 'emoji_0022',   // lentils/beans ✓
  '🫒': 'emoji_0101',   // olive oil ✓
  '🥜': 'emoji_0085',   // almonds/nuts ✓
  '🟡': 'emoji_0040',   // mustard/yellow ✓

  // ── Spices ──
  '🧂': 'emoji_0210',   // salt ✓

  // ── Location / UI icons ──
  '🗄️': 'emoji_0035',  // pantry → box
  '🗄': 'emoji_0035',   // pantry → box
  '🛒': 'emoji_0198',   // shopping cart ✓
};

// ─── Product name keyword → Holo asset ID ─────────────────────────────
// For cases where we know the product name but not the Unicode emoji.

const KEYWORD_TO_HOLO: Record<string, string> = {
  // ── Fruits (EN + multilingual) — visually verified IDs ──
  apple: 'emoji_0087', apples: 'emoji_0087',
  яблуко: 'emoji_0087', яблука: 'emoji_0087', яблоко: 'emoji_0087', яблоки: 'emoji_0087',
  măr: 'emoji_0087', mere: 'emoji_0087', jabłko: 'emoji_0087', apfel: 'emoji_0087',
  manzana: 'emoji_0087', mela: 'emoji_0087', pomme: 'emoji_0087', obuolys: 'emoji_0087',
  banana: 'emoji_0152', bananas: 'emoji_0152',
  банан: 'emoji_0152', банани: 'emoji_0152', бананы: 'emoji_0152',
  banană: 'emoji_0152', banan: 'emoji_0152', plátano: 'emoji_0152',
  orange: 'emoji_0214', oranges: 'emoji_0214',
  апельсин: 'emoji_0214', апельсини: 'emoji_0214', апельсины: 'emoji_0214',
  portocală: 'emoji_0214', pomarańcza: 'emoji_0214', naranja: 'emoji_0214',
  arancia: 'emoji_0214', apelsinas: 'emoji_0214',
  lemon: 'emoji_0108', lemons: 'emoji_0108',
  лимон: 'emoji_0108', лимони: 'emoji_0108', лимоны: 'emoji_0108',
  cytryna: 'emoji_0108', zitrone: 'emoji_0108', limón: 'emoji_0108',
  limone: 'emoji_0108', citron: 'emoji_0108', citrina: 'emoji_0108',
  strawberry: 'emoji_0192', strawberries: 'emoji_0192',
  полуниця: 'emoji_0192', клубника: 'emoji_0192', truskawka: 'emoji_0192',
  erdbeere: 'emoji_0192', fresa: 'emoji_0192', fragola: 'emoji_0192', fraise: 'emoji_0192', braškė: 'emoji_0192',
  grape: 'emoji_0066', grapes: 'emoji_0066',
  виноград: 'emoji_0066', struguri: 'emoji_0066', winogrona: 'emoji_0066',
  weintrauben: 'emoji_0066', uvas: 'emoji_0066', uva: 'emoji_0066', raisins: 'emoji_0408', vynuogės: 'emoji_0066',
  pear: 'emoji_0231', pears: 'emoji_0231',
  груша: 'emoji_0231', pară: 'emoji_0231', gruszka: 'emoji_0231', birne: 'emoji_0231',
  pera: 'emoji_0231', poire: 'emoji_0231', kriaušė: 'emoji_0231',
  peach: 'emoji_0145', peaches: 'emoji_0145',
  персик: 'emoji_0145', piersică: 'emoji_0145', brzoskwinia: 'emoji_0145',
  pfirsich: 'emoji_0145', melocotón: 'emoji_0145', pesca: 'emoji_0145', pêche: 'emoji_0145', persikas: 'emoji_0145',
  cherry: 'emoji_0228', cherries: 'emoji_0228',
  вишня: 'emoji_0228', черешня: 'emoji_0228', wiśnia: 'emoji_0228', kirsche: 'emoji_0228',
  cereza: 'emoji_0228', ciliegia: 'emoji_0228', cerise: 'emoji_0228', vyšnia: 'emoji_0228',
  watermelon: 'emoji_0130', кавун: 'emoji_0130', арбуз: 'emoji_0130', arbūzas: 'emoji_0130',
  pineapple: 'emoji_0213', ананас: 'emoji_0213', ananas: 'emoji_0213', piña: 'emoji_0213',
  mango: 'emoji_0041', манго: 'emoji_0041', mangue: 'emoji_0041', mangas: 'emoji_0041',
  kiwi: 'emoji_0058', ківі: 'emoji_0058', киви: 'emoji_0058',
  avocado: 'emoji_0226', авокадо: 'emoji_0226', aguacate: 'emoji_0226', avocat: 'emoji_0226',
  avokadas: 'emoji_0226', awokado: 'emoji_0226',
  fruit: 'emoji_0041', berries: 'emoji_0098',
  coconut: 'emoji_0053', кокос: 'emoji_0053', cocos: 'emoji_0053', kokos: 'emoji_0053',
  kokosinis: 'emoji_0053', coco: 'emoji_0053', noce: 'emoji_0053', kokosų: 'emoji_0053',
  melon: 'emoji_0194', melons: 'emoji_0194', диня: 'emoji_0194', дыня: 'emoji_0194',
  pepene: 'emoji_0194', melone: 'emoji_0194', melón: 'emoji_0194', melionas: 'emoji_0194',
  honeydew: 'emoji_0194', cantaloupe: 'emoji_0194',
  'sweet potato': 'emoji_0055', батат: 'emoji_0055', cartof: 'emoji_0055',
  blueberry: 'emoji_0253', blueberries: 'emoji_0253', чорниця: 'emoji_0253', черника: 'emoji_0253',
  raspberry: 'emoji_0411', raspberries: 'emoji_0411', малина: 'emoji_0411',

  // ── Vegetables (EN + multilingual) — visually verified IDs ──
  broccoli: 'emoji_0097', броколі: 'emoji_0097', брокколи: 'emoji_0097', brokuły: 'emoji_0097', brokkoli: 'emoji_0097',
  carrot: 'emoji_0227', carrots: 'emoji_0227',
  морква: 'emoji_0227', морковь: 'emoji_0227', marchew: 'emoji_0227', karotte: 'emoji_0227',
  zanahoria: 'emoji_0227', carota: 'emoji_0227', carotte: 'emoji_0227', morka: 'emoji_0227',
  tomato: 'emoji_0173', tomatoes: 'emoji_0173',
  помідор: 'emoji_0173', помідори: 'emoji_0173', помидор: 'emoji_0173', помидоры: 'emoji_0173',
  pomidor: 'emoji_0173', tomate: 'emoji_0173', pomodoro: 'emoji_0173',
  potato: 'emoji_0191', potatoes: 'emoji_0191',
  картопля: 'emoji_0191', картошка: 'emoji_0191', картофель: 'emoji_0191',
  ziemniak: 'emoji_0191', kartoffel: 'emoji_0191', patata: 'emoji_0191', bulvė: 'emoji_0191',
  onion: 'emoji_0230', onions: 'emoji_0230',
  цибуля: 'emoji_0230', лук: 'emoji_0230', cebula: 'emoji_0230', zwiebel: 'emoji_0230',
  cebolla: 'emoji_0230', cipolla: 'emoji_0230', oignon: 'emoji_0230', svogūnas: 'emoji_0230',
  garlic: 'emoji_0063', часник: 'emoji_0063', чеснок: 'emoji_0063', czosnek: 'emoji_0063',
  knoblauch: 'emoji_0063', ajo: 'emoji_0063', aglio: 'emoji_0063', ail: 'emoji_0063',
  lettuce: 'emoji_0155', салат: 'emoji_0155', sałata: 'emoji_0155', lechuga: 'emoji_0155',
  spinach: 'emoji_0049', шпинат: 'emoji_0049', szpinak: 'emoji_0049', spinat: 'emoji_0049',
  cabbage: 'emoji_0113', капуста: 'emoji_0113', kapusta: 'emoji_0113', kohl: 'emoji_0113',
  pepper: 'emoji_0190', peppers: 'emoji_0190', перець: 'emoji_0190', перец: 'emoji_0190',
  papryka: 'emoji_0190', paprika: 'emoji_0190', pimiento: 'emoji_0190', peperone: 'emoji_0190', poivron: 'emoji_0190',
  corn: 'emoji_0166', кукурудза: 'emoji_0166', кукуруза: 'emoji_0166', kukurydza: 'emoji_0166', mais: 'emoji_0166',
  mushroom: 'emoji_0229', mushrooms: 'emoji_0229',
  гриби: 'emoji_0229', грибы: 'emoji_0229', ciuperci: 'emoji_0229', grzyby: 'emoji_0229',
  pilze: 'emoji_0229', funghi: 'emoji_0229', champignons: 'emoji_0229', grybai: 'emoji_0229',
  eggplant: 'emoji_0036', aubergine: 'emoji_0036', баклажан: 'emoji_0036', bakłażan: 'emoji_0036',
  zucchini: 'emoji_0008', кабачок: 'emoji_0008', цукіні: 'emoji_0008', courgette: 'emoji_0008',
  vegetable: 'emoji_0065', vegetables: 'emoji_0065',
  salad: 'emoji_0155', greens: 'emoji_0049',
  herb: 'emoji_0045', herbs: 'emoji_0045',
  // The same herb picture whatever language the herbs are written in.
  трави: 'emoji_0045', трава: 'emoji_0045', травы: 'emoji_0045', зелень: 'emoji_0045',
  ierburi: 'emoji_0045', verdețuri: 'emoji_0045', zioła: 'emoji_0045', zioło: 'emoji_0045', ziół: 'emoji_0045',
  kräuter: 'emoji_0045', hierbas: 'emoji_0045', hierba: 'emoji_0045', erbe: 'emoji_0045', 'erbe aromatiche': 'emoji_0045',
  herbes: 'emoji_0045', žolelės: 'emoji_0045', 'prieskoninės žolelės': 'emoji_0045', kruiden: 'emoji_0045',
  örter: 'emoji_0045', kryddörter: 'emoji_0045', urter: 'emoji_0045', krydderurter: 'emoji_0045',
  yrtit: 'emoji_0045', yrtti: 'emoji_0045', yrttejä: 'emoji_0045', ervas: 'emoji_0045',
  celery: 'emoji_0119', селера: 'emoji_0119', сельдерей: 'emoji_0119',
  pumpkin: 'emoji_0017', гарбуз: 'emoji_0017', тыква: 'emoji_0017',
  beet: 'emoji_0232', beets: 'emoji_0232', beetroot: 'emoji_0232',
  буряк: 'emoji_0232', свекла: 'emoji_0232', свёкла: 'emoji_0232',
  sfeclă: 'emoji_0232', burak: 'emoji_0232', rote: 'emoji_0232',
  remolacha: 'emoji_0232', barbabietola: 'emoji_0232', betterave: 'emoji_0232', burokėlis: 'emoji_0232',
  ginger: 'emoji_0120', імбир: 'emoji_0120', имбирь: 'emoji_0120', ingwer: 'emoji_0120',
  peas: 'emoji_0111', горох: 'emoji_0111', groszek: 'emoji_0111', erbsen: 'emoji_0111',

  // ── Meat (EN + multilingual) — visually verified IDs ──
  meat: 'emoji_0006', мясо: 'emoji_0006',
  beef: 'emoji_0006', яловичина: 'emoji_0006', говядина: 'emoji_0006', rindfleisch: 'emoji_0006',
  steak: 'emoji_0069', стейк: 'emoji_0069', stek: 'emoji_0069', friptură: 'emoji_0069',
  bistecca: 'emoji_0069', kepsnys: 'emoji_0069',
  chicken: 'emoji_0143', курка: 'emoji_0143', курица: 'emoji_0143', hähnchen: 'emoji_0143',
  pollo: 'emoji_0143', poulet: 'emoji_0143', vištiena: 'emoji_0143',
  'куряча грудка': 'emoji_0143', 'куриная грудка': 'emoji_0143',
  pork: 'emoji_0006', свинина: 'emoji_0006', wieprzowina: 'emoji_0006',
  turkey: 'emoji_0143', індичка: 'emoji_0143', индейка: 'emoji_0143', truthahn: 'emoji_0143',
  duck: 'emoji_0300', качка: 'emoji_0300', утка: 'emoji_0300',
  lamb: 'emoji_0134', 'lamb chops': 'emoji_0134', 'lamb chop': 'emoji_0134', mutton: 'emoji_0134', баранина: 'emoji_0134',
  bacon: 'emoji_0082', бекон: 'emoji_0082',
  sausage: 'emoji_0427', ковбаса: 'emoji_0427', колбаса: 'emoji_0427', kiełbasa: 'emoji_0427', wurst: 'emoji_0427',
  ham: 'emoji_0337', шинка: 'emoji_0337', ветчина: 'emoji_0337', schinken: 'emoji_0337',
  jamón: 'emoji_0337', prosciutto: 'emoji_0398', jambon: 'emoji_0337', kumpis: 'emoji_0337',
  "м'ясо": 'emoji_0006', carne: 'emoji_0006', viande: 'emoji_0006',
  mięso: 'emoji_0006', fleisch: 'emoji_0006',
  фарш: 'emoji_0006', 'minced meat': 'emoji_0006', 'ground beef': 'emoji_0006',

  // ── Fish / Seafood — visually verified IDs ──
  fish: 'emoji_0096', риба: 'emoji_0096', рыба: 'emoji_0096', ryba: 'emoji_0096', fisch: 'emoji_0096',
  pescado: 'emoji_0096', pesce: 'emoji_0096', poisson: 'emoji_0096', žuvis: 'emoji_0096',
  salmon: 'emoji_0168', лосось: 'emoji_0168', łosoś: 'emoji_0168', lachs: 'emoji_0168', saumon: 'emoji_0168',
  tuna: 'emoji_0117', тунець: 'emoji_0117', тунец: 'emoji_0117',
  shrimp: 'emoji_0076', prawn: 'emoji_0076', креветки: 'emoji_0076', krewetki: 'emoji_0076',
  lobster: 'emoji_0092', омар: 'emoji_0092',
  crab: 'emoji_0061', краб: 'emoji_0061',
  seafood: 'emoji_0096', морепродукт: 'emoji_0096',
  sushi: 'emoji_0148', суші: 'emoji_0148', суши: 'emoji_0148',
  oyster: 'emoji_0132', mussel: 'emoji_0369', мідії: 'emoji_0369', устриці: 'emoji_0132',

  // ── Dairy — visually verified IDs ──
  milk: 'emoji_0031', молоко: 'emoji_0031', lapte: 'emoji_0031', mleko: 'emoji_0031', milch: 'emoji_0031',
  leche: 'emoji_0031', latte: 'emoji_0031', lait: 'emoji_0031', pienas: 'emoji_0031',
  cheese: 'emoji_0156', сир: 'emoji_0156', сыр: 'emoji_0156', ser: 'emoji_0156', käse: 'emoji_0156',
  queso: 'emoji_0156', formaggio: 'emoji_0156', fromage: 'emoji_0156', sūris: 'emoji_0156',
  mozzarella: 'emoji_0072', cheddar: 'emoji_0174', parmesan: 'emoji_0174', пармезан: 'emoji_0174',
  feta: 'emoji_0039', brie: 'emoji_0099', gouda: 'emoji_0156', ricotta: 'emoji_0419',
  // Burrata is a fresh mozzarella-family cheese — give it the dedicated white
  // fresh-cheese asset so the exact "burrata" name never falls through to the
  // generic cheese emoji (🧀 → emoji_0156).
  burrata: 'emoji_0072', буррата: 'emoji_0072',
  yogurt: 'emoji_0150', yoghurt: 'emoji_0150', йогурт: 'emoji_0150', jogurt: 'emoji_0150', joghurt: 'emoji_0150',
  butter: 'emoji_0001', масло: 'emoji_0001', unt: 'emoji_0001', masło: 'emoji_0001',
  beurre: 'emoji_0001', burro: 'emoji_0001', sviestas: 'emoji_0001',
  smør: 'emoji_0001', smör: 'emoji_0001', boter: 'emoji_0001', manteiga: 'emoji_0001',
  'peanut butter': 'emoji_0084', peanutbutter: 'emoji_0084', buttermilk: 'emoji_0263',
  cream: 'emoji_0288', вершки: 'emoji_0288', сметана: 'emoji_0442', сливки: 'emoji_0288',
  sahne: 'emoji_0031', nata: 'emoji_0031', panna: 'emoji_0031', crème: 'emoji_0031',
  kefir: 'emoji_0031', кефір: 'emoji_0031', кефир: 'emoji_0031',
  egg: 'emoji_0195', eggs: 'emoji_0195', uovo: 'emoji_0195', uova: 'emoji_0195',
  яйце: 'emoji_0195', яйця: 'emoji_0195', яйцо: 'emoji_0195', яйца: 'emoji_0195',
  jajko: 'emoji_0195', jajka: 'emoji_0195', ei: 'emoji_0195', eier: 'emoji_0195', eieren: 'emoji_0195',
  huevo: 'emoji_0195', huevos: 'emoji_0195', kiaušinis: 'emoji_0195', kiaušiniai: 'emoji_0195',
  muna: 'emoji_0195', munat: 'emoji_0195', kananmuna: 'emoji_0195', kananmunat: 'emoji_0195',
  æg: 'emoji_0195', ägg: 'emoji_0195', ovos: 'emoji_0195',
  ouă: 'emoji_0195', oua: 'emoji_0195', oeuf: 'emoji_0195', oeufs: 'emoji_0195', œuf: 'emoji_0195', œufs: 'emoji_0195',
  творог: 'emoji_0403', twaróg: 'emoji_0403', quark: 'emoji_0403', varškė: 'emoji_0403',

  // ── Drinks — visually verified IDs ──
  coffee: 'emoji_0089', кава: 'emoji_0089', кофе: 'emoji_0089', kawa: 'emoji_0089', kaffee: 'emoji_0089',
  café: 'emoji_0089', caffè: 'emoji_0089', kava: 'emoji_0089',
  tea: 'emoji_0161', чай: 'emoji_0161', herbata: 'emoji_0161', tee: 'emoji_0161',
  té: 'emoji_0161', tè: 'emoji_0161', thé: 'emoji_0161', arbata: 'emoji_0161',
  juice: 'emoji_0104', сік: 'emoji_0104', сок: 'emoji_0104', sok: 'emoji_0104', saft: 'emoji_0104',
  zumo: 'emoji_0104', succo: 'emoji_0104', jus: 'emoji_0104', sultys: 'emoji_0104',
  water: 'emoji_0467', вода: 'emoji_0467', woda: 'emoji_0467', wasser: 'emoji_0467',
  agua: 'emoji_0467', acqua: 'emoji_0467', eau: 'emoji_0467', vanduo: 'emoji_0467',
  wine: 'emoji_0474', вино: 'emoji_0474', vin: 'emoji_0474', wino: 'emoji_0474', wein: 'emoji_0474',
  beer: 'emoji_0027', пиво: 'emoji_0027', piwo: 'emoji_0027', bier: 'emoji_0027',
  cerveza: 'emoji_0027', birra: 'emoji_0027', bière: 'emoji_0027', alus: 'emoji_0027',
  soda: 'emoji_0441', cola: 'emoji_0441', кола: 'emoji_0441', газировка: 'emoji_0441',
  drink: 'emoji_0104', champagne: 'emoji_0171', шампанське: 'emoji_0171', шампанское: 'emoji_0171',

  // ── Fast food — visually verified IDs ──
  burger: 'emoji_0122', hamburger: 'emoji_0122', бургер: 'emoji_0122',
  pizza: 'emoji_0080', піца: 'emoji_0080', пицца: 'emoji_0080',
  fries: 'emoji_0165', 'french fries': 'emoji_0165', 'картопля фрі': 'emoji_0165',
  'hot dog': 'emoji_0024', hotdog: 'emoji_0024', хотдог: 'emoji_0024',
  taco: 'emoji_0137', burrito: 'emoji_0032',
  sandwich: 'emoji_0067', сендвіч: 'emoji_0067', бутерброд: 'emoji_0067',
  wrap: 'emoji_0215', kebab: 'emoji_0005',
  dumplings: 'emoji_0011', вареники: 'emoji_0011', пельмені: 'emoji_0011', пельмени: 'emoji_0011',

  // ── Desserts — visually verified IDs ──
  cake: 'emoji_0023', торт: 'emoji_0023', ciasto: 'emoji_0023', kuchen: 'emoji_0023',
  pastel: 'emoji_0023', torta: 'emoji_0023', gâteau: 'emoji_0023', pyragas: 'emoji_0023',
  cupcake: 'emoji_0048', кекс: 'emoji_0048', маффін: 'emoji_0048',
  donut: 'emoji_0212', doughnut: 'emoji_0212', пончик: 'emoji_0212',
  cookie: 'emoji_0002', cookies: 'emoji_0002', печиво: 'emoji_0002', печенье: 'emoji_0002',
  biscuit: 'emoji_0002', biscuits: 'emoji_0002', ciastka: 'emoji_0002', kekse: 'emoji_0002',
  galletas: 'emoji_0002', biscotti: 'emoji_0002', sausainiai: 'emoji_0002',
  pie: 'emoji_0211', pastry: 'emoji_0073', dessert: 'emoji_0023',
  croissant: 'emoji_0291', круасан: 'emoji_0291', круассан: 'emoji_0291',
  muffin: 'emoji_0048', pancake: 'emoji_0064', млинці: 'emoji_0064', блины: 'emoji_0064',
  waffle: 'emoji_0138', вафлі: 'emoji_0138', вафли: 'emoji_0138',
  pretzel: 'emoji_0397',

  // ── Sweets — visually verified IDs ──
  chocolate: 'emoji_0019', шоколад: 'emoji_0019', ciocolată: 'emoji_0019', czekolada: 'emoji_0019',
  schokolade: 'emoji_0019', chocolat: 'emoji_0019', šokoladas: 'emoji_0019',
  cocoa: 'emoji_0343', cacao: 'emoji_0343', какао: 'emoji_0343',
  candy: 'emoji_0109', цукерки: 'emoji_0109', конфеты: 'emoji_0109', cukierki: 'emoji_0109',
  caramelos: 'emoji_0109', bonbons: 'emoji_0109', saldainiai: 'emoji_0109',
  sweet: 'emoji_0109', sweets: 'emoji_0109',
  honey: 'emoji_0052', мед: 'emoji_0052', miere: 'emoji_0052', miód: 'emoji_0052', honig: 'emoji_0052',
  miel: 'emoji_0052', miele: 'emoji_0052', medus: 'emoji_0052',
  jam: 'emoji_0139', варення: 'emoji_0139', варенье: 'emoji_0139', джем: 'emoji_0139',
  nutella: 'emoji_0019', нутелла: 'emoji_0019',

  // ── Grains — visually verified IDs ──
  bread: 'emoji_0256', хліб: 'emoji_0256', хлеб: 'emoji_0256', chleb: 'emoji_0256', brot: 'emoji_0256',
  pan: 'emoji_0256', pane: 'emoji_0256', pain: 'emoji_0256', duona: 'emoji_0256',
  rice: 'emoji_0038', рис: 'emoji_0038', ryż: 'emoji_0038', reis: 'emoji_0038',
  arroz: 'emoji_0038', riso: 'emoji_0038', riz: 'emoji_0038', ryžiai: 'emoji_0038',
  pasta: 'emoji_0068', макарони: 'emoji_0068', макароны: 'emoji_0068', makaron: 'emoji_0068',
  nudeln: 'emoji_0068', makaronai: 'emoji_0068',
  noodle: 'emoji_0078', noodles: 'emoji_0078', spaghetti: 'emoji_0091', penne: 'emoji_0387',
  ramen: 'emoji_0410', рамен: 'emoji_0410', lasagna: 'emoji_0355', лазанья: 'emoji_0355',
  cereal: 'emoji_0268', oats: 'emoji_0120', oatmeal: 'emoji_0120',
  вівсянка: 'emoji_0120', овсянка: 'emoji_0120', haferflocken: 'emoji_0120',
  flour: 'emoji_0120', борошно: 'emoji_0120', мука: 'emoji_0120', mehl: 'emoji_0120',
  harina: 'emoji_0120', farina: 'emoji_0120', farine: 'emoji_0120', miltai: 'emoji_0120',
  grain: 'emoji_0120', bagel: 'emoji_0062',
  popcorn: 'emoji_0223', попкорн: 'emoji_0223',
  crackers: 'emoji_0284', крекери: 'emoji_0284', крекеры: 'emoji_0284',
  couscous: 'emoji_0283', кускус: 'emoji_0283', semolina: 'emoji_0182', манка: 'emoji_0182', bulgur: 'emoji_0262', булгур: 'emoji_0262',

  // ── Pantry — visually verified IDs ──
  oil: 'emoji_0101', олія: 'emoji_0101', olivenöl: 'emoji_0101',
  'olive oil': 'emoji_0101', 'оливкова олія': 'emoji_0101', 'оливковое масло': 'emoji_0101',
  'alyvuogių aliejus': 'emoji_0101', 'oliwa z oliwek': 'emoji_0101',
  // Named in full it starts with the word for vegetables, so without these a
  // bottle of oil was drawn as a bunch of greens.
  'vegetable oil': 'emoji_0101', 'рослинна олія': 'emoji_0101', 'растительное масло': 'emoji_0101',
  'ulei vegetal': 'emoji_0101', 'olej roślinny': 'emoji_0101', pflanzenöl: 'emoji_0101', 'aceite vegetal': 'emoji_0101',
  'olio vegetale': 'emoji_0101', 'huile végétale': 'emoji_0101', 'augalinis aliejus': 'emoji_0101',
  'plantaardige olie': 'emoji_0101', vegetabilisk: 'emoji_0101', 'vegetabilsk olie': 'emoji_0101',
  kasviöljy: 'emoji_0101', 'óleo vegetal': 'emoji_0101',
  vinegar: 'emoji_0088', оцет: 'emoji_0088', уксус: 'emoji_0088',
  // Rice vinegar is vinegar, not rice (18 Nov 2026).
  'rice vinegar': 'emoji_0088', 'rice wine vinegar': 'emoji_0088', 'рисовий оцет': 'emoji_0088', 'рисовый уксус': 'emoji_0088', 'reisessig': 'emoji_0088', 'vinaigre de riz': 'emoji_0088', 'vinagre de arroz': 'emoji_0088', 'aceto di riso': 'emoji_0088', 'rijstazijn': 'emoji_0088', 'ocet ryżowy': 'emoji_0088', 'ryžių actas': 'emoji_0088', 'risvinäger': 'emoji_0088', 'riseddike': 'emoji_0088', 'riisietikka': 'emoji_0088', 'oțet de orez': 'emoji_0088',
  sauce: 'emoji_0110', соус: 'emoji_0110', sos: 'emoji_0110', salsa: 'emoji_0110',
  'hot sauce': 'emoji_0178', 'chili sauce': 'emoji_0178', 'chilli sauce': 'emoji_0178', sriracha: 'emoji_0178', 'гострий соус': 'emoji_0178', 'острый соус': 'emoji_0178',
  ketchup: 'emoji_0173', кетчуп: 'emoji_0173',
  mustard: 'emoji_0029', гірчиця: 'emoji_0029', горчица: 'emoji_0029', senf: 'emoji_0029',
  mayonnaise: 'emoji_0081', mayo: 'emoji_0081', майонез: 'emoji_0081',
  spice: 'emoji_0205', spices: 'emoji_0205', спеції: 'emoji_0205', специи: 'emoji_0205', przyprawy: 'emoji_0205',
  salt: 'emoji_0210', сіль: 'emoji_0210', соль: 'emoji_0210', sól: 'emoji_0210', salz: 'emoji_0210',
  // Ground pepper is a shaker of seasoning, not a vegetable. Named in full it
  // still ends in the word for pepper, so without these it falls through to the
  // bell pepper below and a jar of the spice is drawn as a whole red pepper.
  'black pepper': 'emoji_0205', 'ground pepper': 'emoji_0205',
  'чорний перець': 'emoji_0205', 'чёрный перец': 'emoji_0205', 'черный перец': 'emoji_0205',
  'czarny pieprz': 'emoji_0205', 'schwarzer pfeffer': 'emoji_0205',
  'pimienta negra': 'emoji_0205', 'pepe nero': 'emoji_0205', 'poivre noir': 'emoji_0205',
  'piper negru': 'emoji_0205', 'juodieji pipirai': 'emoji_0205', 'zwarte peper': 'emoji_0205',
  svartpeppar: 'emoji_0205', 'sort peber': 'emoji_0205', mustapippuri: 'emoji_0205',
  'pimenta preta': 'emoji_0205', 'pimenta do reino': 'emoji_0205',
  // 14 Dec 2026: emoji_0175 is a dessert glass; emoji_0163 is a pile of white sugar.
  sugar: 'emoji_0163', цукор: 'emoji_0163', сахар: 'emoji_0163', zucker: 'emoji_0163',
  can: 'emoji_0114', canned: 'emoji_0114', консерви: 'emoji_0114', консервы: 'emoji_0114',
  jar: 'emoji_0153',
  soup: 'emoji_0037', суп: 'emoji_0037', zupa: 'emoji_0037', suppe: 'emoji_0037',
  sopa: 'emoji_0037', zuppa: 'emoji_0037', soupe: 'emoji_0037', sriuba: 'emoji_0037',
  broth: 'emoji_0037',
  nut: 'emoji_0373', nuts: 'emoji_0373', горіхи: 'emoji_0373', орехи: 'emoji_0373', orzechy: 'emoji_0373',
  nüsse: 'emoji_0085', nueces: 'emoji_0085', noci: 'emoji_0085', noix: 'emoji_0085', riešutai: 'emoji_0085',
  peanut: 'emoji_0384', peanuts: 'emoji_0384', арахіс: 'emoji_0384', арахис: 'emoji_0384',
  almonds: 'emoji_0085', мигдаль: 'emoji_0085', миндаль: 'emoji_0085',
  bean: 'emoji_0022', beans: 'emoji_0022', квасоля: 'emoji_0022', фасоль: 'emoji_0022',
  lentil: 'emoji_0358', lentils: 'emoji_0358',
  olive: 'emoji_0376', olives: 'emoji_0376', оливки: 'emoji_0376',

  // ── Kitchen — visually verified IDs ──
  plate: 'emoji_0217', bowl: 'emoji_0037', pot: 'emoji_0114',
  fork: 'emoji_0001', knife: 'emoji_0095', spoon: 'emoji_0001',
  kitchen: 'emoji_0001', bottle: 'emoji_0031', 'соєвий соус': 'emoji_0171', 'соевый соус': 'emoji_0171',

  // ── Misc — visually verified IDs ──
  box: 'emoji_0035', package: 'emoji_0035',
  ice: 'emoji_0059', frozen: 'emoji_0059',
  plant: 'emoji_0045',
  chips: 'emoji_0121', чіпси: 'emoji_0121', чипсы: 'emoji_0121', chipsy: 'emoji_0121',
  'ice cream': 'emoji_0015', морозиво: 'emoji_0015', мороженое: 'emoji_0015', lody: 'emoji_0015',
  helado: 'emoji_0015', gelato: 'emoji_0015', glace: 'emoji_0015', ledai: 'emoji_0015',
  popsicle: 'emoji_0083', 'ice cream bar': 'emoji_0083', ескімо: 'emoji_0083', эскимо: 'emoji_0083',
  tofu: 'emoji_0039', тофу: 'emoji_0039',
  stew: 'emoji_0037', curry: 'emoji_0037', карі: 'emoji_0037', карри: 'emoji_0037',
  meal: 'emoji_0018', leftovers: 'emoji_0018',
  casserole: 'emoji_0037',
  basil: 'emoji_0025', базилік: 'emoji_0025', базилик: 'emoji_0025', basilikum: 'emoji_0025',
  oregano: 'emoji_0045', орегано: 'emoji_0045',
  cinnamon: 'emoji_0045', кориця: 'emoji_0045', корица: 'emoji_0045', zimt: 'emoji_0045',

  // ── Flatbread / Pita ──
  flatbread: 'emoji_0073', лаваш: 'emoji_0073', піта: 'emoji_0073', пита: 'emoji_0073',
  pita: 'emoji_0073', naan: 'emoji_0370', tortilla: 'emoji_0071',

  // ── Falafel ──
  falafel: 'emoji_0189', фалафель: 'emoji_0189',

  // ── Custard / Pudding ──
  custard: 'emoji_0208', pudding: 'emoji_0208', flan: 'emoji_0208',
  пудинг: 'emoji_0208', крем: 'emoji_0208',

  // ── Cocktails / Spirits ──
  cocktail: 'emoji_0027', коктейль: 'emoji_0027',
  whiskey: 'emoji_0027', whisky: 'emoji_0027', віскі: 'emoji_0027', виски: 'emoji_0027',
  rum: 'emoji_0423', vodka: 'emoji_0027', горілка: 'emoji_0027', водка: 'emoji_0027',
  liquor: 'emoji_0027', spirit: 'emoji_0027', spirits: 'emoji_0027',

  // ── Shopping / Misc ──
  groceries: 'emoji_0198', продукти: 'emoji_0198', продукты: 'emoji_0198',

  // ── Products the catalog owns an asset for, written the way a recipe or a
  // shopping list writes them: plurals, adjective forms and the base word a
  // dictionary lists. The catalog stores one canonical name per language
  // ("Білок", "Вівсянка"), so "Яєчні білки" or "Овес" reached no key at all and
  // rendered the generic box. Every app language is covered so the same product
  // shows the same picture regardless of the language it was written in. ──

  // Egg white
  'яєчний білок': 'emoji_0301', 'яєчні білки': 'emoji_0301', 'білок яйця': 'emoji_0301',
  'білки яєць': 'emoji_0301', білок: 'emoji_0301', білки: 'emoji_0301',
  'яичный белок': 'emoji_0301', 'яичные белки': 'emoji_0301', 'белок яйца': 'emoji_0301',
  'белки яиц': 'emoji_0301', белок: 'emoji_0301', белки: 'emoji_0301',
  'albuș de ou': 'emoji_0301', 'albușuri de ou': 'emoji_0301', albuș: 'emoji_0301', albușuri: 'emoji_0301',
  'białko jaja': 'emoji_0301', 'białka jaj': 'emoji_0301', 'białko jajka': 'emoji_0301', 'białka jajek': 'emoji_0301',
  eiweiß: 'emoji_0301', eiweiss: 'emoji_0301', eiweiße: 'emoji_0301', eiklar: 'emoji_0301',
  'clara de huevo': 'emoji_0301', 'claras de huevo': 'emoji_0301',
  albume: 'emoji_0301', albumi: 'emoji_0301', "albume d'uovo": 'emoji_0301', "albumi d'uovo": 'emoji_0301',
  "blanc d'œuf": 'emoji_0301', "blancs d'œufs": 'emoji_0301', "blanc d'oeuf": 'emoji_0301', "blancs d'oeufs": 'emoji_0301',
  'kiaušinio baltymas': 'emoji_0301', 'kiaušinių baltymai': 'emoji_0301',
  eiwit: 'emoji_0301', eiwitten: 'emoji_0301',
  äggvita: 'emoji_0301', äggvitor: 'emoji_0301', æggehvide: 'emoji_0301', æggehvider: 'emoji_0301',
  munanvalkuainen: 'emoji_0301', munanvalkuaiset: 'emoji_0301', valkuainen: 'emoji_0301', valkuaiset: 'emoji_0301',
  'clara de ovo': 'emoji_0301', 'claras de ovo': 'emoji_0301',

  // Egg yolk — no dedicated asset, so it uses the egg, exactly like "egg yolk" does.
  жовток: 'emoji_0195', жовтки: 'emoji_0195', 'яєчний жовток': 'emoji_0195', 'яєчні жовтки': 'emoji_0195',
  желток: 'emoji_0195', желтки: 'emoji_0195', 'яичный желток': 'emoji_0195', 'яичные желтки': 'emoji_0195',
  gălbenuș: 'emoji_0195', gălbenușuri: 'emoji_0195',
  żółtko: 'emoji_0195', żółtka: 'emoji_0195',
  eigelb: 'emoji_0195', eidotter: 'emoji_0195', dotter: 'emoji_0195',
  'yema de huevo': 'emoji_0195', 'yemas de huevo': 'emoji_0195',
  tuorlo: 'emoji_0195', tuorli: 'emoji_0195',
  "jaune d'œuf": 'emoji_0195', "jaunes d'œufs": 'emoji_0195', "jaune d'oeuf": 'emoji_0195', "jaunes d'oeufs": 'emoji_0195',
  'kiaušinio trynys': 'emoji_0195', 'kiaušinių tryniai': 'emoji_0195', trynys: 'emoji_0195', tryniai: 'emoji_0195',
  eigeel: 'emoji_0195', eidooier: 'emoji_0195', dooier: 'emoji_0195',
  äggula: 'emoji_0195', äggulor: 'emoji_0195', æggeblomme: 'emoji_0195', æggeblommer: 'emoji_0195',
  munankeltuainen: 'emoji_0195', munankeltuaiset: 'emoji_0195', keltuainen: 'emoji_0195', keltuaiset: 'emoji_0195',
  'gema de ovo': 'emoji_0195', 'gemas de ovo': 'emoji_0195',

  // Berries — one unnamed berry, same picture as the English "berries".
  berry: 'emoji_0098',
  ягода: 'emoji_0098', ягоди: 'emoji_0098', ягоды: 'emoji_0098',
  'fructe de pădure': 'emoji_0098', jagoda: 'emoji_0098', jagody: 'emoji_0098',
  'owoce jagodowe': 'emoji_0098', beere: 'emoji_0098', beeren: 'emoji_0098',
  baya: 'emoji_0098', bayas: 'emoji_0098', 'frutos rojos': 'emoji_0098', 'frutos del bosque': 'emoji_0098',
  bacca: 'emoji_0098', bacche: 'emoji_0098', 'frutti di bosco': 'emoji_0098',
  baie: 'emoji_0098', baies: 'emoji_0098', 'fruits rouges': 'emoji_0098', 'fruits des bois': 'emoji_0098',
  uoga: 'emoji_0098', uogos: 'emoji_0098', bes: 'emoji_0098', bessen: 'emoji_0098',
  bär: 'emoji_0098', bær: 'emoji_0098', marja: 'emoji_0098', marjat: 'emoji_0098',
  baga: 'emoji_0098', bagas: 'emoji_0098', 'frutos vermelhos': 'emoji_0098', 'frutas vermelhas': 'emoji_0098',

  // Assorted berries — the mixed-berry asset, not one berry standing for all.
  'mixed berries': 'emoji_0312', 'mixed berry': 'emoji_0312', 'assorted berries': 'emoji_0312', 'berry mix': 'emoji_0312',
  'ягоди асорті': 'emoji_0312', 'ягідна суміш': 'emoji_0312', 'суміш ягід': 'emoji_0312', 'заморожені ягоди': 'emoji_0312',
  'змішані ягоди': 'emoji_0312',
  'ягоды ассорти': 'emoji_0312', 'ягодная смесь': 'emoji_0312', 'смесь ягод': 'emoji_0312', 'замороженные ягоды': 'emoji_0312',
  'смешанные ягоды': 'emoji_0312',
  'amestec de fructe de pădure': 'emoji_0312', 'mix de fructe de pădure': 'emoji_0312',
  'mieszanka jagód': 'emoji_0312', 'mieszanka owoców jagodowych': 'emoji_0312',
  beerenmischung: 'emoji_0312', beerenmix: 'emoji_0312', 'gemischte beeren': 'emoji_0312',
  'mezcla de frutos rojos': 'emoji_0312', 'frutos rojos variados': 'emoji_0312',
  'frutti di bosco misti': 'emoji_0312', 'misto di frutti di bosco': 'emoji_0312',
  'mélange de fruits rouges': 'emoji_0312', 'fruits rouges mélangés': 'emoji_0312',
  'uogų mišinys': 'emoji_0312', 'gemengde bessen': 'emoji_0312', bessenmix: 'emoji_0312',
  'blandade bär': 'emoji_0312', bärmix: 'emoji_0312', 'blandede bær': 'emoji_0312', bærmix: 'emoji_0312',
  marjasekoitus: 'emoji_0312', sekamarjat: 'emoji_0312',
  'mistura de frutos vermelhos': 'emoji_0312', 'frutos vermelhos variados': 'emoji_0312',

  // Quark — the Cyrillic spelling of the German product, next to "творог".
  кварк: 'emoji_0403',

  // Oats — the grain itself, next to the porridge/flakes names already listed.
  oat: 'emoji_0120', 'oat flakes': 'emoji_0120', oatflakes: 'emoji_0120',
  овес: 'emoji_0120', овёс: 'emoji_0120', вівса: 'emoji_0120', овса: 'emoji_0120',
  owies: 'emoji_0120', owsa: 'emoji_0120', hafer: 'emoji_0120',

  // Peppers in the plural, which is how a recipe asks for more than one.
  перці: 'emoji_0190', перцы: 'emoji_0190',

  // ── Holo Emoji product assets (generated from the emoji picker labels so
  // in-app name resolution reaches every dedicated product asset) ──
  'air freshener': 'emoji_0233',
  'air fresheners': 'emoji_0233',
  'all-purpose cleaner': 'emoji_0234',
  'all-purpose cleaners': 'emoji_0234',
  'almond milk': 'emoji_0235',
  'almond milks': 'emoji_0235',
  'aluminum foil': 'emoji_0236',
  'aluminum foils': 'emoji_0236',
  amaranth: 'emoji_0237',
  amaranths: 'emoji_0237',
  'apple juice': 'emoji_0238',
  'apple juices': 'emoji_0238',
  apricot: 'emoji_0239',
  apricots: 'emoji_0239',
  artichoke: 'emoji_0240',
  artichokes: 'emoji_0240',
  arugula: 'emoji_0241',
  arugulas: 'emoji_0241',
  asparagus: 'emoji_0242',
  'baby wipe': 'emoji_0243',
  'baby wipes': 'emoji_0243',
  'baking paper': 'emoji_0244',
  'baking papers': 'emoji_0244',
  barley: 'emoji_0245',
  barleys: 'emoji_0245',
  'basmati rice': 'emoji_0246',
  'basmati rices': 'emoji_0246',
  batteries: 'emoji_0247',
  battery: 'emoji_0247',
  'black bean': 'emoji_0248',
  'black beans': 'emoji_0248',
  'black tea': 'emoji_0249',
  'black teas': 'emoji_0249',
  blackberries: 'emoji_0250',
  blackberry: 'emoji_0250',
  bleach: 'emoji_0251',
  bleaches: 'emoji_0251',
  'blue cheese': 'emoji_0252',
  'blue cheeses': 'emoji_0252',
  'bok choy': 'emoji_0254',
  'bok choys': 'emoji_0254',
  'brazil nut': 'emoji_0255',
  'brazil nuts': 'emoji_0255',
  breadcrumb: 'emoji_0257',
  breadcrumbs: 'emoji_0257',
  bresaola: 'emoji_0258',
  bresaolas: 'emoji_0258',
  brioche: 'emoji_0259',
  brioches: 'emoji_0259',
  'brown rice': 'emoji_0260',
  'brown rices': 'emoji_0260',
  'brussels sprouts': 'emoji_0261',
  camembert: 'emoji_0264',
  camemberts: 'emoji_0264',
  cashew: 'emoji_0265',
  cashews: 'emoji_0265',
  cauliflower: 'emoji_0266',
  cauliflowers: 'emoji_0266',
  caviar: 'emoji_0267',
  caviars: 'emoji_0267',
  'chamomile tea': 'emoji_0269',
  'chamomile teas': 'emoji_0269',
  'cherry tomatoe': 'emoji_0270',
  'cherry tomatoes': 'emoji_0270',
  'chia seed': 'emoji_0271',
  'chia seeds': 'emoji_0271',
  'chicken thigh': 'emoji_0272',
  'chicken thighs': 'emoji_0272',
  chickpea: 'emoji_0273',
  chickpeas: 'emoji_0273',
  chorizo: 'emoji_0274',
  chorizoes: 'emoji_0274',
  ciabatta: 'emoji_0275',
  ciabattas: 'emoji_0275',
  clam: 'emoji_0276',
  clams: 'emoji_0276',
  'cling film': 'emoji_0277',
  'cling films': 'emoji_0277',
  'coconut oil': 'emoji_0278',
  'coconut oils': 'emoji_0278',
  'coconut water': 'emoji_0279',
  'coconut waters': 'emoji_0279',
  conditioner: 'emoji_0280',
  conditioners: 'emoji_0280',
  'cottage cheese': 'emoji_0281',
  'cottage cheeses': 'emoji_0281',
  'cotton pad': 'emoji_0282',
  'cotton pads': 'emoji_0282',
  cranberries: 'emoji_0285',
  cranberry: 'emoji_0285',
  'cranberry juice': 'emoji_0286',
  'cranberry juices': 'emoji_0286',
  'cream cheese': 'emoji_0287',
  'cream cheeses': 'emoji_0287',
  'crème fraîche': 'emoji_0289',
  'crème fraîches': 'emoji_0289',
  'cremini mushroom': 'emoji_0290',
  'cremini mushrooms': 'emoji_0290',
  currant: 'emoji_0292',
  currants: 'emoji_0292',
  date: 'emoji_0293',
  dates: 'emoji_0293',
  deodorant: 'emoji_0294',
  deodorants: 'emoji_0294',
  diaper: 'emoji_0295',
  diapers: 'emoji_0295',
  'dish soap': 'emoji_0296',
  'dish soaps': 'emoji_0296',
  'dishwasher tablet': 'emoji_0297',
  'dishwasher tablets': 'emoji_0297',
  'dragon fruit': 'emoji_0298',
  'dragon fruits': 'emoji_0298',
  'dried apricot': 'emoji_0299',
  'dried apricots': 'emoji_0299',
  'egg white': 'emoji_0301',
  'egg whites': 'emoji_0301',
  emmental: 'emoji_0302',
  emmentals: 'emoji_0302',
  endive: 'emoji_0303',
  endives: 'emoji_0303',
  'energy drink': 'emoji_0304',
  'energy drinks': 'emoji_0304',
  'fabric softener': 'emoji_0305',
  'fabric softeners': 'emoji_0305',
  farfalle: 'emoji_0306',
  farfalles: 'emoji_0306',
  farro: 'emoji_0307',
  farroes: 'emoji_0307',
  fennel: 'emoji_0308',
  fennels: 'emoji_0308',
  fig: 'emoji_0309',
  figs: 'emoji_0309',
  'flax seed': 'emoji_0310',
  'flax seeds': 'emoji_0310',
  focaccia: 'emoji_0311',
  focaccias: 'emoji_0311',
  'frozen berries': 'emoji_0312',
  'frozen berry': 'emoji_0312',
  'frozen chicken': 'emoji_0313',
  'frozen chickens': 'emoji_0313',
  'frozen fish': 'emoji_0314',
  'frozen fishes': 'emoji_0314',
  'frozen fruit': 'emoji_0315',
  'frozen fruits': 'emoji_0315',
  'frozen vegetable': 'emoji_0316',
  'frozen vegetables': 'emoji_0316',
  fusilli: 'emoji_0317',
  fusillis: 'emoji_0317',
  gnocchi: 'emoji_0318',
  gnocchis: 'emoji_0318',
  goose: 'emoji_0319',
  gooses: 'emoji_0319',
  gooseberries: 'emoji_0320',
  gooseberry: 'emoji_0320',
  'grape juice': 'emoji_0321',
  'grape juices': 'emoji_0321',
  grapefruit: 'emoji_0322',
  grapefruits: 'emoji_0322',
  'green apple': 'emoji_0323',
  'green apples': 'emoji_0323',
  'green bean': 'emoji_0324',
  'green beans': 'emoji_0324',
  'green bell pepper': 'emoji_0325',
  'green bell peppers': 'emoji_0325',
  'green grape': 'emoji_0326',
  'green grapes': 'emoji_0326',
  'ground chicken': 'emoji_0327',
  'ground chickens': 'emoji_0327',
  'ground pork': 'emoji_0328',
  'ground porks': 'emoji_0328',
  'ground turkey': 'emoji_0329',
  'ground turkeys': 'emoji_0329',
  gruyère: 'emoji_0330',
  gruyères: 'emoji_0330',
  guanciale: 'emoji_0331',
  guanciales: 'emoji_0331',
  guava: 'emoji_0332',
  guavas: 'emoji_0332',
  haddock: 'emoji_0333',
  haddocks: 'emoji_0333',
  'half and half': 'emoji_0334',
  'half and halfs': 'emoji_0334',
  halibut: 'emoji_0335',
  halibuts: 'emoji_0335',
  halloumi: 'emoji_0336',
  halloumis: 'emoji_0336',
  'hand soap': 'emoji_0338',
  'hand soaps': 'emoji_0338',
  hazelnut: 'emoji_0339',
  hazelnuts: 'emoji_0339',
  'heavy cream': 'emoji_0340',
  'heavy creams': 'emoji_0340',
  'hemp seed': 'emoji_0341',
  'hemp seeds': 'emoji_0341',
  'herbal tea': 'emoji_0342',
  'herbal teas': 'emoji_0342',
  'hot chocolate': 'emoji_0343',
  'hot chocolates': 'emoji_0343',
  'ice cube': 'emoji_0344',
  'ice cubes': 'emoji_0344',
  'iceberg lettuce': 'emoji_0345',
  'iceberg lettuces': 'emoji_0345',
  'iced coffee': 'emoji_0346',
  'iced coffees': 'emoji_0346',
  'iced tea': 'emoji_0347',
  'iced teas': 'emoji_0347',
  'instant coffee': 'emoji_0348',
  'instant coffees': 'emoji_0348',
  'jasmine rice': 'emoji_0349',
  'jasmine rices': 'emoji_0349',
  kale: 'emoji_0350',
  kales: 'emoji_0350',
  'kidney bean': 'emoji_0351',
  'kidney beans': 'emoji_0351',
  kohlrabi: 'emoji_0352',
  kohlrabis: 'emoji_0352',
  'lactose-free milk': 'emoji_0353',
  'lactose-free milks': 'emoji_0353',
  'lasagna sheet': 'emoji_0354',
  'lasagna sheets': 'emoji_0354',
  'laundry detergent': 'emoji_0356',
  'laundry detergents': 'emoji_0356',
  leek: 'emoji_0357',
  leeks: 'emoji_0357',
  'light bulb': 'emoji_0359',
  'light bulbs': 'emoji_0359',
  lime: 'emoji_0360',
  limes: 'emoji_0360',
  'liver pâté': 'emoji_0361',
  'liver pâtés': 'emoji_0361',
  lychee: 'emoji_0362',
  lychees: 'emoji_0362',
  'macadamia nut': 'emoji_0363',
  'macadamia nuts': 'emoji_0363',
  manchego: 'emoji_0364',
  manchegoes: 'emoji_0364',
  mascarpone: 'emoji_0365',
  mascarpones: 'emoji_0365',
  matcha: 'emoji_0366',
  matchas: 'emoji_0366',
  millet: 'emoji_0367',
  millets: 'emoji_0367',
  mortadella: 'emoji_0368',
  mortadellas: 'emoji_0368',
  napkin: 'emoji_0371',
  napkins: 'emoji_0371',
  nectarine: 'emoji_0372',
  nectarines: 'emoji_0372',
  'oat milk': 'emoji_0374',
  'oat milks': 'emoji_0374',
  octopus: 'emoji_0375',
  octopuses: 'emoji_0375',
  'orange juice': 'emoji_0377',
  'orange juices': 'emoji_0377',
  pancetta: 'emoji_0378',
  pancettas: 'emoji_0378',
  paneer: 'emoji_0379',
  paneers: 'emoji_0379',
  papaya: 'emoji_0380',
  papayas: 'emoji_0380',
  'paper towel': 'emoji_0381',
  'paper towels': 'emoji_0381',
  parsnip: 'emoji_0382',
  parsnips: 'emoji_0382',
  'passion fruit': 'emoji_0383',
  'passion fruits': 'emoji_0383',
  pecan: 'emoji_0385',
  pecans: 'emoji_0385',
  pecorino: 'emoji_0386',
  pecorinoes: 'emoji_0386',
  pepperoni: 'emoji_0388',
  pepperonis: 'emoji_0388',
  persimmon: 'emoji_0389',
  persimmons: 'emoji_0389',
  'pine nut': 'emoji_0390',
  'pine nuts': 'emoji_0390',
  'pineapple juice': 'emoji_0391',
  'pineapple juices': 'emoji_0391',
  pistachio: 'emoji_0392',
  pistachios: 'emoji_0392',
  polenta: 'emoji_0393',
  polentas: 'emoji_0393',
  pomegranate: 'emoji_0394',
  pomegranates: 'emoji_0394',
  'pork chop': 'emoji_0395',
  'pork chops': 'emoji_0395',
  'portobello mushroom': 'emoji_0396',
  'portobello mushrooms': 'emoji_0396',
  provolone: 'emoji_0399',
  provolones: 'emoji_0399',
  prune: 'emoji_0400',
  prunes: 'emoji_0400',
  'pumpkin seed': 'emoji_0401',
  'pumpkin seeds': 'emoji_0401',
  'quail egg': 'emoji_0402',
  'quail eggs': 'emoji_0402',
  quince: 'emoji_0404',
  quinces: 'emoji_0404',
  quinoa: 'emoji_0405',
  quinoas: 'emoji_0405',
  rabbit: 'emoji_0406',
  rabbits: 'emoji_0406',
  radish: 'emoji_0407',
  radishes: 'emoji_0407',
  rambutan: 'emoji_0409',
  rambutans: 'emoji_0409',
  ravioli: 'emoji_0412',
  raviolis: 'emoji_0412',
  razor: 'emoji_0413',
  razors: 'emoji_0413',
  'red grape': 'emoji_0414',
  'red grapes': 'emoji_0414',
  'red onion': 'emoji_0415',
  'red onions': 'emoji_0415',
  'red wine': 'emoji_0416',
  'red wines': 'emoji_0416',
  rib: 'emoji_0417',
  ribs: 'emoji_0417',
  'rice noodle': 'emoji_0418',
  'rice noodles': 'emoji_0418',
  rigatoni: 'emoji_0420',
  rigatonis: 'emoji_0420',
  'roma tomatoe': 'emoji_0421',
  'roma tomatoes': 'emoji_0421',
  'romaine lettuce': 'emoji_0422',
  'romaine lettuces': 'emoji_0422',
  'rye bread': 'emoji_0424',
  'rye breads': 'emoji_0424',
  salami: 'emoji_0425',
  salamis: 'emoji_0425',
  'sanitary pad': 'emoji_0426',
  'sanitary pads': 'emoji_0426',
  scallop: 'emoji_0428',
  scallops: 'emoji_0428',
  'sea bass': 'emoji_0429',
  'sea basses': 'emoji_0429',
  'semi-skimmed milk': 'emoji_0430',
  'semi-skimmed milks': 'emoji_0430',
  'serrano pepper': 'emoji_0431',
  'serrano peppers': 'emoji_0431',
  'sesame oil': 'emoji_0432',
  'sesame oils': 'emoji_0432',
  'sesame seed': 'emoji_0433',
  'sesame seeds': 'emoji_0433',
  shampoo: 'emoji_0434',
  shampooes: 'emoji_0434',
  'shower gel': 'emoji_0435',
  'shower gels': 'emoji_0435',
  'skim milk': 'emoji_0436',
  'skim milks': 'emoji_0436',
  skyr: 'emoji_0437',
  skyrs: 'emoji_0437',
  smoothie: 'emoji_0438',
  smoothies: 'emoji_0438',
  soap: 'emoji_0439',
  soaps: 'emoji_0439',
  soba: 'emoji_0440',
  sobas: 'emoji_0440',
  'sour cream': 'emoji_0442',
  'sour creams': 'emoji_0442',
  sourdough: 'emoji_0443',
  sourdoughs: 'emoji_0443',
  'sparkling water': 'emoji_0444',
  'sparkling waters': 'emoji_0444',
  sponge: 'emoji_0445',
  sponges: 'emoji_0445',
  'spring onion': 'emoji_0446',
  'spring onions': 'emoji_0446',
  squash: 'emoji_0447',
  squashes: 'emoji_0447',
  'star fruit': 'emoji_0448',
  'star fruits': 'emoji_0448',
  'sunflower oil': 'emoji_0449',
  'sunflower oils': 'emoji_0449',
  'sunflower seed': 'emoji_0450',
  'sunflower seeds': 'emoji_0450',
  swordfish: 'emoji_0451',
  swordfishes: 'emoji_0451',
  tahini: 'emoji_0452',
  tahinis: 'emoji_0452',
  tempeh: 'emoji_0453',
  tempehs: 'emoji_0453',
  tilapia: 'emoji_0454',
  tilapias: 'emoji_0454',
  tissue: 'emoji_0455',
  tissues: 'emoji_0455',
  'toilet paper': 'emoji_0456',
  'toilet papers': 'emoji_0456',
  'tomato juice': 'emoji_0457',
  'tomato juices': 'emoji_0457',
  toothbrush: 'emoji_0458',
  toothbrushes: 'emoji_0458',
  toothpaste: 'emoji_0459',
  toothpastes: 'emoji_0459',
  tortellini: 'emoji_0460',
  tortellinis: 'emoji_0460',
  'trash bag': 'emoji_0461',
  'trash bags': 'emoji_0461',
  turnip: 'emoji_0462',
  turnips: 'emoji_0462',
  udon: 'emoji_0463',
  udons: 'emoji_0463',
  veal: 'emoji_0464',
  veals: 'emoji_0464',
  venison: 'emoji_0465',
  venisons: 'emoji_0465',
  walnut: 'emoji_0466',
  walnuts: 'emoji_0466',
  watercress: 'emoji_0468',
  watercresses: 'emoji_0468',
  'white bread': 'emoji_0469',
  'white breads': 'emoji_0469',
  'white onion': 'emoji_0470',
  'white onions': 'emoji_0470',
  'white wine': 'emoji_0471',
  'white wines': 'emoji_0471',
  'whole wheat bread': 'emoji_0472',
  'whole wheat breads': 'emoji_0472',
  'whole wheat pasta': 'emoji_0473',
  'whole wheat pastas': 'emoji_0473',
  'yellow bell pepper': 'emoji_0475',
  'yellow bell peppers': 'emoji_0475',
  'ziplock bag': 'emoji_0476',
  'ziplock bags': 'emoji_0476',
};

// Default fallback emoji
const DEFAULT_HOLO_ID = 'emoji_0035'; // box

// ─── Public API ────────────────────────────────────────────────────────

/**
 * Get the Holo emoji asset ID from a Unicode emoji character.
 * Returns null if no mapping exists.
 */
// Cache for unicode → holo id resolution.
const _unicodeCache = new Map<string, string | null>();

export function getHoloIdFromUnicode(emoji: string): string | null {
  const cached = _unicodeCache.get(emoji);
  if (cached !== undefined) return cached;

  let result: string | null = null;
  // Direct lookup
  if (UNICODE_TO_HOLO[emoji]) {
    result = UNICODE_TO_HOLO[emoji];
  } else {
    // Try stripping variant selector U+FE0F (common mismatch source)
    const stripped = emoji.replace(/\uFE0F/g, '');
    if (stripped !== emoji && UNICODE_TO_HOLO[stripped]) {
      result = UNICODE_TO_HOLO[stripped];
    } else {
      // Try adding variant selector
      const withVariant = emoji + '\uFE0F';
      if (UNICODE_TO_HOLO[withVariant]) result = UNICODE_TO_HOLO[withVariant];
    }
  }

  _unicodeCache.set(emoji, result);
  return result;
}

// Pre-sorted keys for substring matching: longest first → most specific match wins.
// Prevents short keys like "sal" from matching "salmon", or "ham" from matching "champagne".
const _sortedHoloKeys = Object.keys(KEYWORD_TO_HOLO)
  .filter(k => k.length >= 3)
  .sort((a, b) => b.length - a.length);

// Multi-word keys ("sweet potato", "olive oil") checked as phrases before any
// single word can match, so "Sweet potato, canned" hits the vegetable and not
// the "sweet" → candy key.
const _sortedHoloPhraseKeys = _sortedHoloKeys.filter(k => k.includes(' '));

// Splits product names into words on spaces AND punctuation, so USDA-style
// names like "Sweet potato, canned" produce the word "potato" (not "potato,").
const WORD_SPLIT_RE = /[\s,.;:()[\]&/+!?'"]+/;

/**
 * True when `keyword` occurs in `text` starting at a word boundary.
 * Prevents mid-word false positives like "rote" (beet) inside "protein",
 * while keeping prefix matches for compounds ("apfel" in "apfelsaft").
 *
 * A keyword of four characters or fewer must cover a whole word. Such a prefix
 * names the product too rarely to be worth the misreads it invites — "salt" in
 * "salted caramel" put a salt shaker on a bag of sweets, and "egg", "ham", "can"
 * and "nut" sit one longer word away from the same mistake. `productIcons`
 * guards its own substring pass with this exact rule.
 */
function containsAtWordStart(text: string, keyword: string): boolean {
  const wholeWordOnly = keyword.length <= 4;
  let idx = text.indexOf(keyword);
  while (idx !== -1) {
    if (idx === 0 || WORD_SPLIT_RE.test(text[idx - 1])) {
      if (!wholeWordOnly) return true;
      const next = text[idx + keyword.length];
      if (next === undefined || WORD_SPLIT_RE.test(next)) return true;
    }
    idx = text.indexOf(keyword, idx + 1);
  }
  return false;
}

/**
 * Every key below is written with the typewriter apostrophe, while phones and
 * the models that write recipes produce the typographic one. Without this,
 * "flocons d’avoine" and "м’ята" miss keys that are spelled identically apart
 * from that character, in every language that uses an apostrophe.
 */
export function normalizeApostrophes(s: string): string {
  return s.replace(/[\u2018\u2019\u02BC\u02BB\u00B4`]/g, "'");
}

/**
 * Remove diacritics/accents so accented product names in any language match
 * regardless of how they are typed (e.g. "łosoś" → "losos", "măr" → "mar").
 */
function stripHoloDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Accent-insensitive keyword map + sorted keys (built once).
const _strippedHoloMap: Record<string, string> = (() => {
  const m: Record<string, string> = {};
  for (const key of Object.keys(KEYWORD_TO_HOLO)) {
    const sk = stripHoloDiacritics(key);
    if (!(sk in m)) m[sk] = KEYWORD_TO_HOLO[key];
  }
  return m;
})();
const _strippedSortedHoloKeys = _sortedHoloKeys.map(k => ({ key: k, stripped: stripHoloDiacritics(k) }));

// Cache for keyword → holo id resolution.
const _keywordCache = new Map<string, string | null>();

/**
 * Get the Holo emoji asset ID from a product name keyword.
 * Tries exact match first, then word match, then substring (longest first),
 * then an accent-insensitive retry across all languages.
 */
/** The ice-cubes asset: what "frozen" alone maps to. */
const ICE_ASSET = 'emoji_0059';

export function getHoloIdFromKeyword(name: string): string | null {
  const lower = normalizeApostrophes(name.toLowerCase().trim());
  const cached = _keywordCache.get(lower);
  if (cached !== undefined) return cached;

  let result = resolveHoloKeyword(lower);
  // B1.3 (8 Oct): "Frozen shrimp" is shrimp. When the storage word won the
  // match, look the product up without it; dedicated "frozen …" assets
  // (frozen berries, frozen fish, …) are phrase matches and never land here.
  if (result === ICE_ASSET) {
    const rest = stripStorageModifiers(lower);
    if (rest && rest !== lower) result = resolveHoloKeyword(rest) ?? result;
  }
  if (_keywordCache.size > 5000) _keywordCache.clear();
  _keywordCache.set(lower, result);
  return result;
}

function resolveHoloKeyword(lower: string): string | null {
  // 1. Exact match
  if (KEYWORD_TO_HOLO[lower]) return KEYWORD_TO_HOLO[lower];

  // 2. Multi-word phrase match (most specific, longest first)
  for (const keyword of _sortedHoloPhraseKeys) {
    if (containsAtWordStart(lower, keyword)) return KEYWORD_TO_HOLO[keyword];
  }

  // 3. Match individual words from the name (reliable exact-word matches)
  const words = lower.split(WORD_SPLIT_RE);
  for (const word of words) {
    if (word.length >= 2 && KEYWORD_TO_HOLO[word]) {
      return KEYWORD_TO_HOLO[word];
    }
  }

  // 4. Substring match anchored at a word start: longest keyword first
  for (const keyword of _sortedHoloKeys) {
    if (containsAtWordStart(lower, keyword)) {
      return KEYWORD_TO_HOLO[keyword];
    }
  }

  // 5. Accent-insensitive retry (handles diacritics across all languages)
  const stripped = stripHoloDiacritics(lower);
  if (stripped !== lower) {
    if (_strippedHoloMap[stripped]) return _strippedHoloMap[stripped];
    for (const word of stripped.split(WORD_SPLIT_RE)) {
      if (word.length >= 2 && _strippedHoloMap[word]) return _strippedHoloMap[word];
    }
    for (const { key, stripped: sk } of _strippedSortedHoloKeys) {
      if (containsAtWordStart(stripped, sk)) return KEYWORD_TO_HOLO[key];
    }
  }

  return null;
}

/**
 * Resolve a Holo emoji asset from a Unicode emoji string.
 * Returns the require() asset, or null.
 */
export function getHoloAssetFromUnicode(emoji: string): any | null {
  const id = getHoloIdFromUnicode(emoji);
  if (id && EMOJI_ASSETS[id]) return EMOJI_ASSETS[id];
  return null;
}

/**
 * Resolve a Holo emoji asset from a product name.
 * Returns the require() asset, or null.
 */
export function getHoloAssetFromKeyword(name: string): any | null {
  const id = getHoloIdFromKeyword(name);
  if (id && EMOJI_ASSETS[id]) return EMOJI_ASSETS[id];
  return null;
}

/**
 * Resolve the Holo emoji asset ID exactly the way <HoloEmoji> renders it, given
 * an emoji value + product name. Use this when you need to PERSIST the icon that
 * a screen currently shows (e.g. moving a shopping item into the fridge) so the
 * destination screen displays the identical image instead of re-guessing.
 *
 * Priority mirrors <HoloEmoji>: direct Holo id > keyword(name) > unicode(emoji).
 * Returns null only when nothing matches (caller should keep the raw emoji).
 */
export function resolveHoloId(emoji?: string, name?: string): string | null {
  // `emoji` may already be a Holo asset id.
  if (emoji && EMOJI_ASSETS[emoji]) return emoji;
  if (name) {
    const fromName = getHoloIdFromKeyword(name);
    if (fromName) return fromName;
  }
  if (emoji) {
    const fromUnicode = getHoloIdFromUnicode(emoji);
    if (fromUnicode) return fromUnicode;
  }
  return null;
}

/**
 * Best-effort resolve: try Unicode first, then keyword, then default.
 * Always returns a valid asset.
 */
export function resolveHoloAsset(
  emoji?: string,
  productName?: string,
  category?: string
): any {
  // Try product name first (more specific than generic Unicode emoji)
  if (productName) {
    const nameAsset = getHoloAssetFromKeyword(productName);
    if (nameAsset) return nameAsset;
  }

  // Try Unicode emoji
  if (emoji) {
    const asset = getHoloAssetFromUnicode(emoji);
    if (asset) return asset;
  }

  // Try category as keyword
  if (category) {
    const asset = getHoloAssetFromKeyword(category);
    if (asset) return asset;
  }

  // Default fallback
  return EMOJI_ASSETS[DEFAULT_HOLO_ID] || null;
}
