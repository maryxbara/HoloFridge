/**
 * Holo chat memory: what the user told Holo about themselves stays told
 * (4 Dec 2026, Mariia: "the chat forgot that I'm vegetarian and offered chicken twice").
 *
 * Three parts, all deterministic (no extra model call):
 *  1. `extractMemoryFacts`: a diet ("I'm vegetarian", "я веган", "nie jem mięsa"),
 *     allergies ("allergic to peanuts") and dislikes ("I don't like coriander")
 *     read from the user's own words, in the app's 15 languages.
 *  2. `loadChatMemory` / `rememberChatFacts`: kept in `holo_memory`
 *     (dietary_preferences, allergies, disliked_ingredients, and the short
 *     `chat_facts` list from migration 20261204131500; the code runs without it).
 *  3. `mergeMemoryIntoProfile` + `cardBreaksProfile`: every model call carries the
 *     diet, allergies and a plain `must_avoid` list, and a recipe card that still
 *     breaks them is removed before it reaches the user.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { goalFromDietType } from '../recipes/diets.js';
import { firstAllergenConflict, firstWordConflict, profileAllergens } from '../utils/allergenFilter.js';

export type MemoryDiet = 'vegan' | 'vegetarian' | 'pescatarian';

export interface MemoryFacts {
  /** A diet the user stated; `null` when they said they no longer follow one. */
  diet?: MemoryDiet | null;
  allergies: string[];
  dislikes: string[];
  /** The user's own sentences the facts came from, trimmed. */
  notes: string[];
}

export interface ChatMemory {
  diets: MemoryDiet[];
  allergies: string[];
  dislikes: string[];
  facts: string[];
  /** Other dietary_preferences entries (written by the older chat), kept as they are. */
  otherPrefs?: string[];
  /** The stored memory could not be read; nothing is written over it. */
  readFailed?: boolean;
}

const EMPTY_MEMORY: ChatMemory = { diets: [], allergies: [], dislikes: [], facts: [] };
const MAX_FACTS = 8;
const MAX_FACT_CHARS = 140;
const MAX_LIST = 20;

// ---------------------------------------------------------------------------
// 1. Reading facts from a message
// ---------------------------------------------------------------------------

/** Start of a word, Unicode-aware (JS `\b` is ASCII only). */
const W = '(?<![\\p{L}\\p{N}])';
/**
 * At most two small words between "I am" and the diet ("I'm also vegan", "я теж
 * вегетаріанка"); any other word in between ("I'm cooking vegetarian") is not a statement.
 */
const FILLER = [
  'a', 'an', 'also', 'too', 'strict', 'strictly', 'fully', 'now', 'still', 'currently', 'already',
  'теж', 'також', 'тоже', 'же', 'ж', 'тепер', 'теперь', 'зараз', 'сейчас', 'też', 'teraz', 'taip pat', 'irgi',
  'auch', 'jetzt', 'ein', 'eine', 'aussi', 'un', 'une', 'también', 'ahora', 'anche', 'ora', 'também', 'agora', 'um', 'uma',
  'și', 'acum', 'ook', 'nu', 'een', 'också', 'en', 'ett', 'også', 'myös', 'nyt',
].join('|');
const GAP = `[\\s,—–-]+(?:(?:${FILLER})[\\s,—–-]+){0,2}`;

/** "I am" / "we are" / "my diet is" in each language. */
const SELF = [
  "i'?m", 'i am', 'we are', "we're", 'my diet is', 'i eat(?: only)?', 'i follow(?: a)?',
  'я', 'ми', 'мы', 'моя дієта', 'моя диета',
  'jestem', 'jesteśmy', 'esu', 'esame', 'ich bin', 'wir sind', 'je suis', 'nous sommes',
  'soy', 'somos', 'sono', 'siamo', 'sou', 'sunt', 'suntem', 'ik ben', 'wij zijn', 'we zijn',
  'jag är', 'vi är', 'jeg er', 'vi er', 'olen', 'olemme',
].join('|');

/** Noun / predicative forms only, so "a vegetarian recipe" is not a statement about the user. */
const DIET_WORDS: Record<MemoryDiet, string> = {
  vegan: [
    'vegan(?![\\p{L}])(?!\\s*(?:recipe|dish|meal|option|food))',
    'веган(?:ка|ом|кою|ы|и)?(?![\\p{L}])',
    'wegan(?:ką|inem|ka|in)?(?![\\p{L}])',
    'vegan(?:ė|as|e|er|erin|o|a|ă|ist|iste)(?![\\p{L}])',
    'végétalien(?:ne)?',
    'vegaani',
  ].join('|'),
  vegetarian: [
    'vegetarian(?![\\p{L}])(?!\\s*(?:recipe|dish|meal|option|food))',
    'вегетаріан(?:ка|кою|ець|цем|ці)(?![\\p{L}])',
    'вегетариан(?:ка|кой|ец|цем|цы)(?![\\p{L}])',
    'wegetarian(?:ką|inem|ka|in)(?![\\p{L}])',
    'vegetar(?:ė|as|ai|ier|ierin|iano|iana|ianos|ianas|ian|iană|iër|isk)?(?![\\p{L}])',
    'végétarien(?:ne)?',
    'vegetarien(?:ne)?',
    'kasvissyöjä(?:t)?',
  ].join('|'),
  pescatarian: [
    'pesc[ae]tarian(?:o|a|e)?',
    'пескетаріан(?:ка|ець)',
    'пескетариан(?:ка|ец)',
    'peskatarian(?:ką|inem)',
    'pescatarie[nr]',
  ].join('|'),
};

/** "I don't eat meat" in each language: a vegetarian, said plainly. */
const NO_MEAT = [
  "(?:i )?(?:don'?t|do not|never) eat (?:any )?meat", 'no meat for me',
  "не (?:їм|вживаю) м'?яс", 'не (?:ем|ешь|употребляю) мяс', 'nie jem mięsa', 'nevalgau mėsos',
  'esse kein(?:e|en)? fleisch', 'ne mange (?:pas|jamais) de viande', 'no como carne', 'non mangio carne',
  'n[ãa]o como carne', 'nu m[ăa]n[âa]nc carne', 'eet geen vlees', 'äter (?:inte|inget) kött', 'spiser ikke kød', 'en syö lihaa',
].join('|');

/** "Not vegetarian (anymore)": the stored diet is dropped. */
const NO_LONGER = [
  "(?:i'?m|i am) (?:not|no longer)", 'not (?:a )?(?:vegan|vegetarian) any ?more', 'я (?:більше |больше )?не ',
  'nie jestem', 'nebesu', 'ich bin (?:nicht|kein)', 'je ne suis (?:plus|pas)', 'ya no soy', 'no soy', 'non sono', 'já não sou', 'não sou',
  'nu (?:mai )?sunt', 'ik ben geen', 'ik ben niet', 'jag är inte', 'jeg er ikke', 'en ole',
].join('|');

const ALLERGY = [
  'allergic to', 'an allergy to', 'allergies to', 'алергія на', 'алергію на', 'аллергия на', 'аллергию на',
  'alergi[ęa] na', 'uczulon[ya] na', 'alergija', 'alergiškas', 'alergiška', 'allergisch (?:gegen|auf)', 'allergique (?:à|au|aux)',
  'alérgic[oa] (?:a|al)', 'allergic[oa] (?:a|al)', 'alergic[ăa]? la', 'allergisch voor', 'allergisk (?:mot|over for|for)', 'allerginen',
].join('|');

const DISLIKE = [
  "(?:i )?(?:don'?t|do not) (?:like|eat)", 'i hate', "i can'?t stand",
  'не люблю', 'не їм', 'не ем', 'nie lubię', 'nie jem', 'nemėgstu', 'nevalgau', 'ich mag kein(?:e|en)?', 'ich esse kein(?:e|en)?',
  "je n'aime pas (?:le |la |les )?", "je ne mange pas (?:de |d')?", 'no me gusta(?:n)? (?:el |la |los |las )?', 'no como', 'non mi piac(?:e|ciono)', 'non mangio',
  'não gosto de', 'nao gosto de', 'não como', 'nu-mi place', 'nu mănânc', 'ik hou niet van', 'ik eet geen', 'jag gillar inte', 'jag äter inte',
  'jeg kan ikke lide', 'jeg spiser ikke', 'en pidä', 'en syö',
].join('|');

/** The list joiners of the 15 languages, to split "nuts and shellfish". */
const LIST_SPLIT = /\s*(?:,|;|\/|\s(?:and|or|і|й|та|и|или|або|i|ir|arba|und|oder|et|ou|y|o|e|și|si|sau|en|of|och|eller|og|ja|tai)\s)\s*/iu;
const MEAT_WORD = /m'?яс|мяс|mięs|mės|fleisch|viande|carne|vlees|kött|kød|liha|meat/iu;

const SELF_RE = new RegExp(`${W}(?:${SELF})${GAP}`, 'iu');
const DIET_RES: Array<[MemoryDiet, RegExp]> = (['pescatarian', 'vegan', 'vegetarian'] as MemoryDiet[]).map((d) => [
  d,
  new RegExp(`${W}(?:${SELF})${GAP}(?:${DIET_WORDS[d]})`, 'iu'),
]);
const NO_MEAT_RE = new RegExp(`${W}(?:${NO_MEAT})`, 'iu');
const NO_LONGER_RE = new RegExp(`${W}(?:${NO_LONGER})`, 'iu');
const ALLERGY_RE = new RegExp(`${W}(?:${ALLERGY})\\s+(.+)$`, 'iu');
const DISLIKE_RE = new RegExp(`${W}(?:${DISLIKE})\\s+(.+)$`, 'iu');

function sentences(text: string): string[] {
  return String(text || '')
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && s.length < 400);
}

function items(tail: string): string[] {
  return tail
    .replace(/^[\s:–—-]+/, '')
    .split(LIST_SPLIT)
    .map((s) =>
      s
        .trim()
        .split(/\s+/)
        .slice(0, 3)
        .join(' ')
        .replace(/[^\p{L}\p{N}' -]/gu, '')
        .trim()
        .toLowerCase()
    )
    .filter((s) => s.length >= 2 && s.length <= 40)
    .slice(0, 5);
}

function note(sentence: string): string {
  return sentence.length > MAX_FACT_CHARS ? `${sentence.slice(0, MAX_FACT_CHARS - 1).trimEnd()}…` : sentence;
}

/** The facts a user message states about the user. Empty lists when it states none. */
export function extractMemoryFacts(message: string): MemoryFacts {
  const out: MemoryFacts = { allergies: [], dislikes: [], notes: [] };
  if (!message || message.startsWith('__qr=')) return out;
  for (const sentence of sentences(message)) {
    const s = sentence.toLowerCase();
    let hit = false;

    for (const [diet, re] of DIET_RES) {
      if (!re.test(s)) continue;
      out.diet = NO_LONGER_RE.test(s) ? null : diet;
      hit = true;
      break;
    }
    if (!hit && NO_MEAT_RE.test(s)) {
      out.diet = 'vegetarian';
      hit = true;
    }

    const allergy = ALLERGY_RE.exec(s);
    if (allergy) {
      const found = items(allergy[1]);
      if (found.length > 0) {
        out.allergies.push(...found);
        hit = true;
      }
    }

    const dislike = allergy ? null : DISLIKE_RE.exec(s);
    if (dislike) {
      // "I don't eat meat" is the diet above, not a dislike.
      const found = items(dislike[1]).filter((d) => !MEAT_WORD.test(d));
      if (found.length > 0) {
        out.dislikes.push(...found);
        hit = true;
      }
    }

    if (hit) out.notes.push(note(sentence));
  }
  out.allergies = [...new Set(out.allergies)];
  out.dislikes = [...new Set(out.dislikes)];
  return out;
}

/** Exposed for tests: whether a sentence opens with "I am" in some language. */
export const startsWithSelf = (sentence: string): boolean => SELF_RE.test(sentence.toLowerCase());

export function hasFacts(f: MemoryFacts): boolean {
  return f.diet !== undefined || f.allergies.length > 0 || f.dislikes.length > 0;
}

// ---------------------------------------------------------------------------
// 2. Storage
// ---------------------------------------------------------------------------

const KNOWN_DIETS = new Set<string>(['vegan', 'vegetarian', 'pescatarian']);
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => String(x).trim()) : [];

export async function loadChatMemory(userId: string, supabase: any = defaultSupabase): Promise<ChatMemory> {
  try {
    const { data, error } = await supabase
      .from('holo_memory')
      .select('dietary_preferences, allergies, disliked_ingredients')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const memory: ChatMemory = {
      diets: strings(data?.dietary_preferences)
        .map((d) => d.toLowerCase())
        .filter((d): d is MemoryDiet => KNOWN_DIETS.has(d)),
      allergies: strings(data?.allergies),
      dislikes: strings(data?.disliked_ingredients),
      facts: [],
      otherPrefs: strings(data?.dietary_preferences).filter((d) => !KNOWN_DIETS.has(d.toLowerCase())),
    };
    // chat_facts arrives with migration 20261204131500; before it, memory works without it.
    const facts = await supabase.from('holo_memory').select('chat_facts').eq('user_id', userId).maybeSingle();
    if (!facts.error) memory.facts = strings(facts.data?.chat_facts);
    return memory;
  } catch (err: any) {
    logger.warn({ userId, error: err?.message }, 'Holo chat memory: read failed');
    return { ...EMPTY_MEMORY, readFailed: true };
  }
}

/** The memory with these facts folded in: the newest diet wins, lists are unions. */
export function foldFacts(memory: ChatMemory, facts: MemoryFacts): ChatMemory {
  return {
    diets: facts.diet === undefined ? memory.diets : facts.diet === null ? [] : [facts.diet],
    allergies: [...new Set([...memory.allergies, ...facts.allergies])].slice(0, MAX_LIST),
    dislikes: [...new Set([...memory.dislikes, ...facts.dislikes])].slice(0, MAX_LIST),
    facts: [...memory.facts.filter((f) => !facts.notes.includes(f)), ...facts.notes].slice(-MAX_FACTS),
    otherPrefs: memory.otherPrefs,
    readFailed: memory.readFailed,
  };
}

/** Stores the folded memory. Never throws: memory is a help, not a gate. */
export async function rememberChatFacts(userId: string, memory: ChatMemory, supabase: any = defaultSupabase): Promise<void> {
  if (memory.readFailed) return;
  try {
    const { error } = await supabase.from('holo_memory').upsert(
      {
        user_id: userId,
        dietary_preferences: [...memory.diets, ...(memory.otherPrefs ?? [])],
        allergies: memory.allergies,
        disliked_ingredients: memory.dislikes,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) throw new Error(error.message);
    if (memory.facts.length > 0) {
      // Fails quietly until the chat_facts migration is applied.
      await supabase.from('holo_memory').update({ chat_facts: memory.facts }).eq('user_id', userId);
    }
  } catch (err: any) {
    logger.warn({ userId, error: err?.message }, 'Holo chat memory: write failed');
  }
}

// ---------------------------------------------------------------------------
// 3. Into every call, and out of every card
// ---------------------------------------------------------------------------

const HARD_PROFILE_DIETS = new Set<string>(['vegan', 'vegetarian', 'pescatarian', 'lacto_vegetarian', 'ovo_vegetarian']);

/** Plain words the model reads in user_profile.must_avoid. */
const MUST_AVOID: Record<string, string[]> = {
  vegan: ['meat', 'poultry', 'fish', 'seafood', 'dairy', 'eggs', 'honey', 'gelatin'],
  vegetarian: ['meat', 'poultry', 'fish', 'seafood', 'gelatin', 'meat or fish stock'],
  lacto_vegetarian: ['meat', 'poultry', 'fish', 'seafood', 'eggs', 'gelatin'],
  ovo_vegetarian: ['meat', 'poultry', 'fish', 'seafood', 'dairy', 'gelatin'],
  pescatarian: ['meat', 'poultry'],
};

/**
 * The profile a model call and the recipe filters read: the saved Profile plus
 * what the user told Holo in chat. A diet said in chat fills an empty Profile
 * diet and outranks a soft one (high protein moves to diet_tags).
 */
export function mergeMemoryIntoProfile<P extends { diet: string; diet_tags: string[]; allergies: string[]; dislikes: string[] }>(
  profile: P,
  memory: ChatMemory
): P & { must_avoid?: string[]; remembered_from_chat?: string[] } {
  const out: any = { ...profile, diet_tags: [...profile.diet_tags], allergies: [...profile.allergies], dislikes: [...profile.dislikes] };
  const saved = goalFromDietType(profile.diet);
  const said = memory.diets[0];
  if (said && (!saved || !HARD_PROFILE_DIETS.has(saved))) {
    if (saved && saved !== 'balanced' && !out.diet_tags.includes(saved)) out.diet_tags.push(saved);
    out.diet = said;
  }
  out.allergies = [...new Set([...out.allergies, ...memory.allergies])];
  out.dislikes = [...new Set([...out.dislikes, ...memory.dislikes])];
  const goal = goalFromDietType(out.diet);
  const avoid = [...(goal ? MUST_AVOID[goal] ?? [] : []), ...out.allergies];
  if (avoid.length > 0) out.must_avoid = [...new Set(avoid)];
  if (memory.facts.length > 0) out.remembered_from_chat = memory.facts;
  return out;
}

const MEAT_EN = [
  'meat', 'beef', 'veal', 'lamb', 'mutton', 'pork', 'chicken', 'turkey', 'duck', 'goose', 'rabbit', 'venison',
  'mince', 'steak', 'bacon', 'ham', 'salami', 'sausage', 'pepperoni', 'prosciutto', 'pancetta', 'chorizo',
  'gelatin', 'gelatine', 'lard', 'liver', 'chicken stock', 'beef stock', 'chicken broth', 'beef broth', 'bone broth',
];
const FISH_GROUPS = ['fish', 'shellfish', 'crustaceans'];

/**
 * Meat, poultry and fish in each app language: start-of-word stems; a trailing
 * `=` marks a whole word (short words that live inside other words).
 */
const MEAT_STEMS: Record<string, string[]> = {
  en: ['chicken', 'beef', 'pork', 'bacon', 'ham=', 'turkey', 'duck', 'lamb=', 'veal', 'sausage', 'salami', 'mince', 'steak', 'meat'],
  uk: ['курк', 'куряч', 'курят', "м'яс", 'мяс', 'свинин', 'ялович', 'телятин', 'бекон', 'шинк', 'ковбас', 'сосиск', 'фарш', 'індич', 'індик', 'качк', 'качин', 'баранин', 'сало='],
  ru: ['куриц', 'курин', 'цыпл', 'мяс', 'свинин', 'говядин', 'телятин', 'бекон', 'ветчин', 'колбас', 'сосиск', 'фарш', 'индейк', 'индюш', 'утк', 'утин', 'баранин', 'сало='],
  pl: ['kurczak', 'kurczę', 'kurczęc', 'drob', 'mięs', 'wieprz', 'wołow', 'cielęc', 'boczek', 'boczku', 'szynk', 'kiełbas', 'parówk', 'indyk', 'kaczk', 'jagnięc', 'mielon'],
  lt: ['višt', 'mės', 'kiaul', 'jautien', 'veršien', 'šonin', 'kumpi', 'dešr', 'kalakut', 'antien', 'avien', 'faršas'],
  de: ['hähnchen', 'huhn', 'hühn', 'geflügel', 'fleisch', 'schwein', 'rind', 'kalb', 'speck', 'schinken', 'wurst', 'würst', 'pute', 'truthahn', 'ente=', 'lamm', 'hackfleisch'],
  fr: ['poulet', 'volaille', 'viande', 'porc', 'boeuf', 'bœuf', 'veau', 'lardon', 'jambon', 'saucisse', 'dinde', 'canard', 'agneau', 'steak'],
  es: ['pollo', 'carne', 'cerdo', 'ternera', 'res=', 'tocino', 'beicon', 'jamón', 'jamon', 'salchich', 'chorizo', 'pavo', 'pato', 'cordero'],
  it: ['pollo', 'carne', 'maiale', 'manzo', 'vitello', 'pancetta', 'prosciutto', 'salsicc', 'salame', 'tacchino', 'anatra', 'agnello'],
  pt: ['frango', 'carne', 'porco', 'vaca=', 'bacon', 'presunto', 'fiambre', 'salsich', 'chouriço', 'peru=', 'pato', 'borrego', 'cordeiro'],
  ro: ['pui=', 'puiul', 'carne', 'porc', 'vită', 'vita=', 'vițel', 'bacon', 'șuncă', 'sunca', 'cârna', 'carna', 'salam', 'curcan', 'rață', 'miel'],
  nl: ['kip=', 'kipfilet', 'kippen', 'vlees', 'varken', 'rund', 'kalfs', 'spek', 'ham=', 'worst', 'kalkoen', 'eend', 'lams', 'gehakt'],
  sv: ['kyckling', 'kött', 'fläsk', 'nöt=', 'nötkött', 'nötfärs', 'kalv', 'bacon', 'skinka', 'korv', 'kalkon', 'anka', 'lamm', 'färs'],
  da: ['kylling', 'kød', 'svin', 'okse', 'kalv', 'bacon', 'skinke', 'pølse', 'kalkun', 'and=', 'andebryst', 'lam=', 'lamme', 'fars'],
  fi: ['kana', 'broiler', 'liha', 'possu', 'sian', 'nauta', 'naudan', 'vasikan', 'pekoni', 'kinkku', 'makkara', 'kalkkuna', 'ankka', 'lammas', 'jauheliha'],
};
const FISH_STEMS: Record<string, string[]> = {
  en: ['fish', 'salmon', 'tuna', 'cod=', 'shrimp', 'prawn', 'anchov', 'sardine', 'mackerel', 'trout', 'herring', 'squid', 'mussel', 'crab', 'lobster'],
  uk: ['риб', 'лосос', 'сьомг', 'тунц', 'тунець', 'тріск', 'креветк', 'анчоус', 'сардин', 'скумбрі', 'форел', 'оселед', 'кальмар', 'мідії', 'краб'],
  ru: ['рыб', 'лосос', 'сёмг', 'семг', 'тунц', 'тунец', 'треск', 'кревет', 'анчоус', 'сардин', 'скумбри', 'форел', 'сельд', 'кальмар', 'миди', 'краб'],
  pl: ['ryb', 'łosoś', 'łososi', 'tuńczyk', 'dorsz', 'krewet', 'anchois', 'sardyn', 'makrel', 'pstrąg', 'śledź', 'śledzi', 'kalmar', 'małż', 'krab'],
  lt: ['žuv', 'lašiš', 'tunas', 'tuno', 'menkė', 'krevet', 'ančiuv', 'sardin', 'skumbr', 'upėtak', 'silkė', 'kalmar', 'midij', 'krab'],
  de: ['fisch', 'lachs', 'thunfisch', 'kabeljau', 'garnel', 'sardell', 'sardine', 'makrele', 'forelle', 'hering', 'tintenfisch', 'muschel', 'krabbe'],
  fr: ['poisson', 'saumon', 'thon', 'cabillaud', 'morue', 'crevette', 'anchois', 'sardine', 'maquereau', 'truite', 'hareng', 'calamar', 'moule', 'crabe'],
  es: ['pescado', 'salmón', 'salmon', 'atún', 'atun', 'bacalao', 'gamba', 'camarón', 'camaron', 'anchoa', 'sardina', 'caballa', 'trucha', 'arenque', 'calamar', 'mejillón', 'cangrejo'],
  it: ['pesce', 'salmone', 'tonno', 'merluzzo', 'baccalà', 'gamber', 'acciug', 'alici', 'sardin', 'sgombro', 'trota', 'aringa', 'calamar', 'cozze', 'granchio'],
  pt: ['peixe', 'salmão', 'salmao', 'atum', 'bacalhau', 'camarão', 'camarao', 'anchova', 'sardinha', 'cavala', 'truta', 'arenque', 'lula=', 'mexilhão', 'caranguejo'],
  ro: ['pește', 'peste=', 'pestele', 'somon', 'ton=', 'cod=', 'creveț', 'crevet', 'anșoa', 'sardin', 'macrou', 'păstrăv', 'hering', 'calamar', 'midii', 'crab'],
  nl: ['vis=', 'vissen', 'zalm', 'tonijn', 'kabeljauw', 'garnal', 'ansjovis', 'sardine', 'makreel', 'forel', 'haring', 'inktvis', 'mossel', 'krab'],
  sv: ['fisk', 'lax', 'tonfisk', 'torsk', 'räk', 'ansjovis', 'sardin', 'makrill', 'forell', 'sill=', 'bläckfisk', 'mussl', 'krabb'],
  da: ['fisk', 'laks', 'tun=', 'tunfisk', 'torsk', 'rejer', 'reje', 'ansjos', 'sardin', 'makrel', 'ørred', 'sild', 'blæksprutte', 'muslinger', 'krabbe'],
  fi: ['kala', 'lohi', 'lohen', 'tonnikala', 'turska', 'katkarap', 'anjovis', 'sardiini', 'makrilli', 'taimen', 'silli', 'kalmari', 'simpuk', 'rapu'],
};
/** A plant version is not the animal ("vegan sausage", "соєвий фарш", "tofu chicken"). */
const PLANT = /vegan|vegetar|veggie|plant|soy|soja|соє|сое|tofu|тофу|seitan|tempeh|beyond|meatless|рослин|растит|roślin|augal|pflanz|végétal|vegetal|växt|plante|kasvi/iu;

const stemCache = new Map<string, RegExp>();
function stemRe(raw: string): RegExp {
  let re = stemCache.get(raw);
  if (!re) {
    const whole = raw.endsWith('=');
    const stem = (whole ? raw.slice(0, -1) : raw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    re = new RegExp(`${W}${stem}${whole ? '(?![\\p{L}])' : ''}`, 'iu');
    stemCache.set(raw, re);
  }
  return re;
}

function stemHit(text: string, stems: string[]): boolean {
  return stems.some((raw) => stemRe(raw).test(text));
}

function cardLines(card: any): string[] {
  return [card?.title, ...(card?.ingredients_have ?? []), ...(card?.ingredients_need_to_buy ?? [])]
    .map((l) => String(l ?? '').toLowerCase())
    .filter((l) => l.trim().length > 0);
}

/** The first thing on a recipe card that breaks the user's diet or allergies, or null. */
export function cardBreaksProfile(
  card: any,
  profile: { diet?: string | null; allergies?: readonly string[] | null },
  language: string
): string | null {
  if (!card || card.type !== 'recipe') return null;
  const goal = goalFromDietType(profile.diet ?? null);
  const namesEn: string[] = (Array.isArray(card.ingredients_en) ? card.ingredients_en : [])
    .map((e: any) => String(e?.name_en ?? '').toLowerCase())
    .filter((n: string) => n && !PLANT.test(n));
  const all = cardLines(card);
  const lines = all.filter((l) => !PLANT.test(l));
  const lang = (language === 'ua' ? 'uk' : language || 'en').toLowerCase().split(/[-_]/)[0];
  const meatStems = [...(MEAT_STEMS[lang] ?? []), ...(lang === 'en' ? [] : MEAT_STEMS.en)];
  const fishStems = [...(FISH_STEMS[lang] ?? []), ...(lang === 'en' ? [] : FISH_STEMS.en)];

  const noMeat = !!goal && HARD_PROFILE_DIETS.has(goal);
  const noFish = noMeat && goal !== 'pescatarian';
  if (noMeat) {
    const en = firstWordConflict(namesEn, MEAT_EN);
    if (en) return en.ingredient;
    const line = lines.find((l) => stemHit(l, meatStems));
    if (line) return line;
  }
  if (noFish) {
    const en = firstAllergenConflict(namesEn, FISH_GROUPS);
    if (en) return en.ingredient;
    const line = lines.find((l) => stemHit(l, fishStems));
    if (line) return line;
  }
  if (goal === 'vegan') {
    const dairyOrEggs = firstAllergenConflict(namesEn, ['dairy', 'eggs']);
    if (dairyOrEggs) return dairyOrEggs.ingredient;
    const honey = firstWordConflict(namesEn, ['honey']);
    if (honey) return honey.ingredient;
  }

  const allergies = (profile.allergies ?? []).map((a) => String(a ?? '').trim()).filter(Boolean);
  if (allergies.length > 0) {
    const en = firstAllergenConflict(namesEn, profileAllergens(allergies));
    if (en) return en.ingredient;
    // An allergy said in the user's own words ("горіхи") is matched by its stem in the card's lines.
    const stems = allergies
      .map((a) => a.toLowerCase())
      .filter((a) => a.length >= 4)
      .map((a) => (a.length > 6 ? a.slice(0, a.length - 2) : a));
    const line = all.find((l) => stemHit(l, stems));
    if (line) return line;
  }
  return null;
}

/** Removes the recipe cards that break the profile, in place. Returns what was removed. */
export function dropCardsBreakingProfile(
  data: any,
  profile: { diet?: string | null; allergies?: readonly string[] | null },
  language: string
): string[] {
  if (!Array.isArray(data?.cards)) return [];
  const broken: string[] = [];
  data.cards = data.cards.filter((card: any) => {
    const hit = cardBreaksProfile(card, profile, language);
    if (hit) broken.push(`${String(card?.title ?? '').slice(0, 60)} (${hit.slice(0, 40)})`);
    return !hit;
  });
  return broken;
}

/** The recipe cards an answer carries. */
export const recipeCardCount = (data: any): number =>
  Array.isArray(data?.cards) ? data.cards.filter((c: any) => c?.type === 'recipe').length : 0;

/**
 * Said when every recipe of an answer broke the user's diet or allergies and a
 * second try did too: nothing unsafe is shown, and Holo says so plainly.
 */
const DIET_MISS: Record<string, string> = {
  en: 'I left that recipe out: it did not fit your diet. Ask me again and I will find one that does.',
  uk: 'Я прибрав цей рецепт: він не підходить вашому раціону. Запитайте ще раз, і я знайду інший.',
  ru: 'Я убрал этот рецепт: он не подходит вашему рациону. Спросите ещё раз, и я найду другой.',
  pl: 'Pominąłem ten przepis: nie pasuje do Twojej diety. Zapytaj ponownie, a znajdę inny.',
  lt: 'Šį receptą praleidau: jis netinka jūsų mitybai. Paklauskite dar kartą ir rasiu kitą.',
  de: 'Dieses Rezept habe ich weggelassen: Es passt nicht zu deiner Ernährung. Frag mich noch einmal, ich finde ein passendes.',
  fr: "J'ai écarté cette recette : elle ne convient pas à votre alimentation. Redemandez-moi et j'en trouverai une autre.",
  es: 'He descartado esa receta: no encaja con tu dieta. Pregúntame de nuevo y encontraré otra.',
  it: 'Ho escluso quella ricetta: non è adatta alla tua dieta. Chiedimelo di nuovo e ne troverò una adatta.',
  pt: 'Deixei essa receita de fora: não combina com a sua dieta. Pergunte de novo e encontro outra.',
  ro: 'Am lăsat deoparte rețeta: nu se potrivește dietei tale. Întreabă-mă din nou și găsesc alta.',
  nl: 'Dat recept heb ik weggelaten: het past niet bij je dieet. Vraag het nog eens, dan zoek ik een ander.',
  sv: 'Jag lät bli det receptet: det passar inte din kost. Fråga igen så hittar jag ett annat.',
  da: 'Jeg udelod den opskrift: den passer ikke til din kost. Spørg igen, så finder jeg en anden.',
  fi: 'Jätin reseptin pois: se ei sovi ruokavalioosi. Kysy uudelleen, niin löydän toisen.',
};

export function dietMissMessage(language: string): string {
  const code = String(language || 'en').toLowerCase().split(/[-_]/)[0];
  return DIET_MISS[code === 'ua' ? 'uk' : code] ?? DIET_MISS.en;
}
