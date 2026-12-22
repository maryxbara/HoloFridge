/**
 * Requested-ingredient invariant for Holo chat recipe answers.
 *
 * When the router extracted explicit ingredient entities, the recipe we send
 * back must actually contain them. This module holds the check itself; the
 * controller applies it once, at the last point before any premium answer is
 * returned, so every producing path (DB fast path, generateHoloResponse, the
 * repaired payload and the deterministic fallback) is covered by the same rule.
 *
 * Regression it exists for: "Порадь мені рецепт з тофу." was answered with
 * "Індійська курка в стилі тандурі". The matcher's focus filter could not run
 * because "тофу" yields no latin keyword, and the DB fast path returned an
 * inventory match with no further check — a silent protein swap.
 */

import { ingredientMatches, negatesIngredient, normalizeIngredient } from "./holoIngredientMatch.js";

/** One ingredient the user explicitly asked for. */
export interface RequestedIngredient {
  /** The user's own wording. Used in copy and in grounding.missing_items. */
  display: string;
  /** The English name, when the router supplied one. */
  english: string | null;
}

/**
 * The ingredients the router extracted, paired with their English names.
 *
 * focus_items and focus_items_en are parallel arrays by contract; a mismatched
 * length only costs us a spelling to match against, never a wrong pairing.
 */
export function collectRequestedIngredients(
  entities?: { focus_items?: string[]; focus_items_en?: string[] } | null
): RequestedIngredient[] {
  const display = (entities?.focus_items || [])
    .map((n) => String(n ?? "").trim())
    .filter((n) => n.length > 0);
  const english = (entities?.focus_items_en || []).map((n) => String(n ?? "").trim());

  const seen = new Set<string>();
  const requested: RequestedIngredient[] = [];
  display.forEach((name, index) => {
    const key = normalizeIngredient(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    const en = english[index] || null;
    requested.push({ display: name, english: en && en !== name ? en : null });
  });
  return requested;
}

/**
 * The requested set widened with the products the user hand-picked in the app
 * (the client's `focusIngredients`).
 *
 * Tapping a product is a stronger statement of intent than naming one in a
 * sentence, yet the router only ever sees the sentence — for "Sukurk receptą
 * naudodamas tik šiuos produktus: Sūris" it may extract nothing at all, which
 * used to leave the selection unenforced and let a recipe come back without the
 * cheese. Entries already extracted by the router win, since they carry the
 * English name too; the rest are added in the user's own wording.
 */
export function withSelectedProducts(
  requested: RequestedIngredient[],
  selected: string[]
): RequestedIngredient[] {
  const merged = [...requested];
  const seen = new Set(merged.map((item) => normalizeIngredient(item.display)));

  for (const raw of selected) {
    const name = String(raw ?? "").trim();
    const key = normalizeIngredient(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push({ display: name, english: null });
  }
  return merged;
}

/** The card the user reads as the answer, or null when the response has none. */
export function findFirstRecipeCard(data: unknown): Record<string, any> | null {
  const cards = (data as { cards?: unknown })?.cards;
  if (!Array.isArray(cards)) return null;
  for (const card of cards) {
    if (card && typeof card === "object" && (card as any).type === "recipe") {
      return card as Record<string, any>;
    }
  }
  return null;
}

/** Every spelling that counts as proof the card contains this ingredient. */
function spellingsOf(item: RequestedIngredient): string[] {
  return [item.display, item.english].filter((n): n is string => !!n && !!n.trim());
}

type Script = "cyrillic" | "latin";

function scriptOf(text: string): Script {
  return /[\u0400-\u04FF]/.test(text) ? "cyrillic" : "latin";
}

/**
 * The script the card is written in, from its ingredient lines.
 *
 * A localized card can still carry a few untranslated lines ("Olive Oil"), so
 * the majority decides rather than any single line.
 */
function cardScript(lines: string[]): Script {
  const cyrillic = lines.filter((line) => scriptOf(line) === "cyrillic").length;
  return cyrillic * 2 >= lines.length ? "cyrillic" : "latin";
}

/**
 * The products the card says it deliberately left out, because they are not
 * culinary ingredients (an energy drink, a cleaning product, a medicine).
 *
 * Declaring one is how the generator skips a hand-picked product honestly. An
 * undeclared absence stays a miss, so the guard still catches the silent
 * substitution it was written for.
 */
function omittedByCard(card: Record<string, any>): string[] {
  const omitted = card.ingredients_omitted;
  if (!Array.isArray(omitted)) return [];
  return omitted.map((line) => String(line ?? "")).filter((line) => line.trim().length > 0);
}

/**
 * Whether this requested ingredient is one the card declared it left out.
 *
 * The generator copies the user's own wording into `ingredients_omitted`, so a
 * normalized comparison carries most cases; the matcher covers the rest, where
 * an amount or an article came along with the name.
 */
function wasOmitted(item: RequestedIngredient, omitted: string[]): boolean {
  if (omitted.length === 0) return false;
  const keys = new Set(omitted.map((line) => normalizeIngredient(line)).filter(Boolean));
  return spellingsOf(item).some((spelling) => {
    const key = normalizeIngredient(spelling);
    if (key && keys.has(key)) return true;
    return omitted.some((line) => ingredientMatches(line, spelling));
  });
}

/**
 * Which of the requested ingredients the card does not contain.
 *
 * Hits are counted against the ingredient lines only, with the same normalized
 * matching the recipe matcher uses. The title is checked for the opposite:
 * a recipe advertising the absence of a requested ingredient ("No Tofu") counts
 * as missing it however its ingredient lines read.
 *
 * A spelling is only conclusive against a card written in the same script —
 * "tofu" can be neither confirmed nor denied against a fully Cyrillic card, and
 * calling that a miss would deny a recipe that does contain it. When no spelling
 * is conclusive the check stands down; the router supplies the user's own wording
 * precisely so that the localized card can be checked in its own script.
 *
 * Products the card declared in `ingredients_omitted` are not enforced: leaving
 * out an energy drink the user happened to select is the right answer, and the
 * declaration is what separates it from dropping the chicken they picked.
 */
export function missingRequestedIngredients(
  card: Record<string, any> | null,
  requested: RequestedIngredient[]
): RequestedIngredient[] {
  if (!card || requested.length === 0) return [];

  const omitted = omittedByCard(card);
  const enforced = requested.filter((item) => !wasOmitted(item, omitted));
  if (enforced.length === 0) return [];

  const lines: string[] = [
    ...(Array.isArray(card.ingredients_have) ? card.ingredients_have : []),
    ...(Array.isArray(card.ingredients_need_to_buy) ? card.ingredients_need_to_buy : []),
  ]
    .map((line) => String(line ?? ""))
    .filter((line) => line.trim().length > 0);
  const title = String(card.title ?? "");

  // A recipe card that lists no ingredients at all proves nothing.
  if (lines.length === 0) return [...enforced];

  const script = cardScript(lines);

  return enforced.filter((item) => {
    const spellings = spellingsOf(item);
    if (spellings.some((s) => negatesIngredient(title, s))) return true;
    const checkable = spellings.filter((s) => scriptOf(s) === script);
    if (checkable.length === 0) return false;
    return !lines.some((line) => checkable.some((s) => ingredientMatches(line, s)));
  });
}

/**
 * What to tell the generator on the one regeneration attempt: the user's wording
 * with the English name alongside it, so the model cannot miss which ingredient
 * is meant.
 */
export function requiredIngredientLabels(items: RequestedIngredient[]): string[] {
  return items.map((item) => (item.english ? `${item.display} (${item.english})` : item.display));
}

/**
 * Honest-miss copy, one entry per app language. `{items}` is the list of
 * ingredients we could not honour. It says plainly that the suggestion is not
 * what was asked for, so a substitute is never presented as a fulfilled request.
 */
const HONEST_MISS_COPY: Record<string, string> = {
  en: "I couldn't find a recipe with {items}. This suggestion does not contain it — it's an alternative, not what you asked for.",
  ua: "Не вдалося знайти рецепт із {items}. Ця пропозиція його не містить — це альтернатива, а не те, що ви просили.",
  uk: "Не вдалося знайти рецепт із {items}. Ця пропозиція його не містить — це альтернатива, а не те, що ви просили.",
  ru: "Не удалось найти рецепт с {items}. Это предложение его не содержит — это альтернатива, а не то, что вы просили.",
  lt: "Nepavyko rasti recepto su {items}. Šiame pasiūlyme jo nėra — tai alternatyva, o ne tai, ko prašėte.",
  pl: "Nie udało mi się znaleźć przepisu z {items}. Ta propozycja tego nie zawiera — to alternatywa, a nie to, o co prosiłeś.",
  de: "Ich habe kein Rezept mit {items} gefunden. Dieser Vorschlag enthält es nicht — es ist eine Alternative, nicht das Gewünschte.",
  ro: "Nu am găsit o rețetă cu {items}. Această sugestie nu conține acest ingredient — este o alternativă, nu ce ai cerut.",
  it: "Non ho trovato una ricetta con {items}. Questo suggerimento non lo contiene: è un'alternativa, non ciò che hai chiesto.",
  fr: "Je n'ai pas trouvé de recette avec {items}. Cette suggestion ne le contient pas : c'est une alternative, pas ce que vous avez demandé.",
  es: "No he encontrado una receta con {items}. Esta sugerencia no lo incluye: es una alternativa, no lo que pediste.",
  nl: "Ik kon geen recept met {items} vinden. Deze suggestie bevat het niet — het is een alternatief, niet wat je vroeg.",
  pt: "Não encontrei uma receita com {items}. Esta sugestão não o contém — é uma alternativa, não o que pediu.",
  da: "Jeg kunne ikke finde en opskrift med {items}. Dette forslag indeholder det ikke — det er et alternativ, ikke det du bad om.",
  sv: "Jag hittade inget recept med {items}. Det här förslaget innehåller det inte — det är ett alternativ, inte vad du bad om.",
  fi: "En löytänyt reseptiä, jossa on {items}. Tämä ehdotus ei sisällä sitä — se on vaihtoehto, ei se mitä pyysit.",
};

/** The honest-miss sentence for a language, naming the ingredients we missed. */
export function honestMissMessage(language: string, names: string[]): string {
  const base = String(language || "en").trim().toLowerCase().split(/[-_]/)[0] || "en";
  const template = HONEST_MISS_COPY[base] || HONEST_MISS_COPY.en;
  const message = template.replace("{items}", names.join(", "));
  return message.length > 280 ? `${message.slice(0, 277)}...` : message;
}

/**
 * Say we could not honour the request and record the ingredients we missed.
 *
 * The card is kept — an alternative is still useful — but the message no longer
 * claims it answers the question, and grounding.missing_items names exactly
 * what is absent so the client can surface it.
 */
export function markHonestMiss(
  data: any,
  missing: RequestedIngredient[],
  language: string
): void {
  if (!data || missing.length === 0) return;

  const names = missing.map((item) => item.display);
  data.message_short = honestMissMessage(language, names);

  if (!data.grounding || typeof data.grounding !== "object") {
    data.grounding = { used_from_inventory: [], expiring_soon_used: [], missing_items: [] };
  }
  const existing: string[] = Array.isArray(data.grounding.missing_items)
    ? data.grounding.missing_items.map((n: unknown) => String(n ?? ""))
    : [];
  const seen = new Set(existing.map((n) => normalizeIngredient(n)));
  for (const name of names) {
    const key = normalizeIngredient(name);
    if (key && !seen.has(key)) {
      seen.add(key);
      existing.push(name);
    }
  }
  data.grounding.missing_items = existing;
}
