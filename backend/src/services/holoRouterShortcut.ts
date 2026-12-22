/**
 * The router call skipped for the plainest requests.
 *
 * "What can I cook?", "що приготувати на вечерю?" and their like are the most
 * frequent messages in the main chat, and the model router reads every one of
 * them the same way. Those are recognised here by the whole message — never by
 * a word inside a longer one — and get the result the model would have
 * returned. Anything that names an ingredient, a dish, a diet, a time or a
 * person is not matched and still goes to the model.
 *
 * Only a fresh chat is shortcut: inside a conversation the same words can be
 * a reply to what Holo just asked, and telling that apart is the router's job.
 */

import type { HoloIntentLabel, RouterResult } from "../types/holoIntent.js";

type MealType = "breakfast" | "lunch" | "dinner";

const MEAL_WORDS: Record<string, MealType> = {
  breakfast: "breakfast",
  lunch: "lunch",
  dinner: "dinner",
  supper: "dinner",
  // uk
  "сніданок": "breakfast",
  "сніданку": "breakfast",
  "обід": "lunch",
  "обіду": "lunch",
  "вечерю": "dinner",
  "вечері": "dinner",
  // ru
  "завтрак": "breakfast",
  "обед": "lunch",
  "ужин": "dinner",
  // lt
  "pusryčiams": "breakfast",
  "pietums": "lunch",
  "vakarienei": "dinner",
  // pl
  "śniadanie": "breakfast",
  "obiad": "lunch",
  "kolację": "dinner",
  // de
  "frühstück": "breakfast",
  "mittagessen": "lunch",
  "abendessen": "dinner",
};

const MEAL = `(${Object.keys(MEAL_WORDS).join("|")})`;

const GENERIC: RegExp[] = [
  // en
  /^what (can|could|should|shall) i (cook|make)( (today|tonight|now))?$/,
  /^what (to|should i) cook( (today|tonight))?$/,
  /^(suggest|give me|recommend|show me) (a |some )?(recipe|recipes|dish|meal|(recipe |meal )?ideas?)( for me)?$/,
  /^(any )?recipe ideas$/,
  // uk
  /^що (мені )?(можна |я можу )?приготувати( сьогодні)?$/,
  /^(запропонуй|порадь|дай) (мені )?(рецепт|рецепти|страву|ідею)$/,
  // ru
  /^что (мне )?(можно )?приготовить( сегодня)?$/,
  /^(предложи|посоветуй|дай) (мне )?(рецепт|рецепты|блюдо|идею)$/,
  // lt
  /^ką (aš )?(galiu |galėčiau )?(pagaminti|gaminti)( šiandien)?$/,
  /^(pasiūlyk|duok) (man )?(receptą|receptų|patiekalą|idėją)$/,
  // pl
  /^co (mogę |mam )?ugotować( (dzisiaj|dziś))?$/,
  /^(zaproponuj|daj|poleć) (mi )?(przepis|przepisy|danie|pomysł)$/,
  // de
  /^was (kann|soll) ich (heute )?kochen$/,
  /^(schlag mir|gib mir) (ein |ein paar )?(rezept|rezepte|gericht|idee) vor$/,
  /^gib mir (ein |ein paar )?(rezept|rezepte|gericht|idee)$/,
];

const BY_MEAL: RegExp[] = [
  // en
  new RegExp(`^what (can|could|should|shall) i (cook|make|eat) for ${MEAL}( (today|tonight))?$`),
  new RegExp(`^what to cook for ${MEAL}( (today|tonight))?$`),
  new RegExp(`^(suggest|give me|recommend) (a |some )?(recipe|recipes|idea|ideas) for ${MEAL}$`),
  new RegExp(`^(recipe|recipes|ideas) for ${MEAL}$`),
  new RegExp(`^${MEAL} ideas$`),
  /^what'?s for (dinner|supper|lunch|breakfast)( (today|tonight))?$/,
  // uk
  new RegExp(`^що (мені )?(можна |я можу )?приготувати (на|для) ${MEAL}( сьогодні)?$`),
  new RegExp(`^(запропонуй|порадь|дай) (мені )?(рецепт|рецепти|страву|ідею) (на|для) ${MEAL}$`),
  // ru
  new RegExp(`^что (мне )?(можно )?приготовить на ${MEAL}( сегодня)?$`),
  new RegExp(`^(предложи|посоветуй|дай) (мне )?(рецепт|рецепты|блюдо|идею) на ${MEAL}$`),
  // lt
  new RegExp(`^ką (aš )?(galiu |galėčiau )?(pagaminti|gaminti) ${MEAL}( šiandien)?$`),
  new RegExp(`^(pasiūlyk|duok) (man )?(receptą|receptų|patiekalą|idėją) ${MEAL}$`),
  // pl
  new RegExp(`^co (mogę |mam )?ugotować na ${MEAL}( (dzisiaj|dziś))?$`),
  new RegExp(`^(zaproponuj|daj|poleć) (mi )?(przepis|przepisy|danie|pomysł) na ${MEAL}$`),
  // de
  new RegExp(`^was (kann|soll) ich (heute )?zum ${MEAL} (kochen|machen)$`),
];

const USE_EXPIRING: RegExp[] = [
  /^what (can|could|should) i (cook|make) (with|from) (what'?s|what is|the (food|items|products) that'?s?) (expiring|about to expire|going bad)( soon)?$/,
  /^(recipe|recipes|ideas) (with|for|using) (what'?s|items|food|products) (expiring|about to expire)( soon)?$/,
  /^що приготувати з того,? що (скоро )?(псується|зіпсується|закінчується)$/,
  /^что приготовить из того,? что (скоро )?(портится|испортится)$/,
];

const LEADING = /^(hey |hi )?holo /;
const TRAILING = / (please|pls|будь ласка|пожалуйста|prašau|proszę|bitte)$/;

function normalize(message: string): string {
  return message
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u2018\u2019`]/g, "'")
    .replace(/[?!.;:…"«»()]+/g, " ")
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(LEADING, "")
    .replace(TRAILING, "")
    .trim();
}

function recipeResult(intent: HoloIntentLabel, mealType?: MealType): RouterResult {
  return {
    intent_label: intent,
    mode: "recipe_suggest",
    confidence: 0.9,
    constraints: { only_inventory: false, ...(mealType ? { meal_type: mealType } : {}) },
    entities: { focus_items: [], focus_items_en: [] },
    follow_up: false,
  };
}

/**
 * The router result for a message whose meaning is fixed by its words alone,
 * or null when the model router has to read it.
 */
export function shortcutRoute(message: string, hasThread: boolean): RouterResult | null {
  if (hasThread) return null;
  const text = normalize(message ?? "");
  if (!text || text.length > 80) return null;

  if (GENERIC.some((re) => re.test(text))) return recipeResult("RECIPE_FROM_INVENTORY");

  for (const re of BY_MEAL) {
    const match = re.exec(text);
    if (!match) continue;
    const word = match.slice(1).find((group) => group !== undefined && MEAL_WORDS[group]);
    if (word) return recipeResult("RECIPE_BY_MEAL_TYPE", MEAL_WORDS[word]);
  }

  if (USE_EXPIRING.some((re) => re.test(text))) return recipeResult("RECIPE_USE_EXPIRING_SOON");

  return null;
}
