/**
 * Meal plans for the premium chat.
 *
 * "Suggest me recipes for the whole week" is a request our normal recipe path
 * cannot serve: it answers with one card. This builds the whole span instead —
 * one card holding up to twenty-one meals the app can put into the cooking plan
 * in a single tap.
 *
 * A plan is normally assembled from our curated base first, filtered by the
 * user's diet, allergies and dislikes and ranked by how much of it their fridge
 * already covers; only the slots the base cannot fill go to the model. When the
 * user asks for something written for them personally, the first day is
 * generated and the rest comes from the base. Either way the model writes at
 * most GENERATION_BATCH_SIZE meals in one call per request. Each meal records
 * where it came from, because a base recipe can be planned against its real
 * recipe id while a generated one travels as a snapshot — and because the
 * sentence above the card has to say which of the two the user is looking at.
 *
 * Nothing here is allowed to fail the request: every step degrades to a shorter
 * plan, and an empty plan returns null so the caller falls through to the
 * ordinary recipe answer.
 */

import { logger } from "../utils/logger.js";
import { safeJsonParse } from "../utils/json.js";
import { libraryDietFilter } from "../utils/dietFilter.js";
import { firstAllergenConflict, profileAllergens } from "../utils/allergenFilter.js";
import {
  formatIngredientWithAmount,
  normalizeIngredientAmountUnits,
} from "../utils/ingredientAmount.js";
import { callResponsesAPI } from "./openaiResponseClient.js";
import { ingredientMatches } from "./holoIngredientMatch.js";
import {
  matchRecipesFromDB,
  getFallbackRecipesFromDB,
  type MatchedRecipe,
} from "./holoPremiumRecipeMatcher.js";
import { compactSnapshotForPrompt, type FridgeSnapshot } from "./fridgeSnapshotService.js";
import { estimateTokens, measuredPromptTokens, promptTokenBudget } from "./holoScopedContext.js";
import { coerceIngredientsEn, modelCardNutrition } from "./holoRecipeCardNutrition.js";
import type {
  HoloChatResponse,
  HoloWeekPlanMeal,
  WeekPlanDay,
  WeekPlanSlot,
} from "../types/holoChatSchemas.js";

const DAYS: WeekPlanDay[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** Every slot of a day, in the order they are eaten. */
const ALL_SLOTS: WeekPlanSlot[] = ["breakfast", "lunch", "dinner"];

/** The card cannot hold more, and the planner has only seven days. */
const MAX_PLAN_MEALS = 21;

/**
 * Recipes written per plan request: one day, in one call small enough that the
 * reply is never truncated. Everything past it comes from the base.
 */
const GENERATION_BATCH_SIZE = 3;

/**
 * Output ceiling for one generation call, sized for GENERATION_BATCH_SIZE.
 *
 * A batch that does not fit comes back truncated, which costs the whole prompt
 * and returns nothing usable, so the batch is sized to the ceiling rather than
 * the other way round: three recipes of JSON fit in 1300, inside the 1500 every
 * Holo call is held to (`HOLO_CALL_TOKEN_LIMITS`). Raising GENERATION_BATCH_SIZE
 * means raising this.
 */
const WEEK_PLAN_MAX_TOKENS = 1300;

/* ------------------------------------------------------------------------- *
 * Intent detection
 * ------------------------------------------------------------------------- */

/**
 * Letters NFD cannot help with.
 *
 * Stripping combining marks folds "ą" and "ń", but a stroked or ligature letter
 * is a character in its own right with no decomposition — so "jadłospis" would
 * never meet the keyword "jadlospis" without this.
 */
const UNDECOMPOSABLE_LETTERS: Record<string, string> = {
  ł: "l", ø: "o", đ: "d", ð: "d", þ: "th", ß: "ss", æ: "ae", œ: "oe", ı: "i",
};

/**
 * Lowercase, fold accents and unify smart punctuation, so a keyword written
 * with diacritics still matches a user typing without them. Applied to both
 * sides, exactly as the inventory-state detector does.
 */
function normalize(text: string): string {
  return String(text || "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u2010\u2011\u2012\u2013\u2014]/g, "-")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[łøđðþßæœı]/g, (letter) => UNDECOMPOSABLE_LETTERS[letter])
    .replace(/\s+/g, " ")
    .trim();
}

/** Keyword must start at a word boundary, but may continue into the word. */
function buildMatchers(keywords: string[]): RegExp[] {
  return keywords.map((keyword) => {
    const escaped = normalize(keyword).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}`, "u");
  });
}

function matchesAny(normalized: string, matchers: RegExp[]): boolean {
  return matchers.some((matcher) => matcher.test(normalized));
}

/**
 * "Meal plan" and its equivalents — a phrase that asks for a plan of meals on
 * its own, with no duration and no verb needed. This is the trigger that makes
 * "give me a meal plan" a plan rather than whatever the router guesses.
 */
const MEAL_PLAN_PHRASES = [
  "meal plan", "mealplan", "meal-plan", "meal planning", "food plan", "eating plan",
  "menu plan", "plan of meals", "plan my meals", "plan meals",
  "план харчування", "плану харчування", "харчовий план", "меню на",
  "план питания", "плану питания", "план еды", "меню на",
  "jadlospis", "plan posilkow", "plan zywieniowy", "plan diety",
  "speiseplan", "essensplan", "ernahrungsplan", "wochenplan", "mahlzeitenplan",
  "plan de mese", "plan alimentar", "plan de masa", "meniu pentru",
  "piano dei pasti", "piano alimentare", "piano pasti", "menu per",
  "plan de comidas", "plan de alimentacion", "menu para",
  "plan de repas", "plan alimentaire", "menu pour",
  "maaltijdplan", "eetplan", "weekmenu", "menu voor",
  "plano de refeicoes", "plano alimentar", "ementa para",
  "valgiarasti", "mitybos plana", "patiekalu plana", "valgymo plana",
  "matsedel", "matschema", "veckomeny", "kostplan", "matplan",
  "madplan", "kostplan", "ugemenu", "maltidsplan",
  "ruokalista", "ateriasuunnitelma", "ruokasuunnitelma", "viikkoruokalista",
];

/** A span of seven days, in every language the app speaks. */
const WEEK_KEYWORDS = [
  "week", "weekly", "7 days", "seven days",
  "тижд", "тижн",
  "недел",
  "tydzie", "tygodni",
  "woche", "wochent",
  "saptaman",
  "settiman",
  "semana",
  "semaine",
  "savait",
  "vecka", "veckan", "veckor", "vecko",
  "uge", "ugen", "ugentlig",
  "viikko", "viikon", "viiko",
];

/** Cooking, menus and meals — what makes a span a MEAL span. */
const PLAN_KEYWORDS = [
  "plan", "menu", "meal", "recipe", "cook", "breakfast", "lunch", "dinner", "supper",
  "план", "меню", "рецепт", "снidan", "снідан", "обід", "вечер", "готув", "страв", "їж",
  "завтрак", "обед", "ужин", "блюд", "готов",
  "przepis", "posil", "sniadan", "obiad", "kolacj", "gotow", "jadlospis",
  "rezept", "gericht", "essen", "fruhstuck", "mittagessen", "abendessen", "kochen", "speiseplan",
  "retet", "mancar", "mic dejun", "pranz", "cina", "gatit",
  "ricett", "past", "colazione", "pranzo", "cena", "cucin",
  "receta", "comida", "desayuno", "almuerzo", "cocin",
  "recette", "repas", "petit dejeuner", "dejeuner", "diner", "cuisin",
  "recept", "maaltijd", "ontbijt", "avondeten", "koken", "gerecht",
  "receit", "refeic", "almoco", "jantar", "cozinh",
  "pusryci", "pietus", "vakarien", "patiekal", "valgiarasti", "gamin",
  "maltid", "frukost", "middag", "matsedel", "laga",
  "maltid", "morgenmad", "frokost", "aftensmad", "madplan",
  "ateria", "aamiainen", "lounas", "illallinen", "ruokalista", "resept",
];

/**
 * A request for a shopping list, which the shopping path already answers.
 * Deliberately full phrases: a bare "buy" appears in perfectly ordinary meal
 * requests ("recipes from what I usually buy") and must not disqualify them.
 */
const SHOPPING_LIST_PHRASES = [
  "shopping list", "grocery list", "groceries list",
  "список покупок", "список покупк", "список продукт",
  "lista zakupow", "einkaufsliste", "lista de cumparaturi",
  "lista della spesa", "lista spesa", "lista de la compra", "lista de compra",
  "liste de courses", "boodschappenlijst", "lista de compras",
  "pirkiniu sarasa", "inkopslista", "indkobsliste", "ostoslista",
];

/**
 * Asking for a plan written for this user rather than picked from our base.
 *
 * The base is what an ordinary plan request gets, and skipping it costs the
 * user real money — every written meal is charged against their monthly
 * allowance — so a marker earns its place here only by being unambiguous.
 * Four kinds qualify:
 *
 *   1. an explicit personalization adverb aimed at the speaker
 *      ("especially for me", "спеціально для мене");
 *   2. the word "personal" itself, in its adjective forms
 *      ("personalized", "персональний", "spersonalizowany");
 *   3. the user's own food named as the material to write from
 *      ("from my products", "з моїх продуктів");
 *   4. the user's own diet or goals named as the thing to fit
 *      ("for my goals", "під мої цілі").
 *
 * Deliberately NOT the bare "for me" of any language. "Create for me a meal
 * week plan" and "Створи для мене план харчування" are how people phrase an
 * ordinary imperative request — the "me" only says who is asking, not that the
 * plan must be written from scratch — and while those were markers every such
 * request skipped the base and billed for a full generated week.
 *
 * Also deliberately NOT any bare verb ("generate", "create", "make",
 * "придумай"), nor "from scratch" and its equivalents, which in recipe
 * language means home-made rather than model-written ("recipes made from
 * scratch"), nor the bare "individual" that reads out of "individual
 * portions", nor "just for me" and "only for me", which speak about how many
 * people are eating rather than about who the plan was written for.
 *
 * One flat list, applied to every language: a message is not tagged with its
 * language before it reaches here, so each marker must also be safe to read
 * against the other fourteen.
 */
const PERSONAL_PHRASES = [
  // 1 — "especially / personally for me"
  "especially for me", "specially for me", "personally for me", "for me personally",
  "спеціально для мене", "особисто для мене", "особисто",
  "специально для меня", "лично для меня", "лично",
  "specjalnie dla mnie", "osobiście dla mnie",
  "speziell für mich", "persönlich für mich",
  "special pentru mine", "personal pentru mine",
  "appositamente per me", "apposta per me",
  "especialmente para mí",
  "spécialement pour moi",
  "speciaal voor mij", "persoonlijk voor mij",
  "especialmente para mim",
  "specialiai man", "asmeniškai man", "man asmeniškai",
  "speciellt för mig", "särskilt för mig",
  "specielt til mig", "særligt til mig",
  "erityisesti minulle", "juuri minulle",

  // 2 — "personal / personalized". "personal" alone carries the -ized, -izado,
  // -izzato, -izat, -izuotas and -isiert endings with it.
  "personal",
  "personnalisé",
  "spersonalizowan", "indywidualn",
  "persönlich", "individuell",
  "gepersonaliseerd", "persoonlijk",
  "персональн", "індивідуальн",
  "персональн", "индивидуальн",
  "personlig",
  "asmenin",
  "henkilökohtai",

  // 3 — "from my products / my fridge"
  "from my products", "from my own products", "from my ingredients",
  "from my fridge", "with my products", "with my ingredients",
  "based on my products", "based on my ingredients", "based on my fridge",
  "out of my products", "using my products",
  "з моїх продуктів", "із моїх продуктів", "з моїх інгредієнтів",
  "з мого холодильника", "з моїми продуктами", "на основі моїх продуктів",
  "из моих продуктов", "из моих ингредиентов", "из моего холодильника",
  "на основе моих продуктов",
  "z moich produktów", "z moich składników", "z mojej lodówki",
  "na podstawie moich produktów",
  "aus meinen Produkten", "mit meinen Produkten", "aus meinem Kühlschrank",
  "din produsele mele", "cu produsele mele", "din frigiderul meu",
  "dai miei prodotti", "con i miei prodotti", "dal mio frigo",
  "de mis productos", "con mis productos", "de mi nevera",
  "de mes produits", "avec mes produits", "de mon frigo",
  "uit mijn producten", "met mijn producten", "uit mijn koelkast",
  "dos meus produtos", "com os meus produtos", "do meu frigorífico",
  "iš mano produktų", "su mano produktais", "iš mano šaldytuvo",
  "av mina varor", "med mina varor", "från mitt kylskåp",
  "af mine varer", "med mine varer", "fra mit køleskab",
  "omista tuotteistani", "omista tuotteista", "jääkaapistani",

  // 4 — "for my diet / my goals"
  "for my diet", "for my goals", "for my macros",
  "під мої цілі", "під мою дієту", "для моєї дієти", "для моїх цілей",
  "под мои цели", "под мою диету", "для моей диеты", "для моих целей",
  "pod moje cele", "dla mojej diety", "do mojej diety",
  "für meine Ziele", "für meine Diät",
  "pentru dieta mea", "pentru obiectivele mele",
  "per la mia dieta", "per i miei obiettivi",
  "para mi dieta", "para mis objetivos",
  "pour mon régime", "pour mes objectifs",
  "voor mijn dieet", "voor mijn doelen",
  "para a minha dieta", "para os meus objetivos",
  "mano dietai", "mano tikslams",
  "för min diet", "för mina mål",
  "til min diæt", "til mine mål",
  "ruokavaliolleni", "tavoitteilleni",
];

/** Which of the three slots a message explicitly names. */
const SLOT_KEYWORDS: Record<WeekPlanSlot, string[]> = {
  breakfast: [
    "breakfast", "снідан", "снidan", "завтрак", "sniadan", "fruhstuck", "mic dejun",
    "colazione", "desayuno", "petit dejeuner", "ontbijt", "cafe da manha",
    "pequeno almoco", "pusryci", "frukost", "morgenmad", "aamiainen",
  ],
  lunch: [
    "lunch", "обід", "обед", "obiad", "mittagessen", "pranz", "pranzo", "almuerzo",
    "dejeuner", "almoco", "pietus", "frokost", "lounas",
  ],
  dinner: [
    "dinner", "supper", "вечер", "ужин", "kolacj", "abendessen", "cina", "cena",
    "diner", "jantar", "avondeten", "vakarien", "middag", "aftensmad", "illallinen",
  ],
};

/** Word roots meaning "day", so "2 days" can be read in every language. */
const DAY_WORD_ROOTS = [
  "day", "дн", "ден", "dzien", "dni", "tag", "zi", "giorn", "dia", "jour",
  "dag", "dien", "paiv", "dogn",
];

/** Word roots meaning "calorie", so "1400 kcal" can be read in every language. */
const KCAL_WORD_ROOTS = [
  "kcal", "kkal", "ккал", "калор", "kalor", "calor", "cal", "kilokalor",
];

/**
 * The names of the weekdays, in every language the app speaks, with the case
 * forms the Slavic languages inflect into ("на понеділок", "до середи").
 *
 * Whole words rather than roots, unlike the keyword lists above: a weekday name
 * is short enough that a prefix match would read "sroda" out of "srodach" but
 * also Wednesday out of the Russian "среди", and a plan for the wrong day is
 * worse than a plan for the default week. Two-letter abbreviations are included
 * only where they are not a word in any other language the app speaks — "ma"
 * (Dutch Monday) is Italian for "but", and the English "sun" is an ingredient
 * away from "sun-dried", so both are left out.
 */
const WEEKDAY_WORDS: Record<WeekPlanDay, string[]> = {
  mon: [
    "monday", "mondays", "mon",
    "понеділок", "понеділка", "понеділку",
    "понедельник", "понедельника", "понедельнику", "пн",
    "poniedzialek", "poniedzialku", "poniedzialki",
    "montag", "montags",
    "luni", "lunedi", "lunes", "lundi",
    "maandag", "maandags",
    "segunda",
    "pirmadienis", "pirmadieni",
    "mandag", "mandagen",
    "maanantai", "maanantaina",
  ],
  tue: [
    "tuesday", "tuesdays", "tue", "tues",
    "вівторок", "вівторка", "вівторку",
    "вторник", "вторника", "вторнику", "вт",
    "wtorek", "wtorku", "wtorki",
    "dienstag", "dienstags",
    "marti", "martedi", "martes", "mardi",
    "dinsdag", "dinsdags",
    "terca",
    "antradienis", "antradieni",
    "tisdag", "tisdagen", "tirsdag", "tirsdagen",
    "tiistai", "tiistaina",
  ],
  wed: [
    "wednesday", "wednesdays", "wed", "weds",
    "середа", "середи", "середу",
    "среда", "среды", "среду", "ср",
    "sroda", "srode", "srody",
    "mittwoch", "mittwochs",
    "miercuri", "mercoledi", "miercoles", "mercredi",
    "woensdag", "woensdags",
    "quarta",
    "treciadienis", "treciadieni",
    "onsdag", "onsdagen",
    "keskiviikko", "keskiviikkona",
  ],
  thu: [
    "thursday", "thursdays", "thu", "thur", "thurs",
    "четвер", "четверг", "четверга", "четвергу", "чт",
    "czwartek", "czwartku", "czwartki",
    "donnerstag", "donnerstags",
    "joi", "giovedi", "jueves", "jeudi",
    "donderdag", "donderdags",
    "quinta",
    "ketvirtadienis", "ketvirtadieni",
    "torsdag", "torsdagen",
    "torstai", "torstaina",
  ],
  fri: [
    "friday", "fridays", "fri",
    "п'ятниця", "п'ятниці", "п'ятницю",
    "пятница", "пятницы", "пятницу", "пт",
    "piatek", "piatku", "piatki",
    "freitag", "freitags",
    "vineri", "venerdi", "viernes", "vendredi",
    "vrijdag", "vrijdags",
    "sexta",
    "penktadienis", "penktadieni",
    "fredag", "fredagen",
    "perjantai", "perjantaina",
  ],
  sat: [
    "saturday", "saturdays", "sat",
    "субота", "суботи", "суботу",
    "суббота", "субботы", "субботу", "сб",
    "sobota", "sobote", "soboty",
    "samstag", "samstags", "sonnabend",
    "sambata", "sabato", "sabado", "samedi",
    "zaterdag", "zaterdags",
    "sestadienis", "sestadieni",
    "lordag", "lordagen",
    "lauantai", "lauantaina",
  ],
  sun: [
    "sunday", "sundays",
    "неділя", "неділі", "неділю",
    "воскресенье", "воскресенья", "воскресенью", "воскресение", "вс", "нд",
    "niedziela", "niedziele", "niedzieli",
    "sonntag", "sonntags",
    "duminica", "domenica", "domingo", "dimanche",
    "zondag", "zondags",
    "sekmadienis", "sekmadieni",
    "sondag", "sondagen",
    "sunnuntai", "sunnuntaina",
  ],
};

/** Saturday and Sunday asked for as a pair, in every language the app speaks. */
const WEEKEND_PHRASES = [
  "weekend", "week-end",
  "вихідн", "выходн",
  "wochenend",
  "fine settimana", "fin de semana", "fin de semaine", "fim de semana",
  "sfarsit de saptaman",
  "savaitgal",
  "helg",
  "viikonlopp",
];

/**
 * Days named by where they sit relative to now rather than by name, which is how
 * people ask for a single day: "a meal plan for tomorrow" is far more natural
 * than naming the weekday it happens to fall on.
 *
 * Matched as whole words, unlike the weekday names, which are matched as
 * prefixes so Lithuanian and Finnish case endings still find them. These do not
 * inflect, and matching them as prefixes would be actively wrong: Romanian "azi"
 * opens the Dutch "azijn", so a plan request mentioning vinegar would be read as
 * a plan for today.
 *
 * Where a language's word for "tomorrow" is also its word for "morning" — the
 * Spanish "mañana", the German and Dutch "morgen" — the preposition is required
 * with it. Bare, it cannot be told apart from someone asking about breakfast,
 * and a plan for the wrong day is worse than a plan for the default week.
 */
const RELATIVE_DAY_PHRASES: Array<[number, string[]]> = [
  [0, [
    "today",
    "сьогодні", "сьогодня", "сегодня",
    "dzisiaj", "dzis",
    "heute",
    "azi", "astazi",
    "oggi",
    "hoy",
    "aujourd'hui", "aujourdhui",
    "vandaag",
    "hoje",
    "siandien",
    "idag", "i dag",
    "tanaan",
  ]],
  [1, [
    "tomorrow",
    "завтра",
    "jutro",
    "fur morgen", "morgen fur",
    "maine",
    "domani",
    "para manana",
    "demain",
    "voor morgen",
    "amanha",
    "rytoj",
    "imorgon", "i morgon",
    "imorgen", "i morgen",
    "huomenna",
  ]],
];

/** Whole-word matchers, so a short adverb cannot open a longer word. */
function buildWholeWordMatchers(keywords: string[]): RegExp[] {
  return keywords.map((keyword) => {
    const escaped = normalize(keyword).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u");
  });
}

const RELATIVE_DAY_MATCHERS: Array<[number, RegExp[]]> = RELATIVE_DAY_PHRASES.map(
  ([offset, phrases]) => [offset, buildWholeWordMatchers(phrases)]
);

/**
 * Words that turn two named weekdays into the span between them. Deliberately
 * excludes "and" and its equivalents: "Monday and Tuesday" names two days, not
 * a range, and the two happen to mean the same thing only when adjacent.
 */
const RANGE_CONNECTORS = new Set([
  "to", "till", "until", "through", "thru",
  "до", "по", "do", "bis", "iki", "pana", "til", "asti", "fino", "jusqu", "hasta", "ate",
]);

const MEAL_PLAN_MATCHERS = buildMatchers(MEAL_PLAN_PHRASES);
const WEEK_MATCHERS = buildMatchers(WEEK_KEYWORDS);
const PLAN_MATCHERS = buildMatchers(PLAN_KEYWORDS);
const SHOPPING_MATCHERS = buildMatchers(SHOPPING_LIST_PHRASES);
const PERSONAL_MATCHERS = buildMatchers(PERSONAL_PHRASES);
const SLOT_MATCHERS: Record<WeekPlanSlot, RegExp[]> = {
  breakfast: buildMatchers(SLOT_KEYWORDS.breakfast),
  lunch: buildMatchers(SLOT_KEYWORDS.lunch),
  dinner: buildMatchers(SLOT_KEYWORDS.dinner),
};
const WEEKEND_MATCHERS = buildMatchers(WEEKEND_PHRASES);

/** Every spelling of every weekday, normalized, pointing at its day. */
const WEEKDAY_BY_WORD = new Map<string, WeekPlanDay>(
  DAYS.flatMap((day) =>
    WEEKDAY_WORDS[day].map((word) => [normalize(word), day] as [string, WeekPlanDay])
  )
);

/**
 * The length at which a weekday name may be read as the start of a word rather
 * than the whole of it, so the case endings Lithuanian and Finnish put on a day
 * ("penktadieniui", "torstaille") still find it. Six characters, because that is
 * where a weekday name stops resembling anything else: the short ones — "среда",
 * "sroda", "marti", "joi" — are listed in every form instead.
 */
const WEEKDAY_PREFIX_MIN = 6;

const WEEKDAY_PREFIXES: Array<[string, WeekPlanDay]> = [...WEEKDAY_BY_WORD]
  .filter(([word]) => word.length >= WEEKDAY_PREFIX_MIN)
  .sort((a, b) => b[0].length - a[0].length);

/** The weekday a single word names, or undefined. */
function weekdayFor(word: string): WeekPlanDay | undefined {
  const exact = WEEKDAY_BY_WORD.get(word);
  if (exact) return exact;
  if (word.length <= WEEKDAY_PREFIX_MIN) return undefined;
  return WEEKDAY_PREFIXES.find(([prefix]) => word.startsWith(prefix))?.[1];
}

/** "<number> <word>" pairs, which is how both durations and targets are written. */
const NUMBER_UNIT_PATTERN = /(\d{1,5})\s*[-\s]?\s*(\p{L}+)/gu;

/**
 * One to seven spelled out, across the languages the app speaks. Only durations
 * get written this way — nobody asks for "one thousand four hundred calories" —
 * so the list stops where the planner does, at a week.
 *
 * The words are normalized the same way messages are, so accented forms are
 * written here without their accents.
 */
const NUMBER_WORDS_BY_VALUE: Array<[number, string[]]> = [
  [1, ['one', 'ein', 'eine', 'eins', 'uno', 'una', 'un', 'une', 'um', 'uma', 'een',
       'jeden', 'jedna', 'en', 'ett', 'yksi', 'vienas', 'viena',
       'один', 'одна', 'одне', 'одно']],
  [2, ['two', 'zwei', 'dos', 'deux', 'due', 'dois', 'duas', 'twee', 'dwa', 'dwie',
       'tva', 'to', 'kaksi', 'doi', 'doua', 'du', 'dvi',
       'два', 'две', 'дви', 'дво']],
  [3, ['three', 'drei', 'tres', 'trois', 'tre', 'drie', 'trzy', 'kolme', 'trei', 'trys',
       'три']],
  [4, ['four', 'vier', 'cuatro', 'quatre', 'quattro', 'quatro', 'cztery', 'fyra',
       'fire', 'nelja', 'patru', 'keturi', 'keturios',
       'чотири', 'четыре']],
  [5, ['five', 'funf', 'cinco', 'cinq', 'cinque', 'vijf', 'piec', 'fem', 'viisi',
       'cinci', 'penki', "п'ять", 'пять']],
  [6, ['six', 'sechs', 'seis', 'sei', 'zes', 'szesc', 'sex', 'seks', 'kuusi',
       'sase', 'sesi', 'шiсть', 'шість', 'шесть']],
  [7, ['seven', 'sieben', 'siete', 'sept', 'sette', 'sete', 'zeven', 'siedem',
       'sju', 'syv', 'seitseman', 'sapte', 'septyni', 'сім', 'сiм', 'семь']],
];

const NUMBER_WORDS: Record<string, number> = Object.fromEntries(
  NUMBER_WORDS_BY_VALUE.flatMap(([value, words]) =>
    words.map((word) => [normalize(word), value])
  )
);

function startsWithAny(word: string, roots: string[]): boolean {
  return roots.some((root) => word.startsWith(root));
}

/**
 * The number of days the message asks for, or null when it names none.
 * Anything beyond a week is a week: the planner holds seven days.
 */
function parseDayCount(normalized: string): number | null {
  NUMBER_UNIT_PATTERN.lastIndex = 0;
  for (const match of normalized.matchAll(NUMBER_UNIT_PATTERN)) {
    const value = Number(match[1]);
    if (!Number.isFinite(value) || value < 1) continue;
    if (startsWithAny(match[2], DAY_WORD_ROOTS)) {
      return Math.min(7, Math.round(value));
    }
  }

  // "two days" asks for exactly as much as "2 days" does. Walked word by word
  // rather than matched as pairs, because a regex over pairs consumes the text
  // as it goes and would step straight over the second half of "for two days".
  const words = normalized.match(/\p{L}+(?:'\p{L}+)?/gu) || [];
  for (let i = 0; i < words.length - 1; i++) {
    const value = NUMBER_WORDS[words[i]];
    if (!value) continue;
    if (startsWithAny(words[i + 1], DAY_WORD_ROOTS)) return value;
  }
  return null;
}

/**
 * The daily calorie target the message names, or null.
 *
 * Bounded to a range a day of eating can plausibly fall in, so a stray number
 * followed by a calorie-looking word cannot turn into an impossible target the
 * plan then fails to meet.
 */
function parseKcalTarget(normalized: string): number | null {
  NUMBER_UNIT_PATTERN.lastIndex = 0;
  for (const match of normalized.matchAll(NUMBER_UNIT_PATTERN)) {
    const value = Number(match[1]);
    if (!Number.isFinite(value)) continue;
    if (!startsWithAny(match[2], KCAL_WORD_ROOTS)) continue;
    if (value < 600 || value > 6000) continue;
    return Math.round(value);
  }
  return null;
}

/**
 * The weekdays a plan of `count` days covers.
 *
 * A full week is the planner's own Monday-to-Sunday. A shorter plan runs
 * forward from today, because someone asking for two days means the next two.
 */
function resolveDays(count: number, today: Date): WeekPlanDay[] {
  if (count >= 7) return DAYS;
  const todayIndex = (today.getDay() + 6) % 7;
  return Array.from({ length: count }, (_, offset) => DAYS[(todayIndex + offset) % 7]);
}

/**
 * The weekdays the message points at without naming them, or an empty list.
 *
 * "Tomorrow" is one day, and that is the whole reason this exists: asking for a
 * plan for tomorrow should give a plan for tomorrow, not the week it falls in.
 */
function parseRelativeDays(normalized: string, today: Date): WeekPlanDay[] {
  const todayIndex = (today.getDay() + 6) % 7;
  const found = new Set<WeekPlanDay>();

  for (const [offset, matchers] of RELATIVE_DAY_MATCHERS) {
    if (matchesAny(normalized, matchers)) found.add(DAYS[(todayIndex + offset) % 7]);
  }

  return DAYS.filter((day) => found.has(day));
}

/** Words the way both the weekday table and parseDayCount read them. */
const WORD_PATTERN = /\p{L}+(?:'\p{L}+)?/gu;

/** Whether what sits between two named weekdays makes them a span. */
function isRange(between: string): boolean {
  if (between.includes("-")) return true;
  const words = between.match(WORD_PATTERN);
  return !!words && words.length > 0 && words.every((word) => RANGE_CONNECTORS.has(word));
}

/**
 * The weekdays the message names, or an empty list when it names none.
 *
 * Two days with a dash or a "to" between them are the span they enclose, so
 * "Mon-Wed" is three days; any other set of names is exactly those names. The
 * result is ordered Monday to Sunday, which is the order the card reads in.
 */
function parseNamedDays(normalized: string): WeekPlanDay[] {
  const named = new Set<WeekPlanDay>();
  const hits: Array<{ day: WeekPlanDay; start: number; end: number }> = [];

  for (const match of normalized.matchAll(WORD_PATTERN)) {
    const day = weekdayFor(match[0]);
    if (day && match.index !== undefined) {
      hits.push({ day, start: match.index, end: match.index + match[0].length });
    }
  }

  if (matchesAny(normalized, WEEKEND_MATCHERS)) {
    named.add("sat");
    named.add("sun");
  }

  if (named.size === 0 && hits.length === 2 && isRange(normalized.slice(hits[0].end, hits[1].start))) {
    const from = DAYS.indexOf(hits[0].day);
    const span = ((DAYS.indexOf(hits[1].day) - from + 7) % 7) + 1;
    for (let offset = 0; offset < span; offset++) named.add(DAYS[(from + offset) % 7]);
  } else {
    for (const hit of hits) named.add(hit.day);
  }

  return DAYS.filter((day) => named.has(day));
}

export interface WeekPlanRequest {
  /** The meals to fill for each day, in eating order. */
  slots: WeekPlanSlot[];
  /** The days to fill, in the order they should be planned. */
  days: WeekPlanDay[];
  /** Calories per day the plan must aim for, when the message named a target. */
  kcalPerDay: number | null;
  /** Whether every meal should be written for this user rather than picked. */
  personal: boolean;
}

/**
 * Whether the message asks for a plan of meals, and what shape it should take.
 *
 * Three ways in: an explicit meal-plan phrase, a week word alongside a cooking
 * word, or a duration alongside a cooking word. That covers every verb — "give
 * me a meal plan", "suggest a meal plan for 2 days" and "recipes for the week"
 * all land here, which is the point: a plan request must never be answered with
 * a shopping list. A message actually asking for a shopping list is handed back
 * to the shopping path before any of that is considered.
 *
 * When no meal is named the plan gets all three, which is what "recipes for the
 * whole week" means to someone planning their cooking.
 */
export function detectWeekPlanRequest(
  message: string,
  today: Date = new Date()
): WeekPlanRequest | null {
  const normalized = normalize(message);
  if (!normalized) return null;

  // Quick replies carry an explicit intent id already; never second-guess them.
  if (normalized.startsWith("__qr=")) return null;

  if (matchesAny(normalized, SHOPPING_MATCHERS)) return null;

  const dayCount = parseDayCount(normalized);
  const hasPlanWord = matchesAny(normalized, PLAN_MATCHERS);

  const isPlanRequest =
    matchesAny(normalized, MEAL_PLAN_MATCHERS) ||
    (hasPlanWord && matchesAny(normalized, WEEK_MATCHERS)) ||
    (hasPlanWord && dayCount !== null);
  if (!isPlanRequest) return null;

  const named = ALL_SLOTS.filter((slot) => matchesAny(normalized, SLOT_MATCHERS[slot]));

  // A message that names its days gets exactly those days, whether it names them
  // outright or points at them from now; a message that only counts them keeps
  // the run forward from today. Anything the day parser cannot make sense of
  // leaves the default week in place, because a plan for the wrong span is still
  // a plan and a thrown error is a dead conversation.
  let namedDays: WeekPlanDay[] = [];
  try {
    namedDays = parseNamedDays(normalized);
  } catch {
    namedDays = [];
  }

  let relativeDays: WeekPlanDay[] = [];
  try {
    relativeDays = parseRelativeDays(normalized, today);
  } catch {
    relativeDays = [];
  }

  const chosenDays = new Set([...namedDays, ...relativeDays]);

  return {
    slots: named.length > 0 ? named : ALL_SLOTS,
    days: chosenDays.size > 0
      ? DAYS.filter((day) => chosenDays.has(day))
      : resolveDays(dayCount ?? 7, today),
    kcalPerDay: parseKcalTarget(normalized),
    personal: matchesAny(normalized, PERSONAL_MATCHERS),
  };
}

/**
 * The English wire default for the plan-mode question.
 *
 * Never shown to a user: the client replaces it with the localized string for
 * this card. It exists because `message_short` is a required, non-empty field
 * and a client that does not know this card type should still read something
 * sensible.
 */
const PLAN_MODE_PROMPT_FALLBACK = "Of course. One thing — how should I build it?";

/**
 * Ask how to build the plan instead of building one.
 *
 * A plan is the most expensive thing this chat produces and the two ways of
 * building it give genuinely different results, so the choice is the user's
 * rather than something inferred from their wording. Asked every time, and
 * deliberately not remembered: the same person wants meals written for them one
 * week and the base's best fit the next.
 */
export function buildPlanModeChoiceResponse(): HoloChatResponse {
  return {
    mode: "recipe_suggest",
    message_short: PLAN_MODE_PROMPT_FALLBACK,
    grounding: {
      used_from_inventory: [],
      expiring_soon_used: [],
      missing_items: [],
    },
    cards: [
      {
        type: "plan_mode_choice",
        modes: ["generated", "from_base"],
      },
    ],
    actions: [],
  };
}

/* ------------------------------------------------------------------------- *
 * Copy
 * ------------------------------------------------------------------------- */

/**
 * The sentence above the card, in three versions.
 *
 * Which one is used is decided after the plan exists, by counting where its
 * meals came from — so the promise the sentence makes is one the card below it
 * actually keeps.
 */
type WeekPlanCopy = {
  title: string;
  /** Every meal came from our recipe base. */
  fromBase: string;
  /** Every meal was written for this user. */
  generated: string;
  /** Some of each. */
  mixed: string;
  /**
   * They asked for a plan written for them and have used this month's. The
   * plan below is real and complete — this says why it is not the other kind,
   * and when the other kind comes back.
   */
  personalLimited: string;
  /**
   * The same, for the daily allowance rather than the monthly one. Only the
   * closing promise differs, and it has to: the daily cap is the one almost
   * everybody meets, and telling them to come back next month when it clears
   * overnight reads as a far worse product than the one they have.
   */
  personalLimitedToday: string;
  /** They asked for a plan written for them on a plan that does not include it. */
  personalLocked: string;
};

const WEEK_PLAN_COPY: Record<string, WeekPlanCopy> = {
  en: {
    title: "Meal plan",
    fromBase: "Your plan, built around what you already have.",
    generated: "Your plan, written for you.",
    mixed: "Your plan, part from our recipes, part written for you.",
    personalLimited:
      "Your plan, built around what you already have. Your personal plans refresh next month.",
    personalLimitedToday:
      "Your plan, built around what you already have. Your personal plans refresh tomorrow.",
    personalLocked:
      "Your plan, built around what you already have. Plans written for you personally come with Premium.",
  },
  ua: {
    title: "План харчування",
    fromBase: "Ваш план, складений із того, що вже є.",
    generated: "Ваш план, створений саме для вас.",
    mixed: "Ваш план, частково з наших рецептів, частково створений для вас.",
    personalLimited:
      "Ваш план, складений із того, що вже є. Персональні плани оновляться наступного місяця.",
    personalLimitedToday:
      "Ваш план, складений із того, що вже є. Персональні плани оновляться завтра.",
    personalLocked:
      "Ваш план, складений із того, що вже є. Плани, створені саме для вас, доступні в Premium.",
  },
  uk: {
    title: "План харчування",
    fromBase: "Ваш план, складений із того, що вже є.",
    generated: "Ваш план, створений саме для вас.",
    mixed: "Ваш план, частково з наших рецептів, частково створений для вас.",
    personalLimited:
      "Ваш план, складений із того, що вже є. Персональні плани оновляться наступного місяця.",
    personalLimitedToday:
      "Ваш план, складений із того, що вже є. Персональні плани оновляться завтра.",
    personalLocked:
      "Ваш план, складений із того, що вже є. Плани, створені саме для вас, доступні в Premium.",
  },
  ru: {
    title: "План питания",
    fromBase: "Ваш план, собранный из того, что уже есть.",
    generated: "Ваш план, составленный именно для вас.",
    mixed: "Ваш план, частично из наших рецептов, частично составленный для вас.",
    personalLimited:
      "Ваш план, собранный из того, что уже есть. Персональные планы обновятся в следующем месяце.",
    personalLimitedToday:
      "Ваш план, собранный из того, что уже есть. Персональные планы обновятся завтра.",
    personalLocked:
      "Ваш план, собранный из того, что уже есть. Планы, составленные именно для вас, доступны в Premium.",
  },
  pl: {
    title: "Plan posiłków",
    fromBase: "Twój plan, ułożony z tego, co już masz.",
    generated: "Twój plan, napisany specjalnie dla ciebie.",
    mixed: "Twój plan, częściowo z naszych przepisów, częściowo napisany dla ciebie.",
    personalLimited:
      "Twój plan, ułożony z tego, co już masz. Plany osobiste odnowią się w przyszłym miesiącu.",
    personalLimitedToday:
      "Twój plan, ułożony z tego, co już masz. Plany osobiste odnowią się jutro.",
    personalLocked:
      "Twój plan, ułożony z tego, co już masz. Plany pisane specjalnie dla ciebie są w Premium.",
  },
  de: {
    title: "Essensplan",
    fromBase: "Dein Plan, aufgebaut auf dem, was du schon hast.",
    generated: "Dein Plan, eigens für dich geschrieben.",
    mixed: "Dein Plan, teils aus unseren Rezepten, teils für dich geschrieben.",
    personalLimited:
      "Dein Plan, aufgebaut auf dem, was du schon hast. Deine persönlichen Pläne gibt es nächsten Monat wieder.",
    personalLimitedToday:
      "Dein Plan, aufgebaut auf dem, was du schon hast. Deine persönlichen Pläne gibt es morgen wieder.",
    personalLocked:
      "Dein Plan, aufgebaut auf dem, was du schon hast. Eigens für dich geschriebene Pläne gibt es mit Premium.",
  },
  ro: {
    title: "Plan de mese",
    fromBase: "Planul tău, construit din ce ai deja.",
    generated: "Planul tău, scris special pentru tine.",
    mixed: "Planul tău, parțial din rețetele noastre, parțial scris pentru tine.",
    personalLimited:
      "Planul tău, construit din ce ai deja. Planurile personale se reînnoiesc luna viitoare.",
    personalLimitedToday:
      "Planul tău, construit din ce ai deja. Planurile personale se reînnoiesc mâine.",
    personalLocked:
      "Planul tău, construit din ce ai deja. Planurile scrise special pentru tine vin cu Premium.",
  },
  it: {
    title: "Piano dei pasti",
    fromBase: "Il tuo piano, costruito su ciò che hai già.",
    generated: "Il tuo piano, scritto apposta per te.",
    mixed: "Il tuo piano, in parte dalle nostre ricette, in parte scritto per te.",
    personalLimited:
      "Il tuo piano, costruito su ciò che hai già. I piani personali si rinnovano il mese prossimo.",
    personalLimitedToday:
      "Il tuo piano, costruito su ciò che hai già. I piani personali si rinnovano domani.",
    personalLocked:
      "Il tuo piano, costruito su ciò che hai già. I piani scritti apposta per te arrivano con Premium.",
  },
  es: {
    title: "Plan de comidas",
    fromBase: "Tu plan, hecho con lo que ya tienes.",
    generated: "Tu plan, escrito especialmente para ti.",
    mixed: "Tu plan, en parte de nuestras recetas, en parte escrito para ti.",
    personalLimited:
      "Tu plan, hecho con lo que ya tienes. Tus planes personales se renuevan el mes que viene.",
    personalLimitedToday:
      "Tu plan, hecho con lo que ya tienes. Tus planes personales se renuevan mañana.",
    personalLocked:
      "Tu plan, hecho con lo que ya tienes. Los planes escritos especialmente para ti vienen con Premium.",
  },
  fr: {
    title: "Plan de repas",
    fromBase: "Ton plan, construit avec ce que tu as déjà.",
    generated: "Ton plan, écrit spécialement pour toi.",
    mixed: "Ton plan, en partie nos recettes, en partie écrit pour toi.",
    personalLimited:
      "Ton plan, construit avec ce que tu as déjà. Tes plans personnels reviennent le mois prochain.",
    personalLimitedToday:
      "Ton plan, construit avec ce que tu as déjà. Tes plans personnels reviennent demain.",
    personalLocked:
      "Ton plan, construit avec ce que tu as déjà. Les plans écrits spécialement pour toi arrivent avec Premium.",
  },
  nl: {
    title: "Maaltijdplan",
    fromBase: "Jouw plan, samengesteld uit wat je al hebt.",
    generated: "Jouw plan, speciaal voor jou geschreven.",
    mixed: "Jouw plan, deels uit onze recepten, deels voor jou geschreven.",
    personalLimited:
      "Jouw plan, samengesteld uit wat je al hebt. Je persoonlijke plannen vernieuwen volgende maand.",
    personalLimitedToday:
      "Jouw plan, samengesteld uit wat je al hebt. Je persoonlijke plannen vernieuwen morgen.",
    personalLocked:
      "Jouw plan, samengesteld uit wat je al hebt. Plannen die speciaal voor jou geschreven zijn, horen bij Premium.",
  },
  pt: {
    title: "Plano de refeições",
    fromBase: "O teu plano, feito com o que já tens.",
    generated: "O teu plano, escrito especialmente para ti.",
    mixed: "O teu plano, em parte das nossas receitas, em parte escrito para ti.",
    personalLimited:
      "O teu plano, feito com o que já tens. Os teus planos pessoais renovam-se no próximo mês.",
    personalLimitedToday:
      "O teu plano, feito com o que já tens. Os teus planos pessoais renovam-se amanhã.",
    personalLocked:
      "O teu plano, feito com o que já tens. Os planos escritos especialmente para ti vêm com o Premium.",
  },
  lt: {
    title: "Valgiaraštis",
    fromBase: "Tavo planas, sudarytas iš to, ką jau turi.",
    generated: "Tavo planas, parašytas specialiai tau.",
    mixed: "Tavo planas, iš dalies iš mūsų receptų, iš dalies parašytas tau.",
    personalLimited:
      "Tavo planas, sudarytas iš to, ką jau turi. Asmeniniai planai atsinaujins kitą mėnesį.",
    personalLimitedToday:
      "Tavo planas, sudarytas iš to, ką jau turi. Asmeniniai planai atsinaujins rytoj.",
    personalLocked:
      "Tavo planas, sudarytas iš to, ką jau turi. Specialiai tau parašyti planai yra Premium dalis.",
  },
  sv: {
    title: "Matsedel",
    fromBase: "Din plan, byggd på det du redan har.",
    generated: "Din plan, skriven särskilt för dig.",
    mixed: "Din plan, delvis från våra recept, delvis skriven för dig.",
    personalLimited:
      "Din plan, byggd på det du redan har. Dina personliga planer förnyas nästa månad.",
    personalLimitedToday:
      "Din plan, byggd på det du redan har. Dina personliga planer förnyas i morgon.",
    personalLocked:
      "Din plan, byggd på det du redan har. Planer som skrivs särskilt för dig ingår i Premium.",
  },
  da: {
    title: "Madplan",
    fromBase: "Din plan, bygget på det du allerede har.",
    generated: "Din plan, skrevet særligt til dig.",
    mixed: "Din plan, delvis fra vores opskrifter, delvis skrevet til dig.",
    personalLimited:
      "Din plan, bygget på det du allerede har. Dine personlige planer fornys næste måned.",
    personalLimitedToday:
      "Din plan, bygget på det du allerede har. Dine personlige planer fornys i morgen.",
    personalLocked:
      "Din plan, bygget på det du allerede har. Planer skrevet særligt til dig følger med Premium.",
  },
  fi: {
    title: "Ruokalista",
    fromBase: "Suunnitelmasi, koottu siitä mitä sinulla jo on.",
    generated: "Suunnitelmasi, kirjoitettu juuri sinulle.",
    mixed: "Suunnitelmasi, osin resepteistämme, osin sinulle kirjoitettu.",
    personalLimited:
      "Suunnitelmasi, koottu siitä mitä sinulla jo on. Henkilökohtaiset suunnitelmat uusiutuvat ensi kuussa.",
    personalLimitedToday:
      "Suunnitelmasi, koottu siitä mitä sinulla jo on. Henkilökohtaiset suunnitelmat uusiutuvat huomenna.",
    personalLocked:
      "Suunnitelmasi, koottu siitä mitä sinulla jo on. Juuri sinulle kirjoitetut suunnitelmat kuuluvat Premiumiin.",
  },
};

function weekPlanCopy(language: string): WeekPlanCopy {
  const base = String(language || "en").trim().toLowerCase().split(/[-_]/)[0];
  return WEEK_PLAN_COPY[base] || WEEK_PLAN_COPY.en;
}

/**
 * Test seam. The suite checks that every language has its own wording for a
 * plan that was downgraded, which needs the table itself rather than one
 * language at a time.
 */
export const WEEK_PLAN_COPY_FOR_TESTS: Readonly<Record<string, WeekPlanCopy>> =
  WEEK_PLAN_COPY;

/**
 * Why a personal plan was answered with a base one, when that happened.
 *
 * `limit` is a Premium user who has spent an allowance; `locked` is a plan that
 * does not include personal generation at all. They are different promises —
 * one comes back on its own, the other has to be bought — so they cannot share
 * a sentence.
 *
 * The two `limit` variants exist because the allowance has two windows and they
 * clear at different times. `limit` is the monthly quota, which is what the
 * unqualified name has always meant; `limit_daily` is the 1/day guard, the one
 * a Premium user actually meets, and it clears overnight. Naming the window here
 * rather than passing a period alongside keeps the caller unable to set a
 * downgrade without saying which window it was.
 */
export type PersonalDowngrade = "limit" | "limit_daily" | "locked" | null;

/**
 * The sentence that matches where these meals actually came from.
 *
 * A downgrade notice wins over the source count: someone who asked for a plan
 * written for them and got our recipes instead needs to be told why, and
 * "built around what you already have" alone would read as if we had ignored
 * them.
 */
function introFor(
  copy: WeekPlanCopy,
  meals: HoloWeekPlanMeal[],
  downgrade: PersonalDowngrade = null
): string {
  if (downgrade === "limit") return copy.personalLimited;
  if (downgrade === "limit_daily") return copy.personalLimitedToday;
  if (downgrade === "locked") return copy.personalLocked;

  const generated = meals.filter((meal) => meal.source === "generated").length;
  if (generated === 0) return copy.fromBase;
  if (generated === meals.length) return copy.generated;
  return copy.mixed;
}

/* ------------------------------------------------------------------------- *
 * Base recipes
 * ------------------------------------------------------------------------- */

const DIFFICULTY_BY_DB_VALUE: Record<string, HoloWeekPlanMeal["difficulty"]> = {
  easy: "beginner",
  medium: "intermediate",
  hard: "pro",
  beginner: "beginner",
  intermediate: "intermediate",
  pro: "pro",
};

function clamp(text: string, max: number): string {
  const trimmed = (text || "").trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed;
}

/**
 * Whether a recipe is safe and welcome for this user: nothing they are allergic
 * to and nothing they have said they dislike.
 *
 * The two are checked differently because they are different things. A dislike
 * is the name of a food, so comparing it to ingredient names is right. An
 * allergy is a class of food, and no recipe lists an ingredient called
 * "dairy" — comparing those as names matched nothing, so a dairy allergy let
 * every cheese in the base through while appearing to be enforced. `avoid`
 * still carries the allergy names as well, for the model's benefit; matching
 * them by name here is a harmless no-op.
 */
function isAcceptable(recipe: MatchedRecipe, avoid: string[], allergens: string[]): boolean {
  const names = recipe.ingredients.map((ing) => ing.name || "");
  if (allergens.length > 0 && firstAllergenConflict(names, allergens)) return false;
  if (avoid.length === 0) return true;
  return !names.some((name) => avoid.some((disliked) => ingredientMatches(name, disliked)));
}

/** A usable per-serving calorie figure, or null when the recipe has none. */
function recipeCalories(recipe: MatchedRecipe): number | null {
  const value = Number(recipe.calories);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Turn a matched base recipe into a plan meal.
 *
 * The matcher reports matched and missing ingredients by English name only, so
 * each one is resolved back to its row to recover the localized name and the
 * amount the recipe actually calls for — the same shape the recipe card uses.
 */
function mealFromBaseRecipe(
  recipe: MatchedRecipe,
  day: WeekPlanDay,
  slot: WeekPlanSlot
): HoloWeekPlanMeal {
  const rows = recipe.translated_ingredients || recipe.ingredients;
  const describe = (englishName: string): string => {
    const lower = englishName.toLowerCase();
    let index = recipe.ingredients.findIndex((i) => (i.name || "").toLowerCase() === lower);
    if (index < 0) {
      index = recipe.ingredients.findIndex((i) => {
        const n = (i.name || "").toLowerCase();
        return n !== "" && (n.includes(lower) || lower.includes(n));
      });
    }
    const row = index >= 0 ? rows[index] || recipe.ingredients[index] : null;
    return formatIngredientWithAmount(row?.name || englishName, row?.quantity, row?.unit);
  };

  const steps = (recipe.translated_steps || recipe.steps || [])
    .slice(0, 10)
    .map((step: any) =>
      clamp(typeof step === "string" ? step : step?.description || step?.text || "", 200)
    )
    .filter((step) => step.length > 0);

  const totalTime = recipe.total_time_minutes || 0;

  return {
    day,
    slot,
    source: "base",
    recipe_id: recipe.recipe_id,
    ...(recipe.image_url ? { image_url: recipe.image_url } : {}),
    title: clamp(recipe.translated_title || recipe.title || "", 80),
    time_min: Math.min(300, Math.max(1, totalTime || 30)),
    difficulty: DIFFICULTY_BY_DB_VALUE[(recipe.difficulty || "").toLowerCase()] || "intermediate",
    servings: Math.min(50, Math.max(1, recipe.servings || 2)),
    calories: recipeCalories(recipe),
    protein: recipe.protein ?? null,
    carbs: recipe.carbs ?? null,
    fats: recipe.fats ?? null,
    total_weight_g: recipe.total_weight_g ?? null,
    ingredients_have: recipe.matched_inventory.slice(0, 40).map(describe).filter(Boolean),
    ingredients_need_to_buy: recipe.missing_ingredients.slice(0, 40).map(describe).filter(Boolean),
    steps_short: steps,
  };
}

/* ------------------------------------------------------------------------- *
 * Generated recipes
 * ------------------------------------------------------------------------- */

const GENERATOR_SYSTEM_PROMPT = `You are HOLO, a friendly holographic assistant inside HOLO FRIDGE app.

You are writing recipes for a user's meal plan, one per entry in "needed".

HARD RULES:
1. Write exactly the number of recipes asked for in "needed", one object per meal, with the matching "slot".
2. Each recipe must suit its slot: breakfast is a breakfast, dinner is a dinner.
3. Prefer ingredients from fridge_snapshot.items. Anything not in there goes in ingredients_need_to_buy, never in ingredients_have.
4. NEVER use an ingredient listed in "avoid" — those are allergies and dislikes.
5. Do not repeat, and do not write a close variation of, any dish listed in "already_planned".
6. Write real, well-composed dishes with balanced flavour and proper technique. 3 to 5 clear steps each.
7. Every ingredient ends with its amount in parentheses: "Flour (250 g)", "Eggs (3)", "Olive oil (2 tbsp)". Omit it only for to-taste items such as salt.
7a. EXCEPTION — amounts are metric, whatever language you are writing in. Weight is g or kg, volume is ml or L, and a countable thing is a bare number. NEVER write oz, lb, fl oz or gallons. Spoon and cup measures (tbsp, tsp, cup) are the one exception and stay as they are.
8. Never write calories or macros, the app computes them. Add "ingredients_en": every ingredient that has an amount, its plain English name and its grams for all servings (ml as g).
9. When an entry in "needed" carries "kcal_per_serving", choose the ingredients and portions so one serving genuinely comes to about that figure.
10. When "cuisines" is given, draw on those cuisines, so plans built from several batches stay varied.
11. Reply ONLY in <LANG>. Do not mix languages.
11a. EXCEPTION — "slot" and "difficulty" are machine values the app translates itself and MUST stay exactly as written in English: slot is breakfast|lunch|dinner, difficulty is beginner|intermediate|pro.

RESPONSE SCHEMA:
{
  "recipes": [
    {
      "slot": "breakfast|lunch|dinner",
      "title": "...",
      "time_min": 20,
      "difficulty": "beginner|intermediate|pro",
      "servings": 2,
      "ingredients_have": ["Eggs (3)"],
      "ingredients_need_to_buy": ["Spinach (200 g)"],
      "ingredients_en": [{"name_en": "eggs", "grams": 150}, {"name_en": "spinach", "grams": 200}],
      "steps_short": ["...", "...", "..."]
    }
  ]
}

Return JSON only. No markdown, no explanations.`;
// Provider count; update after editing the prompt (scripts/measure-prompt-tokens.ts).
measuredPromptTokens(GENERATOR_SYSTEM_PROMPT, 598);

/**
 * Cuisine palettes handed to parallel batches.
 *
 * Batches cannot see each other's output, so without this they drift towards
 * the same handful of dishes. A distinct palette each keeps a generated week
 * varied without a second pass.
 */
const CUISINE_PALETTES = [
  ["Mediterranean", "Italian", "Greek"],
  ["Japanese", "Korean", "Thai"],
  ["Mexican", "Peruvian", "Spanish"],
  ["Indian", "Middle Eastern", "North African"],
  ["French", "German", "Nordic"],
  ["Vietnamese", "Chinese", "Filipino"],
];

interface GapToFill {
  day: WeekPlanDay;
  slot: WeekPlanSlot;
  /** Calories this meal should aim for, when the plan has a daily target. */
  kcal: number | null;
}

/** Turn one model-written recipe into a meal for a gap, or null if unusable. */
function mealFromGenerated(
  entry: any,
  gap: GapToFill,
  fallbackServings: number
): HoloWeekPlanMeal | null {
  const title = clamp(String(entry?.title || ""), 80);
  if (!title) return null;

  const steps = (Array.isArray(entry?.steps_short) ? entry.steps_short : [])
    .slice(0, 10)
    .map((step: unknown) => clamp(String(step ?? ""), 200))
    .filter((step: string) => step.length > 0);
  if (steps.length === 0) return null;

  // Rule 7a asks for metric and the model mostly obliges, but a single drifted
  // line ("Chicken (23 oz)") is enough to put an imperial amount in front of a
  // metric reader. Converting here rather than trusting the prompt is what makes
  // the reply metric every time. Normalizing before the clamp keeps the ceiling
  // honest: a converted amount is a few characters longer than the one it replaces.
  const toStrings = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [])
      .slice(0, 40)
      .map((item) => clamp(normalizeIngredientAmountUnits(String(item ?? "")), 120))
      .filter((item) => item.length > 0);

  const difficulty = String(entry?.difficulty || "").toLowerCase();

  return {
    day: gap.day,
    slot: gap.slot,
    source: "generated",
    title,
    time_min: Math.min(300, Math.max(1, Math.round(Number(entry?.time_min) || 30))),
    difficulty: difficulty === "beginner" || difficulty === "pro" ? difficulty : "intermediate",
    servings: Math.min(50, Math.max(1, Math.round(Number(entry?.servings) || fallbackServings))),
    // Set by generateBatch from ingredients_en; the model's own figures are never read.
    calories: null,
    protein: null,
    carbs: null,
    fats: null,
    // A written recipe has no weighed batch behind it, so this meal stays on the
    // per-serving figure rather than inventing a density.
    total_weight_g: null,
    ingredients_have: toStrings(entry?.ingredients_have),
    ingredients_need_to_buy: toStrings(entry?.ingredients_need_to_buy),
    steps_short: steps,
  };
}

interface GenerationContext {
  userId: string;
  language: string;
  languageName: string;
  fridgeSnapshot: FridgeSnapshot;
  avoid: string[];
  diet: string;
  servings: number;
  alreadyPlanned: string[];
}

/** Write one batch of meals. Returns an empty array rather than throwing. */
async function generateBatch(
  gaps: GapToFill[],
  context: GenerationContext,
  batchIndex: number
): Promise<HoloWeekPlanMeal[]> {
  if (gaps.length === 0) return [];

  const systemPrompt = GENERATOR_SYSTEM_PROMPT.replace(
    "<LANG>",
    `${context.languageName} (${context.language})`
  );

  const fridge = compactSnapshotForPrompt(context.fridgeSnapshot);
  const payload = {
    needed: gaps.map((gap) => ({
      slot: gap.slot,
      ...(gap.kcal ? { kcal_per_serving: gap.kcal } : {}),
    })),
    cuisines: CUISINE_PALETTES[batchIndex % CUISINE_PALETTES.length],
    fridge_snapshot: { items: fridge.items, ...(fridge.items_truncated ? { items_truncated: fridge.items_truncated } : {}) },
    avoid: context.avoid,
    diet: context.diet || null,
    servings: context.servings,
    already_planned: context.alreadyPlanned.slice(0, MAX_PLAN_MEALS),
    language: context.language,
    schema_hint: `Return exactly ${gaps.length} recipes as {"recipes":[...]} JSON only.`,
  };
  // Over budget, the fridge's long tail goes first (it is sorted by expiry), then the oldest planned dishes.
  const budget = promptTokenBudget(systemPrompt) - estimateTokens(systemPrompt);
  const totalItems = context.fridgeSnapshot?.items?.length ?? 0;
  let userContent = JSON.stringify(payload);
  while (estimateTokens(userContent) > budget && (payload.fridge_snapshot.items.length > 8 || payload.already_planned.length > 0)) {
    if (payload.fridge_snapshot.items.length > 8) {
      payload.fridge_snapshot = {
        items: payload.fridge_snapshot.items.slice(0, Math.max(8, Math.floor(payload.fridge_snapshot.items.length * 0.75))),
      };
      payload.fridge_snapshot.items_truncated = `+${totalItems - payload.fridge_snapshot.items.length} more items`;
    } else {
      payload.already_planned = payload.already_planned.slice(1);
    }
    userContent = JSON.stringify(payload);
  }

  const raw = await callResponsesAPI({
    systemPrompt,
    userContent,
    temperature: 0.4,
    maxOutputTokens: WEEK_PLAN_MAX_TOKENS,
    userId: context.userId,
    chatType: "main",
    intent: "RECIPE_WEEK_PLAN",
  });

  const parsed = safeJsonParse(raw);
  if (!parsed.ok) return [];

  const written = Array.isArray((parsed.value as any)?.recipes)
    ? ((parsed.value as any).recipes as any[])
    : [];
  if (written.length === 0) return [];

  // Hand each written recipe to a gap of its own slot, so the model's ordering
  // cannot move a breakfast onto a dinner.
  const remaining = new Map<WeekPlanSlot, GapToFill[]>();
  for (const gap of gaps) {
    const list = remaining.get(gap.slot) || [];
    list.push(gap);
    remaining.set(gap.slot, list);
  }

  const meals: HoloWeekPlanMeal[] = [];
  const nutrition: Promise<void>[] = [];
  for (const entry of written) {
    const slot = String(entry?.slot || "").toLowerCase() as WeekPlanSlot;
    const gap = remaining.get(slot)?.shift();
    if (!gap) continue;
    const meal = mealFromGenerated(entry, gap, context.servings);
    if (!meal) {
      remaining.get(slot)?.unshift(gap);
      continue;
    }
    meals.push(meal);
    nutrition.push(
      modelCardNutrition({ ...meal, ingredients_en: coerceIngredientsEn(entry?.ingredients_en) }, context.userId)
        .then((n) => {
          if (!n) return;
          meal.calories = n.kcal;
          meal.protein = n.protein_g;
          meal.carbs = n.carbs_g;
          meal.fats = n.fat_g;
        })
        .catch(() => undefined)
    );
  }
  await Promise.all(nutrition);

  return meals;
}

/**
 * Write the first GENERATION_BATCH_SIZE meals the base could not supply, in
 * one call: a plan request is one action, held to the per-call token limits.
 * The slots past it stay out of the plan; the user can ask for that day to be
 * written. A call that fails or comes back unusable contributes nothing — the
 * rest of the plan still stands.
 */
async function generateMeals(
  gaps: GapToFill[],
  context: GenerationContext
): Promise<HoloWeekPlanMeal[]> {
  if (gaps.length === 0) return [];

  const batch = gaps.slice(0, GENERATION_BATCH_SIZE);
  const results = await generateBatch(batch, context, Math.max(0, DAYS.indexOf(batch[0].day))).catch(
    () => [] as HoloWeekPlanMeal[]
  );

  // The model is told what is already planned and still repeats a dish now
  // and then. Keep the first and drop the rest: a plan one meal short reads
  // better than a plan that serves the same dinner twice.
  const seen = new Set(context.alreadyPlanned.map((title) => normalize(title)));
  const meals: HoloWeekPlanMeal[] = [];
  for (const meal of results) {
    const key = normalize(meal.title);
    if (seen.has(key)) continue;
    seen.add(key);
    meals.push(meal);
  }
  return meals;
}

/* ------------------------------------------------------------------------- *
 * Assembly
 * ------------------------------------------------------------------------- */

/** Distinct, non-empty, capped — the shape the grounding arrays want. */
function uniqueNames(values: string[][], max: number): string[] {
  const seen = new Set<string>();
  for (const list of values) {
    for (const value of list) {
      const name = (value || "").trim();
      if (name) seen.add(name);
      if (seen.size >= max) return [...seen];
    }
  }
  return [...seen];
}

/**
 * Pick the base recipe for a slot.
 *
 * Without a calorie target that is simply the best-matching unused recipe. With
 * one it is the unused recipe whose own calories sit closest to what this meal
 * has left of the day's budget — and recipes with no calorie data are not
 * eligible at all, because a plan cannot claim to hit a target using numbers we
 * do not have.
 */
function pickBaseRecipe(
  candidates: MatchedRecipe[],
  used: Set<string>,
  targetKcal: number | null
): MatchedRecipe | null {
  if (targetKcal === null) {
    return candidates.find((recipe) => !used.has(recipe.recipe_id)) || null;
  }

  let best: MatchedRecipe | null = null;
  let bestDistance = Infinity;
  for (const recipe of candidates) {
    if (used.has(recipe.recipe_id)) continue;
    const calories = recipeCalories(recipe);
    if (calories === null) continue;
    const distance = Math.abs(calories - targetKcal);
    if (distance < bestDistance) {
      best = recipe;
      bestDistance = distance;
    }
  }
  // A recipe wildly off target is worse than letting the model write one to fit.
  if (best && bestDistance > targetKcal * 0.45) return null;
  return best;
}

/**
 * Find one replacement for a single meal of an existing plan.
 *
 * Same rules the plan itself was built under — the slot, the calorie budget for
 * that slot, the diet and the allergies — minus everything the plan already
 * holds, so a swap never hands back a dish that is already on another day. The
 * base is tried first unless the plan was written personally, and the model
 * fills in when the base has nothing left that fits.
 *
 * Returns null when nothing suitable could be found, which the caller shows as
 * "no other option" rather than as a failure.
 */
export async function buildSwapMeal(params: {
  userId: string;
  language: string;
  languageName: string;
  day: WeekPlanDay;
  slot: WeekPlanSlot;
  /** Calories this one meal should aim for, when the plan had a target. */
  kcal?: number | null;
  /** The meal being replaced was written for this user, so replace it in kind. */
  personal?: boolean;
  /**
   * Whether the model may be called. False restricts the swap to the base and
   * returns null when the base has nothing left, which the card shows as "no
   * other option" rather than as a failure.
   */
  allowGeneration?: boolean;
  /** Titles already in the plan, which the replacement must not repeat. */
  excludeTitles?: string[];
  /** Base recipe ids already in the plan. */
  excludeRecipeIds?: string[];
  fridgeSnapshot: FridgeSnapshot;
  userProfile: {
    diet: string;
    allergies: string[];
    dislikes: string[];
    servings_default: number;
  };
  requestId?: string;
}): Promise<HoloWeekPlanMeal | null> {
  const { userId, language, slot, day, fridgeSnapshot, userProfile, requestId } = params;
  const kcal = params.kcal ?? null;
  const diet = libraryDietFilter(userProfile.diet);
  const allergens = profileAllergens(userProfile.allergies);
  const avoid = [...(userProfile.allergies || []), ...(userProfile.dislikes || [])]
    .map((name) => String(name || "").trim())
    .filter((name) => name.length > 0);
  const servings = Math.min(50, Math.max(1, userProfile.servings_default || 2));
  const excludeTitles = params.excludeTitles || [];
  const used = new Set(params.excludeRecipeIds || []);
  const allowGeneration = params.allowGeneration !== false;

  // Without generation the base is the only source, so try it even when the
  // meal being replaced was a written one.
  if (!params.personal || !allowGeneration) {
    try {
      const [slotPool, inventoryPool] = await Promise.all([
        getFallbackRecipesFromDB(fridgeSnapshot, language, {
          limit: 24,
          diet: diet || null,
          mealType: slot,
        }).catch(() => [] as MatchedRecipe[]),
        slot === "breakfast"
          ? Promise.resolve([] as MatchedRecipe[])
          : matchRecipesFromDB(fridgeSnapshot, language, {
              limit: 40,
              diet: diet || null,
            }).catch(() => [] as MatchedRecipe[]),
      ]);

      const excluded = new Set(excludeTitles.map((title) => normalize(title)));
      const candidates = [...slotPool, ...inventoryPool]
        .filter((recipe) => isAcceptable(recipe, avoid, allergens))
        .filter((recipe) => !excluded.has(normalize(recipe.translated_title || recipe.title || "")))
        .sort((a, b) => b.match_score - a.match_score);

      const pick = pickBaseRecipe(candidates, used, kcal);
      if (pick) return mealFromBaseRecipe(pick, day, slot);
    } catch (error: any) {
      // Fall through to generation rather than failing the swap.
      logger.warn(
        { requestId, userId, error: error?.message },
        "Swap base lookup failed - writing a replacement instead"
      );
    }
  }

  if (!allowGeneration) return null;

  const generated = await generateMeals([{ day, slot, kcal }], {
    userId,
    language,
    languageName: params.languageName,
    fridgeSnapshot,
    avoid,
    diet,
    servings,
    alreadyPlanned: excludeTitles,
  });

  return generated[0] || null;
}

/**
 * Build the plan answer, or null when we could not put a single meal together —
 * in which case the caller answers the message the ordinary way.
 */
export async function buildWeekPlanResponse(params: {
  userId: string;
  language: string;
  languageName: string;
  slots: WeekPlanSlot[];
  days: WeekPlanDay[];
  /** Calories per day the plan aims for, or null when the user named none. */
  kcalPerDay?: number | null;
  /** Skip the recipe base and write every meal for this user. */
  personal?: boolean;
  /**
   * Whether the model may be called at all.
   *
   * False builds a base-only plan: the slots the base cannot fill are simply
   * left out rather than written, so the answer costs nothing but database
   * reads. This is what free and standard plans get, and what a Premium user
   * gets once their generated meals for the month are spent. A plan short of a
   * few slots is a usable plan; an unbilled model call is not an option.
   */
  allowGeneration?: boolean;
  /** Why a personal request is being answered from the base, when it is. */
  personalDowngrade?: PersonalDowngrade;
  fridgeSnapshot: FridgeSnapshot;
  userProfile: {
    diet: string;
    allergies: string[];
    dislikes: string[];
    servings_default: number;
  };
  requestId?: string;
}): Promise<HoloChatResponse | null> {
  const { userId, language, fridgeSnapshot, userProfile, requestId } = params;
  const slots = params.slots.length > 0 ? params.slots : ALL_SLOTS;
  const days = params.days.length > 0 ? params.days : DAYS;
  const kcalPerDay = params.kcalPerDay ?? null;
  const allowGeneration = params.allowGeneration !== false;
  // A personal plan is a plan of written meals, so without generation there is
  // no such thing: fall back to the base rather than returning nothing.
  const personal = params.personal === true && allowGeneration;
  const diet = libraryDietFilter(userProfile.diet);
  const allergens = profileAllergens(userProfile.allergies);
  const avoid = [...(userProfile.allergies || []), ...(userProfile.dislikes || [])]
    .map((name) => String(name || "").trim())
    .filter((name) => name.length > 0);
  const servings = Math.min(50, Math.max(1, userProfile.servings_default || 2));

  // The share of the day each meal carries. Breakfast is lighter than dinner in
  // most people's day, so splitting a target evenly would produce a plan nobody
  // recognises as their own eating.
  const SLOT_SHARE: Record<WeekPlanSlot, number> = {
    breakfast: 0.25,
    lunch: 0.4,
    dinner: 0.35,
  };
  const shareTotal = slots.reduce((sum, slot) => sum + SLOT_SHARE[slot], 0) || 1;
  const kcalForSlot = (slot: WeekPlanSlot): number | null =>
    kcalPerDay === null ? null : Math.round((kcalPerDay * SLOT_SHARE[slot]) / shareTotal);

  const meals: HoloWeekPlanMeal[] = [];
  const gaps: GapToFill[] = [];

  // A personal plan has its first GENERATION_BATCH_SIZE meals written for the
  // user, the rest come from the base like any other plan.
  const written = new Set(
    personal
      ? days.flatMap((day) => slots.map((slot) => `${day}:${slot}`)).slice(0, GENERATION_BATCH_SIZE)
      : []
  );

  // One inventory-matched pool for the whole plan, plus a slot-appropriate
  // pool per meal. Fetched together: they are independent reads and the user
  // is waiting on all of them.
  const [inventoryPool, ...slotPools] = await Promise.all([
    matchRecipesFromDB(fridgeSnapshot, language, {
      limit: 40,
      diet: diet || null,
    }).catch(() => [] as MatchedRecipe[]),
    ...slots.map((slot) =>
      getFallbackRecipesFromDB(fridgeSnapshot, language, {
        limit: 16,
        diet: diet || null,
        mealType: slot,
      }).catch(() => [] as MatchedRecipe[])
    ),
  ]);

  const acceptableInventory = inventoryPool
    .filter((recipe) => isAcceptable(recipe, avoid, allergens))
    .sort((a, b) => b.match_score - a.match_score);

  const candidatesBySlot = new Map<WeekPlanSlot, MatchedRecipe[]>();
  slots.forEach((slot, index) => {
    const slotPool = (slotPools[index] || [])
      .filter((recipe) => isAcceptable(recipe, avoid, allergens))
      .sort((a, b) => b.match_score - a.match_score);
    // Breakfast keeps to its own pool: a well-matched beef stew is still a
    // poor breakfast. The other slots may borrow from the inventory-matched
    // pool, which is where the strongest fridge coverage lives.
    candidatesBySlot.set(
      slot,
      slot === "breakfast" ? slotPool : [...slotPool, ...acceptableInventory]
    );
  });

  const used = new Set<string>();
  for (const day of days) {
    for (const slot of slots) {
      const target = kcalForSlot(slot);
      if (written.has(`${day}:${slot}`)) {
        gaps.push({ day, slot, kcal: target });
        continue;
      }
      const pick = pickBaseRecipe(candidatesBySlot.get(slot) || [], used, target);
      if (pick) {
        used.add(pick.recipe_id);
        meals.push(mealFromBaseRecipe(pick, day, slot));
      } else {
        gaps.push({ day, slot, kcal: target });
      }
    }
  }

  if (gaps.length > 0 && allowGeneration) {
    try {
      const generated = await generateMeals(gaps.slice(0, MAX_PLAN_MEALS), {
        userId,
        language,
        languageName: params.languageName,
        fridgeSnapshot,
        avoid,
        diet,
        servings,
        alreadyPlanned: meals.map((meal) => meal.title),
      });
      meals.push(...generated);
    } catch (error: any) {
      // A shorter plan is a usable plan; whatever the base gave us stays.
      logger.warn(
        { requestId, userId, error: error?.message },
        "Meal plan generation failed - serving the base meals only"
      );
    }
  }

  if (meals.length === 0) return null;

  // Day-major order, so the card reads down the plan the way the planner does.
  const dayOrder = new Map(days.map((day, index) => [day, index]));
  const slotOrder = new Map(ALL_SLOTS.map((slot, index) => [slot, index]));
  meals.sort(
    (a, b) =>
      (dayOrder.get(a.day) ?? 0) - (dayOrder.get(b.day) ?? 0) ||
      (slotOrder.get(a.slot) ?? 0) - (slotOrder.get(b.slot) ?? 0)
  );

  const copy = weekPlanCopy(language);
  const trimmed = meals.slice(0, MAX_PLAN_MEALS);

  logger.info(
    {
      requestId,
      userId,
      meals: trimmed.length,
      days: days.length,
      slots: slots.length,
      kcalPerDay,
      personal,
      allowGeneration,
      personalDowngrade: params.personalDowngrade ?? null,
      base: trimmed.filter((meal) => meal.source === "base").length,
      generated: trimmed.filter((meal) => meal.source === "generated").length,
    },
    "Meal plan built"
  );

  return {
    mode: "recipe_suggest",
    message_short: introFor(copy, trimmed, params.personalDowngrade ?? null),
    grounding: {
      used_from_inventory: uniqueNames(trimmed.map((meal) => meal.ingredients_have), 40),
      expiring_soon_used: [],
      missing_items: uniqueNames(trimmed.map((meal) => meal.ingredients_need_to_buy), 40),
    },
    cards: [
      {
        type: "week_plan",
        title: copy.title,
        meals: trimmed,
      },
    ],
    actions: [],
  };
}
