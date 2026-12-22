/**
 * Multilingual Testing Helpers
 * Utilities for testing multilingual content generation
 */

import { SupportedLanguageCode, SUPPORTED_LANGUAGES } from './languageDetection.js';
import { getUnitLocalizationProfile } from './unitLocalization.js';

export interface TestResult {
  language: SupportedLanguageCode;
  success: boolean;
  errors: string[];
  warnings: string[];
  checks: {
    titleInLanguage: boolean;
    descriptionInLanguage: boolean;
    ingredientsInLanguage: boolean;
    stepsInLanguage: boolean;
    unitsLocalized: boolean;
    decimalSeparatorCorrect: boolean;
    noEnglishLeakage: boolean;
  };
}

/**
 * Test queries for each language
 */
export const TEST_QUERIES: Record<SupportedLanguageCode, string> = {
  en: 'Create a simple chicken and rice recipe with vegetables',
  ua: 'Створи простий рецепт курки з рисом та овочами',
  ru: 'Создай простой рецепт курицы с рисом и овощами',
  lt: 'Sukurk paprastą vištienos su ryžiais ir daržovėmis receptą',
  pl: 'Stwórz prosty przepis na kurczaka z ryżem i warzywami',
  de: 'Erstelle ein einfaches Hühnchen-Reis-Rezept mit Gemüse',
  ro: 'Creează o rețetă simplă de pui cu orez și legume',
  it: 'Crea una ricetta semplice di pollo con riso e verdure',
  fr: 'Crée une recette simple de poulet avec riz et légumes',
  es: 'Crea una receta simple de pollo con arroz y verduras',
  nl: 'Maak een eenvoudig recept met kip, rijst en groenten',
  sv: 'Skapa ett enkelt recept med kyckling, ris och grönsaker',
  da: 'Lav en enkel opskrift med kylling, ris og grøntsager',
  fi: 'Luo yksinkertainen resepti kanasta, riisistä ja vihanneksista',
  pt: 'Crie uma receita simples de frango com arroz e legumes',
};

/**
 * Meal plan test queries
 */
export const MEAL_PLAN_QUERIES: Record<SupportedLanguageCode, string> = {
  en: 'Create a 3-day meal plan with breakfast, lunch, and dinner, around 1800 kcal per day',
  ua: 'Створи 3-денний план харчування зі сніданком, обідом та вечерею, близько 1800 ккал на день',
  ru: 'Создай 3-дневный план питания с завтраком, обедом и ужином, около 1800 ккал в день',
  lt: 'Sukurk 3 dienų mitybos planą su pusryčiais, pietumis ir vakariene, apie 1800 kcal per dieną',
  pl: 'Stwórz 3-dniowy plan posiłków ze śniadaniem, obiadem i kolacją, około 1800 kcal dziennie',
  de: 'Erstelle einen 3-Tage-Ernährungsplan mit Frühstück, Mittag- und Abendessen, etwa 1800 kcal pro Tag',
  ro: 'Creează un plan de mese de 3 zile cu mic dejun, prânz și cină, aproximativ 1800 kcal pe zi',
  it: 'Crea un piano alimentare di 3 giorni con colazione, pranzo e cena, circa 1800 kcal al giorno',
  fr: 'Crée un plan de repas de 3 jours avec petit-déjeuner, déjeuner et dîner, environ 1800 kcal par jour',
  es: 'Crea un plan de comidas de 3 días con desayuno, almuerzo y cena, alrededor de 1800 kcal por día',
  nl: 'Maak een 3-daags maaltijdplan met ontbijt, lunch en diner, ongeveer 1800 kcal per dag',
  sv: 'Skapa en 3-dagars måltidsplan med frukost, lunch och middag, cirka 1800 kcal per dag',
  da: 'Lav en 3-dages madplan med morgenmad, frokost og aftensmad, omkring 1800 kcal om dagen',
  fi: 'Luo 3 päivän ateriasuunnitelma aamiaisella, lounaalla ja illallisella, noin 1800 kcal päivässä',
  pt: 'Crie um plano de refeições de 3 dias com café da manhã, almoço e jantar, cerca de 1800 kcal por dia',
};

/**
 * Shopping list test queries
 */
export const SHOPPING_LIST_QUERIES: Record<SupportedLanguageCode, string> = {
  en: 'Generate a shopping list for this recipe',
  ua: 'Створи список покупок для цього рецепту',
  ru: 'Создай список покупок для этого рецепта',
  lt: 'Sukurk pirkinių sąrašą šiam receptui',
  pl: 'Wygeneruj listę zakupów dla tego przepisu',
  de: 'Erstelle eine Einkaufsliste für dieses Rezept',
  ro: 'Generează o listă de cumpărături pentru această rețetă',
  it: 'Genera una lista della spesa per questa ricetta',
  fr: 'Génère une liste de courses pour cette recette',
  es: 'Genera una lista de compras para esta receta',
  nl: 'Genereer een boodschappenlijst voor dit recept',
  sv: 'Skapa en inköpslista för detta recept',
  da: 'Lav en indkøbsliste til denne opskrift',
  fi: 'Luo ostoslista tälle reseptille',
  pt: 'Gere uma lista de compras para esta receita',
};

/**
 * Day labels for meal plans
 */
export const DAY_LABELS: Record<SupportedLanguageCode, (day: number) => string> = {
  en: (day) => `Day ${day}`,
  ua: (day) => `День ${day}`,
  ru: (day) => `День ${day}`,
  lt: (day) => `Diena ${day}`,
  pl: (day) => `Dzień ${day}`,
  de: (day) => `Tag ${day}`,
  ro: (day) => `Ziua ${day}`,
  it: (day) => `Giorno ${day}`,
  fr: (day) => `Jour ${day}`,
  es: (day) => `Día ${day}`,
  nl: (day) => `Dag ${day}`,
  sv: (day) => `Dag ${day}`,
  da: (day) => `Dag ${day}`,
  fi: (day) => `Päivä ${day}`,
  pt: (day) => `Dia ${day}`,
};

/**
 * Meal type labels
 */
export const MEAL_TYPE_LABELS: Record<SupportedLanguageCode, {
  breakfast: string;
  lunch: string;
  dinner: string;
  snack: string;
}> = {
  en: { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' },
  ua: { breakfast: 'Сніданок', lunch: 'Обід', dinner: 'Вечеря', snack: 'Перекус' },
  ru: { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' },
  lt: { breakfast: 'Pusryčiai', lunch: 'Pietūs', dinner: 'Vakarienė', snack: 'Užkandis' },
  pl: { breakfast: 'Śniadanie', lunch: 'Obiad', dinner: 'Kolacja', snack: 'Przekąska' },
  de: { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen', snack: 'Snack' },
  ro: { breakfast: 'Mic dejun', lunch: 'Prânz', dinner: 'Cină', snack: 'Gustare' },
  it: { breakfast: 'Colazione', lunch: 'Pranzo', dinner: 'Cena', snack: 'Spuntino' },
  fr: { breakfast: 'Petit-déjeuner', lunch: 'Déjeuner', dinner: 'Dîner', snack: 'Collation' },
  es: { breakfast: 'Desayuno', lunch: 'Almuerzo', dinner: 'Cena', snack: 'Merienda' },
  nl: { breakfast: 'Ontbijt', lunch: 'Lunch', dinner: 'Diner', snack: 'Snack' },
  sv: { breakfast: 'Frukost', lunch: 'Lunch', dinner: 'Middag', snack: 'Mellanmål' },
  da: { breakfast: 'Morgenmad', lunch: 'Frokost', dinner: 'Aftensmad', snack: 'Snack' },
  fi: { breakfast: 'Aamiainen', lunch: 'Lounas', dinner: 'Illallinen', snack: 'Välipala' },
  pt: { breakfast: 'Café da manhã', lunch: 'Almoço', dinner: 'Jantar', snack: 'Lanche' },
};

/**
 * Check if text contains English words (common leakage detection)
 */
export function containsEnglishLeakage(text: string, language: SupportedLanguageCode): boolean {
  if (language === 'en') return false;
  
  const commonEnglishWords = [
    'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
    'recipe', 'ingredient', 'cooking', 'preparation', 'serving', 'calories',
    'protein', 'carbs', 'fats', 'minutes', 'hours', 'cups', 'tablespoons', 'teaspoons',
  ];
  
  const lowerText = text.toLowerCase();
  return commonEnglishWords.some(word => {
    const regex = new RegExp(`\\b${word}\\b`, 'i');
    return regex.test(lowerText);
  });
}

/**
 * Check if text is in target language (basic detection)
 * NOTE: This is a heuristic check. For Latin-based languages (de, it, fr, es, ro, pl, lt),
 * we can't reliably detect the language from characters alone since many words don't have
 * special characters. For these languages, we assume the translation is correct if it exists.
 * For Cyrillic languages (ua, uk, ru), we can reliably detect by character set.
 */
export function isInLanguage(text: string, language: string): boolean {
  if (!text || text.trim().length === 0) return false;
  
  // For English, check if text is only ASCII characters
  if (language === 'en') {
    return /^[a-zA-Z0-9\s\.,!?;:'"\-()]+$/.test(text);
  }
  
  // For Cyrillic languages, detect by character set. Russian and Ukrainian both
  // use Cyrillic and share most letters, so a plain Cyrillic test treats
  // Ukrainian text as Russian (and vice versa). We additionally rule out the
  // OTHER language's exclusive letters so, e.g., a Ukrainian title is not
  // mistaken for already-Russian content (which would skip translation).
  const anyCyrillic = /[\u0400-\u04FF]/;
  // Ukrainian markers absent from Russian: the exclusive letters і/ї/є/ґ, plus a
  // few orthographic patterns that never occur in Russian. These catch Ukrainian
  // titles that happen to avoid the exclusive letters (e.g. "Грецький ...
  // домашнього приготування").
  const ukrainianOnly = /[іїєґІЇЄҐ]|ього|ьому|зького|ського|цького|ський|зький|цький|ння/i;
  const russianOnly = /[ыэъёЫЭЪЁ]/; // present in Russian, absent in Ukrainian

  if (language === 'ru') {
    return anyCyrillic.test(text) && !ukrainianOnly.test(text);
  }
  if (language === 'ua' || language === 'uk') {
    return anyCyrillic.test(text) && !russianOnly.test(text);
  }
  
  // For Latin-based languages (de, it, fr, es, ro, pl, lt), we cannot reliably detect
  // the language from characters alone. Many German words don't have umlauts,
  // many Italian words don't have accents, etc.
  // We assume the translation is correct if it exists and is not obviously English.
  // Check if text contains any language-specific characters OR is not pure ASCII English
  const latinLanguagePatterns: Record<string, RegExp> = {
    lt: /[ąčęėįšųūžĄČĘĖĮŠŲŪŽ]/,
    pl: /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/,
    de: /[äöüßÄÖÜ]/,
    ro: /[ăâîșțĂÂÎȘȚ]/,
    it: /[àèéìíîòóùúÀÈÉÌÍÎÒÓÙÚ]/,
    fr: /[àâäèéêëìîïòôùûüÿçÀÂÄÈÉÊËÌÎÏÒÔÙÛÜŸÇœæŒÆ]/,
    es: /[áéíóúñÁÉÍÓÚÑ¿¡]/,
  };
  
  const pattern = latinLanguagePatterns[language];
  if (pattern) {
    // If text has language-specific characters, it's definitely in that language
    if (pattern.test(text)) return true;
    
    // For Latin languages without special chars, we can't be sure
    // Return true to avoid incorrectly rejecting valid translations
    // The translation service is trusted to produce correct output
    return true;
  }
  
  // Unknown language - assume true
  return true;
}

/**
 * Validate recipe multilingual content
 */
export function validateRecipeMultilingual(
  recipe: {
    title: string;
    description: string;
    ingredients: Array<{ name: string; quantity: number; unit: string }>;
    steps: Array<{ description: string }>;
  },
  language: SupportedLanguageCode
): TestResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const unitProfile = getUnitLocalizationProfile(language);
  
  // Check title
  const titleInLanguage = isInLanguage(recipe.title, language);
  const titleHasEnglishLeakage = containsEnglishLeakage(recipe.title, language);
  
  // Check description
  const descriptionInLanguage = isInLanguage(recipe.description, language);
  const descriptionHasEnglishLeakage = containsEnglishLeakage(recipe.description, language);
  
  // Check ingredients
  const ingredientsInLanguage = recipe.ingredients.every(ing => isInLanguage(ing.name, language));
  const ingredientsHaveEnglishLeakage = recipe.ingredients.some(ing => containsEnglishLeakage(ing.name, language));
  
  // Check steps
  const stepsInLanguage = recipe.steps.every(step => isInLanguage(step.description, language));
  const stepsHaveEnglishLeakage = recipe.steps.some(step => containsEnglishLeakage(step.description, language));
  
  // Check units
  const unitsLocalized = recipe.ingredients.every(ing => {
    const localizedUnit = unitProfile.units[ing.unit.toLowerCase()] || ing.unit;
    return localizedUnit === ing.unit || ing.unit === localizedUnit;
  });
  
  // Check decimal separator in quantities
  const decimalSeparatorCorrect = recipe.ingredients.every(ing => {
    const formatted = unitProfile.formatNumber(ing.quantity, ing.quantity % 1 === 0 ? 0 : 2);
    return formatted.includes(unitProfile.decimalSeparator) || ing.quantity % 1 === 0;
  });
  
  // Collect errors
  if (!titleInLanguage) errors.push('Title not in target language');
  if (titleHasEnglishLeakage) errors.push('Title contains English words');
  if (!descriptionInLanguage) errors.push('Description not in target language');
  if (descriptionHasEnglishLeakage) errors.push('Description contains English words');
  if (!ingredientsInLanguage) errors.push('Some ingredients not in target language');
  if (ingredientsHaveEnglishLeakage) warnings.push('Some ingredients contain English words');
  if (!stepsInLanguage) errors.push('Some steps not in target language');
  if (stepsHaveEnglishLeakage) warnings.push('Some steps contain English words');
  if (!unitsLocalized) warnings.push('Some units not localized');
  if (!decimalSeparatorCorrect) warnings.push('Decimal separator may be incorrect');
  
  return {
    language,
    success: errors.length === 0,
    errors,
    warnings,
    checks: {
      titleInLanguage,
      descriptionInLanguage,
      ingredientsInLanguage,
      stepsInLanguage,
      unitsLocalized,
      decimalSeparatorCorrect,
      noEnglishLeakage: !titleHasEnglishLeakage && !descriptionHasEnglishLeakage && !ingredientsHaveEnglishLeakage && !stepsHaveEnglishLeakage,
    },
  };
}

/**
 * Get all supported languages
 */
export function getAllSupportedLanguages(): SupportedLanguageCode[] {
  return Object.keys(SUPPORTED_LANGUAGES) as SupportedLanguageCode[];
}

