/**
 * The free Holo chat's answers (Free and Standard; mockups
 * docs/screens/redesign/free chat). Every answer is built from what the app
 * already holds: the fridge, the shopping list, the recipe library and the
 * storage guide. No model is asked and nothing is sent anywhere.
 *
 * Plan-aware through PLAN_ENTITLEMENTS only: expiry dates follow
 * `inventory.expiry_dates`, the recipe cap `recipes.base_match_from_products`.
 * Nothing is invented: a plan without dates never sees one, a fridge without
 * dates is told so, and only recipes that use a product are offered.
 */
import { EXPIRING_SOON_DAYS } from '@/config/constants';
import { PLAN_ENTITLEMENTS, type PlanId } from '@/features/subscription/plans';
import { fridgeMatch, ingredientNamesOf } from '@/recipes/fridgeMatch';
import { isExampleRecipe } from '@/store/exampleRecipes';
import type { Recipe } from '@/store/useRecipeStore';
import type { Line } from '@/holo/topics';
import { shelfLifeDuration, storageTipForKey, type StorageTip } from './storageGuide';
import type { FreeIntent, FreeTopic } from './intents';

type T = (key: string, opts?: Record<string, unknown>) => string;

const NS = 'holoFreeChat.v2';

/** Most recipes one answer offers; Free's daily match allowance, which is also the brief's three. */
export const ANSWER_RECIPE_CAP = PLAN_ENTITLEMENTS.free['recipes.base_match_from_products']?.limits?.daily ?? 3;

export function planShowsDates(planId: PlanId): boolean {
  return PLAN_ENTITLEMENTS[planId]?.['inventory.expiry_dates']?.allowed === true;
}

/** The week tile: Standard. Free has no tile; Premium has the full chat. */
export function planHasWeek(planId: PlanId): boolean {
  return planId === 'standard' && PLAN_ENTITLEMENTS[planId]?.['mealplan.base_generate']?.allowed === true;
}

export type UpgradeTarget = 'plans' | 'premium';

/** Free's upgrade card points at the plans, Standard's at Premium. */
export function upgradeTargetFor(planId: PlanId): UpgradeTarget {
  return planId === 'free' ? 'plans' : 'premium';
}

// ------------------------------------------------------------------ inputs

export interface FreeChatItem {
  id: string;
  name: string;
  location?: string | null;
  category?: string | null;
  expiration_date?: string | null;
  quantity?: number | null;
  unit?: string | null;
  emoji?: string | null;
}

export interface FreeChatListItem {
  name: string;
  quantity?: number | null;
  unit?: string | null;
  is_checked?: boolean;
}

export interface FreeChatSnapshot {
  planId: PlanId;
  items: readonly FreeChatItem[];
  listItems: readonly FreeChatListItem[];
  recipes: readonly Recipe[];
  now: Date;
}

export interface FreeChatSession {
  /** One upgrade card per session; later ones keep the sentence and the free action only. */
  upgradeShown: boolean;
}

// ----------------------------------------------------------------- answers

export interface DatedRow {
  id: string;
  name: string;
  emoji: string | null;
  quantity: number | null;
  unit: string | null;
  daysUntil: number;
}

export interface RecipeMatchRow {
  recipe: Recipe;
  matched: number;
  total: number;
}

/** One meal of the server's base-built week, enough to show its picture and open its recipe. */
export interface WeekMealRow {
  day: string;
  slot: string;
  title: string;
  /** The library recipe; null when the server sent none, and then the row does not open. */
  recipeId: string | null;
  imageUrl: string | null;
  minutes: number;
  servings: number;
  ingredients: string[];
  steps: string[];
}

export type FreeAnswer =
  | { kind: 'fridge'; total: number; counts: { fridge: number; freezer: number; pantry: number }; attention: DatedRow[]; attentionCount: number; showDates: boolean }
  | { kind: 'use_first'; rows: DatedRow[]; total: number }
  | { kind: 'use_first_no_dates'; total: number }
  | { kind: 'use_first_locked'; showUpgrade: boolean; target: UpgradeTarget }
  | { kind: 'cook'; matches: RecipeMatchRow[]; samples: boolean }
  | { kind: 'cook_none'; hasProducts: boolean }
  | { kind: 'list'; total: number; rows: FreeChatListItem[] }
  | { kind: 'storage'; tip: StorageTip }
  | { kind: 'storage_prompt' }
  | { kind: 'storage_unknown' }
  | { kind: 'open'; productKey: string | null; showUpgrade: boolean; target: UpgradeTarget }
  | { kind: 'week'; meals: WeekMealRow[] }
  | { kind: 'week_unavailable' }
  /** A staple the user described: Holo offers the Product rule that keeps it off the list. No product named → the sentence alone asks for one. */
  | { kind: 'always_have'; productKey: string | null; name: string | null };

export function answerHasUpgrade(answer: FreeAnswer): boolean {
  return (answer.kind === 'open' || answer.kind === 'use_first_locked') && answer.showUpgrade;
}

/** Which topic an answer belongs to, for the chip row's order. */
export function answerTopic(answer: FreeAnswer): FreeTopic | null {
  switch (answer.kind) {
    case 'fridge':
      return 'fridge';
    case 'use_first':
    case 'use_first_no_dates':
    case 'use_first_locked':
      return 'use_first';
    case 'cook':
    case 'cook_none':
      return 'cook';
    case 'list':
      return 'list';
    case 'storage':
    case 'storage_prompt':
    case 'storage_unknown':
      return 'storage';
    case 'week':
    case 'week_unavailable':
      return 'week';
    default:
      return null;
  }
}

// ----------------------------------------------------------------- helpers

function daysUntil(iso: string, now: Date): number {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((Date.parse(iso) - start) / 86_400_000);
}

function locationCounts(items: readonly FreeChatItem[]) {
  let fridge = 0;
  let freezer = 0;
  let pantry = 0;
  for (const item of items) {
    if (item.location === 'fridge') fridge += 1;
    else if (item.location === 'freezer') freezer += 1;
    else if (item.location === 'pantry' || item.location === 'longTerm') pantry += 1;
  }
  return { fridge, freezer, pantry };
}

/** Products with a valid date, nearest first. Just-used rows are not stock. */
export function datedRows(items: readonly FreeChatItem[], now: Date): DatedRow[] {
  const rows: DatedRow[] = [];
  for (const item of items) {
    if (item.category === 'just_used' || !item.expiration_date) continue;
    if (Number.isNaN(Date.parse(item.expiration_date))) continue;
    rows.push({
      id: item.id,
      name: item.name,
      emoji: item.emoji ?? null,
      quantity: item.quantity ?? null,
      unit: item.unit ?? null,
      daysUntil: daysUntil(item.expiration_date, now),
    });
  }
  return rows.sort((a, b) => a.daysUntil - b.daysUntil);
}

/** Past date or within EXPIRING_SOON_DAYS. Empty on a plan without dates. */
export function attentionRows(snapshot: FreeChatSnapshot): DatedRow[] {
  if (!planShowsDates(snapshot.planId)) return [];
  return datedRows(snapshot.items, snapshot.now).filter((r) => r.daysUntil <= EXPIRING_SOON_DAYS);
}

/** Library recipes that use at least one product, most used first, at most `cap`. */
export function matchRecipes(recipes: readonly Recipe[], fridgeNames: readonly string[], cap = ANSWER_RECIPE_CAP): { matches: RecipeMatchRow[]; samples: boolean } {
  if (fridgeNames.length === 0 || cap <= 0) return { matches: [], samples: false };
  const library = recipes.filter((r) => !isExampleRecipe(r.id));
  const pool = library.length > 0 ? library : recipes;
  const scored: RecipeMatchRow[] = [];
  for (const recipe of pool) {
    const m = fridgeMatch(ingredientNamesOf(recipe.ingredients), fridgeNames);
    if (m.matched > 0) scored.push({ recipe, matched: m.matched, total: m.total });
  }
  scored.sort((a, b) => b.matched - a.matched || a.total - a.matched - (b.total - b.matched) || String(a.recipe.title).localeCompare(String(b.recipe.title)));
  return { matches: scored.slice(0, cap), samples: library.length === 0 && scored.length > 0 };
}

const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const SLOT_ORDER = ['breakfast', 'lunch', 'dinner', 'snack'];

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((s): s is string => typeof s === 'string' && s.trim().length > 0) : [];

/** The server's base-built week (`week_plan` card) as one row per meal, Monday first. */
export function weekMeals(weekPlan: unknown): WeekMealRow[] {
  const meals: any[] = Array.isArray((weekPlan as { meals?: unknown })?.meals) ? (weekPlan as { meals: any[] }).meals : [];
  return DAY_ORDER.flatMap((day) =>
    meals
      .filter((m) => m?.day === day && typeof m?.title === 'string' && m.title.trim())
      .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot))
      .map(
        (m): WeekMealRow => ({
          day,
          slot: typeof m.slot === 'string' ? m.slot : '',
          title: String(m.title).trim(),
          recipeId: typeof m.recipe_id === 'string' && m.recipe_id ? m.recipe_id : null,
          imageUrl: typeof m.image_url === 'string' && m.image_url ? m.image_url : null,
          minutes: Number(m.time_min) > 0 ? Number(m.time_min) : 0,
          servings: Number(m.servings) > 0 ? Number(m.servings) : 2,
          ingredients: [...strings(m.ingredients_have), ...strings(m.ingredients_need_to_buy)]
            .map((s) => s.trim())
            .filter((s, i, all) => s && all.findIndex((o) => o.toLowerCase() === s.toLowerCase()) === i),
          steps: strings(m.steps_short),
        })
      )
  );
}

// ----------------------------------------------------------------- builder

/**
 * The answer to an intent. `week` is not built here: it is the one answer the
 * server assembles (from the recipe base, no model), so the screen fetches it.
 */
export function buildFreeAnswer(intent: FreeIntent, snapshot: FreeChatSnapshot, session: FreeChatSession): FreeAnswer {
  const target = upgradeTargetFor(snapshot.planId);
  if (intent.kind === 'storage') {
    if (intent.productKey) return { kind: 'storage', tip: storageTipForKey(intent.productKey) };
    return intent.unknown ? { kind: 'storage_unknown' } : { kind: 'storage_prompt' };
  }
  if (intent.kind === 'open') {
    return { kind: 'open', productKey: intent.productKey, showUpgrade: !session.upgradeShown, target };
  }
  if (intent.kind === 'always_have') {
    return { kind: 'always_have', productKey: intent.productKey, name: intent.name };
  }

  const { items } = snapshot;
  switch (intent.topic) {
    case 'fridge': {
      const attention = attentionRows(snapshot);
      return {
        kind: 'fridge',
        total: items.length,
        counts: locationCounts(items),
        attention: attention.slice(0, 3),
        attentionCount: attention.length,
        showDates: planShowsDates(snapshot.planId),
      };
    }
    case 'use_first': {
      if (!planShowsDates(snapshot.planId)) return { kind: 'use_first_locked', showUpgrade: !session.upgradeShown, target };
      const rows = datedRows(items, snapshot.now);
      return rows.length > 0 ? { kind: 'use_first', rows, total: items.length } : { kind: 'use_first_no_dates', total: items.length };
    }
    case 'cook': {
      const names = items.filter((i) => i.category !== 'just_used').map((i) => i.name).filter(Boolean);
      const { matches, samples } = matchRecipes(snapshot.recipes, names);
      return matches.length > 0 ? { kind: 'cook', matches, samples } : { kind: 'cook_none', hasProducts: names.length > 0 };
    }
    case 'list': {
      const open = snapshot.listItems.filter((i) => !i.is_checked && i.name?.trim());
      return { kind: 'list', total: open.length, rows: open.slice(0, 3) };
    }
    case 'week':
      return { kind: 'week_unavailable' };
  }
}

// ------------------------------------------------------------------- copy

export function productsPhrase(count: number, t: T): string {
  return t(`${NS}.products`, { count });
}

/** The fact line under the greeting: counts on every plan, the first product needing attention only where dates are shown. */
export function openingFact(snapshot: FreeChatSnapshot, t: T): Line {
  const total = snapshot.items.length;
  if (total === 0) return { key: `${NS}.opening.empty` };
  const products = productsPhrase(total, t);
  const first = attentionRows(snapshot)[0];
  return first ? { key: `${NS}.opening.attention`, params: { products, name: first.name } } : { key: `${NS}.opening.count`, params: { products } };
}

export function storageSentence(tip: StorageTip, t: T): string {
  const text = t(tip.tipKey);
  if (tip.days == null) return t(`${NS}.storage.sentence_plain`, { tip: text });
  const { unit, count } = shelfLifeDuration(tip.days);
  return t(`${NS}.storage.sentence`, { tip: text, duration: t(`${NS}.storage.duration.${unit}`, { count }) });
}

/** The one sentence above the card. Upgrade answers carry theirs inside the card, so they return ''. */
export function answerSentence(answer: FreeAnswer, t: T): string {
  switch (answer.kind) {
    case 'fridge': {
      if (answer.total === 0) return t(`${NS}.fridge.empty`);
      const products = productsPhrase(answer.total, t);
      if (!answer.showDates) return t(`${NS}.fridge.summary`, { products });
      if (answer.attentionCount === 0) return t(`${NS}.fridge.calm`, { products });
      if (answer.attentionCount === 1) return t(`${NS}.fridge.attention_single`, { products });
      return t(`${NS}.fridge.attention`, { products, count: answer.attentionCount });
    }
    case 'use_first':
      return answer.rows.length === 1
        ? t(`${NS}.use_first.sorted_single`, { name: answer.rows[0].name })
        : t(`${NS}.use_first.sorted`, { name: answer.rows[0].name });
    case 'use_first_no_dates':
      return t(`${NS}.use_first.no_dates`);
    case 'cook':
      return t(`${NS}.cook.found`, { count: answer.matches.length, first: answer.matches[0].matched });
    case 'cook_none':
      return answer.hasProducts ? t(`${NS}.cook.none`) : t(`${NS}.cook.no_products`);
    case 'list':
      return answer.total === 0 ? t(`${NS}.list.empty`) : t(`${NS}.list.count`, { count: answer.total });
    case 'storage':
      return storageSentence(answer.tip, t);
    case 'storage_prompt':
      return t(`${NS}.storage.prompt`);
    case 'storage_unknown':
      return t(`${NS}.storage.unknown`);
    case 'week':
      return t(`${NS}.week.intro`);
    case 'week_unavailable':
      return t(`${NS}.week.unavailable`);
    case 'always_have':
      return alwaysHaveSentence(answer.productKey, answer.name, t);
    case 'open':
    case 'use_first_locked':
      return '';
  }
}

/**
 * The staple answer's sentence, shared with the premium chat (which detects the
 * same sentence on the device and never sends it to a model). A catalog product
 * is named in the app language; a custom one in the user's own words.
 */
export function alwaysHaveSentence(productKey: string | null, name: string | null, t: T): string {
  if (!name) return t(`${NS}.always_have.prompt`);
  const label = productKey ? t(`products.${productKey}`, { defaultValue: name }) : name;
  return t(`${NS}.always_have.sentence`, { name: label });
}

/** The sentence inside an upgrade card. */
export function upgradeSentence(answer: Extract<FreeAnswer, { kind: 'open' | 'use_first_locked' }>, t: T): string {
  if (answer.kind === 'use_first_locked') return t(`${NS}.use_first.locked`);
  return answer.showUpgrade ? t(`${NS}.upgrade.open`) : t(`${NS}.upgrade.open_again`);
}
