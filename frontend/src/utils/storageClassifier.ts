/**
 * Where a product belongs: Fridge, Freezer, Pantry or Long-Term.
 *
 * Two identical copies exist, backend/src/storage/classify.ts and
 * frontend/src/utils/storageClassifier.ts, and a frontend test fails when they
 * differ, so every add flow on either side places products by the same rules.
 * The file has no imports for that reason.
 *
 * A location the user chose or confirmed is never changed here. When it is
 * unsafe for the product (a perishable or frozen product at room temperature,
 * an opened jar outside the fridge) the decision carries `suggestedLocation`
 * and the location stays as it is. Pantry and Long-Term are never "corrected"
 * into each other: both are safe for shelf-stable food.
 *
 * Order of the automatic rules:
 *   1. packaging instructions and storage temperature
 *   2. frozen products                                  -> Freezer
 *   3. opened products that spoil once opened           -> Fridge
 *   4. explicit emergency / long-term stock words       -> Long-Term
 *   5. unopened preserves and ferments                  -> Long-Term
 *   6. canned, dried and UHT products                   -> Pantry
 *   7. bulk dry staples (5 kg+) and canned goods (12+)  -> Long-Term
 *   8. the product's own default (product rules, catalog)
 *   9. the category's default, with room-temperature produce, oils, nut
 *      butters, bread and shelf-stable sweets in the Pantry
 */

export type StorageLocation = 'fridge' | 'freezer' | 'pantry' | 'longTerm';

export type LongTermSection = 'bulk_storage' | 'ferments' | 'preserves' | 'emergency';

export type StorageReason =
  | 'user_choice'
  | 'instructions'
  | 'frozen'
  | 'opened'
  | 'long_term_words'
  | 'preserve'
  | 'ferment'
  | 'shelf_stable'
  | 'bulk'
  | 'product_default'
  | 'category_default';

export interface StorageInput {
  name: string;
  category?: string | null;
  /** Default location from the product rules or catalog, when known. */
  productLocation?: StorageLocation | null;
  /** A location the user chose or confirmed; returned unchanged. */
  userLocation?: StorageLocation | null;
  isOpen?: boolean | null;
  quantity?: number | null;
  unit?: string | null;
  /** Storage text from the pack, e.g. "Keep refrigerated at 2-6 °C". */
  instructions?: string | null;
  /** Storage temperature from the pack, in °C. */
  temperatureC?: number | null;
}

export interface StorageDecision {
  location: StorageLocation;
  source: 'user' | 'auto';
  reason: StorageReason;
  /** The Long-Term shelf, set whenever `location` is longTerm. */
  longTermSection: LongTermSection | null;
  /** Set only next to a user location that is unsafe for this product. */
  suggestedLocation: StorageLocation | null;
}

const WORD_CHAR = '\\p{L}\\p{N}';

/** Matches any term at the start of a word: "pickle" matches "pickled". */
function stems(terms: string[]): RegExp {
  return new RegExp(`(?<![${WORD_CHAR}])(?:${terms.join('|')})`, 'u');
}

/** Matches any term as a whole word. */
function words(terms: string[]): RegExp {
  return new RegExp(`(?<![${WORD_CHAR}])(?:${terms.join('|')})(?![${WORD_CHAR}])`, 'u');
}

/** Matches any term anywhere, for languages that build compounds. */
function infixes(terms: string[]): RegExp {
  return new RegExp(`(?:${terms.join('|')})`, 'u');
}

function normalize(text: string | null | undefined): string {
  return (text ?? '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

// ── Frozen ───────────────────────────────────────────────────────────────────

const THAWED = infixes([
  'thawed', 'defrosted', 'розмороз', 'розморож', 'размороз', 'разморож', 'atšildyt',
  'rozmroż', 'aufgetaut', 'descongel', 'scongel', 'décongel', 'decongel', 'tinad',
  'optøet', 'sulatet', 'ontdooid',
]);

const FREEZE_DRIED = infixes([
  'freeze[- ]?dried', 'lyophili', 'сублімов', 'сублимир', 'liofiliz', 'gefriergetrock',
  'lyofiliz', 'frystork', 'frysetørr', 'pakastekuivat', 'gevriesdroog',
]);

const FROZEN_WORDS = stems([
  'frozen', 'ice cream', 'ice pops?', 'ice lolly', 'ice cubes?', 'popsicle', 'sorbet',
  'gelato', 'заморож', 'морозив', 'пломбір', 'пломбир', 'ескімо', 'эскимо', 'užšaldyt',
  'šaldyt', 'ledai(?!\\p{L})', 'lody(?!\\p{L})', 'mrożon', 'zamrożon', 'speiseeis', 'eiscreme',
  'helado', 'glace(?!\\p{L})', 'înghețat', 'fryst', 'frysvar', 'frossen', 'frosne', 'dybfrost', 'pakaste',
  'jäätelö', 'diepvries', 'bevroren', 'sorvete',
]);

const FROZEN_INFIXES = infixes(['морожен', 'tiefkühl', 'tiefgekühl', 'gefror', 'surgel', 'congel']);

const ICE = words(['ice(?! (?:tea|coffee|latte))', 'ijs']);

function isFrozen(name: string): boolean {
  if (THAWED.test(name) || FREEZE_DRIED.test(name)) return false;
  return FROZEN_WORDS.test(name) || FROZEN_INFIXES.test(name) || ICE.test(name);
}

// ── Packaging instructions ───────────────────────────────────────────────────

const AFTER_OPENING = infixes([
  'after opening', 'once opened', 'when opened', 'після відкриття', 'після розкриття',
  'после вскрытия', 'после открытия', 'atidarius', 'atidarytą', 'po otwarciu',
  'nach dem öffnen', 'nach öffnen', 'una vez abierto', 'tras la apertura', "dopo l'apertura",
  'dopo apertura', 'après ouverture', "après l'ouverture", 'după deschidere', 'efter öppning',
  'efter öppnande', 'efter åbning', 'avaamisen jälkeen', 'avattuna', 'na opening', 'na openen',
  'após abertura', 'depois de aberto', 'após aberto',
]);

const FREEZER_INSTRUCTIONS = infixes([
  'keep frozen', 'store frozen', 'keep in (?:the |a )?freezer', 'store in (?:the |a )?freezer',
  'do not refreeze', 'зберігати (?:в|у) морозильн', 'зберігати (?:в|у) замороженому',
  'повторно не заморожувати', 'хранить в морозильн', 'хранить в замороженном',
  'повторно не замораживать', 'laikyti šaldiklyje', 'laikyti užšaldyt', 'w zamrażarce',
  'tiefgekühlt lagern', 'nicht wieder einfrieren', 'conservar congelado', 'no volver a congelar',
  'in congelatore', 'non ricongelare', 'au congélateur', 'ne pas recongeler', 'păstra congelat',
  'nu recongela', 'förvaras fryst', 'opbevares frost', 'må ikke genfryses', 'säilytä pakast',
  'diepvries bewaren', 'niet opnieuw invriezen', 'manter congelado', 'não voltar a congelar',
]);

const FRIDGE_INSTRUCTIONS = infixes([
  'keep refrigerated', 'store refrigerated', 'refrigerate', 'keep in (?:the |a )?fridge',
  'store in (?:the |a )?fridge', 'keep chilled', 'store chilled', '(?:в|у) холодильн',
  'хранить в холодильн', 'šaldytuv', 'w lodówce', 'im kühlschrank', 'gekühlt lagern',
  'gekühlt aufbewahren', 'en (?:el )?frigorífico', 'en (?:la )?nevera', 'conservar refrigerado',
  'mantener refrigerado', 'in frigo', 'au réfrigérateur', 'la frigider', 'i kylskåp',
  'förvaras kylt', 'i køleskab', 'jääkaapissa', 'gekoeld bewaren', 'in de koelkast',
  'no frigorífico', 'manter refrigerado', 'na geladeira',
]);

const ROOM_INSTRUCTIONS = infixes([
  'cool,? (?:and )?dry place', 'dry place', 'room temperature', 'сухому', 'прохолодному',
  'кімнатн', 'сухом месте', 'прохладном', 'комнатн', 'vėsioje', 'sausoje', 'kambario temperat',
  'suchym', 'chłodnym', 'temperaturze pokojowej', 'trocken', 'raumtemperatur', 'lugar fresco',
  'temperatura ambiente', 'luogo fresco', 'asciutto', 'endroit frais', 'endroit sec',
  'température ambiante', 'loc răcoros', 'loc uscat', 'temperatura camerei', 'torrt', 'svalt',
  'rumstemperatur', 'tørt', 'kuivassa', 'viileässä', 'huoneenlämpö', 'droog', 'kamertemperatuur',
  'local fresco', 'local seco',
]);

/** Splits pack text into what applies while closed and what applies once opened. */
function splitAfterOpening(text: string): { closed: string; opened: string } {
  const match = AFTER_OPENING.exec(text);
  if (!match) return { closed: text, opened: '' };
  const before = text.slice(0, match.index);
  const sentenceStart = Math.max(before.lastIndexOf('.'), before.lastIndexOf(';'), before.lastIndexOf('\n')) + 1;
  const rest = text.slice(match.index);
  const endOffset = rest.search(/[.;\n]/);
  const sentenceEnd = endOffset === -1 ? text.length : match.index + endOffset;
  return {
    closed: text.slice(0, sentenceStart) + text.slice(sentenceEnd),
    opened: text.slice(sentenceStart, sentenceEnd),
  };
}

/** Temperatures written with a degree sign; a dash between two numbers is a range. */
function temperatures(text: string): number[] {
  const ranged = text.replace(/(\d)\s*[-−–—]\s*(?=[+\d])/g, '$1 to ');
  const found: number[] = [];
  for (const m of ranged.matchAll(/([-−+]?)\s?(\d{1,2}(?:[.,]\d)?)\s?(?:°|º|˚)/g)) {
    const value = parseFloat(m[2].replace(',', '.'));
    found.push(m[1] === '-' || m[1] === '−' ? -value : value);
  }
  return found;
}

function locationFromTemperatures(temps: number[]): StorageLocation | null {
  if (temps.length === 0) return null;
  if (temps.some((t) => t <= -12)) return 'freezer';
  if (temps.every((t) => t <= 8)) return 'fridge';
  if (temps.every((t) => t >= 10)) return 'pantry';
  return null;
}

function locationFromInstructions(text: string, temperatureC: number | null | undefined): StorageLocation | null {
  if (typeof temperatureC === 'number' && Number.isFinite(temperatureC)) {
    const fromTemp = locationFromTemperatures([temperatureC]);
    if (fromTemp) return fromTemp;
  }
  if (!text) return null;
  if (FREEZER_INSTRUCTIONS.test(text)) return 'freezer';
  const fromText = locationFromTemperatures(temperatures(text));
  if (fromText) return fromText;
  if (FRIDGE_INSTRUCTIONS.test(text)) return 'fridge';
  if (ROOM_INSTRUCTIONS.test(text)) return 'pantry';
  return null;
}

// ── Product states ───────────────────────────────────────────────────────────

const LONG_TERM_WORDS = stems([
  'emergency', 'survival', 'long[- ]term', 'stockpile', 'bulk', 'mre(?!\\p{L})', 'недоторкан', 'аварійн',
  'запас', 'аварийн', 'atsarg', 'avarin', 'zapas', 'awaryjn', 'notvorrat', 'vorrat',
  'reserva de emergencia', 'emergenza', 'scorta', 'urgence', 'réserve', 'rezerv', 'urgență',
  'nödförråd', 'beredskap', 'nødlager', 'varmuusvara', 'hätävara', 'noodvoorraad', 'emergência',
]);

const EMERGENCY_WORDS = stems([
  'emergency', 'survival', 'mre(?!\\p{L})', 'недоторкан', 'аварійн', 'аварийн', 'avarin', 'awaryjn',
  'notvorrat', 'reserva de emergencia', 'emergenza', 'urgence', 'urgență', 'nödförråd',
  'beredskap', 'nødlager', 'varmuusvara', 'hätävara', 'noodvoorraad', 'emergência',
]);

const PRESERVES = stems([
  'jam(?!\\p{L})', 'jams(?!\\p{L})', 'marmalade', 'preserves', 'compote', 'pickle', 'chutney', 'home[- ]canned',
  'варення', 'джем', 'повидл', 'конфітюр', 'компот', 'маринов', 'соління', 'солоні огірк',
  'закрутк', 'варенье', 'повидло', 'конфитюр', 'маринован', 'соленья', 'соленые огурц',
  'закатк', 'dżem', 'konfitur', 'powidł', 'kompot', 'marynowan', 'ogórki konserwowe', 'przetwor',
  'marmelade', 'konfitüre', 'eingemacht', 'eingelegt', 'kompott', 'gewürzgurk', 'mermelada',
  'confitura', 'compota', 'encurtid', 'marmellata', 'confettura', 'sottaceti', 'confiture',
  'cornichon', 'gem(?!\\p{L})', 'dulceață', 'compot', 'murătur', 'zacusc', 'magiun', 'uogien', 'džem',
  'marinuot', 'sylt(?!\\p{L})', 'marmelad', 'inlagd', 'syltetøj', 'syltet', 'hillo', 'marmeladi',
  'etikkakurk', 'ingemaakt', 'augurk', 'geleia', 'picles',
]);

const FERMENTS = stems([
  'sauerkraut', 'fermented', 'квашен', 'ферментов', 'ферментир', 'kiszon', 'sauerkr',
  'choucroute', 'chucrut', 'crauti', 'varză murată', 'raugint', 'surkål', 'hapankaali',
  'zuurkool', 'miso',
]);

/** Ferments that are sold chilled and stay in the fridge even unopened. */
const CHILLED_FERMENTS = stems(['kimchi', 'кімчі', 'кимчи', 'kombucha', 'комбуч', 'kefir', 'кефір', 'кефир']);

const CANNED = stems([
  'canned', 'tinned', 'консерв', 'konserv', 'konserw', 'dosen', 'en lata', 'enlatad',
  'in scatola', 'en conserve', 'conserv', 'burk', 'dåse', 'säilyke', 'in blik',
]);

const DRIED = stems([
  'dried', 'dehydrated', 'сушен', 'сухофрукт', 'в\'ялен', 'вялен', 'džiovint', 'suszon',
  'getrocknet', 'secad', 'deshidratad', 'secch', 'séché', 'déshydraté', 'uscat', 'torkad',
  'tørret', 'kuivat', 'gedroogd', 'desidratad',
]);

const UHT = stems([
  'uht', 'long[- ]life', 'ультрапастер', 'ilgalaik', 'h-milch', 'larga duración',
  'lunga conservazione', 'longue conservation', 'lang houdbaar', 'longa vida',
]);

/** Products that spoil once opened and belong in the fridge from then on. */
const PERISHABLE_ONCE_OPENED = stems([
  'juice', 'milk', 'plant drink', 'oat drink', 'almond drink', 'soy drink', 'cream', 'mayo',
  'ketchup', 'pesto', 'tomato paste', 'passata', 'sauce', 'salsa', 'dressing', 'hummus', 'wine',
  'broth', 'stock(?! cubes?)', 'coconut milk', 'сік', 'сок', 'молок', 'вершк', 'сливк', 'майонез',
  'кетчуп', 'соус', 'томатна паста', 'томатная паста', 'бульйон(?!н)', 'бульон(?!н)', 'вино(?!град)', 'sult', 'pien',
  'grietin', 'majonez', 'kečup', 'padaž', 'sultys', 'sok', 'mlek', 'śmietan', 'keczup', 'sos',
  'saft', 'milch', 'sahne', 'soße', 'mayonnaise', 'zumo', 'jugo', 'leche', 'nata', 'succo',
  'latte', 'panna', 'maionese', 'jus', 'lait', 'crème', 'suc', 'lapte', 'smântân', 'maionez',
  'mjölk', 'grädde', 'majonnäs', 'mælk', 'fløde', 'mehu', 'maito', 'kerma', 'majonee', 'kastike',
  'melk', 'room(?!\\p{L})', 'mayonaise', 'saus', 'sumo', 'leite', 'natas', 'molho',
]);

/** Products that keep at room temperature even after opening. */
const ROOM_SAFE_ONCE_OPENED = stems([
  'honey', 'vinegar', 'oil', 'syrup', 'soy sauce', 'salt(?!\\p{L})', 'sugar', 'stock cube',
  'bouillon cube', 'мед(?!\\p{L})', 'оцет', 'уксус', 'олія', 'олива', 'масло оливков',
  'подсолнечн', 'сироп', 'соєвий соус', 'соевый соус', 'бульйонн', 'бульонн', 'сіль', 'соль',
  'цукор', 'сахар', 'medus', 'actas', 'aliej', 'sirup', 'druska', 'cukr', 'miód', 'ocet', 'olej',
  'syrop', 'sól', 'honig', 'essig', 'öl(?!\\p{L})', 'salz', 'zucker', 'miel', 'vinagre', 'aceite',
  'azúcar', 'miele', 'aceto', 'olio', 'zucchero', 'vinaigre', 'huile', 'sucre', 'miere', 'oțet',
  'ulei', 'zahăr', 'honung', 'ättika', 'olja', 'socker', 'honning', 'eddike', 'olie', 'sukker',
  'hunaja', 'etikka', 'öljy', 'sokeri', 'honing', 'azijn', 'suiker', 'mel(?!\\p{L})', 'azeite', 'açúcar',
]);

const DRY_STAPLES = stems([
  'rice', 'flour', 'sugar', 'buckwheat', 'oats', 'pasta', 'beans', 'lentils', 'grain',
  'рис', 'борошн', 'мука', 'цукор', 'сахар', 'гречк', 'вівсян', 'овсян', 'макарон',
  'квасол', 'фасол', 'сочевиц', 'чечевиц', 'крупа', 'ryž', 'milt', 'cukr', 'grikia', 'aviž',
  'ryż', 'mąk', 'kasz', 'reis', 'mehl', 'zucker', 'arroz', 'harina', 'azúcar', 'riso', 'farina',
  'riz', 'farine', 'orez', 'făin', 'zahăr', 'ris', 'mjöl', 'mel(?!\\p{L})', 'riisi', 'jauho', 'rijst',
  'bloem', 'meel', 'farinha',
]);

/** Produce that keeps at room temperature; only used when no product default is known. */
const ROOM_TEMP_PRODUCE = stems([
  'potato', 'onion', 'garlic', 'pumpkin', 'banana', 'картопл', 'картофел', 'цибул', 'часник',
  'чеснок', 'гарбуз', 'тыкв', 'банан', 'bulv', 'svogūn', 'česnak', 'moliūg', 'ziemniak', 'cebul',
  'czosn', 'dyni', 'kartoffel', 'zwiebel', 'knoblauch', 'kürbis', 'patata', 'cebolla',
  'calabaza', 'plátano', 'cipoll', 'aglio', 'zucca', 'pomme de terre', 'oignon', 'citrouille',
  'potiron', 'cartof', 'ceap', 'usturoi', 'dovleac', 'potatis', 'vitlök', 'pumpa', 'kartof',
  'hvidløg', 'græskar', 'peruna', 'sipuli', 'valkosipuli', 'kurpitsa', 'banaani', 'aardappel',
  'knoflook', 'pompoen', 'banaan', 'batata', 'cebola', 'abóbora',
]);

/** Kept outside the fridge in many households; never worth a warning. */
const COLD_OPTIONAL = stems([
  'egg', 'яйц', 'яєц', 'kiauš', 'jaj', 'eier', 'huevo', 'uov', 'œuf', 'oeuf', 'ouă', 'ägg', 'æg',
  'kananmun', 'ovo', 'butter', 'ghee', 'гхі', 'топлене масло', 'топленое масло', 'sviest', 'masło',
  'mantequilla', 'burro', 'beurre', 'unt(?!\\p{L})', 'smör', 'smør', 'voi(?!\\p{L})', 'boter', 'manteiga',
]);

const COLD_CATEGORIES = new Set(['dairy_eggs', 'meat_fish_protein', 'ready_meals_leftovers']);

const FRIDGE_CATEGORIES = new Set([
  'vegetables_fruits', 'dairy_eggs', 'meat_fish_protein', 'grains_bakery', 'fats_oils',
  'ready_meals_leftovers', 'sweets_snacks', 'just_used',
]);

const PANTRY_CATEGORIES = new Set([
  'grains_pasta', 'legumes_beans', 'spices_seasonings', 'baking', 'canned_goods_jars', 'drinks',
  'oils_vinegar_sauces',
]);

const DRY_STAPLE_CATEGORIES = new Set(['grains_pasta', 'legumes_beans', 'baking']);

const COUNT_UNITS = new Set([
  '', 'pcs', 'pc', 'piece', 'pieces', 'can', 'cans', 'tin', 'tins', 'jar', 'jars', 'шт', 'vnt',
  'szt', 'stk', 'stück', 'uds', 'ud', 'pz', 'pièces', 'buc', 'st', 'kpl',
]);

function massKg(quantity: number | null | undefined, unit: string | null | undefined): number | null {
  if (typeof quantity !== 'number' || !Number.isFinite(quantity)) return null;
  const u = normalize(unit);
  if (u === 'kg' || u === 'кг') return quantity;
  if (u === 'g' || u === 'г') return quantity / 1000;
  if (u === 'lb' || u === 'lbs') return quantity * 0.4536;
  return null;
}

function isBulk(name: string, category: string, quantity: number | null | undefined, unit: string | null | undefined): boolean {
  const kg = massKg(quantity, unit);
  if (kg !== null && kg >= 5 && (DRY_STAPLE_CATEGORIES.has(category) || DRY_STAPLES.test(name))) return true;
  const isCanned = category === 'canned_goods_jars' || CANNED.test(name);
  return isCanned && typeof quantity === 'number' && quantity >= 12 && COUNT_UNITS.has(normalize(unit));
}

function isPerishableOnceOpened(name: string, category: string): boolean {
  if (ROOM_SAFE_ONCE_OPENED.test(name)) return false;
  return (
    category === 'canned_goods_jars' ||
    PRESERVES.test(name) ||
    FERMENTS.test(name) ||
    CANNED.test(name) ||
    UHT.test(name) ||
    PERISHABLE_ONCE_OPENED.test(name)
  );
}

function isFerment(name: string, category: string): boolean {
  if (category === 'dairy_eggs' || category === 'drinks' || CHILLED_FERMENTS.test(name)) return false;
  return FERMENTS.test(name);
}

/** The Long-Term shelf a product belongs on. */
export function longTermSectionFor(name: string, category?: string | null): LongTermSection {
  const n = normalize(name);
  const cat = category ?? '';
  if (EMERGENCY_WORDS.test(n)) return 'emergency';
  if (isFerment(n, cat)) return 'ferments';
  if (PRESERVES.test(n) || CANNED.test(n) || cat === 'canned_goods_jars') return 'preserves';
  return 'bulk_storage';
}

/** Fats that need the fridge; other fats (oils, nut butters) keep at room temperature. */
const CHILLED_FATS = stems([
  'butter', 'margarin', 'ghee', 'lard', 'масло вершков', 'вершкове масло', 'сливочное масло', 'масло(?!\\p{L})',
  'маргарин', 'сало', 'sviest', 'margar', 'masło', 'smalec', 'mantequilla', 'burro', 'beurre', 'unt(?!\\p{L})',
  'smör', 'smør', 'voi(?!\\p{L})', 'boter', 'manteiga',
]);

const NUT_BUTTERS = stems([
  '(?:almond|peanut|cashew|hazelnut|nut|seed|sunflower|pistachio) butter', 'арахісов', 'арахисов', 'горіхов',
  'ореховая паста', 'riešutų sviest', 'masło orzech', 'erdnussbutter', 'mantequilla de', 'beurre de cacahu',
  'jordnötssmör', 'peanøttsmør', 'pindakaas', 'manteiga de amendoim',
]);

/** Sweets that need the fridge; the rest of the category keeps at room temperature. */
const CHILLED_SWEETS = stems([
  'cake', 'dessert', 'pudding', 'cheesecake', 'tiramisu', 'mousse', 'eclair', 'pancake', 'crêpe', 'crepe',
  'млинц', 'млинч', 'блин', 'blyn', 'naleśnik', 'pfannkuchen', 'crespell', 'clătit', 'торт', 'тістеч', 'пирожн',
  'десерт', 'пудинг', 'сирник', 'tort', 'pyrag', 'desert', 'ciast', 'kuchen', 'pastel', 'torta', 'gâteau',
  'prăjitur', 'kaka', 'tårta', 'kage', 'kakku', 'taart', 'bolo',
]);

function categoryDefault(name: string, category: string): StorageLocation {
  if (category === 'vegetables_fruits' && ROOM_TEMP_PRODUCE.test(name)) return 'pantry';
  if (category === 'fats_oils') return CHILLED_FATS.test(name) && !NUT_BUTTERS.test(name) ? 'fridge' : 'pantry';
  if (category === 'sweets_snacks') return CHILLED_SWEETS.test(name) ? 'fridge' : 'pantry';
  if (category === 'grains_bakery') return 'pantry';
  if (PANTRY_CATEGORIES.has(category)) return 'pantry';
  if (FRIDGE_CATEGORIES.has(category)) return 'fridge';
  return 'fridge';
}

function decide(location: StorageLocation, reason: StorageReason, name: string, category: string): StorageDecision {
  return {
    location,
    source: 'auto',
    reason,
    longTermSection: location === 'longTerm' ? longTermSectionFor(name, category) : null,
    suggestedLocation: null,
  };
}

function autoPlacement(input: StorageInput): StorageDecision {
  const name = normalize(input.name);
  const category = input.category ?? '';
  const open = input.isOpen === true;
  const pack = splitAfterOpening(normalize(input.instructions));

  // Once opened, the opened-state text wins, and "cool, dry place" (written
  // for the closed pack) no longer says anything.
  const fromOpenedPack = open ? locationFromInstructions(pack.opened, null) : null;
  const fromClosedPack = locationFromInstructions(pack.closed, input.temperatureC);
  const fromPack = fromOpenedPack ?? (open && fromClosedPack === 'pantry' ? null : fromClosedPack);
  if (fromPack) return decide(fromPack, 'instructions', name, category);

  if (isFrozen(name)) return decide('freezer', 'frozen', name, category);

  if (open && isPerishableOnceOpened(name, category)) return decide('fridge', 'opened', name, category);

  if (LONG_TERM_WORDS.test(name)) return decide('longTerm', 'long_term_words', name, category);

  if (!open) {
    if (isFerment(name, category)) return decide('longTerm', 'ferment', name, category);
    if (PRESERVES.test(name)) return decide('longTerm', 'preserve', name, category);
  }

  if (isBulk(name, category, input.quantity, input.unit)) return decide('longTerm', 'bulk', name, category);

  if (!open && (CANNED.test(name) || DRIED.test(name) || FREEZE_DRIED.test(name) || UHT.test(name))) {
    return decide('pantry', 'shelf_stable', name, category);
  }

  // Above the product default: name-based detection files all produce and all
  // sweets under the fridge.
  if (!open && category === 'vegetables_fruits' && ROOM_TEMP_PRODUCE.test(name)) {
    return decide('pantry', 'category_default', name, category);
  }
  if (category === 'sweets_snacks' && !CHILLED_SWEETS.test(name)) {
    return decide('pantry', 'category_default', name, category);
  }

  if (input.productLocation) return decide(input.productLocation, 'product_default', name, category);

  return decide(categoryDefault(name, category), 'category_default', name, category);
}

/** True when leaving the product at room temperature would be unsafe. */
function needsCold(auto: StorageDecision, input: StorageInput): boolean {
  if (auto.location !== 'fridge' && auto.location !== 'freezer') return false;
  if (auto.reason === 'instructions' || auto.reason === 'frozen' || auto.reason === 'opened') return true;
  const name = normalize(input.name);
  return COLD_CATEGORIES.has(input.category ?? '') && !COLD_OPTIONAL.test(name);
}

export function classifyStorage(input: StorageInput): StorageDecision {
  const auto = autoPlacement(input);
  const user = input.userLocation;
  if (!user) return auto;

  let suggestedLocation: StorageLocation | null = null;
  const atRoomTemperature = user === 'pantry' || user === 'longTerm';
  if (atRoomTemperature && needsCold(auto, input)) suggestedLocation = auto.location;

  return {
    location: user,
    source: 'user',
    reason: 'user_choice',
    longTermSection: user === 'longTerm' ? longTermSectionFor(input.name, input.category) : null,
    suggestedLocation,
  };
}
