/**
 * One product per name in every app language (Mariia, 12 Oct: "Banana" and
 * "Bananas" are one product; "for all 15 languages"). Case, spacing and accents
 * are ignored, and the last word is matched through its singular forms: a name
 * joins an earlier one when any of their forms meet ("Bananas" → "banana",
 * "Банани" → "банан", "Bananen" → "banane", "Яблука" → "яблуко").
 *
 * The rules are plural → singular endings, written without accents, for EN, UA,
 * RU, PL, LT, DE, FR, ES, IT, PT, NL, DA, SV, FI and RO. A stem keeps at least
 * three letters, so short words ("pea", "egg", "сир") never lose their ending.
 * Irregular plurals ("mice", "măr / mere") stay separate.
 */

type Rule = readonly [plural: string, singular: string];

const MIN_STEM = 3;

const RULES: readonly Rule[] = [
  // EN: berries, cookies, tomatoes, peaches, radishes, boxes, glasses, cheeses, bananas.
  ['ies', 'y'],
  ['ies', 'ie'],
  ['oes', 'o'],
  ['ches', 'ch'],
  ['shes', 'sh'],
  ['xes', 'x'],
  ['sses', 'ss'],
  ['s', ''],
  // ES / PT / FR: limones → limón, limões → limão, poireaux → poireau, chevaux → cheval.
  ['es', ''],
  ['oes', 'ao'],
  ['aes', 'ao'],
  ['x', ''],
  ['aux', 'al'],
  // DE / NL: Bananen → Banane, Tomaten, Pilze → Pilz; bananen → banaan (below).
  ['n', ''],
  ['en', ''],
  ['e', ''],
  // DA / SV: bananer → banan, æbler → æble, äpplen → äpple, gurkor → gurka, bullar → bulle.
  ['er', ''],
  ['er', 'e'],
  ['ar', ''],
  ['ar', 'e'],
  ['or', 'a'],
  // FI: banaanit → banaani, omenat → omena.
  ['t', ''],
  // IT / RO: pomodori → pomodoro, limoni → limone, mele → mela, banane → banană, morcovi → morcov, roșii → roșie.
  ['i', 'o'],
  ['i', 'e'],
  ['i', ''],
  ['e', 'a'],
  ['ii', 'ie'],
  // PL: banany → banan, cytryny → cytryna, truskawki → truskawka, jabłka → jabłko, ogórki → ogórek.
  ['y', ''],
  ['y', 'a'],
  ['i', 'a'],
  ['a', 'o'],
  ['ki', 'ek'],
  // LT: bananai → bananas, obuoliai → obuolys, kiaušiniai → kiaušinis, morkos → morka, bulvės → bulvė.
  ['ai', 'as'],
  ['iai', 'ys'],
  ['iai', 'is'],
  ['os', 'a'],
  ['es', 'e'],
  // UA / RU: банани → банан, помидоры → помидор, груші → груша, сливы → слива, дині → диня,
  // яблука → яблуко, яблоки → яблоко, яйця → яйце, яйца → яйцо, огірки → огірок, перці → перець, огурцы → огурец.
  ['и', ''],
  ['і', ''],
  ['ы', ''],
  ['и', 'а'],
  ['і', 'а'],
  ['ы', 'а'],
  ['и', 'я'],
  ['і', 'я'],
  ['и', 'о'],
  ['а', 'о'],
  ['я', 'е'],
  ['ки', 'ок'],
  ['ці', 'ець'],
  ['цы', 'ец'],
];

/** Lower case, single spaces, no accents ("Äpfel" → "apfel", "Limón" → "limon", "й" → "и"). */
function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

/** The word itself and every singular it may be the plural of. */
export function singularForms(word: string): string[] {
  const out = new Set([word]);
  for (const [plural, singular] of RULES) {
    if (word.length - plural.length < MIN_STEM || !word.endsWith(plural)) continue;
    const stem = word.slice(0, -plural.length);
    out.add(stem + singular);
    // NL: an open syllable doubles its vowel in the singular (bananen → banaan, tomaten → tomaat).
    if (plural === 'en' && /[^aeiou][aeou][^aeiou]$/.test(stem)) out.add(`${stem.slice(0, -1)}${stem.slice(-2, -1)}${stem.slice(-1)}`);
  }
  return [...out];
}

/**
 * A key function for one computation: the first spelling of a product becomes
 * its key, and every later name whose forms meet it gets the same key.
 */
export function productKeyer(): (name: string) => string {
  const seen = new Map<string, string>();
  return (name: string) => {
    const words = fold(name).split(' ').filter(Boolean);
    if (!words.length) return '';
    const head = words.slice(0, -1).join(' ');
    const forms = singularForms(words[words.length - 1]).map((w) => (head ? `${head} ${w}` : w));
    const hit = forms.find((f) => seen.has(f));
    const key = hit ? (seen.get(hit) as string) : forms[0];
    for (const f of forms) if (!seen.has(f)) seen.set(f, key);
    return key;
  };
}
