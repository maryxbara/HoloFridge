/**
 * Product Icon Utility
 * Maps product names to emoji icons for visual representation
 * Enhanced with comprehensive multilingual support for all app languages:
 * ua, en, ro, pl, de, es, it, fr, ru, lt
 */

import { INVENTORY_CATEGORIES } from '@/config/constants';
import i18n from '@/i18n';
import { PRODUCT_SUGGESTIONS } from '@/data/manualAddSuggestions';
import { getHoloIdFromKeyword, normalizeApostrophes, resolveHoloId } from '@/lib/emoji/holoEmojiMap';
import { stripStorageModifiers } from '@/lib/emoji/storageModifiers';

/**
 * Comprehensive product to emoji mapping
 * Includes English names and common multilingual variations
 */
const productIconMap: Record<string, string> = {
  // ============================================================
  // VEGETABLES & FRUITS
  // ============================================================
  // Apples
  apple: '🍎', apples: '🍎', 'red apple': '🍎', 'green apple': '🍏',
  яблуко: '🍎', яблука: '🍎', яблоко: '🍎', яблоки: '🍎',
  măr: '🍎', mere: '🍎', jabłko: '🍎', jabłka: '🍎',
  apfel: '🍎', äpfel: '🍎', manzana: '🍎', manzanas: '🍎',
  mela: '🍎', mele: '🍎', pomme: '🍎', pommes: '🍎',
  obuolys: '🍎', obuoliai: '🍎',
  
  // Bananas
  banana: '🍌', bananas: '🍌',
  банан: '🍌', банани: '🍌', бананы: '🍌',
  banană: '🍌', banane: '🍌', banan: '🍌', banany: '🍌',
  plátano: '🍌', plátanos: '🍌',
  
  // Oranges
  orange: '🍊', oranges: '🍊',
  апельсин: '🍊', апельсини: '🍊', апельсины: '🍊',
  portocală: '🍊', portocale: '🍊', pomarańcza: '🍊', pomarańcze: '🍊',
  naranja: '🍊', naranjas: '🍊', arancia: '🍊', arance: '🍊',
  apelsinas: '🍊', apelsinai: '🍊',
  
  // Tomatoes
  tomato: '🍅', tomatoes: '🍅',
  помідор: '🍅', помідори: '🍅', помидор: '🍅', помидоры: '🍅',
  roșie: '🍅', roșii: '🍅', pomidor: '🍅', pomidory: '🍅',
  tomate: '🍅', tomaten: '🍅', pomodoro: '🍅', pomodori: '🍅',
  pomidoras: '🍅', pomidorai: '🍅',
  
  // Cucumbers
  cucumber: '🥒', cucumbers: '🥒',
  огірок: '🥒', огірки: '🥒', огурец: '🥒', огурцы: '🥒',
  castravete: '🥒', castraveți: '🥒', ogórek: '🥒', ogórki: '🥒',
  gurke: '🥒', gurken: '🥒', pepino: '🥒', pepinos: '🥒',
  cetriolo: '🥒', cetrioli: '🥒', concombre: '🥒', concombres: '🥒',
  agurkas: '🥒', agurkai: '🥒',
  
  // Carrots
  carrot: '🥕', carrots: '🥕',
  морква: '🥕', моркви: '🥕', морковь: '🥕', морковки: '🥕',
  morcov: '🥕', morcovi: '🥕', marchew: '🥕', marchewki: '🥕',
  karotte: '🥕', karotten: '🥕', zanahoria: '🥕', zanahorias: '🥕',
  carota: '🥕', carote: '🥕', carotte: '🥕', carottes: '🥕',
  morka: '🥕', morkos: '🥕',
  
  // Potatoes
  potato: '🥔', potatoes: '🥔',
  картопля: '🥔', картоплі: '🥔', картошка: '🥔', картофель: '🥔',
  cartof: '🥔', cartofi: '🥔', ziemniak: '🥔', ziemniaki: '🥔',
  kartoffel: '🥔', kartoffeln: '🥔', patata: '🥔', patatas: '🍟',
  'pomme de terre': '🥔', 'pommes de terre': '🥔',
  bulvė: '🥔', bulvės: '🥔',
  
  // Onions
  onion: '🧅', onions: '🧅',
  цибуля: '🧅', цибулі: '🧅', лук: '🧅',
  ceapă: '🧅', cepe: '🧅', cebula: '🧅', cebule: '🧅',
  zwiebel: '🧅', zwiebeln: '🧅', cebolla: '🧅', cebollas: '🧅',
  cipolla: '🧅', cipolle: '🧅', oignon: '🧅', oignons: '🧅',
  svogūnas: '🧅', svogūnai: '🧅',
  
  // Garlic
  garlic: '🧄',
  часник: '🧄', чеснок: '🧄',
  usturoi: '🧄', czosnek: '🧄', knoblauch: '🧄',
  ajo: '🧄', aglio: '🧄', ail: '🧄', česnakas: '🧄',
  
  // Lettuce/Greens
  lettuce: '🥬', greens: '🥬',
  sałata: '🥬',
  lechuga: '🥬', lattuga: '🥬', laitue: '🥬', salotos: '🥬',
  
  // Broccoli
  broccoli: '🥦',
  броколі: '🥦', брокколи: '🥦',
  brokuły: '🥦', brokkoli: '🥦', brócoli: '🥦', brocoli: '🥦',
  brokoliai: '🥦',
  
  // Peppers (bell pepper)
  'bell pepper': '🫑', 'bell peppers': '🫑', pepper: '🫑', peppers: '🫑',
  перець: '🫑', перец: '🫑', 'болгарський перець': '🫑', 'болгарский перец': '🫑',
  ardei: '🌶️', papryka: '🫑',
  pimiento: '🫑', peperone: '🫑', poivron: '🫑',
  
  // Avocado
  avocado: '🥑', avocados: '🥑',
  авокадо: '🥑', awokado: '🥑', aguacate: '🥑', avocat: '🥑',
  avokadas: '🥑',
  
  // Lemons
  lemon: '🍋', lemons: '🍋',
  лимон: '🍋', лимони: '🍋', лимоны: '🍋',
  lămâie: '🍋', cytryna: '🍋', zitrone: '🍋',
  limón: '🍋', limone: '🍋', citron: '🍋', citrina: '🍋',
  
  // Strawberries
  strawberry: '🍓', strawberries: '🍓',
  полуниця: '🍓', клубника: '🍓',
  căpșună: '🍓', truskawka: '🍓', erdbeere: '🍓',
  fresa: '🍓', fragola: '🍓', fraise: '🍓', braškė: '🍓',
  
  // Grapes
  grape: '🍇', grapes: '🍇',
  виноград: '🍇', struguri: '🍇', winogrona: '🍇',
  weintrauben: '🍇', uvas: '🍇', uva: '🍇', raisins: '🍇',
  vynuogės: '🍇',
  
  // Other fruits
  watermelon: '🍉', кавун: '🍉', арбуз: '🍉', arbuz: '🍉', wassermelone: '🍉', sandía: '🍉', anguria: '🍉', pastèque: '🍉', arbūzas: '🍉',
  pineapple: '🍍', ананас: '🍍', ananas: '🍍', piña: '🍍',
  coconut: '🥥', кокос: '🥥', cocos: '🥥', kokos: '🥥',
  mango: '🥭', манго: '🥭', mangue: '🥭', mangas: '🥭',
  peach: '🍑', персик: '🍑', piersică: '🍑', brzoskwinia: '🍑', pfirsich: '🍑', melocotón: '🍑', pesca: '🍑', pêche: '🍑', persikas: '🍑',
  pear: '🍐', груша: '🍐', pară: '🍐', gruszka: '🍐', birne: '🍐', pera: '🍐', poire: '🍐', kriaušė: '🍐',
  cherry: '🍒', cherries: '🍒', вишня: '🍒', черешня: '🍒', cireașă: '🍒', wiśnia: '🍒', kirsche: '🍒', cereza: '🍒', ciliegia: '🍒', cerise: '🍒', vyšnia: '🍒',
  kiwi: '🥝', ківі: '🥝', киви: '🥝', kivis: '🥝',
  blueberry: '🫐', blueberries: '🫐', чорниця: '🫐', черника: '🫐', afine: '🫐', borówki: '🫐', heidelbeeren: '🫐', arándanos: '🫐', mirtilli: '🫐', myrtilles: '🫐', mėlynės: '🫐',
  raspberry: '🍓', raspberries: '🍓', малина: '🍓', zmeură: '🍓', maliny: '🍓', himbeeren: '🍓', frambuesas: '🍓', lamponi: '🍓', framboises: '🍓', avietės: '🍓',
  
  // Other vegetables
  spinach: '🥬', шпинат: '🥬', spanac: '🥬', szpinak: '🥬', spinat: '🥬', espinaca: '🥬', spinaci: '🥬', épinard: '🥬', špinatai: '🥬',
  mushroom: '🍄', mushrooms: '🍄', гриби: '🍄', грибы: '🍄', ciuperci: '🍄', grzyby: '🍄', pilze: '🍄', champiñones: '🍄', funghi: '🍄', champignons: '🍄', grybai: '🍄',
  cabbage: '🥬', капуста: '🥬', varză: '🥬', kapusta: '🥬', kohl: '🥬', col: '🥬', cavolo: '🥬', chou: '🥬', kopūstas: '🥬',
  celery: '🥬', селера: '🥬', сельдерей: '🥬', țelină: '🥬', seler: '🥬', sellerie: '🥬', apio: '🥬', sedano: '🥬', céleri: '🥬', salierai: '🥬',
  beet: 'emoji_0232', beets: 'emoji_0232', beetroot: 'emoji_0232', буряк: 'emoji_0232', свекла: 'emoji_0232', свёкла: 'emoji_0232', sfeclă: 'emoji_0232', burak: 'emoji_0232', rübe: 'emoji_0232', remolacha: 'emoji_0232', barbabietola: 'emoji_0232', betterave: 'emoji_0232', burokėlis: 'emoji_0232',
  zucchini: '🥒', кабачок: '🥒', цукіні: '🥒', dovlecel: '🥒', cukinia: '🥒', calabacín: '🥒', zucchina: '🥒', courgette: '🥒', cukinija: '🥒',
  eggplant: '🍆', aubergine: '🍆', баклажан: '🍆', vânătă: '🍆', bakłażan: '🍆', berenjena: '🍆', melanzana: '🍆', baklažanas: '🍆',
  corn: '🌽', кукурудза: '🌽', кукуруза: '🌽', porumb: '🌽', kukurydza: '🌽', mais: '🌽', maíz: '🌽', maïs: '🌽', kukurūzai: '🌽',
  ginger: '🫚', імбир: '🫚', имбирь: '🫚', ghimbir: '🫚', imbir: '🫚', ingwer: '🫚', jengibre: '🫚', zenzero: '🫚', gingembre: '🫚', imbieras: '🫚',
  peas: '🫛', горох: '🫛', mazăre: '🫛', groszek: '🫛', erbsen: '🫛', guisantes: '🫛', piselli: '🫛', 'petits pois': '🫛', žirniai: '🫛',
  beans: '🫘', квасоля: '🫘', фасоль: '🫘', fasole: '🫘', fasola: '🫘', bohnen: '🫘', judías: '🫘', fagioli: '🫘', haricots: '🫘', pupelės: '🫘',
  
  // ============================================================
  // DAIRY & EGGS
  // ============================================================
  milk: '🥛',
  молоко: '🥛', lapte: '🥛', mleko: '🥛', milch: '🥛',
  leche: '🥛', latte: '🥛', lait: '🥛', pienas: '🥛',
  
  eggs: '🥚', egg: '🥚',
  яйця: '🥚', яйца: '🥚', ouă: '🥚', jajka: '🥚', eier: '🥚',
  huevos: '🥚', uova: '🥚', oeufs: '🥚', œufs: '🥚', kiaušiniai: '🥚',
  
  yogurt: '🥛', yoghurt: '🥛',
  йогурт: '🥛', iaurt: '🥛', jogurt: '🥛', joghurt: '🥛',
  yogur: '🥛', yaourt: '🥛', jogurtas: '🥛',
  
  cheese: '🧀',
  сир: '🧀', сыр: '🧀', brânză: '🧀', ser: '🧀', käse: '🧀',
  queso: '🧀', formaggio: '🧀', fromage: '🧀', sūris: '🧀',
  mozzarella: '🧀', cheddar: '🧀', parmesan: '🧀', пармезан: '🧀',
  feta: '🧀', brie: '🧀', gouda: '🧀', ricotta: '🧀',
  
  butter: '🧈',
  масло: '🧈', unt: '🧈', masło: '🧈', mantequilla: '🧈',
  burro: '🧈', beurre: '🧈', sviestas: '🧈',
  
  cream: '🥛', 'sour cream': '🥛',
  вершки: '🥛', сметана: '🥛', сливки: '🥛',
  smântână: '🥛', śmietana: '🥛', sahne: '🥛', nata: '🥛',
  panna: '🥛', crème: '🥛', grietinėlė: '🥛', grietinė: '🥛',
  
  kefir: '🥛',
  кефір: '🥛', кефир: '🥛', chefir: '🥛', kefyras: '🥛',
  
  'cottage cheese': '🧀',
  'сир кисломолочний': '🧀', творог: '🧀', 'brânză de vaci': '🧀',
  twaróg: '🧀', quark: '🧀', requesón: '🧀', 'fromage blanc': '🧀', varškė: '🧀',
  
  // ============================================================
  // MEAT, FISH & PROTEIN
  // ============================================================
  chicken: '🍗',
  курка: '🍗', курица: '🍗', pui: '🍗', kurczak: '🍗', hähnchen: '🍗',
  pollo: '🍗', poulet: '🍗', vištiena: '🍗',
  
  beef: '🥩',
  яловичина: '🥩', говядина: '🥩', vită: '🥩', wołowina: '🥩',
  rindfleisch: '🥩', ternera: '🥩', manzo: '🥩', boeuf: '🥩', jautiena: '🥩',
  
  pork: '🥩', steak: '🥩', meat: '🥩',
  стейк: '🥩', stek: '🥩', friptură: '🥩', bistecca: '🥩', kepsnys: '🥩',
  'filete de carne': '🥩', biefstuk: '🥩',
  свинина: '🥩', porc: '🥩', wieprzowina: '🥩', schweinefleisch: '🥩',
  cerdo: '🥩', maiale: '🥩', kiauliena: '🥩', мясо: '🥩',
  "м'ясо": '🥩', carne: '🥩', fleisch: '🥩', viande: '🥩', mięso: '🥩',
  
  salmon: '🐟',
  лосось: '🐟', somon: '🐟', łosoś: '🐟', lachs: '🐟',
  salmón: '🐟', salmone: '🐟', saumon: '🐟', lašiša: '🐟',
  'куряча грудка': '🍗', 'куриная грудка': '🍗', 'chicken breast': '🍗',
  'грудка': '🍗', 'филе': '🐟', 'фарш': '🥩', 'фарш м\'ясний': '🥩',
  'мясной фарш': '🥩', 'minced meat': '🥩', 'ground meat': '🥩',
  
  fish: '🐟', tuna: '🐟', cod: '🐟',
  риба: '🐟', рыба: '🐟', pește: '🐟', ryba: '🐟', fisch: '🐟',
  pescado: '🐟', pesce: '🐟', poisson: '🐟', žuvis: '🐟',
  тунець: '🐟', тунец: '🐟', тріска: '🐟', треска: '🐟',
  
  ham: '🥓',
  шинка: '🥓', ветчина: '🥓', șuncă: '🥓', szynka: '🥓', schinken: '🥓',
  jamón: '🥓', prosciutto: '🥓', jambon: '🥓', kumpis: '🥓',
  
  bacon: '🥓',
  бекон: '🥓', boczek: '🥓', speck: '🥓', tocino: '🥓', pancetta: '🥓', šoninė: '🥓',
  
  sausage: '🌭', sausages: '🌭',
  ковбаса: '🌭', колбаса: '🌭', cârnat: '🌭', kiełbasa: '🌭', wurst: '🌭',
  salchicha: '🌭', salsiccia: '🌭', saucisse: '🌭', dešra: '🌭',
  
  turkey: '🦃',
  індичка: '🦃', индейка: '🦃', curcan: '🦃', indyk: '🦃', truthahn: '🦃',
  pavo: '🦃', tacchino: '🦃', dinde: '🦃', kalakutiena: '🦃',
  
  shrimp: '🦐', prawns: '🦐',
  креветки: '🦐', creveți: '🦐', krewetki: '🦐', garnelen: '🦐',
  camarones: '🦐', gamberi: '🦐', crevettes: '🦐', krevetės: '🦐',
  
  tofu: '🧈', тофу: '🧈',
  crab: '🦀', краб: '🦀',
  lobster: '🦞', омар: '🦞',
  mussels: '🦪', oysters: '🦪', мідії: '🦪', устриці: '🦪',
  lamb: '🍖', баранина: '🍖',
  duck: '🦆', качка: '🦆', утка: '🦆',
  
  // ============================================================
  // GRAINS & BAKERY
  // ============================================================
  bread: '🍞',
  хліб: '🍞', хлеб: '🍞', pâine: '🍞', chleb: '🍞', brot: '🍞',
  pan: '🍞', pane: '🍞', pain: '🍞', duona: '🍞',
  
  pasta: '🍝', spaghetti: '🍝', macaroni: '🍝', penne: '🍝', noodles: '🍜',
  макарони: '🍝', макароны: '🍝', paste: '🍝', makaron: '🍝', nudeln: '🍝',
  pâtes: '🍝', makaronai: '🍝',
  
  rice: '🍚',
  рис: '🍚', orez: '🍚', ryż: '🍚', reis: '🍚',
  arroz: '🍚', riso: '🍚', riz: '🍚', ryžiai: '🍚',
  
  oats: '🥣', oatmeal: '🥣', cereal: '🥣',
  вівсянка: '🥣', овсянка: '🥣', ovăz: '🥣', owsianka: '🥣', haferflocken: '🥣',
  avena: '🥣', 'flocons d\'avoine': '🥣', avižos: '🥣',
  пластівці: '🥣', хлопья: '🥣', cereale: '🥣', płatki: '🥣', müsli: '🥣',
  cereales: '🥣', cereali: '🥣', céréales: '🥣', dribsniai: '🥣',
  
  flour: '🌾',
  борошно: '🌾', мука: '🌾', făină: '🌾', mąka: '🌾', mehl: '🌾',
  harina: '🌾', farina: '🌾', farine: '🌾', miltai: '🌾',
  
  croissant: '🥐', croissants: '🥐',
  круасан: '🥐', круассан: '🥐', cruasán: '🥐', kruasanas: '🥐',
  
  bagel: '🥯', bagels: '🥯',
  pretzel: '🥨', pretzels: '🥨',
  cookie: '🍪', cookies: '🍪', biscuit: '🍪', biscuits: '🍪',
  печиво: '🍪', печенье: '🍪', biscuiți: '🍪', ciastka: '🍪', kekse: '🍪',
  galletas: '🍪', biscotti: '🍪', sausainiai: '🍪',
  cake: '🎂', торт: '🎂', tort: '🎂', ciasto: '🎂', kuchen: '🎂', pastel: '🎂', torta: '🎂', gâteau: '🎂', pyragas: '🎂',
  donut: '🍩', donuts: '🍩', пончик: '🍩', gogoașă: '🍩', pączek: '🍩',
  muffin: '🧁', muffins: '🧁', кекс: '🧁', маффін: '🧁',
  pancake: '🥞', pancakes: '🥞', млинці: '🥞', блины: '🥞',
  waffle: '🧇', waffles: '🧇', вафлі: '🧇', вафли: '🧇',
  crackers: '🍘', крекери: '🍘', крекеры: '🍘',
  
  // ============================================================
  // PANTRY ITEMS
  // ============================================================
  sugar: '🍬',
  цукор: '🍬', сахар: '🍬', zahăr: '🍬', cukier: '🍬', zucker: '🍬',
  azúcar: '🍬', zucchero: '🍬', sucre: '🍬', cukrus: '🍬',
  
  salt: '🧂',
  сіль: '🧂', соль: '🧂', sare: '🧂', sól: '🧂', salz: '🧂',
  sal: '🧂', sale: '🧂', sel: '🧂', druska: '🧂',
  
  'olive oil': '🫒', 'vegetable oil': '🫒', 'sunflower oil': '🫒', oil: '🫒',
  'оливкова олія': '🫒', 'оливковое масло': '🫒', 'ulei de măsline': '🫒',
  'oliwa z oliwek': '🫒', olivenöl: '🫒', 'aceite de oliva': '🫒',
  'olio d\'oliva': '🫒', 'huile d\'olive': '🫒', 'alyvuogių aliejus': '🫒',
  олія: '🫒', 'рослинна олія': '🫒', 'подсолнечное масло': '🫒',
  
  honey: '🍯',
  мед: '🍯', miere: '🍯', miód: '🍯', honig: '🍯',
  miel: '🍯', miele: '🍯', medus: '🍯',
  
  coffee: '☕',
  кава: '☕', кофе: '☕', cafea: '☕', kawa: '☕', kaffee: '☕',
  café: '☕', caffè: '☕', kava: '☕',
  
  tea: '🫖',
  чай: '🫖', ceai: '🫖', herbata: '🫖', tee: '🫖',
  té: '🫖', tè: '🫖', thé: '🫖', arbata: '🫖',
  
  ketchup: '🍅', кетчуп: '🍅', keczup: '🍅',
  mayonnaise: '🥫', mayo: '🥫', майонез: '🥫', maioneză: '🥫', majonez: '🥫', mayonesa: '🥫', maionese: '🥫', majonezas: '🥫',
  mustard: '🟡', гірчиця: '🟡', горчица: '🟡', muștar: '🟡', musztarda: '🟡', senf: '🟡', mostaza: '🟡', senape: '🟡', moutarde: '🟡', garstyčios: '🟡',
  'soy sauce': '🫙', 'соєвий соус': '🫙', 'соевый соус': '🫙', 'sos de soia': '🫙', 'sos sojowy': '🫙', sojasauce: '🫙', 'salsa de soja': '🫙', 'salsa di soia': '🫙', 'sauce soja': '🫙', 'sojų padažas': '🫙',
  'rice vinegar': '🫙', 'rice wine vinegar': '🫙', 'рисовий оцет': '🫙', 'рисовый уксус': '🫙', 'reisessig': '🫙', 'vinaigre de riz': '🫙', 'vinagre de arroz': '🫙', 'aceto di riso': '🫙', 'rijstazijn': '🫙', 'ocet ryżowy': '🫙', 'ryžių actas': '🫙', 'risvinäger': '🫙', 'riseddike': '🫙', 'riisietikka': '🫙', 'oțet de orez': '🫙',
  vinegar: '🫙', оцет: '🫙', уксус: '🫙', oțet: '🫙', ocet: '🫙', essig: '🫙', vinagre: '🫙', aceto: '🫙', vinaigre: '🫙', actas: '🫙',
  sauce: '🫙', salsa: '🫙', соус: '🫙', sos: '🫙',
  
  // Spices & Herbs
  spices: '🧂', seasoning: '🧂', herbs: '🌿',
  спеції: '🧂', специи: '🧂', condimente: '🧂', przyprawy: '🧂', gewürze: '🧂', especias: '🧂', spezie: '🧂', épices: '🧂', prieskoniai: '🧂',
  basil: '🌿', базилік: '🌿', базилик: '🌿', busuioc: '🌿', bazylia: '🌿', basilikum: '🌿', albahaca: '🌿', basilico: '🌿', basilic: '🌿', bazilikas: '🌿',
  oregano: '🌿', орегано: '🌿', origano: '🌿', origan: '🌿',
  cinnamon: '🌿', кориця: '🌿', корица: '🌿', scorțișoară: '🌿', cynamon: '🌿', zimt: '🌿', canela: '🌿', cannella: '🌿', cannelle: '🌿', cinamonas: '🌿',
  paprika: '🌶️', паприка: '🌶️', pimentón: '🌶️',
  'black pepper': '🌶️', 'чорний перець': '🌶️', 'чёрный перец': '🌶️', piper: '🌶️', pieprz: '🌶️', pfeffer: '🌶️', pimienta: '🌶️', pepe: '🌶️', poivre: '🌶️', pipirai: '🌶️',
  // Cumin
  cumin: '🧂', кмин: '🧂', кумін: '🧂', зіра: '🧂', зира: '🧂', chimion: '🧂', kmin: '🧂', kreuzkümmel: '🧂', comino: '🧂', cumino: '🧂', kmynai: '🧂',
  // Dill
  dill: '🌿', кріп: '🌿', укроп: '🌿', mărar: '🌿', koper: '🌿', eneldo: '🌿', aneto: '🌿', aneth: '🌿', krapai: '🌿',
  // Parsley
  parsley: '🌿', петрушка: '🌿', pătrunjel: '🌿', pietruszka: '🌿', petersilie: '🌿', perejil: '🌿', prezzemolo: '🌿', persil: '🌿', petražolės: '🌿',
  // Cilantro / Coriander
  cilantro: '🌿', coriander: '🌿', коріандр: '🌿', кориандр: '🌿', кінза: '🌿', кинза: '🌿', cilantru: '🌿', kolendra: '🌿', koriander: '🌿', coriandolo: '🌿', coriandre: '🌿', kalendra: '🌿',
  // Thyme
  thyme: '🌿', чебрець: '🌿', тимьян: '🌿', cimbru: '🌿', tymianek: '🌿', thymian: '🌿', tomillo: '🌿', timo: '🌿', thym: '🌿', čiobrelis: '🌿',
  // Rosemary
  rosemary: '🌿', розмарин: '🌿', rozmarin: '🌿', rozmaryn: '🌿', rosmarin: '🌿', romero: '🌿', rosmarino: '🌿', romarin: '🌿', rozmarinas: '🌿',
  // Bay leaf
  'bay leaf': '🌿', 'лавровий лист': '🌿', 'лавровый лист': '🌿', лавр: '🌿', dafin: '🌿', laurowy: '🌿', lorbeer: '🌿', laurel: '🌿', alloro: '🌿', laurier: '🌿', lauras: '🌿',
  // Mint
  mint: '🌿', "м'ята": '🌿', мята: '🌿', mentă: '🌿', mięta: '🌿', minze: '🌿', menta: '🌿', menthe: '🌿', mėta: '🌿',
  // Turmeric
  turmeric: '🧂', куркума: '🧂', curcuma: '🧂', kurkuma: '🧂', cúrcuma: '🧂',
  // Nutmeg
  nutmeg: '🧂', 'мускатний горіх': '🧂', 'мускатный орех': '🧂', nucșoară: '🧂', gałka: '🧂', muskatnuss: '🧂', 'nuez moscada': '🧂', 'noce moscata': '🧂', muscade: '🧂', muskatai: '🧂',
  // Chili / Hot pepper
  chili: '🌶️', 'chili pepper': '🌶️', 'hot pepper': '🌶️', 'чилі': '🌶️', 'чили': '🌶️', 'гострий перець': '🌶️', 'красный перец': '🌶️',
  // Clove
  clove: '🧂', гвоздика: '🧂', cuișoare: '🧂', goździki: '🧂', nelken: '🧂', clavo: '🧂', chiodi: '🧂', girofle: '🧂', gvazdikėliai: '🧂',
  // Curry powder
  'curry powder': '🧂', 'каррі': '🧂', 'карі': '🍛', 'карри': '🍛',
  
  // Canned goods
  canned: '🥫', can: '🥫', tin: '🥫', консерви: '🥫', консервы: '🥫', conserve: '🥫', konserwy: '🥫', konserven: '🥫', conservas: '🥫',
  'canned tomatoes': '🥫', 'canned tuna': '🥫', 'canned beans': '🥫', 'canned corn': '🥫',
  'tomato sauce': '🥫', 'томатний соус': '🥫', 'томатный соус': '🥫',
  'peanut butter': '🥜', 'арахісова паста': '🥜', 'арахисовая паста': '🥜',
  nutella: '🍫', нутелла: '🍫',
  jam: '🍯', jelly: '🍯', marmalade: '🍯',
  варення: '🍯', варенье: '🍯', джем: '🍯', gem: '🍯', dżem: '🍯', mermelada: '🍯', marmellata: '🍯', confiture: '🍯', uogienė: '🍯',
  
  // ============================================================
  // DRINKS
  // ============================================================
  water: '💧',
  вода: '💧', apă: '💧', woda: '💧', wasser: '💧',
  agua: '💧', acqua: '💧', eau: '💧', vanduo: '💧',
  
  juice: '🧃', 'orange juice': '🧃', 'apple juice': '🧃',
  сік: '🧃', сок: '🧃', suc: '🧃', sok: '🧃', saft: '🧃',
  zumo: '🧃', succo: '🧃', jus: '🧃', sultys: '🧃',
  
  cola: '🥤', soda: '🥤', 'coca-cola': '🥤', pepsi: '🥤', fanta: '🥤', sprite: '🥤',
  кола: '🥤', газировка: '🥤',
  
  'energy drink': '🥤', енергетик: '🥤', 'red bull': '🥤', monster: '🥤',
  
  beer: '🍺', пиво: '🍺', bere: '🍺', piwo: '🍺', bier: '🍺', cerveza: '🍺', birra: '🍺', bière: '🍺', alus: '🍺',
  wine: '🍷', вино: '🍷', vin: '🍷', wino: '🍷', wein: '🍷', vino: '🍷', vynas: '🍷',
  champagne: '🍾', шампанське: '🍾', шампанское: '🍾',
  
  // ============================================================
  // FROZEN
  // ============================================================
  'ice cream': '🍨', icecream: '🍨',
  морозиво: '🍨', мороженое: '🍨', înghețată: '🍨', lody: '🍨', eis: '🍨',
  helado: '🍨', gelato: '🍨', glace: '🍨', ledai: '🍨',
  
  frozen: '🧊', ice: '🧊', лід: '🧊', лёд: '🧊',
  'frozen pizza': '🍕', 'заморожена піца': '🍕', 'замороженная пицца': '🍕',
  'frozen fries': '🍟', 'frozen vegetables': '🥦', 'frozen berries': '🍓',
  'frozen chicken': '🍗', 'frozen fish': '🐟', 'frozen shrimp': '🦐',
  sorbet: '🍨', popsicle: '🍭',
  
  // ============================================================
  // READY MEALS
  // ============================================================
  pizza: '🍕', піца: '🍕', пицца: '🍕',
  burger: '🍔', hamburger: '🍔', бургер: '🍔', гамбургер: '🍔',
  sandwich: '🥪', сендвіч: '🥪', бутерброд: '🥪',
  hotdog: '🌭', 'hot dog': '🌭', хотдог: '🌭',
  fries: '🍟', 'french fries': '🍟', 'картопля фрі': '🍟', 'картошка фри': '🍟',
  soup: '🍲', суп: '🍲', supă: '🍲', zupa: '🍲', suppe: '🍲', sopa: '🍲', zuppa: '🍲', soupe: '🍲', sriuba: '🍲',
  stew: '🍲', curry: '🍛',
  sushi: '🍣', суші: '🍣', суши: '🍣',
  ramen: '🍜', рамен: '🍜',
  lasagna: '🍝', лазанья: '🍝',
  casserole: '🍲', leftovers: '🍱', meal: '🍱', 'meal prep': '🍱',
  salad: '🥗', салат: '🥗', salată: '🥗',
  taco: '🌮', burrito: '🌯', kebab: '🍢',
  dumplings: '🥟', вареники: '🥟', пельмені: '🥟', пельмени: '🥟',
  
  // ============================================================
  // SWEETS & SNACKS
  // ============================================================
  chocolate: '🍫',
  шоколад: '🍫', ciocolată: '🍫', czekolada: '🍫', schokolade: '🍫',
  chocolat: '🍫', šokoladas: '🍫',
  
  candy: '🍬', sweets: '🍬',
  цукерки: '🍬', конфеты: '🍬', bomboane: '🍬', cukierki: '🍬', süßigkeiten: '🍬',
  caramelos: '🍬', caramelle: '🍬', bonbons: '🍬', saldainiai: '🍬',
  
  chips: '🍟', crisps: '🍟',
  чіпси: '🍟', чипсы: '🍟', chipsuri: '🍟', chipsy: '🍟', kartoffelchips: '🍟',
  patatine: '🍟', traškučiai: '🍟',
  
  popcorn: '🍿', попкорн: '🍿',
  nuts: '🥜', горіхи: '🥜', орехи: '🥜', nuci: '🥜', orzechy: '🥜', nüsse: '🥜', nueces: '🥜', noci: '🥜', noix: '🥜', riešutai: '🥜',
  almonds: '🥜', мигдаль: '🥜', миндаль: '🥜',
  peanuts: '🥜', арахіс: '🥜', арахис: '🥜',
  walnuts: '🥜', 'волоські горіхи': '🥜', 'грецкие орехи': '🥜',
  cashews: '🥜', 'кешю': '🥜', кешью: '🥜',
  
  // ============================================================
  // PRESERVES & LONG-TERM
  // ============================================================
  pickles: '🥒', pickle: '🥒',
  'огірки мариновані': '🥒', 'соленые огурцы': '🥒', 'castraveți murați': '🥒',
  'ogórki kiszone': '🥒', gewürzgurken: '🥒', pepinillos: '🥒', cetriolini: '🥒',
  cornichons: '🥒', 'marinuoti agurkai': '🥒',
  
  olives: '🫒', olive: '🫒',
  оливки: '🫒', măsline: '🫒', oliwki: '🫒', oliven: '🫒',
  aceitunas: '🫒', alyvuogės: '🫒',
  
  sauerkraut: '🥬', 'квашена капуста': '🥬', 'квашеная капуста': '🥬', choucroute: '🥬',
  'dried fruits': '🍇', сухофрукти: '🍇', сухофрукты: '🍇',

  // ============================================================
  // COMPOUND / MULTILINGUAL PRODUCT NAMES
  // ============================================================
  'lemon juice': '🍋', 'лимонний сік': '🍋', 'лимонный сок': '🍋', 'suc de lămâie': '🍋', 'sok z cytryny': '🍋', zitronensaft: '🍋', 'zumo de limón': '🍋', 'succo di limone': '🍋', 'jus de citron': '🍋', 'citrinų sultys': '🍋',
  'coconut milk': '🥥', 'кокосове молоко': '🥥', 'кокосовое молоко': '🥥', 'lapte de cocos': '🥥', 'mleko kokosowe': '🥥', kokosmilch: '🥥', 'leche de coco': '🥥', 'latte di cocco': '🥥', 'lait de coco': '🥥', 'kokosų pienas': '🥥',
  'almond milk': '🥛', 'мигдальне молоко': '🥛', 'миндальное молоко': '🥛', 'lapte de migdale': '🥛', 'mleko migdałowe': '🥛', mandelmilch: '🥛', 'leche de almendras': '🥛', 'latte di mandorle': '🥛', "lait d'amande": '🥛', 'migdolų pienas': '🥛',
  'oat milk': '🥛', 'вівсяне молоко': '🥛', 'овсяное молоко': '🥛',
  'tomato paste': '🥫', 'томатна паста': '🥫', 'томатная паста': '🥫',
  'baking powder': '🧂', 'розпушувач': '🧂', 'разрыхлитель': '🧂', 'praf de copt': '🧂', 'proszek do pieczenia': '🧂', backpulver: '🧂', 'polvo de hornear': '🧂', lievito: '🧂', 'levure chimique': '🧂', 'kepimo milteliai': '🧂',
  'baking soda': '🧂', сода: '🧂', 'bicarbonat de sodiu': '🧂',
  сметанка: '🥛',
  'cream cheese': '🧀', 'вершковий сир': '🧀', 'сливочный сыр': '🧀', 'brânză cremă': '🧀',
  hummus: '🫘', хумус: '🧆',
  tahini: '🫘', тахіні: '🫘', тахини: '🫘',
  granola: '🥣', гранола: '🥣',
  tortilla: '🫓', тортилья: '🫓', тортілья: '🫓',
  pita: '🫓', піта: '🫓',
  'whipped cream': '🥛', 'збиті вершки': '🥛', 'взбитые сливки': '🥛',
  'maple syrup': '🍯', 'кленовий сироп': '🍯', 'кленовый сироп': '🍯',
  seaweed: '🌿', nori: '🌿', 'морська капуста': '🌿', 'морская капуста': '🌿', водорості: '🌿',
  quinoa: '🍚', кіноа: '🍚', киноа: '🍚',
  couscous: '🍚', кускус: '🍚',
  buckwheat: '🍚', гречка: '🍚', гречиха: '🍚', hrișcă: '🍚', gryka: '🍚', buchweizen: '🍚', 'trigo sarraceno': '🍚', 'grano saraceno': '🍚', 'sarrasin': '🍚', grikiai: '🍚',
  semolina: '🍚', манка: '🍚', манна: '🍚',

  // ============================================================
  // GENERIC WORDS A RECIPE OR A LIST USES, IN EVERY APP LANGUAGE
  // (the catalog names one product per key, so "Daržovių mišinys",
  // "Сушені трави" or "Корж із кунжутом" reached no key and drew the box)
  // ============================================================
  // Vegetables, the word on its own (ro/pt "legume(s)" is left out: in English it means pulses)
  vegetable: '🥬', vegetables: '🥬', овочі: '🥬', овочів: '🥬', овощи: '🥬', овощей: '🥬',
  warzywa: '🥬', warzyw: '🥬', gemüse: '🥬', verdura: '🥬', verduras: '🥬', verdure: '🥬',
  légume: '🥬', légumes: '🥬', daržovė: '🥬', daržovės: '🥬', daržovių: '🥬',
  groente: '🥬', groenten: '🥬', grönsak: '🥬', grönsaker: '🥬', grøntsag: '🥬', grøntsager: '🥬',
  vihannes: '🥬', vihannekset: '🥬', vihanneksia: '🥬', vegetais: '🥬', hortaliças: '🥬',
  // A mix of vegetables — the frozen-vegetables asset, the only mixed-vegetable picture the app owns
  'vegetable mix': 'emoji_0316', 'mixed vegetables': 'emoji_0316', 'mixed vegetable': 'emoji_0316',
  'овочева суміш': 'emoji_0316', 'суміш овочів': 'emoji_0316', 'овощная смесь': 'emoji_0316', 'смесь овощей': 'emoji_0316',
  'amestec de legume': 'emoji_0316', 'mieszanka warzywna': 'emoji_0316', 'mieszanka warzyw': 'emoji_0316',
  gemüsemischung: 'emoji_0316', gemüsemix: 'emoji_0316', 'mezcla de verduras': 'emoji_0316',
  'misto di verdure': 'emoji_0316', 'mélange de légumes': 'emoji_0316', 'daržovių mišinys': 'emoji_0316',
  groentemix: 'emoji_0316', 'gemengde groenten': 'emoji_0316', grönsaksblandning: 'emoji_0316',
  grøntsagsblanding: 'emoji_0316', vihannessekoitus: 'emoji_0316', 'mistura de legumes': 'emoji_0316',
  // Herbs, fresh or dried (same leaf as "herbs", basil, dill above)
  herb: '🌿', трави: '🌿', трава: '🌿', травы: '🌿', зелень: '🌿', ierburi: '🌿', verdețuri: '🌿',
  zioła: '🌿', zioło: '🌿', ziół: '🌿', kräuter: '🌿', hierbas: '🌿', hierba: '🌿', erbe: '🌿', 'erbe aromatiche': '🌿',
  herbes: '🌿', žolelės: '🌿', 'prieskoninės žolelės': '🌿', kruiden: '🌿', 'verse kruiden': '🌿',
  örter: '🌿', kryddörter: '🌿', urter: '🌿', krydderurter: '🌿', yrtit: '🌿', yrtti: '🌿', yrttejä: '🌿', ervas: '🌿',
  // Sesame (the seeds; "sesame oil" is its own catalog product and is matched first)
  sesame: 'emoji_0433', кунжут: 'emoji_0433', sezam: 'emoji_0433', sezamas: 'emoji_0433', susan: 'emoji_0433',
  sésamo: 'emoji_0433', sesamo: 'emoji_0433', sésame: 'emoji_0433', sesam: 'emoji_0433', seesami: 'emoji_0433', gergelim: 'emoji_0433',
  // Flatbreads (the same bread as tortilla and pita above)
  flatbread: '🫓', flatbreads: '🫓', корж: '🫓', коржі: '🫓', лаваш: '🫓', lavash: '🫓', лепешка: '🫓', лепёшка: '🫓',
  fladenbrot: '🫓', 'pan plano': '🫓', piadina: '🫓', paplotėlis: '🫓', paplotėliai: '🫓', lipie: '🫓',
  platbrood: '🫓', tunnbröd: '🫓', fladbrød: '🫓', rieska: '🫓',
};

/**
 * Remove diacritics/accents so accented words match regardless of how they are typed.
 * e.g. "măr" → "mar", "łosoś" → "losos", "brânză" → "branza".
 * Also normalizes Cyrillic combining marks (й→и, ё→е).
 */
function stripDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// All app languages whose `products.*` translations feed the emoji catalog.
const _CATALOG_LANGS = ['en', 'ua', 'ro', 'pl', 'de', 'es', 'it', 'fr', 'ru', 'lt', 'nl', 'sv', 'da', 'fi', 'pt'];

// Lazily-built maps that merge the hand-curated static map with the manual-add
// product catalog. The catalog defines the *ideal* emoji per product and is
// translated into every app language, so this guarantees that every product the
// app can hold resolves to its intended emoji in all languages.
let _mergedMap: Record<string, string> | null = null;
let _mergedSortedKeys: string[] | null = null;
let _mergedStrippedMap: Record<string, string> | null = null;
let _mergedStrippedSortedKeys: { key: string; stripped: string }[] | null = null;

function ensureMergedMaps(): void {
  if (_mergedMap) return;

  const merged: Record<string, string> = { ...productIconMap };

  // Names a catalog product has claimed so far, to notice when a second one
  // claims the same name.
  const catalogOwner = new Map<string, string>();

  const addName = (name: string | undefined, emoji: string, override: boolean): void => {
    if (!name || !emoji) return;
    const k = normalizeApostrophes(name.toLowerCase().trim());
    if (!k) return;
    let chosen = emoji;
    if (override) {
      const prev = catalogOwner.get(k);
      if (prev && prev !== emoji) {
        // Two catalog products share this translated name ("Сир" is cheese and
        // quark in Ukrainian, "Творог" cottage cheese and quark in Russian).
        // Where the curated Holo keyword map names a picture for the word, that
        // decision stands; otherwise the more popular product — the one
        // written later, see the ordering below — wins.
        const curated = getHoloIdFromKeyword(k);
        if (curated && resolveHoloId(prev) === curated && resolveHoloId(emoji) !== curated) chosen = prev;
      }
      catalogOwner.set(k, chosen);
    }
    if (override || !(k in merged)) merged[k] = chosen;
    const ns = k.replace(/\s+/g, '');
    if (ns && ns !== k && (override || !(ns in merged))) merged[ns] = chosen;
  };

  try {
    // Read every language's `products` bundle once (15 lookups, not per-product).
    const productBundles = _CATALOG_LANGS.map((lng) => {
      try {
        const bundle = i18n.getResourceBundle(lng, 'translation') as { products?: Record<string, unknown> } | undefined;
        return bundle?.products ?? {};
      } catch {
        return {};
      }
    });

    // Two catalog products can share one translated name ("Сир" is both cheese
    // and quark in Ukrainian, "Svampe" both mushroom and the cleaning sponge in
    // Danish). Least popular first, so the product people actually mean is the
    // one written last and the one that wins — the same rule productDetection
    // applies when it maps a name back to a catalog key.
    const byPopularity = [...PRODUCT_SUGGESTIONS].sort((a, b) => b.popularityRank - a.popularityRank);
    for (const p of byPopularity) {
      if (!p.emoji) continue;
      // Ideal catalog names (English default + every translation) win over the
      // static map so detection matches the catalog exactly.
      addName(p.defaultName, p.emoji, true);
      const suffix = p.nameKey.replace(/^products\./, '');
      for (const products of productBundles) {
        const value = (products as Record<string, unknown>)[suffix];
        if (typeof value === 'string') addName(value, p.emoji, true);
      }
      // Synonyms only fill gaps (never override an existing, more specific entry).
      if (p.synonyms) {
        for (const s of p.synonyms) addName(s, p.emoji, false);
      }
    }
  } catch {
    // If i18n/catalog is unavailable, fall back to the static map only.
  }

  _mergedMap = merged;
  _mergedSortedKeys = Object.keys(merged)
    .filter((k) => k.length >= 3)
    .sort((a, b) => b.length - a.length);
  _mergedPhraseKeys = _mergedSortedKeys.filter((k) => k.includes(' '));

  const sm: Record<string, string> = {};
  for (const key of Object.keys(merged)) {
    const sk = stripDiacritics(key);
    if (!(sk in sm)) sm[sk] = merged[key];
  }
  _mergedStrippedMap = sm;
  _mergedStrippedSortedKeys = _mergedSortedKeys.map((k) => ({ key: k, stripped: stripDiacritics(k) }));
}

// Multi-word keys checked as phrases before any single word can match
// ("protein bar" must beat the single word "bar").
let _mergedPhraseKeys: string[] | null = null;

// Splits product names into words on spaces AND punctuation, so USDA-style
// names like "Formulated Bar, SOUTH BEACH protein bar" produce clean words.
const ICON_WORD_SPLIT_RE = /[\s,.;:()[\]&/+!?'"]+/;

// Foreign-language catalog names that are also common English words. They only
// apply when they are the *whole* product name (exact tier); as one word among
// many they hijack unrelated products (fr "Bar" = sea bass → "Protein Bar" 🐟).
const AMBIGUOUS_ALIAS_KEYS = new Set(['bar']);

/** True when `keyword` occurs in `text` starting at a word boundary. */
function iconContainsAtWordStart(text: string, keyword: string): boolean {
  let idx = text.indexOf(keyword);
  while (idx !== -1) {
    if (idx === 0 || ICON_WORD_SPLIT_RE.test(text[idx - 1])) return true;
    idx = text.indexOf(keyword, idx + 1);
  }
  return false;
}

// Resolved-icon cache: avoids re-scanning the maps on every list re-render.
const _iconCache = new Map<string, string>();

/**
 * Get emoji icon for a product based on its name and category
 */
export function getProductIcon(productName: string, category?: string): string {
  const lowerName = normalizeApostrophes(productName.toLowerCase().trim());
  const cacheKey = `${lowerName}|${category || ''}`;
  const cached = _iconCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const result = resolveProductIcon(lowerName, category);
  // Bound cache size to avoid unbounded growth.
  if (_iconCache.size > 5000) _iconCache.clear();
  _iconCache.set(cacheKey, result);
  return result;
}


function resolveProductIcon(lowerName: string, category?: string): string {
  // B1.3: "Frozen peas" is peas. Strip state / storage words first; a name that
  // was only such words is the category's product, never ice.
  const base = stripStorageModifiers(lowerName);
  if (base !== lowerName) {
    if (!base) return categoryFallbackIcon(category);
    // A catalog product that is named with its storage word ("Frozen
    // Vegetables", "Šaldytos daržovės") owns a picture of its own; only a name
    // the catalog does not list whole is looked up without the modifier.
    ensureMergedMaps();
    const whole = _mergedMap![lowerName] ?? _mergedMap![lowerName.replace(/\s+/g, '')];
    return whole ?? resolveProductIcon(base, category);
  }

  ensureMergedMaps();
  const map = _mergedMap!;
  const sortedKeys = _mergedSortedKeys!;
  const strippedMap = _mergedStrippedMap!;
  const strippedSortedKeys = _mergedStrippedSortedKeys!;

  const noSpaceName = lowerName.replace(/\s+/g, '');

  // 1. Exact match
  if (map[lowerName]) {
    return map[lowerName];
  }
  
  // 2. No-space match (compound words)
  if (map[noSpaceName]) {
    return map[noSpaceName];
  }

  // 3. Multi-word phrase match (most specific, longest first): "SOUTH BEACH
  //    protein bar" must hit "protein bar" before the single word "bar" can.
  for (const key of _mergedPhraseKeys!) {
    if (iconContainsAtWordStart(lowerName, key)) return map[key];
  }

  // 4. Match individual words from product name (exact word matches are reliable)
  const words = lowerName.split(ICON_WORD_SPLIT_RE);
  for (const word of words) {
    if (word.length >= 2 && map[word] && !AMBIGUOUS_ALIAS_KEYS.has(word)) {
      return map[word];
    }
  }

  // 5. Substring match: longest key first to prefer specific over ambiguous matches
  // Use word-boundary check for short keys to prevent false positives (e.g. "milk" in "milka")
  for (const key of sortedKeys) {
    if (AMBIGUOUS_ALIAS_KEYS.has(key)) continue;
    if (lowerName.includes(key)) {
      if (key.length <= 4) {
        const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (!new RegExp(`\\b${escaped}\\b`).test(lowerName)) continue;
      }
      return map[key];
    }
  }

  // 5. Accent-insensitive retry: handles names typed with or without diacritics
  //    across all supported languages (ro, pl, de, fr, lt, etc.).
  const strippedName = stripDiacritics(lowerName);
  if (strippedName !== lowerName) {
    if (strippedMap[strippedName]) return strippedMap[strippedName];
    const strippedNoSpace = strippedName.replace(/\s+/g, '');
    if (strippedMap[strippedNoSpace]) return strippedMap[strippedNoSpace];
    for (const word of strippedName.split(ICON_WORD_SPLIT_RE)) {
      if (word.length >= 2 && strippedMap[word] && !AMBIGUOUS_ALIAS_KEYS.has(word)) return strippedMap[word];
    }
    for (const { key, stripped } of strippedSortedKeys) {
      if (AMBIGUOUS_ALIAS_KEYS.has(key)) continue;
      if (strippedName.includes(stripped)) {
        if (stripped.length <= 4) {
          const escaped = stripped.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          if (!new RegExp(`\\b${escaped}\\b`).test(strippedName)) continue;
        }
        return map[key];
      }
    }
  }

  // The catalog stores exactly one name per product per language ("Білок",
  // "Вівсянка"), so the same product written the way a recipe or a shopping
  // list writes it — a plural, an adjectival form, the dictionary base word —
  // matches no catalog key. The Holo keyword map holds those forms for every
  // supported language, and <HoloEmoji> already resolves its `name` through it,
  // so asking it here as well means a product that renders correctly on one
  // screen also resolves correctly where the icon is stored or where only the
  // emoji is passed on.
  const holoIdFromName = getHoloIdFromKeyword(lowerName);
  if (holoIdFromName) return holoIdFromName;

  return categoryFallbackIcon(category);
}


// B1.3 frozen / storage modifiers live in `lib/emoji/storageModifiers` (shared
// with the Holo keyword resolver); re-exported for the B1.3 table test.
export { stripStorageModifiers };

/** The category's emoji, or the plain box. Never ice for an unknown product. */
function categoryFallbackIcon(category?: string): string {
  // Fallback to category-based icons.
  //
  // "Vegetables & Fruits" is the category every unrecognised product is filed
  // under by default, so reaching here with it means two lookups failed rather
  // than that we know this is produce — and answering with a leafy green put a
  // lettuce next to herring and salt. A product whose name the catalog does
  // recognise never gets this far, so genuine produce keeps its own icon.
  if (category === INVENTORY_CATEGORIES.VEGETABLES_FRUITS) {
    // A plain box: nothing is known about this product, so never guess.
    return '📦';
  }

  if (category) {
    const categoryIconMap: Record<string, string> = {
      [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: '🥬',
      [INVENTORY_CATEGORIES.DAIRY_EGGS]: '🥛',
      [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: '🥩',
      [INVENTORY_CATEGORIES.GRAINS_BAKERY]: '🍞',
      [INVENTORY_CATEGORIES.FATS_OILS]: '🫒',
      [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: '🍱',
      [INVENTORY_CATEGORIES.SWEETS_SNACKS]: '🍫',
      [INVENTORY_CATEGORIES.GRAINS_PASTA]: '🍚',
      [INVENTORY_CATEGORIES.LEGUMES_BEANS]: '🫘',
      [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: '🧂',
      [INVENTORY_CATEGORIES.BAKING]: '🥐',
      [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: '🥫',
      [INVENTORY_CATEGORIES.DRINKS]: '🥤',
      [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: '🫙',
      // Freezer categories
      'frozen_protein': '🍗',
      'frozen_veggies': '🥦',
      'ready_meals': '🍕',
      'desserts': '🍨',
      'ice_smoothies': '🧊',
      // Long-term categories
      'bulk_storage': '📦',
      'ferments_pickles': '🥒',
      'preserves': '🍯',
      'emergency_shelf': '🥫',
    };

    if (categoryIconMap[category]) {
      return categoryIconMap[category];
    }
  }

  // Ultimate fallback
  return '📦';
}

/**
 * Get category icon based on category name
 */
export function getCategoryIcon(category: string): string {
  const categoryIconMap: Record<string, string> = {
    // Fridge categories
    [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: '🥬',
    [INVENTORY_CATEGORIES.DAIRY_EGGS]: '🥛',
    [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: '🥩',
    [INVENTORY_CATEGORIES.GRAINS_BAKERY]: '🍞',
    [INVENTORY_CATEGORIES.FATS_OILS]: '🫒',
    [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: '🍱',
    [INVENTORY_CATEGORIES.SWEETS_SNACKS]: '🍫',
    // Pantry categories
    [INVENTORY_CATEGORIES.GRAINS_PASTA]: '🍚',
    [INVENTORY_CATEGORIES.LEGUMES_BEANS]: '🫘',
    [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: '🧂',
    [INVENTORY_CATEGORIES.BAKING]: '🥐',
    [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: '🥫',
    [INVENTORY_CATEGORIES.DRINKS]: '🥤',
    [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: '🫙',
    // Freezer categories (backend format)
    'Frozen Protein': '🍗',
    'Frozen Veggies': '🥦',
    'Ready Meals': '🍕',
    'Desserts': '🍨',
    'Ice & Smoothies': '🧊',
    // Long-term categories (backend format)
    'Bulk Storage': '📦',
    'Ferments & Pickles': '🥒',
    'Preserves': '🍯',
    'Emergency Shelf': '🥫',
  };
  
  return categoryIconMap[category] || '📦';
}

/**
 * Get location icon based on storage location
 */
export function getLocationIcon(location: string): string {
  const locationIconMap: Record<string, string> = {
    'fridge': '🧊',
    'Fridge': '🧊',
    'freezer': '❄️',
    'Freezer': '❄️',
    'pantry': '🏠',
    'Pantry': '🏠',
    'longTerm': '📦',
    'Long-term': '📦',
  };
  
  return locationIconMap[location] || '📦';
}
