/**
 * Typed text → one of the free chat's topics, on the device. Keyword tables in
 * all 15 app languages, then product names through the product engine (which
 * reads every locale's product names); anything else is
 * an open question, which only Premium answers. Nothing here leaves the phone.
 *
 * Order matters: a topic keyword wins over a product name ("what can I cook"
 * must not read as a question about canned food), and a whole message that is
 * a product name is a storage question ("garlic").
 */
import { detectProduct, getProductEnglishName } from '@/utils/productDetection';

export type FreeTopic = 'fridge' | 'use_first' | 'cook' | 'list' | 'storage' | 'week';

/**
 * "I always have water at home" / "don't tell me to buy salt": the user is
 * describing a staple, and the answer is a Product rule, not a list. `name` is
 * the product's English catalog name when the engine knew it, otherwise the
 * user's own wording; null when the message named nothing recognisable.
 */
export interface AlwaysHaveIntent {
  kind: 'always_have';
  productKey: string | null;
  name: string | null;
}

export type FreeIntent =
  | { kind: 'topic'; topic: Exclude<FreeTopic, 'storage'> }
  /** `unknown`: the text names something the product engine does not know. */
  | { kind: 'storage'; productKey: string | null; unknown?: boolean }
  | AlwaysHaveIntent
  | { kind: 'open'; productKey: string | null };

interface KeywordSet {
  /** Whole words (EN, inflections listed). */
  words?: readonly string[];
  /** Word beginnings (UA, where endings vary). */
  stems?: readonly string[];
  /** Multi-word phrases, matched on word boundaries. */
  phrases?: readonly string[];
}

// Freeze verbs are whole words where the freezer noun shares the stem
// (pakastaa / pakastin, congela / congelator, zamrozić / zamrażarka), so a
// question about the freezer is not read as a storage question.
const KEYWORDS: Record<FreeTopic, KeywordSet> = {
  storage: {
    words: [
      'store', 'stores', 'storing', 'stored', 'storage', 'keep', 'keeps', 'freeze', 'freezing',
      'opbevare', 'opbevarer', 'opbevaring', 'fryse', 'nedfryse', 'holder', // da
      'aufbewahren', 'aufbewahrt', 'aufbewahrung', 'einfrieren', 'haltbar', 'hält', 'halten', // de
      'guardar', 'guardo', 'conservar', 'conservo', 'congelar', 'congelo', 'almacenar', 'dura', 'duran', // es, pt
      'kauanko', // fi
      'conserver', 'conservation', 'garder', 'congeler', 'stocker', // fr
      'conservare', 'conservazione', 'congelare', 'durano', // it
      'invriezen', 'houdbaar', // nl
      'zamrozić', 'zamrażać', 'mrozić', // pl
      'armazenar', // pt
      'congela', 'congelez', 'rezistă', 'rezista', // ro
      'frysa', 'håller', // sv
    ],
    stems: [
      'зберіг', 'зберег', 'заморо',
      'lager', 'säily', 'pakasta', 'laiky', 'saugo', 'užšald', 'bewaar', 'bewaren', 'przechow', 'păstr', 'pastr', 'хран', 'förvar', 'opbevar',
    ],
    phrases: [
      'how long', 'як довго', 'скільки зберігається',
      'hvor længe', 'wie lange', 'cuánto tiempo', 'cuanto tiempo', 'kuinka kauan', 'miten kauan', 'combien de temps', 'quanto tempo', 'quanto dura',
      'kiek laiko', 'kaip ilgai', 'hoe lang', 'jak długo', 'cât timp', 'cat timp', 'как долго', 'сколько хранится', 'hur länge',
    ],
  },
  use_first: {
    words: [
      'expire', 'expires', 'expiring', 'expiry', 'expired', 'spoil', 'spoils', 'spoiling', 'spoiled', 'soon',
      'udløber', 'udløbet', 'først', 'snart', // da, sv
      'abgelaufen', 'bald', 'zuerst', 'verderben', 'verdirbt', // de
      'caduca', 'caducan', 'caducado', 'caducados', 'caducidad', 'vence', 'vencen', 'pronto', 'primero', 'estropea', // es
      'ensin', 'pian', // fi
      'périmé', 'périmés', 'périmée', 'périmées', 'bientôt', 'abord', 'péremption', // fr
      'scade', 'scadono', 'scaduto', 'scaduti', 'scadenza', 'presto', // it
      'pirma', 'greitai', // lt
      'eerst', 'binnenkort', 'bederft', 'bederven', 'verlopen', 'vervalt', 'houdbaarheidsdatum', // nl
      'najpierw', 'wkrótce', 'termin', 'terminu', // pl
      'expira', 'expiram', 'validade', 'primeiro', 'breve', 'estraga', // pt
      'întâi', 'curând', 'curand', 'primul', 'primele', // ro
    ],
    stems: [
      'термін', 'зіпс', 'псуєт', 'прострочен', 'спочатку', 'першим', 'скоро',
      'udløb', 'fordærv', 'ablauf', 'vanhene', 'vanhent', 'pilaantu', 'galioj', 'genda', 'sugenda', 'pasibaig', 'vervaldat', 'przetermin', 'zepsu', 'psuje',
      'expir', 'strică', 'strica', 'срок', 'испорт', 'портит', 'просроч', 'сначала', 'первым', 'utgång', 'utgå',
    ],
    phrases: [
      'use first', 'going off', 'goes off', 'go bad', 'past date',
      'parasta ennen', 'en premier', 'usare prima', 'per primo', 'consumare prima', 'fora do prazo', 'bäst före', 'går ut',
    ],
  },
  week: {
    words: ['week', 'weekly', 'plan', 'planner', 'semaine', 'planning', 'planas', 'planą'],
    stems: [
      'тижд', 'тижн', 'план',
      'uge', 'madplan', 'woche', 'speiseplan', 'essensplan', 'semana', 'planific', 'viiko', 'viikk', 'ateriasuunn', 'planifi', 'settiman', 'savait', 'planuo',
      'valgiaraš', 'weekmenu', 'weekplan', 'maaltijdplan', 'tydzie', 'tygodn', 'jadłospis', 'planeam', 'planej', 'săptăm', 'saptam', 'недел', 'veck', 'matsedel',
    ],
    phrases: ['meal plan', 'piano pasti'],
  },
  cook: {
    words: [
      'cook', 'cooking', 'recipe', 'recipes', 'dinner', 'lunch', 'breakfast', 'supper', 'eat',
      'spise', 'koge', 'aftensmad', 'frokost', 'morgenmad', // da
      'essen', 'abendessen', 'mittagessen', 'frühstück', // de
      'comer', 'cena', 'cenar', 'comida', // es, it
      'syödä', 'syön', 'ruoaksi', 'ruuaksi', // fi
      'manger', 'dîner', 'diner', 'déjeuner', 'dejeuner', 'préparer', // fr
      'pranzo', // it
      'eten', 'avondeten', 'ontbijt', // nl
      'jantar', 'almoço', 'almoco', // pt
      'gătesc', 'gătit', 'găti', 'gatesc', 'gatit', 'gati', 'cină', 'cina', 'prânz', 'pranz', // ro
      'äta', 'middag', 'frukost', // sv
    ],
    stems: [
      'готув', 'приготу', 'рецепт', 'вечер', 'обід', 'сніда', 'їсти',
      'opskrift', 'koch', 'rezept', 'cocin', 'receta', 'almuerz', 'desayun', 'kokka', 'kokat', 'valmist', 'resepti', 'illallis', 'lounas', 'lounaa', 'aamiai',
      'cuisin', 'recette', 'cucin', 'ricett', 'colazion', 'mangiar', 'gamin', 'pagamin', 'recept', 'vakarien', 'pietū', 'pietu', 'pusryč', 'valgy',
      'koken', 'kook', 'gotow', 'ugotow', 'przepis', 'obiad', 'kolac', 'kolacj', 'śniadan', 'zjeść', 'jeść', 'cozinh', 'receita', 'pequeno',
      'rețet', 'retet', 'mânca', 'пригот', 'готов', 'ужин', 'обед', 'завтрак', 'поесть', 'покушать', 'laga',
    ],
    phrases: ['lave mad', 'micul dejun'],
  },
  list: {
    words: [
      'shopping', 'shop', 'list', 'buy', 'grocery', 'groceries',
      'liste', 'listen', 'lista', 'listan', 'listă', 'listy', 'listę', 'lijst', 'lijstje', 'courses', 'spesa',
    ],
    stems: [
      'список', 'покуп', 'купи',
      'indkøb', 'købe', 'einkauf', 'kaufen', 'compra', 'ostos', 'ostaa', 'kauppa', 'achet', 'pirkin', 'pirkt', 'nupirk', 'sąraš', 'saras', 'boodschap', 'kopen',
      'zakup', 'kupi', 'cumpăr', 'cumpar', 'inköp', 'handla', 'köpa', 'handlelist',
    ],
  },
  fridge: {
    words: [
      'fridge', 'freezer', 'pantry', 'inventory', 'home', 'have', 'stock', 'products',
      'hjemme', 'varer', 'madvarer', 'zuhause', 'casa', 'kotona', 'maison', 'placard', 'namuose', 'thuis', 'domu', 'acasă', 'acasa', 'дома', 'hemma', 'kylen', 'kyl', 'frysen', 'frys',
      'producten', 'productos', 'prodotti', 'produtos', 'produse', 'produits', 'tuotteet',
    ],
    stems: [
      'холодил', 'морозил', 'комор', 'вдома', 'продукт', 'запас',
      'køleskab', 'fryser', 'spisekammer', 'kühlschrank', 'gefrier', 'vorrat', 'speisekammer', 'lebensmittel', 'nevera', 'frigor', 'refrigerador', 'congelador', 'despensa',
      'jääkaap', 'pakastin', 'pakastim', 'ruokakaap', 'frigo', 'réfrigérateur', 'congélateur', 'congelatore', 'dispensa', 'šaldytuv', 'saldytuv', 'šaldikl', 'saldikl',
      'sandėliuk', 'atsarg', 'koelkast', 'vriezer', 'voorraad', 'lodówk', 'lodowk', 'zamrażark', 'zamrazark', 'spiżar', 'spizar', 'produkt', 'frigider', 'congelator',
      'cămar', 'camar', 'кладов', 'kylskåp', 'skafferi', 'matvaror',
    ],
    phrases: [
      'що є', 'що в мене', 'що у мене',
      'hvad har jeg', 'was habe ich', 'zu hause', 'qué tengo', 'que tengo', 'mitä minulla', 'ką turiu', 'wat heb ik', 'co mam', 'o que tenho', 'ce am',
      'что у меня', 'что есть', 'vad har jag',
    ],
  },
};

const ORDER: readonly FreeTopic[] = ['storage', 'use_first', 'week', 'cook', 'list', 'fridge'];

/** Words that are never a product, however the engine would stem them. */
const STOPWORDS = new Set([
  'what', 'can', 'could', 'should', 'would', 'how', 'why', 'when', 'where', 'who', 'does', 'did', 'do', 'is', 'are', 'was',
  'the', 'and', 'with', 'for', 'from', 'about', 'this', 'that', 'there', 'some', 'any', 'much', 'many', 'fast', 'good',
  'best', 'way', 'not', 'yes', 'please', 'tell', 'you', 'your', 'mine', 'get', 'has', 'been', 'make', 'go', 'goes', 'stale',
  'що', 'як', 'чому', 'коли', 'де', 'мій', 'моя', 'моє', 'мої', 'мене', 'мені', 'так', 'дуже', 'можна', 'треба', 'чи',
  'hvad', 'hvordan', 'hvor', 'hvornår', 'hvorfor', 'jeg', 'mig', 'min', 'mit', 'mine', 'det', 'den', 'der', 'til', 'med', 'kan', 'skal', 'bør', 'har', 'bedst',
  'was', 'wie', 'wann', 'warum', 'ich', 'mich', 'mir', 'mein', 'meine', 'meinen', 'das', 'die', 'dem', 'ein', 'eine', 'einen', 'und', 'mit', 'für', 'von',
  'soll', 'sollte', 'man', 'ist', 'sind', 'habe', 'hast', 'hat', 'noch', 'gibt', 'besten', 'bitte', 'sie', 'sich', 'zum', 'zur',
  'qué', 'que', 'cómo', 'como', 'dónde', 'cuándo', 'por', 'para', 'con', 'los', 'las', 'una', 'mis', 'puedo', 'debo', 'mejor', 'hay', 'tengo', 'del',
  'mitä', 'miten', 'kuinka', 'missä', 'milloin', 'miksi', 'minä', 'minun', 'minulla', 'voin', 'voi', 'pitää', 'parhaiten', 'onko', 'mikä',
  'quoi', 'comment', 'où', 'quand', 'pourquoi', 'mon', 'mes', 'les', 'des', 'une', 'pour', 'avec', 'dans', 'est', 'sont', 'peut', 'dois', 'faut', 'mieux',
  'che', 'cosa', 'dove', 'quando', 'perché', 'per', 'gli', 'mio', 'mia', 'miei', 'posso', 'devo', 'meglio', 'della', 'nel', 'nella',
  'kas', 'kaip', 'kur', 'kada', 'kodėl', 'mano', 'man', 'galiu', 'reikia', 'geriausia', 'kiek', 'yra',
  'wat', 'hoe', 'waar', 'wanneer', 'waarom', 'mijn', 'het', 'een', 'voor', 'van', 'moet', 'zal', 'heb', 'beste', 'men',
  'jak', 'gdzie', 'kiedy', 'dlaczego', 'mój', 'moja', 'moje', 'mam', 'mogę', 'można', 'trzeba', 'najlepiej', 'czy', 'się', 'dla', 'jest',
  'onde', 'porquê', 'com', 'uma', 'meu', 'minha', 'meus', 'melhor', 'deve',
  'cum', 'unde', 'când', 'cand', 'pentru', 'mea', 'meu', 'mele', 'pot', 'trebuie', 'cât', 'cat', 'mai', 'bine', 'este', 'sunt',
  'что', 'как', 'где', 'когда', 'почему', 'мой', 'моя', 'моё', 'мои', 'меня', 'мне', 'нужно', 'надо', 'лучше', 'это',
  'vad', 'hur', 'var', 'när', 'varför', 'jag', 'mitt', 'mina', 'och', 'för', 'ska', 'bäst',
]);

/** The rest of a storage question once the product is taken out ("how long does … last"). */
const STORAGE_FILLER = new Set([
  'long', 'last', 'lasts', 'fresh', 'longer', 'store', 'keep', 'tip', 'tips', 'guide', 'something', 'thing', 'things', 'food',
  'довго', 'скільки', 'зберігається', 'зберігати', 'порада', 'щось', 'їжу',
  'længe', 'længst', 'frisk', 'lange', 'länger', 'frisch', 'tipp', 'tiempo', 'cuánto', 'cuanto', 'fresco', 'fresca', 'kauan', 'tuoreena', 'tuore',
  'longtemps', 'temps', 'combien', 'frais', 'fraîche', 'tempo', 'quanto', 'ilgai', 'laiko', 'šviežias', 'šviežia', 'lang', 'langer', 'vers', 'verse',
  'długo', 'świeże', 'świeży', 'timp', 'proaspăt', 'proaspete', 'долго', 'сколько', 'свежим', 'свежий', 'länge', 'färsk', 'färskt',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .split(/[\s.,!?¿¡;:"“”„()«»\-–—/\\[\]{}'+*#@&%$^=<>|~]+/)
    .filter(Boolean);
}

function matches(tokens: readonly string[], set: KeywordSet): boolean {
  if (set.words?.some((w) => tokens.includes(w))) return true;
  if (set.stems?.some((s) => tokens.some((t) => t.startsWith(s)))) return true;
  if (set.phrases?.length) {
    const padded = ` ${tokens.join(' ')} `;
    if (set.phrases.some((p) => padded.includes(` ${p} `))) return true;
  }
  return false;
}

/** The first product named in the text, by whole words (two-word names first). */
export function productIn(text: string): string | null {
  const tokens = tokenize(text);
  for (let i = 0; i + 1 < tokens.length; i++) {
    const pair = `${tokens[i]} ${tokens[i + 1]}`;
    const hit = detectProduct(pair);
    if (hit.productKey && hit.confidence === 'exact') return hit.productKey;
  }
  for (const token of tokens) {
    if (token.length < 3 || STOPWORDS.has(token)) continue;
    const hit = detectProduct(token);
    if (hit.productKey && hit.confidence === 'exact') return hit.productKey;
  }
  return null;
}

/**
 * Phrases that say a product is a staple, in the 15 app languages. Matched
 * before the topics because several of these words also belong to a topic
 * ("have" and "home" to the fridge, "buy" to the list) and would otherwise be
 * read as a question about the fridge or the shopping list. Written as typed;
 * `tokenize` runs over both sides, so apostrophes and case do not matter.
 */
const ALWAYS_HAVE_PHRASES: readonly string[] = [
  // en
  'always have', 'always got', 'always at home', 'always in stock', 'always in the house', 'always keep',
  "don't need to buy", 'dont need to buy', 'no need to buy', 'never need to buy', 'never buy',
  "don't tell me to buy", "don't ask me to buy", 'stop telling me to buy', 'not on my list', 'not on the list',
  // ua
  'завжди є', 'завжди вдома', 'завжди маю', 'завжди тримаю', 'не треба купувати', 'не потрібно купувати', 'ніколи не купую',
  'не нагадуй купити', 'не кажи купити',
  // ru
  'всегда есть', 'всегда дома', 'всегда имею', 'всегда держу', 'не нужно покупать', 'не надо покупать', 'никогда не покупаю',
  'не напоминай купить',
  // da
  'har altid', 'altid har', 'altid hjemme', 'behøver ikke købe', 'behøver ikke at købe', 'aldrig købe', 'køber aldrig',
  // de
  'habe immer', 'hab immer', 'immer da', 'immer zu hause', 'immer zuhause', 'immer vorrätig', 'muss nicht kaufen',
  'brauche nicht zu kaufen', 'nie kaufen', 'kaufe nie',
  // es
  'siempre tengo', 'tengo siempre', 'siempre en casa', 'no necesito comprar', 'no hace falta comprar', 'nunca compro',
  // fi
  'on aina', 'aina kotona', 'minulla on aina', 'ei tarvitse ostaa', 'en koskaan osta',
  // fr
  "j'ai toujours", 'toujours chez moi', 'toujours à la maison', 'toujours en stock', "pas besoin d'acheter", "jamais acheter", "n'achète jamais",
  // it
  'ho sempre', 'sempre a casa', 'sempre in casa', 'non devo comprare', 'non serve comprare', 'mai comprare', 'non compro mai',
  // lt
  'visada turiu', 'visada namuose', 'nereikia pirkti', 'niekada neperku',
  // nl
  'heb altijd', 'altijd in huis', 'altijd thuis', 'hoef niet te kopen', 'nooit kopen', 'koop nooit',
  // pl
  'zawsze mam', 'mam zawsze', 'zawsze w domu', 'nie muszę kupować', 'nie musze kupowac', 'nie trzeba kupować', 'nigdy nie kupuję',
  // pt
  'sempre tenho', 'tenho sempre', 'sempre em casa', 'não preciso comprar', 'nao preciso comprar', 'nunca compro',
  // ro
  'am mereu', 'mereu acasă', 'mereu acasa', 'întotdeauna am', 'intotdeauna am', 'am întotdeauna', 'am intotdeauna',
  'nu trebuie să cumpăr', 'nu trebuie sa cumpar', 'niciodată nu cumpăr', 'nu cumpăr niciodată',
  // sv
  'har alltid', 'alltid hemma', 'behöver inte köpa', 'aldrig köpa', 'köper aldrig',
].map((p) => tokenize(p).join(' '));

/** Every word the phrases are made of, so they are not mistaken for the product's name. */
const ALWAYS_HAVE_WORDS = new Set(ALWAYS_HAVE_PHRASES.flatMap((p) => p.split(' ')));

/** Filler the staple sentence tends to carry around the product ("at home", "in my kitchen", "on my list"). */
const ALWAYS_HAVE_FILLER = new Set([
  'home', 'house', 'kitchen', 'list', 'shopping', 'fridge', 'pantry', 'cupboard', 'stock', 'anyway', 'already', 'usually',
  'вдома', 'дома', 'кухні', 'кухне', 'список', 'списку', 'списке', 'покупок', 'холодильнику', 'холодильнике', 'коморі',
  'hjemme', 'køkkenet', 'listen', 'zuhause', 'hause', 'küche', 'liste', 'einkaufsliste', 'casa', 'cocina', 'lista', 'kotona', 'keittiössä',
  'maison', 'cuisine', 'cucina', 'namuose', 'virtuvėje', 'sąraše', 'huis', 'thuis', 'keuken', 'lijst', 'lijstje',
  'domu', 'kuchni', 'liście', 'liscie', 'cozinha', 'acasă', 'acasa', 'bucătărie', 'bucatarie', 'listă', 'hemma', 'köket', 'listan',
]);

/**
 * The staple sentence, if this is one. The product is the engine's exact hit
 * when there is one; otherwise whatever the sentence names once the phrase,
 * the stopwords and the filler are taken out ("my himalayan salt" → "himalayan
 * salt"), so a product we do not stock still gets its rule under the user's
 * own wording.
 */
export function resolveAlwaysHaveIntent(text: string): AlwaysHaveIntent | null {
  const tokens = tokenize(text);
  if (tokens.length === 0) return null;
  const padded = ` ${tokens.join(' ')} `;
  if (!ALWAYS_HAVE_PHRASES.some((p) => padded.includes(` ${p} `))) return null;

  const productKey = productIn(text);
  if (productKey) return { kind: 'always_have', productKey, name: getProductEnglishName(productKey) ?? productKey };

  const leftover = tokens.filter((t) => t.length >= 3 && !STOPWORDS.has(t) && !ALWAYS_HAVE_WORDS.has(t) && !ALWAYS_HAVE_FILLER.has(t));
  if (leftover.length === 0 || leftover.length > 3) return { kind: 'always_have', productKey: null, name: null };
  const name = leftover.join(' ');
  return { kind: 'always_have', productKey: null, name: name.charAt(0).toLocaleUpperCase() + name.slice(1) };
}

/**
 * @param allowWeek the plan has the week tile (Standard); on Free a week
 * question is an open one.
 */
export function resolveFreeIntent(text: string, opts: { allowWeek: boolean }): FreeIntent | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const tokens = tokenize(trimmed);

  const whole = detectProduct(trimmed);
  if (whole.productKey && whole.confidence === 'exact') return { kind: 'storage', productKey: whole.productKey };

  // A staple ("I always have salt") before the topics: its words overlap the
  // fridge's and the list's, and the answer is a rule, not either of those.
  const staple = resolveAlwaysHaveIntent(trimmed);
  if (staple) return staple;

  for (const topic of ORDER) {
    if (topic === 'week' && !opts.allowWeek) continue;
    if (!matches(tokens, KEYWORDS[topic])) continue;
    if (topic === 'storage') {
      const productKey = productIn(trimmed);
      if (productKey) return { kind: 'storage', productKey };
      const leftover = tokens.filter((t) => t.length >= 3 && !STOPWORDS.has(t) && !STORAGE_FILLER.has(t) && !matches([t], KEYWORDS.storage));
      // Case endings (česnaką, cebulę, usturoiul) only reach the engine's shared-stem
      // match; trusted here, where the question is already about storing something.
      const inflected = leftover.filter((t) => t.length >= 5).map((t) => detectProduct(t)).find((hit) => hit.productKey && hit.confidence === 'partial');
      if (inflected?.productKey) return { kind: 'storage', productKey: inflected.productKey };
      return { kind: 'storage', productKey: null, unknown: leftover.length > 0 };
    }
    return { kind: 'topic', topic };
  }

  const product = productIn(trimmed);
  if (product && tokens.length <= 3) return { kind: 'storage', productKey: product };
  return { kind: 'open', productKey: product };
}
