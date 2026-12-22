/**
 * Language Detection Utility
 * Detects user language from messages for multilingual HOLO responses
 */

// Supported languages mapping
export const SUPPORTED_LANGUAGES = {
  en: 'English',
  // App/API canonical Ukrainian code is `ua`. The DB stores Ukrainian content
  // under the legacy `uk` code; that is aliased only at the DB boundary
  // (see `normalizeRecipeLanguageCode` / `translationLangMatches`).
  ua: 'Ukrainian',
  ru: 'Russian',
  lt: 'Lithuanian',
  pl: 'Polish',
  de: 'German',
  ro: 'Romanian',
  it: 'Italian',
  fr: 'French',
  es: 'Spanish',
  nl: 'Dutch',
  sv: 'Swedish',
  da: 'Danish',
  fi: 'Finnish',
  pt: 'Portuguese',
} as const;

export type SupportedLanguageCode = keyof typeof SUPPORTED_LANGUAGES;

/**
 * Map an app/API language code to the code used for translations stored in DB.
 *
 * The app/API canonical Ukrainian code is `ua`, but the DB stores Ukrainian
 * translations under the legacy `uk` code. This function is the DB boundary:
 * it returns the raw DB-storage code (so it may return `uk`, which is
 * intentionally NOT a `SupportedLanguageCode`).
 */
export function normalizeRecipeLanguageCode(code: string): string {
  const short = (code || '').trim().toLowerCase().split(/[-_]/)[0];
  if (short === 'ua' || short === 'uk') return 'uk';
  return isSupportedLanguage(short) ? short : 'en';
}

/** DB may store Ukrainian under 'uk' or legacy 'ua'; treat both as matching a requested 'ua'/'uk'. */
export function translationLangMatches(t: { language_code: string }, requestedLang: string): boolean {
  if (t.language_code === requestedLang) return true;
  const ukrainian = new Set(['ua', 'uk']);
  if (ukrainian.has(requestedLang) && ukrainian.has(t.language_code)) return true;
  return false;
}

/**
 * Build a whole-word alternation for language detection.
 *
 * These lists used to be written as `/\b(що|як|де)\b/gi`. JavaScript's `\b` is
 * defined against ASCII `\w`, so a Cyrillic letter reads as a non-word character
 * and none of the Ukrainian or Russian word patterns below could ever match — the
 * two languages were detected purely by their alphabet, which both share, and a
 * Russian message scored the same as a Ukrainian one and lost the tie-break.
 * Boundaries here are lookarounds over `\p{L}\p{N}` with the `u` flag, so every
 * alphabet is treated as letters.
 *
 * Whole-word, not stem, matching: these are function words, and `і` must not
 * count itself inside `їжа`.
 */
function words(...alternatives: string[]): RegExp {
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`,
    'giu'
  );
}

// Language detection patterns (common words/phrases per language)
const LANGUAGE_PATTERNS: Record<SupportedLanguageCode, RegExp[]> = {
  en: [
    words('the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could', 'can', 'may', 'might', 'must'),
    words('what', 'how', 'why', 'when', 'where', 'who', 'which', 'this', 'that', 'these', 'those', 'here', 'there'),
    words('recipe', 'cooking', 'food', 'kitchen', 'ingredient', 'meal', 'dinner', 'lunch', 'breakfast'),
  ],
  ua: [
    words('що', 'як', 'де', 'коли', 'чому', 'хто', 'це', 'той', 'цей', 'такий', 'та', 'і', 'або', 'але', 'для', 'з', 'в', 'на', 'про', 'проти'),
    words('рецепт', 'готування', 'їжа', 'кухня', 'інгредієнт', 'страва', 'обід', 'сніданок', 'вечеря'),
    words('добре', 'так', 'ні', 'може', 'треба', 'потрібно', 'можна', 'не', 'буде', 'був', 'була'),
  ],
  ru: [
    words('что', 'как', 'где', 'когда', 'почему', 'кто', 'это', 'тот', 'этот', 'такой', 'та', 'и', 'или', 'но', 'для', 'с', 'в', 'на', 'про', 'против'),
    words('рецепт', 'готовка', 'еда', 'кухня', 'ингредиент', 'блюдо', 'обед', 'завтрак', 'ужин'),
    words('хорошо', 'да', 'нет', 'может', 'надо', 'нужно', 'можно', 'не', 'будет', 'был', 'была'),
  ],
  lt: [
    words('kas', 'kaip', 'kur', 'kada', 'kodėl', 'tai', 'tas', 'šis', 'toks', 'ir', 'arba', 'bet', 'dėl', 'su', 'į', 'ant', 'apie', 'prieš'),
    words('receptas', 'virimas', 'maistas', 'virtuvė', 'ingredientas', 'patiekalas', 'pietūs', 'pusryčiai', 'vakarienė'),
    words('gerai', 'taip', 'ne', 'galbūt', 'reikia', 'galima', 'bus', 'buvo'),
  ],
  pl: [
    words('co', 'jak', 'gdzie', 'kiedy', 'dlaczego', 'kto', 'to', 'ten', 'ta', 'taki', 'i', 'lub', 'ale', 'dla', 'z', 'w', 'na', 'o', 'przeciw'),
    words('przepis', 'gotowanie', 'jedzenie', 'kuchnia', 'składnik', 'danie', 'obiad', 'śniadanie', 'kolacja'),
    words('dobrze', 'tak', 'nie', 'może', 'trzeba', 'potrzebne', 'można', 'będzie', 'był', 'była'),
  ],
  de: [
    words('was', 'wie', 'wo', 'wann', 'warum', 'wer', 'das', 'der', 'die', 'ein', 'und', 'oder', 'aber', 'für', 'mit', 'in', 'auf', 'über', 'gegen'),
    words('rezept', 'kochen', 'essen', 'küche', 'zutat', 'gericht', 'mittagessen', 'frühstück', 'abendessen'),
    words('gut', 'ja', 'nein', 'vielleicht', 'muss', 'braucht', 'kann', 'nicht', 'wird', 'war', 'waren'),
  ],
  ro: [
    words('ce', 'cum', 'unde', 'când', 'de ce', 'cine', 'acest', 'acela', 'și', 'sau', 'dar', 'pentru', 'cu', 'în', 'pe', 'despre', 'împotriva'),
    words('rețetă', 'gătit', 'mâncare', 'bucătărie', 'ingredient', 'fel', 'prânz', 'mic dejun', 'cină'),
    words('bine', 'da', 'nu', 'poate', 'trebuie', 'necesar', 'va fi', 'a fost', 'era'),
  ],
  it: [
    words('cosa', 'come', 'dove', 'quando', 'perché', 'chi', 'questo', 'quello', 'e', 'o', 'ma', 'per', 'con', 'in', 'su', 'contro'),
    words('ricetta', 'cucina', 'cibo', 'ingrediente', 'piatto', 'pranzo', 'colazione', 'cena'),
    words('bene', 'sì', 'no', 'forse', 'deve', 'necessario', 'può', 'non', 'sarà', 'era', 'erano'),
  ],
  fr: [
    words('quoi', 'comment', 'où', 'quand', 'pourquoi', 'qui', 'ce', 'cette', 'cet', 'et', 'ou', 'mais', 'pour', 'avec', 'dans', 'sur', 'contre'),
    words('recette', 'cuisine', 'nourriture', 'ingrédient', 'plat', 'déjeuner', 'petit déjeuner', 'dîner'),
    words('bien', 'oui', 'non', 'peut-être', 'doit', 'nécessaire', 'peut', 'ne', 'sera', 'était', 'étaient'),
  ],
  es: [
    words('qué', 'cómo', 'dónde', 'cuándo', 'por qué', 'quién', 'esto', 'ese', 'este', 'y', 'o', 'pero', 'para', 'con', 'en', 'sobre', 'contra'),
    words('receta', 'cocina', 'comida', 'ingrediente', 'plato', 'almuerzo', 'desayuno', 'cena'),
    words('bien', 'sí', 'no', 'tal vez', 'debe', 'necesario', 'puede', 'será', 'era', 'eran'),
  ],
  nl: [
    words('wat', 'hoe', 'waar', 'wanneer', 'waarom', 'wie', 'dit', 'dat', 'deze', 'die', 'en', 'of', 'maar', 'voor', 'met', 'in', 'op', 'over', 'tegen'),
    words('recept', 'koken', 'eten', 'keuken', 'ingrediënt', 'gerecht', 'lunch', 'ontbijt', 'diner', 'avondeten'),
    words('goed', 'ja', 'nee', 'misschien', 'moet', 'nodig', 'kan', 'niet', 'zal', 'was', 'waren'),
  ],
  sv: [
    words('vad', 'hur', 'var', 'när', 'varför', 'vem', 'detta', 'det', 'denna', 'och', 'eller', 'men', 'för', 'med', 'i', 'på', 'om', 'mot'),
    words('recept', 'matlagning', 'mat', 'kök', 'ingrediens', 'rätt', 'lunch', 'frukost', 'middag'),
    words('bra', 'ja', 'nej', 'kanske', 'måste', 'behöver', 'kan', 'inte', 'ska', 'var'),
  ],
  da: [
    words('hvad', 'hvordan', 'hvor', 'hvornår', 'hvorfor', 'hvem', 'dette', 'det', 'denne', 'og', 'eller', 'men', 'for', 'med', 'i', 'på', 'om', 'mod'),
    words('opskrift', 'madlavning', 'mad', 'køkken', 'ingrediens', 'ret', 'frokost', 'morgenmad', 'aftensmad'),
    words('godt', 'ja', 'nej', 'måske', 'skal', 'behøver', 'kan', 'ikke', 'vil', 'var', 'vare'),
  ],
  fi: [
    words('mitä', 'miten', 'missä', 'milloin', 'miksi', 'kuka', 'tämä', 'tuo', 'nämä', 'ja', 'tai', 'mutta', 'varten', 'kanssa', 'sisään', 'päällä', 'vastaan'),
    words('resepti', 'ruoanlaitto', 'ruoka', 'keittiö', 'ainesosa', 'annos', 'lounas', 'aamiainen', 'illallinen'),
    words('hyvä', 'kyllä', 'ei', 'ehkä', 'täytyy', 'tarvitsee', 'voi', 'tulee', 'oli', 'olivat'),
  ],
  pt: [
    words('o que', 'como', 'onde', 'quando', 'por que', 'quem', 'isto', 'isso', 'este', 'esta', 'e', 'ou', 'mas', 'para', 'com', 'em', 'sobre', 'contra'),
    words('receita', 'cozinha', 'comida', 'ingrediente', 'prato', 'almoço', 'café da manhã', 'jantar'),
    words('bom', 'sim', 'não', 'talvez', 'deve', 'preciso', 'pode', 'será', 'era', 'eram'),
  ],
};

/**
 * Character-based language detection: letters only one language spells with.
 *
 * There is deliberately no `en` entry. It used to hold `/^[a-zA-Z0-9\s...]+$/`,
 * which matches any message without a diacritic — so every German, Dutch, Danish
 * or Polish sentence that happened not to use one collected the same +10 as a
 * genuine script match and was detected as English, whatever its own words
 * scored. English needs no character signal: it is what `detectLanguage` already
 * falls back to when nothing scores.
 */
const CHARACTER_PATTERNS: Partial<Record<SupportedLanguageCode, RegExp>> = {
  ua: /[а-яА-ЯіІїЇєЄґҐ]/,
  ru: /[а-яА-ЯёЁ]/,
  lt: /[ąčęėįšųūžĄČĘĖĮŠŲŪŽ]/,
  pl: /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/,
  de: /[äöüßÄÖÜ]/,
  ro: /[ăâîșțĂÂÎȘȚ]/,
  it: /[àèéìíîòóùúÀÈÉÌÍÎÒÓÙÚ]/,
  fr: /[àâäèéêëìîïòôùûüÿçÀÂÄÈÉÊËÌÎÏÒÔÙÛÜŸÇ]/,
  es: /[áéíóúñÁÉÍÓÚÑ¿¡]/,
  nl: /[ëïéèóáíú]/,
  sv: /[åäöÅÄÖ]/,
  da: /[æøåÆØÅ]/,
  fi: /[äöåÄÖÅ]/,
  pt: /[ãõâêôáéíóúàçÃÕÂÊÔÁÉÍÓÚÀÇ]/,
};

/**
 * Detect language from user message
 * Returns language code or 'en' as fallback
 */
export function detectLanguage(message: string): SupportedLanguageCode {
  if (!message || message.trim().length === 0) {
    return 'en';
  }

  const scores: Record<SupportedLanguageCode, number> = {
    en: 0,
    ua: 0,
    ru: 0,
    lt: 0,
    pl: 0,
    de: 0,
    ro: 0,
    it: 0,
    fr: 0,
    es: 0,
    nl: 0,
    sv: 0,
    da: 0,
    fi: 0,
    pt: 0,
  };

  const lowerMessage = message.toLowerCase();
  const words = message.split(/\s+/).filter(w => w.length > 0);

  // Pattern matching (word/phrase detection)
  for (const [lang, patterns] of Object.entries(LANGUAGE_PATTERNS)) {
    for (const pattern of patterns) {
      const matches = lowerMessage.match(pattern);
      if (matches) {
        scores[lang as SupportedLanguageCode] += matches.length;
      }
    }
  }

  // Character-based detection (strong indicator)
  for (const [lang, pattern] of Object.entries(CHARACTER_PATTERNS)) {
    if (pattern.test(message)) {
      scores[lang as SupportedLanguageCode] += 10; // Strong boost for character patterns
    }
  }

  // Find language with highest score
  let maxScore = 0;
  let detectedLang: SupportedLanguageCode = 'en';

  for (const [lang, score] of Object.entries(scores)) {
    if (score > maxScore) {
      maxScore = score;
      detectedLang = lang as SupportedLanguageCode;
    }
  }

  // If no clear detection (all scores low), default to English
  if (maxScore < 2) {
    return 'en';
  }

  return detectedLang;
}

/**
 * Get language name from code
 */
export function getLanguageName(code: SupportedLanguageCode): string {
  return SUPPORTED_LANGUAGES[code] || 'English';
}

/**
 * English name of any language code a request can carry — the app's `ua`, the
 * DB's legacy `uk`, a region tag like `pt-BR` — for writing into a prompt.
 * A bare code is not enough there: a model reads "in uk" as British English.
 */
export function languageNameForCode(code: string | null | undefined): string {
  const short = (code || '').trim().toLowerCase().split(/[-_]/)[0];
  const app = short === 'uk' ? 'ua' : short;
  return isSupportedLanguage(app) ? SUPPORTED_LANGUAGES[app] : 'English';
}

/**
 * Validate if language code is supported
 */
export function isSupportedLanguage(code: string): code is SupportedLanguageCode {
  return code in SUPPORTED_LANGUAGES;
}

