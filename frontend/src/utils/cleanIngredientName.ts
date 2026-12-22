/**
 * Extracts a short, clean product name from a verbose recipe ingredient string.
 * Strips preparation details, embedded quantities/units, and parenthetical info.
 *
 * Examples:
 *   "Cooked chicken breast, diced - 450 g (15.87 oz)" → "Chicken breast"
 *   "Приготована куряча грудка, нарізана кубиками"     → "Куряча грудка"
 *   "Нут, зціджений"                                   → "Нут"
 *   "Fresh parsley, finely chopped"                     → "Parsley"
 *   "Olive oil"                                         → "Olive oil"
 */

const PREPARATION_WORDS_EN = [
  'cooked', 'raw', 'fresh', 'frozen', 'dried', 'canned', 'organic',
  'diced', 'chopped', 'sliced', 'minced', 'grated', 'shredded', 'crushed',
  'cubed', 'julienned', 'peeled', 'deseeded', 'pitted', 'trimmed',
  'cubes', 'chunks', 'strips', 'pieces', 'bits', 'wedges', 'rings', 'slices', 'halves',
  'boneless', 'skinless', 'bone-in', 'skin-on',
  'finely', 'roughly', 'thinly', 'thickly', 'coarsely',
  'halved', 'quartered', 'whole', 'ground',
  'melted', 'softened', 'room-temperature', 'chilled', 'warmed',
  'drained', 'rinsed', 'strained', 'sifted', 'toasted',
  'unsalted', 'salted', 'smoked', 'roasted', 'grilled', 'steamed', 'boiled', 'fried',
  'blanched', 'marinated', 'seasoned', 'packed',
];

const PREPARATION_WORDS_UK = [
  'приготована', 'приготований', 'приготоване', 'свіжа', 'свіжий', 'свіже',
  'заморожена', 'заморожений', 'заморожене', 'сушена', 'сушений', 'сушене',
  'консервована', 'консервований', 'органічна', 'органічний',
  'нарізана', 'нарізаний', 'нарізане', 'нарізана кубиками', 'нарізаний кубиками',
  'подрібнена', 'подрібнений', 'посічена', 'посічений',
  'натерта', 'натертий', 'натерте', 'тонко нарізана', 'тонко нарізаний',
  'очищена', 'очищений', 'очищене',
  'без кісток', 'без шкіри', 'зціджений', 'зціджена', 'зціджене',
  'промита', 'промитий', 'промите',
  'розтоплена', 'розтоплений', 'розтоплене',
  'несолона', 'несолоний', 'солона', 'солоний',
  'копчена', 'копчений', 'копчене',
  'смажена', 'смажений', 'смажене',
  'варена', 'варений', 'варене',
  'тушкована', 'тушкований', 'тушковане',
  'запечена', 'запечений', 'запечене',
  'маринована', 'маринований', 'мариноване',
  'дрібно', 'крупно', 'тонко',
];

const PREPARATION_WORDS_RU = [
  'приготовленная', 'приготовленный', 'приготовленное', 'свежая', 'свежий', 'свежее',
  'замороженная', 'замороженный', 'замороженное', 'сушёная', 'сушёный', 'сушёное',
  'консервированная', 'консервированный', 'органическая', 'органический',
  'нарезанная', 'нарезанный', 'нарезанное', 'нарезанная кубиками', 'нарезанный кубиками',
  'измельчённая', 'измельчённый', 'рубленая', 'рубленый',
  'натёртая', 'натёртый', 'натёртое', 'тонко нарезанная', 'тонко нарезанный',
  'очищенная', 'очищенный', 'очищенное',
  'без костей', 'без кожи', 'процеженный', 'процеженная', 'процеженное',
  'промытая', 'промытый', 'промытое',
  'растопленная', 'растопленный', 'растопленное',
  'несолёная', 'несолёный', 'солёная', 'солёный',
  'копчёная', 'копчёный', 'копчёное',
  'жареная', 'жареный', 'жареное',
  'варёная', 'варёный', 'варёное',
  'тушёная', 'тушёный', 'тушёное',
  'запечённая', 'запечённый', 'запечённое',
  'маринованная', 'маринованный', 'маринованное',
  'мелко', 'крупно', 'тонко',
];

const PREPARATION_WORDS_LT = [
  'virta', 'virtas', 'virti', 'virtos',
  'šviežia', 'šviežias', 'šviežios', 'švieži',
  'šaldyta', 'šaldytas', 'šaldyti', 'šaldytos',
  'džiovinta', 'džiovintas', 'džiovinti', 'džiovintos',
  'konservuota', 'konservuotas', 'konservuoti',
  'ekologiška', 'ekologiškas',
  'supjaustyta', 'supjaustytas', 'supjaustyti', 'supjaustyta kubeliais', 'supjaustytas kubeliais',
  'smulkinta', 'smulkintas', 'smulkinti',
  'tarkuota', 'tarkuotas', 'tarkuoti',
  'lupta', 'luptas', 'lupti',
  'be kauliukų', 'be odos',
  'nusausinta', 'nusausintas', 'nusausinti',
  'rūkyta', 'rūkytas', 'rūkyti',
  'kepta', 'keptas', 'kepti',
  'griliuota', 'griliuotas', 'griliuoti',
  'troškinta', 'troškinas', 'troškinti',
  'marinuota', 'marinuotas', 'marinuoti',
  'smulkiai', 'stambiai', 'plonai',
  'liesa', 'liesas', 'liesi', 'liesos',
  'griežinėliais', 'juostelėmis', 'gabaliukais', 'kubeliais', 'skiltelėmis',
  'juostelės', 'juostelėse', 'skiltelės', 'žiedynai', 'žiedynų',
  'susmulkinta', 'susmulkintas', 'supjaustyta griežinėliais', 'supjaustytas kubeliais',
];

const PREPARATION_WORDS_PL = [
  'gotowana', 'gotowany', 'gotowane',
  'świeża', 'świeży', 'świeże',
  'mrożona', 'mrożony', 'mrożone',
  'suszona', 'suszony', 'suszone',
  'konserwowana', 'konserwowany',
  'ekologiczna', 'ekologiczny',
  'pokrojona', 'pokrojony', 'pokrojone', 'pokrojona w kostkę', 'pokrojony w kostkę',
  'posiekana', 'posiekany', 'drobno pokrojona', 'drobno pokrojony',
  'starta', 'starty', 'starte',
  'obrana', 'obrany', 'obrane',
  'bez kości', 'bez skóry',
  'odcedzona', 'odcedzony', 'odcedzone',
  'wędzona', 'wędzony', 'wędzone',
  'smażona', 'smażony', 'smażone',
  'pieczona', 'pieczony', 'pieczone',
  'grillowana', 'grillowany', 'grillowane',
  'duszona', 'duszony', 'duszone',
  'marynowana', 'marynowany', 'marynowane',
  'drobno', 'grubo', 'cienko',
  'chuda', 'chudy', 'chude',
];

const PREPARATION_WORDS_RO = [
  'fiert', 'fiartă', 'fierți', 'fierte',
  'proaspăt', 'proaspătă', 'proaspeți', 'proaspete',
  'congelat', 'congelată', 'congelați', 'congelate',
  'uscat', 'uscată', 'uscați', 'uscate',
  'conservat', 'conservată',
  'ecologic', 'ecologică',
  'tăiat', 'tăiată', 'tăiați', 'tăiate', 'tăiat cubulețe', 'tăiată cubulețe',
  'tocat', 'tocată', 'mărunțit', 'mărunțită',
  'ras', 'rasă',
  'curățat', 'curățată', 'curățați', 'curățate',
  'fără os', 'fără piele',
  'scurs', 'scursă',
  'afumat', 'afumată', 'afumați', 'afumate',
  'prăjit', 'prăjită', 'prăjiți', 'prăjite',
  'la grătar',
  'înăbușit', 'înăbușită',
  'marinat', 'marinată', 'marinați', 'marinate',
  'fin', 'grosier', 'subțire',
  'slab', 'slabă',
];

const PREPARATION_WORDS_DE = [
  'gekocht', 'gekochte', 'gekochter', 'gekochtes',
  'frisch', 'frische', 'frischer', 'frisches',
  'gefroren', 'gefrorene', 'gefrorener', 'gefrorenes',
  'getrocknet', 'getrocknete', 'getrockneter', 'getrocknetes',
  'konserviert', 'konservierte',
  'bio',
  'gewürfelt', 'gewürfelte', 'in würfel geschnitten',
  'gehackt', 'gehackte', 'gehackter',
  'gerieben', 'geriebene', 'geriebener',
  'geschält', 'geschälte', 'geschälter',
  'entbeint', 'ohne knochen', 'ohne haut',
  'abgetropft', 'abgetropfte',
  'geräuchert', 'geräucherte', 'geräucherter', 'geräuchertes',
  'gebraten', 'gebratene', 'gebratener', 'gebratenes',
  'gegrillt', 'gegrillte', 'gegrillter',
  'geschmort', 'geschmorte',
  'mariniert', 'marinierte',
  'fein', 'grob', 'dünn',
  'mager', 'magere', 'magerer', 'mageres',
  'geschnitten', 'geschnittene', 'in scheiben', 'in streifen',
];

const PREPARATION_WORDS_ES = [
  'cocido', 'cocida', 'cocidos', 'cocidas',
  'fresco', 'fresca', 'frescos', 'frescas',
  'congelado', 'congelada', 'congelados', 'congeladas',
  'seco', 'seca', 'secos', 'secas',
  'enlatado', 'enlatada',
  'orgánico', 'orgánica',
  'cortado', 'cortada', 'cortado en cubos', 'cortada en cubos',
  'picado', 'picada',
  'rallado', 'rallada',
  'pelado', 'pelada',
  'sin hueso', 'sin piel',
  'escurrido', 'escurrida',
  'ahumado', 'ahumada',
  'frito', 'frita', 'fritos', 'fritas',
  'asado', 'asada', 'asados', 'asadas',
  'a la parrilla',
  'estofado', 'estofada',
  'marinado', 'marinada',
  'finamente', 'grueso',
  'magro', 'magra',
  'en rodajas', 'en tiras', 'en cubos',
];

const PREPARATION_WORDS_IT = [
  'cotto', 'cotta', 'cotti', 'cotte',
  'fresco', 'fresca', 'freschi', 'fresche',
  'congelato', 'congelata', 'congelati', 'congelate',
  'essiccato', 'essiccata',
  'in scatola',
  'biologico', 'biologica',
  'tagliato', 'tagliata', 'tagliato a cubetti', 'tagliata a cubetti',
  'tritato', 'tritata',
  'grattugiato', 'grattugiata',
  'sbucciato', 'sbucciata',
  'disossato', 'senza pelle',
  'scolato', 'scolata',
  'affumicato', 'affumicata',
  'fritto', 'fritta', 'fritti', 'fritte',
  'arrosto', 'arrostito', 'arrostita',
  'alla griglia',
  'brasato', 'brasata',
  'marinato', 'marinata',
  'finemente', 'grossolanamente',
  'magro', 'magra',
  'a fette', 'a strisce', 'a dadini',
];

const PREPARATION_WORDS_FR = [
  'cuit', 'cuite', 'cuits', 'cuites',
  'frais', 'fraîche', 'fraîches',
  'congelé', 'congelée', 'congelés', 'congelées',
  'séché', 'séchée',
  'en conserve',
  'biologique', 'bio',
  'coupé', 'coupée', 'coupé en dés', 'coupée en dés',
  'haché', 'hachée',
  'râpé', 'râpée',
  'épluché', 'épluchée', 'pelé', 'pelée',
  'désossé', 'sans peau',
  'égoutté', 'égouttée',
  'fumé', 'fumée',
  'frit', 'frite', 'frits', 'frites',
  'rôti', 'rôtie', 'rôtis', 'rôties',
  'grillé', 'grillée',
  'braisé', 'braisée',
  'mariné', 'marinée',
  'finement', 'grossièrement',
  'maigre',
  'en tranches', 'en lanières', 'en cubes',
];

/**
 * Amount nouns that a recipe can put in front of the product instead of after
 * it ("Дрібка солі", "Pinch of salt", "Une pincée de sel"). They are part of the
 * amount, not the name, so leaving them in gives the shopping list an item
 * called "Pinch of salt" that no product lookup can match — which is how such
 * rows ended up with a stranger's emoji and aisle.
 *
 * Only unambiguous amount words belong here: anything that could also start a
 * real product name would eat part of it.
 */
const LEADING_AMOUNT_WORDS = [
  // English — the connecting "of" is handled by the pattern below
  'pinch', 'dash', 'handful', 'splash', 'drizzle', 'sprinkle',
  // Ukrainian
  'дрібка', 'дрібку', 'дрiбка', 'щіпка', 'щіпку', 'жменя', 'жменю',
  // Russian
  'щепотка', 'щепотку', 'щепоть', 'горсть',
  // Polish / Lithuanian / Romanian / German / Spanish / Italian / French.
  // Romanian "praf" is deliberately absent: it means powder, and "praf de copt"
  // is baking powder — a product name, not an amount.
  'szczypta', 'garść', 'žiupsnelis', 'sauja', 'vârf de cuțit',
  'eine prise', 'prise', 'pincée', 'pizca', 'pizzico', 'puñado',
].sort((a, b) => b.length - a.length);

/**
 * A leading amount word plus whatever joins it to the product: "pinch of salt",
 * "pincée de sel", "щіпка солі" (nothing at all).
 */
const LEADING_AMOUNT_RE = new RegExp(
  `^(?:${LEADING_AMOUNT_WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})` +
    `\\s+(?:of|de|di|des|du|d')?\\s*`,
  'i',
);

const ALL_PREP_WORDS = [
  ...PREPARATION_WORDS_EN,
  ...PREPARATION_WORDS_UK,
  ...PREPARATION_WORDS_RU,
  ...PREPARATION_WORDS_LT,
  ...PREPARATION_WORDS_PL,
  ...PREPARATION_WORDS_RO,
  ...PREPARATION_WORDS_DE,
  ...PREPARATION_WORDS_ES,
  ...PREPARATION_WORDS_IT,
  ...PREPARATION_WORDS_FR,
].sort((a, b) => b.length - a.length);

export function cleanIngredientName(raw: string): string {
  if (!raw || typeof raw !== 'string') return raw || '';

  let name = raw.trim();

  // Remove leading bullets, dots, dashes
  name = name.replace(/^[\s.\-•*]+/, '').trim();

  // Remove everything after " - " when followed by a number (quantity info)
  name = name.replace(/\s*-\s*\d[\d.,/]*\s*.*/i, '');

  // Remove parenthetical content with numbers/units: "(15.87 oz)", "(500 g)", "(2 cups)"
  name = name.replace(/\s*\([^)]*\d[^)]*\)/g, '');

  // Remove trailing quantities: "450 g", "2 cups", "100 ml", "1 шт", "3 зубчики"
  name = name.replace(/\s+\d[\d.,/]*\s*(g|kg|ml|l|oz|lb|lbs|cup|cups|tbsp|tsp|pieces?|pcs|шт|зубчик[иів]?|стакан[иів]?|ложк[аиі]?|грам[ів]?|кг|мл|л|vnt|buc|szt|stk|stück|pz|pezzi|unités?)\b.*$/i, '');

  // Remove standalone trailing numbers
  name = name.replace(/\s+\d[\d.,/]*\s*$/, '');

  // Strip preparation details after comma
  const commaIdx = name.indexOf(',');
  if (commaIdx > 0) {
    const afterComma = name.slice(commaIdx + 1).trim().toLowerCase();
    const isPrep = ALL_PREP_WORDS.some((w) => afterComma.startsWith(w));
    if (isPrep) {
      name = name.slice(0, commaIdx).trim();
    }
  }

  // Remove a leading amount noun, but never the whole name: "Pinch" on its own
  // is all we know about the ingredient, so it stays.
  const withoutAmount = name.replace(LEADING_AMOUNT_RE, '').trim();
  if (withoutAmount) {
    name = withoutAmount;
  }

  // Remove leading preparation words (multi-word first, then single-word)
  const nameLower = name.toLowerCase();
  for (const prep of ALL_PREP_WORDS) {
    if (nameLower.startsWith(prep + ' ')) {
      name = name.slice(prep.length).trim();
      break;
    }
  }

  // Capitalize first letter
  if (name.length > 0) {
    name = name.charAt(0).toUpperCase() + name.slice(1);
  }

  return name || raw.trim();
}
