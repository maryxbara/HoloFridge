/**
 * Brand names, shared by the scan's name cleaner (`simplifyProductName` in
 * services/productDetectionService, which removes them) and the ingredient
 * lists (`utils/ingredientList`, which leaves their case alone).
 */

/** Manufacturer / brand names (lowercase). */
export const BRAND_NAMES: readonly string[] = [
  // Water brands
  'morshynska', 'моршинська', 'evian', 'perrier', 'san pellegrino', 'pellegrino', 'volvic', 
  'vittel', 'contrex', 'badoit', 'fiji', 'dasani', 'aquafina', 'smartwater', 'essentia',
  'poland spring', 'deer park', 'arrowhead', 'crystal geyser', 'nestle pure life',
  'buxton', 'highland spring', 'harrogate', 'brecon', 'ty nant', 'hildon',
  'borjomi', 'боржомі', 'боржоми', 'essentuki', 'narzan', 'slavyanovskaya',
  // Soda/Cola brands
  'coca-cola', 'coca cola', 'pepsi', 'sprite', 'fanta', 'dr pepper', '7up', 'seven up',
  'mountain dew', 'schweppes', 'tango', 'irn-bru', 'lucozade', 'red bull', 'monster',
  // Dairy brands
  'danone', 'activia', 'actimel', 'yakult', 'muller', 'yoplait', 'chobani', 'fage',
  'president', 'lurpak', 'kerrygold', 'anchor', 'arla', 'philadelphia',
  // Snack brands
  'lays', "lay's", 'pringles', 'doritos', 'cheetos', 'walkers', 'kettle', 'tyrells',
  'oreo', 'chips ahoy', 'digestive', 'mcvities', "mcvitie's", 'cadbury', 'milka',
  'lindt', 'ferrero', 'kinder', 'nutella', 'mars', 'snickers', 'twix', 'kitkat', 'kit kat',
  // Pasta/Grain brands
  'barilla', 'de cecco', 'buitoni', 'napolina', 'dolmio', 'uncle bens', "uncle ben's",
  'tilda', 'basmati', 'quaker', 'kelloggs', "kellogg's", 'nestle', 'general mills',
  // Sauce brands
  'heinz', 'hellmanns', "hellmann's", 'kraft', 'knorr', 'maggi', 'tabasco', 'sriracha',
  'kikkoman', 'lee kum kee', 'blue dragon', 'sharwoods', "sharwood's",
  // Coffee/Tea brands
  'nescafe', 'lavazza', 'illy', 'starbucks', 'costa', 'twinings', 'tetley', 'pg tips',
  'lipton', 'yorkshire tea', 'clipper', 'pukka', 'ahmad',
  // Juice brands
  'tropicana', 'minute maid', 'innocent', 'naked', 'simply', 'ocean spray', 'welchs',
  // Parent companies (often appear in OFF product names)
  'mondelez', 'mondelēz', 'mondelez international', 'unilever', 'procter & gamble',
  'kraft heinz', 'kraft foods', 'mars inc', 'pepsico', 'the coca-cola company',
];

/** Words a scanned name often carries as a brand marker; ordinary words in an ingredient list. */
export const GENERIC_BRAND_WORDS: readonly string[] = [
  'brand', 'original', 'classic', 'premium', 'special', 'deluxe', 'extra', 'super',
];
