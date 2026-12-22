/**
 * A typed suggested question, recognized.
 *
 * A tapped question carries its key; the same question typed ("What do I
 * usually buy?") arrived as free text and went to the model router, which
 * answered a question about the user's own data with a recipe. The questions
 * whose answer is data the model is never given (the list, the plan, usual
 * buys, today's calories) are recognized here, in every app language, and
 * answered the way a tap is. Fridge questions stay with the router: the model
 * reads the fridge, and typed ones were answered well.
 *
 * An entry is a phrase, or a list of phrases that must all appear. Phrases
 * match at word starts after the same folding the inventory pre-router uses,
 * so `kalori` matches `kalorii` and accents need not be typed.
 */

import { buildMatchers, hasCookingIntent, normalize } from "./holoInventoryQueryDetector.js";

type Entry = string | string[];

/** Longer than a question about one's own data; a request with details goes to the router. */
const MAX_LENGTH = 90;

const PHRASES: Record<string, Entry[]> = {
  "shopping.usual": [
    "usually buy", "always buy", "normally buy", "regularly buy", "buy most often", "my usual buys",
    "зазвичай купую", "завжди купую", "часто купую", "купую зазвичай",
    "обычно покупаю", "всегда покупаю", "часто покупаю", "покупаю обычно",
    "paprastai perku", "dažniausiai perku", "visada perku",
    "zwykle kupuj", "zazwyczaj kupuj", "zawsze kupuj", "najczęściej kupuj",
    "kaufe ich normalerweise", "normalerweise kaufe", "kaufe ich meistens", "kaufe ich immer",
    "cumpăr de obicei", "de obicei cumpăr", "cumpăr mereu",
    "compro di solito", "di solito compro", "compro sempre", "compro abitualmente",
    "suelo comprar", "compro normalmente", "normalmente compro", "siempre compro",
    "achète d'habitude", "d'habitude j'achète", "achète habituellement", "achète toujours",
    "koop ik meestal", "koop ik altijd", "meestal koop",
    "costumo comprar", "sempre compro",
    "plejer at købe", "plejer jeg at købe", "køber jeg normalt", "køber jeg altid",
    "brukar köpa", "brukar jag köpa", "köper jag oftast", "köper jag vanligtvis",
    "ostan yleensä", "yleensä ostan", "ostan aina",
  ],
  "shopping.sections": [
    "by store section", "by section", "by aisle", "by department", "into sections", "into aisles",
    "за відділами", "по відділах", "за розділами", "по розділах",
    "по отделам", "по разделам",
    "pagal parduotuvės skyrius", "pagal skyrius",
    "według działów", "po działach",
    "nach abteilung",
    "pe raioane", "pe raion",
    "per reparto", "per reparti", "per corsia",
    "por secciones", "por sección", "por pasillo",
    "par rayon", "par section",
    "per winkelafdeling", "per afdeling",
    "por secção", "por secções", "por seção", "por corredor",
    "efter afdeling",
    "efter avdelning",
    "osastojen mukaan", "osastoittain",
  ],
  "shopping.tonight": [
    "missing for tonight", "need for tonight", "missing for dinner tonight",
    "бракує на сьогодні", "бракує на вечерю", "бракує на сьогоднішню вечерю",
    "не хватает на сегодня", "не хватает на ужин",
    "trūksta šios dienos vakarienei", "trūksta vakarienei",
    "brakuje na dziś wieczór", "brakuje na kolację",
    "für heute abend fehlt", "fehlt für heute abend",
    "lipsește pentru diseară",
    "manca per stasera",
    "falta para esta noche", "falta para la cena",
    "manque pour ce soir",
    "ontbreekt voor vanavond", "mis ik voor vanavond",
    "falta para hoje à noite", "falta para o jantar",
    "mangler til i aften",
    "saknas till i kväll", "saknas till ikväll",
    "tämän illan ruokaan puuttuu", "puuttuu tämän illan",
  ],
  "shopping.missing": [
    "missing for this week", "missing for the week", "missing for my plan", "missing for the plan",
    "buy for the plan", "buy for my plan", "buy for my meal plan",
    "бракує для страв цього тижня", "бракує на цей тиждень", "бракує на тиждень", "бракує для плану", "купити для плану",
    "не хватает для блюд на этой неделе", "не хватает на эту неделю", "не хватает на неделю", "не хватает для плана", "купить для плана",
    "trūksta šios savaitės", "nupirkti planui",
    "brakuje do posiłków na ten tydzień", "brakuje na ten tydzień", "kupić do planu",
    "für die mahlzeiten dieser woche", "fehlt mir für diese woche", "für den plan einkaufen", "für den plan kaufen",
    "lipsește pentru mesele săptămânii", "cumpăr pentru plan",
    "manca per i pasti di questa settimana", "manca per questa settimana", "comprare per il piano",
    "falta para las comidas de esta semana", "falta para esta semana", "comprar para el plan",
    "manque pour les repas de la semaine", "manque pour la semaine", "acheter pour le plan",
    "mis ik voor de maaltijden van deze week", "ontbreekt voor deze week", "kopen voor het plan",
    "falta para as refeições desta semana", "falta para esta semana", "comprar para o plano",
    "mangler jeg til ugens", "købe til planen",
    "saknar jag till veckans", "köpa till planen",
    "puuttuu tämän viikon", "ostaa suunnitelmaa varten",
  ],
  "meal_plan.week": [
    ["what", "on my plan"], ["what", "on my meal plan"], ["what", "in my plan"], "show my plan", "show my meal plan",
    ["що", "моєму плані"], "мій план на цей тиждень", "покажи мій план",
    ["что", "у меня в плане"], ["что", "моем плане"], "мой план на эту неделю", "покажи мой план",
    ["kas", "mano plane"], "parodyk mano planą",
    ["co", "mam w planie"], ["co", "w moim planie"], "pokaż mój plan",
    ["was", "auf meinem plan"], ["was", "in meinem plan"], "zeig mir meinen plan",
    ["ce", "am în plan"], ["ce", "în planul meu"], "arată-mi planul",
    ["cosa", "nel mio piano"], "mostrami il mio piano",
    ["qué", "en mi plan"], "muéstrame mi plan",
    ["qu'", "à mon plan"], ["qu'", "dans mon plan"], "montre-moi mon plan",
    ["wat", "op mijn plan"], ["wat", "in mijn plan"], "toon mijn plan",
    ["o que", "no meu plano"], "mostra o meu plano",
    ["hvad", "på min plan"], "vis min plan",
    ["vad", "på min plan"], "visa min plan",
    ["mitä", "suunnitelmassani"], "näytä suunnitelmani",
  ],
  "dieting.left": [
    "calories left", "kcal left", "calories do i have left", "calories remaining", "calories are left",
    ["калор", "лишил"], ["калор", "залишил"], ["ккал", "лишил"], ["ккал", "залишил"],
    ["калори", "осталось"], ["ккал", "осталось"],
    ["kalorij", "liko"],
    ["kalori", "zostało"], ["kalori", "zostalo"],
    ["kalorien", "übrig"],
    ["calorii", "mai am"], ["calorii", "rămas"],
    ["calorie", "restano"], ["calorie", "rimaste"], ["calorie", "rimangono"],
    ["calorías", "quedan"],
    ["calories", "reste"],
    ["calorieën", "over"],
    ["calorias", "restam"], ["calorias", "sobram"],
    ["kalorier", "tilbage"],
    ["kalorier", "kvar"],
    ["kalor", "jäljellä"],
  ],
};

/**
 * Keys that read nothing a recipe request could also mean. The rest step aside
 * when the message asks for something cooked ("a recipe for the calories I have
 * left"); calories also when it carries amounts, which is a meal to log.
 */
const COOKING_SAFE = new Set(["shopping.usual", "shopping.sections", "shopping.tonight", "shopping.missing"]);

const MATCHERS: Array<{ key: string; entries: RegExp[][] }> = Object.entries(PHRASES).map(([key, entries]) => ({
  key,
  entries: entries.map((entry) => buildMatchers(Array.isArray(entry) ? entry : [entry])),
}));

/** The suggested-question key a typed message asks, or null. */
export function suggestionFromText(message: string): string | null {
  const text = normalize(message);
  if (!text || text.startsWith("__qr=") || text.length > MAX_LENGTH) return null;
  const cooking = hasCookingIntent(text);
  for (const { key, entries } of MATCHERS) {
    if (cooking && !COOKING_SAFE.has(key)) continue;
    if (key === "dieting.left" && /\d/.test(text)) continue;
    if (entries.some((parts) => parts.every((part) => part.test(text)))) return key;
  }
  return null;
}
