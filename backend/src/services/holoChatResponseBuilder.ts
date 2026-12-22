/**
 * Holo Chat Response Builder
 * 
 * Builds structured responses with text + cards + quick replies.
 * Uses localized templates from database.
 */

import { supabase } from '../config/supabase.js';
import { EXPIRING_SOON_DAYS } from '../config/constants.js';
import { logger } from '../utils/logger.js';
import type { HoloChatContext } from './holoChatContextService.js';
import type { Slots } from './holoChatIntentRouter.js';
import { searchRecipes, type RecipeCard } from './holoChatRecipeEngine.js';

/**
 * Response message types
 */
export type ResponseMessage =
  | { type: 'text'; text: string }
  | { type: 'card'; cardType: 'inventory' | 'expiring' | 'recipes' | 'shopping'; cardVersion: number; data: any }
  | { type: 'quickReplies'; items: Array<{ id: string; label: string }> };

/**
 * Complete chat response
 */
export interface HoloChatResponse {
  schemaVersion: number;
  messages: ResponseMessage[];
  uiEvents: Array<{ type: 'OPEN_RECIPE'; recipeId: string }>;
  serverStatePatch: {
    shoppingListUpdated?: boolean;
    inventoryUpdated?: boolean;
    counts?: {
      fridge: number;
      freezer: number;
      pantry: number;
      longTerm: number;
      total: number;
    };
  };
}

/**
 * Response template from database
 */
interface ResponseTemplate {
  id: string;
  intent_id: string;
  locale: string;
  variant: number;
  response_type: string;
  text_template: string;
  payload: any;
}

/**
 * Load response template from database
 */
function normalizeDbLocale(locale: string): string {
  return locale === 'ua' ? 'uk' : locale;
}

async function loadResponseTemplate(
  intentKey: string,
  locale: string,
  variant?: number
): Promise<ResponseTemplate | null> {
  const dbLocale = normalizeDbLocale(locale);

  // First, get the intent ID from intent_key
  const { data: intent } = await supabase
    .from('holo_chat_intents')
    .select('id')
    .eq('intent_key', intentKey)
    .single();

  if (!intent) {
    logger.warn({ intentKey }, 'Intent not found in database');
    return null;
  }

  // Build query — optionally filter by variant
  let query = supabase
    .from('holo_chat_responses')
    .select('id, intent_id, locale, variant, response_type, text_template, payload')
    .eq('intent_id', intent.id)
    .eq('locale', dbLocale)
    .eq('is_enabled', true);

  if (variant !== undefined) {
    query = query.eq('variant', variant);
  }

  const { data: response, error } = await query.limit(1).single();

  if (error || !response) {
    // Try fallback to English if locale not found
    if (dbLocale !== 'en') {
      let enQuery = supabase
        .from('holo_chat_responses')
        .select('id, intent_id, locale, variant, response_type, text_template, payload')
        .eq('intent_id', intent.id)
        .eq('locale', 'en')
        .eq('is_enabled', true);

      if (variant !== undefined) {
        enQuery = enQuery.eq('variant', variant);
      }

      const { data: enResponse } = await enQuery.limit(1).single();

      if (enResponse) {
        return enResponse;
      }
    }

    logger.warn({ intentKey, locale, variant }, 'No response template found');
    return null;
  }

  return response;
}

/**
 * Render template with slots
 * CRITICAL: ALWAYS replace ALL placeholders with real user data
 * This ensures per-user real amounts show in EVERY message
 */
function renderTemplate(template: string, slots: Slots, context: HoloChatContext): string {
  let rendered = template;

  // CRITICAL: Ensure context has real data before using it
  if (!context || !context.inventory || !context.inventory.counts) {
    logger.warn({ template: template.substring(0, 50) }, 'renderTemplate: context is missing inventory data - using zeros');
    context = {
      user: context?.user || { id: '', locale: 'en', unitSystem: 'metric' },
      inventory: {
        counts: { fridge: 0, freezer: 0, pantry: 0, longTerm: 0, total: 0 },
        expiringSoon: [],
        expired: [],
        itemsIndex: {},
      },
      shoppingList: { count: 0, items: [] },
    };
  }

  // PRIORITY: Replace ALL inventory count placeholders with REAL user data
  // Even if count is 0, we MUST replace the placeholder (not leave {count})
  const inventoryTotal = String(context.inventory.counts.total || 0);
  rendered = rendered.replace(/{inventoryTotal}/g, inventoryTotal);
  rendered = rendered.replace(/{count}/g, inventoryTotal); // {count} → actual count
  rendered = rendered.replace(/{inventory}/g, inventoryTotal); // {inventory} → actual count
  rendered = rendered.replace(/{inventoriesCount}/g, inventoryTotal); // Alternative variant
  
  // PRIORITY: Replace expiring count placeholders
  const expiringCount = String(context.inventory.expiringSoon?.length || 0);
  rendered = rendered.replace(/{expiringCount}/g, expiringCount);
  rendered = rendered.replace(/{expiring}/g, expiringCount); // {expiring} → actual count
  rendered = rendered.replace(/{expiringItems}/g, expiringCount); // Alternative variant
  
  // PRIORITY: Replace shopping count placeholders
  const shoppingCount = String(context.shoppingList?.count || 0);
  rendered = rendered.replace(/{shoppingCount}/g, shoppingCount);
  rendered = rendered.replace(/{shopping}/g, shoppingCount); // {shopping} → actual count
  rendered = rendered.replace(/{shoppingItems}/g, shoppingCount); // Alternative variant

  // PRIORITY: Replace location-specific counts
  rendered = rendered.replace(/{fridgeCount}/g, String(context.inventory.counts.fridge || 0));
  rendered = rendered.replace(/{fridge}/g, String(context.inventory.counts.fridge || 0)); // {fridge} → actual
  rendered = rendered.replace(/{freezerCount}/g, String(context.inventory.counts.freezer || 0));
  rendered = rendered.replace(/{freezer}/g, String(context.inventory.counts.freezer || 0)); // {freezer} → actual
  rendered = rendered.replace(/{pantryCount}/g, String(context.inventory.counts.pantry || 0));
  rendered = rendered.replace(/{pantry}/g, String(context.inventory.counts.pantry || 0)); // {pantry} → actual
  rendered = rendered.replace(/{longTermCount}/g, String(context.inventory.counts.longTerm || 0));
  rendered = rendered.replace(/{longTerm}/g, String(context.inventory.counts.longTerm || 0)); // {longTerm} → actual

  // Replace item names
  if (slots.itemName) {
    rendered = rendered.replace(/{itemName}/g, slots.itemName);
    rendered = rendered.replace(/{item}/g, slots.itemName); // Alternative {item}
  }

  if (slots.items && slots.items.length > 0) {
    const itemsText = slots.items.join(', ');
    rendered = rendered.replace(/{items}/g, itemsText);
  }

  // Replace section
  if (slots.section) {
    rendered = rendered.replace(/{section}/g, slots.section);
  }

  // Replace quantity and unit
  if (slots.quantity) {
    rendered = rendered.replace(/{quantity}/g, String(slots.quantity));
  }

  if (slots.unit) {
    rendered = rendered.replace(/{unit}/g, slots.unit);
  }

  // CRITICAL FIX: Remove any remaining placeholders that weren't replaced
  // This prevents template syntax from showing to users
  rendered = rendered.replace(/{[^}]+}/g, '').trim();
  
  // Clean up excessive whitespace
  rendered = rendered.replace(/\s+/g, ' ').trim();

  return rendered;
}

/**
 * Build inventory summary card
 * Displays counts for fridge, freezer, pantry, and long-term storage
 */
function buildInventorySummaryCard(context: HoloChatContext): ResponseMessage {
  return {
    type: 'card',
    cardType: 'inventory',
    cardVersion: 1,
    data: {
      counts: {
        fridge: context.inventory.counts.fridge,
        freezer: context.inventory.counts.freezer,
        pantry: context.inventory.counts.pantry,
        longTerm: context.inventory.counts.longTerm,
        total: context.inventory.counts.total,
      },
    },
  };
}

/**
 * Build expiring list card
 */
function buildExpiringListCard(context: HoloChatContext): ResponseMessage {
  return {
    type: 'card',
    cardType: 'expiring',
    cardVersion: 1,
    data: {
      items: context.inventory.expiringSoon.map(item => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        daysLeft: item.daysLeft,
        location: item.location,
      })),
    },
  };
}

/**
 * Build already-expired list card.
 *
 * Reuses the `expiring` card: the client renders a negative `daysLeft` as
 * "Expired N days ago" and titles an all-expired list "Expired", so expired
 * products get the same readable rows as expiring ones instead of a wall of text.
 */
function buildExpiredListCard(context: HoloChatContext): ResponseMessage {
  return {
    type: 'card',
    cardType: 'expiring',
    cardVersion: 1,
    data: {
      items: (context.inventory.expired || []).map(item => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        daysLeft: -item.daysOverdue,
        location: item.location,
      })),
    },
  };
}

/**
 * Text for the already-expired list.
 *
 * `show_expired` has no row in holo_chat_responses, and this answer must name
 * the actual items rather than give advice, so the copy lives here alongside
 * the other hardcoded localized labels.
 */
interface ListCopy {
  /** Called only when count > 0. */
  some: (count: number, items: string) => string;
  none: string;
}

type PluralForms = { one: string; few?: string; many?: string; other: string };

/**
 * Binds CLDR plural rules to one locale, so counted nouns take the right form
 * ("1 продукт", "2 продукти", "26 продуктів") instead of a parenthesized
 * catch-all ending like "26 продукт(ів)".
 */
function pluralPicker(locale: string): (count: number, forms: PluralForms) => string {
  const rules = new Intl.PluralRules(locale);
  return (count, forms) => forms[rules.select(count) as keyof PluralForms] ?? forms.other;
}

const ukPlural = pluralPicker('uk');
const ruPlural = pluralPicker('ru');
const plPlural = pluralPicker('pl');
const ltPlural = pluralPicker('lt');
const roPlural = pluralPicker('ro');

/**
 * Short day suffix appended to each named item, e.g. "Pork (18 d)".
 * Latin "d" reads as English inside an otherwise translated sentence.
 */
const DAY_SUFFIX: Record<string, string> = {
  en: 'd',
  uk: 'дн',
  ua: 'дн',
  ru: 'дн',
  lt: 'd',
  pl: 'dn',
  de: 'T',
  ro: 'z',
  it: 'g',
  fr: 'j',
  es: 'd',
};

const EXPIRED_LIST_COPY: Record<string, ListCopy> = {
  en: {
    some: (count, items) => count === 1
      ? `1 item has already expired: ${items}. Check it and throw it out if it has gone off.`
      : `${count} items have already expired: ${items}. Check them and throw out anything that has gone off.`,
    none: 'Nothing has expired. Everything in your fridge is still within date.',
  },
  uk: {
    some: (count, items) => `Прострочено ${count} ${ukPlural(count, {
      one: 'продукт',
      few: 'продукти',
      many: 'продуктів',
      other: 'продукту',
    })}: ${items}. ${count === 1
      ? 'Перевірте його і викиньте, якщо зіпсувався.'
      : 'Перевірте їх і викиньте те, що зіпсувалося.'}`,
    none: 'Немає прострочених продуктів. Усе у вашому холодильнику ще свіже.',
  },
  ua: {
    some: (count, items) => `Прострочено ${count} ${ukPlural(count, {
      one: 'продукт',
      few: 'продукти',
      many: 'продуктів',
      other: 'продукту',
    })}: ${items}. ${count === 1
      ? 'Перевірте його і викиньте, якщо зіпсувався.'
      : 'Перевірте їх і викиньте те, що зіпсувалося.'}`,
    none: 'Немає прострочених продуктів. Усе у вашому холодильнику ще свіже.',
  },
  ru: {
    some: (count, items) => `Просрочено ${count} ${ruPlural(count, {
      one: 'продукт',
      few: 'продукта',
      many: 'продуктов',
      other: 'продукта',
    })}: ${items}. ${count === 1
      ? 'Проверьте его и выбросьте, если испортился.'
      : 'Проверьте их и выбросьте то, что испортилось.'}`,
    none: 'Просроченных продуктов нет. Всё в вашем холодильнике ещё в порядке.',
  },
  lt: {
    some: (count, items) => `${count} ${ltPlural(count, {
      one: 'produktas',
      few: 'produktai',
      many: 'produkto',
      other: 'produktų',
    })} jau nebegalioja: ${items}. Patikrinkite ir išmeskite tai, kas sugedo.`,
    none: 'Pasibaigusio galiojimo produktų nėra. Viskas jūsų šaldytuve dar geras.',
  },
  pl: {
    some: (count, items) => `${count} ${plPlural(count, {
      one: 'produkt jest już przeterminowany',
      few: 'produkty są już przeterminowane',
      many: 'produktów jest już przeterminowanych',
      other: 'produktu jest już przeterminowane',
    })}: ${items}. Sprawdź je i wyrzuć to, co się zepsuło.`,
    none: 'Nie ma przeterminowanych produktów. Wszystko w twojej lodówce jest jeszcze dobre.',
  },
  de: {
    some: (count, items) => `${count} ${count === 1 ? 'Produkt ist' : 'Produkte sind'} bereits abgelaufen: ${items}. Prüfe sie und wirf weg, was verdorben ist.`,
    none: 'Nichts ist abgelaufen. Alles in deinem Kühlschrank ist noch haltbar.',
  },
  ro: {
    some: (count, items) => `${count} ${roPlural(count, {
      one: 'produs a expirat deja',
      few: 'produse au expirat deja',
      other: 'de produse au expirat deja',
    })}: ${items}. Verifică-le și aruncă ce s-a stricat.`,
    none: 'Nimic nu a expirat. Totul din frigiderul tău este încă bun.',
  },
  it: {
    some: (count, items) => `${count} ${count === 1 ? 'prodotto è già scaduto' : 'prodotti sono già scaduti'}: ${items}. Controllali e butta via ciò che è andato a male.`,
    none: 'Niente è scaduto. Tutto nel tuo frigo è ancora buono.',
  },
  fr: {
    some: (count, items) => `${count} ${count === 1 ? 'produit est déjà périmé' : 'produits sont déjà périmés'} : ${items}. Vérifie-les et jette ce qui est avarié.`,
    none: "Rien n'est périmé. Tout dans ton frigo est encore bon.",
  },
  es: {
    some: (count, items) => `${count} ${count === 1 ? 'producto ya ha caducado' : 'productos ya han caducado'}: ${items}. Revísalos y tira lo que se haya echado a perder.`,
    none: 'Nada ha caducado. Todo en tu nevera está todavía en fecha.',
  },
};

/**
 * Text for the expiring-soon list.
 *
 * The `show_expiring` DB template bakes the plural noun into the sentence
 * ("{count} items expiring soon"), so a single item reads "1 items expiring
 * soon", and rows only exist for 10 of the 15 supported locales. The copy lives
 * here so the count always agrees with the noun in every locale.
 */
const EXPIRING_LIST_COPY: Record<string, ListCopy> = {
  en: {
    some: (count, items) => count === 1
      ? `1 item is expiring soon: ${items}.`
      : `${count} items are expiring soon: ${items}.`,
    none: `Nothing is expiring in the next ${EXPIRING_SOON_DAYS} days. Your fridge is in good shape.`,
  },
  uk: {
    some: (count, items) => `${count} ${ukPlural(count, {
      one: 'продукт скоро закінчується',
      few: 'продукти скоро закінчуються',
      many: 'продуктів скоро закінчуються',
      other: 'продукту скоро закінчується',
    })}: ${items}.`,
    none: `Найближчими ${EXPIRING_SOON_DAYS} днями нічого не закінчується. Усе гаразд.`,
  },
  ua: {
    some: (count, items) => `${count} ${ukPlural(count, {
      one: 'продукт скоро закінчується',
      few: 'продукти скоро закінчуються',
      many: 'продуктів скоро закінчуються',
      other: 'продукту скоро закінчується',
    })}: ${items}.`,
    none: `Найближчими ${EXPIRING_SOON_DAYS} днями нічого не закінчується. Усе гаразд.`,
  },
  ru: {
    some: (count, items) => `${count} ${ruPlural(count, {
      one: 'продукт скоро истекает',
      few: 'продукта скоро истекают',
      many: 'продуктов скоро истекают',
      other: 'продукта скоро истекают',
    })}: ${items}.`,
    none: `В ближайшие ${EXPIRING_SOON_DAYS} дня ничего не истекает. Всё в порядке.`,
  },
  lt: {
    some: (count, items) => `${count} ${ltPlural(count, {
      one: 'produktas greitai baigiasi',
      few: 'produktai greitai baigiasi',
      many: 'produkto greitai baigiasi',
      other: 'produktų greitai baigiasi',
    })}: ${items}.`,
    none: `Per ateinančias ${EXPIRING_SOON_DAYS} dienas nieko nesibaigia. Viskas gerai.`,
  },
  pl: {
    some: (count, items) => `${count} ${plPlural(count, {
      one: 'produkt wkrótce się przeterminuje',
      few: 'produkty wkrótce się przeterminują',
      many: 'produktów wkrótce się przeterminuje',
      other: 'produktu wkrótce się przeterminuje',
    })}: ${items}.`,
    none: `W ciągu najbliższych ${EXPIRING_SOON_DAYS} dni nic się nie przeterminuje. Wszystko w porządku.`,
  },
  de: {
    some: (count, items) => `${count} ${count === 1 ? 'Produkt läuft' : 'Produkte laufen'} bald ab: ${items}.`,
    none: `In den nächsten ${EXPIRING_SOON_DAYS} Tagen läuft nichts ab. Alles in Ordnung.`,
  },
  ro: {
    some: (count, items) => `${count} ${roPlural(count, {
      one: 'produs expiră în curând',
      few: 'produse expiră în curând',
      other: 'de produse expiră în curând',
    })}: ${items}.`,
    none: `Nimic nu expiră în următoarele ${EXPIRING_SOON_DAYS} zile. Totul e în ordine.`,
  },
  it: {
    some: (count, items) => `${count} ${count === 1 ? 'prodotto è in scadenza' : 'prodotti sono in scadenza'}: ${items}.`,
    none: `Niente scade nei prossimi ${EXPIRING_SOON_DAYS} giorni. Tutto a posto.`,
  },
  fr: {
    some: (count, items) => `${count} ${count === 1 ? 'produit périme bientôt' : 'produits périment bientôt'} : ${items}.`,
    none: `Rien ne périme dans les ${EXPIRING_SOON_DAYS} prochains jours. Tout va bien.`,
  },
  es: {
    some: (count, items) => `${count} ${count === 1 ? 'producto caduca pronto' : 'productos caducan pronto'}: ${items}.`,
    none: `Nada caduca en los próximos ${EXPIRING_SOON_DAYS} días. Todo en orden.`,
  },
};

function pickListCopy(map: Record<string, ListCopy>, locale: string): ListCopy {
  return map[locale] || map[normalizeDbLocale(locale)] || map.en;
}

/**
 * How many products the sentence names before deferring to the card beside it.
 * A fridge with 26 expired items produced a wall of text above a card listing
 * the very same 26 rows.
 */
const MAX_NAMED_ITEMS = 5;

function joinItemNames(names: string[]): string {
  if (names.length <= MAX_NAMED_ITEMS) return names.join(', ');
  return `${names.slice(0, MAX_NAMED_ITEMS).join(', ')}…`;
}

function pickDaySuffix(locale: string): string {
  return DAY_SUFFIX[locale] || DAY_SUFFIX[normalizeDbLocale(locale)] || DAY_SUFFIX.en;
}

function buildExpiredListText(context: HoloChatContext, locale: string): string {
  const copy = pickListCopy(EXPIRED_LIST_COPY, locale);
  const expired = context.inventory.expired || [];

  if (expired.length === 0) {
    return copy.none;
  }

  const suffix = pickDaySuffix(locale);
  const names = joinItemNames(expired.map(item => `${item.name} (${item.daysOverdue} ${suffix})`));
  return copy.some(expired.length, names);
}

function buildExpiringListText(context: HoloChatContext, locale: string): string {
  const copy = pickListCopy(EXPIRING_LIST_COPY, locale);
  const expiring = context.inventory.expiringSoon || [];

  if (expiring.length === 0) {
    return copy.none;
  }

  const suffix = pickDaySuffix(locale);
  const names = joinItemNames(expiring.map(item => `${item.name} (${item.daysLeft} ${suffix})`));
  return copy.some(expiring.length, names);
}

/**
 * Build shopping list card
 */
function buildShoppingListCard(context: HoloChatContext): ResponseMessage {
  return {
    type: 'card',
    cardType: 'shopping',
    cardVersion: 1,
    data: {
      count: context.shoppingList.count,
      items: context.shoppingList.items.map(item => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        checked: item.checked,
      })),
    },
  };
}

/**
 * Build recipe cards message
 */
function buildRecipeCardsMessage(recipes: RecipeCard[], locale: string): ResponseMessage {
  return {
    type: 'card',
    cardType: 'recipes',
    cardVersion: 1,
    data: {
      recipes: recipes.map(recipe => ({
        id: recipe.id,
        title: recipe.title,
        description: recipe.description,
        imageUrl: recipe.imageUrl,
        prepTime: recipe.prepTime,
        cookTime: recipe.cookTime,
        totalTime: recipe.totalTime,
        servings: recipe.servings,
        calories: recipe.calories,
        matchedIngredients: recipe.matchedIngredients,
        missingIngredients: recipe.missingIngredients,
        usesExpiringItems: recipe.usesExpiringItems,
        matchScore: recipe.matchScore,
        dietType: recipe.dietType,
        tags: recipe.tags,
        // Action button for adding missing ingredients
        actions: recipe.missingIngredients.length > 0
          ? [
              {
                id: `RECIPE_ADD_MISSING_TO_SHOPPING_LIST`,
                label: getAddMissingLabel(locale, recipe.missingIngredients.length),
                recipeId: recipe.id,
              },
            ]
          : [],
      })),
    },
  };
}

/**
 * Get localized label for "Add missing ingredients" button
 */
function getAddMissingLabel(locale: string, count: number): string {
  const labels: Record<string, string> = {
    en: `Add ${count} missing`,
    uk: `Додати ${count} відсутніх`,
    ru: `Добавить ${count} недостающих`,
    lt: `Pridėti ${count} trūkstamų`,
    pl: `Dodaj ${count} brakujących`,
    ro: `Adaugă ${count} lipsă`,
    de: `${count} fehlende hinzufügen`,
    es: `Añadir ${count} faltantes`,
    it: `Aggiungi ${count} mancanti`,
    fr: `Ajouter ${count} manquants`,
  };
  return labels[locale] || labels.en;
}

/**
 * Build quick replies for intent
 * Uses database intent keys: show_expiring, show_inventory, show_shopping, suggest_from_inventory
 */
function buildQuickReplies(intentKey: string, locale: string, context: HoloChatContext): Array<{ id: string; label: string }> {
  const quickReplies: Array<{ id: string; label: string }> = [];

  // Localized labels for all 10 languages
  // CRITICAL: No translation keys here - all labels are FINAL translated text
  const allLabels: Record<string, Record<string, string>> = {
    suggest_expiring_recipes: {
      en: 'Recipes with these',
      uk: 'Рецепти з цими',
      ua: 'Рецепти з цими',
      ru: 'Рецепты с этими',
      lt: 'Receptai su šiais',
      pl: 'Przepisy z tymi',
      de: 'Rezepte damit',
      ro: 'Rețete cu acestea',
      it: 'Ricette con questi',
      fr: 'Recettes avec ceux-ci',
      es: 'Recetas con éstas',
    },
    show_inventory: {
      en: 'Show inventory',
      uk: 'Показати інвентар',
      ua: 'Показати інвентар',
      ru: 'Показать инвентарь',
      lt: 'Rodyti atsargas',
      pl: 'Pokaż inwentarz',
      de: 'Bestand anzeigen',
      ro: 'Afișează inventar',
      it: 'Mostra inventario',
      fr: 'Afficher l\'inventaire',
      es: 'Mostrar inventario',
    },
    show_shopping: {
      en: 'Show shopping list',
      uk: 'Показати список покупок',
      ua: 'Показати список покупок',
      ru: 'Показать список покупок',
      lt: 'Rodyti pirkinių sąrašą',
      pl: 'Pokaż listę zakupów',
      de: 'Einkaufsliste anzeigen',
      ro: 'Afișează lista de cumpărături',
      it: 'Mostra lista della spesa',
      fr: 'Afficher la liste des achats',
      es: 'Mostrar lista de compras',
    },
  };

  // CRITICAL: Only show quick replies if user has data
  // Example: don't suggest expiring recipes if there are none
  if (context.inventory.expiringSoon && context.inventory.expiringSoon.length > 0) {
    const labels = allLabels.suggest_expiring_recipes;
    const label = labels[locale] || labels.en;
    logger.debug({ 
      locale, 
      label,
      hasTranslation: !!labels[locale],
      expiringCount: context.inventory.expiringSoon.length
    }, 'Quick reply: suggest_expiring_recipes');
    quickReplies.push({
      id: 'suggest_expiring_recipes',
      label: label, // Always use localized label, never translation key
    });
  }

  if (context.inventory.counts.total > 0) {
    const labels = allLabels.show_inventory;
    const label = labels[locale] || labels.en;
    logger.debug({ 
      locale, 
      label,
      hasTranslation: !!labels[locale],
      inventoryTotal: context.inventory.counts.total
    }, 'Quick reply: show_inventory');
    quickReplies.push({
      id: 'show_inventory',
      label: label, // Always use localized label, never translation key
    });
  }

  if (context.shoppingList.count > 0) {
    const labels = allLabels.show_shopping;
    const label = labels[locale] || labels.en;
    logger.debug({ 
      locale, 
      label,
      hasTranslation: !!labels[locale],
      shoppingCount: context.shoppingList.count
    }, 'Quick reply: show_shopping');
    quickReplies.push({
      id: 'show_shopping',
      label: label, // Always use localized label, never translation key
    });
  }

  logger.debug({ 
    locale, 
    quickRepliesCount: quickReplies.length,
    quickReplies: quickReplies.map(qr => ({ id: qr.id, label: qr.label }))
  }, 'buildQuickReplies completed');

  return quickReplies;
}

/**
 * Build response for intent
 */
export async function buildResponse(
  intentKey: string,
  locale: string,
  context: HoloChatContext,
  slots: Slots,
  actionResult?: { inventoryUpdated?: boolean; shoppingListUpdated?: boolean }
): Promise<HoloChatResponse> {
  const messages: ResponseMessage[] = [];

  // CRITICAL: Log context to verify real user data is present
  logger.debug({
    intentKey,
    locale,
    inventoryTotal: context.inventory.counts.total,
    fridgeCount: context.inventory.counts.fridge,
    freezerCount: context.inventory.counts.freezer,
    pantryCount: context.inventory.counts.pantry,
    longTermCount: context.inventory.counts.longTerm,
    expiringCount: context.inventory.expiringSoon?.length || 0,
    expiredCount: context.inventory.expired?.length || 0,
    shoppingCount: context.shoppingList.count,
    userLocale: context.user.locale,
  }, 'buildResponse starting with context data');

  // Both expiry lists render from hardcoded localized copy rather than a DB
  // template: they must name the actual items, and renderTemplate's generic
  // {count} rule resolves to the whole inventory total ("39 items expiring
  // soon" for a single expiring item).
  const isExpiredList = intentKey === 'show_expired' || intentKey === 'EXPIRED_LIST';
  const isExpiringList = intentKey === 'show_expiring' || intentKey === 'EXPIRING_SOON_LIST';
  const template = isExpiredList || isExpiringList
    ? null
    : await loadResponseTemplate(intentKey, locale);

  // Build text message
  if (isExpiredList) {
    messages.push({ type: 'text', text: buildExpiredListText(context, locale) });
  } else if (isExpiringList) {
    messages.push({ type: 'text', text: buildExpiringListText(context, locale) });
  } else if (template) {
    const text = renderTemplate(template.text_template, slots, context);

    logger.debug({
      intentKey,
      templateLength: template.text_template.length,
      renderedLength: text.length,
      templatePreview: template.text_template.substring(0, 100),
      renderedPreview: text.substring(0, 100),
    }, 'Template rendered');
    messages.push({ type: 'text', text });
  } else {
    // Context-aware fallback text
    const fallbackTexts: Record<string, (context: HoloChatContext) => string> = {
      en: (ctx) => {
        if (ctx.inventory.counts.total > 0) {
          return `I can help you manage your ${ctx.inventory.counts.total} items! What would you like to do?`;
        }
        if (ctx.shoppingList.count > 0) {
          return `I see you have ${ctx.shoppingList.count} items on your shopping list. How can I help?`;
        }
        return "I'm here to help! Try asking about recipes, inventory, or shopping lists.";
      },
      uk: (ctx) => {
        if (ctx.inventory.counts.total > 0) {
          return `Я можу допомогти вам керувати вашими ${ctx.inventory.counts.total} продуктами! Що ви хочете зробити?`;
        }
        if (ctx.shoppingList.count > 0) {
          return `Я бачу, що у вас є ${ctx.shoppingList.count} продуктів у списку покупок. Як я можу допомогти?`;
        }
        return 'Я тут, щоб допомогти! Спробуйте запитати про рецепти, інвентар або списки покупок.';
      },
      ru: (ctx) => {
        if (ctx.inventory.counts.total > 0) {
          return `Я могу помочь вам управлять вашими ${ctx.inventory.counts.total} продуктами! Что вы хотите сделать?`;
        }
        if (ctx.shoppingList.count > 0) {
          return `Я вижу, что у вас есть ${ctx.shoppingList.count} продуктов в списке покупок. Как я могу помочь?`;
        }
        return 'Я здесь, чтобы помочь! Попробуйте спросить о рецептах, инвентаре или списках покупок.';
      },
    };
    
    const fallbackLocale = normalizeDbLocale(locale);
    const fallbackFn = fallbackTexts[fallbackLocale] || fallbackTexts[locale] || fallbackTexts.en;
    const fallbackText = fallbackFn(context);
    
    logger.warn({ intentKey, locale }, 'No template found, using context-aware fallback');
    messages.push({
      type: 'text',
      text: fallbackText,
    });
  }

  // Build cards based on intent (using DB intent keys)
  switch (intentKey) {
    case 'show_inventory':
    case 'INVENTORY_SUMMARY':
    case 'INVENTORY_SECTION_LIST':
      messages.push(buildInventorySummaryCard(context));
      break;

    case 'show_expiring':
    case 'EXPIRING_SOON_LIST':
      messages.push(buildExpiringListCard(context));
      break;

    // Only when something has expired — the "nothing has expired" text stands on
    // its own, and an empty card would render the expiring-soon all-clear copy.
    case 'show_expired':
    case 'EXPIRED_LIST':
      if ((context.inventory.expired?.length || 0) > 0) {
        messages.push(buildExpiredListCard(context));
      }
      break;

    case 'show_shopping':
    case 'SHOPPING_LIST_SUMMARY':
      messages.push(buildShoppingListCard(context));
      break;

    case 'suggest_from_inventory':
    case 'suggest_expiring_recipes':
    case 'search_by_ingredients':
    case 'search_by_name':
    case 'RECIPE_SUGGEST_FROM_INVENTORY':
    case 'RECIPE_SEARCH_BY_INGREDIENTS':
    case 'RECIPE_SEARCH':
      // Recipe cards are built asynchronously below
      break;
  }

  // Build recipe cards for recipe intents (using DB intent keys)
  const recipeIntents = [
    'suggest_from_inventory',
    'suggest_expiring_recipes',
    'search_by_ingredients',
    'search_by_name',
    'RECIPE_SUGGEST_FROM_INVENTORY',
    'RECIPE_SEARCH_BY_INGREDIENTS',
    'RECIPE_SEARCH',
  ];
  if (recipeIntents.includes(intentKey)) {
    try {
      const recipes = await searchRecipes({
        context,
        slots,
        locale,
        limit: 5,
      });

      if (recipes.length > 0) {
        messages.push(buildRecipeCardsMessage(recipes, locale));
      } else {
        // Context-aware no recipes message
        const noRecipesTexts: Record<string, (context: HoloChatContext) => string> = {
          en: (ctx) => {
            if (ctx.inventory.counts.total === 0) {
              return "I couldn't find recipes because your inventory is empty. Add some items first!";
            }
            return `I couldn't find recipes matching your ${ctx.inventory.counts.total} items. Try adding more ingredients or ask for general recipe suggestions!`;
          },
          uk: (ctx) => {
            if (ctx.inventory.counts.total === 0) {
              return 'Не вдалося знайти рецепти, оскільки ваш інвентар порожній. Спочатку додайте продукти!';
            }
            return `Не вдалося знайти рецепти з вашими ${ctx.inventory.counts.total} продуктами. Спробуйте додати більше інгредієнтів або запитайте про загальні пропозиції рецептів!`;
          },
          ru: (ctx) => {
            if (ctx.inventory.counts.total === 0) {
              return 'Не удалось найти рецепты, так как ваш инвентарь пуст. Сначала добавьте продукты!';
            }
            return `Не удалось найти рецепты с вашими ${ctx.inventory.counts.total} продуктами. Попробуйте добавить больше ингредиентов или спросите об общих предложениях рецептов!`;
          },
        };
        
        const noRecipesFn = noRecipesTexts[normalizeDbLocale(locale)] || noRecipesTexts[locale] || noRecipesTexts.en;
        messages.push({
          type: 'text',
          text: noRecipesFn(context),
        });
      }
    } catch (recipeError: any) {
      logger.error({ error: recipeError?.message }, 'Error building recipe cards');
    }
  }

  // Build quick replies
  const quickReplies = buildQuickReplies(intentKey, locale, context);
  if (quickReplies.length > 0) {
    messages.push({ type: 'quickReplies', items: quickReplies });
  }

  // Build server state patch
  const serverStatePatch: HoloChatResponse['serverStatePatch'] = {
    inventoryUpdated: actionResult?.inventoryUpdated || false,
    shoppingListUpdated: actionResult?.shoppingListUpdated || false,
    counts: {
      fridge: context.inventory.counts.fridge,
      freezer: context.inventory.counts.freezer,
      pantry: context.inventory.counts.pantry,
      longTerm: context.inventory.counts.longTerm,
      total: context.inventory.counts.total,
    },
  };

  return {
    schemaVersion: 1,
    messages,
    uiEvents: [],
    serverStatePatch,
  };
}
