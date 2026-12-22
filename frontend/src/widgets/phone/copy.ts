/**
 * Widget copy (S12). Self-contained tables for every app locale so the Android
 * widget task (which may run before i18n is initialised) and the app agree on
 * the words; the Swift extension carries the same tables in
 * `targets/widgets/Strings.swift`. Unknown locales fall back to EN. Holo voice:
 * one sentence, no exclamation marks. Keys mirror `pw.*` in the app locale files.
 */

import type { Freshness } from './types';

type Table = {
  fridge_empty: string;
  fridge_count: (n: number) => string;
  shopping_empty: string;
  shopping_left: (n: number) => string;
  kcal_set_target: string;
  kcal_left: (n: number) => string;
  kcal_eaten: (n: number) => string;
  kcal_locked: string;
  signed_out: string;
  updated_ago: (hours: number) => string;
  days: (d: number) => string;
  title_fridge: string;
  title_shopping: string;
  title_kcal: string;
};

/** East Slavic (uk/ru): 1, 21, 31… → one; 2–4, 22–24… → few; rest → many. */
function uaPlural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** Lithuanian: 1, 21, 31… → one; 2–9, 22–29… → few; 10–20, 30, 40… → many. */
function ltPlural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && (mod100 < 11 || mod100 > 19)) return one;
  if (mod10 >= 2 && (mod100 < 11 || mod100 > 19)) return few;
  return many;
}

/** Polish: only 1 → one; 2–4, 22–24… → few; rest (incl. 21) → many. */
function plPlural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (n === 1) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** Romanian: 1 → one; 0, 2–19, 101–119… → few; 20+ → many (takes "de"). */
function roPlural(n: number, one: string, few: string, many: string): string {
  const mod100 = n % 100;
  if (n === 1) return one;
  if (n === 0 || (mod100 >= 1 && mod100 <= 19)) return few;
  return many;
}

const EN: Table = {
  fridge_empty: 'Nothing expiring. Enjoy.',
  fridge_count: (n) => `${n} expiring soon`,
  shopping_empty: 'List is empty.',
  shopping_left: (n) => (n === 1 ? '1 item left' : `${n} items left`),
  kcal_set_target: 'Set a target',
  kcal_left: (n) => `${n} kcal left`,
  kcal_eaten: (n) => `${n} kcal eaten`,
  kcal_locked: 'Part of Standard',
  signed_out: 'Sign in to see your fridge.',
  updated_ago: (h) => `updated ${h} h ago`,
  days: (d) => (d < 0 ? 'expired' : d === 0 ? 'today' : d === 1 ? '1 day' : `${d} days`),
  title_fridge: 'Fridge',
  title_shopping: 'Shopping',
  title_kcal: 'Today',
};

const UA: Table = {
  fridge_empty: 'Нічого не псується. Смакуйте.',
  fridge_count: (n) => `${n} скоро зіпсується`,
  shopping_empty: 'Список порожній.',
  shopping_left: (n) => `${n} ${uaPlural(n, 'позиція', 'позиції', 'позицій')} залишилось`,
  kcal_set_target: 'Задайте ціль',
  kcal_left: (n) => `Залишилось ${n} ккал`,
  kcal_eaten: (n) => `З'їдено ${n} ккал`,
  kcal_locked: 'Частина плану Standard',
  signed_out: 'Увійдіть, щоб побачити холодильник.',
  updated_ago: (h) => `оновлено ${h} год тому`,
  days: (d) => (d < 0 ? 'прострочено' : d === 0 ? 'сьогодні' : d === 1 ? 'завтра' : `${d} ${uaPlural(d, 'день', 'дні', 'днів')}`),
  title_fridge: 'Холодильник',
  title_shopping: 'Покупки',
  title_kcal: 'Сьогодні',
};

const RU: Table = {
  fridge_empty: 'Ничего не портится. Наслаждайтесь.',
  fridge_count: (n) => `Скоро испортится: ${n}`,
  shopping_empty: 'Список пуст.',
  shopping_left: (n) => `Осталось ${n} ${uaPlural(n, 'позиция', 'позиции', 'позиций')}`,
  kcal_set_target: 'Задайте цель',
  kcal_left: (n) => `Осталось ${n} ккал`,
  kcal_eaten: (n) => `Съедено ${n} ккал`,
  kcal_locked: 'Часть плана Standard',
  signed_out: 'Войдите, чтобы увидеть холодильник.',
  updated_ago: (h) => `обновлено ${h} ч назад`,
  days: (d) => (d < 0 ? 'просрочено' : d === 0 ? 'сегодня' : d === 1 ? 'завтра' : `${d} ${uaPlural(d, 'день', 'дня', 'дней')}`),
  title_fridge: 'Холодильник',
  title_shopping: 'Покупки',
  title_kcal: 'Сегодня',
};

const LT: Table = {
  fridge_empty: 'Niekas negenda. Skanaus.',
  fridge_count: (n) => `${n} netrukus suges`,
  shopping_empty: 'Sąrašas tuščias.',
  shopping_left: (n) => `Liko ${n} ${ltPlural(n, 'prekė', 'prekės', 'prekių')}`,
  kcal_set_target: 'Nustatykite tikslą',
  kcal_left: (n) => `Liko ${n} kcal`,
  kcal_eaten: (n) => `Suvalgyta ${n} kcal`,
  kcal_locked: 'Dalis plano Standard',
  signed_out: 'Prisijunkite, kad matytumėte šaldytuvą.',
  updated_ago: (h) => `atnaujinta prieš ${h} val.`,
  days: (d) => (d < 0 ? 'pasibaigė' : d === 0 ? 'šiandien' : d === 1 ? 'rytoj' : `${d} ${ltPlural(d, 'diena', 'dienos', 'dienų')}`),
  title_fridge: 'Šaldytuvas',
  title_shopping: 'Pirkiniai',
  title_kcal: 'Šiandien',
};

const PL: Table = {
  fridge_empty: 'Nic się nie psuje. Smacznego.',
  fridge_count: (n) => `Wkrótce się zepsuje: ${n}`,
  shopping_empty: 'Lista jest pusta.',
  shopping_left: (n) => `${n} ${plPlural(n, 'pozycja', 'pozycje', 'pozycji')} do kupienia`,
  kcal_set_target: 'Ustaw cel',
  kcal_left: (n) => `Zostało ${n} kcal`,
  kcal_eaten: (n) => `Zjedzono ${n} kcal`,
  kcal_locked: 'Część planu Standard',
  signed_out: 'Zaloguj się, aby zobaczyć lodówkę.',
  updated_ago: (h) => `zaktualizowano ${h} godz. temu`,
  days: (d) => (d < 0 ? 'po terminie' : d === 0 ? 'dziś' : d === 1 ? 'jutro' : `${d} ${plPlural(d, 'dzień', 'dni', 'dni')}`),
  title_fridge: 'Lodówka',
  title_shopping: 'Zakupy',
  title_kcal: 'Dziś',
};

const DE: Table = {
  fridge_empty: 'Nichts läuft ab. Guten Appetit.',
  fridge_count: (n) => (n === 1 ? '1 läuft bald ab' : `${n} laufen bald ab`),
  shopping_empty: 'Liste ist leer.',
  shopping_left: (n) => `Noch ${n} Artikel`,
  kcal_set_target: 'Ziel festlegen',
  kcal_left: (n) => `Noch ${n} kcal`,
  kcal_eaten: (n) => `${n} kcal gegessen`,
  kcal_locked: 'Teil von Standard',
  signed_out: 'Melde dich an, um deinen Kühlschrank zu sehen.',
  updated_ago: (h) => `vor ${h} Std. aktualisiert`,
  days: (d) => (d < 0 ? 'abgelaufen' : d === 0 ? 'heute' : d === 1 ? 'morgen' : `${d} Tage`),
  title_fridge: 'Kühlschrank',
  title_shopping: 'Einkauf',
  title_kcal: 'Heute',
};

const FR: Table = {
  fridge_empty: 'Rien ne périme. Régale-toi.',
  fridge_count: (n) => (n === 1 ? '1 périme bientôt' : `${n} périment bientôt`),
  shopping_empty: 'La liste est vide.',
  shopping_left: (n) => (n === 1 ? '1 article restant' : `${n} articles restants`),
  kcal_set_target: 'Définir un objectif',
  kcal_left: (n) => `${n} kcal restantes`,
  kcal_eaten: (n) => `${n} kcal consommées`,
  kcal_locked: 'Inclus dans Standard',
  signed_out: 'Connecte-toi pour voir ton frigo.',
  updated_ago: (h) => `mis à jour il y a ${h} h`,
  days: (d) => (d < 0 ? 'périmé' : d === 0 ? "aujourd'hui" : d === 1 ? 'demain' : `${d} jours`),
  title_fridge: 'Frigo',
  title_shopping: 'Courses',
  title_kcal: "Aujourd'hui",
};

const ES: Table = {
  fridge_empty: 'Nada por caducar, disfruta.',
  fridge_count: (n) => `${n} por caducar`,
  shopping_empty: 'La lista está vacía.',
  shopping_left: (n) => (n === 1 ? 'Queda 1' : `Quedan ${n}`),
  kcal_set_target: 'Fija un objetivo',
  kcal_left: (n) => `Quedan ${n} kcal`,
  kcal_eaten: (n) => `${n} kcal comidas`,
  kcal_locked: 'Incluido en Estándar',
  signed_out: 'Inicia sesión para ver tu nevera.',
  updated_ago: (h) => `hace ${h} h`,
  days: (d) => (d < 0 ? 'caducado' : d === 0 ? 'hoy' : d === 1 ? 'mañana' : `${d} días`),
  title_fridge: 'Nevera',
  title_shopping: 'Compra',
  title_kcal: 'Hoy',
};

const IT: Table = {
  fridge_empty: 'Niente in scadenza. Buon appetito.',
  fridge_count: (n) => `${n} in scadenza`,
  shopping_empty: 'La lista è vuota.',
  shopping_left: (n) => (n === 1 ? 'Manca 1 articolo' : `Mancano ${n} articoli`),
  kcal_set_target: 'Imposta un obiettivo',
  kcal_left: (n) => `${n} kcal rimaste`,
  kcal_eaten: (n) => `${n} kcal mangiate`,
  kcal_locked: 'Incluso in Standard',
  signed_out: 'Accedi per vedere il tuo frigo.',
  updated_ago: (h) => `aggiornato ${h} h fa`,
  days: (d) => (d < 0 ? 'scaduto' : d === 0 ? 'oggi' : d === 1 ? 'domani' : `${d} giorni`),
  title_fridge: 'Frigo',
  title_shopping: 'Spesa',
  title_kcal: 'Oggi',
};

// European Portuguese, matching the app's pt.json ("frigorífico", "iniciar sessão").
const PT: Table = {
  fridge_empty: 'Nada a expirar. Bom apetite.',
  fridge_count: (n) => (n === 1 ? '1 a expirar em breve' : `${n} a expirar em breve`),
  shopping_empty: 'A lista está vazia.',
  shopping_left: (n) => (n === 1 ? 'Falta 1 item' : `Faltam ${n} itens`),
  kcal_set_target: 'Define um objetivo',
  kcal_left: (n) => `Restam ${n} kcal`,
  kcal_eaten: (n) => `${n} kcal consumidas`,
  kcal_locked: 'Incluído no Standard',
  signed_out: 'Inicia sessão para ver o teu frigorífico.',
  updated_ago: (h) => `atualizado há ${h} h`,
  days: (d) => (d < 0 ? 'expirado' : d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `${d} dias`),
  title_fridge: 'Frigorífico',
  title_shopping: 'Compras',
  title_kcal: 'Hoje',
};

const NL: Table = {
  fridge_empty: 'Niets verloopt. Eet smakelijk.',
  fridge_count: (n) => (n === 1 ? '1 verloopt binnenkort' : `${n} verlopen binnenkort`),
  shopping_empty: 'Lijst is leeg.',
  shopping_left: (n) => (n === 1 ? 'Nog 1 artikel' : `Nog ${n} artikelen`),
  kcal_set_target: 'Stel een doel in',
  kcal_left: (n) => `Nog ${n} kcal`,
  kcal_eaten: (n) => `${n} kcal gegeten`,
  kcal_locked: 'Onderdeel van Standard',
  signed_out: 'Log in om je koelkast te zien.',
  updated_ago: (h) => `${h} u geleden bijgewerkt`,
  days: (d) => (d < 0 ? 'verlopen' : d === 0 ? 'vandaag' : d === 1 ? 'morgen' : `${d} dagen`),
  title_fridge: 'Koelkast',
  title_shopping: 'Boodschappen',
  title_kcal: 'Vandaag',
};

const SV: Table = {
  fridge_empty: 'Inget går ut. Smaklig måltid.',
  fridge_count: (n) => `${n} går snart ut`,
  shopping_empty: 'Listan är tom.',
  shopping_left: (n) => (n === 1 ? '1 vara kvar' : `${n} varor kvar`),
  kcal_set_target: 'Sätt ett mål',
  kcal_left: (n) => `${n} kcal kvar`,
  kcal_eaten: (n) => `${n} kcal ätna`,
  kcal_locked: 'Ingår i Standard',
  signed_out: 'Logga in för att se ditt kylskåp.',
  updated_ago: (h) => `uppdaterad för ${h} h sedan`,
  days: (d) => (d < 0 ? 'utgången' : d === 0 ? 'i dag' : d === 1 ? 'i morgon' : `${d} dagar`),
  title_fridge: 'Kylskåp',
  title_shopping: 'Inköp',
  title_kcal: 'I dag',
};

const DA: Table = {
  fridge_empty: 'Intet udløber. Velbekomme.',
  fridge_count: (n) => `${n} udløber snart`,
  shopping_empty: 'Listen er tom.',
  shopping_left: (n) => (n === 1 ? '1 vare tilbage' : `${n} varer tilbage`),
  kcal_set_target: 'Sæt et mål',
  kcal_left: (n) => `${n} kcal tilbage`,
  kcal_eaten: (n) => `${n} kcal spist`,
  kcal_locked: 'Del af Standard',
  signed_out: 'Log ind for at se dit køleskab.',
  updated_ago: (h) => `opdateret for ${h} t siden`,
  days: (d) => (d < 0 ? 'udløbet' : d === 0 ? 'i dag' : d === 1 ? 'i morgen' : `${d} dage`),
  title_fridge: 'Køleskab',
  title_shopping: 'Indkøb',
  title_kcal: 'I dag',
};

const FI: Table = {
  fridge_empty: 'Mikään ei vanhene. Hyvää ruokahalua.',
  fridge_count: (n) => `${n} vanhenee pian`,
  shopping_empty: 'Lista on tyhjä.',
  shopping_left: (n) => (n === 1 ? '1 tuote jäljellä' : `${n} tuotetta jäljellä`),
  kcal_set_target: 'Aseta tavoite',
  kcal_left: (n) => `${n} kcal jäljellä`,
  kcal_eaten: (n) => `${n} kcal syöty`,
  kcal_locked: 'Sisältyy Standardiin',
  signed_out: 'Kirjaudu sisään nähdäksesi jääkaappisi.',
  updated_ago: (h) => `päivitetty ${h} h sitten`,
  days: (d) => (d < 0 ? 'vanhentunut' : d === 0 ? 'tänään' : d === 1 ? 'huomenna' : `${d} päivää`),
  title_fridge: 'Jääkaappi',
  title_shopping: 'Ostokset',
  title_kcal: 'Tänään',
};

const RO: Table = {
  fridge_empty: 'Nimic nu expiră. Poftă bună.',
  fridge_count: (n) => `${n} expiră curând`,
  shopping_empty: 'Lista este goală.',
  shopping_left: (n) => roPlural(n, 'Mai e 1 articol', `Mai sunt ${n} articole`, `Mai sunt ${n} de articole`),
  kcal_set_target: 'Setează un obiectiv',
  kcal_left: (n) => `${n} kcal rămase`,
  kcal_eaten: (n) => `${n} kcal consumate`,
  kcal_locked: 'Inclus în Standard',
  signed_out: 'Autentifică-te ca să-ți vezi frigiderul.',
  updated_ago: (h) => `actualizat acum ${h} h`,
  days: (d) => (d < 0 ? 'expirat' : d === 0 ? 'azi' : d === 1 ? 'mâine' : roPlural(d, '1 zi', `${d} zile`, `${d} de zile`)),
  title_fridge: 'Frigider',
  title_shopping: 'Cumpărături',
  title_kcal: 'Azi',
};

const TABLES: Record<string, Table> = {
  en: EN,
  ua: UA,
  uk: UA,
  ru: RU,
  lt: LT,
  pl: PL,
  de: DE,
  fr: FR,
  es: ES,
  it: IT,
  pt: PT,
  nl: NL,
  sv: SV,
  da: DA,
  fi: FI,
  ro: RO,
};

export function copyFor(locale: string): Table {
  const base = String(locale || 'en').toLowerCase().split(/[-_]/)[0];
  return TABLES[base] ?? EN;
}

/**
 * Strings added for the mockup widgets (13 Oct, `docs/widgets for phone`):
 * eyebrows, greeting, meal slots, chips, buttons. EN and UA are written here;
 * every other locale falls back to EN until translated (needs_translation).
 */
export type ExtraTable = {
  title_use_soon: string;
  of_products: (n: number) => string;
  title_meals: string;
  slot_breakfast: string;
  slot_lunch: string;
  slot_dinner: string;
  no_plan: string;
  plan_locked: string;
  title_shopping_list: string;
  left_to_buy: (n: number) => string;
  add: string;
  title_today: string;
  greeting_morning: string;
  greeting_afternoon: string;
  greeting_evening: string;
  kcal_of: (eaten: number, target: number) => string;
  of_target: (target: number) => string;
  macros: (p: number, c: number, f: number) => string;
  in_fridge: (n: number) => string;
  use_soon_chip: (n: number) => string;
  holo_first: (name: string) => string;
  photo_meal: string;
  meal: string;
  scan: string;
  say_it: string;
  list: string;
  title_week: string;
  used_in_time: string;
  week_empty: string;
  title_quick: string;
  more_this_week: (n: number) => string;
  kcal: string;
};

/** 1400 → "1 400" with a narrow no-break space, as the mockups write it. */
export function fmtNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US').replace(/,/g, '\u202F');
}

const EN_EXTRA: ExtraTable = {
  title_use_soon: 'Use soon',
  of_products: (n) => (n === 1 ? 'of 1 product' : `of ${n} products`),
  title_meals: "Today's meals",
  slot_breakfast: 'Breakfast',
  slot_lunch: 'Lunch',
  slot_dinner: 'Dinner',
  no_plan: 'No plan for today yet.',
  plan_locked: 'Part of Premium',
  title_shopping_list: 'Shopping list',
  left_to_buy: (n) => (n === 1 ? '1 left to buy' : `${n} left to buy`),
  add: 'Add',
  title_today: 'Today with Holo',
  greeting_morning: 'Good morning',
  greeting_afternoon: 'Good afternoon',
  greeting_evening: 'Good evening',
  kcal_of: (eaten, target) => `${fmtNumber(eaten)} of ${fmtNumber(target)}`,
  of_target: (target) => `of ${fmtNumber(target)}`,
  macros: (p, c, f) => `P ${p} · C ${c} · F ${f}`,
  in_fridge: (n) => `${n} in fridge`,
  use_soon_chip: (n) => `${n} use soon`,
  holo_first: (name) => `${name} first today.`,
  photo_meal: 'Photo meal',
  meal: 'Meal',
  scan: 'Scan',
  say_it: 'Say it',
  list: 'List',
  title_week: 'This week',
  used_in_time: 'used in time',
  week_empty: 'Nothing handled yet this week.',
  title_quick: 'Quick add',
  more_this_week: (n) => `+${n} more this week`,
  kcal: 'kcal',
};

const UA_EXTRA: ExtraTable = {
  title_use_soon: 'Використати скоро',
  of_products: (n) => `з ${n} ${uaPlural(n, 'продукту', 'продуктів', 'продуктів')}`,
  title_meals: 'Страви на сьогодні',
  slot_breakfast: 'Сніданок',
  slot_lunch: 'Обід',
  slot_dinner: 'Вечеря',
  no_plan: 'Плану на сьогодні ще немає.',
  plan_locked: 'Частина плану Premium',
  title_shopping_list: 'Список покупок',
  left_to_buy: (n) => `Залишилось купити ${n} ${uaPlural(n, 'позиція', 'позиції', 'позицій')}`,
  add: 'Додати',
  title_today: 'Сьогодні з Holo',
  greeting_morning: 'Доброго ранку',
  greeting_afternoon: 'Доброго дня',
  greeting_evening: 'Доброго вечора',
  kcal_of: (eaten, target) => `${fmtNumber(eaten)} з ${fmtNumber(target)}`,
  of_target: (target) => `з ${fmtNumber(target)}`,
  macros: (p, c, f) => `Б ${p} · В ${c} · Ж ${f}`,
  in_fridge: (n) => `${n} у холодильнику`,
  use_soon_chip: (n) => `${n} використати скоро`,
  holo_first: (name) => `Сьогодні спочатку ${name}.`,
  photo_meal: 'Фото страви',
  meal: 'Страва',
  scan: 'Сканувати',
  say_it: 'Сказати',
  list: 'Список',
  title_week: 'Цей тиждень',
  used_in_time: 'використано вчасно',
  week_empty: 'Цього тижня ще нічого не оброблено.',
  title_quick: 'Швидко додати',
  more_this_week: (n) => `+${n} ще цього тижня`,
  kcal: 'ккал',
};

const EXTRA_TABLES: Record<string, ExtraTable> = { en: EN_EXTRA, ua: UA_EXTRA, uk: UA_EXTRA };

export function extraFor(locale: string): ExtraTable {
  const base = String(locale || 'en').toLowerCase().split(/[-_]/)[0];
  return EXTRA_TABLES[base] ?? EN_EXTRA;
}

/** Morning until 12, afternoon until 18, evening after; the name is optional. */
export function greeting(locale: string, hour: number, firstName: string): string {
  const x = extraFor(locale);
  const base = hour < 12 ? x.greeting_morning : hour < 18 ? x.greeting_afternoon : x.greeting_evening;
  return firstName ? `${base}, ${firstName}` : base;
}

export function staleLine(freshness: Freshness, updatedAt: string, locale: string, now: Date = new Date()): string | null {
  if (freshness === 'fresh') return null;
  const hours = Math.max(1, Math.floor((now.getTime() - Date.parse(updatedAt)) / 3_600_000));
  return copyFor(locale).updated_ago(hours);
}
