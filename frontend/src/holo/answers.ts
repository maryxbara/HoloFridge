/**
 * Holo's answers to the data questions (backend holoSuggestionAnswers.ts),
 * written in the app language.
 *
 * The server sends what it found (`holo_answer`: the list lines, the missing
 * items, today's calories) and an English sentence as fallback. The sentence
 * the user reads is composed here from the locale files, so it is in their
 * language and a restored conversation reads exactly as it did live.
 *
 * Sections follow the shopping list screen: its order, its labels.
 */
import { ESSENTIALS_CATEGORY, INVENTORY_CATEGORIES, SHOPPING_LIST_CATEGORIES } from '@/config/constants';
import { formatAmountString } from '@/utils/amountSystem';
import { getShoppingCategoryFromIngredient } from '@/utils/shoppingCategory';
import { translateProductName } from '@/utils/productNameTranslation';
import { intlLocale } from '@/i18n/intlLocale';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface HoloAnswerItem {
  name: string;
  quantity: number | null;
  unit: string | null;
  section?: string;
  on_list?: boolean;
}

export interface HoloAnswer {
  kind: string;
  status: string;
  items?: HoloAnswerItem[];
  total?: number;
  meals?: Array<{ date: string; slot: string; title: string }>;
  meal_count?: number;
  title?: string;
  on_list?: number;
  bought?: number;
  nutrition?: { target: number; eaten: number; remaining: number; over: number; protein_eaten: number; protein_target: number | null; meals: number };
}

/** The list screen's label for each section (ShoppingListScreen formatCategoryName). */
const SECTION_LABEL_KEYS: Record<string, string> = {
  [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 'home.categories.vegetablesFruits',
  [INVENTORY_CATEGORIES.DAIRY_EGGS]: 'home.categories.dairyEggs',
  [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 'home.categories.meatFishProtein',
  [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 'home.categories.grainsBakery',
  [INVENTORY_CATEGORIES.FATS_OILS]: 'home.categories.fatsOils',
  [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 'home.categories.readyMealsLeftovers',
  [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 'home.categories.sweetsSnacks',
  [INVENTORY_CATEGORIES.GRAINS_PASTA]: 'home.pantryCategories.grainsPasta',
  [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 'home.pantryCategories.legumesBeans',
  [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 'home.pantryCategories.spicesSeasonings',
  [INVENTORY_CATEGORIES.BAKING]: 'home.pantryCategories.baking',
  [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 'home.pantryCategories.cannedGoodsJars',
  [INVENTORY_CATEGORIES.DRINKS]: 'home.pantryCategories.drinks',
  [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 'home.pantryCategories.oilsVinegarSauces',
  [ESSENTIALS_CATEGORY]: 'manualAdd.sections.essentials',
};

const SECTIONS: readonly string[] = SHOPPING_LIST_CATEGORIES;

/** The section a line is shown under: its stored aisle when valid, else the product's own. */
export function sectionFor(item: Pick<HoloAnswerItem, 'name' | 'section'>): string {
  if (item.section && SECTIONS.includes(item.section)) return item.section;
  const detected = getShoppingCategoryFromIngredient(item.name);
  return SECTIONS.includes(detected) ? detected : INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
}

/** A unit as the inventory writes it in the app language ("г", "шт"); an unknown unit is kept. */
export function unitLabel(unit: string, t: Translate): string {
  const key = `inventory.units.${unit === 'fl oz' ? 'floz' : unit}`;
  const label = t(key);
  return label && label !== key ? label : unit;
}

function itemLine(item: HoloAnswerItem, t: Translate): string {
  const name = translateProductName(item.name);
  const amount = item.quantity != null && item.quantity > 0 ? formatAmountString(item.quantity, item.unit || 'pcs', { translateUnit: (u) => unitLabel(u, t) }) : '';
  const mark = item.on_list ? ` (${t('holoAnswers.common.on_list_mark')})` : '';
  return `- ${amount ? `${name} · ${amount}` : name}${mark}`;
}

function groupedBySection(items: HoloAnswerItem[], t: Translate): string {
  const groups = new Map<string, HoloAnswerItem[]>();
  for (const item of items) {
    const section = sectionFor(item);
    groups.set(section, [...(groups.get(section) ?? []), item]);
  }
  return SECTIONS.filter((s) => groups.has(s))
    .map((s) => [`**${t(SECTION_LABEL_KEYS[s])}**`, ...(groups.get(s) ?? []).map((i) => itemLine(i, t))].join('\n'))
    .join('\n\n');
}

function weekday(date: string, language: string): string {
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  try {
    return d.toLocaleDateString(intlLocale(language), { weekday: 'long' });
  } catch {
    return date;
  }
}

function capitalise(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

const join = (...parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join('\n\n');

function onListNote(answer: HoloAnswer, t: Translate): string | null {
  return answer.on_list && answer.on_list > 0 ? t('holoAnswers.common.on_list_more', { count: answer.on_list }) : null;
}

/**
 * The answer in the app language, or null for an answer this build does not
 * know (the server's English sentence is shown then).
 */
export function composeHoloAnswer(raw: unknown, t: Translate, language: string): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const answer = raw as HoloAnswer;
  const items = Array.isArray(answer.items) ? answer.items : [];
  const k = (key: string, options?: Record<string, unknown>) => t(`holoAnswers.${key}`, options);

  switch (`${answer.kind}.${answer.status}`) {
    case 'source.inventory_unavailable':
    case 'low_stock.unavailable':
      return k('common.fridge_unavailable');
    case 'source.shopping_list_unavailable':
    case 'list_sections.unavailable':
      return k('common.list_unavailable');
    case 'missing_week.unavailable':
    case 'missing_tonight.unavailable':
    case 'plan_week.unavailable':
      return k('common.plan_unavailable');
    case 'usuals.unavailable':
      return k('common.history_unavailable');
    case 'kcal_left.unavailable':
      return k('common.meals_unavailable');

    case 'list_sections.ok':
      return join(k('list_sections.ok', { count: answer.total ?? items.length }), groupedBySection(items, t));
    case 'list_sections.empty':
      return answer.bought && answer.bought > 0 ? k('list_sections.all_bought') : k('list_sections.empty');

    case 'missing_week.ok':
      return join(k('missing_week.ok', { count: answer.total ?? items.length }), onListNote(answer, t));
    case 'missing_week.complete':
      return k('missing_week.complete');
    case 'missing_week.no_plan':
      return k('missing_week.no_plan');

    case 'missing_tonight.ok':
      return join(k('missing_tonight.ok', { count: answer.total ?? items.length, title: answer.title ?? '' }), onListNote(answer, t));
    case 'missing_tonight.complete':
      return k(answer.on_list ? 'missing_tonight.complete_listed' : 'missing_tonight.complete', { title: answer.title ?? '' });
    case 'missing_tonight.no_dinner':
      return k('missing_tonight.no_dinner');

    case 'usuals.ok':
      return join(k('usuals.ok'), items.map((i) => itemLine(i, t)).join('\n'));
    case 'usuals.too_little':
      return k('usuals.too_little');
    case 'usuals.locked':
      return k('usuals.locked');

    case 'plan_week.ok': {
      const days = new Map<string, string[]>();
      for (const meal of answer.meals ?? []) {
        days.set(meal.date, [...(days.get(meal.date) ?? []), `- ${t(`kcal.slot.${meal.slot}`)}: ${meal.title}`]);
      }
      const body = [...days.entries()].map(([date, rows]) => [`**${capitalise(weekday(date, language))}**`, ...rows].join('\n')).join('\n\n');
      return join(k('plan_week.ok'), body);
    }
    case 'plan_week.no_plan':
      return k('plan_week.no_plan');

    case 'kcal_left.ok':
    case 'kcal_left.over':
    case 'kcal_left.none_logged': {
      const n = answer.nutrition;
      if (!n) return null;
      const head = k(`kcal_left.${answer.status}`, { remaining: n.remaining, target: n.target, over: n.over, eaten: n.eaten });
      const protein = n.protein_target ? k('kcal_left.protein', { eaten: n.protein_eaten, target: n.protein_target }) : null;
      return join(head, protein);
    }
    case 'kcal_left.no_goal':
      return k('kcal_left.no_goal');

    case 'low_stock.ok':
      return join(k('low_stock.ok', { count: answer.total ?? items.length }), items.map((i) => itemLine(i, t)).join('\n'));
    case 'low_stock.none':
      return k('low_stock.none');
    case 'low_stock.empty_fridge':
      return k('low_stock.empty_fridge');
  }
  return null;
}

/**
 * The server's follow-ups with labels in the app language: a screen keeps the
 * app's own name for it, a follow-up question is the suggested question it
 * repeats, carrying its key so the server knows exactly what was asked.
 */
export function localizeAnswerActions(actions: unknown, t: Translate): unknown[] {
  if (!Array.isArray(actions)) return [];
  return actions.map((action: any) => {
    if (action?.type === 'open_screen') return { ...action, label: '' };
    const suggestion = typeof action?.params?.suggestion === 'string' ? action.params.suggestion : null;
    if (action?.type === 'ask' && suggestion) {
      const [topic, key] = suggestion.split('.');
      return { ...action, label: t(`holoTopics.questions.${topic}.${key}`) };
    }
    return action;
  });
}
