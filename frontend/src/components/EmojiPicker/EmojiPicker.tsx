/**
 * EmojiPicker Component
 *
 * Renders the Holo Emoji PNG stickers in an iOS-emoji-style grid.
 * - Consistent 32px rendering (crisp at 1024→32)
 * - FlatList optimized (virtualised, getItemLayout)
 * - Search by label / aliases
 * - Category filter tabs
 * - onSelect callback
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Platform,
} from 'react-native';
import { TextInput } from '@/components/ui/TextInput';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import {
  getEmojiAsset,
  getEmojiById,
  type EmojiEntry,
} from '@/lib/emoji/emojiManifest';
import { FitText } from '@/components/ui/FitText';

// ─── Constants ────────────────────────────────────────────────────────

const EMOJI_RENDER_SIZE = 40;
const EMOJI_CELL_SIZE = 52; // cell height including padding
const GRID_HORIZONTAL_PADDING = 24; // gridContent paddingHorizontal (12 * 2)
const SCREEN_WIDTH = Dimensions.get('window').width;
const NUM_COLUMNS = Math.floor((SCREEN_WIDTH - GRID_HORIZONTAL_PADDING) / EMOJI_CELL_SIZE);
// Distribute the leftover width evenly across columns so the grid fills the
// full row (no white gap on the right, matching the iOS layout).
const EMOJI_CELL_WIDTH = (SCREEN_WIDTH - GRID_HORIZONTAL_PADDING) / NUM_COLUMNS;

// Mirror the product browse sections (fruits, vegetables, proteins, carbs,
// fats, drinks) so the icon picker groups emojis the same way the manual add
// product picker groups products.
const CATEGORY_ICONS: Record<string, string> = {
  fruits: '🍎',
  vegetables: '🥦',
  proteins: '🐟',
  carbs: '🍞',
  fats: '🥑',
  drinks: '🥤',
  essentials: '🧴',
};

const MULTILINGUAL_SEARCH_MAP: Record<string, string[]> = {
  milk: ['молоко', 'mleko', 'milch', 'lait', 'leche', 'latte', 'pienas', 'lapte'],
  cheese: ['сир', 'сыр', 'ser', 'käse', 'fromage', 'queso', 'formaggio', 'sūris', 'brânză'],
  butter: ['масло', 'masło', 'beurre', 'mantequilla', 'burro', 'sviestas', 'unt'],
  egg: ['яйце', 'яйцо', 'jajko', 'ei', 'oeuf', 'huevo', 'uovo', 'kiaušinis', 'ou'],
  yogurt: ['йогурт', 'jogurt', 'joghurt', 'yaourt'],
  cake: ['торт', 'ciasto', 'kuchen', 'gâteau', 'pastel', 'torta'],
  ice_cream: ['морозиво', 'мороженое', 'lody', 'eis', 'glace', 'helado', 'gelato', 'ledai', 'înghețată'],
  cookie: ['печиво', 'печенье', 'ciastko', 'keks', 'biscuit', 'galleta', 'biscotto'],
  juice: ['сік', 'сок', 'sok', 'saft', 'jus', 'jugo', 'succo', 'sultys', 'suc'],
  coffee: ['кава', 'кофе', 'kawa', 'kaffee', 'café', 'caffè'],
  tea: ['чай', 'herbata', 'tee', 'thé', 'té', 'tè', 'arbata', 'ceai'],
  wine: ['вино', 'wino', 'wein', 'vin', 'vino'],
  pizza: ['піца', 'пицца'],
  burger: ['бургер', 'гамбургер', 'hamburger'],
  sandwich: ['сандвіч', 'бутерброд', 'kanapka', 'belegtes brot', 'bocadillo', 'panino'],
  hot_dog: ['хот-дог'],
  taco: ['тако'],
  fish: ['риба', 'рыба', 'ryba', 'fisch', 'poisson', 'pescado', 'pesce', 'žuvis', 'pește'],
  shrimp: ['креветка', 'krewetka', 'garnele', 'crevette', 'gamba', 'gambero', 'krevetė', 'crevete'],
  crab: ['краб', 'krab', 'krabbe', 'crabe', 'cangrejo', 'granchio'],
  lobster: ['лобстер', 'омар', 'homard', 'langosta', 'aragosta', 'omaras'],
  salmon: ['лосось', 'łosoś', 'lachs', 'saumon', 'salmón', 'salmone', 'lašiša', 'somon'],
  sushi: ['суші', 'суши'],
  apple: ['яблуко', 'яблоко', 'jabłko', 'apfel', 'pomme', 'manzana', 'mela', 'obuolys', 'măr'],
  banana: ['банан', 'banan', 'banane', 'plátano'],
  lemon: ['лимон', 'cytryna', 'zitrone', 'citron', 'limón', 'limone', 'citrina', 'lămâie'],
  orange: ['апельсин', 'pomarańcza', 'apfelsine', 'naranja', 'arancia', 'apelsinas', 'portocală'],
  watermelon: ['кавун', 'арбуз', 'arbuz', 'wassermelone', 'pastèque', 'sandía', 'cocomero', 'arbūzas', 'pepene'],
  strawberry: ['полуниця', 'клубника', 'truskawka', 'erdbeere', 'fraise', 'fresa', 'fragola', 'braškė', 'căpșună'],
  mango: ['манго'],
  kiwi: ['ківі', 'киви'],
  coconut: ['кокос', 'kokos', 'kokosnuss', 'noix de coco', 'coco', 'cocco', 'kokosas', 'nucă de cocos'],
  pineapple: ['ананас', 'ananas'],
  broccoli: ['броколі', 'брокколи', 'brokuły', 'brokkoli', 'brocoli', 'brócoli', 'brokoliai'],
  tomato: ['помідор', 'помидор', 'pomidor', 'tomate', 'pomodoro', 'pomidoras', 'roșie'],
  potato: ['картопля', 'картофель', 'ziemniak', 'kartoffel', 'pomme de terre', 'patata', 'bulvė', 'cartof'],
  corn: ['кукурудза', 'кукуруза', 'kukurydza', 'mais', 'maïs', 'maíz', 'granoturco', 'kukurūzas', 'porumb'],
  pepper: ['перець', 'перец', 'papryka', 'paprika', 'poivron', 'pimiento', 'peperone', 'pipiras', 'ardei'],
  cucumber: ['огірок', 'огурец', 'ogórek', 'gurke', 'concombre', 'pepino', 'cetriolo', 'agurkas', 'castravete'],
  garlic: ['часник', 'чеснок', 'czosnek', 'knoblauch', 'ail', 'ajo', 'aglio', 'česnakas', 'usturoi'],
  pumpkin: ['гарбуз', 'тыква', 'dynia', 'kürbis', 'citrouille', 'calabaza', 'zucca', 'moliūgas', 'dovleac'],
  spinach: ['шпинат', 'szpinak', 'épinard', 'espinaca', 'spinaci', 'špinatai', 'spanac'],
  eggplant: ['баклажан', 'bakłażan', 'aubergine', 'berenjena', 'melanzana', 'baklažanas', 'vânătă'],
  steak: ['стейк', 'м\'ясо', 'мясо', 'stek', 'viande', 'carne', 'mėsa'],
  chicken: ['курка', 'курица', 'kurczak', 'hähnchen', 'poulet', 'pollo', 'vištiena', 'pui'],
  bacon: ['бекон', 'bekon', 'speck', 'lard'],
  bread: ['хліб', 'хлеб', 'chleb', 'brot', 'pain', 'pan', 'pane', 'duona', 'pâine'],
  pasta: ['макарони', 'макароны', 'makaron', 'nudeln', 'pâtes', 'pastă'],
  rice: ['рис', 'ryż', 'reis', 'riz', 'arroz', 'riso', 'ryžiai', 'orez'],
  noodles: ['локшина', 'лапша', 'nudeln', 'nouilles', 'fideos', 'spaghetti'],
  chocolate: ['шоколад', 'czekolada', 'schokolade', 'chocolat', 'cioccolato', 'šokoladas', 'ciocolată'],
  honey: ['мед', 'miód', 'honig', 'miel', 'miele', 'medus', 'miere'],
  candy: ['цукерка', 'конфета', 'cukierek', 'bonbon', 'caramelo', 'caramella', 'saldainis', 'bomboană'],
  nuts: ['горіхи', 'орехи', 'orzechy', 'nüsse', 'noix', 'nueces', 'noci', 'riešutai', 'nuci'],
  soup: ['суп', 'zupa', 'suppe', 'soupe', 'sopa', 'zuppa', 'sriuba', 'supă'],
  salad: ['салат', 'sałatka', 'salade', 'ensalada', 'insalata', 'salotos', 'salată'],
  pancake: ['млинець', 'блин', 'naleśnik', 'pfannkuchen', 'crêpe', 'panqueque', 'frittella', 'blynai', 'clătită'],
  croissant: ['круасан', 'rogalik'],
  waffle: ['вафлі', 'вафля', 'gofry', 'waffel', 'gaufre', 'gofre', 'cialda', 'vafliai'],
};

// Definitive emoji ID → product section assignment.
//
// IMPORTANT: the auto-generated manifest labels are unreliable (e.g. it labels
// the steak asset "broccoli" and the pumpkin asset "orange"). The ONLY trusted
// source of what each PNG actually depicts is the visually-verified
// UNICODE_TO_HOLO / KEYWORD_TO_HOLO maps in lib/emoji/holoEmojiMap.ts.
//
// So this map is built strictly from those verified assets and assigns each to
// the matching manual-add product section (fruits, vegetables, proteins, carbs,
// fats, drinks). Ambiguous "plate / bowl / cooked meal / sauce / spice / kitchen"
// assets are intentionally left out so every section only shows clean, correctly
// categorised product emojis.
const EMOJI_CATEGORY_MAP: Record<string, string> = {
  // ── Fruits ──
  emoji_0087: 'fruits',   // apple
  emoji_0145: 'fruits',   // apple / peach
  emoji_0152: 'fruits',   // banana
  emoji_0214: 'fruits',   // orange
  emoji_0108: 'fruits',   // lemon
  emoji_0066: 'fruits',   // grapes
  emoji_0192: 'fruits',   // strawberry
  emoji_0228: 'fruits',   // cherry
  emoji_0231: 'fruits',   // pear
  emoji_0130: 'fruits',   // watermelon
  emoji_0213: 'fruits',   // pineapple
  emoji_0058: 'fruits',   // kiwi
  emoji_0041: 'fruits',   // mango
  emoji_0098: 'fruits',   // blueberries / berries
  emoji_0053: 'fruits',   // coconut
  emoji_0194: 'fruits',   // melon

  // ── Vegetables ──
  emoji_0173: 'vegetables',  // tomato
  emoji_0227: 'vegetables',  // carrot
  emoji_0097: 'vegetables',  // broccoli
  emoji_0166: 'vegetables',  // corn
  emoji_0131: 'vegetables',  // chili pepper
  emoji_0190: 'vegetables',  // bell pepper
  emoji_0008: 'vegetables',  // cucumber / zucchini
  emoji_0191: 'vegetables',  // potato
  emoji_0055: 'vegetables',  // sweet potato
  emoji_0230: 'vegetables',  // onion
  emoji_0063: 'vegetables',  // garlic
  emoji_0229: 'vegetables',  // mushroom
  emoji_0036: 'vegetables',  // eggplant
  emoji_0155: 'vegetables',  // lettuce / salad
  emoji_0065: 'vegetables',  // leafy green
  emoji_0049: 'vegetables',  // spinach
  emoji_0111: 'vegetables',  // peas
  emoji_0017: 'vegetables',  // pumpkin
  emoji_0119: 'vegetables',  // celery
  emoji_0232: 'vegetables',  // beetroot

  // ── Proteins (meat) ──
  emoji_0069: 'proteins', // steak
  emoji_0006: 'proteins', // beef / pork / ham
  emoji_0079: 'proteins', // lamb chops
  emoji_0143: 'proteins', // chicken / poultry
  emoji_0082: 'proteins', // bacon

  // ── Proteins (fish & seafood) ──
  emoji_0096: 'proteins', // fish
  emoji_0168: 'proteins', // salmon
  emoji_0117: 'proteins', // tuna
  emoji_0076: 'proteins', // shrimp
  emoji_0061: 'proteins', // crab
  emoji_0092: 'proteins', // lobster
  emoji_0116: 'proteins', // octopus / squid
  emoji_0132: 'proteins', // oyster / mussel
  emoji_0148: 'proteins', // sushi

  // ── Proteins (dairy, eggs & legumes) ──
  emoji_0156: 'proteins', // cheese
  emoji_0072: 'proteins', // mozzarella / ricotta
  emoji_0039: 'proteins', // feta / tofu / cottage cheese
  emoji_0099: 'proteins', // brie / soft cheese
  emoji_0150: 'proteins', // yogurt
  emoji_0031: 'proteins', // milk
  emoji_0081: 'proteins', // egg
  emoji_0195: 'proteins', // fried egg
  emoji_0022: 'proteins', // beans / lentils

  // ── Carbs (grains / bread / pasta) ──
  emoji_0056: 'carbs',   // bread
  emoji_0073: 'carbs',   // croissant / baguette
  emoji_0071: 'carbs',   // tortilla
  emoji_0062: 'carbs',   // pretzel / bagel
  emoji_0038: 'carbs',   // rice
  emoji_0091: 'carbs',   // spaghetti
  emoji_0078: 'carbs',   // noodles
  emoji_0068: 'carbs',   // pasta
  emoji_0120: 'carbs',   // oats / cereal / grain
  emoji_0223: 'carbs',   // popcorn
  emoji_0121: 'carbs',   // crackers / chips
  emoji_0011: 'carbs',   // dumplings

  // ── Carbs (fast food) ──
  emoji_0122: 'carbs',   // burger
  emoji_0080: 'carbs',   // pizza
  emoji_0165: 'carbs',   // french fries
  emoji_0137: 'carbs',   // taco
  emoji_0032: 'carbs',   // burrito
  emoji_0067: 'carbs',   // sandwich
  emoji_0215: 'carbs',   // wrap / pita
  emoji_0024: 'carbs',   // hot dog
  emoji_0005: 'carbs',   // corn dog
  emoji_0189: 'carbs',   // falafel pita

  // ── Carbs (desserts & sweets) ──
  emoji_0123: 'carbs',   // cake
  emoji_0023: 'carbs',   // cheesecake
  emoji_0048: 'carbs',   // cupcake / muffin
  emoji_0212: 'carbs',   // doughnut
  emoji_0002: 'carbs',   // cookie
  emoji_0211: 'carbs',   // pie
  emoji_0138: 'carbs',   // waffle
  emoji_0064: 'carbs',   // pancake
  emoji_0208: 'carbs',   // custard / flan
  emoji_0015: 'carbs',   // ice cream cone
  emoji_0185: 'carbs',   // ice cream scoop
  emoji_0019: 'carbs',   // chocolate
  emoji_0109: 'carbs',   // candy
  emoji_0175: 'carbs',   // sugar / lollipop
  emoji_0052: 'carbs',   // honey
  emoji_0139: 'carbs',   // jam

  // ── Fats (oils / nuts / nut butters / avocado) ──
  emoji_0101: 'fats',    // olive oil / olives
  emoji_0085: 'fats',    // nuts / almonds
  emoji_0226: 'fats',    // avocado
  emoji_0040: 'fats',    // peanut butter
  emoji_0128: 'fats',    // nut / seed butter (tahini)

  // ── Drinks ──
  emoji_0089: 'drinks',  // coffee
  emoji_0161: 'drinks',  // tea
  emoji_0154: 'drinks',  // green tea
  emoji_0204: 'drinks',  // herbal tea
  emoji_0104: 'drinks',  // juice / soda
  emoji_0046: 'drinks',  // orange juice
};

// Product emojis added from the "Holo Emoji" set. Each entry maps the emoji id
// to its browse section and an English search label. The section is derived
// from the matched product's category via getProductSection(), so these emojis
// group exactly like the manual-add product picker (including the essentials
// section for household items).
const ADDED_EMOJI_META: Record<string, [string, string]> = {
  emoji_0233: ['essentials', 'air freshener'],
  emoji_0234: ['essentials', 'all-purpose cleaner'],
  emoji_0235: ['drinks', 'almond milk'],
  emoji_0236: ['essentials', 'aluminum foil'],
  emoji_0237: ['carbs', 'amaranth'],
  emoji_0238: ['drinks', 'apple juice'],
  emoji_0239: ['fruits', 'apricots'],
  emoji_0240: ['vegetables', 'artichoke'],
  emoji_0241: ['vegetables', 'arugula'],
  emoji_0242: ['vegetables', 'asparagus'],
  emoji_0243: ['essentials', 'baby wipes'],
  emoji_0244: ['essentials', 'baking paper'],
  emoji_0245: ['carbs', 'barley'],
  emoji_0246: ['carbs', 'basmati rice'],
  emoji_0247: ['essentials', 'batteries'],
  emoji_0248: ['proteins', 'black beans'],
  emoji_0249: ['drinks', 'black tea'],
  emoji_0250: ['fruits', 'blackberries'],
  emoji_0251: ['essentials', 'bleach'],
  emoji_0252: ['proteins', 'blue cheese'],
  emoji_0253: ['fruits', 'blueberries'],
  emoji_0254: ['vegetables', 'bok choy'],
  emoji_0255: ['fats', 'brazil nuts'],
  emoji_0256: ['carbs', 'bread'],
  emoji_0257: ['carbs', 'breadcrumbs'],
  emoji_0258: ['proteins', 'bresaola'],
  emoji_0259: ['carbs', 'brioche'],
  emoji_0260: ['carbs', 'brown rice'],
  emoji_0261: ['vegetables', 'brussels sprouts'],
  emoji_0262: ['carbs', 'bulgur'],
  emoji_0263: ['proteins', 'buttermilk'],
  emoji_0264: ['proteins', 'camembert'],
  emoji_0265: ['fats', 'cashews'],
  emoji_0266: ['vegetables', 'cauliflower'],
  emoji_0267: ['proteins', 'caviar'],
  emoji_0268: ['carbs', 'cereal'],
  emoji_0269: ['drinks', 'chamomile tea'],
  emoji_0270: ['vegetables', 'cherry tomatoes'],
  emoji_0271: ['fats', 'chia seeds'],
  emoji_0272: ['proteins', 'chicken thighs'],
  emoji_0273: ['proteins', 'chickpeas'],
  emoji_0274: ['proteins', 'chorizo'],
  emoji_0275: ['carbs', 'ciabatta'],
  emoji_0276: ['proteins', 'clams'],
  emoji_0277: ['essentials', 'cling film'],
  emoji_0278: ['fats', 'coconut oil'],
  emoji_0279: ['drinks', 'coconut water'],
  emoji_0280: ['essentials', 'conditioner'],
  emoji_0281: ['proteins', 'cottage cheese'],
  emoji_0282: ['essentials', 'cotton pads'],
  emoji_0283: ['carbs', 'couscous'],
  emoji_0284: ['carbs', 'crackers'],
  emoji_0285: ['fruits', 'cranberries'],
  emoji_0286: ['drinks', 'cranberry juice'],
  emoji_0287: ['proteins', 'cream cheese'],
  emoji_0288: ['proteins', 'cream'],
  emoji_0289: ['proteins', 'crème fraîche'],
  emoji_0290: ['vegetables', 'cremini mushrooms'],
  emoji_0291: ['carbs', 'croissants'],
  emoji_0292: ['fruits', 'currants'],
  emoji_0293: ['fruits', 'dates'],
  emoji_0294: ['essentials', 'deodorant'],
  emoji_0295: ['essentials', 'diapers'],
  emoji_0296: ['essentials', 'dish soap'],
  emoji_0297: ['essentials', 'dishwasher tablets'],
  emoji_0298: ['fruits', 'dragon fruit'],
  emoji_0299: ['fruits', 'dried apricots'],
  emoji_0300: ['proteins', 'duck'],
  emoji_0301: ['proteins', 'egg whites'],
  emoji_0302: ['proteins', 'emmental'],
  emoji_0303: ['vegetables', 'endive'],
  emoji_0304: ['drinks', 'energy drink'],
  emoji_0305: ['essentials', 'fabric softener'],
  emoji_0306: ['carbs', 'farfalle'],
  emoji_0307: ['carbs', 'farro'],
  emoji_0308: ['vegetables', 'fennel'],
  emoji_0309: ['fruits', 'figs'],
  emoji_0310: ['fats', 'flax seeds'],
  emoji_0311: ['carbs', 'focaccia'],
  emoji_0312: ['fruits', 'frozen berries'],
  emoji_0313: ['proteins', 'frozen chicken'],
  emoji_0314: ['proteins', 'frozen fish'],
  emoji_0315: ['fruits', 'frozen fruit'],
  emoji_0316: ['vegetables', 'frozen vegetables'],
  emoji_0317: ['carbs', 'fusilli'],
  emoji_0318: ['carbs', 'gnocchi'],
  emoji_0319: ['proteins', 'goose'],
  emoji_0320: ['fruits', 'gooseberries'],
  emoji_0321: ['drinks', 'grape juice'],
  emoji_0322: ['fruits', 'grapefruit'],
  emoji_0323: ['fruits', 'green apple'],
  emoji_0324: ['vegetables', 'green beans'],
  emoji_0325: ['vegetables', 'green bell pepper'],
  emoji_0326: ['fruits', 'green grapes'],
  emoji_0327: ['proteins', 'ground chicken'],
  emoji_0328: ['proteins', 'ground pork'],
  emoji_0329: ['proteins', 'ground turkey'],
  emoji_0330: ['proteins', 'gruyère'],
  emoji_0331: ['proteins', 'guanciale'],
  emoji_0332: ['fruits', 'guava'],
  emoji_0333: ['proteins', 'haddock'],
  emoji_0334: ['proteins', 'half and half'],
  emoji_0335: ['proteins', 'halibut'],
  emoji_0336: ['proteins', 'halloumi'],
  emoji_0337: ['proteins', 'ham'],
  emoji_0338: ['essentials', 'hand soap'],
  emoji_0339: ['fats', 'hazelnuts'],
  emoji_0340: ['proteins', 'heavy cream'],
  emoji_0341: ['fats', 'hemp seeds'],
  emoji_0342: ['drinks', 'herbal tea'],
  emoji_0343: ['drinks', 'hot chocolate'],
  emoji_0344: ['drinks', 'ice cubes'],
  emoji_0345: ['vegetables', 'iceberg lettuce'],
  emoji_0346: ['drinks', 'iced coffee'],
  emoji_0347: ['drinks', 'iced tea'],
  emoji_0348: ['drinks', 'instant coffee'],
  emoji_0349: ['carbs', 'jasmine rice'],
  emoji_0350: ['vegetables', 'kale'],
  emoji_0351: ['proteins', 'kidney beans'],
  emoji_0352: ['vegetables', 'kohlrabi'],
  emoji_0353: ['proteins', 'lactose-free milk'],
  emoji_0354: ['carbs', 'lasagna sheets'],
  emoji_0355: ['carbs', 'lasagna'],
  emoji_0356: ['essentials', 'laundry detergent'],
  emoji_0357: ['vegetables', 'leek'],
  emoji_0358: ['proteins', 'lentils'],
  emoji_0359: ['essentials', 'light bulbs'],
  emoji_0360: ['fruits', 'lime'],
  emoji_0361: ['proteins', 'liver pâté'],
  emoji_0362: ['fruits', 'lychee'],
  emoji_0363: ['fats', 'macadamia nuts'],
  emoji_0364: ['proteins', 'manchego'],
  emoji_0365: ['proteins', 'mascarpone'],
  emoji_0366: ['drinks', 'matcha'],
  emoji_0367: ['carbs', 'millet'],
  emoji_0368: ['proteins', 'mortadella'],
  emoji_0369: ['proteins', 'mussels'],
  emoji_0370: ['carbs', 'naan'],
  emoji_0371: ['essentials', 'napkins'],
  emoji_0372: ['fruits', 'nectarines'],
  emoji_0373: ['fats', 'nuts'],
  emoji_0374: ['drinks', 'oat milk'],
  emoji_0375: ['proteins', 'octopus'],
  emoji_0376: ['fats', 'olives'],
  emoji_0377: ['drinks', 'orange juice'],
  emoji_0378: ['proteins', 'pancetta'],
  emoji_0379: ['proteins', 'paneer'],
  emoji_0380: ['fruits', 'papaya'],
  emoji_0381: ['essentials', 'paper towels'],
  emoji_0382: ['vegetables', 'parsnip'],
  emoji_0383: ['fruits', 'passion fruit'],
  emoji_0384: ['fats', 'peanuts'],
  emoji_0385: ['fats', 'pecans'],
  emoji_0386: ['proteins', 'pecorino'],
  emoji_0387: ['carbs', 'penne'],
  emoji_0388: ['proteins', 'pepperoni'],
  emoji_0389: ['fruits', 'persimmon'],
  emoji_0390: ['fats', 'pine nuts'],
  emoji_0391: ['drinks', 'pineapple juice'],
  emoji_0392: ['fats', 'pistachios'],
  emoji_0393: ['carbs', 'polenta'],
  emoji_0394: ['fruits', 'pomegranate'],
  emoji_0395: ['proteins', 'pork chop'],
  emoji_0396: ['vegetables', 'portobello mushroom'],
  emoji_0397: ['carbs', 'pretzel'],
  emoji_0398: ['proteins', 'prosciutto'],
  emoji_0399: ['proteins', 'provolone'],
  emoji_0400: ['fruits', 'prunes'],
  emoji_0401: ['fats', 'pumpkin seeds'],
  emoji_0402: ['proteins', 'quail eggs'],
  emoji_0403: ['proteins', 'quark'],
  emoji_0404: ['fruits', 'quince'],
  emoji_0405: ['carbs', 'quinoa'],
  emoji_0406: ['proteins', 'rabbit'],
  emoji_0407: ['vegetables', 'radish'],
  emoji_0408: ['fruits', 'raisins'],
  emoji_0409: ['fruits', 'rambutan'],
  emoji_0410: ['carbs', 'ramen'],
  emoji_0411: ['fruits', 'raspberries'],
  emoji_0412: ['carbs', 'ravioli'],
  emoji_0413: ['essentials', 'razors'],
  emoji_0414: ['fruits', 'red grapes'],
  emoji_0415: ['vegetables', 'red onion'],
  emoji_0416: ['drinks', 'red wine'],
  emoji_0417: ['proteins', 'ribs'],
  emoji_0418: ['carbs', 'rice noodles'],
  emoji_0419: ['proteins', 'ricotta'],
  emoji_0420: ['carbs', 'rigatoni'],
  emoji_0421: ['vegetables', 'roma tomatoes'],
  emoji_0422: ['vegetables', 'romaine lettuce'],
  emoji_0423: ['drinks', 'rum'],
  emoji_0424: ['carbs', 'rye bread'],
  emoji_0425: ['proteins', 'salami'],
  emoji_0426: ['essentials', 'sanitary pads'],
  emoji_0427: ['proteins', 'sausages'],
  emoji_0428: ['proteins', 'scallops'],
  emoji_0429: ['proteins', 'sea bass'],
  emoji_0430: ['proteins', 'semi-skimmed milk'],
  emoji_0431: ['vegetables', 'serrano pepper'],
  emoji_0432: ['fats', 'sesame oil'],
  emoji_0433: ['fats', 'sesame seeds'],
  emoji_0434: ['essentials', 'shampoo'],
  emoji_0435: ['essentials', 'shower gel'],
  emoji_0436: ['proteins', 'skim milk'],
  emoji_0437: ['proteins', 'skyr'],
  emoji_0438: ['drinks', 'smoothie'],
  emoji_0439: ['essentials', 'soap'],
  emoji_0440: ['carbs', 'soba'],
  emoji_0441: ['drinks', 'soda'],
  emoji_0442: ['proteins', 'sour cream'],
  emoji_0443: ['carbs', 'sourdough'],
  emoji_0444: ['drinks', 'sparkling water'],
  emoji_0445: ['essentials', 'sponges'],
  emoji_0446: ['vegetables', 'spring onion'],
  emoji_0447: ['vegetables', 'squash'],
  emoji_0448: ['fruits', 'star fruit'],
  emoji_0449: ['fats', 'sunflower oil'],
  emoji_0450: ['fats', 'sunflower seeds'],
  emoji_0451: ['proteins', 'swordfish'],
  emoji_0452: ['fats', 'tahini'],
  emoji_0453: ['proteins', 'tempeh'],
  emoji_0454: ['proteins', 'tilapia'],
  emoji_0455: ['essentials', 'tissues'],
  emoji_0456: ['essentials', 'toilet paper'],
  emoji_0457: ['drinks', 'tomato juice'],
  emoji_0458: ['essentials', 'toothbrush'],
  emoji_0459: ['essentials', 'toothpaste'],
  emoji_0460: ['carbs', 'tortellini'],
  emoji_0461: ['essentials', 'trash bags'],
  emoji_0462: ['vegetables', 'turnip'],
  emoji_0463: ['carbs', 'udon'],
  emoji_0464: ['proteins', 'veal'],
  emoji_0465: ['proteins', 'venison'],
  emoji_0466: ['fats', 'walnuts'],
  emoji_0467: ['drinks', 'water'],
  emoji_0468: ['vegetables', 'watercress'],
  emoji_0469: ['carbs', 'white bread'],
  emoji_0470: ['vegetables', 'white onion'],
  emoji_0471: ['drinks', 'white wine'],
  emoji_0472: ['carbs', 'whole wheat bread'],
  emoji_0473: ['carbs', 'whole wheat pasta'],
  emoji_0474: ['drinks', 'wine'],
  emoji_0475: ['vegetables', 'yellow bell pepper'],
  emoji_0476: ['essentials', 'ziplock bags'],
};

// Flat, section-ordered list of every product emoji id available in the app.
// Shared with the inline "Select Icon" pickers (Add Item, Edit item, scan
// review, receipt, shopping) so every picker across the app offers the exact
// same full set of emojis this component shows.
const PICKER_SECTION_ORDER = ['fruits', 'vegetables', 'proteins', 'carbs', 'fats', 'drinks', 'essentials'];
export const ALL_PICKER_EMOJI_IDS: string[] = (() => {
  const rows: Array<{ id: string; section: string; ord: number }> = [];
  let ord = 0;
  for (const [id, section] of Object.entries(EMOJI_CATEGORY_MAP)) rows.push({ id, section, ord: ord++ });
  for (const [id, meta] of Object.entries(ADDED_EMOJI_META)) rows.push({ id, section: meta[0], ord: ord++ });
  return rows
    .filter((r) => getEmojiAsset(r.id))
    .sort((a, b) => {
      const s = PICKER_SECTION_ORDER.indexOf(a.section) - PICKER_SECTION_ORDER.indexOf(b.section);
      return s !== 0 ? s : a.ord - b.ord;
    })
    .map((r) => r.id);
})();

// ─── Types ────────────────────────────────────────────────────────────

// Minimal shape used to render the grid. Labels/aliases (when available from
// the manifest) power search; foodCategory drives the section tabs.
interface FoodEmoji {
  id: string;
  label: string;
  aliases: string[];
  foodCategory: string;
}

// ─── Props ────────────────────────────────────────────────────────────

export interface EmojiPickerProps {
  /** Called when user taps an emoji */
  onSelect?: (entry: EmojiEntry, asset: any) => void;
  /** Optional max height for the picker container */
  maxHeight?: number;
  /** Show search bar (default true) */
  showSearch?: boolean;
  /** Show category tabs (default true) */
  showCategories?: boolean;
}

// ─── Component ────────────────────────────────────────────────────────

export const EmojiPicker: React.FC<EmojiPickerProps> = ({
  onSelect,
  maxHeight = 320,
  showSearch = true,
  showCategories = true,
}) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  // Build the list directly from the curated section map (not the manifest):
  // the map is the single source of truth for which emojis show and where, and
  // some product assets (e.g. carrot, onion, mushroom, cherry) exist only as
  // assets and are intentionally absent from the auto-generated manifest.
  const foodEmojis = useMemo(() => {
    const result: FoodEmoji[] = [];
    const seen = new Set<string>();
    for (const [id, foodCategory] of Object.entries(EMOJI_CATEGORY_MAP)) {
      if (!getEmojiAsset(id)) continue;
      const entry = getEmojiById(id);
      result.push({
        id,
        label: entry?.label ?? '',
        aliases: entry?.aliases ?? [],
        foodCategory,
      });
      seen.add(id);
    }
    // Append the product emojis added from the "Holo Emoji" set so every picker
    // in the app shows the full catalog of emojis, grouped into the same
    // browse sections (including essentials).
    for (const [id, [foodCategory, label]] of Object.entries(ADDED_EMOJI_META)) {
      if (seen.has(id)) continue;
      if (!getEmojiAsset(id)) continue;
      result.push({ id, label, aliases: [], foodCategory });
      seen.add(id);
    }
    return result;
  }, []);

  // Same order as the manual-add product browse sections.
  const CATEGORY_ORDER = [
    'fruits', 'vegetables', 'proteins', 'carbs', 'fats', 'drinks', 'essentials',
  ];
  const categories = useMemo(() => {
    const present = new Set(foodEmojis.map((e) => e.foodCategory));
    return CATEGORY_ORDER.filter((c) => present.has(c));
  }, [foodEmojis]);

  const resolvedSearchTerms = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const [eng, translations] of Object.entries(MULTILINGUAL_SEARCH_MAP)) {
      for (const tr of translations) {
        const existing = map.get(tr.toLowerCase()) || [];
        existing.push(eng.toLowerCase());
        map.set(tr.toLowerCase(), existing);
      }
    }
    return map;
  }, []);

  const filteredEmojis = useMemo(() => {
    let list = foodEmojis;
    if (query.length > 0) {
      const q = query.toLowerCase().trim();
      const englishTerms = resolvedSearchTerms.get(q) || [];
      for (const [term, engList] of resolvedSearchTerms.entries()) {
        if (term.startsWith(q) || q.startsWith(term)) {
          englishTerms.push(...engList);
        }
      }
      const searchTerms = [q, ...new Set(englishTerms)];

      list = list.filter((e) =>
        searchTerms.some(term =>
          e.label.includes(term) ||
          e.aliases.some((a) => a.includes(term)) ||
          e.foodCategory.includes(term)
        )
      );
    }
    if (selectedCategory) {
      list = list.filter((e) => e.foodCategory === selectedCategory);
    }
    return list;
  }, [query, selectedCategory, foodEmojis, resolvedSearchTerms]);

  const handleSelect = useCallback(
    (entry: FoodEmoji) => {
      const asset = getEmojiAsset(entry.id);
      onSelect?.(entry as unknown as EmojiEntry, asset);
    },
    [onSelect]
  );

  const renderEmoji = useCallback(
    ({ item }: { item: FoodEmoji }) => {
      const asset = getEmojiAsset(item.id);
      if (!asset) return null;

      return (
        <TouchableOpacity
          style={styles.emojiCell}
          onPress={() => handleSelect(item)}
          activeOpacity={0.6}
          accessibilityLabel={item.label}
          accessibilityRole="button"
        >
          <Image
            source={asset}
            style={styles.emojiImage}
            resizeMode="contain"
          />
        </TouchableOpacity>
      );
    },
    [handleSelect]
  );

  const getItemLayout = useCallback(
    (_: any, index: number) => ({
      length: EMOJI_CELL_SIZE,
      offset: EMOJI_CELL_SIZE * Math.floor(index / NUM_COLUMNS),
      index,
    }),
    []
  );

  const keyExtractor = useCallback((item: FoodEmoji) => item.id, []);

  const searchHeight = showSearch ? 44 : 0; // 36 input + 8 padding
  const categoryHeight = showCategories ? 46 : 0; // 40 bar + 6 margin
  const gridHeight = maxHeight - searchHeight - categoryHeight;

  return (
    <View style={[styles.container, { height: maxHeight }]}>
      {/* Search */}
      {showSearch && (
        <View style={styles.searchContainer}>
          <TextInput
            style={[
              styles.searchInput,
              {
                backgroundColor: theme.colors.scheme === 'dark' ? '#2A2A2A' : '#F0F0F0',
                color: theme.colors.text,
              },
            ]}
            placeholder={t('emojiPicker.searchPlaceholder', 'Search emoji...')}
            placeholderTextColor={theme.colors.textSecondary}
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              if (text.length > 0) setSelectedCategory(null);
            }}
            autoCorrect={false}
            autoCapitalize="none"
          />
        </View>
      )}

      {/* Category tabs */}
      {showCategories && (
        <FlatList
          horizontal
          data={categories}
          showsHorizontalScrollIndicator={false}
          style={styles.categoryBar}
          contentContainerStyle={styles.categoryBarContent}
          keyExtractor={(item) => item}
          renderItem={({ item: cat }) => {
            const isActive = selectedCategory === cat;
            return (
              <TouchableOpacity
                style={[
                  styles.categoryTab,
                  isActive && {
                    backgroundColor: theme.colors.deepTurquoise,
                  },
                ]}
                onPress={() => {
                  setSelectedCategory(isActive ? null : cat);
                  setQuery('');
                }}
              >
                <FitText
                  style={[
                    styles.categoryTabText,
                    { color: isActive ? '#FFF' : theme.colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {CATEGORY_ICONS[cat] || ''} {t(`manualAdd.sections.${cat}`, cat)}
                </FitText>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Emoji grid */}
      <FlatList
        data={filteredEmojis}
        numColumns={NUM_COLUMNS}
        renderItem={renderEmoji}
        keyExtractor={keyExtractor}
        getItemLayout={getItemLayout}
        initialNumToRender={NUM_COLUMNS * 6}
        maxToRenderPerBatch={NUM_COLUMNS * 4}
        windowSize={5}
        removeClippedSubviews={Platform.OS !== 'web'}
        showsVerticalScrollIndicator={false}
        style={{ height: gridHeight }}
        contentContainerStyle={styles.gridContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>
              {t('emojiPicker.noResults', 'No emoji found')}
            </Text>
          </View>
        }
      />
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  searchContainer: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  searchInput: {
    height: 36,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  categoryBar: {
    height: 40,
    flexShrink: 0,
    marginBottom: 6,
  },
  categoryBarContent: {
    paddingHorizontal: 12,
    gap: 6,
  },
  categoryTab: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.05)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryTabText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  gridContent: {
    paddingHorizontal: 12,
  },
  emojiCell: {
    width: EMOJI_CELL_WIDTH,
    height: EMOJI_CELL_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emojiImage: {
    width: EMOJI_RENDER_SIZE,
    height: EMOJI_RENDER_SIZE,
  },
  emptyContainer: {
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
  },
});

export default EmojiPicker;
