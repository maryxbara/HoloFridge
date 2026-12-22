/**
 * Language Detection Utility (Frontend)
 * Detects user language from messages for multilingual HOLO responses
 */

// Supported languages mapping
export const SUPPORTED_LANGUAGES = {
  en: 'English',
  ua: 'Ukrainian',
  ru: 'Russian',
  lt: 'Lithuanian',
  pl: 'Polish',
  de: 'German',
  ro: 'Romanian',
  it: 'Italian',
  fr: 'French',
  es: 'Spanish',
} as const;

export type SupportedLanguageCode = keyof typeof SUPPORTED_LANGUAGES;

// Language detection patterns (common words/phrases per language)
const LANGUAGE_PATTERNS: Record<SupportedLanguageCode, RegExp[]> = {
  en: [
    /\b(the|and|or|but|in|on|at|to|for|of|with|by|from|as|is|are|was|were|be|been|have|has|had|do|does|did|will|would|should|could|can|may|might|must)\b/gi,
    /\b(what|how|why|when|where|who|which|this|that|these|those|here|there)\b/gi,
    /\b(recipe|cooking|food|kitchen|ingredient|meal|dinner|lunch|breakfast)\b/gi,
  ],
  ua: [
    /\b(що|як|де|коли|чому|хто|це|той|цей|такий|та|і|або|але|для|з|в|на|про|проти)\b/gi,
    /\b(рецепт|готування|їжа|кухня|інгредієнт|страва|обід|сніданок|вечеря)\b/gi,
    /\b(добре|так|ні|може|треба|потрібно|можна|не|буде|був|була)\b/gi,
  ],
  ru: [
    /\b(что|как|где|когда|почему|кто|это|тот|этот|такой|та|и|или|но|для|с|в|на|про|против)\b/gi,
    /\b(рецепт|готовка|еда|кухня|ингредиент|блюдо|обед|завтрак|ужин)\b/gi,
    /\b(хорошо|да|нет|может|надо|нужно|можно|не|будет|был|была)\b/gi,
  ],
  lt: [
    /\b(kas|kaip|kur|kada|kodėl|kas|tai|tas|šis|toks|ir|arba|bet|dėl|su|į|ant|apie|prieš)\b/gi,
    /\b(receptas|virimas|maistas|virtuvė|ingredientas|patiekalas|pietūs|pusryčiai|vakarienė)\b/gi,
    /\b(gerai|taip|ne|galbūt|reikia|galima|ne|bus|buvo|buvo)\b/gi,
  ],
  pl: [
    /\b(co|jak|gdzie|kiedy|dlaczego|kto|to|ten|ta|taki|i|lub|ale|dla|z|w|na|o|przeciw)\b/gi,
    /\b(przepis|gotowanie|jedzenie|kuchnia|składnik|danie|obiad|śniadanie|kolacja)\b/gi,
    /\b(dobrze|tak|nie|może|trzeba|potrzebne|można|nie|będzie|był|była)\b/gi,
  ],
  de: [
    /\b(was|wie|wo|wann|warum|wer|das|der|die|ein|und|oder|aber|für|mit|in|auf|über|gegen)\b/gi,
    /\b(rezept|kochen|essen|küche|zutat|gericht|mittagessen|frühstück|abendessen)\b/gi,
    /\b(gut|ja|nein|vielleicht|muss|braucht|kann|nicht|wird|war|waren)\b/gi,
  ],
  ro: [
    /\b(ce|cum|unde|când|de ce|cine|acest|acela|acest|și|sau|dar|pentru|cu|în|pe|despre|împotriva)\b/gi,
    /\b(rețetă|gătit|mâncare|bucătărie|ingredient|fel|prânz|mic dejun|cină)\b/gi,
    /\b(bine|da|nu|poate|trebuie|necesar|poate|nu|va fi|a fost|era)\b/gi,
  ],
  it: [
    /\b(cosa|come|dove|quando|perché|chi|questo|quello|questo|e|o|ma|per|con|in|su|su|contro)\b/gi,
    /\b(ricetta|cucina|cibo|cucina|ingrediente|piatto|pranzo|colazione|cena)\b/gi,
    /\b(bene|sì|no|forse|deve|necessario|può|non|sarà|era|erano)\b/gi,
  ],
  fr: [
    /\b(quoi|comment|où|quand|pourquoi|qui|ce|ce|cette|cet|et|ou|mais|pour|avec|dans|sur|sur|contre)\b/gi,
    /\b(recette|cuisine|nourriture|cuisine|ingrédient|plat|déjeuner|petit déjeuner|dîner)\b/gi,
    /\b(bien|oui|non|peut-être|doit|nécessaire|peut|ne|sera|était|étaient)\b/gi,
  ],
  es: [
    /\b(qué|cómo|dónde|cuándo|por qué|quién|esto|ese|este|y|o|pero|para|con|en|sobre|sobre|contra)\b/gi,
    /\b(receta|cocina|comida|cocina|ingrediente|plato|almuerzo|desayuno|cena)\b/gi,
    /\b(bien|sí|no|tal vez|debe|necesario|puede|no|será|era|eran)\b/gi,
  ],
};

// Character-based language detection (Cyrillic, Latin, etc.)
const CHARACTER_PATTERNS: Record<SupportedLanguageCode, RegExp> = {
  en: /^[a-zA-Z0-9\s\.,!?;:'"\-()]+$/,
  ua: /[а-яА-ЯіІїЇєЄґҐ]/,
  ru: /[а-яА-ЯёЁ]/,
  lt: /[ąčęėįšųūžĄČĘĖĮŠŲŪŽ]/,
  pl: /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/,
  de: /[äöüßÄÖÜ]/,
  ro: /[ăâîșțĂÂÎȘȚ]/,
  it: /[àèéìíîòóùúÀÈÉÌÍÎÒÓÙÚ]/,
  fr: /[àâäèéêëìîïòôùûüÿçÀÂÄÈÉÊËÌÎÏÒÔÙÛÜŸÇ]/,
  es: /[áéíóúñÁÉÍÓÚÑ¿¡]/,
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
 * Validate if language code is supported
 */
export function isSupportedLanguage(code: string): code is SupportedLanguageCode {
  return code in SUPPORTED_LANGUAGES;
}

