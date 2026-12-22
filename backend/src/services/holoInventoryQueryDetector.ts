/**
 * Deterministic pre-router for inventory-state questions.
 *
 * "Which products already expired?" is a question ABOUT the fridge, not a
 * request to cook. The GPT intent router kept classifying those as
 * `recipe_suggest`, which sent the user a recipe instead of a list. The answer
 * is already available deterministically from the context snapshot, so these
 * questions never need a model call at all.
 *
 * This runs before any GPT call. A message qualifies when it matches an
 * expiry/inventory pattern in any supported app language AND carries no
 * cooking or eating intent — "what's expiring?" qualifies, "what can I cook
 * with what's expiring?" does not.
 *
 * Matching is substring-based but anchored to word starts, so a keyword acts as
 * a prefix (`recept` matches `receptų`) without matching mid-word (`meal` must
 * not fire on `oatmeal`, `dish` must not fire on `radish`).
 */

export type InventoryQueryKind = "expired" | "expiring" | "inventory";

export interface InventoryStateQuery {
  kind: InventoryQueryKind;
  /** Deterministic pipeline intent key to force for this question. */
  intentKey: string;
}

const INTENT_KEY_BY_KIND: Record<InventoryQueryKind, string> = {
  expired: "show_expired",
  expiring: "show_expiring",
  inventory: "show_inventory",
};

/**
 * Already expired. Checked before the expiring list, and deliberately uses the
 * completed forms only ("expired", not "expire") so that "what expires soon?"
 * is not swallowed here.
 */
const EXPIRED_KEYWORDS = [
  // English
  "expired", "spoiled", "spoilt", "rotten", "gone bad", "gone off", "past its date",
  // Ukrainian
  "прострочен", "протермінован", "зіпсован", "зіпсувалися",
  // Russian
  "просрочен", "испорчен", "испортил", "испортились",
  // Lithuanian
  "pasibaigė", "pasibaigusi", "sugedo", "supuvo",
  // Polish
  "przeterminowan", "zepsut", "zgnił",
  // German
  "abgelaufen", "verdorben", "schlecht geworden",
  // Romanian
  "expirat", "stricat", "alterat",
  // Italian
  "scaduto", "scaduti", "scadute", "andato a male", "guasto",
  // Spanish
  "caducado", "caducados", "vencido", "vencidos", "podrido",
  // French
  "périmé", "périmés", "avarié", "pourri",
  // Dutch
  "verlopen", "bedorven", "verrot",
  // Portuguese
  "expirado", "expirados", "estragado", "podre",
  // Danish
  "udløbet", "fordærvet", "rådden",
  // Swedish
  "utgånget", "utgången", "skämd", "rutten",
  // Finnish
  "vanhentunut", "pilaantunut", "mennyt pilalle",
];

/** Expiring soon — the window the context snapshot already computes. */
const EXPIRING_KEYWORDS = [
  // English
  "expiring", "expires", "expire", "about to expire", "nearly expired",
  "going bad", "going off", "use up soon", "best before",
  // Ukrainian
  "закінчується", "закінчуються", "спливає", "термін придатності", "скоро зіпсу",
  // Russian
  "истекает", "истекают", "заканчивается", "срок годности", "скоро испорт",
  // Lithuanian
  "greitai baigsis", "netrukus baigsis", "baigiasi", "greitai suges",
  // Polish
  "przetermin", "kończy się termin", "wkrótce się zepsu",
  // German
  "läuft bald ab", "laufen bald ab", "läuft ab", "verfällt", "haltbarkeitsdatum",
  // Romanian
  "expiră", "expira", "termenul de valabilitate",
  // Italian
  "scade", "scadono", "in scadenza", "sta per scadere",
  // Spanish
  "caduca", "caducan", "por caducar", "vence pronto", "fecha de caducidad",
  // French
  "expirent", "bientôt périmé", "date limite",
  // Dutch
  "vervalt", "vervallen", "bijna over datum", "houdbaarheidsdatum",
  // Portuguese
  "expirar", "expira", "vai vencer", "prazo de validade",
  // Danish
  "udløber", "holdbarhedsdato",
  // Swedish
  "går ut snart", "går snart ut", "bäst före",
  // Finnish
  "vanhenee", "vanhentuu", "menee pian pilalle", "parasta ennen",
];

/** "What's in my fridge" / "what do I have" style questions. */
const INVENTORY_KEYWORDS = [
  // English
  "what's in my fridge", "whats in my fridge", "what is in my fridge",
  "in my fridge", "in my freezer", "in my pantry",
  "what do i have", "what have i got", "what products do i have",
  "show my inventory", "my inventory", "list my products",
  // Ukrainian
  "що в мене є", "що у мене є", "що я маю", "мій холодильник",
  "у холодильнику", "в холодильнику", "покажи інвентар", "мої продукти",
  // Russian
  "что у меня есть", "что в холодильнике", "мой холодильник",
  "покажи инвентарь", "мои продукты",
  // Lithuanian
  "ką turiu", "ka turiu", "mano šaldytuve", "parodyk atsargas", "mano produktai",
  // Polish
  "co mam w", "w mojej lodówce", "pokaż inwentarz", "moje produkty",
  // German
  "was habe ich", "in meinem kühlschrank", "bestand anzeigen", "meine produkte",
  // Romanian
  "ce am în frigider", "ce am in frigider", "ce produse am", "produsele mele",
  // Italian
  "cosa ho", "nel mio frigo", "mostra inventario", "i miei prodotti",
  // Spanish
  "qué tengo", "que tengo", "en mi nevera", "en mi refrigerador",
  "mostrar inventario", "mis productos",
  // French
  "qu'est-ce que j'ai", "ce que j'ai", "dans mon frigo",
  "afficher l'inventaire", "mes produits",
  // Dutch
  "wat heb ik", "in mijn koelkast", "toon inventaris", "mijn producten",
  // Portuguese
  "o que tenho", "na minha geladeira", "no meu frigorífico",
  "mostrar inventário", "os meus produtos",
  // Danish
  "hvad har jeg", "i mit køleskab", "vis lager", "mine varer",
  // Swedish
  "vad har jag", "i mitt kylskåp", "visa lager", "mina varor",
  // Finnish
  "mitä minulla on", "jääkaapissani", "näytä varasto", "tuotteeni",
];

/**
 * Cooking or eating intent. Any hit disqualifies the message from the
 * deterministic pre-router: the user wants something made, not a list.
 */
const COOKING_KEYWORDS = [
  // English
  "cook", "make", "recipe", "prepare", "bake", "fry", "grill", "roast",
  "dinner", "lunch", "breakfast", "supper", "meal", "dish", "eat",
  // Ukrainian
  "приготув", "приготуй", "готув", "рецепт", "вечер", "обід", "сніданок", "з'їсти", "спекти",
  // Russian
  "приготов", "готов", "рецепт", "ужин", "обед", "завтрак", "съесть", "испечь",
  // Lithuanian
  "gaminti", "pagaminti", "recept", "vakarienė", "pietūs", "pusryči", "kepti",
  // Polish
  "gotow", "ugotow", "przepis", "kolacj", "obiad", "śniadani", "upiec", "usmaż",
  // German
  "koch", "zubereit", "rezept", "abendessen", "mittagessen", "frühstück", "backen", "braten",
  // Romanian
  "gătesc", "gatesc", "gătit", "rețet", "retet", "cină", "cina", "prânz", "pranz", "mic dejun", "coc",
  // Italian
  "cucin", "ricett", "cena", "pranzo", "colazione", "cuocere", "preparare",
  // Spanish
  "cocin", "receta", "cena", "almuerzo", "desayuno", "hornear", "preparar",
  // French
  "cuisin", "recette", "dîner", "diner", "déjeuner", "petit déjeuner", "cuire", "préparer",
  // Dutch
  "kook", "koken", "recept", "avondeten", "lunch", "ontbijt", "bakken", "bereiden",
  // Portuguese
  "cozinh", "receit", "jantar", "almoço", "café da manhã", "assar", "preparar",
  // Danish
  "kog", "lav", "tilbered", "opskrift", "aftensmad", "frokost", "morgenmad", "bage", "steg",
  // Swedish
  "koka", "laga", "tillred", "recept", "middag", "lunch", "frukost", "baka", "steka",
  // Finnish
  "keitä", "valmista", "resept", "illallinen", "lounas", "aamiainen", "paista", "leivo",
];

/**
 * Lowercase, fold accents and unify smart punctuation so a keyword list written
 * with diacritics still matches a user typing without them. Applied to both the
 * message and the keywords, so the folding stays symmetric.
 */
export function normalize(text: string): string {
  return String(text || "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u2010\u2011\u2012\u2013\u2014]/g, "-")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Keyword must start at a word boundary, but may continue into the word. */
export function buildMatchers(keywords: string[]): RegExp[] {
  return keywords.map((keyword) => {
    const escaped = normalize(keyword).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}`, "u");
  });
}

const EXPIRED_MATCHERS = buildMatchers(EXPIRED_KEYWORDS);
const EXPIRING_MATCHERS = buildMatchers(EXPIRING_KEYWORDS);
const INVENTORY_MATCHERS = buildMatchers(INVENTORY_KEYWORDS);
const COOKING_MATCHERS = buildMatchers(COOKING_KEYWORDS);

function matchesAny(normalized: string, matchers: RegExp[]): boolean {
  return matchers.some((matcher) => matcher.test(normalized));
}

/** Whether the message asks for something to be cooked, baked or eaten. */
export function hasCookingIntent(message: string): boolean {
  return matchesAny(normalize(message), COOKING_MATCHERS);
}

/**
 * Classify a message as an inventory-state question, or return null when it is
 * anything else (including any question that also carries cooking intent).
 */
export function detectInventoryStateQuery(message: string): InventoryStateQuery | null {
  const normalized = normalize(message);
  if (!normalized) return null;

  // Quick replies carry an explicit intent id already; never second-guess them.
  if (normalized.startsWith("__qr=")) return null;

  if (matchesAny(normalized, COOKING_MATCHERS)) return null;

  let kind: InventoryQueryKind | null = null;
  if (matchesAny(normalized, EXPIRED_MATCHERS)) kind = "expired";
  else if (matchesAny(normalized, EXPIRING_MATCHERS)) kind = "expiring";
  else if (matchesAny(normalized, INVENTORY_MATCHERS)) kind = "inventory";

  if (!kind) return null;
  return { kind, intentKey: INTENT_KEY_BY_KIND[kind] };
}
