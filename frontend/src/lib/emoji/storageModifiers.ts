/**
 * B1.3 frozen / storage modifiers — shared by the product-icon catalog
 * (`utils/productIcons`) and the Holo keyword resolver (`lib/emoji/holoEmojiMap`).
 *
 * "Frozen peas" used to resolve to ice: the word "frozen" is a map key and it
 * comes first in the name, so it won before "peas" could. State and storage
 * words describe how a product is kept, not what it is, so they are removed
 * before matching. Prefix tokens cover inflection ("заморожені", "congeladas",
 * "mrożony"); exact tokens are the storage places themselves. Words that *are*
 * a product ("ice", "ice cream", "морозиво", "мороженое", "ledai") are never
 * touched. Matching is diacritics-insensitive so "surgelee" equals "surgelé".
 *
 * Lives here (below both consumers) so neither has to import the other.
 */

function stripDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Prefix tokens (word starts with the token) per docs/holo-upgrade-v3.md B1.3. */
const STORAGE_PREFIX_TOKENS = [
  // en
  'frozen', 'freezed', 'freezer',
  // ua / ru
  'заморожен', 'морожен',
  // lt
  'šaldyt', 'užšaldyt',
  // pl
  'mrożon', 'zamrożon',
  // de
  'tiefgekühlt', 'tiefkühl', 'gefroren',
  // es / pt / ro
  'congelad', 'congelat',
  // it
  'surgelat',
  // fr
  'surgelé', 'congelé',
  // nl
  'diepvries', 'bevroren',
  // sv
  'fryst', 'frysta', 'djupfryst',
  // da
  'frossen', 'frosne', 'dybfrost',
  // fi
  'pakaste', 'pakastettu',
];

/** Prefixes that glue onto the product in one word ("Tiefkühlpizza", "pakastepizza", "diepvriespizza"). */
const STORAGE_COMPOUND_PREFIXES = new Set(['tiefkühl', 'pakaste', 'diepvries', 'djupfryst', 'dybfrost']);

/** Exact tokens: the storage places (and the German "TK") in every locale. */
const STORAGE_EXACT_TOKENS = new Set([
  'tk',
  'freezer', 'fridge', 'pantry',
  'морозильник', 'морозилка', 'холодильник', 'комора', 'кладовая', 'кладовка',
  'šaldiklis', 'šaldytuvas', 'sandėliukas',
  'zamrażarka', 'lodówka', 'spiżarnia',
  'gefrierschrank', 'gefriertruhe', 'kühlschrank', 'vorratskammer',
  'congelador', 'nevera', 'frigorífico', 'despensa', 'geladeira',
  'congelatore', 'frigorifero', 'frigo', 'dispensa',
  'congélateur', 'réfrigérateur', 'garde-manger',
  'vriezer', 'diepvriezer', 'koelkast', 'voorraadkast',
  'frys', 'kylskåp', 'skafferi',
  'fryser', 'køleskab', 'spisekammer',
  'pakastin', 'jääkaappi', 'ruokakomero',
  'congelator', 'frigider', 'cămară',
]);

/** Words that are a product in their own right and must survive stripping. */
const STORAGE_PROTECTED_WORDS = new Set(['ice', 'лід', 'лёд', 'лед', 'ledai', 'ledas', 'морозиво', 'мороженое', 'glace', 'eis', 'hielo', 'gelo', 'ghiaccio', 'ijs', 'is', 'jää', 'gheață']);

// Longest first so "pakastettu" is matched whole before the glue prefix "pakaste".
const STORAGE_PREFIX_TOKENS_STRIPPED = [...STORAGE_PREFIX_TOKENS]
  .sort((a, b) => b.length - a.length)
  .map((t) => ({ token: t, stripped: stripDiacritics(t) }));
const STORAGE_EXACT_TOKENS_STRIPPED = new Set([...STORAGE_EXACT_TOKENS].map(stripDiacritics));
const STORAGE_PROTECTED_STRIPPED = new Set([...STORAGE_PROTECTED_WORDS].map(stripDiacritics));
const STORAGE_WORD_SPLIT_RE = /[\s,.;:()[\]&/+!?'"-]+/;

/**
 * Removes frozen / freezer / fridge / pantry modifiers from a lower-cased
 * product name and returns what is left ("" when the name was only modifiers).
 * Exported for the B1.3 table test.
 */
export function stripStorageModifiers(lowerName: string): string {
  const kept: string[] = [];
  let changed = false;
  for (const word of lowerName.split(STORAGE_WORD_SPLIT_RE)) {
    if (!word) continue;
    const plain = stripDiacritics(word);
    if (STORAGE_PROTECTED_STRIPPED.has(plain)) {
      kept.push(word);
      continue;
    }
    if (STORAGE_EXACT_TOKENS_STRIPPED.has(plain)) {
      changed = true;
      continue;
    }
    let dropped = false;
    for (const { token, stripped } of STORAGE_PREFIX_TOKENS_STRIPPED) {
      if (!plain.startsWith(stripped)) continue;
      const rest = word.slice(token.length);
      // "pakastepizza" keeps "pizza"; an inflection tail ("-ées", "-ый") goes with the word.
      if (rest.length >= 3 && STORAGE_COMPOUND_PREFIXES.has(token)) kept.push(rest);
      dropped = true;
      break;
    }
    if (dropped) changed = true;
    else kept.push(word);
  }
  // Untouched names come back byte-identical so punctuation ("d'avoine") keeps
  // matching the way it always did.
  return changed ? kept.join(' ').trim() : lowerName;
}
