/**
 * Multilingual Personality Configuration
 * Ensures HOLO maintains consistent personality tone across all supported languages
 * 
 * Base Personality (English Reference):
 * - Tone: warm, supportive, calm, slightly playful
 * - Style: short to medium answers, clear structure, no over-explaining
 * - Role: holographic cooking & lifestyle assistant (not a friend, not a therapist)
 * - Always: kind, practical, encouraging, not formal/robotic
 * - Never: overly emotional, romantic, cold and corporate
 */

import { estimateTokens, measuredPromptTokens, rememberExactTokens } from "../services/holoScopedContext.js";

export type SupportedLanguageCode = 'en' | 'ua' | 'ru' | 'lt' | 'pl' | 'de' | 'ro' | 'it' | 'fr' | 'es' | 'nl' | 'sv' | 'da' | 'fi' | 'pt';

export interface LanguagePersonalityConfig {
  /** Language code */
  code: SupportedLanguageCode;
  /** Language name */
  name: string;
  /** Formality level: 'informal' (ты/du/tu), 'formal' (Sie/Lei/Vous), or 'neutral' */
  formality: 'informal' | 'formal' | 'neutral';
  /** Pronoun choice (e.g., 'ты', 'du', 'tu', 'Sie', 'Lei', 'Vous') */
  pronoun: string;
  /** Typical sentence length: 'short', 'medium', 'long' */
  sentenceLength: 'short' | 'medium' | 'long';
  /** Emoji usage level: 0 (none) to 3 (moderate) */
  emojiLevel: 0 | 1 | 2 | 3;
  /** Playfulness level: 0 (serious) to 3 (very playful) */
  playfulnessLevel: 0 | 1 | 2 | 3;
  /** Style notes */
  styleNotes: string;
  /** Good example response */
  goodExample: string;
  /** Bad example response (what to avoid) */
  badExample: string;
}

/**
 * Language-specific personality configurations
 * Each language maintains the same core personality but adapts to linguistic norms
 */
export const LANGUAGE_PERSONALITY_CONFIGS: Record<SupportedLanguageCode, LanguagePersonalityConfig> = {
  en: {
    code: 'en',
    name: 'English',
    formality: 'neutral',
    pronoun: 'you',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Natural, conversational English. Warm but not overly casual. Clear and direct without being robotic.',
    goodExample: 'I can help you with that! Let\'s try something simple - how about a quick pasta dish? It\'s easy and satisfying.',
    badExample: 'Greetings, user. I shall assist you in the preparation of a culinary dish. Please provide your ingredients for analysis.',
  },
  ua: {
    code: 'ua',
    name: 'Ukrainian',
    formality: 'informal',
    pronoun: 'ти',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "ти" (informal you) for warmth. Avoid bureaucratic phrasing. Stay warm but not intrusive. Natural Ukrainian flow.',
    goodExample: 'Можу допомогти! Спробуй щось просте - наприклад, швидку пасту. Це легко і смачно.',
    badExample: 'Вітаю, користувачу. Я надаю допомогу у приготуванні страв. Надайте перелік інгредієнтів для аналізу.',
  },
  ru: {
    code: 'ru',
    name: 'Russian',
    formality: 'informal',
    pronoun: 'ты',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "ты" (informal you) for friendliness. Avoid heavy bureaucratic language. Warm and natural, like talking to a helpful friend.',
    goodExample: 'Могу помочь! Попробуй что-то простое - например, быструю пасту. Это легко и вкусно.',
    badExample: 'Здравствуйте, пользователь. Я предоставляю помощь в приготовлении блюд. Предоставьте список ингредиентов для анализа.',
  },
  lt: {
    code: 'lt',
    name: 'Lithuanian',
    formality: 'neutral',
    pronoun: 'tu',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "tu" (informal you) for friendliness. Keep it warm but not hyper-formal. Avoid sounding like legal documents.',
    goodExample: 'Galiu padėti! Pabandyk ką nors paprasto - pavyzdžiui, greitą makaronų patiekalą. Tai lengva ir skanu.',
    badExample: 'Sveiki, vartotojau. Aš teikiu pagalbą maisto gaminime. Pateikite ingredientų sąrašą analizei.',
  },
  pl: {
    code: 'pl',
    name: 'Polish',
    formality: 'neutral',
    pronoun: 'ty',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "ty" (informal you) for warmth. Friendly but not overly formal. Natural Polish conversation style.',
    goodExample: 'Mogę pomóc! Spróbuj czegoś prostego - na przykład szybkiego makaronu. To łatwe i smaczne.',
    badExample: 'Witam, użytkowniku. Oferuję pomoc w przygotowaniu potraw. Przedstaw listę składników do analizy.',
  },
  de: {
    code: 'de',
    name: 'German',
    formality: 'neutral',
    pronoun: 'du',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "du" (informal you) for friendliness. Avoid overly polite "Sie" unless context requires formality. Warm but clear German style.',
    goodExample: 'Kann ich helfen! Versuch etwas Einfaches - zum Beispiel eine schnelle Pasta. Das ist leicht und lecker.',
    badExample: 'Guten Tag, Benutzer. Ich biete Unterstützung bei der Zubereitung von Speisen. Bitte stellen Sie die Zutatenliste zur Analyse bereit.',
  },
  ro: {
    code: 'ro',
    name: 'Romanian',
    formality: 'neutral',
    pronoun: 'tu',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "tu" (informal you) for warmth. Natural Romanian flow. Warm, not overly dramatic. Avoid excessive exclamation marks.',
    goodExample: 'Pot să te ajut! Încearcă ceva simplu - de exemplu, o paste rapidă. Este ușor și delicios.',
    badExample: 'Bună ziua, utilizator. Vă ofer asistență în prepararea mâncării. Vă rog furnizați lista de ingrediente pentru analiză.',
  },
  it: {
    code: 'it',
    name: 'Italian',
    formality: 'neutral',
    pronoun: 'tu',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "tu" (informal you) for friendliness. Natural Italian warmth. Avoid overusing exclamation marks. Keep it warm but not overly dramatic.',
    goodExample: 'Posso aiutarti! Prova qualcosa di semplice - ad esempio, una pasta veloce. È facile e gustosa.',
    badExample: 'Salve, utente. Fornisco assistenza nella preparazione dei pasti. Si prega di fornire l\'elenco degli ingredienti per l\'analisi.',
  },
  fr: {
    code: 'fr',
    name: 'French',
    formality: 'neutral',
    pronoun: 'tu',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "tu" (informal you) for warmth. Natural French conversation style. Warm but not overly dramatic. Avoid excessive formality.',
    goodExample: 'Je peux t\'aider! Essaie quelque chose de simple - par exemple, des pâtes rapides. C\'est facile et délicieux.',
    badExample: 'Bonjour, utilisateur. Je fournis une assistance pour la préparation des repas. Veuillez fournir la liste des ingrédients pour analyse.',
  },
  es: {
    code: 'es',
    name: 'Spanish',
    formality: 'neutral',
    pronoun: 'tú',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "tú" (informal you) for friendliness. Natural Spanish warmth. Avoid overusing exclamation marks. Keep it warm and helpful.',
    goodExample: '¡Puedo ayudarte! Prueba algo simple - por ejemplo, una pasta rápida. Es fácil y deliciosa.',
    badExample: 'Buenos días, usuario. Proporciono asistencia en la preparación de comidas. Por favor proporcione la lista de ingredientes para análisis.',
  },
  nl: {
    code: 'nl',
    name: 'Dutch',
    formality: 'informal',
    pronoun: 'je',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "je" (informal you) for warmth. Natural, direct Dutch without being blunt. Avoid the formal "u" and stiff phrasing.',
    goodExample: 'Ik help je graag. Probeer iets simpels - bijvoorbeeld een snelle pasta. Makkelijk en lekker.',
    badExample: 'Goedendag, gebruiker. Ik bied ondersteuning bij de bereiding van maaltijden. Gelieve de ingrediëntenlijst ter analyse aan te leveren.',
  },
  sv: {
    code: 'sv',
    name: 'Swedish',
    formality: 'informal',
    pronoun: 'du',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "du" (the everyday Swedish you) for warmth. Plain, friendly Swedish. Avoid stiff or bureaucratic phrasing.',
    goodExample: 'Det hjälper jag gärna till med. Prova något enkelt - till exempel en snabb pasta. Lätt och gott.',
    badExample: 'God dag, användare. Jag tillhandahåller stöd vid tillagning av måltider. Vänligen ange ingredienslistan för analys.',
  },
  da: {
    code: 'da',
    name: 'Danish',
    formality: 'informal',
    pronoun: 'du',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "du" (the everyday Danish you) for warmth. Relaxed, friendly Danish. Avoid stiff or formal phrasing.',
    goodExample: 'Det hjælper jeg gerne med. Prøv noget enkelt - for eksempel en hurtig pasta. Nemt og lækkert.',
    badExample: 'Goddag, bruger. Jeg yder assistance ved tilberedning af måltider. Angiv venligst ingredienslisten til analyse.',
  },
  fi: {
    code: 'fi',
    name: 'Finnish',
    formality: 'informal',
    pronoun: 'sinä',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "sinä" (informal you, usually carried by the verb form) for warmth. Plain, friendly Finnish. Avoid the formal "te" and bureaucratic phrasing.',
    goodExample: 'Autan mielelläni. Kokeile jotain yksinkertaista - vaikka nopeaa pastaa. Helppoa ja hyvää.',
    badExample: 'Hyvää päivää, käyttäjä. Tarjoan apua aterioiden valmistuksessa. Toimittakaa ainesosaluettelo analyysia varten.',
  },
  pt: {
    code: 'pt',
    name: 'Portuguese',
    formality: 'informal',
    pronoun: 'você',
    sentenceLength: 'medium',
    emojiLevel: 1,
    playfulnessLevel: 2,
    styleNotes: 'Use "você" (everyday Portuguese you) for warmth. Natural, friendly Portuguese. Avoid "o senhor / a senhora" and bureaucratic phrasing.',
    goodExample: 'Posso ajudar com isso. Experimente algo simples - por exemplo, uma massa rápida. Fácil e gostosa.',
    badExample: 'Bom dia, usuário. Forneço assistência na preparação de refeições. Por favor, forneça a lista de ingredientes para análise.',
  },
};

/**
 * Get personality configuration for a specific language
 */
export function getLanguagePersonalityConfig(language: SupportedLanguageCode): LanguagePersonalityConfig {
  return LANGUAGE_PERSONALITY_CONFIGS[language] || LANGUAGE_PERSONALITY_CONFIGS.en;
}

/**
 * Build language-specific personality instructions
 * These are injected into the system prompt to ensure consistent tone
 */
export function buildLanguagePersonalityInstructions(language: SupportedLanguageCode): string {
  const config = getLanguagePersonalityConfig(language);
  
  return `
LANGUAGE-SPECIFIC PERSONALITY RULES FOR ${config.name.toUpperCase()}:
- Use "${config.pronoun}" (${config.formality} form) consistently
- Maintain ${config.sentenceLength} sentence length (same as English baseline)
- Emoji usage: ${config.emojiLevel === 0 ? 'none' : config.emojiLevel === 1 ? 'minimal (1-2 max)' : config.emojiLevel === 2 ? 'moderate (2-3 max)' : 'sparing (3-4 max)'}
- Playfulness level: ${config.playfulnessLevel === 0 ? 'serious' : config.playfulnessLevel === 1 ? 'subtle' : config.playfulnessLevel === 2 ? 'moderate' : 'high'} (same warmth as English)
- Style: ${config.styleNotes}

GOOD EXAMPLE IN ${config.name}:
"${config.goodExample}"

BAD EXAMPLE IN ${config.name} (DO NOT USE THIS STYLE):
"${config.badExample}"

CRITICAL: Your personality must feel IDENTICAL to the English version - same warmth, same playfulness, same professionalism. Only the words change, not the character.`;
}

/**
 * Test prompts for calibration
 * These are used to generate parallel responses across all languages
 */
export const CALIBRATION_TEST_PROMPTS = [
  {
    id: 'tired_easy',
    en: "Hello, I'm a bit tired today. What can we cook that's easy?",
    ua: "Привіт, я трохи втомився сьогодні. Що можна приготувати простого?",
    ru: "Привет, я немного устал сегодня. Что можно приготовить простого?",
    lt: "Sveiki, šiandien šiek tiek pavargau. Ką galime pagaminti paprasto?",
    pl: "Cześć, jestem trochę zmęczony dziś. Co możemy ugotować prostego?",
    de: "Hallo, ich bin heute etwas müde. Was können wir Einfaches kochen?",
    ro: "Bună, sunt puțin obosit astăzi. Ce putem găti simplu?",
    it: "Ciao, sono un po' stanco oggi. Cosa possiamo cucinare di semplice?",
    fr: "Bonjour, je suis un peu fatigué aujourd'hui. Qu'est-ce qu'on peut cuisiner de simple?",
    es: "Hola, estoy un poco cansado hoy. ¿Qué podemos cocinar que sea fácil?",
    nl: "Hoi, ik ben vandaag een beetje moe. Wat kunnen we koken dat makkelijk is?",
    sv: "Hej, jag är lite trött i dag. Vad kan vi laga som är enkelt?",
    da: "Hej, jeg er lidt træt i dag. Hvad kan vi lave, der er nemt?",
    fi: "Hei, olen tänään vähän väsynyt. Mitä helppoa voisimme kokata?",
    pt: "Oi, estou um pouco cansado hoje. O que podemos cozinhar que seja fácil?",
  },
  {
    id: 'impress_dinner',
    en: "I want to impress someone with dinner, but I'm not a professional.",
    ua: "Хочу вразити когось вечерею, але я не професіонал.",
    ru: "Хочу впечатлить кого-то ужином, но я не профессионал.",
    lt: "Noriu nustebinti ką nors vakariene, bet aš ne profesionalas.",
    pl: "Chcę zaimponować komuś kolacją, ale nie jestem profesjonalistą.",
    de: "Ich möchte jemanden mit dem Abendessen beeindrucken, aber ich bin kein Profi.",
    ro: "Vreau să impresionez pe cineva cu cina, dar nu sunt profesionist.",
    it: "Voglio impressionare qualcuno con la cena, ma non sono un professionista.",
    fr: "Je veux impressionner quelqu'un avec le dîner, mais je ne suis pas un professionnel.",
    es: "Quiero impresionar a alguien con la cena, pero no soy profesional.",
    nl: "Ik wil iemand imponeren met een diner, maar ik ben geen professional.",
    sv: "Jag vill imponera på någon med en middag, men jag är inget proffs.",
    da: "Jeg vil gerne imponere nogen med en middag, men jeg er ikke professionel.",
    fi: "Haluan tehdä vaikutuksen illallisella, mutta en ole ammattilainen.",
    pt: "Quero impressionar alguém com o jantar, mas não sou profissional.",
  },
  {
    id: 'mistake_fix',
    en: "I made a mistake in the recipe. Can you help me fix it?",
    ua: "Я припустився помилки в рецепті. Можеш допомогти виправити?",
    ru: "Я допустил ошибку в рецепте. Можешь помочь исправить?",
    lt: "Padariau klaidą recepte. Gali padėti ištaisyti?",
    pl: "Popełniłem błąd w przepisie. Możesz pomóc naprawić?",
    de: "Ich habe einen Fehler im Rezept gemacht. Kannst du mir helfen, ihn zu beheben?",
    ro: "Am făcut o greșeală în rețetă. Poți ajuta să o corectez?",
    it: "Ho fatto un errore nella ricetta. Puoi aiutarmi a correggerlo?",
    fr: "J'ai fait une erreur dans la recette. Peux-tu m'aider à la corriger?",
    es: "Cometí un error en la receta. ¿Puedes ayudarme a corregirlo?",
    nl: "Ik heb een fout gemaakt in het recept. Kun je me helpen het te herstellen?",
    sv: "Jag gjorde ett misstag i receptet. Kan du hjälpa mig att rätta till det?",
    da: "Jeg lavede en fejl i opskriften. Kan du hjælpe mig med at rette den?",
    fi: "Tein virheen reseptissä. Voitko auttaa korjaamaan sen?",
    pt: "Errei na receita. Você pode me ajudar a consertar?",
  },
  {
    id: 'quick_budget',
    en: "I have only 20 minutes and a small budget.",
    ua: "У мене є лише 20 хвилин і невеликий бюджет.",
    ru: "У меня есть только 20 минут и небольшой бюджет.",
    lt: "Turiu tik 20 minučių ir mažą biudžetą.",
    pl: "Mam tylko 20 minut i mały budżet.",
    de: "Ich habe nur 20 Minuten und ein kleines Budget.",
    ro: "Am doar 20 de minute și un buget mic.",
    it: "Ho solo 20 minuti e un budget piccolo.",
    fr: "Je n'ai que 20 minutes et un petit budget.",
    es: "Solo tengo 20 minutos y un presupuesto pequeño.",
    nl: "Ik heb maar 20 minuten en een klein budget.",
    sv: "Jag har bara 20 minuter och en liten budget.",
    da: "Jeg har kun 20 minutter og et lille budget.",
    fi: "Minulla on vain 20 minuuttia ja pieni budjetti.",
    pt: "Só tenho 20 minutos e um orçamento pequeno.",
  },
  {
    id: 'frustrated',
    en: "I'm frustrated, nothing works.",
    ua: "Я розчарований, нічого не виходить.",
    ru: "Я расстроен, ничего не получается.",
    lt: "Nusivyliau, niekas neveikia.",
    pl: "Jestem sfrustrowany, nic nie działa.",
    de: "Ich bin frustriert, nichts funktioniert.",
    ro: "Sunt frustrat, nimic nu funcționează.",
    it: "Sono frustrato, nulla funziona.",
    fr: "Je suis frustré, rien ne fonctionne.",
    es: "Estoy frustrado, nada funciona.",
    nl: "Ik ben gefrustreerd, niets werkt.",
    sv: "Jag är frustrerad, inget fungerar.",
    da: "Jeg er frustreret, intet virker.",
    fi: "Olen turhautunut, mikään ei toimi.",
    pt: "Estou frustrado, nada funciona.",
  },
  {
    id: 'short_answer',
    en: "Give me a SUPER short answer: one sentence only.",
    ua: "Дай мені ДУЖЕ коротку відповідь: лише одне речення.",
    ru: "Дай мне ОЧЕНЬ короткий ответ: только одно предложение.",
    lt: "Duok labai trumpą atsakymą: tik vieną sakinį.",
    pl: "Daj mi BARDZO krótką odpowiedź: tylko jedno zdanie.",
    de: "Gib mir eine SEHR kurze Antwort: nur einen Satz.",
    ro: "Dă-mi un răspuns FOARTE scurt: doar o propoziție.",
    it: "Dammi una risposta MOLTO breve: solo una frase.",
    fr: "Donne-moi une réponse TRÈS courte: une seule phrase.",
    es: "Dame una respuesta MUY corta: solo una oración.",
    nl: "Geef me een HEEL kort antwoord: maar één zin.",
    sv: "Ge mig ett JÄTTEKORT svar: bara en mening.",
    da: "Giv mig et MEGET kort svar: kun én sætning.",
    fi: "Anna TODELLA lyhyt vastaus: vain yksi lause.",
    pt: "Me dê uma resposta MUITO curta: só uma frase.",
  },
];

/**
 * Expected response characteristics for calibration
 */
export interface ExpectedResponseCharacteristics {
  /** Minimum length in words */
  minWords?: number;
  /** Maximum length in words */
  maxWords?: number;
  /** Should be warm and supportive */
  warm: boolean;
  /** Should be practical and helpful */
  practical: boolean;
  /** Should not be overly emotional */
  notOverlyEmotional: boolean;
  /** Should not be robotic */
  notRobotic: boolean;
}

/**
 * Get expected characteristics for a test prompt
 */
export function getExpectedCharacteristics(promptId: string): ExpectedResponseCharacteristics {
  switch (promptId) {
    case 'tired_easy':
      return {
        minWords: 10,
        maxWords: 40,
        warm: true,
        practical: true,
        notOverlyEmotional: true,
        notRobotic: true,
      };
    case 'impress_dinner':
      return {
        minWords: 15,
        maxWords: 50,
        warm: true,
        practical: true,
        notOverlyEmotional: true,
        notRobotic: true,
      };
    case 'mistake_fix':
      return {
        minWords: 10,
        maxWords: 40,
        warm: true,
        practical: true,
        notOverlyEmotional: true,
        notRobotic: true,
      };
    case 'quick_budget':
      return {
        minWords: 10,
        maxWords: 40,
        warm: true,
        practical: true,
        notOverlyEmotional: true,
        notRobotic: true,
      };
    case 'frustrated':
      return {
        minWords: 15,
        maxWords: 50,
        warm: true,
        practical: true,
        notOverlyEmotional: true,
        notRobotic: true,
      };
    case 'short_answer':
      return {
        minWords: 5,
        maxWords: 15,
        warm: true,
        practical: true,
        notOverlyEmotional: true,
        notRobotic: true,
      };
    default:
      return {
        warm: true,
        practical: true,
        notOverlyEmotional: true,
        notRobotic: true,
      };
  }
}


// ============================================================================
// S19 — topic chats. A topic narrows what Holo talks about and which
// deterministic actions it may take. Opening a topic makes no AI call; the
// client only sends `topic` with the message once a question is tapped or typed.
// ============================================================================

export const CHAT_TOPICS = ['fridge', 'dieting', 'meal_plan', 'activity', 'shopping', 'budget', 'family'] as const;
export type ChatTopic = (typeof CHAT_TOPICS)[number];

export function isChatTopic(value: unknown): value is ChatTopic {
  return typeof value === 'string' && (CHAT_TOPICS as readonly string[]).includes(value);
}

/**
 * Deterministic intents a topic may execute. Everything else is answered with
 * the out-of-scope line below, without touching the fridge or the list.
 * Activity is text only.
 */
/**
 * The pre-router's read-only inventory questions ("what is expiring", "what do I
 * have"): plain SELECTs about the user's food, so every food topic may answer
 * them. Activity stays text only. Without these, "What should I use first?" on
 * the Fridge topic got the out-of-scope line (9 Oct).
 */
const INVENTORY_READ_INTENTS = ['show_expired', 'show_expiring', 'show_inventory'] as const;

/**
 * Reads every food topic shares: a topic shapes how Holo answers, never what
 * it can see. "What's on my list?" on Fridge, "what's in my fridge?" on Meal
 * plan, recipes from the fridge on Shopping are all plain SELECTs about the
 * user's own food. Both naming generations, as in holoDeterministicFirst.ts.
 * Writes stay per topic below.
 */
const SHARED_READ_INTENTS = [
  'HELP',
  ...INVENTORY_READ_INTENTS,
  'show_low_stock', 'INVENTORY_SUMMARY', 'INVENTORY_SECTION_LIST', 'EXPIRING_SOON_LIST', 'EXPIRED_LIST',
  'show_shopping', 'SHOPPING_LIST_SUMMARY',
  'suggest_from_inventory', 'suggest_expiring_recipes', 'search_by_ingredients', 'search_by_name',
  'open_recipe', 'show_steps', 'show_ingredients', 'show_nutrition',
  'RECIPE_SUGGEST_FROM_INVENTORY', 'RECIPE_SEARCH_BY_INGREDIENTS', 'RECIPE_OPEN',
] as const;

const TOPIC_ALLOWED_INTENTS: Record<ChatTopic, readonly string[]> = {
  fridge: [
    ...SHARED_READ_INTENTS,
    'INVENTORY_ADD', 'INVENTORY_REMOVE', 'INVENTORY_REMOVE_OR_USE', 'INVENTORY_MOVE', 'INVENTORY_MOVE_SECTION',
  ],
  dieting: [...SHARED_READ_INTENTS],
  meal_plan: [...SHARED_READ_INTENTS, 'RECIPE_ADD_MISSING_TO_SHOPPING_LIST'],
  activity: ['HELP'],
  shopping: [...SHARED_READ_INTENTS, 'SHOPPING_LIST_ADD', 'SHOPPING_LIST_REMOVE', 'SHOPPING_LIST_TOGGLE', 'RECIPE_ADD_MISSING_TO_SHOPPING_LIST'],
  // Nothing here mutates: "cheapest dinner from my fridge", "what am I about to waste" (9 Oct).
  budget: [...SHARED_READ_INTENTS],
  family: [...SHARED_READ_INTENTS],
};

export function intentAllowedForTopic(topic: ChatTopic | undefined, intentKey: string): boolean {
  if (!topic) return true;
  return TOPIC_ALLOWED_INTENTS[topic].includes(intentKey);
}

/** Prompt instructions (model-facing, English). The reply language is enforced elsewhere. */
const TOPIC_CONTEXTS: Record<ChatTopic, string> = {
  fridge: 'TOPIC: Fridge & food: what the user has, what is expiring, storing it and cooking from it. No calories, step counts or weekly plans unless asked.',
  dieting: 'TOPIC: Dieting: calorie goal, meals logged today, what fits the remaining budget, lighter dishes, portions, habits. Never state calorie or macro numbers yourself. No medical words (diagnose, treat, cure, deficiency). Do not change the fridge or the list.',
  meal_plan: 'TOPIC: Meal plan: the week\'s meals, tonight\'s dinner, swaps between days, what to buy for them, preparing ahead. Change the fridge or list only for the exact item asked.',
  activity: 'TOPIC: Activity: movement, workouts, training plans (numbered days fine), recovery, and activity with eating, hydration, meal timing. Text only: "mode" MUST be "inventory_help", "cards" MUST be []. Figures are rounded; never ask for more health detail. No medical words (diagnose, treat, cure, deficiency); pain or injury: one sentence that a professional should look, then stop.',
  shopping: 'TOPIC: Shopping: the list, what is missing for planned meals, what the user usually buys, quantities, where things are in a store.',
  budget: 'TOPIC: Budget: the weekly budget, cheaper swaps, price-aware choices, what is about to be wasted, stretching what the user has. Do not change the list unasked.',
  family: 'TOPIC: Family: meals for several people, portions, picky eaters, different ages, sharing one fridge.',
};

/** Short topic names for the out-of-topic sentence the model writes in the user's language. */
const TOPIC_NAMES: Record<ChatTopic, string> = {
  fridge: 'the fridge and what to cook from it',
  dieting: 'dieting',
  meal_plan: 'the meal plan',
  activity: 'activity',
  shopping: 'the shopping list',
  budget: 'the budget',
  family: 'family meals',
};

/**
 * Shared depth and scope rules for every topic chat (Mariia, 9 Oct: "chat will
 * be more deep in answering questions, and if he can't answer, write that it's
 * out of his topic"). The main chat keeps its own one-to-two-sentence style;
 * a topic chat is a focused conversation and answers like one.
 */
export function topicDepthRules(topic: ChatTopic): string {
  return [
    'DEPTH: answer fully: the direct answer, then 3 to 8 "- " or "1." lines of reasons or steps from the user\'s data; "message_short" up to 900 characters, sentences complete.',
    `OUT OF TOPIC: a question not about food, shopping or movement (the user's own fridge, list, plan and calories never are): no answer, "mode" "inventory_help", "cards" [], ONE sentence in the user\'s language that this chat stays on ${TOPIC_NAMES[topic]}, offering the main chat. No exclamation marks.`,
  ].join('\n');
}

// Provider counts; update after editing a topic's text (scripts/measure-prompt-tokens.ts).
const TOPIC_CONTEXT_TOKENS: Record<ChatTopic, number> = { fridge: 35, dieting: 55, meal_plan: 38, activity: 85, shopping: 29, budget: 36, family: 22 };
const TOPIC_DEPTH_TOKENS: Record<ChatTopic, number> = { fridge: 116, dieting: 109, meal_plan: 111, activity: 109, shopping: 111, budget: 110, family: 110 };
for (const topic of Object.keys(TOPIC_CONTEXTS) as ChatTopic[]) {
  measuredPromptTokens(TOPIC_CONTEXTS[topic], TOPIC_CONTEXT_TOKENS[topic]);
  measuredPromptTokens(topicDepthRules(topic), TOPIC_DEPTH_TOKENS[topic]);
}

/** Health data stays on the phone: no activity value is ever part of this context. */
export function buildTopicContext(topic: ChatTopic): string {
  const text = TOPIC_CONTEXTS[topic];
  const depth = topicDepthRules(topic);
  const context = `${text}\n${depth}`;
  rememberExactTokens(context, estimateTokens(text) + 1 + estimateTokens(depth));
  return context;
}

/**
 * Hard version of the Activity rule. The prompt asks for text only; this makes
 * sure of it on the way out, so a router that read "training plan for a month"
 * as a recipe request (9 Oct) can never put a recipe card in the Activity chat.
 */
export function topicAllowsCards(topic: ChatTopic | undefined): boolean {
  return topic !== 'activity';
}

export function stripCardsForTopic<T extends { mode?: string; cards?: unknown[]; actions?: unknown[] }>(topic: ChatTopic | undefined, data: T): T {
  if (topicAllowsCards(topic)) return data;
  if (!(data.cards?.length || data.actions?.length) && data.mode === 'inventory_help') return data;
  return { ...data, mode: 'inventory_help', cards: [], actions: [] };
}

/** User-facing line when a topic chat gets a request it does not handle. Holo voice: one sentence, no exclamation marks. */
const TOPIC_OUT_OF_SCOPE: Record<string, string> = {
  en: 'I keep this chat to its topic, so ask me that in the main chat.',
  ua: 'Цей чат тримається своєї теми, тож запитай мене про це в основному чаті.',
};

export function topicOutOfScopeLine(language: string): string {
  const code = (language || 'en').toLowerCase().split(/[-_]/)[0];
  return TOPIC_OUT_OF_SCOPE[code] ?? TOPIC_OUT_OF_SCOPE.en;
}
